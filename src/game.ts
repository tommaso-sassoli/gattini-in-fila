// Regole, risolutore, generatore e aiuti. Nessuna dipendenza da DOM o rete.

import { L } from './i18n'

/** reg: zona (0..n-1) di ogni casella; pal: colore (0..9) di ogni zona. */
export interface Grid { n: number; reg: number[]; pal: number[] }

export const COLOR_NAMES = L(['marrone', 'arancione', 'gialla', 'verde', 'ottanio', 'celeste', 'blu', 'viola', 'magenta', 'rosa'], ['brown', 'orange', 'yellow', 'green', 'teal', 'light blue', 'blue', 'purple', 'magenta', 'pink'])

export type Rng = () => number
export function mulberry32(a: number): Rng {
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const encodeGrid = (g: Grid) => g.reg.join('') + '.' + g.pal.join('')
export function decodeGrid(n: number, s: string): Grid {
  const [a, b] = s.split('.')
  return { n, reg: [...a].map(Number), pal: [...b].map(Number) }
}

/** Due caselle si escludono a vicenda? */
export function sees(g: Grid, a: number, b: number): boolean {
  if (a === b) return false
  const { n, reg } = g
  const ra = (a / n) | 0, rb = (b / n) | 0, ca = a % n, cb = b % n
  return ra === rb || ca === cb || reg[a] === reg[b] || (Math.abs(ra - rb) <= 1 && Math.abs(ca - cb) <= 1)
}

/** Soluzioni (fino a `limit`), ciascuna come lista di caselle, una per riga. */
export function solve(g: Grid, limit = 2): number[][] {
  const { n, reg } = g, out: number[][] = [], cur: number[] = []
  const go = (r: number, cols: number, regs: number, prev: number) => {
    if (r === n) { out.push(cur.slice()); return }
    for (let c = 0; c < n && out.length < limit; c++) {
      const k = 1 << reg[r * n + c]
      if (cols & (1 << c) || regs & k || Math.abs(c - prev) <= 1) continue
      cur.push(r * n + c)
      go(r + 1, cols | (1 << c), regs | k, c)
      cur.pop()
    }
  }
  go(0, 0, 0, -9)
  return out
}

// ---------- Deduzione ----------

export interface Step {
  kind: 'cat' | 'cross'
  cells: number[]      // dove va il gatto, oppure dove vanno le X
  focus: number[]      // caselle che spiegano il ragionamento
  text: string
  level: number        // 1 facile ... 4 difficile
}

interface Unit { cells: number[]; name: string }

function unitsOf(g: Grid): Unit[] {
  const { n, reg } = g, us: Unit[] = []
  for (let k = 0; k < n; k++) us.push({ cells: [], name: L(`la zona ${COLOR_NAMES[g.pal[k]]}`, `the ${COLOR_NAMES[g.pal[k]]} area`) })
  for (let r = 0; r < n; r++) us.push({ cells: [], name: L(`la riga ${r + 1}`, `row ${r + 1}`) })
  for (let c = 0; c < n; c++) us.push({ cells: [], name: L(`la colonna ${c + 1}`, `column ${c + 1}`) })
  for (let i = 0; i < n * n; i++) {
    us[reg[i]].cells.push(i)
    us[n + ((i / n) | 0)].cells.push(i)
    us[2 * n + (i % n)].cells.push(i)
  }
  return us
}

function popcount(x: number) { let k = 0; while (x) { x &= x - 1; k++ } return k }

function* combos(items: number[], k: number, from = 0, acc: number[] = []): Generator<number[]> {
  if (acc.length === k) { yield acc; return }
  for (let i = from; i <= items.length - (k - acc.length); i++) yield* combos(items, k, i + 1, [...acc, items[i]])
}

export class Deducer {
  cand: boolean[]
  cats = new Set<number>()
  private units: Unit[]
  constructor(readonly g: Grid, cats: Iterable<number> = []) {
    this.cand = g.reg.map(() => true)
    this.units = unitsOf(g)
    for (const c of cats) this.place(c)
  }
  place(cell: number) {
    this.cats.add(cell)
    for (let i = 0; i < this.cand.length; i++) if (i === cell || sees(this.g, cell, i)) this.cand[i] = false
  }
  apply(s: Step) {
    if (s.kind === 'cat') this.place(s.cells[0])
    else for (const c of s.cells) this.cand[c] = false
  }
  get done() { return this.cats.size === this.g.n }

  next(): Step | null {
    const { g, cand, cats, units } = this
    const n = g.n
    const open = units
      .map((u, idx) => ({ idx, name: u.name, all: u.cells, left: u.cells.filter(c => cand[c]) }))
      .filter(u => !u.all.some(c => cats.has(c)))
    if (open.some(u => u.left.length === 0)) return null

    for (const u of open) if (u.left.length === 1)
      return { kind: 'cat', cells: u.left, focus: u.all, level: 1, text: L(`Per ${u.name} resta una sola casella libera: il gatto va lì.`, `Only one square is left for ${u.name}: the cat goes there.`) }

    // Una zona chiusa in una sola riga o colonna, e viceversa.
    for (const u of open) for (const v of open) {
      if (u === v || (u.idx < n) === (v.idx < n)) continue
      if (!u.left.every(c => v.all.includes(c))) continue
      const cells = v.left.filter(c => !u.all.includes(c))
      if (cells.length) return { kind: 'cross', cells, focus: u.left, level: 2, text: L(`Il gatto per ${u.name} sta di sicuro dentro ${v.name}: le altre caselle vanno escluse.`, `The cat for ${u.name} must be inside ${v.name}, so rule out the other squares there.`) }
    }

    // Un gatto qui toglierebbe ogni possibilità a un'altra zona, riga o colonna.
    for (const u of open) {
      const cells: number[] = []
      for (let i = 0; i < cand.length; i++) if (cand[i] && !u.all.includes(i) && u.left.every(c => sees(g, i, c))) cells.push(i)
      if (cells.length) return { kind: 'cross', cells, focus: u.left, level: 3, text: L(`Un gatto nelle caselle segnate non lascerebbe più posto per ${u.name}.`, `A cat on any marked square would leave no room for ${u.name}.`) }
    }

    // k zone chiuse in k righe/colonne, e viceversa.
    const regs = open.filter(u => u.idx < n)
    for (const base of [n, 2 * n]) {
      const lines = open.filter(u => u.idx >= base && u.idx < base + n)
      const lineOf = (c: number) => base === n ? (c / n) | 0 : c % n
      const what = base === n ? L('righe', 'rows') : L('colonne', 'columns')
      const regMask = new Map(regs.map(u => [u.idx, u.left.reduce((m, c) => m | (1 << lineOf(c)), 0)]))
      const lineMask = new Map(lines.map(u => [u.idx - base, u.left.reduce((m, c) => m | (1 << g.reg[c]), 0)]))
      for (let k = 2; k <= Math.min(4, regs.length - 1); k++) {
        for (const set of combos([...regMask.keys()], k)) {
          const m = set.reduce((a, x) => a | regMask.get(x)!, 0)
          if (popcount(m) !== k) continue
          const cells = lines.filter(u => m & (1 << (u.idx - base))).flatMap(u => u.left.filter(c => !set.includes(g.reg[c])))
          if (cells.length) return {
            kind: 'cross', cells, level: 4, focus: regs.filter(u => set.includes(u.idx)).flatMap(u => u.left),
            text: L(`Le zone ${set.map(x => COLOR_NAMES[g.pal[x]]).join(', ')} occupano da sole ${k} ${what}: lì non c'è posto per altri colori.`, `The ${set.map(x => COLOR_NAMES[g.pal[x]]).join(', ')} areas fill ${k} ${what} by themselves, so no other color fits there.`),
          }
        }
        for (const set of combos([...lineMask.keys()], k)) {
          const m = set.reduce((a, x) => a | lineMask.get(x)!, 0)
          if (popcount(m) !== k) continue
          const cells = regs.filter(u => m & (1 << u.idx)).flatMap(u => u.left.filter(c => !set.includes(lineOf(c))))
          if (cells.length) return {
            kind: 'cross', cells, level: 4, focus: lines.filter(u => set.includes(u.idx - base)).flatMap(u => u.left),
            text: L(`Le ${what} ${set.map(x => x + 1).join(', ')} contengono solo ${k} colori: quei gatti stanno lì, non altrove.`, `The ${what} ${set.map(x => x + 1).join(', ')} hold only ${k} colors, so those cats are there and nowhere else.`),
          }
        }
      }
    }
    return null
  }
}

/** Livello massimo di ragionamento richiesto, o 0 se servirebbe tirare a indovinare. */
export function rate(g: Grid): number {
  const d = new Deducer(g)
  let max = 0
  while (!d.done) {
    const s = d.next()
    if (!s) return 0
    max = Math.max(max, s.level)
    d.apply(s)
  }
  return max
}

/** Prossimo passo utile per chi ha già questi gatti giusti e queste X. */
export function hint(g: Grid, solution: number[], cats: Iterable<number>, crosses: Set<number>): Step | null {
  const have = new Set(cats)
  const bad = solution.filter(c => crosses.has(c) && !have.has(c))
  if (bad.length) return { kind: 'cat', cells: [bad[0]], focus: [bad[0]], level: 1, text: L('Attenzione, questa X è sbagliata: qui c\'è un gatto.', 'Careful, this X is wrong: there is a cat here.') }
  const d = new Deducer(g, have)
  while (!d.done) {
    const s = d.next()
    if (!s) return null
    if (s.kind === 'cat') return s
    const fresh = s.cells.filter(c => !crosses.has(c))
    if (fresh.length) return { ...s, cells: fresh }
    d.apply(s)
  }
  return null
}

/** Le caselle escluse dai gatti già trovati. */
export function obvious(g: Grid, cats: Iterable<number>): number[] {
  const list = [...cats], out: number[] = []
  for (let i = 0; i < g.reg.length; i++) if (!list.includes(i) && list.some(c => sees(g, c, i))) out.push(i)
  return out
}

// ---------- Generatore ----------

function randomSolution(n: number, rnd: Rng): number[] {
  const cols: number[] = []
  const go = (): boolean => {
    if (cols.length === n) return true
    const opts = [...Array(n).keys()].filter(c => !cols.includes(c) && (cols.length === 0 || Math.abs(c - cols[cols.length - 1]) > 1))
    shuffle(opts, rnd)
    for (const c of opts) { cols.push(c); if (go()) return true; cols.pop() }
    return false
  }
  go()
  return cols.map((c, r) => r * n + c)
}

function shuffle<T>(a: T[], rnd: Rng) {
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}

function neighbours(n: number, i: number): number[] {
  const r = (i / n) | 0, c = i % n, o: number[] = []
  if (r > 0) o.push(i - n)
  if (r < n - 1) o.push(i + n)
  if (c > 0) o.push(i - 1)
  if (c < n - 1) o.push(i + 1)
  return o
}

export function connected(g: Grid, k: number, without = -1): boolean {
  const cells = g.reg.flatMap((x, i) => (x === k && i !== without ? [i] : []))
  if (!cells.length) return false
  const seen = new Set([cells[0]]), q = [cells[0]]
  while (q.length) for (const j of neighbours(g.n, q.pop()!)) if (j !== without && g.reg[j] === k && !seen.has(j)) { seen.add(j); q.push(j) }
  return seen.size === cells.length
}

function attempt(n: number, rnd: Rng): Grid | null {
  const sol = randomSolution(n, rnd)
  const pal = shuffle([...Array(10).keys()], rnd).slice(0, n)
  const reg: number[] = Array(n * n).fill(-1)
  sol.forEach((c, i) => { reg[c] = i })
  const weight = pal.map(() => 0.15 + rnd() * rnd() * 2)
  for (let left = n * n - n; left > 0;) {
    const front: [number, number][] = []
    let tot = 0
    for (let i = 0; i < n * n; i++) if (reg[i] < 0) for (const j of neighbours(n, i)) if (reg[j] >= 0) { front.push([i, reg[j]]); tot += weight[reg[j]] }
    let x = rnd() * tot
    let pick = front[front.length - 1]
    for (const f of front) { x -= weight[f[1]]; if (x <= 0) { pick = f; break } }
    reg[pick[0]] = pick[1]
    left--
  }
  const g = { n, reg, pal }
  // Finché esiste una seconda soluzione, si sposta un confine che la rompe.
  for (let it = 0; it < 80; it++) {
    const alt = solve(g, 2).find(s => s.some((c, r) => c !== sol[r]))
    if (!alt) return g
    const moves: [number, number][] = []
    for (const c of alt) if (!sol.includes(c) && connected(g, reg[c], c))
      for (const j of neighbours(n, c)) if (reg[j] !== reg[c]) moves.push([c, reg[j]])
    if (!moves.length) return null
    const [c, k] = moves[Math.floor(rnd() * moves.length)]
    reg[c] = k
  }
  return null
}

/** Quanti ragionamenti difficili servono in tutto: 0 se non basta la logica. */
export function effort(g: Grid): number {
  const d = new Deducer(g)
  let e = 1
  while (!d.done) {
    const s = d.next()
    if (!s) return 0
    e += [0, 0, 1, 3, 8][s.level]
    d.apply(s)
  }
  return e
}

/** Griglia con una sola soluzione, raggiungibile con la logica, con uno sforzo tra min e max o il più vicino trovato.
 *  Si contano i tentativi, non il tempo: con lo stesso seme ogni telefono ottiene la stessa griglia. */
export function generate(n: number, rnd: Rng, min = 1, max = 99): Grid {
  let best: Grid | null = null, off = Infinity
  for (let good = 0; !best || good < (n > 9 ? 40 : 80);) {
    const g = attempt(n, rnd)
    const e = g ? effort(g) : 0
    if (!g || !e) continue
    good++
    const d = e < min ? min - e : e > max ? e - max : 0
    if (d < off) { best = g; off = d }
    if (!d) break
  }
  return best!
}
