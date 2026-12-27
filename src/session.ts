// Stato della partita. Ogni giocatore pubblica solo la propria "scheda" (Snap) completa;
// la stanza (Room) è scritta da chi conduce. Tutto il resto si calcola da questi dati,
// quindi un messaggio perso si ripara da solo con la scheda successiva.
import { type Grid, decodeGrid, encodeGrid, generate, hint, mulberry32, obvious, solve, type Step } from './game'

export type Mode = 'solo' | 'gara' | 'conquista' | 'dispetti' | 'coop' | 'tempo'
export type Diff = 'morbida' | 'giusta' | 'tosta'
export type Power = 'nebbia' | 'gatto' | 'sbiadito'

export const SIZES: Record<Diff, number[]> = {
  morbida: [6, 7, 7, 8, 8],
  giusta: [7, 8, 9, 9, 10],
  tosta: [9, 10, 10, 10, 10],
}
/** Quanto ragionamento deve chiedere la griglia (vedi `effort`). */
export const EFFORT: Record<Diff, [number, number]> = { morbida: [2, 9], giusta: [12, 26], tosta: [26, 99] }
/** Da soli si parte già con un po' di ragionamento e si sale a ogni livello. */
export const soloPlan = (level: number): { n: number; effort: [number, number] } => {
  const min = Math.min(30, 6 + (level - 1) * 1.5)
  return { n: Math.min(10, 7 + Math.floor((level - 1) / 3)), effort: [min, min >= 26 ? 99 : min + 12] }
}
export const POWER_MS: Record<Power, number> = { nebbia: 9000, gatto: 9000, sbiadito: 8000 }
export const BLOCK_MS = 5000
/** Quanto si aspettano gli altri dopo il primo arrivato: abbastanza perché chi ragiona non resti tagliato fuori. */
export const LAST_CALL: Record<Diff, number> = { morbida: 90000, giusta: 150000, tosta: 180000 }
/** Punti in più a chi finisce il round senza errori. Valori scelti con test/bilancia*.ts. */
export const cleanBonus = (mode: Mode, players: number) => mode === 'conquista' ? 3 : mode === 'gara' || mode === 'dispetti' ? (players > 2 ? 2 : 1) : 0
const STALE_MS = 3 * 3600_000
/** Sfida a tempo: da un minuto a una settimana. */
export const MAX_MINS = 7 * 24 * 60
const NEXT_MS = 1700, LOST_MS = 2600      // pausa fra una griglia e la successiva: finita, persa
const OVER_MS = 4000                      // attesa degli ultimi punti prima di chiudere la sfida
const KEEP_MS = 60000                     // ogni quanto si rinnova la copia lasciata sui broker
/** Punti di una griglia: uno per ogni gatto trovato da soli, tre in più senza errori. */
export const CLEAN_POINTS = 3
const ONLINE_MS = 13000
const COUNTDOWN_MS = 4000

export interface CatMark { c: number; t: number; h?: 1 }
export interface Cast { id: string; p: Power; to: string; t: number }
/** Percorso in una sfida a tempo: griglia in corso e totale di quelle finite. */
export interface Run { gid: string; i: number; pts: number; grids: number; clean: number; t: number }
export interface Snap {
  name: string; fur: number; calm: boolean      // calm: niente dispetti
  key: string                                   // partita e round a cui si riferisce
  cats: CatMark[]; errs: { c: number; t: number }[]
  marks: Record<number, [number, number]>       // casella -> [1 X / 0 vuota, quando]
  casts: Cast[]
  done: number; out: number
  react: { e: string; t: number } | null
  run: Run
}
export interface Result { ok: boolean; pts: Record<string, number>; order: string[]; clean?: string[] }   // clean: chi non ha sbagliato mai
export interface Room {
  v: number; by: string; host: string
  phase: 'lobby' | 'play' | 'result' | 'final'
  gid: string; mode: Mode; diff: Diff; rounds: number; round: number
  n: number; grid: string; startAt: number
  roster: string[]; delay: Record<string, number>; easy: Record<string, boolean>
  handicap: boolean; stake: string
  scores: Record<string, number>; passed: number; last: Result | null
  wins: Record<string, number>                  // partite vinte da sempre in questa stanza
  names: Record<string, [string, number]>       // nome e gatto, anche di chi ora non c'è
  gift: number                                  // pesciolini in più, vinti superando senza errori il livello prima (da soli e insieme)
  mins: number                                  // durata della sfida a tempo
  daily: string                                 // data della sfida del giorno, o ''
}
export interface Used { bulb: number; mouse: number; cat: number }
export type Msg =
  | { k: 'room'; room: Room }
  | { k: 'snap'; snap: Snap }
  | { k: 'hello' } | { k: 'bye' }
  | { k: 'ping'; t: number } | { k: 'pong'; to: string; t: number; h: number }
export interface Envelope { id: string; s: number; m: Msg }

