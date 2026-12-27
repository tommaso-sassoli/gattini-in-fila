import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Deducer, effort, encodeGrid, sees, connected, generate, hint, mulberry32, rate, solve } from '../src/game'
import { LAST_CALL, soloPlan, readRoom, readSnap, type Envelope } from '../src/session'
import { open, ranking, readPlayer } from '../src/classifica'
import { Stroke } from '../src/tratto'
import { World, finish, room, wrongs } from './world'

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

test('gara: ordine d\'arrivo, punti e vantaggio nel round dopo', () => {
  const { w, a, b, c } = trio('gara')
  finish(b); w.run(1000); finish(a); w.run(1000); finish(c); w.run(6000)
  for (const s of [a, b, c]) { assert.equal(s.room!.phase, 'result'); assert.deepEqual(s.room!.scores, { a: 4, b: 5, c: 3 }) }   // 3-2-1, più 2 a chi non sbaglia
  a.next(); w.run(4500)
  assert.deepEqual(c.room!.delay, { a: 3000, b: 6000, c: 0 })
  assert.equal(c.me.cats.length, 0)
})

test('gara: chi non finisce in tempo prende zero, chi perde i pesciolini è fuori', () => {
  const { w, a, b, c } = trio('gara')
  const wrong = [...Array(36).keys()].filter(x => !b.solution.includes(x))
  for (const x of wrong.slice(0, 3)) assert.equal(b.placeCat(x), 'no')
  assert.equal(b.lives, 0); assert.ok(!b.canPlay)
  finish(a); w.run(LAST_CALL.giusta + 8000)
  assert.deepEqual(c.room!.scores, { a: 5, b: 0, c: 0 })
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
  assert.equal(a.placeCat([...a.grid.reg.keys()].find(x => !sol.includes(x))!), 'no')
  assert.ok(!a.canPlay); w.run(5200); assert.ok(a.canPlay)
  for (const x of sol.slice(2)) a.placeCat(x)
  w.run(8000)
  assert.deepEqual(c.room!.scores, { a: sol.length - 2, b: 4, c: 4 })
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
  assert.equal(a.room!.round, 2); assert.equal(c.room!.round, 2); assert.equal(a.leader, 'a'); assert.ok(a.playing && a.canPlay)
})

test('chi entra a partita iniziata gioca subito, ma non se qualcuno ha già finito', () => {
  const { w, a, b, c } = trio('gara')
  const d = w.add('d'); d.hello(); w.run(9000)
  assert.ok(d.playing && d.canPlay)
  finish(a); w.run(1000)
  const e = w.add('e'); e.hello(); w.run(6000); assert.ok(!e.playing)
  for (const s of [b, c, d]) finish(s)
  w.run(6000); a.next(); w.run(9000)
  assert.ok(e.playing && e.canPlay)
})


test('annulla: rimette com\'era, e insieme non tocca ciò che ha cambiato un altro', () => {
  const { w, a, b } = trio('coop', 0)
  const [x, y] = wrongs(a)
  a.setMarks([x], 1); a.setMarks([y], 1); w.run(1000)
  b.setMarks([x], 0); w.run(1000); b.setMarks([x], 1); w.run(1000)
  a.undo(); w.run(1000); assert.deepEqual([...b.crosses()], [x])
  a.undo(); w.run(1000); assert.deepEqual([...a.crosses()], [x])
})

test('messaggi rotti o estranei: ignorati senza danni', () => {
  const { w, a, b } = trio('gara', 0)
  const before = JSON.stringify(a.room)
  const bad: unknown[] = [null, 3, {}, { id: 'z' }, { id: 'z', s: 9e15, m: null }, { id: 'z', s: 9e15, m: { k: 'snap' } }, { id: 'z', s: 9e15, m: { k: 'snap', snap: { name: 'x' } } },
    { id: 'z', s: 9e15, m: { k: 'room' } }, { id: 'z', s: 9e15 + 2, m: { k: 'room', room: { ...a.room, v: 999, grid: 'ciao' } } }, { id: 'z', s: 9e15, m: { k: 'boh' } }, { id: 'z', s: 9e15, m: { k: 'pong', to: 'a' } }]
  for (const m of bad) a.receive(m as Envelope)
  assert.equal(JSON.stringify(a.room), before)
  assert.ok(!a.peers.has('z'))
  assert.ok(readRoom(JSON.parse(JSON.stringify(a.room))) && readSnap(JSON.parse(JSON.stringify(b.me))))
  w.run(3000); finish(a); w.run(2000); assert.equal(b.live('a')!.cats.length, a.solution.length)
})

