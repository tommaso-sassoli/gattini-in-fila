// Bilanciamento dei punti: giocatori simulati sulle griglie vere, più regole a confronto.
// Uso: npx esbuild test/bilancia.ts --bundle --platform=node --outfile=test/out/bilancia.cjs && node test/out/bilancia.cjs giusta
// I tempi per ragionamento sono ipotesi, non misure: contano i confronti fra regole, non i minuti.
import { Deducer, generate, mulberry32, solve, type Grid } from '../src/game'
import { EFFORT, SIZES, type Diff } from '../src/session'

const diff = (process.argv[2] ?? 'giusta') as Diff, GRIDS = Number(process.argv[3] ?? 60), MATCHES = Number(process.argv[4] ?? 20000)
const rnd = mulberry32(2026), gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd())
const SEC = [0, 4, 6, 14, 35], SLIP = .015
const RISK = [0, .15, .4, .8]            // quanto spesso si tira a indovinare davanti a un ragionamento difficile
interface Run { t: number; errs: number; out: boolean }

function play(g: Grid, sol: number[], risk: number): Run {
  const d = new Deducer(g); let t = 0, errs = 0
  const mood = Math.exp(gauss() * .15)
  while (!d.done) {
    const s = d.next()!
    if (s.level >= 3 && rnd() < risk) {
      const zones = Array.from({ length: g.n }, (_, k) => g.reg.flatMap((x, i) => x === k && d.cand[i] ? [i] : [])).filter(z => z.length).sort((a, b) => a.length - b.length)
      const c = zones[0][Math.floor(rnd() * zones[0].length)]
      t += 3 * mood
      if (sol.includes(c)) d.place(c); else { d.cand[c] = false; errs++ }
    } else {
      t += SEC[s.level] * mood * Math.exp(gauss() * .5)
      if (s.kind === 'cat' && rnd() < SLIP) errs++
      d.apply(s)
    }
    if (errs >= 3) return { t, errs, out: true }
  }
  return { t, errs, out: false }
}

const pools = SIZES[diff].map((n, i) => Array.from({ length: GRIDS }, (_, j) => {
  const g = generate(n, mulberry32(i * 1000 + j), ...EFFORT[diff]), sol = solve(g, 1)[0]
  return RISK.map(r => Array.from({ length: 6 }, () => play(g, sol, r)))
}))
const all = (k: number) => pools.flatMap(p => p.flatMap(x => x[k]))
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length, pc = (x: number) => (100 * x).toFixed(0).padStart(3) + '%'
console.log(`\n== ${diff}: ${all(0).length * RISK.length} griglie giocate`)
RISK.forEach((r, k) => { const a = all(k), ok = a.filter(x => !x.out); console.log(`azzardo ${r}: tempo medio ${avg(ok.map(x => x.t)).toFixed(0)}s, senza errori ${pc(a.filter(x => !x.errs).length / a.length)}, eliminato ${pc(a.filter(x => x.out).length / a.length)}`) })

interface Rule { nome: string; bonus: number; pen: number; fish: number; call: (t: number) => number }
const rule = (bonus: number, call: number): Rule => ({ nome: `premio +${bonus}, attesa ${call}s`, bonus, pen: 0, fish: 0, call: () => call })
const rules: Rule[] = [rule(0, 90), ...[90, 120, 180, 240].flatMap(c => [rule(1, c), rule(2, c), rule(3, c)])]
interface P { risk: number; speed: number }
function match(ps: P[], R: Rule, rounds: number, handicap: boolean) {
  const sc = ps.map(() => 0); let dnf = 0
  for (let r = 0; r < rounds; r++) {
    const pool = pools[Math.min(SIZES[diff].length - 1, Math.floor(r / rounds * SIZES[diff].length))], g = pool[Math.floor(rnd() * GRIDS)]
    const low = Math.min(...sc)
    const x = ps.map((p, i) => { const a = g[p.risk][Math.floor(rnd() * 6)]; return { i, ...a, end: a.t * p.speed + (handicap ? Math.min(12, 3 * (sc[i] - low)) : 0) } })
    const fin = x.filter(a => !a.out); if (!fin.length) continue
    const first = Math.min(...fin.map(a => a.end)), lim = first + R.call(first)
    dnf += fin.filter(a => a.end > lim).length
    fin.filter(a => a.end <= lim).sort((a, b) => a.end + a.errs * R.pen - b.end - b.errs * R.pen)
      .forEach((a, k) => { sc[a.i] += Math.max(1, ps.length - k) + (a.errs ? 0 : R.bonus) + R.fish * (3 - a.errs) })
  }
  const top = Math.max(...sc)
  return { win: sc.map(s => s === top && top > 0 ? 1 / sc.filter(z => z === top).length : 0), tie: sc.filter(z => z === top).length > 1, dnf: dnf / rounds / ps.length }
}
const e = (risk: number, speed = 1): P => ({ risk, speed })
const tables: [string, P[], string[]][] = [
  ['pari velocità, 3 stili diversi', [e(0), e(1), e(3)], ['prudente', 'misto', 'azzarda']],
  ['in due: prudente contro chi azzarda sempre', [e(0), e(3)], ['prudente', 'azzarda']],
  ['in due: prudente contro chi azzarda a volte', [e(0), e(2)], ['prudente', 'azzarda']],
  ['la più forte prudente (25% più veloce)', [e(1, .8), e(1), e(1, 1.1)], ['forte', 'media', 'lenta']],
  ['lenta ma precisa contro veloci che azzardano', [e(0, 1.15), e(2, .9), e(2)], ['precisa', 'veloce', 'media']],
]
for (const rounds of [3, 5]) for (const [nome, ps, who] of tables) {
  console.log(`\n${nome}, ${rounds} round (vittorie)`)
  for (const R of rules) {
    const w = ps.map(() => 0); let tie = 0, dnf = 0
    for (let i = 0; i < MATCHES; i++) { const m = match(ps, R, rounds, true); m.win.forEach((x, k) => { w[k] += x }); tie += +m.tie; dnf += m.dnf }
    console.log('  ' + R.nome.padEnd(26) + who.map((n, k) => `${n} ${pc(w[k] / MATCHES)}`).join('  ') + `   parità ${pc(tie / MATCHES)}  fuori tempo ${pc(dnf / MATCHES)}`)
  }
}