export interface Env {
  /** keep: true lascia una copia per chi si collega dopo; false toglie quella vecchia. */
  send(e: Envelope, keep?: boolean): void
  now(): number
  connected(): boolean
  random(): number
  load(key: string): string | null
  save(key: string, v: string): void
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const nums = (x: unknown) => isObj(x) && Object.values(x).every(num)
const noRun = (gid = ''): Run => ({ gid, i: 0, pts: 0, grids: 0, clean: 0, t: 0 })
function readRun(x: unknown): Run {
  if (!isObj(x) || typeof x.gid !== 'string' || ![x.i, x.pts, x.grids, x.clean].every(v => Number.isInteger(v) && (v as number) >= 0) || !num(x.t)) return noRun()
  return { gid: x.gid, i: x.i as number, pts: x.pts as number, grids: x.grids as number, clean: x.clean as number, t: x.t }
}
/** Una scheda arrivata dalla rete, ripulita; null se non è leggibile. */
export function readSnap(x: unknown): Snap | null {
  if (!isObj(x) || typeof x.name !== 'string' || typeof x.key !== 'string' || !isObj(x.marks)) return null
  const okMove = (m: unknown) => isObj(m) && Number.isInteger(m.c) && num(m.t)
  if (!Array.isArray(x.cats) || !x.cats.every(okMove) || !Array.isArray(x.errs) || !x.errs.every(okMove)) return null
  if (!Object.values(x.marks).every(m => Array.isArray(m) && num(m[0]) && num(m[1]))) return null
  if (!Array.isArray(x.casts) || !x.casts.every(c => isObj(c) && typeof c.id === 'string' && typeof c.to === 'string' && num(c.t) && String(c.p) in POWER_MS)) return null
  const re = x.react
  return {
    name: x.name.slice(0, 14), fur: num(x.fur) ? x.fur : 0, calm: x.calm === true, key: x.key,
    cats: x.cats, errs: x.errs, marks: x.marks as Snap['marks'], casts: x.casts,
    done: num(x.done) ? x.done : 0, out: num(x.out) ? x.out : 0,
    run: readRun(x.run),
    react: isObj(re) && typeof re.e === 'string' && num(re.t) ? { e: re.e, t: re.t } : null,
  }
}
export function readRoom(x: unknown): Room | null {
  if (!isObj(x) || !num(x.v) || !num(x.round) || !num(x.rounds) || !num(x.n) || !num(x.startAt) || !num(x.passed)) return null
  if (![x.by, x.host, x.gid, x.grid, x.stake].every(s => typeof s === 'string')) return null
  if (!['lobby', 'play', 'result', 'final'].includes(x.phase as string) || !['gara', 'conquista', 'dispetti', 'coop', 'tempo'].includes(x.mode as string) || !((x.diff as string) in SIZES)) return null
  if (!Array.isArray(x.roster) || !x.roster.every(s => typeof s === 'string') || !nums(x.delay) || !nums(x.scores) || !isObj(x.easy)) return null
  const n = x.n
  if (x.phase !== 'lobby') {
    if (n < 6 || n > 10 || !new RegExp(`^[0-${n - 1}]{${n * n}}\\.[0-9]{${n}}$`).test(x.grid as string) || !solve(decodeGrid(n, x.grid as string), 1).length) return null
  }
  if (x.phase === 'result' && !isObj(x.last)) return null
  const names = isObj(x.names) ? Object.fromEntries(Object.entries(x.names).filter(([, v]) => Array.isArray(v) && typeof v[0] === 'string' && num(v[1]))) : {}
  return { ...(x as unknown as Room), wins: nums(x.wins) ? x.wins as Record<string, number> : {}, names: names as Room['names'], gift: x.gift === 1 ? 1 : 0, mins: num(x.mins) ? Math.min(MAX_MINS, Math.max(1, Math.round(x.mins))) : 10, daily: '' }
}

/** Griglia numero `i` di una sfida a tempo: la stessa su ogni telefono, senza spedirla. */
function timedGrid(gid: string, diff: Diff, i: number) {
  let h = 2166136261
  for (const ch of `${gid}/${i}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  const list = SIZES[diff], n = list[Math.min(list.length - 1, i)]
  return { n, grid: encodeGrid(generate(n, mulberry32(h), ...EFFORT[diff])) }
}

const uid = (rnd: () => number) => Math.floor(rnd() * 2 ** 48).toString(36)
const emptyRound = () => ({ cats: [], errs: [], marks: {}, casts: [], done: 0, out: 0 })

export class Session {
  room: Room | null = null
  me: Snap
  peers = new Map<string, { snap: Snap; seen: number }>()
  used: Used = { bulb: 0, mouse: 0, cat: 0 }
  powers: Power[] = []
  undoStack: { cells: [number, number][] }[] = []
  onChange: () => void = () => {}

  private seq = 0
  private lastSeq = new Map<string, number>()
  private offset = 0
  private bestRtt = Infinity
  private lastSent = 0
  private lastPing = 0
  private lastRoom = 0
  private dirty = false
  private awake: number       // da quando siamo collegati senza interruzioni
  private lastTick = 0
  private unsaved = false
  private savedAt = 0
  private keptRoom = { v: 0, t: 0 }
  private keptRun = { s: '', t: 0 }
  private cache = { s: '', grid: null as Grid | null, sol: [] as number[] }

  constructor(readonly pid: string, name: string, fur: number, calm: boolean, readonly env: Env, readonly store: string) {
    this.awake = env.now()
    this.me = { name, fur, calm, key: '', react: null, run: noRun(), ...emptyRound() }
    const raw = env.load(store)
    if (raw) try {
      const o = JSON.parse(raw)
      if (o.room) this.room = { wins: {}, names: {}, daily: '', gift: 0, mins: 10, ...o.room }
      this.me = { ...this.me, ...o.me, name, fur, calm, react: null }
      this.used = o.used; this.powers = o.powers; this.offset = o.offset ?? 0; this.seq = o.seq ?? 0
      // Da soli il tempo si ferma quando il gioco è chiuso.
      if (this.room?.mode === 'solo' && o.at) this.pause(env.now() - o.at)
      for (const [id, x] of Object.entries(o.peers ?? {})) { const snap = readSnap(x); if (snap) this.peers.set(id, { snap, seen: -Infinity }) }
    } catch { /* salvataggio illeggibile: si riparte da zero */ }
  }

  // ---------- Orologio, rete ----------
  /** Ora comune alla stanza (quella di chi l'ha creata). */
  now() { return this.env.now() + this.offset }

  private emit(m: Msg, keep?: boolean) {
    this.seq = Math.max(this.seq + 1, this.env.now())
    this.env.send({ id: this.pid, s: this.seq, m }, keep)
  }
  hello() { this.emit({ k: 'hello' }); this.publish(true); this.bestRtt = Infinity; this.ping() }
  /** Manda subito l'ultima mossa, se era in attesa. */
  flush() { if (this.unsaved) this.persist(); if (this.dirty) this.publish(true) }
  bye() { this.flush(); this.emit({ k: 'bye' }) }
  private ping() { this.lastPing = this.env.now(); if (!this.leading) this.emit({ k: 'ping', t: this.env.now() }) }

  private sendRoom() { 
    const t = this.lastRoom = this.env.now(), r = this.room!
    if (r.mode !== 'tempo' || r.phase === 'lobby') { this.emit({ k: 'room', room: r }, false); return }
    // La sfida a tempo resta sui broker: si entra e si vede chi è in testa anche se gli altri sono scollegati.
    const keep = this.env.connected() && (this.keptRoom.v !== r.v || t - this.keptRoom.t > KEEP_MS)
    if (keep) this.keptRoom = { v: r.v, t }
    this.emit({ k: 'room', room: r }, keep || undefined)
  }

  private publish(force = false) {
    if (!force && this.env.now() - this.lastSent < 150) { this.dirty = true; return }
    this.dirty = false
    this.lastSent = this.env.now()
    const { gid, i, pts, t } = this.me.run, s = `${gid} ${i} ${pts} ${t}`
    const keep = this.timed && this.env.connected() && (this.keptRun.s !== s || this.env.now() - this.keptRun.t > KEEP_MS)
    if (keep) this.keptRun = { s, t: this.env.now() }
    this.emit({ k: 'snap', snap: this.me }, keep || undefined)
  }
  /** Si salvano anche le schede degli altri: chi ricarica ritrova i punti di chi intanto è uscito. */
  private persist() {
    this.unsaved = false
    const peers = Object.fromEntries([...this.peers].map(([id, p]) => [id, p.snap]))
    this.env.save(this.store, JSON.stringify({ room: this.room, me: this.me, used: this.used, powers: this.powers, offset: this.offset, seq: this.seq, peers, at: this.env.now() }))
    this.savedAt = this.env.now()
  }
  /** Le X si salvano entro un quarto di secondo (vedi tick): scrivere a ogni casella rallenterebbe il trascinamento. */
  private changed(light = false) {
    if (light) this.unsaved = true
    else this.persist()
    this.publish()
    this.onChange()
  }

  /** kept: copia lasciata sul broker, chi l'ha scritta può non essere collegato. */
  receive(e: Envelope, kept = false) {
    if (!e || typeof e.id !== 'string' || !num(e.s) || !isObj(e.m) || e.id === this.pid) return
    const m = e.m
    // I messaggi arrivano da due broker: i doppioni e quelli superati si scartano.
    const kind = e.id + m.k
    if (e.s <= (this.lastSeq.get(kind) ?? 0)) return
    this.lastSeq.set(kind, e.s)
    const peer = this.peers.get(e.id)
    if (peer && !kept) peer.seen = this.env.now()
    if (m.k === 'snap') { const snap = readSnap(m.snap); if (snap) { this.peers.set(e.id, { snap, seen: kept ? peer?.seen ?? -Infinity : this.env.now() }); this.unsaved = true } }
    else if (m.k === 'room') { const room = readRoom(m.room); if (room) this.adopt(room) }
    else if (m.k === 'hello') {
      this.publish(true)
      if (this.room) this.sendRoom()
    } else if (m.k === 'bye') { if (peer) peer.seen = -Infinity }
    else if (m.k === 'ping') { if (this.leading) this.emit({ k: 'pong', to: e.id, t: m.t, h: this.now() }) }
    else if (m.k === 'pong' && m.to === this.pid && num(m.t) && num(m.h)) {
      const rtt = this.env.now() - m.t
      if (rtt < this.bestRtt) { this.bestRtt = rtt; this.offset = m.h - (m.t + this.env.now()) / 2; this.unsaved = true }
    }
    this.onChange()
  }

  private adopt(r: Room) {
    const cur = this.room
    if (cur && (r.v < cur.v || (r.v === cur.v && r.by >= cur.by))) return
    this.room = r
    this.syncRound()
    this.changed()
  }
  private setRoom(p: Partial<Room>) {
    this.room = { ...this.room!, ...p, v: this.room!.v + 1, by: this.pid }
    this.syncRound()
    this.sendRoom()
    this.changed()
  }
  private syncRound() {
    if (this.room!.phase === 'lobby') return
    if (this.timed && this.me.run.gid !== this.room!.gid) this.me = { ...this.me, run: noRun(this.room!.gid) }
    const key = this.key
    if (key !== this.me.key) this.fresh(key)
  }
  private fresh(key: string) {
    this.me = { ...this.me, ...emptyRound(), key }
    this.used = { bulb: 0, mouse: 0, cat: 0 }
    this.powers = []
    this.undoStack = []
  }

  // ---------- Stanza ----------
  get key() { 
    const r = this.room
    if (!r) return ''
    if (this.timed) return `${r.gid}:t${this.me.run.gid === r.gid ? this.me.run.i : 0}`
    // Anche la griglia fa parte della chiave: due telefoni separati potrebbero aver avviato round diversi.
    let h = 0
    for (let i = 0; i < r.grid.length; i++) h = (Math.imul(h, 31) + r.grid.charCodeAt(i)) >>> 0
    return `${r.gid}:${r.round}:${h.toString(36)}`
  }

  create(mode: Mode) {
    this.awake = -Infinity
    this.room = {
      v: 1, by: this.pid, host: this.pid, phase: 'lobby', gid: '', mode, diff: 'giusta', rounds: 5, round: 0,
      n: 6, grid: '', startAt: 0, roster: [], delay: {}, easy: {}, handicap: true, stake: '', scores: {}, passed: 0, last: null, gift: 0,
      wins: {}, names: {}, daily: '', mins: 10,
    }
    this.changed()
  }
  configure(p: Partial<Pick<Room, 'mode' | 'diff' | 'rounds' | 'mins' | 'easy' | 'handicap' | 'stake'>>) { if (this.leading) this.setRoom(p) }
  profile(p: Partial<Pick<Snap, 'name' | 'fur' | 'calm'>>) { Object.assign(this.me, p); this.changed() }

  isOnline(id: string) { return id === this.pid || this.env.now() - (this.peers.get(id)?.seen ?? -Infinity) < ONLINE_MS }
  get online() { return [this.pid, ...[...this.peers.keys()].filter(id => this.isOnline(id))].sort() }
  /** Conduce chi ha creato la stanza; se sparisce, subentra un altro. */
  get leader() { const r = this.room; return !r ? '' : this.isOnline(r.host) ? r.host : this.online[0] }
  /** Chi si è appena ricollegato aspetta di risentire gli altri prima di decidere qualcosa. */
  get leading() {
    return !!this.room && this.leader === this.pid && (this.room.host === this.pid || this.settled)
  }
  private get settled() { return this.env.now() - this.awake > (this.room!.host === this.pid ? 2500 : ONLINE_MS + 2000) }
  snapOf(id: string): Snap | undefined { return id === this.pid ? this.me : this.peers.get(id)?.snap }
  /** Nome e gatto, anche di chi non è collegato. */
  who(id: string): { name: string; fur: number } {
    const s = this.snapOf(id), old = this.room?.names[id]
    return s ?? { name: old?.[0] ?? '…', fur: old?.[1] ?? 0 }
  }
  /** Scheda di un giocatore solo se riguarda il round in corso. */
  live(id: string): Snap | undefined { const s = this.snapOf(id); return s?.key === this.key ? s : undefined }
  get playing() { return !!this.room && (this.timed || this.room.roster.includes(this.pid)) }
  get shared() { return this.room?.mode === 'coop' || this.room?.mode === 'conquista' }

  // ---------- Sfida a tempo ----------
  /** Una sfida a tempo avviata. Ognuno va avanti per conto suo, sulle stesse griglie nello stesso ordine. */
  get timed() { return this.room?.mode === 'tempo' && this.room.phase !== 'lobby' }
  get endAt() { return this.timed ? this.room!.startAt + this.room!.mins * 60000 : 0 }
  /** Tempo scaduto (o sfida chiusa prima): ognuno se ne accorge da solo, anche se è l'unico collegato. */
  get timeUp() { return this.timed && (this.room!.phase === 'final' || this.now() > this.endAt + OVER_MS) }
  private runOf(id: string): Run { const x = this.snapOf(id)?.run; return x && x.gid === this.room!.gid ? x : noRun() }
  /** Classifica della sfida, sempre ricavata dalle schede: chi si ricollega tardi porta comunque i suoi punti. */
  standings(): (Run & { id: string })[] {
    const r = this.room!, ids = new Set([...r.roster, ...[...this.peers].filter(([, p]) => p.snap.run.gid === r.gid).map(([id]) => id)])
    if (this.me.run.gid === r.gid) ids.add(this.pid)
    // A pari punti sta davanti chi ci è arrivato prima.
    return [...ids].map(id => ({ ...this.runOf(id), id })).sort((a, b) => b.pts - a.pts || a.t - b.t || (a.id < b.id ? -1 : 1))
  }
  private closeTimed() {
    const r = this.room!, list = this.standings(), wins = { ...r.wins }, names = { ...r.names }
    for (const { id } of list) { const p = this.snapOf(id); if (p) names[id] = [p.name, p.fur] }
    if (list.length > 1 && list[0].pts > list[1].pts) wins[list[0].id] = (wins[list[0].id] ?? 0) + 1
    this.setRoom({ phase: 'final', wins, names, scores: Object.fromEntries(list.map(x => [x.id, x.pts])) })
  }
  private nextGrid() {
    this.me = { ...this.me, run: { ...this.me.run, i: this.me.run.i + 1 } }
    this.fresh(this.key)
    this.changed()
  }
  /** Punti della griglia appena finita, per la sfida a tempo e per la classifica pubblica. */
  earned(): { key: string; pts: number; clean: boolean } | null {
    const r = this.room
    if (!r || r.phase === 'lobby' || !this.playing || this.me.key !== this.key) return null
    if (this.shared ? r.phase !== 'result' || !r.last?.ok || this.cats().size < r.n : !this.me.done) return null
    const mine = [...this.cats()].filter(([c, id]) => id === this.pid && !this.me.cats.some(x => x.c === c && x.h)).length
    const clean = !this.me.errs.length
    return mine ? { key: this.key, pts: mine + (clean ? CLEAN_POINTS : 0), clean } : null
  }

  startMatch() {
    if (!this.leading || !this.env.connected()) return
    const scores: Record<string, number> = {}
    for (const id of this.online) scores[id] = 0
    this.setRoom({ gid: uid(this.env.random), scores, passed: 0, last: null, ...this.newRound(1, scores) })
  }
  private newRound(round: number, scores: Record<string, number>): Partial<Room> {
    const r = this.room!
    if (r.mode === 'tempo') {
      const gid = uid(this.env.random), roster = this.online, names = { ...r.names }
      for (const id of roster) names[id] = [this.who(id).name, this.who(id).fur]
      return { gid, phase: 'play', round: 1, gift: 0, names, roster, delay: {}, startAt: this.now() + COUNTDOWN_MS, ...timedGrid(gid, r.diff, 0) }
    }
    const list = SIZES[r.diff], gift = (r.mode === 'solo' || r.mode === 'coop') && round > 1 && r.phase === 'result' && r.last?.ok && r.last.clean?.length ? 1 : 0
    const n = r.mode === 'solo' ? soloPlan(round).n : list[Math.min(list.length - 1, Math.floor(((round - 1) / r.rounds) * list.length))]
    const g = generate(n, mulberry32(Math.floor(this.env.random() * 2 ** 32)), ...(r.mode === 'solo' ? soloPlan(round).effort : EFFORT[r.diff]))
    const roster = this.online
    const all = Object.fromEntries(roster.map(id => [id, scores[id] ?? 0]))
    const min = Math.min(...Object.values(all))
    const step = r.mode === 'conquista' ? 1000 : 3000
    const delay = Object.fromEntries(roster.map(id => [id, r.handicap && r.mode !== 'coop' && r.mode !== 'solo' ? Math.min(12000, (all[id] - min) * step) : 0]))
    const names = { ...r.names }
    for (const id of roster) { const p = this.snapOf(id); if (p) names[id] = [p.name, p.fur] }
    return { phase: 'play', round, n, names, gift, grid: encodeGrid(g), roster, delay, scores: { ...scores, ...all }, startAt: this.now() + (r.mode === 'solo' ? 0 : COUNTDOWN_MS) }
  }
  /** Stessa griglia per tutti in quella data, senza bisogno di essere collegati. */
  startDaily(date: string) {
    let h = 7
    for (const ch of date) h = Math.imul(h, 31) + ch.charCodeAt(0) | 0
    const g = generate(9, mulberry32(h), 20, 40)
    this.setRoom({ gid: date, daily: date, gift: 0, last: null, phase: 'play', round: 1, n: 9, grid: encodeGrid(g), roster: [this.pid], delay: {}, startAt: this.now() })
  }
  startSolo(level: number) { this.setRoom({ daily: '', gid: uid(this.env.random), last: null, ...this.newRound(level, {}) }) }
  retrySolo() { this.setRoom({ gid: uid(this.env.random), phase: 'play', last: null, startAt: this.now() }) }
  next() {
    const r = this.room
    if (!r || !this.leading || !this.env.connected() || r.phase !== 'result') return
    if (r.round >= r.rounds || (r.mode === 'coop' && !r.last!.ok)) {
      const wins = { ...r.wins }, top = Math.max(...Object.values(r.scores))
      const first = Object.keys(r.scores).filter(id => r.scores[id] === top)
      if (r.mode !== 'coop' && top > 0 && first.length === 1) wins[first[0]] = (wins[first[0]] ?? 0) + 1
      this.setRoom({ phase: 'final', wins })
    }
    else this.setRoom({ ...this.newRound(r.round + 1, r.scores), last: null })
  }
  /** Chi conduce può chiudere un round rimasto fermo: contano i risultati fin lì. */
  closeRound() {
    const r = this.room
    if (r && this.leading && this.timed && r.phase === 'play') this.closeTimed()
    else if (r && this.leading && r.phase === 'play' && r.mode !== 'solo') this.finish(this.judge(true)!)
  }
  private finish(res: Result) {
    const r = this.room!, scores = { ...r.scores }
    for (const [id, p] of Object.entries(res.pts)) scores[id] = (scores[id] ?? 0) + p
    this.setRoom({ phase: 'result', last: res, scores, passed: r.passed + (res.ok ? 1 : 0) })
  }
  toLobby() { if (this.leading) this.setRoom({ phase: 'lobby' }) }

  // ---------- Griglia ----------
  private get parsed() {
    const r = this.room!, i = this.timed ? this.me.run.i : 0, s = i ? `${r.gid}/${r.diff}/${i}` : r.grid
    if (this.cache.s !== s) {
      const x = i ? timedGrid(r.gid, r.diff, i) : r, grid = decodeGrid(x.n, x.grid)
      this.cache = { s, grid, sol: solve(grid, 1)[0] }
    }
    return this.cache
  }
  get grid() { return this.parsed.grid! }
  /** Lato della griglia che ho davanti. */
  get n() { return this.timed ? this.grid.n : this.room!.n }
  get solution() { return this.parsed.sol }

  /** Gatti giusti visibili a me: casella -> chi l'ha messo. */
  cats(): Map<number, string> {
    const out = new Map<number, string>()
    if (!this.shared) { for (const x of this.me.cats) out.set(x.c, this.pid); return out }
    const best = new Map<number, number>()
    for (const id of this.room!.roster.slice().sort()) for (const x of this.live(id)?.cats ?? [])
      if (this.solution.includes(x.c) && x.t < (best.get(x.c) ?? Infinity)) { best.set(x.c, x.t); out.set(x.c, id) }
    return out
  }
  /** Caselle dove si è sbagliato: lì il gatto non c'è di sicuro, quindi la X resta (rossa). */
  wrongs(): Set<number> {
    return new Set((this.room!.mode === 'coop' ? this.room!.roster : [this.pid]).flatMap(id => (this.live(id)?.errs ?? []).map(e => e.c)))
  }
  crosses(): Set<number> {
    const src = this.room!.mode === 'coop' ? this.room!.roster : [this.pid]
    const best = new Map<number, [number, number]>()
    for (const id of src) for (const [c, m] of Object.entries(this.live(id)?.marks ?? {}))
      if (m[1] > (best.get(+c)?.[1] ?? -1)) best.set(+c, m)
    return new Set([...[...best].filter(([, m]) => m[0]).map(([c]) => c), ...this.wrongs()])
  }

  // ---------- Vite e aiuti ----------
  get maxLives() {
    const r = this.room!
    if (r.mode === 'conquista') return 0
    if (r.mode === 'coop') return Math.min(5, (r.roster.some(id => r.easy[id]) ? 5 : 3) + r.gift)
    return (r.easy[this.pid] ? 5 : 3) + r.gift
  }
  get errors() {
    if (this.room!.mode !== 'coop') return this.me.errs.length
    return this.wrongs().size
  }
  get lives() { return Math.max(0, this.maxLives - this.errors) }
  /** Lampadina, topolino e gatto ci sono solo quando non si gareggia: da soli e tutti insieme. */
  get helpful() { return this.room!.mode === 'solo' || this.room!.mode === 'coop' }
  helps(): Used {
    const r = this.room!, plus = r.easy[this.pid] ? 2 : 0
    if (!this.helpful) return { bulb: 0, mouse: 0, cat: 0 }
    return { bulb: Math.max(0, 3 + plus - this.used.bulb), mouse: Math.max(0, 3 + plus - this.used.mouse), cat: Math.max(0, 1 + plus - this.used.cat) }
  }
  get myStart() { return this.room!.startAt + (this.room!.delay[this.pid] ?? 0) }
  get blockedUntil() { const e = this.me.errs.at(-1); return this.room!.mode === 'conquista' && e ? e.t + BLOCK_MS : 0 }
  get canPlay() {
    const r = this.room, t = this.now()
    return !!r && r.phase === 'play' && this.playing && !this.me.done && !this.me.out && t >= this.myStart && t >= this.blockedUntil && !(this.timed && t >= this.endAt) && !(r.mode === 'coop' && this.lives === 0)
  }

  // ---------- Mosse ----------
  /** Apre un tratto: tutto ciò che segue con stroke=true si annulla in un colpo solo. */
  beginStroke() { this.undoStack.push({ cells: [] }) }
  setMarks(cells: number[], v: 0 | 1, stroke = false) {
    if (!this.canPlay) return
    const cats = this.cats(), x = this.crosses(), bad = this.wrongs()
    const todo = cells.filter(c => !cats.has(c) && !bad.has(c) && x.has(c) !== !!v)
    if (!todo.length) return
    if (!stroke || !this.undoStack.length) this.undoStack.push({ cells: [] })
    const top = this.undoStack.at(-1)!
    for (const c of todo) { top.cells.push([c, v ? 0 : 1]); this.me.marks[c] = [v, this.now()] }
    this.changed(true)
  }
  undo() {
    if (!this.canPlay) return
    const cats = this.cats()
    // Insieme: non si annulla ciò che nel frattempo ha cambiato un altro.
    const others = this.room!.mode === 'coop' ? this.room!.roster.filter(id => id !== this.pid) : []
    const newer = (c: number) => others.some(id => (this.live(id)?.marks[c]?.[1] ?? -1) > (this.me.marks[c]?.[1] ?? -1))
    // I tratti che non cambierebbero più nulla si saltano, così ogni tocco su Annulla si vede.
    for (let u = this.undoStack.pop(); u; u = this.undoStack.pop()) {
      const x = this.crosses()
      const todo = u.cells.reverse().filter(([c, v]) => !cats.has(c) && !this.wrongs().has(c) && !newer(c) && x.has(c) !== !!v)
      if (!todo.length) continue
      for (const [c, v] of todo) this.me.marks[c] = [v, this.now()]
      this.changed()
      return
    }
  }
  placeCat(c: number, helped = false): 'ok' | 'no' | 'gia' | null {
    if (!this.canPlay || this.cats().has(c)) return null
    const r = this.room!, t = this.now()
    if (!this.solution.includes(c)) {
      if (this.me.errs.some(e => e.c === c) && r.mode !== 'conquista') return 'gia'
      this.me.errs.push({ c, t })
      this.me.marks[c] = [1, t]
      if (r.mode !== 'conquista' && r.mode !== 'coop' && this.lives === 0) this.me.out = t
      this.changed()
      return 'no'
    }
    this.me.marks[c] = [0, t]   // niente X nascosta sotto il gatto
    this.me.cats.push(helped ? { c, t, h: 1 } : { c, t })
    if (r.mode === 'dispetti' && !helped && this.me.cats.filter(x => !x.h).length % 2 === 0 && this.powers.length < 3)
      this.powers.push((['nebbia', 'gatto', 'sbiadito'] as Power[])[Math.floor(this.env.random() * 3)])
    if (!this.shared && this.me.cats.length === this.n) {
      this.me.done = t
      const e = this.timed && this.earned(), run = this.me.run
      if (e) this.me.run = { ...run, pts: run.pts + e.pts, grids: run.grids + 1, clean: run.clean + (e.clean ? 1 : 0), t }
    }
    this.changed()
    return 'ok'
  }
  useBulb(): Step | null {
    if (!this.canPlay || !this.helps().bulb) return null
    const s = hint(this.grid, this.solution, this.cats().keys(), this.crosses())
    if (s) { this.used.bulb++; this.changed() }
    return s
  }
  /** Quante X ha messo il topolino (0: niente da fare, l'aiuto non si consuma). */
  useMouse(): number {
    if (!this.canPlay || !this.helps().mouse) return 0
    const x = this.crosses()
    const cells = obvious(this.grid, this.cats().keys()).filter(c => !x.has(c))
    if (cells.length) { this.used.mouse++; this.setMarks(cells, 1) }
    return cells.length
  }
  useCat(): number {
    if (!this.canPlay || !this.helps().cat) return -1
    const have = this.cats()
    const left = this.solution.filter(c => !have.has(c))
    if (!left.length) return -1
    const c = left[Math.floor(this.env.random() * left.length)]
    this.used.cat++
    this.placeCat(c, true)
    return c
  }

  targets() { return this.room!.roster.filter(id => { const s = this.live(id); return id !== this.pid && s && !s.calm && !s.done && !s.out && this.isOnline(id) }) }
  cast(i: number, to: string) {
    const p = this.powers[i]
    // Anche chi ha già finito può usare i dispetti rimasti.
    if (!p || this.room!.phase !== 'play' || !this.playing || this.now() < this.myStart || !this.targets().includes(to)) return false
    this.powers.splice(i, 1)
    this.me.casts.push({ id: uid(this.env.random), p, to, t: this.now() })
    this.changed()
    return true
  }
  /** Dispetti attivi su di me in questo momento. */
  curses(): (Cast & { from: string })[] {
    if (this.room?.mode !== 'dispetti' || this.me.done || this.me.out) return []
    const t = this.now()
    return this.room.roster.flatMap(id => (this.live(id)?.casts ?? []).filter(c => c.to === this.pid && t < c.t + POWER_MS[c.p]).map(c => ({ ...c, from: id })))
  }
  react(e: string) { this.me.react = { e, t: this.now() }; this.changed() }

  /** Istante in cui il round si chiude perché qualcuno ha già finito. */
  get deadline() {
    const r = this.room!
    if (this.shared || r.mode === 'solo' || r.mode === 'tempo') return 0
    const d = r.roster.map(id => this.live(id)?.done ?? 0).filter(Boolean)
    return d.length ? Math.min(...d) + LAST_CALL[r.diff] : 0
  }

  // ---------- Fine round ----------
  private pause(ms: number) { if (ms > 3000 && this.room?.phase === 'play' && !this.me.done && !this.me.out) this.room = { ...this.room, startAt: this.room.startAt + ms } }
  tick() {
    const t = this.env.now()
    if (this.room?.mode === 'solo') {
      if (this.lastTick) this.pause(t - this.lastTick)
      if (this.room.startAt > t) this.room = { ...this.room, startAt: t }   // orologio spostato indietro
      this.lastTick = t
      if (t - this.savedAt > 2000) this.unsaved = true
    }
    if (this.room?.mode !== 'solo') {
      const slept = this.lastTick > 0 && t - this.lastTick > 5000
      if (slept || !this.env.connected()) this.awake = t
      this.lastTick = t
      if (slept) this.hello()
    }
    if (this.unsaved) this.persist()
    if (this.dirty) this.publish()
    if (t - this.lastSent > 4000) this.publish(true)
    if (this.leading && this.settled && t - this.lastRoom > 4000) this.sendRoom()
    if (t - this.lastPing > (this.bestRtt === Infinity ? 1500 : 20000)) this.ping()
    if (this.timed && this.room!.phase === 'play') {
      const end = this.me.done ? this.me.done + NEXT_MS : this.me.out ? this.me.out + LOST_MS : Infinity
      if (this.now() > end && this.now() < this.endAt) this.nextGrid()
      if (this.timeUp && this.leading && this.settled) this.closeTimed()
    }
    const r = this.room
    if (r && this.leading && this.settled && r.phase === 'play' && !this.timed && this.now() > r.startAt) {
      const res = this.judge()
      if (res) this.finish(res)
    }
    // Chi aveva il telefono bloccato alla partenza (o arriva adesso) entra subito, se nessuno ha già finito.
    if (r && r.mode !== 'solo' && this.leading && this.settled && this.room!.phase === 'play' && !this.deadline) {
      const late = this.online.filter(id => !r.roster.includes(id) && this.snapOf(id))
      if (late.length) this.setRoom({
        roster: [...r.roster, ...late], scores: { ...Object.fromEntries(late.map(id => [id, 0])), ...r.scores },
        names: { ...r.names, ...Object.fromEntries(late.map(id => [id, [this.who(id).name, this.who(id).fur] as [string, number]])) },
      })
    }
    // Una partita lasciata a metà ieri non deve bloccare la stanza oggi.
    if (r && r.mode !== 'solo' && this.leading && this.settled && r.phase !== 'lobby' && this.now() - r.startAt > (this.timed ? r.mins * 60000 + 24 * STALE_MS : STALE_MS)) this.toLobby()
  }
  private judge(force = false): Result | null {
    const r = this.room!, now = this.now()
    const rows = r.roster.map(id => ({ id, s: this.live(id), on: this.isOnline(id) }))
    const noErr = (id: string) => !this.live(id)?.errs.length
    if (r.mode === 'solo') return this.me.done ? { ok: true, pts: {}, order: [this.pid], clean: r.roster.filter(noErr) } : this.me.out ? { ok: false, pts: {}, order: [] } : null
    if (this.shared) {
      const cats = this.cats()
      const count = Object.fromEntries(r.roster.map(id => [id, 0]))
      for (const id of cats.values()) count[id]++
      const order = r.roster.slice().sort((a, b) => count[b] - count[a])
      // Insieme il merito è di tutti o di nessuno; in conquista serve almeno una zona.
      const clean = cats.size < r.n ? [] : r.mode === 'coop' ? (this.errors ? [] : r.roster) : r.roster.filter(id => count[id] && noErr(id))
      const zones = Object.fromEntries(r.roster.map(id => [id, count[id] + (clean.includes(id) ? cleanBonus(r.mode, r.roster.length) : 0)]))
      if (cats.size === r.n) {
        // Un attimo di attesa: potrebbe arrivare un gatto messo prima da un altro.
        const last = Math.max(...rows.flatMap(x => x.s?.cats.map(c => c.t) ?? []))
        return force || now > last + 1200 ? { ok: true, pts: zones, order, clean } : null
      }
      return force || (r.mode === 'coop' && this.lives === 0) ? { ok: r.mode === 'conquista' && cats.size > 0, pts: r.mode === 'coop' ? {} : count, order } : null
    }
    const end = (x: (typeof rows)[0]) => !!(x.s?.done || x.s?.out)
    const winners = rows.filter(x => x.s?.done).sort((a, b) => a.s!.done - b.s!.done || (a.id < b.id ? -1 : 1))
    const lastEnd = Math.max(...rows.map(x => x.s?.done || x.s?.out || 0))
    // Chi è scollegato ha 15 secondi per tornare, poi non si aspetta più.
    const here = rows.filter(x => x.on)
    const gone = here.length > 0 && here.every(end) && now > lastEnd + 15000
    if (!rows.every(end) && !gone && !(winners.length && now > this.deadline) && !force) return null
    if (now < lastEnd + 800 && !force) return null
    const pts: Record<string, number> = {}
    const clean = winners.map(w => w.id).filter(noErr)
    winners.forEach((w, i) => { pts[w.id] = Math.max(1, r.roster.length - i) + (clean.includes(w.id) ? cleanBonus(r.mode, r.roster.length) : 0) })
    return { ok: winners.length > 0, pts, order: winners.map(w => w.id), clean }
  }
}
