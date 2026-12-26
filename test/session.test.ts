import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Deducer, connected, generate, hint, mulberry32, rate, solve } from '../src/game'
import { LAST_CALL_MS, Session, type Envelope } from '../src/session'

test('griglie: una soluzione, zone unite, risolvibili con la logica e con gli aiuti', () => {
  for (const n of [6, 7, 8, 9, 10]) for (let i = 0; i < 25; i++) {
    const g = generate(n, mulberry32(i * 31 + n))
    const sols = solve(g, 3)
    assert.equal(sols.length, 1)
    assert.ok(rate(g) > 0)
    for (let k = 0; k < n; k++) assert.ok(connected(g, k))
    // Ogni passo del deduttore è vero.
    const d = new Deducer(g)
    while (!d.done) {
      const s = d.next()!
      if (s.kind === 'cat') assert.ok(sols[0].includes(s.cells[0])); else assert.ok(!s.cells.some(c => sols[0].includes(c)))
      d.apply(s)
    }
    // Seguendo solo la lampadina si finisce.
    const cats: number[] = [], x = new Set<number>()
    for (let j = 0; cats.length < n; j++) {
      assert.ok(j < 300)
      const s = hint(g, sols[0], cats, x)!
      if (s.kind === 'cat') cats.push(s.cells[0]); else s.cells.forEach(c => x.add(c))
    }
  }
})

