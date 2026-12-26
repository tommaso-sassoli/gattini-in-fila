// Suoni sintetizzati (nessun file da scaricare) e vibrazione.

let on = true
let ctx: AudioContext | null = null, out: GainNode | null = null
export const feedback = (v: boolean) => { on = v }

/** I telefoni lasciano partire l'audio solo dopo un tocco. */
export function unlock() {
  if (!on) return
  try {
    if (!ctx) {
      // Senza questo, su iPhone in modalità silenziosa non si sente niente.
      const session = (navigator as { audioSession?: { type: string } }).audioSession
      if (session) session.type = 'playback'
      ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = .9; out.connect(ctx.destination)
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch { /* audio non disponibile */ }
}
/** In secondo piano iOS ferma l'audio e a volte non lo riprende: al ritorno se ne crea uno nuovo. */
export function sleep() { void ctx?.close().catch(() => {}); ctx = out = null }

function note(f: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', to = f) {
  if (!ctx || !out) return
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain()
  o.type = type
  o.frequency.setValueAtTime(f, t)
  if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + .008)
  g.gain.exponentialRampToValueAtTime(.0001, t + len)
  o.connect(g).connect(out)
  o.start(t); o.stop(t + len + .02)
}

// Safari su iPhone non ha navigator.vibrate, ma dà un colpetto quando si tocca un interruttore di sistema.
// Da iOS 26.5 vale solo per un tocco vero: perciò un'etichetta invisibile copre la griglia, e il suo
// interruttore scatta solo se quel tocco deve farsi sentire. I colpetti in più riescono sulle versioni precedenti.
const native = () => !('vibrate' in navigator) && 'switch' in HTMLInputElement.prototype
let touching = false, wanted: number[] | null = null
function makeSwitch() {
  const l = document.createElement('label'), i = document.createElement('input')
  i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1
  i.addEventListener('click', e => e.stopPropagation())
  l.setAttribute('aria-hidden', 'true'); l.append(i)
  return l
}
function tick() {
  const l = makeSwitch()
  l.style.display = 'none'
  document.head.append(l); l.click(); l.remove()
}
function rest(ms: number[]) {
  let at = 0
  ms.forEach((x, i) => { if (i && i % 2 === 0) setTimeout(tick, at); at += x })
}
/** Da chiamare dopo aver disegnato la griglia. */
export function hapticPad(board: HTMLElement) {
  if (!native()) return
  const l = makeSwitch()
  l.className = 'pad'
  l.addEventListener('pointerdown', () => { touching = true; wanted = null })
  l.addEventListener('pointercancel', () => { touching = false; wanted = null })
  l.addEventListener('click', e => {
    if (!e.isTrusted) return
    touching = false
    if (on && wanted) rest(wanted); else e.preventDefault()
    wanted = null
  })
  board.append(l)
}
/** Durate alternate: vibra, pausa, vibra... */
function buzz(...ms: number[]) {
  if ('vibrate' in navigator) { navigator.vibrate(ms); return }
  if (!native()) return
  if (touching) { if (!wanted || ms.length > wanted.length) wanted = ms }
  else { tick(); rest(ms) }
}

const SOUNDS = {
  x: () => note(520, 0, .06, .35, 'triangle', 380),
  togli: () => note(340, 0, .06, .3, 'triangle', 460),
  gatto: () => { note(620, 0, .13, .3, 'triangle', 930); note(1240, .07, .16, .13); buzz(20) },
  errore: () => { note(210, 0, .2, .4, 'triangle', 120); note(160, .1, .24, .3, 'triangle', 90); buzz(60, 50, 60) },
  via: () => note(880, 0, .3, .25, 'triangle'),
  conto: () => note(440, 0, .12, .2, 'triangle'),
  dispetto: () => { note(700, 0, .16, .25, 'triangle', 300); note(500, .14, .2, .2, 'triangle', 220); buzz(40, 40, 40) },
  risolto: () => {
    [523, 659, 784, 1047].forEach((f, i) => { note(f, i * .1, .3, .3, 'triangle'); note(f * 2, i * .1, .2, .07) })
    note(1319, .44, .6, .25, 'triangle'); note(784, .44, .6, .15)
    buzz(30, 70, 30, 70, 30, 90, 120)
  },
  finale: () => { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => note(f, i * .12, .32, .3, 'triangle')); buzz(40, 80, 40, 80, 160) },
}
export function play(k: keyof typeof SOUNDS) {
  if (!on) return
  try { SOUNDS[k]() } catch { /* il gioco non dipende dai suoni */ }
}