test('round chiuso da chi conduce, vittorie storiche, partita di ieri che non blocca', () => {
  const { w, a, b, c } = trio('gara', 0)
  a.configure({ rounds: 1 }); finish(b); w.run(1000)
  c.closeRound(); assert.equal(c.room!.phase, 'play')
  a.closeRound(); w.run(1000)
  assert.deepEqual(c.room!.scores, { a: 0, b: 5, c: 0 })
  a.next(); w.run(1000); assert.deepEqual(c.room!.wins, { b: 1 })
  w.off.add('b'); w.off.add('c'); w.t += 4 * 3600_000; a.hello(); w.run(6000)
  assert.equal(a.room!.phase, 'lobby'); assert.equal(a.who('b').name, 'b')
})

test('da soli: livelli, riprova sulla stessa griglia, sfida del giorno uguale per tutti', () => {
  const w = new World()
  const s = w.add('solo'); s.create('solo'); s.startSolo(1)
  const g = s.room!.grid
  for (const x of wrongs(s).slice(0, 3)) s.placeCat(x)
  w.run(1500); assert.equal(s.room!.phase, 'result'); assert.equal(s.room!.last!.ok, false)
  s.retrySolo(); assert.equal(s.room!.grid, g); assert.equal(s.lives, 3)
  finish(s); w.run(1500); assert.equal(s.room!.last!.ok, true)
  s.startSolo(17); assert.equal(s.room!.n, 10)
  const d = [w.add('d1'), w.add('d2')].map(x => { x.create('solo'); x.startDaily('2026-12-26'); return x.room!.grid })
  assert.equal(d[0], d[1])
})

test('sette round di fila in sei, con quattro messaggi su dieci persi', () => {
  const w = new World(0.4)
  const all = ['a', 'b', 'c', 'd', 'e', 'f'].map((x, i) => w.add(x, i * 900))
  all[0].create('gara'); all[0].configure({ rounds: 7, diff: 'tosta' }); all.forEach(s => s.hello()); w.run(12000)
  all[0].startMatch()
  for (let r = 1; r <= 7; r++) {
    w.run(26000)
    for (const s of all) { assert.equal(s.room!.round, r); assert.equal(s.room!.roster.length, 6); finish(s); w.run(300) }
    w.run(30000)
    for (const s of all) assert.deepEqual(s.room!.scores, all[0].room!.scores)
    all[0].next()
  }
  w.run(30000)
  for (const s of all) { assert.equal(s.room!.phase, 'final'); assert.equal(Object.values(s.room!.scores).reduce((x, y) => x + y), 7 * (21 + 6 * 2)) }
})

// ---- Dalla verifica a fasi del 26/12/2026 ----
function solo(disk = new Map<string, string>()) {
  const w = new World(0); w.disk = disk
  const s = w.add('a')
  return { w, s }
}
test('annulla dopo un gatto col doppio tocco si vede sempre', () => {
  const { ps: [a] } = room(['a', 'b'])
  const [c1] = wrongs(a)
  a.setMarks([c1], 1)
  const c = a.solution[0]; a.setMarks([c], 1); a.placeCat(c)
  a.undo()
  assert.equal(a.crosses().size, 0)
})

