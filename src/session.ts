// Stato della partita. Ogni giocatore pubblica solo la propria "scheda" (Snap) completa;
// la stanza (Room) è scritta da chi conduce. Tutto il resto si calcola da questi dati,
// quindi un messaggio perso si ripara da solo con la scheda successiva.
import { type Grid, decodeGrid, encodeGrid, generate, hint, mulberry32, obvious, solve, type Step } from './game'

export type Mode = 'solo' | 'gara' | 'conquista' | 'dispetti' | 'coop'
export type Diff = 'morbida' | 'giusta' | 'tosta'
export type Power = 'nebbia' | 'gatto' | 'sbiadito'

export const SIZES: Record<Diff, number[]> = {
  morbida: [6, 6, 7, 7, 8],
  giusta: [6, 7, 8, 9, 9],
  tosta: [8, 9, 10, 10, 10],
}
export const POWER_MS: Record<Power, number> = { nebbia: 9000, gatto: 9000, sbiadito: 8000 }
export const BLOCK_MS = 5000
export const LAST_CALL_MS = 90000
const ONLINE_MS = 13000
const COUNTDOWN_MS = 4000

export interface CatMark { c: number; t: number; h?: 1 }
export interface Cast { id: string; p: Power; to: string; t: number }
export interface Snap {
  name: string; fur: number; calm: boolean      // calm: niente dispetti
  key: string                                   // partita e round a cui si riferisce
  cats: CatMark[]; errs: { c: number; t: number }[]
  marks: Record<number, [number, number]>       // casella -> [1 X / 0 vuota, quando]
  casts: Cast[]
  done: number; out: number
  react: { e: string; t: number } | null
}
export interface Result { ok: boolean; pts: Record<string, number>; order: string[] }
export interface Room {
  v: number; by: string; host: string
  phase: 'lobby' | 'play' | 'result' | 'final'
  gid: string; mode: Mode; diff: Diff; rounds: number; round: number
  n: number; grid: string; startAt: number
  roster: string[]; delay: Record<string, number>; easy: Record<string, boolean>
  handicap: boolean; stake: string
  scores: Record<string, number>; passed: number; last: Result | null
}
export interface Used { bulb: number; mouse: number; cat: number }
export type Msg =
  | { k: 'room'; room: Room }
  | { k: 'snap'; snap: Snap }
  | { k: 'hello' } | { k: 'bye' }
  | { k: 'ping'; t: number } | { k: 'pong'; to: string; t: number; h: number }
export interface Envelope { id: string; s: number; m: Msg }

export interface Env {
  send(e: Envelope): void
  now(): number
  connected(): boolean
  random(): number
  load(key: string): string | null
  save(key: string, v: string): void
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
  private cache = { s: '', grid: null as Grid | null, sol: [] as number[] }

  constructor(readonly pid: string, name: string, fur: number, calm: boolean, readonly env: Env, readonly store: string) {
    this.awake = env.now()
    this.me = { name, fur, calm, key: '', react: null, ...emptyRound() }
    const raw = env.load(store)
    if (raw) try {
      const o = JSON.parse(raw)
      this.room = o.room
      this.me = { ...this.me, ...o.me, name, fur, calm, react: null }
      this.used = o.used; this.powers = o.powers
    } catch { /* salvataggio illeggibile: si riparte da zero */ }
  }

  // ---------- Orologio, rete ----------
  /** Ora comune alla stanza (quella di chi l'ha creata). */
  now() { return this.env.now() + this.offset }

  private emit(m: Msg) {
    this.seq = Math.max(this.seq + 1, this.env.now())
    this.env.send({ id: this.pid, s: this.seq, m })
  }
  hello() { this.emit({ k: 'hello' }); this.publish(true); this.bestRtt = Infinity; this.ping() }
  bye() { this.emit({ k: 'bye' }) }
  private ping() { this.lastPing = this.env.now(); if (this.room?.host !== this.pid) this.emit({ k: 'ping', t: this.env.now() }) }

  private sendRoom() { this.lastRoom = this.env.now(); this.emit({ k: 'room', room: this.room! }) }

