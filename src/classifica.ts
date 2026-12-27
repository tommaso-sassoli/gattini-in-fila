// Classifica pubblica senza server: ogni telefono lascia sui broker la propria scheda, con i punti ora per ora
// degli ultimi 7 giorni. La scheda è firmata: nessuno può scrivere al posto di un altro. Chi apre la classifica
// rimette sui broker le schede che lì mancano, così sopravvivono anche se uno di loro si svuota.
import mqtt, { type MqttClient } from 'mqtt'
import { b64, brokers, unb64 } from './net'

const TOPIC = 'gattini/classifica-1/', HOUR = 3600_000, WEEK = 168, MAX_BYTES = 9000, MAX_PLAYERS = 500
type Hour = [number, number, number, number]           // ora, punti, griglie, griglie senza errori
export interface Player { id: string; name: string; fur: number; at: number; hours: Hour[]; t: number }
export interface Rank { id: string; name: string; fur: number; at: number; pts: number; grids: number; clean: number; me: boolean }
interface Store { get(k: string): string | null; set(k: string, v: string): void }

const int = (x: unknown, max: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= max
/** Scheda di qualcun altro: si tiene solo ciò che ha senso. Null se non è leggibile; senza ore se si è tolto. */
export function readPlayer(id: string, text: string, now: number): Player | null {
  try {
    const x = JSON.parse(text)
    if (typeof x.name !== 'string' || !int(x.fur, 5) || !int(x.at, 1e14) || !int(x.t, now + 24 * HOUR) || !Array.isArray(x.hours) || x.hours.length > WEEK + 2) return null
    const last = Math.floor(now / HOUR), seen = new Set<number>()
    const hours = (x.hours as Hour[]).filter(h => Array.isArray(h) && int(h[0], last + 1) && h[0] > last - WEEK && !seen.has(h[0]) && !!seen.add(h[0])
      && int(h[2], 400) && int(h[3], h[2]) && int(h[1], h[2] * 13))   // al massimo 13 punti a griglia
    const name = x.name.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim().slice(0, 14)
    return { id, name, fur: x.fur, at: Math.min(x.at, now), hours: name ? hours : [], t: x.t }
  } catch { return null }
}
export function ranking(players: Iterable<Player>, hours: number, now: number, me: string): Rank[] {
  const from = Math.floor(now / HOUR) - hours
  return [...players].map(p => {
    const h = p.hours.filter(x => x[0] > from), sum = (k: 1 | 2 | 3) => h.reduce((a, x) => a + x[k], 0)
    return { id: p.id, name: p.name, fur: p.fur, at: p.at, pts: sum(1), grids: sum(2), clean: sum(3), me: p.id === me }
  }).filter(x => x.pts > 0).sort((a, b) => b.pts - a.pts || a.grids - b.grids || a.at - b.at || (a.id < b.id ? -1 : 1))
}

const EC = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' }, enc = new TextEncoder()
const idOf = async (pub: string) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', unb64(pub) as BufferSource))).slice(0, 22)
/** Controlla firma e proprietario di una scheda arrivata dalla rete. */
export async function open(id: string, raw: string, now: number): Promise<Player | null> {
  try {
    const m = JSON.parse(raw)
    if (typeof m.d !== 'string' || await idOf(m.k) !== id) return null
    const key = await crypto.subtle.importKey('raw', unb64(m.k) as BufferSource, EC, false, ['verify'])
    return await crypto.subtle.verify(SIGN, key, unb64(m.s) as BufferSource, enc.encode(TOPIC + m.d)) ? readPlayer(id, m.d, now) : null
  } catch { return null }
}

interface Link { client: MqttClient; got: Map<string, number>; sent: number; ready: number }
export class Classifica {
  private links: Link[] = []
  private others = new Map<string, { p: Player; raw: string }>()
  private identity: Promise<{ id: string; pub: string; key: CryptoKey }> | null = null
  private watching = false
  private timer = 0
  private idle = 0
  private saving = 0
  me = ''
  onChange: () => void = () => {}
  constructor(private store: Store, private who: () => { name: string; fur: number }) {}

  get visible() { return this.store.get('classifica.no') !== '1' }
  get connected() { return this.links.some(l => l.client.connected) }
  /** Vero quando le schede hanno avuto il tempo di arrivare. */
  get loaded() { return this.links.some(l => l.ready && Date.now() - l.ready > 1500) }

  private mine(): { at: number; hours: Hour[] } {
    try { const x = JSON.parse(this.store.get('classifica.mie') ?? ''), from = Math.floor(Date.now() / HOUR) - WEEK; return { at: x.at, hours: x.hours.filter((h: Hour) => h[0] > from) } } catch { return { at: 0, hours: [] } }
  }
  /** Una griglia finita: vale subito qui, e parte per gli altri appena c'è rete. */
  record(pts: number, clean: boolean) {
    const m = this.mine(), h = Math.floor(Date.now() / HOUR)
    let x = m.hours.find(y => y[0] === h)
    if (!x) m.hours.push(x = [h, 0, 0, 0])
    x[1] += pts; x[2]++; if (clean) x[3]++
    this.store.set('classifica.mie', JSON.stringify({ at: Date.now(), hours: m.hours }))
    this.announce()
  }
  setVisible(v: boolean) { this.store.set('classifica.no', v ? '' : '1'); this.announce(true); this.onChange() }
  /** Manda la propria scheda e, se nessuno guarda la classifica, poi si scollega. */
  announce(force = false) {
    if (!force && (!this.visible || !this.mine().hours.length)) return
    this.dirty = Date.now()
    this.connect(); void this.push()
    clearTimeout(this.idle)
    this.idle = window.setTimeout(() => { if (!this.watching) this.disconnect() }, 45000)
  }
  private dirty = 0

  private identify() {
    return this.identity ??= (async () => {
      const old = this.store.get('classifica.chiave')
      if (old) try {
        const o = JSON.parse(old)
        return { id: this.me = await idOf(o.pub), pub: o.pub as string, key: await crypto.subtle.importKey('jwk', o.jwk, EC, false, ['sign']) }
      } catch { /* chiave rovinata: se ne fa una nuova */ }
      const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']) as CryptoKeyPair
      const pub = b64(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
      this.store.set('classifica.chiave', JSON.stringify({ pub, jwk: await crypto.subtle.exportKey('jwk', pair.privateKey) }))
      return { id: this.me = await idOf(pub), pub, key: pair.privateKey }
    })()
  }
  private async push() {
    if (!this.dirty) return
    const { id, pub, key } = await this.identify(), at = this.dirty, m = this.mine(), w = this.who()
    if (!this.links.some(l => l.client.connected && l.sent < at)) return
    // Chi si toglie lascia una scheda vuota: cancellarla non basterebbe, gli altri rimetterebbero quella vecchia.
    const d = JSON.stringify(this.visible ? { name: w.name, fur: w.fur, at: m.at, t: Date.now(), hours: m.hours } : { name: '', fur: 0, at: 0, t: Date.now(), hours: [] })
    const s = b64(new Uint8Array(await crypto.subtle.sign(SIGN, key, enc.encode(TOPIC + d)))), raw = JSON.stringify({ k: pub, d, s })
    for (const l of this.links) if (l.client.connected && l.sent < at) { l.sent = at; l.client.publish(TOPIC + id, raw, { retain: true, qos: 1 }) }
  }

  watch() {
    this.watching = true
    try { for (const [id, raw] of Object.entries(JSON.parse(this.store.get('classifica.altri') ?? '{}') as Record<string, string>)) void this.take(id, raw) } catch { /* si riparte da zero */ }
    void this.identify().then(() => this.onChange())
    this.connect()
    for (const l of this.links) if (l.client.connected) this.subscribe(l)
    this.announce()
    clearInterval(this.timer); this.timer = window.setInterval(() => this.mend(), 2500)
  }
  unwatch() { this.watching = false; clearInterval(this.timer); this.save(); this.announce(); if (!this.dirty) this.disconnect() }

  private connect() {
    if (this.links.length) return
    for (const url of brokers()) {
      const client = mqtt.connect(url, { reconnectPeriod: 4000, connectTimeout: 8000, keepalive: 30, clean: true, queueQoSZero: false })
      const link: Link = { client, got: new Map(), sent: 0, ready: 0 }
      this.links.push(link)
      client.on('connect', () => { if (this.watching) this.subscribe(link); void this.push(); this.onChange() })
      client.on('close', () => { link.ready = 0; this.onChange() })
      client.on('error', () => {})
      client.on('message', (topic, data) => { if (data.length && data.length <= MAX_BYTES) void this.take(topic.slice(TOPIC.length), new TextDecoder().decode(data as unknown as Uint8Array), link) })
    }
  }
  private subscribe(l: Link) { l.client.subscribe(TOPIC + '+', err => { if (!err) l.ready ||= Date.now() }) }
  private disconnect() { for (const l of this.links) l.client.end(); this.links = [] }

  private async take(id: string, raw: string, link?: Link) {
    const p = await open(id, raw, Date.now())
    if (!p) return
    if (link) link.got.set(id, Math.max(p.t, link.got.get(id) ?? 0))
    const old = this.others.get(id)
    if (id === this.me || (old && old.p.t >= p.t) || Date.now() - p.t > WEEK * HOUR || (!old && this.others.size >= MAX_PLAYERS)) return
    this.others.set(id, { p, raw })
    clearTimeout(this.saving); this.saving = window.setTimeout(() => this.save(), 1000)
    this.onChange()
  }
  private save() { if (this.others.size) this.store.set('classifica.altri', JSON.stringify(Object.fromEntries([...this.others].sort((a, b) => b[1].p.t - a[1].p.t).slice(0, 150).map(([id, x]) => [id, x.raw])))) }
  /** Rimette su ogni broker le schede che lì mancano o sono più vecchie. */
  private mend() {
    let n = 0
    for (const l of this.links) if (l.client.connected && l.ready && Date.now() - l.ready > 4000)
      for (const [id, x] of this.others) if ((l.got.get(id) ?? 0) < x.p.t && n++ < 20) { l.got.set(id, x.p.t); l.client.publish(TOPIC + id, x.raw, { retain: true }) }
    this.onChange()
  }
  rows(hours: number): Rank[] {
    const now = Date.now(), m = this.mine(), w = this.who(), list = [...this.others.values()].map(x => x.p).filter(p => p.id !== this.me)
    if (this.visible && w.name) list.push({ id: this.me || 'io', name: w.name, fur: w.fur, at: m.at, hours: m.hours, t: now })
    return ranking(list, hours, now, this.me || 'io')
  }
}
