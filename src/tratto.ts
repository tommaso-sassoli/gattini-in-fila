// Tratto del dito sulla griglia. Chi va dritto resta sulla sua riga (o colonna) anche se il dito oscilla;
// si cambia direzione solo con una svolta decisa. Coordinate in caselle: 2.5 è il centro della terza.
const ENTER = .7    // quanto ci si deve allontanare dal centro per prendere la casella accanto (.5 è il bordo)
const TURN = 1      // quanto si deve uscire di lato perché sia una svolta
const SWERVE = .6   // e quanto di quello spostamento deve essere recente, non una deriva lungo il tratto

export class Stroke {
  private at: [number, number]                 // ultima casella presa: colonna, riga
  private axis: 0 | 1 | null = null            // 0: lungo la riga, 1: lungo la colonna
  private anchor: [number, number]             // dov'era il dito quando ha preso l'ultima casella
  constructor(cell: number, private n: number, x: number, y: number) { this.at = [cell % n, Math.floor(cell / n)]; this.anchor = [x, y] }

  private advance(k: 0 | 1, p: [number, number], out: number[]) {
    const d = p[k] - this.at[k] - .5, dir = Math.sign(d)
    for (let i = Math.floor(Math.abs(d) + 1 - ENTER); i > 0; i--) {
      const to = this.at[k] + dir
      if (to < 0 || to >= this.n) return
      this.at[k] = to; this.anchor = [...p]; out.push(this.at[1] * this.n + this.at[0])
    }
  }
  /** Il dito è in (x, y): caselle nuove da segnare. */
  move(x: number, y: number): number[] {
    const p: [number, number] = [x, y], out: number[] = [], off = (k: 0 | 1) => Math.abs(p[k] - this.at[k] - .5)
    this.axis ??= Math.max(off(0), off(1)) < ENTER ? null : off(0) >= off(1) ? 0 : 1
    if (this.axis === null) return out
    this.advance(this.axis, p, out)
    const side = this.axis ? 0 : 1
    if (off(side) >= TURN && Math.abs(p[side] - this.anchor[side]) >= SWERVE) { this.axis = side; this.advance(side, p, out) }
    return out
  }
}
