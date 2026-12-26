// Trasporto: due broker MQTT pubblici usati insieme (basta che ne funzioni uno).
// I messaggi sono cifrati con AES-GCM; la chiave sta solo dopo il # del link.
import mqtt, { type MqttClient } from 'mqtt'
import type { Envelope } from './session'

const DEFAULT_BROKERS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt']

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))

export const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(16)))
export const validSecret = (s: string) => /^[\w-]{22}$/.test(s)

export class Net {
  private clients: MqttClient[] = []
  private queue: Promise<unknown> = Promise.resolve()
  private constructor(private key: CryptoKey, private topic: string) {}

  static async open(secret: string, onMessage: (e: Envelope) => void, onStatus: () => void, onConnect: () => void) {
    const raw = unb64(secret)
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt'])
    const label = new Uint8Array([...new TextEncoder().encode('gattini-in-fila:'), ...raw])
    const topic = 'gattini/' + b64(new Uint8Array(await crypto.subtle.digest('SHA-256', label))).slice(0, 24)
    const net = new Net(key, topic)
    const brokers: string[] = JSON.parse(localStorage.getItem('gattini.brokers') ?? 'null') ?? DEFAULT_BROKERS
    for (const url of brokers) {
      const c = mqtt.connect(url, { reconnectPeriod: 2000, connectTimeout: 8000, keepalive: 25, clean: true, queueQoSZero: false })
      net.clients.push(c)
      c.on('connect', () => c.subscribe(topic, err => { onStatus(); if (!err) onConnect() }))
      c.on('close', onStatus)
      c.on('error', onStatus)
      let inbox: Promise<unknown> = Promise.resolve()
      c.on('message', (_t, data) => { inbox = inbox.then(async () => { const e = await net.decrypt(data); if (e) onMessage(e) }) })
    }
    return net
  }
  get connected() { return this.clients.some(c => c.connected) }
  /** Al rientro in primo piano il telefono può avere una connessione morta senza saperlo. */
  wake() { for (const c of this.clients) if (!c.connected) c.reconnect() }

  send(e: Envelope) {
    this.queue = this.queue.then(async () => {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(e))))
      const out = new Uint8Array(12 + body.length)
      out.set(iv); out.set(body, 12)
      for (const c of this.clients) if (c.connected) c.publish(this.topic, out as never)
    }).catch(() => {})
  }
  private async decrypt(data: Uint8Array): Promise<Envelope | null> {
    try {
      const u = new Uint8Array(data)
      return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, this.key, u.slice(12))))
    } catch { return null }   // traffico di altri sul broker pubblico
  }
  close() { this.queue.then(() => this.clients.forEach(c => c.end())) }
}
