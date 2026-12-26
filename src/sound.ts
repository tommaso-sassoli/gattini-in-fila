// Suoni (registrazioni vere, montate da grafica/suoni/genera.py) e vibrazione.
import x from './suoni/x.mp3'
import togli from './suoni/togli.mp3'
import miao1 from './suoni/miao1.mp3'
import miao2 from './suoni/miao2.mp3'
import miao3 from './suoni/miao3.mp3'
import gatto from './suoni/gatto.mp3'
import errore from './suoni/errore.mp3'
import conto from './suoni/conto.mp3'
import via from './suoni/via.mp3'
import dispetto from './suoni/dispetto.mp3'
import risolto from './suoni/risolto.mp3'
import finale from './suoni/finale.mp3'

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
      ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = .7
      // Più suoni insieme non devono gracchiare.
      const soft = ctx.createDynamicsCompressor(); soft.threshold.value = -9; soft.ratio.value = 8; soft.attack.value = .002; out.connect(soft).connect(ctx.destination)
    }
    if (ctx.state !== 'running') void ctx.resume().catch(() => {})
  } catch { /* audio non disponibile */ }
}
/** In secondo piano iOS ferma l'audio e a volte non lo riprende: al ritorno se ne crea uno nuovo. */
export function sleep() { void ctx?.close().catch(() => {}); ctx = out = null }

const FILES = { x, togli, miao1, miao2, miao3, gatto, errore, conto, via, dispetto, risolto, finale }
type Take = keyof typeof FILES
/** Il suono pronto, e il punto in cui comincia: l'mp3 aggiunge un attimo di silenzio che si sentirebbe come ritardo. */
const takes: Partial<Record<Take, { b: AudioBuffer; from: number }>> = {}
/** Si preparano subito, prima del primo tocco. */
export function prepare() {
  try {
    const off = new OfflineAudioContext(1, 1, 44100)
    for (const k of Object.keys(FILES) as Take[]) off.decodeAudioData(FILES[k].slice().buffer as ArrayBuffer, b => {
      const d = b.getChannelData(0); let i = 0; while (i < d.length && Math.abs(d[i]) < .001) i++
      takes[k] = { b, from: Math.max(0, i / b.sampleRate - .002) }
    }, () => {})
  } catch { /* audio non disponibile */ }
}
const last: Record<string, string> = {}
/** Una variante a caso, mai due volte la stessa di fila. */
function oneOf(group: string, list: Take[]): Take {
  const l = list.filter(k => k !== last[group]); return last[group] = l[Math.floor(Math.random() * l.length)], last[group] as Take
}
function take(k: Take, at = 0, vol = 1, drift = .03) {
  const t = takes[k]; if (!ctx || !out || !t) return
  const n = ctx.createBufferSource(), g = ctx.createGain()
  // Altezza e forza cambiano appena, come in un gesto vero.
  n.buffer = t.b; n.playbackRate.value = 1 + (Math.random() * 2 - 1) * drift; g.gain.value = vol * (drift ? .88 + Math.random() * .12 : 1)
  n.connect(g).connect(out); n.start(ctx.currentTime + at, t.from)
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
/** Durate alternate: colpetto, pausa, colpetto... Tutti cortissimi, secchi come i tasti della tastiera: mai un ronzio. */
function buzz(...ms: number[]) {
  if ('vibrate' in navigator) { navigator.vibrate(ms); return }
  if (!native()) return
  if (touching) { if (!wanted || ms.length > wanted.length) wanted = ms }
  else { tick(); rest(ms) }
}

/** Segni messi uno dietro l'altro: ognuno un po' più piano, fino a un terzo. Dopo una pausa si riparte. */
let lastMark = 0, row = 0
function again() {
  const t = performance.now(); row = t - lastMark < 700 ? row + 1 : 0; lastMark = t
  return Math.max(.35, .85 ** row)
}

const SOUNDS = {
  x: () => { take('x', 0, again(), 0); buzz(10) },
  togli: () => { take('togli', 0, again(), 0); buzz(10) },
  gatto: () => { take('gatto', 0, 1, .012); take(oneOf('miao', ['miao1', 'miao2', 'miao3']), .1, .8, .05); buzz(12) },
  errore: () => { take('errore'); buzz(12, 70, 12) },
  via: () => take('via', 0, 1, 0),
  conto: () => take('conto', 0, 1, 0),
  dispetto: () => { take('dispetto', 0, 1, .02); buzz(12, 60, 12) },
  risolto: () => { take('risolto', .12, 1, 0); buzz(12, 90, 12, 90, 12, 110, 14) },
  finale: () => { take('finale', 0, 1, 0); buzz(12, 100, 12, 100, 14) },
}
/** `dragging`: il dito sta scorrendo sulle caselle. Lì non arriva nessun tocco vero, quindi il colpetto si prova subito. */
export function play(k: keyof typeof SOUNDS, dragging = false) {
  if (!on) return
  if (dragging) { touching = false; wanted = null }
  try { SOUNDS[k]() } catch { /* il gioco non dipende dai suoni */ }
}
