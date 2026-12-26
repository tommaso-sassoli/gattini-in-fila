// Partite intere con il motore vero e la rete finta: chi vince fra prudente, misto e chi azzarda, a parità di velocità.
// Uso: node test/out/partite.cjs giusta 3 60 1   (difficoltà, giocatori, partite, seme)
import { Deducer, mulberry32 } from '../src/game'
import type { Diff, Session } from '../src/session'
import { room } from './world'
const diff = process.argv[2] as Diff, N = Number(process.argv[3]), M = Number(process.argv[4]), seed = Number(process.argv[5])
const rnd = mulberry32(seed * 7919), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const SEC = [0, 4, 6, 14, 35], RISK = N === 3 ? [0, .15, .8] : [0, .8], ids = ['a', 'b', 'c'].slice(0, N)
function* player(s: Session, risk: number): Generator<number> {
  const g = s.grid, d = new Deducer(g), sol = s.solution, mood = Math.exp(gauss() * .15)
  const put = (c: number) => { const r = s.placeCat(c); if (r === 'ok') d.place(c); else d.cand[c] = false }
  while (!d.done && !s.me.out) {
    const x = d.next()!
    if (x.level >= 3 && rnd() < risk) {
      const z = Array.from({ length: g.n }, (_, k) => g.reg.flatMap((q, i) => q === k && d.cand[i] ? [i] : [])).filter(q => q.length).sort((p, q) => p.length - q.length)[0]
      yield 3000 * mood; put(z[Math.floor(rnd() * z.length)])
    } else {
      yield SEC[x.level] * 1000 * mood * Math.exp(gauss() * .5)
      if (x.kind === 'cat') { if (rnd() < .015) s.placeCat([...g.reg.keys()].find(i => !sol.includes(i) && !s.me.errs.some(e => e.c === i))!); put(x.cells[0]) } else d.apply(x)
    }
  }
}
const win = ids.map(() => 0), clean = ids.map(() => 0), zero = ids.map(() => 0); let rounds = 0, guai = 0
for (let m = 0; m < M; m++) {
  // Chi conduce cambia a ogni partita, così la posizione non conta.
  const { w, ps } = room(ids, 'gara', .1, { diff, rounds: 3 }, [], seed * 1000 + m), role = (i: number) => (i + m) % N
  for (let r = 1; r <= 3; r++) {
    for (let k = 0; k < 40 && ps.some(p => p.room!.phase !== 'play' || p.room!.round !== r); k++) w.run(500)
    const run = ps.map((p, i) => ({ p, it: player(p, RISK[role(i)]), at: -1, end: false }))
    for (let t = 0; t < 1500_000 && ps[0].room!.phase === 'play'; t += 500) {
      w.run(500)
      for (const x of run) while (!x.end && x.p.canPlay && w.t >= x.at) { const n = x.it.next(); if (n.done) x.end = true; else x.at = Math.max(x.at, w.t - 500) + n.value; if (x.at > w.t) break }
    }
    w.run(6000); rounds++
    if (ps.some(p => p.room!.phase !== 'result' || JSON.stringify(p.room!.scores) !== JSON.stringify(ps[0].room!.scores))) guai++
    const l = ps[0].room!.last!; ids.forEach((id, i) => { if (l.clean?.includes(id)) clean[role(i)]++; if (!l.pts[id]) zero[role(i)]++ })
    ps[0].next(); w.run(500)
  }
  w.run(3000); const sc = ids.map(id => ps[0].room!.scores[id]), top = Math.max(...sc)
  sc.forEach((v, i) => { if (v === top) win[role(i)] += 1 / sc.filter(q => q === top).length })
}
console.log(JSON.stringify({ diff, N, M, rounds, guai, win, clean, zero }))
