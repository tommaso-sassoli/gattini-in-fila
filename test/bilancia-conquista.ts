// Conquista: una griglia sola, chi trova il gatto prende la zona. Quanto deve valere non sbagliare mai?
import { Deducer, generate, mulberry32, solve } from '../src/game'
import { EFFORT, SIZES, type Diff } from '../src/session'
const rnd = mulberry32(7), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const SEC = [0, 4, 6, 14, 35], N = Number(process.argv[2] ?? 1500)
interface P { risk: number; speed: number }
interface Round { zones: number[]; errs: number[] }
function play(diff: Diff, i: number, ps: P[], block: number): Round {
  const n = SIZES[diff][i % 5], g = generate(n, mulberry32(i), ...EFFORT[diff]), sol = solve(g, 1)[0]
  const D = ps.map(() => new Deducer(g)), at = ps.map(() => 0), zones = ps.map(() => 0), errs = ps.map(() => 0)
  const act = ps.map(() => null as null | (() => void))
  const plan = (k: number, now: number) => {
    const d = D[k], s = d.next(); if (!s) { at[k] = Infinity; return }
    const cat = (c: number) => () => {
      if (sol.includes(c)) { zones[k]++; D.forEach((o, j) => { if (!o.cats.has(c)) { o.place(c); if (j !== k) plan(j, at[k]) } }); at[k] = now } else { errs[k]++; d.cand[c] = false }
    }
    if (s.level >= 2 && rnd() < ps[k].risk) {
      const z = Array.from({ length: n }, (_, q) => g.reg.flatMap((x, c) => x === q && d.cand[c] ? [c] : [])).filter(x => x.length).sort((a, b) => a.length - b.length)[0]
      at[k] = now + 2 * ps[k].speed; act[k] = cat(z[Math.floor(rnd() * z.length)])
    } else { at[k] = now + SEC[s.level] * ps[k].speed * Math.exp(gauss() * .5); act[k] = s.kind === 'cat' ? cat(s.cells[0]) : () => d.apply(s) }
  }
  ps.forEach((_, k) => plan(k, 0))
  for (let guard = 0; D[0].cats.size < n && guard < 5000; guard++) {
    const k = at.indexOf(Math.min(...at)), now = at[k], e = errs[k]
    act[k]!()
    plan(k, now + (errs[k] > e ? block : 0))
  }
  return { zones, errs }
}
const pc = (x: number) => (100 * x).toFixed(0).padStart(3) + '%'
const tables: [string, P[]][] = [
  ['prudente / misto / azzarda', [{ risk: 0, speed: 1 }, { risk: .3, speed: 1 }, { risk: .8, speed: 1 }]],
  ['in due: prudente / azzarda', [{ risk: 0, speed: 1 }, { risk: .8, speed: 1 }]],
  ['forte / media / lenta', [{ risk: .1, speed: .8 }, { risk: .1, speed: 1 }, { risk: .1, speed: 1.1 }]],
]
for (const diff of ['giusta', 'tosta'] as Diff[]) for (const [nome, ps] of tables) for (const block of [5, 8]) {
  const R = Array.from({ length: N }, (_, i) => play(diff, i, ps, block))
  console.log(`\n${diff}, ${nome}, fermo ${block}s: zone ${ps.map((_, k) => (R.reduce((a, r) => a + r.zones[k], 0) / N).toFixed(1)).join(' / ')}, round puliti ${ps.map((_, k) => pc(R.filter(r => !r.errs[k]).length / N)).join(' /')}`)
  for (const bonus of [0, 1, 2, 3]) {
    const w = ps.map(() => 0)
    for (let m = 0; m < 6000; m++) {
      const sc = ps.map(() => 0)
      for (let r = 0; r < 3; r++) { const x = R[Math.floor(rnd() * N)]; ps.forEach((_, k) => { sc[k] += x.zones[k] + (!x.errs[k] && x.zones[k] ? bonus : 0) }) }
      const top = Math.max(...sc); sc.forEach((s, k) => { if (s === top) w[k] += 1 / sc.filter(z => z === top).length })
    }
    console.log(`  premio +${bonus}: ${w.map(x => pc(x / 6000)).join(' /')}`)
  }
}