test('vantaggio con tetto, spento, e coop', () => {
  const { w, ps } = room(['a', 'b', 'c'], 'gara', 0, { rounds: 7 })
  const [a, b, c] = ps
  let maxd = 0
  for (let r = 1; r <= 7; r++) {
    w.run(25000)
    for (const p of ps) { assert.ok(p.canPlay, `round ${r} ${p.pid}`); finish(p); w.run(500) }
    w.run(6000); assert.equal(a.room!.phase, 'result')
    a.next(); w.run(2000)
    if ((a.room!.phase as string) === 'play') maxd = Math.max(maxd, ...Object.values(a.room!.delay))
  }
  assert.equal(a.room!.phase, 'final'); assert.equal(maxd, 12000)
  a.toLobby(); w.run(1000); a.configure({ handicap: false }); a.startMatch(); w.run(9000)
  assert.deepEqual(Object.values(b.room!.delay), [0, 0, 0])
  assert.deepEqual(Object.values(b.room!.scores), [0, 0, 0])
})

test('aiutino: 5 vite a chi ce l\'ha; insieme 5 in comune e più aiuti; nelle gare nessun aiuto', () => {
  const { ps: [a, b] } = room(['a', 'b'], 'gara', 0, { easy: { b: true } })
  assert.equal(a.maxLives, 3); assert.equal(b.maxLives, 5)
  for (const m of ['gara', 'dispetti', 'conquista', 'tempo'] as const) { const [x, y] = room(['a', 'b'], m, 0, { easy: { b: true } }).ps; for (const s of [x, y]) { assert.deepEqual(s.helps(), { bulb: 0, mouse: 0, cat: 0 }); assert.equal(s.useBulb(), null); assert.equal(s.useMouse(), 0); assert.equal(s.useCat(), -1); assert.equal(s.cats().size, 0) } }
  const k = room(['a', 'b'], 'coop', 0, { easy: { b: true } })
  assert.equal(k.ps[0].maxLives, 5); assert.deepEqual(k.ps[1].helps(), { bulb: 5, mouse: 5, cat: 3 })
})

test('due conduttori in partizione e ricongiungimento: stessa stanza e gatti coerenti', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'])
  for (const p of [a, b, c]) finish(p)
  w.run(6000); assert.equal(c.room!.phase, 'result')
  w.group.set('a', 1); w.run(25000)
  assert.ok(a.leading && b.leading, 'due conduttori')
  a.next(); b.next(); w.run(20000)
  assert.notEqual(a.room!.grid, b.room!.grid)
  for (const p of [a, b]) for (const i of [0, 1]) assert.equal(p.placeCat(p.solution[i]), 'ok')
  w.group.set('a', 0); w.run(12000)
  assert.equal(a.room!.grid, b.room!.grid)
  for (const p of [a, b, c]) {
    const bad = p.me.cats.filter(x => !p.solution.includes(x.c))
    assert.equal(bad.length, 0, `${p.pid}: ${bad.length} gatti di un'altra griglia contati nel round (${p.me.cats.length})`)
  }
})

test('host sparito: nuovo arrivato dopo, orologio', () => {
  const { w, ps: [a, b] } = room(['a', 'b'], 'gara', 0, {}, [0, 0])
  w.off.add('a'); w.run(20000)
  const d = w.add('d', 45000); d.hello(); w.run(8000)
  assert.ok(Math.abs(d.now() - b.now()) < 2000, 'errore ' + (d.now() - b.now()))
})

test('conquista: chi ricarica vede le zone di chi è offline', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'], 'conquista')
  b.placeCat(b.solution[0]); w.run(2000); w.off.add('b'); w.run(3000)
  const c2 = w.add('c', 6000); c2.hello(); w.run(8000)
  assert.equal(a.cats().size, 1); assert.equal(c2.cats().size, 1)
})

test('gara: host ricarica dopo che b ha finito ed è uscito: i punti di b restano', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'])
  finish(b); w.run(2000); w.off.add('b'); w.run(3000)
  const a2 = w.add('a', 0); a2.hello(); w.run(5000); finish(a2); finish(c); w.run(100000)
  assert.equal(a2.room!.phase, 'result'); assert.ok(a2.room!.scores.b > 0, JSON.stringify(a2.room!.scores))
})

test('telefono bloccato al "prossimo round": entra appena torna', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'])
  for (const p of [a, b, c]) finish(p); w.run(6000)
  w.asleep.add('c'); w.run(20000); a.next(); w.run(2000)
  w.asleep.delete('c'); w.run(6000)
  assert.ok(c.playing, 'c escluso: roster ' + a.room!.roster)
})

