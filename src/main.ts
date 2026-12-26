import './polyfill'
import { feedback, hapticPad, play, sleep, unlock } from './sound'
import { cat, cross, earShape, fish, FURS, icons } from './art'
import { COLOR_NAMES, type Step } from './game'
import { Net, newSecret, validSecret } from './net'
import { Session, type Diff, type Env, type Mode, type Power, type Snap } from './session'

const $ = (id: string) => document.getElementById(id)
const app = $('app')!
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
/** Riscrive un elemento solo se il contenuto è cambiato. */
let pressed: Element | null = null
const drawn = new WeakMap<Element, string>()
const written = new WeakMap<Element, string>()
function put(id: string, html: string) {
  const el = $(id)
  if (pressed && el?.contains(pressed)) return   // un dito è qui sopra: ricreare il pulsante farebbe perdere il tocco
  if (el && written.get(el) !== html) { el.innerHTML = html; written.set(el, html) }
}
const store = {
  get: (k: string) => { try { return localStorage.getItem('gattini.' + k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem('gattini.' + k, v) } catch { /* spazio pieno o navigazione privata */ } },
}
let toastTimer = 0
let flash = { s: '', until: 0 }
/** In partita il messaggio va nella riga sotto la griglia, dove non copre niente. */
function toast(s: string) {
  if (S && screen.startsWith('play') && !document.querySelector('.sheet')) { flash = { s, until: Date.now() + 2800 }; draw(); return }
  const t = $('toast')!
  t.textContent = s; t.className = 'on'
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => { t.className = '' }, 2600)
}
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

const MODES: Record<Exclude<Mode, 'solo'>, [string, string]> = {
  gara: ['Gara', 'Stessa griglia per tutti. Chi la finisce prima fa più punti.'],
  conquista: ['Conquista', 'Una sola griglia. Chi trova il gatto si prende la zona, chi sbaglia resta fermo 5 secondi.'],
  dispetti: ['Dispetti', 'Come la gara, ma ogni due gatti ricevi un dispetto da fare a qualcuno.'],
  coop: ['Tutti insieme', 'Griglia e pesciolini in comune. Quanti livelli di fila riuscite a superare?'],
}
const POWERS: Record<Power, string> = { nebbia: 'Nebbia', gatto: 'Zampette', sbiadito: 'Scolora' }
const EMOJI = ['😹', '😻', '🙀', '😾', '👏']

const pid = store.get('pid') ?? (() => { const p = newSecret().slice(0, 10); store.set('pid', p); return p })()
const profile = { name: store.get('name') ?? '', fur: Number(store.get('fur') ?? 0), calm: store.get('calm') === '1' }

let S: Session | null = null
let net: Net | null = null
let secret = ''
let screen = ''
let tip: Step | null = null
let aim = -1
let stroke = { on: false, v: 1 as 0 | 1, first: -1, last: -1, moved: false, started: false }
let tap = { c: -1, t: 0, cleared: false }
let helpOpen = false, peek = false
let tool: 'x' | 'gatto' = 'x'
let seen = { key: '', errs: 0, powers: 0 }

const linkSecret = () => { const s = location.hash.slice(1); return validSecret(s) ? s : '' }
const env = (send: Env['send'], connected: () => boolean): Env => ({
  send, connected, now: () => Date.now(), random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32, load: store.get, save: store.set,
})

