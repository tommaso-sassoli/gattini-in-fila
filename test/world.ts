import { mulberry32 } from '../src/game'
import { Session, type Envelope, type Mode } from '../src/session'

/** Rete finta: ritardi, messaggi persi, orologi sballati, due broker (doppioni). */
export class World {
  t = 1_000_000
  rnd = mulberry32(5)
  q: { at: number; to: string; e: string }[] = []
  s = new Map<string, Session>()
  off = new Set<string>()
  group = new Map<string, number>()
  asleep = new Set<string>()
  disk = new Map<string, string>()
  kept = new Map<string, { id: string; e: string }>()
  constructor(public loss = 0) {}
  /** Come un broker vero: a chi si collega arrivano le copie lasciate dagli altri. */
  join(id: string) { const s = this.s.get(id)!; for (const k of this.kept.values()) if (k.id !== id) s.receive(JSON.parse(k.e), true); s.hello() }
  add(id: string, skew = 0) {
    const s = new Session(id, id, 0, false, {
      send: (e: Envelope, keep) => {
        if (this.off.has(id)) return
        const slot = e.m.k === 'room' ? 'stanza' : id
        if (keep) this.kept.set(slot, { id, e: JSON.stringify(e) }); else if (keep === false) this.kept.delete(slot)
        for (const o of this.s.keys()) if (o !== id && (this.group.get(o) ?? 0) === (this.group.get(id) ?? 0)) for (let k = 0; k < 2; k++)
          if (this.rnd() >= this.loss) this.q.push({ at: this.t + 30 + this.rnd() * 200, to: o, e: JSON.stringify(e) })
      },
      now: () => this.t + skew, connected: () => !this.off.has(id), random: this.rnd,
      load: k => this.disk.get(id + k) ?? null, save: (k, v) => { this.disk.set(id + k, v) },
    }, 'x')
    this.s.set(id, s)
    return s
  }
  run(ms: number) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 50
      const due = this.q.filter(m => m.at <= this.t)
      this.q = this.q.filter(m => m.at > this.t)
      for (const m of due) if (!this.off.has(m.to) && !this.asleep.has(m.to)) this.s.get(m.to)?.receive(JSON.parse(m.e))
      if (this.t % 250 === 0) for (const [id, s] of this.s) if (!this.off.has(id) && !this.asleep.has(id)) s.tick()
    }
  }
}

export function room(ids: string[], mode: Mode = 'gara', loss = 0, cfg: Parameters<Session['configure']>[0] = {}, skews: number[] = [], seed = 5) {
  const w = new World(loss); w.rnd = mulberry32(seed)
  const ps = ids.map((id, i) => w.add(id, skews[i] ?? i * 3000))
  ps[0].create(mode); for (const p of ps) p.hello()
  w.run(9000)
  ps[0].configure(cfg)
  w.run(1000)
  ps[0].startMatch(); w.run(9000)
  return { w, ps }
}
export const finish = (s: Session) => { for (const c of s.solution) if (!s.cats().has(c)) s.placeCat(c) }
export const wrongs = (s: Session) => [...Array(s.n ** 2).keys()].filter(x => !s.solution.includes(x))