test('solo: ricarica a metà livello', () => {
  const d = new Map<string, string>()
  const a = solo(d); a.s.create('solo'); a.s.startSolo(1); a.w.run(500); a.s.placeCat(a.s.solution[0])
  const b = solo(d); assert.equal(b.s.me.cats.length, 1); assert.ok(b.s.canPlay)
})

for (const n of [2, 6]) test(`${n} giocatori: gara, conquista, dispetti, coop fino al finale`, () => {
  const ids = 'abcdef'.slice(0, n).split('')
  for (const mode of ['gara', 'conquista', 'dispetti', 'coop'] as const) {
    const { w, ps } = room(ids, mode, 0.2, { rounds: 3 })
    for (let r = 1; r <= 3; r++) {
      for (const p of ps) { assert.equal(p.room!.round, r, mode); assert.equal(p.room!.roster.length, n) }
      w.run(14000)
      if (mode === 'coop' || mode === 'conquista') { const sol = ps[0].solution; sol.forEach((c, i) => { ps[i % n].placeCat(c); w.run(100) }) }
      else for (const p of ps) { finish(p); w.run(300) }
      w.run(8000)
      for (const p of ps) assert.equal(p.room!.phase, 'result', mode)
      ps[0].next(); w.run(9000)
    }
    for (const p of ps) { assert.equal(p.room!.phase, 'final'); assert.deepEqual(p.room!.scores, ps[0].room!.scores) }
  }
})

for (const skew of [-60000, 60000]) test(`orologio: host sparito e telefono ricaricato con orologio ${skew}`, () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'], 'gara', 0, {}, [0, 0, skew])
  w.off.add('a'); w.run(20000)
  const c2 = w.add('c', skew); c2.hello(); w.run(12000)
  assert.ok(Math.abs(c2.now() - b.now()) < 2000, 'errore ' + (c2.now() - b.now()))
})