// ---------- Entrare e uscire ----------
async function enter(sec: string, create: boolean) {
  secret = sec
  store.set('last', sec)
  store.set('tab', tab)
  history.replaceState(null, '', '#' + sec)
  let mine: Net | null = null
  const s = new Session(pid, profile.name, profile.fur, profile.calm, env(e => mine?.send(e), () => !!mine?.connected), 'room.' + sec)
  S = s
  s.onChange = redraw
  if (create) s.create('gara')
  draw()
  const n = await Net.open(sec, pid, e => { if (S === s) s.receive(e) }, draw, () => { if (S === s) s.hello() })
  if (S !== s) { n.close(); return }
  mine = net = n
  draw()
}
function solo() {
  S = new Session(pid, profile.name, profile.fur, profile.calm, env(() => {}, () => true), 'solo')
  S.onChange = redraw
  if (S.room?.phase !== 'play') {
    const level = Number(store.get('level') ?? 1)
    S.create('solo'); S.startSolo(level)
  }
  draw()
}
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const dailyTime = () => Number(store.get('daily.' + today()) ?? 0)
function daily() {
  S = new Session(pid, profile.name, profile.fur, profile.calm, env(() => {}, () => true), 'daily')
  S.onChange = redraw
  if (S.room?.daily !== today()) { S.create('solo'); S.startDaily(today()) }
  draw()
}
async function shareDaily() {
  const text = `Sfida del giorno di Gattini in fila: fatta in ${clock(dailyTime())}. Riesci a fare meglio?`, url = location.origin + location.pathname
  if (navigator.share) { try { await navigator.share({ text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast('Copiato: incollalo nella chat') } catch { prompt('Copia questo testo', `${text} ${url}`) }
}
/** Durante la partita lo schermo non si spegne da solo (dove il telefono lo permette). */
let lock: { release(): Promise<void> } | null = null, locking = false
async function keepAwake(on: boolean) {
  if (locking || on === !!lock || document.hidden || !('wakeLock' in navigator)) return
  locking = true
  try {
    if (on) { const l = await navigator.wakeLock.request('screen'); l.addEventListener('release', () => { lock = null }); lock = l }
    else { await lock?.release(); lock = null }
  } catch { /* batteria scarica o permesso negato */ }
  locking = false
}
const tab = Math.random().toString(36).slice(2)
window.addEventListener('storage', e => { if (e.key === 'gattini.tab' && net && e.newValue !== tab) { const n = net; net = null; n.close(); leave(); toast('Hai aperto il gioco in un\'altra scheda: continua da lì') } })
function leave() {
  if (net) { S?.bye(); net.close(); net = null }
  S = null; secret = ''; tip = null; aim = -1; helpOpen = false; keepAwake(false)
  history.replaceState(null, '', location.pathname + location.search)
  draw()
}
async function share() {
  const url = location.href
  const text = `${profile.name} ti sfida a Gattini in fila`
  if (navigator.share) { try { await navigator.share({ title: 'Gattini in fila', text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(url); toast('Link copiato: mandalo a chi vuoi') } catch { prompt('Copia questo link', url) }
}

// ---------- Schermate ----------
const rules = `<ul class="rules"><li><b>Un gatto</b> per ogni riga, colonna e colore.</li><li><b>I gatti non si toccano</b>, nemmeno in diagonale.</li><li><b>Un tocco</b> mette la X, <b>due tocchi</b> il gatto. Trascina per segnare più X.</li><li><b>Ogni errore</b> costa un pesciolino. Finiti quelli, sei fuori.</li></ul>`

let sound = store.get('sound') !== '0'
feedback(sound)
function setSound(v: boolean) { sound = v; store.set('sound', v ? '1' : '0'); feedback(v); unlock() }
for (const t of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(t, unlock, true)
const soundSwitch = () => `<button class="sw" role="switch" data-a="sound" aria-checked="${sound}"><i></i><span><b>Suoni e vibrazione</b></span></button>`
function homeHtml() {
  const guest = linkSecret(), last = !guest && validSecret(store.get('last') ?? ''), done = dailyTime(), lead = guest || last
  return `<div class="hero"><span>${cat(0, 'felice')}</span><span>${cat(1)}</span><span>${cat(3)}</span></div>
  <h1>Gattini in fila</h1><p>${guest ? 'Ti hanno invitato in una stanza. Scegli nome e gatto, poi entra.' : 'Un rompicapo di gatti da giocare insieme, ognuno dal suo telefono.'}</p>
  <h2><label for="name">Come ti chiami?</label></h2><input class="field" id="name" maxlength="14" autocomplete="given-name" value="${esc(profile.name)}">
  <h2>Il tuo gatto</h2><div class="furs">${FURS.map((f, i) => `<button data-a="fur" data-v="${i}" aria-label="${f.name}" aria-pressed="${i === profile.fur}">${cat(i)}</button>`).join('')}</div>
  <div class="stack">${lead ? `<button class="btn main" data-a="join">${guest ? 'Entra nella stanza' : 'Torna nella vostra stanza'}</button>` : ''}<button class="btn ${lead ? '' : 'main'}" data-a="create">${lead ? 'Crea un\'altra stanza' : 'Crea una stanza'}</button><button class="btn" data-a="daily">Sfida del giorno${done ? `, fatta in ${clock(done)}` : ''}</button><button class="btn" data-a="solo">Gioca da solo, livello ${Number(store.get('level') ?? 1)}</button></div>
  <div class="panel suoni">${soundSwitch()}</div><h2>Regole</h2>${rules}`
}
const lobbyHtml = `<div class="top"><button class="round" data-a="leave" aria-label="Esci dalla stanza">${icons.back}</button><button id="net" data-a="net"></button></div>
  <h2>Chi c'è</h2><div class="panel" id="who"></div>
  <div class="stack"><button class="btn" data-a="share">Invita con un link</button></div>
  <h2>A cosa giochiamo</h2><div class="modes" role="radiogroup" id="modes"></div>
  <h2>Difficoltà</h2><div class="seg" role="radiogroup" id="diff"></div>
  <h2>Quanti round</h2><div class="seg" role="radiogroup" id="rounds"></div>
  <h2><label for="stake">Cosa rischia chi perde?</label></h2><input class="field" id="stake" maxlength="60" placeholder="Per esempio: lava i piatti">
  <div class="stack panel" id="switches"></div><div class="stack" id="go"></div>`
const playHtml = `<div class="top bar"><button class="round" data-a="leave" aria-label="Esci">${icons.back}</button><div class="stat" id="round"></div><div class="fishes" id="fishes"></div><div class="stat hot" id="time"></div><button class="round" data-a="help" aria-label="Regole">${icons.help}</button></div>
  <div class="rivals" id="rivals"></div>
  <div class="how"><span>1 gatto per colore</span><span>1 gatto per riga e colonna</span><span>I gatti non possono toccarsi</span></div>
  <div class="tab" id="tab" aria-hidden="true"></div>
  <div class="boardwrap"><div class="board" id="board" role="grid" aria-label="Griglia"></div><div id="over"></div></div>
  <div class="note" id="note" aria-live="polite"></div><div class="powers" id="powers"></div><div class="helps" id="helps"></div><div class="reacts" id="reacts"></div><div id="sheet"></div>`

let queued = false
/** Più cambiamenti nello stesso fotogramma fanno un solo disegno. */
function redraw() {
  if (queued) return
  queued = true
  requestAnimationFrame(() => { queued = false; draw() })
}
function draw() {
  const r = S?.room
  const want = !S ? 'home' : !r ? 'wait' : r.phase === 'lobby' || (r.phase === 'final' && r.mode === 'solo') ? 'lobby' : r.phase === 'final' ? 'final' : 'play:' + S.key
  if (want !== screen) {
    if (want === 'final' && screen.startsWith('play')) play('finale')
    screen = want; flash.until = 0; $('toast')!.className = ''; tip = null; aim = -1; stroke.on = false; tap.c = -1; peek = false; tool = 'x'
    app.className = (r?.mode === 'solo' ? 'solo ' : '') + (want.startsWith('play') ? 'play' : '')
    app.innerHTML = want === 'home' ? homeHtml() : want === 'wait' ? `<div class="top"><button class="round" data-a="leave" aria-label="Esci">${icons.back}</button><button id="net" data-a="net"></button></div><div class="hero"><span>${cat(profile.fur)}</span></div><h1>Cerco la stanza</h1><p id="waitmsg"></p>` : want === 'lobby' ? lobbyHtml : want === 'final' ? '<div id="final"></div>' : playHtml
    if (want.startsWith('play')) buildBoard()
    scrollTo(0, 0)
    app.classList.remove('nuovo'); void app.offsetWidth; app.classList.add('nuovo')
  }
  if ($('net')) { $('net')!.className = 'net' + (net?.connected ? ' on' : ''); put('net', net?.connected ? 'Collegato' : 'Mi collego…') }
  if (want === 'wait') put('waitmsg', net?.connected ? 'Appena chi ti ha invitato apre il gioco, entri da solo.' : 'Mi sto collegando. Se non succede nulla, prova un\'altra rete o passa dal Wi-Fi ai dati.')
  if (want === 'lobby') drawLobby()
  if (want === 'final') drawFinal()
  if (want.startsWith('play')) drawPlay()
}

const opt = (a: string, v: string | number, label: string, on: boolean, dis: boolean) => `<button role="radio" data-a="${a}" data-v="${v}" aria-checked="${on}" ${dis ? 'disabled' : ''}>${label}</button>`
function drawLobby() {
  const s = S!, r = s.room!, lead = s.leading
  const ids = [...new Set([...s.online, ...r.roster.filter(id => s.snapOf(id))])]
  put('who', ids.map(id => { const p = s.snapOf(id)!; return `<div class="row who ${s.isOnline(id) ? '' : 'off'}"><span class="av">${cat(p.fur)}</span><span class="nm">${esc(p.name)}${id === pid ? ' (tu)' : ''}${r.wins[id] ? `<br><span class="muted">${r.wins[id]} ${r.wins[id] === 1 ? 'partita vinta' : 'partite vinte'}</span>` : ''}</span>${lead ? `<button class="tag" data-a="easy" data-v="${esc(id)}" aria-pressed="${!!r.easy[id]}">${r.easy[id] ? 'Con aiutino' : 'Dai un aiutino'}</button>` : r.easy[id] ? '<span class="muted">con aiutino</span>' : ''}</div>`}).join('') + '<p class="muted">Con l\'aiutino si hanno 5 pesciolini e più aiuti.</p>')
  put('modes', (Object.keys(MODES) as (keyof typeof MODES)[]).map(m => `<button class="mode" role="radio" data-a="mode" data-v="${m}" aria-checked="${r.mode === m}" ${lead ? '' : 'disabled'}><b>${MODES[m][0]}</b><span class="muted">${MODES[m][1]}</span></button>`).join(''))
  put('diff', ([['morbida', 'Morbida'], ['giusta', 'Giusta'], ['tosta', 'Tosta']] as const).map(([v, l]) => opt('diff', v, l, r.diff === v, !lead)).join(''))
  put('rounds', [1, 3, 5, 7].map(v => opt('rounds', v, String(v), r.rounds === v, !lead)).join(''))
  const st = $('stake') as HTMLInputElement
  st.disabled = !lead
  if (document.activeElement !== st) st.value = r.stake
  put('switches', `<button class="sw" role="switch" data-a="handicap" aria-checked="${r.handicap}" ${lead ? '' : 'disabled'}><i></i><span><b>Vantaggio automatico</b><br><span class="muted">Chi è in testa parte qualche secondo dopo.</span></span></button><button class="sw" role="switch" data-a="calm" aria-checked="${s.me.calm}"><i></i><span><b>Niente dispetti a me</b><br><span class="muted">Vale solo per te.</span></span></button>`)
  $('modes')!.classList.toggle('fixed', !lead)
  const n = s.online.length
  put('go', lead ? `<button class="btn main" data-a="start" ${n > 1 ? '' : 'disabled'}>${n > 1 ? `Si comincia in ${n}` : 'Aspetto che entri qualcuno'}</button>` : `<p>Decide ${esc(s.who(s.leader).name)}. Aspetta il via.</p>`)
}

/** Misure in pixel interi: caselle e spazi tutti uguali, e niente può allargarli. */
function fitBoard() {
  const b = $('board'), n = S?.room?.n
  if (!b || !n) return
  const w = b.parentElement!.clientWidth - 16, gap = w < 300 ? 2 : 3, cell = Math.floor((w - gap * (n - 1)) / n)
  if (cell < 1) return
  b.style.gap = `${gap}px`
  b.style.gridTemplateColumns = b.style.gridTemplateRows = `repeat(${n},${cell}px)`
  const side = cell * n + gap * (n - 1)
  b.style.width = b.style.height = `${side}px`
  b.style.marginLeft = `${Math.floor((w - side) / 2)}px`
}
const fitter = new ResizeObserver(fitBoard)

function buildBoard() {
  const s = S!, g = s.grid, b = $('board')!
  b.innerHTML = g.reg.map((k, i) => `<div class="cell" role="gridcell" tabindex="${i ? -1 : 0}" data-c="${i}" style="background:var(--c${g.pal[k]})"></div>`).join('')
  hapticPad(b)
  fitBoard()
  fitter.disconnect(); fitter.observe(b.parentElement!)
  b.onkeydown = e => {
    const c = Number((e.target as HTMLElement).dataset.c), n = g.n
    const to = { ArrowLeft: c % n ? c - 1 : c, ArrowRight: c % n < n - 1 ? c + 1 : c, ArrowUp: c - n, ArrowDown: c + n }[e.key]
    if (to !== undefined) { e.preventDefault(); (b.children[to] as HTMLElement | undefined)?.focus() }
    else if (e.key === 'Enter') { e.preventDefault(); place(c) }
    else if (e.key === ' ') { e.preventDefault(); s.setMarks([c], s.crosses().has(c) ? 0 : 1) }
  }
  let q = b.getBoundingClientRect()
  const at = (e: PointerEvent) => {
    if (e.type === 'pointerdown') q = b.getBoundingClientRect()
    const x = Math.floor(((e.clientX - q.left) / q.width) * g.n), y = Math.floor(((e.clientY - q.top) / q.height) * g.n)
    return x < 0 || y < 0 || x >= g.n || y >= g.n ? -1 : y * g.n + x
  }
  b.onpointerdown = e => {
    const c = at(e)
    if (c < 0 || !e.isPrimary || !s.canPlay) return
    // Un dito è già agganciato alla griglia, e fermare l'evento toglierebbe la vibrazione su iPhone.
    if (e.pointerType !== 'touch') e.preventDefault()
    if (e.pointerType !== 'touch') try { b.setPointerCapture(e.pointerId) } catch { /* dito già sollevato */ }
    if (tool === 'gatto') { stroke.on = false; place(c); return }
    const gap = Date.now() - tap.t, x = s.crosses().has(c) && !s.cats().has(c)
    if (tap.c === c && gap < 420) {
      const { cleared } = tap
      tap.c = -1; stroke.on = false
      // Due tocchi svelti su una X vogliono dire "toglila", non "qui c'è un gatto".
      if (!cleared || (tip?.kind === 'cat' && tip.cells.includes(c))) place(c)
      else toast('X tolta. Per il gatto, altri due tocchi')
      return
    }
    if (tap.c === c && gap < 1100 && x && !tap.cleared) toast('Per mettere il gatto: due tocchi più veloci, oppure il pulsante X qui sotto')
    tap = { c, t: Date.now(), cleared: x }
    stroke = { on: true, v: s.crosses().has(c) && !s.cats().has(c) ? 0 : 1, first: c, last: c, moved: false, started: true }
    s.beginStroke()
    s.setMarks([c], stroke.v, true)
    play(stroke.v ? 'x' : 'togli')
  }
  b.onpointermove = e => {
    if (!stroke.on) return
    const c = at(e)
    if (c < 0 || c === stroke.last) return
    // Con un dito veloce si saltano caselle: si riempie la linea.
    const n = g.n, a = stroke.last, dr = ((c / n) | 0) - ((a / n) | 0), dc = (c % n) - (a % n), k = Math.max(Math.abs(dr), Math.abs(dc))
    const line = Array.from({ length: k }, (_, i) => (((a / n) | 0) + Math.round((dr * (i + 1)) / k)) * n + (a % n) + Math.round((dc * (i + 1)) / k))
    stroke.last = c; tap.c = -1
    s.setMarks(line, stroke.v, true)
    play(stroke.v ? 'x' : 'togli')
  }
  b.onpointerup = b.onpointercancel = () => { stroke.on = false }
}
function place(c: number) {
  const s = S!, res = s.placeCat(c)
  if (res === 'no') {
    play('errore')
    const el = document.querySelector(`[data-c="${c}"]`)
    el?.classList.add('bad'); setTimeout(() => el?.classList.remove('bad'), 450)
    toast(s.room!.mode === 'conquista' ? 'Qui non c\'è: 5 secondi fermo' : 'Qui non c\'è nessun gatto')
  } else if (res === 'gia') toast('Qui hai già provato: non c\'è')
  else if (res === 'ok') play('gatto')
}

const progress = (s: Session, id: string, x: Snap | undefined) => {
  const r = s.room!
  if (r.mode === 'conquista' || r.mode === 'coop') { let k = 0; for (const o of s.cats().values()) if (o === id) k++; return r.mode === 'coop' ? `${k} ${k === 1 ? 'trovato' : 'trovati'}` : `${k} ${k === 1 ? 'zona' : 'zone'}` }
  return !x ? 'in arrivo' : x.done ? 'finito!' : x.out ? 'fuori' : `${x.cats.length} su ${r.n}`
}
let heard = { key: '', won: false, wait: 0, curses: 0 }
function drawPlay() {
  const s = S!, r = s.room!, g = s.grid, now = s.now()
  if (seen.key !== s.key) seen = { key: s.key, errs: s.errors, powers: s.powers.length }
  // Prima si aggiorna, poi si avvisa: il messaggio ridisegna la schermata.
  const was = seen
  seen = { key: s.key, errs: s.errors, powers: s.powers.length }
  if (r.mode === 'coop' && s.errors > was.errs) {
    const last = r.roster.flatMap(id => (s.live(id)?.errs ?? []).map(e => ({ id, t: e.t }))).sort((a, b) => b.t - a.t)[0]
    if (last.id !== pid) toast(`${s.who(last.id).name} ha sbagliato: un pesciolino in meno`)
  }
  if (s.powers.length > was.powers) toast('Hai un dispetto! Toccalo, poi scegli a chi farlo')
  const cats = s.cats(), xs = s.crosses(), over = r.phase === 'result', solved = over || s.me.done > 0
  const won = over ? solvedByMe(s) : s.me.done > 0
  if (won && !heard.won && heard.key === s.key) play('risolto')
  heard = { key: s.key, won, wait: heard.key === s.key ? heard.wait : 0, curses: heard.key === s.key ? heard.curses : 0 }
  const endT = s.me.done || s.me.out || now
  put('round', `${r.daily ? 'Sfida' : r.mode === 'solo' ? 'Livello' : 'Round'}<b>${r.daily ? r.daily.slice(8) + '/' + r.daily.slice(5, 7) : r.round}${r.mode === 'solo' ? '' : '/' + r.rounds}</b>`)
  put('time', `Tempo<b>${over && !s.me.done && !s.me.out ? '–' : clock(endT - r.startAt)}</b>`)
  put('fishes', s.maxLives ? Array.from({ length: s.maxLives }, (_, i) => `<span>${fish(i < s.lives)}</span>`).join('') : '')
  app.classList.toggle('many', r.roster.length > 3)
  put('rivals', r.mode === 'solo' ? '' : r.roster.map(id => {
    const p = s.snapOf(id), x = s.live(id), re = p?.react && Math.abs(now - p.react.t) < 4000 ? `<span class="bubble">${EMOJI.includes(p.react.e) ? p.react.e : ''}</span>` : ''
    const can = aim >= 0 && s.targets().includes(id)
    return `<button class="rival ${s.isOnline(id) ? '' : 'off'} ${can ? 'aim' : ''}" data-a="hit" data-v="${esc(id)}"><span class="av">${cat(s.who(id).fur, x?.done ? 'felice' : x?.out ? 'ko' : 'ok')}</span><div><div class="nm">${id === pid ? 'Tu' : esc(s.who(id).name)}</div><div class="sub">${s.isOnline(id) ? progress(s, id, x) : 'via'}</div></div>${re}</button>`
  }).join(''))
  const found = new Map([...cats].map(([c, id]) => [g.reg[c], id]))
  put('tab', g.pal.map((p, k) => `<span>${found.has(k) ? cat(s.who(found.get(k)!).fur, 'felice') : earShape(`var(--c${p})`)}</span>`).join(''))

  if (tip && (over || tip.cells.every(c => cats.has(c) || (tip!.kind === 'cross' && xs.has(c))))) tip = null
  const reveal = over && !solvedByMe(s) ? new Set(s.solution) : null
  const target = new Set(tip?.cells), focus = new Set(tip?.focus)
  const board = $('board')!
  const curses = s.curses()
  const boardClass = 'board' + (tip ? ' dimmed' : '') + (curses.some(c => c.p === 'sbiadito') ? ' sbiadito' : '')
  if (board.className !== boardClass) board.className = boardClass
  for (let i = 0; i < g.reg.length; i++) {
    const el = board.children[i] as HTMLElement, owner = cats.get(i)
    const mood = solved ? 'felice' : 'ok'
    const what = owner !== undefined ? 'g' + s.who(owner).fur + mood : reveal?.has(i) ? 'r' : xs.has(i) ? 'x' : ''
    if (drawn.get(el) !== what) {
      drawn.set(el, what)
      el.innerHTML = owner !== undefined ? `<div class="in">${cat(s.who(owner).fur, mood)}</div>` : reveal?.has(i) ? `<div style="opacity:.55">${cat(profile.fur, 'ko')}</div>` : xs.has(i) ? cross : ''
      // A griglia finita i gatti saltano uno dopo l'altro.
      if (owner !== undefined && solved) { el.classList.add('festa'); (el.firstElementChild as HTMLElement).style.animationDelay = `${((i / g.n) | 0) * 60}ms` }
    }
    el.classList.toggle('target', target.has(i)); el.classList.toggle('focus', focus.has(i))
    el.classList.toggle('own', r.mode === 'conquista' && owner === pid)
    const lab = `Riga ${(i / g.n | 0) + 1}, colonna ${i % g.n + 1}, ${COLOR_NAMES[g.pal[g.reg[i]]]}${owner !== undefined ? ', gatto' : xs.has(i) ? ', X' : ''}`
    if (el.getAttribute('aria-label') !== lab) el.setAttribute('aria-label', lab)
  }

  // Sopra la griglia: conto alla rovescia, attese, dispetti.
  const wait = s.myStart - now
  const left = !over && s.playing ? Math.max(0, Math.ceil(wait / 1000)) : 0
  if (left !== heard.wait && r.mode !== 'solo') { if (left && left <= 3) play('conto'); else if (!left && !over) play('via') }
  heard.wait = left
  if (curses.length > heard.curses) play('dispetto')
  heard.curses = curses.length
  let veil = ''
  if (!over) {
    if (!s.playing) veil = `<div class="veil"><p>Partita in corso.<br>Entri dal prossimo round.</p></div>`
    else if (wait > 0) veil = `<div class="veil"><b>${Math.ceil(wait / 1000)}</b>${now > r.startAt ? '<p>Sei in testa: gli altri hanno un po\' di vantaggio.</p>' : ''}</div>`
    else if (s.blockedUntil > now) veil = `<div class="veil light"><b>${Math.ceil((s.blockedUntil - now) / 1000)}</b><p>Fermo!</p></div>`
    else if (r.mode !== 'solo' && s.me.done) veil = `<div class="veil light"><p><strong>Finito!</strong><br>Aspettiamo gli altri${s.deadline ? `, ancora ${clock(s.deadline - now)}` : ''}.</p></div>`
    else if (r.mode !== 'solo' && s.me.out) veil = `<div class="veil light"><p><strong>Pesciolini finiti</strong><br>Ogni errore ne costa uno: per questo round sei fuori. Aspetta gli altri.</p></div>`
    for (const c of curses) {
      let h = 0; for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
      if (c.p === 'nebbia') veil += `<div class="fog" style="left:${8 + h % 36}%;top:${8 + (h >>> 8) % 36}%;width:46%;height:46%">${icons.nebbia}</div>`
      if (c.p === 'gatto') veil += `<div class="walker" style="top:${10 + h % 45}%">${cat(s.who(c.from).fur, 'felice')}</div>`
    }
  }
  put('over', veil)

  let note = ''
  const from = curses[0] && s.snapOf(curses[0].from)?.name
  if (flash.until > Date.now()) note = `<b>${esc(flash.s)}</b>`
  else if (tip) note = `${tip.text} <b>${tip.kind === 'cat' ? 'Metti il gatto' : 'Metti la X'} dove vedi il bordo rosa.</b>`
  else if (aim >= 0) note = s.targets().length ? 'Tocca chi vuoi colpire, qui sopra.' : 'Al momento non c\'è nessuno da colpire.'
  else if (from) note = `${esc(from)} ${{ nebbia: 'ti ha mandato la nebbia', gatto: 'ti ha mandato il suo gatto a passeggio', sbiadito: 'ti ha scolorito la griglia' }[curses[0].p]}. Passa tra poco!`
  else if (s.deadline && !s.me.done && !s.me.out && !over) note = `Qualcuno ha finito: ti restano ${clock(s.deadline - now)}`
  else if (net && !net.connected) note = 'Connessione persa, sto riprovando. Puoi continuare a giocare.'
  else if (r.mode === 'conquista' && !over && !cats.size) note = 'Prendi più zone degli altri.'
  put('note', note)
  $('note')!.hidden = !note && r.mode === 'dispetti' && s.powers.length > 0
  put('powers', r.mode !== 'dispetti' || over ? '' : s.powers.map((p, i) => `<button class="power" data-a="aim" data-v="${i}" aria-pressed="${aim === i}"><span>${icons[p]}</span>${POWERS[p]}</button>`).join(''))
  const h = s.helps(), dis = (k: number) => !s.canPlay || k <= 0 ? 'disabled' : ''
  const helpers = r.mode === 'conquista' ? '' : `<button class="help" data-a="bulb" aria-label="Suggerimento, ne hai ${h.bulb}" ${dis(h.bulb)}>${icons.bulb}<em>${h.bulb}</em></button><button class="help" data-a="mouse" aria-label="Segna le X ovvie, ne hai ${h.mouse}" ${dis(h.mouse)}>${icons.mouse}<em>${h.mouse}</em></button><button class="help" data-a="cat" aria-label="Trova un gatto, ne hai ${h.cat}" ${dis(h.cat)}>${cat(profile.fur, 'felice')}<em>${h.cat}</em></button>`
  put('helps', `<button class="help tool" data-a="tool" aria-label="${tool === 'x' ? 'Un tocco mette la X. Cambia: un tocco mette il gatto' : 'Un tocco mette il gatto. Cambia: un tocco mette la X'}" aria-pressed="${tool === 'gatto'}">${tool === 'x' ? `<i>${cross}</i>` : cat(profile.fur)}</button>` + helpers + `<button class="help" data-a="undo" aria-label="Annulla" ${dis(s.undoStack.some(u => u.cells.length) ? 1 : 0)}>${icons.undo}</button>`)
  put('reacts', r.mode === 'solo' ? '' : EMOJI.map(e => `<button data-a="react" data-v="${e}" aria-label="Reazione ${e}">${e}</button>`).join(''))

  let sheet = ''
  if (helpOpen) sheet = `<div class="sheet"><div role="dialog" aria-label="Regole"><h1>${r.mode === 'solo' ? 'Regole' : MODES[r.mode][0]}</h1>${r.mode === 'solo' ? '' : `<p>${MODES[r.mode][1]}</p>`}<div class="panel">${rules}<br><ul class="rules"><li><b>Lampadina:</b> spiega la prossima mossa.</li><li><b>Topolino:</b> mette le X attorno ai gatti già trovati.</li><li><b>Gatto:</b> ne trova uno per te.</li><li><b>Freccia:</b> annulla le ultime X.</li><li><b>Il primo pulsante</b> sceglie se un tocco mette la X o il gatto.</li></ul></div><div class="panel suoni">${soundSwitch()}</div><button class="btn main" data-a="help">Ho capito</button>${s.leading && r.mode !== 'solo' && !over ? '<button class="btn" data-a="close">Chiudi questo round</button>' : ''}</div></div>`
  else if (over) sheet = peek ? '<div class="peek"><button class="btn main" data-a="peek">Torna al risultato</button></div>' : resultHtml(s)
  put('sheet', sheet)
}
const solvedByMe = (s: Session) => s.cats().size === s.room!.n

function board(s: Session, plus: Record<string, number> | null) {
  const r = s.room!
  return Object.entries(r.scores).sort((a, b) => b[1] - a[1]).map(([id, v]) => { const p = s.who(id); return `<div class="score"><span class="av">${cat(p.fur, plus?.[id] ? 'felice' : 'ok')}</span><span class="nm">${esc(p.name)}</span>${plus ? `<span class="plus">${plus[id] ? '+' + plus[id] : ''}</span>` : ''}<span class="tot">${v}</span></div>`}).join('')
}
function resultHtml(s: Session) {
  const r = s.room!, x = r.last!
  const name = (id?: string) => id === pid ? 'Hai vinto tu' : `Vince ${esc(s.who(id ?? '').name)}`
  let title: string, body: string, btn: string
  if (r.daily) {
    title = x.ok ? 'Sfida del giorno fatta!' : 'Pesciolini finiti'
    body = x.ok ? `<p>Ci hai messo ${clock(s.me.done - r.startAt)}. Manda il tempo agli altri: la griglia di oggi è uguale per tutti.</p>` : '<p>Puoi riprovare: il tempo riparte da zero.</p>'
    btn = x.ok ? '<button class="btn main" data-a="sharedaily">Manda il tuo tempo</button><button class="btn" data-a="leave">Torna all\'inizio</button>' : '<button class="btn main" data-a="retry">Riprova</button>'
  } else if (r.mode === 'solo') {
    title = x.ok ? 'Risolto!' : 'Pesciolini finiti'
    body = x.ok ? `<p>Livello ${r.round} in ${clock(s.me.done - r.startAt)}.</p>` : '<p>Riprova con la stessa griglia.</p>'
    btn = `<button class="btn main" data-a="${x.ok ? 'level' : 'retry'}">${x.ok ? 'Prossimo livello' : 'Riprova'}</button>`
  } else {
    if (r.mode === 'coop') { title = x.ok ? 'Livello superato' : 'Pesciolini finiti'; body = `<p>${r.passed} ${r.passed === 1 ? 'livello superato' : 'livelli superati'} su ${r.rounds}.</p>` }
    else {
      const top = Math.max(...Object.values(x.pts), 0), tie = Object.values(x.pts).filter(v => v === top).length > 1
      title = !x.ok ? 'Nessuno ce l\'ha fatta' : tie ? 'Round in parità' : name(x.order[0])
      body = `<div class="panel">${board(s, x.pts)}</div>`
    }
    const last = r.round >= r.rounds || (r.mode === 'coop' && !x.ok)
    btn = s.leading ? `<button class="btn main" data-a="next">${last ? 'Vai al finale' : 'Prossimo round'}</button>` : `<p class="muted">Il prossimo round lo fa partire ${esc(s.who(s.leader).name)}.</p>`
  }
  return `<div class="sheet"><div role="dialog" aria-label="Risultato"><h1>${title}</h1>${body}<div class="stack">${btn}<button class="btn" data-a="peek">Guarda la griglia</button></div></div></div>`
}
function drawFinal() {
  const s = S!, r = s.room!, lead = s.leading
  const rank = Object.entries(r.scores).sort((a, b) => b[1] - a[1])
  const pos = (v: number) => 1 + rank.filter(x => x[1] > v).length
  const winners = rank.filter(x => pos(x[1]) === 1), low = rank.at(-1)![1], losers = rank.filter(x => x[1] === low)
  const nm = (id: string) => esc(s.who(id).name)
  let html: string
  if (r.mode === 'coop') html = `<div class="hero">${rank.map(([id]) => `<span>${cat(s.who(id).fur, r.passed ? 'felice' : 'ko')}</span>`).join('')}</div><h1>${r.passed === r.rounds ? 'Tutti i livelli superati!' : `${r.passed} ${r.passed === 1 ? 'livello superato' : 'livelli superati'} su ${r.rounds}`}</h1><p>${r.passed === r.rounds ? 'Provate la difficoltà più alta.' : 'I pesciolini erano in comune: la colpa è di tutti.'}</p>`
  else {
    const show = rank.slice(0, 3), order = show.length === 3 ? [show[1], show[0], show[2]] : show
    html = `<h1>${winners.length > 1 ? `Parità tra ${winners.map(x => nm(x[0])).join(' e ')}` : winners[0][0] === pid ? 'Hai vinto tu!' : `Ha vinto ${nm(winners[0][0])}`}</h1>
    <div class="podium">${order.map(([id, v]) => `<div><div class="av">${cat(s.who(id).fur, pos(v) === 1 ? 'felice' : 'ok')}</div><div class="nm">${nm(id)}</div><div class="step" style="height:${[120, 90, 68][pos(v) - 1]}px">${v}<small>${v === 1 ? 'punto' : 'punti'}</small></div></div>`).join('')}</div>
    ${rank.length > 3 ? `<div class="panel">${board(s, null)}</div>` : ''}
    ${r.stake && winners.length < rank.length ? `<h2>${losers.map(x => nm(x[0])).join(' e ')}, ${losers.length > 1 ? 'vi' : 'ti'} tocca:</h2><p class="stake panel">${esc(r.stake)}</p>` : ''}`
  }
  put('final', `${html}<div class="stack">${lead ? '<button class="btn main" data-a="lobby">Rivincita</button>' : s.leader === pid ? '<p>Chi ha creato la stanza è uscito: tra pochi secondi puoi far partire tu la rivincita.</p>' : `<p>Per la rivincita aspetta ${nm(s.leader)}.</p>`}<button class="btn" data-a="leave">Esci</button></div>`)
}

// ---------- Comandi ----------
function needName() {
  const v = ($('name') as HTMLInputElement | null)?.value.trim() ?? profile.name
  if (!v) { $('name')?.focus(); toast('Prima scrivi il tuo nome'); return false }
  profile.name = v; store.set('name', v)
  return true
}
app.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-a]')
  if (!b || b.disabled) return
  const v = b.dataset.v ?? '', s = S!
  switch (b.dataset.a) {
    case 'fur': profile.fur = +v; store.set('fur', v); app.querySelectorAll('.furs button').forEach((x, i) => x.setAttribute('aria-pressed', String(i === +v))); break
    case 'create': if (needName()) enter(newSecret(), true); break
    case 'join': if (needName()) enter(linkSecret() || store.get('last')!, false); break
    case 'daily': if (needName()) daily(); break
    case 'sharedaily': shareDaily(); break
    case 'close': if (confirm('Chiudere il round per tutti? Contano i punti fatti fin qui.')) { helpOpen = false; s.closeRound() } break
    case 'solo': if (needName()) solo(); break
    case 'leave': if (!s?.room || s.room.phase !== 'play' || s.room.mode === 'solo' || confirm('Esci dalla partita? Puoi rientrare dallo stesso link.')) leave(); break
    case 'net': alert(net ? `Servizi di collegamento (ne basta uno, lo stesso per tutti):\n\n${net.report().join('\n')}` : 'Collegamento in corso'); break
    case 'share': share(); break
    case 'easy': s.configure({ easy: { ...s.room!.easy, [v]: !s.room!.easy[v] } }); break
    case 'mode': s.configure({ mode: v as Mode }); break
    case 'diff': s.configure({ diff: v as Diff }); break
    case 'rounds': s.configure({ rounds: +v }); break
    case 'handicap': s.configure({ handicap: !s.room!.handicap }); break
    case 'sound': setSound(!sound); b.setAttribute('aria-checked', String(sound)); play('gatto'); break
    case 'calm': profile.calm = !profile.calm; store.set('calm', profile.calm ? '1' : '0'); s.profile({ calm: profile.calm }); break
    case 'start': case 'next': if (net && !net.connected) { toast('Non sei collegato: riprovo da solo, attendi un attimo'); break } if (b.dataset.a === 'next') { s.next(); break } s.startMatch(); break
    case 'lobby': s.toLobby(); break
    case 'level': s.startSolo(s.room!.round + 1); break
    case 'retry': s.retrySolo(); break
    case 'help': helpOpen = !helpOpen; draw(); break
    case 'bulb': tip = tip ? null : s.useBulb(); draw(); break
    case 'tool': tool = tool === 'x' ? 'gatto' : 'x'; toast(tool === 'x' ? 'Ora un tocco mette la X' : 'Ora un tocco mette il gatto'); draw(); break
    case 'peek': peek = !peek; draw(); break
    case 'mouse': if (!s.useMouse()) toast('Nessuna X ovvia da mettere'); break
    case 'cat': tip = null; s.useCat(); play('gatto'); break
    case 'undo': s.undo(); break
    case 'react': s.react(v); break
    case 'aim': flash.until = 0; aim = aim === +v ? -1 : +v; draw(); break
    case 'hit': if (aim >= 0 && s.targets().includes(v)) { const i = aim; aim = -1; if (s.cast(i, v)) toast(`Dispetto a ${s.snapOf(v)?.name}!`) } break
  }
})
app.addEventListener('change', e => {
  const t = e.target as HTMLInputElement
  if (t.id === 'stake') S?.configure({ stake: t.value.trim() })
  if (t.id === 'name') { profile.name = t.value.trim(); store.set('name', profile.name) }
})
document.addEventListener('pointerdown', e => { pressed = (e.target as Element).closest?.('[data-a]') ?? null }, true)
const release = () => setTimeout(() => { pressed = null }, 0)
document.addEventListener('pointerup', release, true)
document.addEventListener('pointercancel', release, true)
document.addEventListener('keydown', e => { if (e.key === 'Escape' && helpOpen) { helpOpen = false; draw() } })
document.addEventListener('visibilitychange', () => { if (document.hidden) sleep() })
window.addEventListener('pagehide', () => S?.flush())
document.addEventListener('visibilitychange', () => {
  if (document.hidden) S?.flush()
  if (!document.hidden && net) { net.wake(); S?.hello() } })
window.addEventListener('hashchange', () => { if (linkSecret() !== secret) { if (net) net.close(); net = null; S = null; screen = ''; draw() } })
setInterval(() => {
  if (!S) return
  S.tick()
  keepAwake(S.room?.phase === 'play')
  if (S.room?.daily && S.room.last?.ok && !store.get('daily.' + S.room.daily)) store.set('daily.' + S.room.daily, String(S.me.done - S.room.startAt))
  else if (S.room?.mode === 'solo' && !S.room.daily && S.room.phase === 'result' && S.room.last?.ok) store.set('level', String(Math.max(Number(store.get('level') ?? 1), S.room.round + 1)))
  draw()
}, 250)
// Chi ricarica la pagina a metà partita rientra subito.
if (linkSecret() && profile.name && store.get('room.' + linkSecret())) enter(linkSecret(), false)
else draw()