  private publish(force = false) {
    if (!force && this.env.now() - this.lastSent < 150) { this.dirty = true; return }
    this.dirty = false
    this.lastSent = this.env.now()
    this.emit({ k: 'snap', snap: this.me })
  }
  private changed() {
    this.env.save(this.store, JSON.stringify({ room: this.room, me: this.me, used: this.used, powers: this.powers }))
    this.publish()
    this.onChange()
  }

  receive(e: Envelope) {
    if (e.id === this.pid) return
    const m = e.m
    // I messaggi arrivano da due broker: i doppioni e quelli superati si scartano.
    const kind = e.id + m.k
    if (e.s <= (this.lastSeq.get(kind) ?? 0)) return
    this.lastSeq.set(kind, e.s)
    const peer = this.peers.get(e.id)
    if (peer) peer.seen = this.env.now()
    if (m.k === 'snap') this.peers.set(e.id, { snap: m.snap, seen: this.env.now() })
    else if (m.k === 'room') this.adopt(m.room)
    else if (m.k === 'hello') {
      this.publish(true)
      if (this.room) this.sendRoom()
    } else if (m.k === 'bye') { if (peer) peer.seen = -Infinity }
    else if (m.k === 'ping') { if (this.room?.host === this.pid) this.emit({ k: 'pong', to: e.id, t: m.t, h: this.env.now() }) }
    else if (m.k === 'pong' && m.to === this.pid) {
      const rtt = this.env.now() - m.t
      if (rtt < this.bestRtt) { this.bestRtt = rtt; this.offset = m.h - (m.t + this.env.now()) / 2 }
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
    const key = this.key
    if (this.room!.phase === 'lobby' || key === this.me.key) return
    this.me = { ...this.me, ...emptyRound(), key }
    this.used = { bulb: 0, mouse: 0, cat: 0 }
    this.powers = []
    this.undoStack = []
  }

  // ---------- Stanza ----------
  get key() { return this.room ? `${this.room.gid}:${this.room.round}` : '' }

  create(mode: Mode) {
    this.awake = -Infinity
    this.room = {
      v: 1, by: this.pid, host: this.pid, phase: 'lobby', gid: '', mode, diff: 'giusta', rounds: 5, round: 0,
      n: 6, grid: '', startAt: 0, roster: [], delay: {}, easy: {}, handicap: true, stake: '', scores: {}, passed: 0, last: null,
    }
    this.changed()
  }
  configure(p: Partial<Pick<Room, 'mode' | 'diff' | 'rounds' | 'easy' | 'handicap' | 'stake'>>) { if (this.leading) this.setRoom(p) }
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
  /** Scheda di un giocatore solo se riguarda il round in corso. */
  live(id: string): Snap | undefined { const s = this.snapOf(id); return s?.key === this.key ? s : undefined }
  get playing() { return !!this.room && this.room.roster.includes(this.pid) }
  get shared() { return this.room?.mode === 'coop' || this.room?.mode === 'conquista' }

  startMatch() {
    if (!this.leading) return
    const scores: Record<string, number> = {}
    for (const id of this.online) scores[id] = 0
    this.setRoom({ gid: uid(this.env.random), scores, passed: 0, last: null, ...this.newRound(1, scores) })
  }
  private newRound(round: number, scores: Record<string, number>): Partial<Room> {
    const r = this.room!
    const list = SIZES[r.diff]
    const n = r.mode === 'solo' ? Math.min(10, 6 + Math.floor((round - 1) / 4)) : list[Math.min(list.length - 1, Math.floor(((round - 1) / r.rounds) * list.length))]
    const g = generate(n, mulberry32(Math.floor(this.env.random() * 2 ** 32)), r.diff === 'morbida' ? 1 : n > 7 ? 3 : 2, r.diff === 'morbida' ? 3 : 4)
    const roster = this.online
    const all = Object.fromEntries(roster.map(id => [id, scores[id] ?? 0]))
    const min = Math.min(...Object.values(all))
    const step = r.mode === 'conquista' ? 1000 : 3000
    const delay = Object.fromEntries(roster.map(id => [id, r.handicap && r.mode !== 'coop' && r.mode !== 'solo' ? Math.min(12000, (all[id] - min) * step) : 0]))
    return { phase: 'play', round, n, grid: encodeGrid(g), roster, delay, scores: { ...scores, ...all }, startAt: this.now() + (r.mode === 'solo' ? 0 : COUNTDOWN_MS) }
  }
  startSolo(level: number) { this.setRoom({ gid: uid(this.env.random), last: null, ...this.newRound(level, {}) }) }
  retrySolo() { this.setRoom({ gid: uid(this.env.random), phase: 'play', last: null, startAt: this.now() }) }
  next() {
    const r = this.room
    if (!r || !this.leading || r.phase !== 'result') return
    if (r.round >= r.rounds || (r.mode === 'coop' && !r.last!.ok)) this.setRoom({ phase: 'final' })
    else this.setRoom({ ...this.newRound(r.round + 1, r.scores), last: null })
  }
  toLobby() { if (this.leading) this.setRoom({ phase: 'lobby' }) }

  // ---------- Griglia ----------
  private get parsed() {
    const s = this.room!.grid
    if (this.cache.s !== s) {
      const grid = decodeGrid(this.room!.n, s)
      this.cache = { s, grid, sol: solve(grid, 1)[0] }
    }
    return this.cache
  }
  get grid() { return this.parsed.grid! }
  get solution() { return this.parsed.sol }

  /** Gatti giusti visibili a me: casella -> chi l'ha messo. */
  cats(): Map<number, string> {
    const out = new Map<number, string>()
    if (!this.shared) { for (const x of this.me.cats) out.set(x.c, this.pid); return out }
    const best = new Map<number, number>()
    for (const id of this.room!.roster.slice().sort()) for (const x of this.live(id)?.cats ?? [])
      if (x.t < (best.get(x.c) ?? Infinity)) { best.set(x.c, x.t); out.set(x.c, id) }
    return out
  }
  crosses(): Set<number> {
    const src = this.room!.mode === 'coop' ? this.room!.roster : [this.pid]
    const best = new Map<number, [number, number]>()
    for (const id of src) for (const [c, m] of Object.entries(this.live(id)?.marks ?? {}))
      if (m[1] > (best.get(+c)?.[1] ?? -1)) best.set(+c, m)
    return new Set([...best].filter(([, m]) => m[0]).map(([c]) => c))
  }

  // ---------- Vite e aiuti ----------
  get maxLives() {
    const r = this.room!
    if (r.mode === 'conquista') return 0
    if (r.mode === 'coop') return r.roster.some(id => r.easy[id]) ? 5 : 3
    return r.easy[this.pid] ? 5 : 3
  }
  get errors() {
    if (this.room!.mode !== 'coop') return this.me.errs.length
    return new Set(this.room!.roster.flatMap(id => (this.live(id)?.errs ?? []).map(e => e.c))).size
  }
  get lives() { return Math.max(0, this.maxLives - this.errors) }
  helps(): Used {
    const r = this.room!, plus = r.easy[this.pid] ? 2 : 0
    if (r.mode === 'conquista') return { bulb: 0, mouse: 0, cat: 0 }
    return { bulb: Math.max(0, 3 + plus - this.used.bulb), mouse: Math.max(0, 3 + plus - this.used.mouse), cat: Math.max(0, 1 + plus - this.used.cat) }
  }
  get myStart() { return this.room!.startAt + (this.room!.delay[this.pid] ?? 0) }
  get blockedUntil() { const e = this.me.errs.at(-1); return this.room!.mode === 'conquista' && e ? e.t + BLOCK_MS : 0 }
  get canPlay() {
    const r = this.room, t = this.now()
    return !!r && r.phase === 'play' && this.playing && !this.me.done && !this.me.out && t >= this.myStart && t >= this.blockedUntil && !(r.mode === 'coop' && this.lives === 0)
  }

  // ---------- Mosse ----------
  setMarks(cells: number[], v: 0 | 1, stroke = false) {
    if (!this.canPlay) return
    const cats = this.cats(), x = this.crosses()
    const todo = cells.filter(c => !cats.has(c) && x.has(c) !== !!v)
    if (!todo.length) return
    if (!stroke || !this.undoStack.length) this.undoStack.push({ cells: [] })
    const top = this.undoStack.at(-1)!
    for (const c of todo) { top.cells.push([c, v ? 0 : 1]); this.me.marks[c] = [v, this.now()] }
    this.changed()
  }
  undo() {
    if (!this.canPlay) return
    const u = this.undoStack.pop()
    if (!u) return
    const cats = this.cats()
    for (const [c, v] of u.cells.reverse()) if (!cats.has(c)) this.me.marks[c] = [v, this.now()]
    this.changed()
  }
  placeCat(c: number, helped = false): 'ok' | 'no' | null {
    if (!this.canPlay || this.cats().has(c)) return null
    const r = this.room!, t = this.now()
    if (!this.solution.includes(c)) {
      if (this.me.errs.some(e => e.c === c) && r.mode !== 'conquista') return null
      this.me.errs.push({ c, t })
      this.me.marks[c] = [1, t]
      if (r.mode !== 'conquista' && r.mode !== 'coop' && this.lives === 0) this.me.out = t
      this.changed()
      return 'no'
    }
    this.me.cats.push(helped ? { c, t, h: 1 } : { c, t })
    if (r.mode === 'dispetti' && !helped && this.me.cats.filter(x => !x.h).length % 2 === 0 && this.powers.length < 3)
      this.powers.push((['nebbia', 'gatto', 'sbiadito'] as Power[])[Math.floor(this.env.random() * 3)])
    if (!this.shared && this.me.cats.length === r.n) this.me.done = t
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
    if (!p || !this.canPlay || !this.targets().includes(to)) return false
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
    if (this.shared || r.mode === 'solo') return 0
    const d = r.roster.map(id => this.live(id)?.done ?? 0).filter(Boolean)
    return d.length ? Math.min(...d) + LAST_CALL_MS : 0
  }

  // ---------- Fine round ----------
  tick() {
    const t = this.env.now()
    if (this.room?.mode !== 'solo') {
      const slept = this.lastTick > 0 && t - this.lastTick > 5000
      if (slept || !this.env.connected()) this.awake = t
      this.lastTick = t
      if (slept) this.hello()
    }
    if (this.dirty) this.publish()
    if (t - this.lastSent > 4000) this.publish(true)
    if (this.leading && this.settled && t - this.lastRoom > 4000) this.sendRoom()
    if (t - this.lastPing > (this.bestRtt === Infinity ? 1500 : 20000)) this.ping()
    const r = this.room
    if (r && this.leading && this.settled && r.phase === 'play' && this.now() > r.startAt) {
      const res = this.judge()
      if (res) {
        const scores = { ...r.scores }
        for (const [id, p] of Object.entries(res.pts)) scores[id] = (scores[id] ?? 0) + p
        this.setRoom({ phase: 'result', last: res, scores, passed: r.passed + (res.ok ? 1 : 0) })
      }
    }
  }
  private judge(): Result | null {
    const r = this.room!, now = this.now()
    const rows = r.roster.map(id => ({ id, s: this.live(id), on: this.isOnline(id) }))
    if (r.mode === 'solo') return this.me.done ? { ok: true, pts: {}, order: [this.pid] } : this.me.out ? { ok: false, pts: {}, order: [] } : null
    if (this.shared) {
      const cats = this.cats()
      const count = Object.fromEntries(r.roster.map(id => [id, 0]))
      for (const id of cats.values()) count[id]++
      const order = r.roster.slice().sort((a, b) => count[b] - count[a])
      if (cats.size === r.n) {
        // Un attimo di attesa: potrebbe arrivare un gatto messo prima da un altro.
        const last = Math.max(...rows.flatMap(x => x.s?.cats.map(c => c.t) ?? []))
        return now > last + 1200 ? { ok: true, pts: count, order } : null
      }
      return r.mode === 'coop' && this.lives === 0 ? { ok: false, pts: {}, order } : null
    }
    const end = (x: (typeof rows)[0]) => !!(x.s?.done || x.s?.out)
    const winners = rows.filter(x => x.s?.done).sort((a, b) => a.s!.done - b.s!.done || (a.id < b.id ? -1 : 1))
    const over = rows.every(end) || (winners.length ? now > this.deadline : rows.some(x => x.on) && rows.filter(x => x.on).every(end))
    if (!over) return null
    const lastEnd = Math.max(...rows.map(x => x.s?.done || x.s?.out || 0))
    if (now < lastEnd + 800) return null
    const pts: Record<string, number> = {}
    winners.forEach((w, i) => { pts[w.id] = Math.max(1, r.roster.length - i) })
    return { ok: winners.length > 0, pts, order: winners.map(w => w.id) }
  }
}