test('trascinare partendo da un gatto: un solo annulla per il tratto, e il resto resta', () => {
  const { ps: [a] } = room(['a', 'b'])
  a.placeCat(a.solution[0])
  const [c1, c2] = wrongs(a)
  a.beginStroke(); a.setMarks([c1], 1, true)
  a.beginStroke(); a.setMarks([a.solution[0]], 1, true); a.setMarks([c2], 1, true); a.setMarks([wrongs(a)[2]], 1, true)
  a.undo(); assert.deepEqual([...a.crosses()], [c1])
})
test('aiuti: si consumano e si azzerano al livello nuovo; dispetti: massimo tre', () => {
  const { w: v, ps: [k, j] } = room(['a', 'b'], 'coop'); const a = k
  a.useCat(); assert.equal(a.helps().cat, 0); assert.equal(a.useCat(), -1)
  assert.ok(a.useMouse() > 0); assert.equal(a.helps().mouse, 2)
  assert.ok(a.useBulb()); assert.equal(a.helps().bulb, 2)
  finish(a); v.run(6000); a.next(); v.run(12000); assert.deepEqual(a.helps(), { bulb: 3, mouse: 3, cat: 1 }); assert.ok(j.canPlay)
  const { w, ps: [c, b] } = room(['a', 'b'], 'dispetti', 0, { diff: 'tosta' })
  for (const c of b.solution.slice(0, 7)) b.placeCat(c)
  assert.equal(b.powers.length, 3); assert.ok(b.cast(0, 'a')); assert.equal(b.powers.length, 2)
  finish(c); finish(b); w.run(6000); c.next(); w.run(12000); assert.equal(b.powers.length, 0)
})
test('coop: pesciolini finiti chiude la partita; due che sbagliano la stessa casella ne perdono uno', () => {
  const { w, ps: [a, b] } = room(['a', 'b'], 'coop', 0, { rounds: 3 })
  const x = wrongs(a)
  a.placeCat(x[0]); b.placeCat(x[0]); w.run(1000); assert.equal(a.lives, 2); assert.equal(b.lives, 2)
  a.placeCat(x[1]); b.placeCat(x[2]); w.run(3000)
  assert.equal(b.room!.phase, 'result'); a.next(); w.run(1000); assert.equal(b.room!.phase, 'final')
})
test('chi esce a metà non fa aspettare gli altri 90 secondi', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'])
  finish(a); c.bye(); w.off.add('c'); w.run(3000); finish(b); w.run(12000); assert.equal(a.room!.phase, 'play')
  w.run(5000); assert.deepEqual(b.room!.scores, { a: 5, b: 4, c: 0 })
})
test('chi ha finito può ancora fare i dispetti rimasti', () => {
  const { w, ps: [a, b] } = room(['a', 'b'], 'dispetti')
  finish(a); assert.ok(a.powers.length > 0); assert.ok(a.cast(0, 'b')); w.run(1000); assert.equal(b.curses().length, 1)
})
test('telefono bloccato mentre gli altri finiscono i pesciolini: ha 15 secondi per tornare', () => {
  const { w, ps: [a, b] } = room(['a', 'b'])
  b.bye(); w.off.add('b'); w.run(1000)
  for (const x of wrongs(a).slice(0, 3)) a.placeCat(x)
  w.run(10000); assert.equal(a.room!.phase, 'play'); w.run(7000); assert.equal(a.room!.phase, 'result')
})
test('salvataggio di una versione precedente: la stanza si riapre', () => {
  const { w, ps: [a] } = room(['a', 'b'])
  w.run(1000)
  const o = JSON.parse(w.disk.get('ax')!); delete o.room.names; delete o.room.wins; delete o.peers; delete o.offset; w.disk.set('ax', JSON.stringify(o))
  const a2 = w.add('a'); assert.equal(a2.who('b').name, '…'); assert.ok(a2.room); a2.hello(); w.run(3000); assert.equal(a2.who('b').name, 'b'); assert.equal(a.pid, 'a')
})
test('da soli: orologio spostato indietro non blocca il gioco', () => {
  const w = new World(), s = w.add('s'); s.create('solo'); s.startSolo(1); w.run(1000)
  w.t -= 600_000; w.run(500); assert.ok(s.canPlay)
})
test('scadenza: due minuti e mezzo dal primo che finisce, nella difficoltà giusta', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'])
  finish(b); w.run(60000); finish(c); w.run(85000); assert.equal(a.room!.phase, 'play'); assert.ok(a.canPlay)
  w.run(8000); assert.equal(a.room!.phase, 'result')
})
test('suggerimento: segnala prima una X messa sopra un gatto', () => {
  const { ps: [a] } = room(['a', 'b'], 'coop')
  a.setMarks([a.solution[2]], 1)
  assert.match(a.useBulb()!.text, /X è sbagliata/)
})

test('due gatti in diagonale si escludono; lontani no', () => {
  const g = { n: 6, reg: [...Array(36).keys()].map(i => i % 6), pal: [0, 1, 2, 3, 4, 5] }
  assert.ok(sees(g, 0, 7)); assert.ok(!sees(g, 0, 14))
})
test('tutti fuori: il round si chiude senza vincitori; vantaggio spento o insieme: nessun ritardo', () => {
  const { w, ps: [a, b] } = room(['a', 'b'], 'gara', 0, { handicap: false })
  for (const s of [a, b]) for (const x of wrongs(s).slice(0, 3)) s.placeCat(x)
  w.run(3000); assert.equal(b.room!.phase, 'result'); assert.deepEqual(b.room!.last, { ok: false, pts: {}, order: [], clean: [] })
  a.next(); w.run(9000); finish(a); w.run(300); finish(b); w.run(4000); a.next(); w.run(1000)
  assert.deepEqual(b.room!.scores, { a: 3, b: 2 }); assert.deepEqual(b.room!.delay, { a: 0, b: 0 })
})
test('una stanza più vecchia non sostituisce quella attuale', () => {
  const { w, ps: [a, b] } = room(['a', 'b'])
  const old = JSON.parse(JSON.stringify(b.room))
  finish(a); finish(b); w.run(4000)
  b.receive({ id: 'a', s: 9e15, m: { k: 'room', room: old } }); assert.equal(b.room!.phase, 'result')
})

