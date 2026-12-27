// Trasporto: tre broker MQTT pubblici usati insieme (basta che ne funzioni uno;
// l'ultimo è sulla porta 443, che passa anche dalle reti più chiuse).
// I messaggi sono cifrati con AES-GCM; la chiave si ricava dal codice della stanza, lo stesso che sta dopo il # del link.
import { L } from './i18n'
import mqtt, { type MqttClient } from 'mqtt'
import type { Envelope } from './session'

export const DEFAULT_BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt', 'wss://mqtt.eclipseprojects.io:443/mqtt']

export const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

export const newId = () => b64(crypto.getRandomValues(new Uint8Array(16))).slice(0, 10)
/** Lettere e numeri che non si confondono a voce o a mano: niente O e 0, I, L e 1, U e V. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTWXYZ23456789'
export const isCode = (s: string) => s.length === 6 && [...s].every(c => ALPHABET.includes(c))
export function newCode() {
  let s = ''
  while (s.length < 6) { const n = crypto.getRandomValues(new Uint8Array(1))[0]; if (n < 232) s += ALPHABET[n % 29] }   // 232 = 29 × 8: tutte ugualmente probabili
  return s
}
/** Codice scritto a mano (minuscole, spazi, trattini) o link incollato per intero. Vuoto se non è valido. */
export function readCode(text: string) {
  const t = text.trim(), h = t.includes('#') ? t.slice(t.lastIndexOf('#') + 1).split(/\s/)[0] : t
  if (/^[\w-]{22}$/.test(h)) return h
  const c = h.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return isCode(c) ? c : ''
}
export const showCode = (s: string) => isCode(s) ? `${s.slice(0, 3)} ${s.slice(3)}` : ''
/** Le stanze create prima dei codici hanno una chiave di 22 caratteri: valgono ancora. */
export const validSecret = (s: string) => isCode(s) || /^[\w-]{22}$/.test(s)
/** Dal codice corto alla chiave, con un calcolo lento apposta: provarli tutti costa troppo. */
async function keyBytes(secret: string) {
  if (!isCode(secret)) return unb64(secret)
  const enc = new TextEncoder(), base = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('gattini-in-fila:stanza'), iterations: 250000 }, base, 128))
}

interface Link { url: string; client: MqttClient; heard: number }
const SILENCE_MS = 12000

export function brokers() {
  try { const own = JSON.parse(localStorage.getItem('gattini.brokers') ?? 'null'); if (Array.isArray(own) && own.length) return own as string[] } catch { /* si usano quelli predefiniti */ }
  return DEFAULT_BROKERS
}

export class Net {
  private kept = new Set<string>()   // copie lasciate sui broker da questa stanza
  private links: Link[] = []
  private queue: Promise<unknown> = Promise.resolve()
  private timer = 0
  private lastCheck = Date.now()
  private constructor(private key: CryptoKey, private topic: string, private me: string, private on: { message(e: Envelope, kept: boolean): void; status(): void; ready(): void }) {}

  static async open(secret: string, me: string, message: (e: Envelope, kept: boolean) => void, status: () => void, ready: () => void) {
    const raw = await keyBytes(secret)
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
    const label = new Uint8Array([...new TextEncoder().encode('gattini-in-fila:'), ...raw])
    const topic = 'gattini/' + b64(new Uint8Array(await crypto.subtle.digest('SHA-256', label))).slice(0, 24)
    const net = new Net(key, topic, me, { message, status, ready })
    for (const url of brokers()) net.links.push(net.connect(url))
    net.timer = window.setInterval(() => net.check(), 2000)
    return net
  }

  private connect(url: string): Link {
    const client = mqtt.connect(url, { reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 25, clean: true, queueQoSZero: false })
    const link: Link = { url, client, heard: Date.now() }
    client.on('connect', () => { link.heard = Date.now(); client.subscribe(`${this.topic}/#`, err => { this.on.status(); if (!err) this.on.ready() }) })
    client.on('close', () => this.on.status())
    client.on('error', () => this.on.status())
    let inbox: Promise<unknown> = Promise.resolve()
    client.on('message', (t, data, p) => {
      if (!data.length) return
      if (p.retain) this.kept.add(t)
      inbox = inbox.then(async () => {
        const e = await this.decrypt(data)
        if (e?.id === this.me) { if (!p.retain) link.heard = Date.now() }   // solo l'eco prova che anche l'invio funziona
        else if (e) this.on.message(e, p.retain)
      }).catch(err => console.error(err))
    })
    return link
  }
  /** Il broker ci rimanda anche i nostri messaggi, almeno uno ogni 4 secondi: se tace, il collegamento
   *  è morto anche se il telefono lo crede vivo (tipico dopo il blocco schermo). Si rifà da capo. */
  private check(patience = SILENCE_MS) {
    const now = Date.now(), slept = now - this.lastCheck > 6000
    this.lastCheck = now
    if (slept) { this.wake(); return }
    this.links = this.links.map(l => {
      if (!l.client.connected || now - l.heard < patience) return l
      l.client.removeAllListeners('message'); l.client.removeAllListeners('close')
      l.client.end(true)
      return this.connect(l.url)
    })
  }
  get connected() { return this.links.some(l => l.client.connected) }
  /** Per capire che succede quando non ci si collega: broker per broker. */
  report() { return this.links.map(l => `${new URL(l.url).hostname}: ${l.client.connected ? 'ok' : L('non risponde', 'no answer')}`) }
  /** Di nuovo in primo piano: entro 3 secondi si deve sentire l'eco del saluto appena mandato. */
  wake() {
    this.lastCheck = Date.now()
    for (const l of this.links) l.heard = Date.now() - SILENCE_MS + 3500
  }

  /** Stanza e schede hanno ciascuna il suo indirizzo, così la copia lasciata sul broker è sempre una sola. */
  send(e: Envelope, keep?: boolean) {
    const to = `${this.topic}/${e.m.k === 'room' ? 'stanza' : e.id}`
    this.queue = this.queue.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(e))))
      const out = new Uint8Array(12 + body.length)
      out.set(iv); out.set(body, 12)
      for (const l of this.links) if (l.client.connected) {
        if (keep === false && this.kept.has(to)) l.client.publish(to, '', { retain: true })
        l.client.publish(to, out as never, { retain: keep === true })
      }
      if (keep === true) this.kept.add(to); else if (keep === false) this.kept.delete(to)
    }).catch(() => {})
  }
  private async decrypt(data: Uint8Array): Promise<Envelope | null> {
    try {
      const u = new Uint8Array(data)
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, this.key, u.slice(12))))
    } catch { return null }   // traffico di altri sul broker pubblico
  }
  close() { clearInterval(this.timer); this.queue.then(() => this.links.forEach(l => l.client.end())) }
}