/** Rete finta: ritardi, messaggi persi, orologi sballati, due broker (doppioni). */
class World {
  t = 1_000_000
  rnd = mulberry32(5)
  q: { at: number; to: string; e: string }[] = []
  s = new Map<string, Session>()
  off = new Set<string>()
  disk = new Map<string, string>()
  constructor(public loss = 0) {}
  add(id: string, skew = 0) {
    const s = new Session(id, id, 0, false, {
      send: (e: Envelope) => {
        if (this.off.has(id)) return
        for (const o of this.s.keys()) if (o !== id) for (let k = 0; k < 2; k++)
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
      for (const m of due) if (!this.off.has(m.to)) this.s.get(m.to)?.receive(JSON.parse(m.e))
      if (this.t % 250 === 0) for (const [id, s] of this.s) if (!this.off.has(id)) s.tick()
    }
  }
}
function trio(mode: 'gara' | 'conquista' | 'dispetti' | 'coop', loss = 0.2) {
  const w = new World(loss)
  const a = w.add('a'), b = w.add('b', 7000), c = w.add('c', -40000)
  a.create(mode); a.hello(); b.hello(); c.hello()
  w.run(9000)
  a.startMatch()
  w.run(9000)
  for (const s of [a, b, c]) { assert.equal(s.room!.phase, 'play'); assert.deepEqual(s.room!.roster, ['a', 'b', 'c']); assert.ok(s.canPlay) }
  return { w, a, b, c }
}
const finish = (s: Session) => { for (const c of s.solution) assert.equal(s.placeCat(c), 'ok') }

test('gara: ordine d\'arrivo, punti e vantaggio nel round dopo', () => {
  const { w, a, b, c } = trio('gara')
  finish(b); w.run(1000); finish(a); w.run(1000); finish(c); w.run(6000)
  for (const s of [a, b, c]) { assert.equal(s.room!.phase, 'result'); assert.deepEqual(s.room!.scores, { a: 2, b: 3, c: 1 }) }
  a.next(); w.run(4500)
  assert.deepEqual(c.room!.delay, { a: 3000, b: 6000, c: 0 })
  assert.equal(c.me.cats.length, 0)
})

test('gara: chi non finisce in tempo prende zero, chi perde i pesciolini è fuori', () => {
  const { w, a, b, c } = trio('gara')
  const wrong = [...Array(36).keys()].filter(x => !b.solution.includes(x))
  for (const x of wrong.slice(0, 3)) assert.equal(b.placeCat(x), 'no')
  assert.equal(b.lives, 0); assert.ok(!b.canPlay)
  finish(a); w.run(LAST_CALL_MS + 8000)
  assert.deepEqual(c.room!.scores, { a: 3, b: 0, c: 0 })
})

test('coop: gatti, X e pesciolini in comune', () => {
  const { w, a, b, c } = trio('coop')
  const sol = a.solution
  a.placeCat(sol[0]); b.placeCat(sol[1]); c.setMarks([sol[2] === 30 ? 31 : 30], 1); w.run(5000)
  for (const s of [a, b, c]) { assert.equal(s.cats().size, 2); assert.equal(s.crosses().size, 1) }
  for (const x of sol.slice(2)) c.placeCat(x)
  w.run(6000)
  assert.equal(b.room!.phase, 'result'); assert.equal(b.room!.passed, 1)
})

test('conquista: la zona va a chi arriva prima, uguale per tutti', () => {
  const { w, a, b, c } = trio('conquista')
  const sol = a.solution
  b.placeCat(sol[0]); w.t += 300; a.placeCat(sol[0]); c.placeCat(sol[1]); w.run(5000)
  for (const s of [a, b, c]) assert.equal(s.cats().get(sol[0]), 'b')
  assert.equal(a.placeCat([...Array(36).keys()].find(x => !sol.includes(x))!), 'no')
  assert.ok(!a.canPlay); w.run(5200); assert.ok(a.canPlay)
  for (const x of sol.slice(2)) a.placeCat(x)
  w.run(8000)
  assert.deepEqual(c.room!.scores, { a: 4, b: 1, c: 1 })
})

test('dispetti: ogni due gatti un potere, che colpisce solo il bersaglio e scade', () => {
  const { w, a, b, c } = trio('dispetti')
  a.placeCat(a.solution[0]); assert.equal(a.powers.length, 0)
  a.placeCat(a.solution[1]); assert.equal(a.powers.length, 1)
  assert.ok(a.cast(0, 'c')); w.run(4500)
  assert.equal(c.curses().length, 1); assert.equal(b.curses().length, 0)
  w.run(9000); assert.equal(c.curses().length, 0)
  b.profile({ calm: true }); w.run(5000); assert.deepEqual(a.targets(), ['c'])
})

test('rientro: telefono spento e riaperto riprende dov\'era', () => {
  const { w, a, b } = trio('gara')
  b.placeCat(b.solution[0]); b.placeCat(b.solution[1])
  w.off.add('b'); w.run(20000); assert.ok(!a.isOnline('b'))
  w.off.delete('b')
  const b2 = w.add('b', 7000); b2.hello(); w.run(6000)
  assert.equal(b2.me.cats.length, 2); assert.ok(b2.canPlay); assert.ok(a.isOnline('b'))
})

test('sparisce chi ha creato la stanza: conduce un altro, poi rientra senza far danni', () => {
  const { w, a, b, c } = trio('gara')
  const wrong = [...Array(36).keys()].filter(x => !a.solution.includes(x)).slice(0, 3)
  for (const x of wrong) a.placeCat(x)
  w.run(1000); w.off.add('a'); w.run(20000)
  assert.equal(c.leader, 'b'); assert.ok(b.leading)
  finish(b); w.run(1000); finish(c); w.run(6000)
  assert.equal(b.room!.phase, 'result')
  b.next(); w.run(10000)
  assert.equal(c.room!.round, 2)
  w.off.delete('a'); w.run(9000)
  assert.equal(a.room!.round, 2); assert.equal(c.room!.round, 2); assert.equal(a.leader, 'a'); assert.ok(!a.playing)
})

test('chi entra a partita iniziata gioca dal round dopo', () => {
  const { w, a, b, c } = trio('gara')
  const d = w.add('d'); d.hello(); w.run(6000)
  assert.equal(d.room!.phase, 'play'); assert.ok(!d.playing)
  for (const s of [a, b, c]) finish(s)
  w.run(6000); a.next(); w.run(9000)
  assert.ok(d.playing && d.canPlay)
})