test('difficoltà: Morbida < Giusta < Tosta, e da soli si sale di livello', () => {
  const avg = (n: number, min: number, max: number) => { let t = 0; for (let i = 0; i < 12; i++) t += effort(generate(n, mulberry32(i * 7 + n), min, max)); return t / 12 }
  const [a, b, c] = [avg(7, 2, 9), avg(9, 12, 26), avg(10, 26, 99)]
  assert.ok(a <= 9 && b >= 12 && c >= 24, `${a} ${b} ${c}`)
  for (let l = 1; l < 40; l++) assert.ok(soloPlan(l + 1).effort[0] >= soloPlan(l).effort[0] && soloPlan(l + 1).n >= soloPlan(l).n)
  assert.equal(encodeGrid(generate(9, mulberry32(5), 20, 40)), encodeGrid(generate(9, mulberry32(5), 20, 40)))
})

test('premio senza errori: chi arriva dopo ma non sbaglia può superare chi ha azzardato', () => {
  const { w, ps: [a, b, c] } = room(['a', 'b', 'c'])
  a.placeCat(wrongs(a)[0]); finish(a); w.run(1000); finish(b); w.run(1000); c.placeCat(wrongs(c)[0]); finish(c); w.run(6000)
  assert.deepEqual(a.room!.scores, { a: 3, b: 4, c: 1 }); assert.deepEqual(c.room!.last!.clean, ['b'])
  const two = room(['a', 'b']); finish(two.ps[1]); two.ps[0].placeCat(wrongs(two.ps[0])[0]); finish(two.ps[0]); two.w.run(6000)
  assert.deepEqual(two.ps[0].room!.scores, { a: 1, b: 3 })
})
test('premio senza errori: da soli e insieme regala un pesciolino al livello dopo', () => {
  const w = new World(), s = w.add('s'); s.create('solo'); s.startSolo(1); finish(s); w.run(1500)
  s.startSolo(2); assert.equal(s.maxLives, 4)
  s.placeCat(wrongs(s)[0]); finish(s); w.run(1500); s.startSolo(3); assert.equal(s.maxLives, 3)
  const { w: v, ps: [a, b] } = room(['a', 'b'], 'coop'); finish(a); v.run(4000); assert.equal(b.room!.phase, 'result')
  a.next(); v.run(8000); assert.equal(b.maxLives, 4)
  b.placeCat(wrongs(b)[0]); v.run(1000); finish(a); v.run(4000); a.next(); v.run(8000); assert.equal(b.maxLives, 3)
})

test('a tempo: stesse griglie nello stesso ordine, punti uguali per tutti, si chiude da sola', () => {
  for (const loss of [0, .3]) {
    const { w, ps: [a, b, c] } = room(['a', 'b', 'c'], 'tempo', loss, { mins: 1, diff: 'morbida' })
    const g0 = encodeGrid(a.grid); assert.equal(encodeGrid(b.grid), g0)
    finish(a); w.run(3000); assert.equal(a.me.run.i, 1); assert.equal(b.me.run.i, 0); assert.notEqual(encodeGrid(a.grid), g0)
    finish(b); w.run(3000); assert.equal(encodeGrid(b.grid), encodeGrid(a.grid))
    b.placeCat(wrongs(b)[0]); finish(b); w.run(3000)                              // un errore: niente premio
    for (const x of wrongs(c).slice(0, 3)) c.placeCat(x); assert.ok(c.me.out); w.run(4000); assert.equal(c.me.run.i, 1)   // persa: si passa alla prossima
    const n0 = 6, n1 = 7
    const want = [['b', n0 + 3 + n1], ['a', n0 + 3], ['c', 0]]
    for (const s of [a, b, c]) assert.deepEqual(s.standings().map(x => [x.id, x.pts]), want)
    assert.equal(a.room!.phase, 'play'); w.run(60000)
    for (const s of [a, b, c]) { assert.equal(s.room!.phase, 'final'); assert.deepEqual(s.room!.wins, { b: 1 }); assert.deepEqual(s.standings().map(x => [x.id, x.pts]), want) }
    assert.equal(c.placeCat(c.solution[0]), null)
    a.toLobby(); w.run(5000); a.startMatch(); w.run(9000); assert.deepEqual(b.standings().map(x => x.pts), [0, 0, 0]); assert.equal(encodeGrid(b.grid), encodeGrid(a.grid))
  }
})
test('a tempo: si gioca in momenti diversi, senza mai essere collegati insieme', () => {
  const w = new World(), a = w.add('a'); a.create('tempo'); a.hello(); w.run(3000)
  a.configure({ mins: 24 * 60, diff: 'morbida' }); a.startMatch(); w.run(6000); finish(a); w.run(3000)
  a.bye(); w.off.add('a'); w.run(3600_000)
  const b = w.add('b', 5000); w.join('b'); assert.ok(b.room && b.canPlay, 'entra anche se chi ha creato non c\'è'); assert.ok(!b.isOnline('a'))
  assert.deepEqual(b.standings().map(x => [x.id, x.pts]), [['a', 9], ['b', 0]])
  for (let i = 0; i < 2; i++) { finish(b); w.run(3000) }
  assert.deepEqual(b.standings().map(x => [x.id, x.pts]), [['b', 19], ['a', 9]])
  b.bye(); w.off.add('b'); w.run(3600_000)
  // a riapre il gioco da zero: ritrova la sfida, i suoi punti e quelli di b
  w.off.delete('a'); const a2 = w.add('a'); w.join('a'); assert.equal(a2.me.run.pts, 9); assert.equal(a2.standings()[0].id, 'b')
  w.run(24 * 3600_000 / 40); assert.equal(a2.room!.phase, 'play')
  w.t = a2.endAt + 1000; w.run(60000); assert.equal(a2.room!.phase, 'final'); assert.deepEqual(a2.room!.wins, { b: 1 })
  a2.toLobby(); assert.ok(!w.kept.has('stanza'), 'la copia della vecchia sfida si toglie')
})
test('classifica: contano le griglie finite, non i gatti trovati con l\'aiuto', () => {
  const w = new World(), s = w.add('s'); s.create('solo'); s.startSolo(1); assert.equal(s.earned(), null)
  s.useCat(); finish(s); assert.deepEqual([s.earned()!.pts, s.earned()!.clean], [6 + 3, true])
  const { w: v, ps: [a, b] } = room(['a', 'b'], 'conquista'); const sol = a.solution; for (const c of sol.slice(0, 3)) a.placeCat(c); v.run(1000); b.placeCat(wrongs(b)[0]); v.run(6000); for (const c of sol.slice(3)) b.placeCat(c)
  assert.equal(a.earned(), null); v.run(4000); assert.equal(a.earned()!.pts, 6); assert.equal(b.earned()!.pts, sol.length - 3)
})
test('classifica: finestre di 24 ore e 7 giorni, schede assurde scartate', () => {
  const now = 1.8e12, h = Math.floor(now / 3600_000), p = (id: string, hours: number[][], more = {}) => readPlayer(id, JSON.stringify({ name: id, fur: 1, at: now, t: now, hours, ...more }), now)
  const a = p('a', [[h, 10, 1, 1], [h - 23, 5, 1, 0]])!, b = p('b', [[h - 24, 90, 9, 1], [h, 1, 1, 0], [h - 200, 50, 5, 0]])!
  assert.deepEqual(ranking([a, b], 24, now, 'a').map(x => [x.id, x.pts, x.me]), [['a', 15, true], ['b', 1, false]])
  assert.deepEqual(ranking([a, b], 168, now, 'a').map(x => [x.id, x.pts]), [['b', 91], ['a', 15]])
  assert.equal(p('x', [[h, 9999, 1, 0]])!.hours.length, 0); assert.equal(p('x', [[h, 10, 1, 0], [h, 10, 1, 0]])!.hours.length, 1)
  assert.equal(p('x', [], { t: now + 1e12 }), null); assert.equal(p('x', [], { fur: 77 }), null); assert.equal(readPlayer('x', '{', now), null)
  assert.equal(p('x', [[h, 5, 1, 0]], { name: '\u202e\n' })!.hours.length, 0); assert.equal(p('x', [], { name: 'a'.repeat(99) })!.name.length, 14)
})
test('classifica: una scheda firmata da un altro non vale', async () => {
  const e = new TextEncoder(), b = (u: ArrayBuffer) => Buffer.from(u).toString('base64url'), now = 1.8e12
  const mk = async () => { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair, raw = await crypto.subtle.exportKey('raw', k.publicKey) as ArrayBuffer; return { k, pub: b(raw), id: b(await crypto.subtle.digest('SHA-256', raw)).slice(0, 22) } }
  const x = await mk(), y = await mk(), d = JSON.stringify({ name: 'X', fur: 0, at: now, t: now, hours: [] })
  const s = b(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, x.k.privateKey, e.encode('gattini/classifica-1/' + d)))
  assert.equal((await open(x.id, JSON.stringify({ k: x.pub, d, s }), now))!.name, 'X')
  assert.equal(await open(y.id, JSON.stringify({ k: x.pub, d, s }), now), null)
  assert.equal(await open(y.id, JSON.stringify({ k: y.pub, d, s }), now), null)
  assert.equal(await open(x.id, JSON.stringify({ k: x.pub, d: d.replace('X', 'Z'), s }), now), null)
})

test('tratto: chi va dritto resta in riga anche se il dito oscilla o scende piano', () => {
  const n = 9, go = (from: number, pts: number[][]) => { const [x0, y0] = pts[0], s = new Stroke(from, n, x0, y0); return pts.slice(1).flatMap(p => s.move(p[0], p[1])) }
  const line = (f: (x: number) => number, x1 = 8.5, step = .05) => { const out: number[][] = []; for (let x = .5; x <= x1 + 1e-9; x += step) out.push([x, f(x)]); return out }
  const row = [37, 38, 39, 40, 41, 42, 43, 44]
  assert.deepEqual(go(36, line(() => 4.5)), row)
  assert.deepEqual(go(36, line(x => 4.5 + .8 * Math.sin(x - .5))), row)            // oscilla di quasi una casella
  assert.deepEqual(go(36, line(x => 4.5 + (x - .5) * .22)), row)                  // finisce quasi due righe più giù
  assert.deepEqual(go(36, [[.5, 4.5], [8.5, 5.4]]), row)                          // dito velocissimo
  assert.deepEqual(go(0, line(x => .4 - x * .1)), [1, 2, 3, 4, 5, 6, 7, 8])       // esce un po' dal bordo
  const down = line(() => 4.5).map(([x, y]) => [y, x]); assert.deepEqual(go(4, down), [13, 22, 31, 40, 49, 58, 67, 76])
  assert.deepEqual(go(40, [[4.95, 4.5], [5.15, 4.6], [4.9, 5.1]]), [])            // un tocco che trema prende una casella sola
  assert.deepEqual(go(36, [...line(() => 4.5, 3.5), [3.5, 5], [3.5, 5.6], [3.5, 6.5], [3.5, 7.5]]), [37, 38, 39, 48, 57, 66])   // svolta decisa
  assert.deepEqual(go(36, [...line(() => 4.5, 3.5), [2.5, 4.5], [1.5, 4.5]]), [37, 38, 39, 38, 37])                               // e si torna indietro
})
test('errore: la X rossa resta, non si toglie e non si annulla', () => {
  const w = new World(), s = w.add('s'); s.create('solo'); s.startSolo(1)
  const [a, b] = wrongs(s); s.setMarks([a], 1); s.placeCat(a); assert.ok(s.wrongs().has(a))
  s.setMarks([a, b], 0); s.undo(); s.undo(); assert.ok(s.crosses().has(a)); assert.equal(s.placeCat(a), 'gia'); assert.equal(s.errors, 1)
  const { w: v, ps: [p, q] } = room(['p', 'q'], 'coop'); p.placeCat(wrongs(p)[0]); v.run(1500); assert.ok(q.wrongs().has(wrongs(p)[0]))
})
