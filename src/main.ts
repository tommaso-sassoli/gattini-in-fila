import { readSave, saveLink, type Save } from './salva'
import './polyfill'
import { update } from './aggiorna'
import { feedback, hapticPad, play, prepare, sleep, unlock } from './sound'
import { L, lang } from './i18n'
import { Stroke } from './tratto'
import { cat, cross, wrongCross, earShape, figure, fish, FURS, icons } from './art'
import { COLOR_NAMES, type Step } from './game'
import { Net, newCode, newId, readCode, showCode, validSecret } from './net'
import { Classifica } from './classifica'
import { CLEAN_POINTS, cleanBonus, MAX_MINS, Session, type Diff, type Env, type Mode, type Power, type Snap } from './session'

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

const TITLE = L('Gattini in fila', 'Kittens in a Row')
document.documentElement.lang = lang; document.title = TITLE

const MODES: Record<Exclude<Mode, 'solo'>, [string, string]> = {
  gara: L(['Gara', 'Stessa griglia per tutti. Conta arrivare primi, ma chi non sbaglia mai prende punti in più.'], ['Race', 'Same grid for everyone. Speed counts, but a round with no mistakes earns extra points.']),
  conquista: L(['Conquista', 'Una sola griglia. Chi trova il gatto si prende la zona, chi sbaglia resta fermo 5 secondi. Senza errori: +3.'], ['Conquest', 'One shared grid. Find a cat to claim its area; a mistake freezes you for 5 seconds. No mistakes: +3.']),
  dispetti: L(['Dispetti', 'Come la gara, ma ogni due gatti ricevi un dispetto da fare a qualcuno.'], ['Pranks', 'Like the race, but every two cats you get a prank to play on someone.']),
  coop: L(['Tutti insieme', 'Griglia e pesciolini in comune. Un livello senza errori regala un pesciolino al prossimo.'], ['All together', 'Shared grid, shared fish. Clear a level with no mistakes and the next one starts with an extra fish.']),
  tempo: L(['A tempo', 'Scegli tu quanto dura: vince chi fa più punti. Stesse griglie per tutti, e si gioca anche in momenti diversi.'], ['Timed', 'You set how long it lasts: most points wins. Same grids for everyone, and you can play at different times.']),
}
const pointsRule = L(`Ogni gatto trovato vale 1 punto, ma solo quando finisci la griglia. Senza errori: +${CLEAN_POINTS}.`, `Each cat you find is worth 1 point, once the grid is finished. No mistakes: +${CLEAN_POINTS}.`)
const points = (n: number) => `${n} ${n === 1 ? L('punto', 'point') : L('punti', 'points')}`
const gridsText = (n: number) => `${n} ${n === 1 ? L('griglia', 'grid') : L('griglie', 'grids')}`
const TIMES = [5, 15, 60, 1440, 10080]
const duration = (m: number) => m % 1440 === 0 ? `${m / 1440 === 1 ? 24 : m / 1440} ${m === 1440 ? L('ore', 'hours') : L('giorni', 'days')}` : m % 60 === 0 ? `${m / 60} ${m === 60 ? L('ora', 'hour') : L('ore', 'hours')}` : `${m} min`
/** Tempo che resta: secondi solo sotto l'ora. */
const left = (ms: number) => { const m = Math.floor(Math.max(0, ms) / 60000); return m >= 1440 ? L(`${Math.floor(m / 1440)}g ${Math.floor(m % 1440 / 60)}h`, `${Math.floor(m / 1440)}d ${Math.floor(m % 1440 / 60)}h`) : m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : clock(ms) }
const POWERS: Record<Power, string> = L({ nebbia: 'Nebbia', gatto: 'Zampette', sbiadito: 'Scolora' }, { nebbia: 'Fog', gatto: 'Paws', sbiadito: 'Fade' })
const EMOJI = ['😹', '😻', '🙀', '😾', '👏']

const pid = store.get('pid') ?? (() => { const p = newId(); store.set('pid', p); return p })()
const profile = { name: store.get('name') ?? '', fur: Number(store.get('fur') ?? 0), calm: store.get('calm') === '1' }

let S: Session | null = null
let view: 'home' | 'classifica' | 'insieme' | 'opzioni' | 'regole' = 'home', span = 24
const chart = new Classifica(store, () => profile)
/** Ogni griglia finita conta una volta sola, in qualunque modo di gioco. */
function count(s: Session) {
  const e = s.earned()
  if (!e) return
  let seen: string[] = []
  try { seen = JSON.parse(store.get('classifica.viste') ?? '[]') } catch { /* elenco rovinato: si ricomincia */ }
  if (seen.includes(e.key)) return
  store.set('classifica.viste', JSON.stringify([...seen, e.key].slice(-60)))
  chart.record(e.pts, e.clean)
}
let net: Net | null = null
let secret = ''
let screen = ''
let tip: Step | null = null
let aim = -1
let stroke = { on: false, v: 1 as 0 | 1, path: null as Stroke | null }
let tap = { c: -1, t: 0, cleared: false }
let helpOpen = false, peek = false
let tool: 'x' | 'gatto' = 'x'
let seen = { key: '', errs: 0, powers: 0 }

const linkSecret = () => { const s = location.hash.slice(1); return validSecret(s) ? s : '' }
const env = (send: Env['send'], connected: () => boolean): Env => ({
  send, connected, now: () => Date.now(), random: () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32, load: store.get, save: store.set,
})

// ---------- Entrare e uscire ----------
async function enter(sec: string, create: boolean, mode: Mode = 'gara') {
  secret = sec
  store.set('last', sec)
  store.set('tab', tab)
  history.replaceState(null, '', '#' + sec)
  let mine: Net | null = null
  const s = new Session(pid, profile.name, profile.fur, profile.calm, env((e, keep) => mine?.send(e, keep), () => !!mine?.connected), 'room.' + sec)
  S = s
  s.onChange = () => { count(s); redraw() }
  if (create) s.create(mode)
  draw()
  const n = await Net.open(sec, pid, (e, kept) => { if (S === s) s.receive(e, kept) }, draw, () => { if (S === s) s.hello() })
  if (S !== s) { n.close(); return }
  mine = net = n
  draw()
}
function solo() {
  S = new Session(pid, profile.name, profile.fur, profile.calm, env(() => {}, () => true), 'solo')
  { const me = S; me.onChange = () => { count(me); redraw() } }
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
  { const me = S; me.onChange = () => { count(me); redraw() } }
  if (S.room?.daily !== today()) { S.create('solo'); S.startDaily(today()) }
  draw()
}
async function shareDaily() {
  const text = L(`Sfida del giorno di Gattini in fila: fatta in ${clock(dailyTime())}. Riesci a fare meglio?`, `Kittens in a Row, daily challenge: solved in ${clock(dailyTime())}. Can you beat it?`), url = location.origin + location.pathname
  if (navigator.share) { try { await navigator.share({ text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast(L('Copiato: incollalo nella chat', 'Copied: paste it in the chat')) } catch { prompt(L('Copia questo testo', 'Copy this text'), `${text} ${url}`) }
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
window.addEventListener('storage', e => { if (e.key === 'gattini.tab' && net && e.newValue !== tab) { const n = net; net = null; n.close(); leave(); toast(L('Hai aperto il gioco in un\'altra scheda: continua da lì', 'The game is open in another tab: carry on there')) } })
function leave() {
  if (net) { S?.bye(); net.close(); net = null }
  S = null; view = 'home'; secret = ''; tip = null; aim = -1; helpOpen = false; keepAwake(false)
  history.replaceState(null, '', location.pathname + location.search)
  draw()
}
async function share() {
  const url = location.href
  const code = showCode(secret), r = S?.room, timed = r?.mode === 'tempo' ? duration(r.mins) : '', text = timed ? L(`${profile.name} ti sfida a Gattini in fila: ${timed} per fare più punti possibile${code ? `. Codice della sfida: ${code}` : ''}`, `${profile.name} challenges you to Kittens in a Row: ${timed} to score as many points as you can${code ? `. Challenge code: ${code}` : ''}`) : L(`${profile.name} ti sfida a Gattini in fila${code ? `. Codice della stanza: ${code}` : ''}`, `${profile.name} challenges you to Kittens in a Row${code ? `. Room code: ${code}` : ''}`)
  if (navigator.share) { try { await navigator.share({ title: TITLE, text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
  try { await navigator.clipboard.writeText(url); toast(L('Link copiato: mandalo a chi vuoi', 'Link copied: send it to anyone you like')) } catch { prompt(L('Copia questo link', 'Copy this link'), url) }
}

// ---------- Progressi in un link ----------
let found: Save | null = null, foundLink = ''
const myLevel = () => Number(store.get('level') ?? 1)
const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
async function copy(text: string, done: string) { try { await navigator.clipboard.writeText(text); toast(done) } catch { prompt(L('Copia questo link', 'Copy this link'), text) } }
async function shareSave() {
  const url = saveLink(location.origin + location.pathname, { level: myLevel(), name: profile.name, fur: profile.fur, daily: dailyTime() ? [today(), dailyTime()] : undefined })
  const text = L(`I miei progressi a Gattini in fila: livello ${myLevel()}. Tieni questo link per ritrovarli.`, `My progress in Kittens in a Row: level ${myLevel()}. Keep this link to get it back.`)
  if (navigator.share) { try { await navigator.share({ text, url }); return } catch (e) { if ((e as Error).name === 'AbortError') return } }
  copy(url, L('Link copiato: salvalo nelle note o in una chat', 'Link copied: message it to yourself or keep it in your notes'))
}
/** Il link si apre o si incolla, ma non cambia niente finché non si conferma. */
function offerSave(text: string) {
  const x = readSave(text)
  if (!x) return false
  found = x; foundLink = saveLink(location.origin + location.pathname, x)
  view = 'home'; screen = ''; draw()
  return true
}
function closeSave() { found = null; if (location.hash.startsWith('#salva=')) history.replaceState(null, '', location.pathname + location.search); screen = ''; draw() }
function loadSave() {
  const x = found!
  if (x.level > myLevel()) { store.set('level', String(x.level)); store.set('solo', '') }   // la griglia lasciata a metà era di un livello più basso
  profile.name = x.name; store.set('name', x.name)
  profile.fur = x.fur; store.set('fur', String(x.fur))
  if (x.daily && !store.get('daily.' + x.daily[0])) store.set('daily.' + x.daily[0], String(x.daily[1]))
  closeSave(); toast(L(`Fatto! Sei al livello ${myLevel()}`, `Done! You are on level ${myLevel()}`))
}
const saveHtml = () => { const x = found!, iphone = 'standalone' in navigator && !installed(); return `<div class="panel salva"><div class="row"><span class="av">${cat(x.fur, 'felice')}</span><div><b>${L(`Progressi di ${esc(x.name)}`, `${esc(x.name)}'s progress`)}</b><br>${L('Livello', 'Level')} ${Math.max(x.level, myLevel())}${myLevel() > x.level ? `<br><span class="muted">${L(`Il link si ferma al ${x.level}: tieni il tuo livello, che è più alto.`, `The link stops at ${x.level}: you keep your own level, which is higher.`)}</span>` : ''}</div></div>
  <button class="btn main" data-a="load">${L('Usa questi progressi qui', 'Use this progress here')}</button><button class="btn" data-a="noload">${L('No, lascia tutto com\'è', 'No, leave everything as is')}</button>
  ${iphone ? `<p class="muted">${L('Giochi dall\'icona nella schermata Home? Copia il link, apri il gioco da lì e incollalo in "Ho già un link".', 'Do you play from the Home Screen icon? Copy the link, open the game there and paste it under "I have a link".')}</p><button class="btn" data-a="copysave">${L('Copia il link', 'Copy the link')}</button>` : ''}</div>` }

// ---------- Schermate ----------
const rules = `<ul class="rules">${L(
  '<li><b>Un gatto</b> per ogni riga, colonna e colore.</li><li><b>I gatti non si toccano</b>, nemmeno in diagonale.</li><li><b>Un tocco</b> mette la X, <b>due tocchi</b> il gatto. Trascina per segnare più X.</li><li><b>Ogni errore</b> costa un pesciolino e resta segnato con una X rossa. Finiti quelli, sei fuori.</li><li><b>Chi non sbaglia mai</b> viene premiato: punti in più in gara, un pesciolino in più al livello dopo.</li>',
  '<li><b>One cat</b> in every row, column and color.</li><li><b>Cats never touch</b>, not even diagonally.</li><li><b>One tap</b> places an X, <b>two taps</b> place a cat. Drag to mark several Xs.</li><li><b>Each mistake</b> costs a fish and stays marked with a red X. Run out and you are out.</li><li><b>No mistakes</b> earns a reward: extra points in a race, an extra fish on the next level.</li>')}</ul>`

/** I pulsanti sotto la griglia; gli aiuti veri solo nei modi in cui ci sono. */
const helpRules = (all: boolean) => `<ul class="rules">${all ? L(
  '<li><b>Lampadina:</b> spiega la prossima mossa.</li><li><b>Topolino:</b> mette le X attorno ai gatti già trovati.</li><li><b>Gatto:</b> ne trova uno per te.</li>',
  '<li><b>Bulb:</b> explains the next move.</li><li><b>Mouse:</b> places Xs around the cats you have found.</li><li><b>Cat:</b> finds one for you.</li>') : ''}${L(
  '<li><b>Freccia:</b> annulla le ultime X.</li><li><b>Il primo pulsante</b> sceglie se un tocco mette la X o il gatto.</li>',
  '<li><b>Arrow:</b> undoes your last Xs.</li><li><b>The first button</b> sets whether one tap places an X or a cat.</li>')}</ul>`
const passedText = (k: number, of: number) => L(`${k} ${k === 1 ? 'livello superato' : 'livelli superati'} su ${of}`, `${k} of ${of} levels cleared`)

let sound = store.get('sound') !== '0'
feedback(sound); prepare()
function setSound(v: boolean) { sound = v; store.set('sound', v ? '1' : '0'); feedback(v); unlock() }
for (const t of ['touchend', 'pointerup', 'click', 'keydown']) document.addEventListener(t, unlock, true)
const soundSwitch = () => `<button class="sw" role="switch" data-a="sound" aria-checked="${sound}"><i></i><span><b>${L('Suoni e vibrazione', 'Sound and vibration')}</b></span></button>`
const nameField = () => `<h2><label for="name">${L('Come ti chiami?', 'What is your name?')}</label></h2><input class="field" id="name" maxlength="14" autocomplete="given-name" value="${esc(profile.name)}">
  <h2>${L('Il tuo gatto', 'Your cat')}</h2><div class="furs">${FURS.map((f, i) => `<button data-a="fur" data-v="${i}" aria-label="${f.name}" aria-pressed="${i === profile.fur}">${cat(i)}</button>`).join('')}</div>${chart.visible ? `<p class="muted sotto">${L('Nome e gatto si vedono nella classifica pubblica.', 'Your name and cat are shown on the public leaderboard.')}</p>` : ''}`
const back = `<div class="top"><button class="round" data-a="home" aria-label="${L('Indietro', 'Back')}">${icons.back}</button></div>`
const btn = (a: string, label: string, main = false, sub = '') => `<button class="btn${main ? ' main' : ''}" data-a="${a}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`
/** Menu: solo ciò che serve per giocare. Nome e gatto si chiedono qui la prima volta, poi stanno nelle impostazioni. */
function homeHtml() {
  const guest = linkSecret(), last = !guest && validSecret(store.get('last') ?? ''), done = dailyTime()
  return `<div class="menu">${profile.name ? `<button class="io" data-a="opzioni" aria-label="${L('Impostazioni', 'Settings')}"><span class="av">${cat(profile.fur)}</span><b>${esc(profile.name)}</b><i>${icons.gear}</i></button>` : ''}
  <div class="hero"><span>${figure(0)}</span><span>${figure(3, 'felice')}</span><span>${figure(1)}</span></div><h1>${TITLE}</h1>
  ${guest ? `<p>${L('Ti hanno invitato in una stanza.', 'You are invited to a room.')}</p>` : ''}${found ? saveHtml() : ''}${profile.name ? '' : nameField()}
  <div class="stack">${guest ? btn('join', L('Entra nella stanza', 'Join the room'), true) + btn('nojoin', L('Vai al menu', 'Go to the menu'))
    : !profile.name ? btn('avanti', L('Avanti', 'Next'), true) : (last ? btn('join', backText(), true) : '') + btn('insieme', L('Gioca insieme', 'Play together'), !last) + btn('solo', L('Gioca da solo', 'Play alone'), false, L('Livello', 'Level') + ' ' + myLevel()) + btn('daily', L('Sfida del giorno', 'Daily challenge'), false, done ? L('Fatta in ', 'Solved in ') + clock(done) : '')}</div>
  ${guest || !profile.name ? '' : `<div class="sotto-menu"><button data-a="chart">${L('Classifica', 'Leaderboard')}</button><button data-a="regole">${L('Come si gioca', 'How to play')}</button></div>`}</div>`
}
const togetherHtml = () => `${back}<h1>${L('Gioca insieme', 'Play together')}</h1>
  <div class="stack">${btn('create', L('Crea una stanza', 'Create a room'), true, L('Si gioca nello stesso momento', 'Everyone plays at the same time'))}${btn('timed', L('Sfida a tempo', 'Timed challenge'), false, L('Ognuno quando vuole: vince chi fa più punti', 'Play whenever you like: most points wins'))}</div>
  <h2><label for="roomcode">${L('Hai un codice?', 'Have a code?')}</label></h2><div class="codice"><input class="field" id="roomcode" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="${L('Codice', 'Code')}"><button class="btn main" data-a="entercode">${L('Entra', 'Join')}</button></div>`
const settingsHtml = () => `${back}<h1>${L('Impostazioni', 'Settings')}</h1>${nameField()}
  <div class="panel suoni">${soundSwitch()}</div><div class="seg lingua" role="radiogroup" aria-label="Lingua / Language">${opt('lang', 'it', 'Italiano', lang === 'it', false)}${opt('lang', 'en', 'English', lang === 'en', false)}</div>
  <h2>${L('I tuoi progressi', 'Your progress')}</h2><p class="muted">${L('Si salvano da soli su questo telefono. Con il link li ritrovi anche altrove.', 'They are saved on this phone automatically. With the link you can get them back anywhere.')}</p>
  <div class="stack progressi">${btn('save', L('Salva con un link', 'Save with a link'))}${btn('havelink', L('Ho già un link', 'I have a link'))}<input class="field" id="savelink" hidden autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${L('Incolla qui il link', 'Paste the link here')}" placeholder="${L('Incolla qui il link', 'Paste the link here')}"></div>`
const rulesHtml = () => `${back}<h1>${L('Come si gioca', 'How to play')}</h1><div class="panel stack">${rules}</div><h2>${L('Gli aiuti', 'The helpers')}</h2><div class="panel">${helpRules(true)}</div><p class="muted sotto">${L('Lampadina, topolino e gatto ci sono da soli e in "Tutti insieme". Quando si gareggia, niente aiuti.', 'Bulb, mouse and cat are there when you play alone or "All together". No helpers in competitions.')}</p>`
/** Se la stanza di prima ha una sfida a tempo in corso, lo si vede già da qui. */
function backText() {
  try {
    const o = JSON.parse(store.get('room.' + store.get('last')) ?? ''), rest = o.room.startAt + o.room.mins * 60000 - Date.now() - (o.offset ?? 0)
    if (o.room.mode === 'tempo' && o.room.phase === 'play' && rest > 0) return L(`Torna alla sfida, restano ${left(rest)}`, `Back to the challenge, ${left(rest)} left`)
  } catch { /* nessuna stanza salvata */ }
  return L('Torna nella vostra stanza', 'Back to your room')
}
const chartHtml = `<div class="top"><button class="round" data-a="home" aria-label="${L('Indietro', 'Back')}">${icons.back}</button><span class="net" id="charton"></span></div>
  <h1>${L('Classifica', 'Leaderboard')}</h1><div class="seg stack" role="radiogroup" id="span"></div><div class="panel stack" id="ranks"></div>
  <p class="muted stack">${pointsRule} ${L('I gatti trovati con l\'aiuto non contano. Valgono tutti i modi di gioco.', 'Cats found by the helper do not count. Every game mode counts.')}</p>
  <div class="panel stack" id="visible"></div>`
const ago = (t: number) => { const m = Math.floor((Date.now() - t) / 60000); return m < 5 ? L('adesso', 'now') : m < 60 ? L(`${m} min fa`, `${m} min ago`) : m < 1440 ? L(`${Math.floor(m / 60)} ${m < 120 ? 'ora' : 'ore'} fa`, `${Math.floor(m / 60)} ${m < 120 ? 'hour' : 'hours'} ago`) : L(`${Math.floor(m / 1440)} ${m < 2880 ? 'giorno' : 'giorni'} fa`, `${Math.floor(m / 1440)} ${m < 2880 ? 'day' : 'days'} ago`) }
function drawChart() {
  const all = chart.rows(span), rows = all.map((x, i) => ({ ...x, pos: all.findIndex(y => y.pts === x.pts) + 1, i })).filter(x => x.i < 50 || x.me)
  $('charton')!.className = 'net' + (chart.connected ? ' on' : ''); put('charton', chart.connected ? L('Collegato', 'Connected') : L('Mi collego…', 'Connecting…'))
  put('span', opt('span', 24, L('Ultime 24 ore', 'Last 24 hours'), span === 24, false) + opt('span', 168, L('Ultimi 7 giorni', 'Last 7 days'), span === 168, false))
  put('ranks', rows.length ? rows.map(x => `<div class="score posto${x.me ? ' io' : ''}"><b class="pos">${x.pos}</b><span class="av">${cat(x.fur, x.pos === 1 ? 'felice' : 'ok')}</span><span class="nm">${esc(x.name)}${x.me ? L(' (tu)', ' (you)') : ''}<small class="${Date.now() - x.at < 300000 ? 'ora' : ''}">${ago(x.at)} · ${gridsText(x.grids)}${x.clean ? L(`, ${x.clean} senza errori`, `, ${x.clean} with no mistakes`) : ''}</small></span><span class="tot">${x.pts}</span></div>`).join('')
    : `<p>${chart.loaded ? L('Ancora nessuno in questo periodo. Finisci una griglia e sei in testa.', 'Nobody yet in this period. Finish a grid and you are in the lead.') : L('Cerco i punti degli altri…', 'Looking for everyone\'s points…')}</p>`)
  put('visible', `<button class="sw" role="switch" data-a="visible" aria-checked="${chart.visible}"><i></i><span><b>${L('Compari in classifica', 'Appear on the leaderboard')}</b><br><span class="muted">${L('Chiunque apra il gioco vede nome, gatto, punti e quando hai giocato.', 'Anyone who opens the game sees your name, cat, points and when you played.')}</span></span></button>`)
}
const lobbyHtml = `<div class="top"><button class="round" data-a="leave" aria-label="${L('Esci dalla stanza', 'Leave the room')}">${icons.back}</button><button id="net" data-a="net"></button></div>
  <h2>${L('Chi c\'è', 'Who is here')}</h2><div class="panel" id="who"></div>
  <div id="code"></div><div class="stack"><button class="btn" data-a="share">${L('Invita con un link', 'Invite with a link')}</button></div>
  <h2>${L('A cosa giochiamo', 'Game mode')}</h2><div class="modes" role="radiogroup" id="modes"></div>
  <h2>${L('Difficoltà', 'Difficulty')}</h2><div class="seg" role="radiogroup" id="diff"></div>
  <div id="roundsbox"><h2>${L('Quanti round', 'Rounds')}</h2><div class="seg" role="radiogroup" id="rounds"></div></div>
  <div id="minsbox" hidden><h2>${L('Quanto dura', 'How long')}</h2><div class="seg durata" role="radiogroup" id="mins"></div><div class="row altro"><label for="durn">${L('Oppure', 'Or')}</label><input class="field" id="durn" type="number" inputmode="numeric" min="1" max="999"><select class="field" id="duru" aria-label="${L('Unità', 'Unit')}"><option value="1">${L('minuti', 'minutes')}</option><option value="60">${L('ore', 'hours')}</option><option value="1440">${L('giorni', 'days')}</option></select></div><p class="muted stack">${pointsRule} ${L('Il tempo corre per tutti insieme, anche a gioco chiuso.', 'The clock runs for everyone at once, even with the game closed.')}</p></div>
  <h2><label for="stake">${L('Cosa rischia chi perde?', 'What does the loser have to do?')}</label></h2><input class="field" id="stake" maxlength="60" placeholder="${L('Per esempio: lava i piatti', 'For example: wash the dishes')}">
  <div class="stack panel" id="switches"></div><div class="stack" id="go"></div>`
const playHtml = `<div class="top bar"><button class="round" data-a="leave" aria-label="${L('Esci', 'Leave')}">${icons.back}</button><div class="stat" id="round"></div><div class="fishes" id="fishes"></div><div class="stat hot" id="time"></div><button class="round" data-a="help" aria-label="${L('Regole', 'Rules')}">${icons.help}</button></div>
  <div class="rivals" id="rivals"></div>
  <div class="how"><span>${L('1 gatto per colore', '1 cat per color')}</span><span>${L('1 gatto per riga e colonna', '1 cat per row and column')}</span><span>${L('I gatti non possono toccarsi', 'Cats cannot touch')}</span></div>
  <div class="tab" id="tab" aria-hidden="true"></div>
  <div class="boardwrap"><div class="board" id="board" role="grid" aria-label="${L('Griglia', 'Grid')}"></div><div id="over"></div></div>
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
  const want = !S ? view : !r ? 'wait' : r.phase === 'lobby' || (r.phase === 'final' && r.mode === 'solo') ? 'lobby' : r.phase === 'final' || S.timeUp ? 'final' : 'play:' + S.key
  if (want !== screen) {
    if (want === 'final' && screen.startsWith('play')) play('finale')
    screen = want; flash.until = 0; $('toast')!.className = ''; tip = null; aim = -1; stroke.on = false; tap.c = -1; peek = false; tool = 'x'
    app.className = (r?.mode === 'solo' ? 'solo ' : '') + (want.startsWith('play') ? 'play' : '')
    app.innerHTML = want === 'home' ? homeHtml() : want === 'classifica' ? chartHtml : want === 'insieme' ? togetherHtml() : want === 'opzioni' ? settingsHtml() : want === 'regole' ? rulesHtml() : want === 'wait' ? `<div class="top"><button class="round" data-a="leave" aria-label="${L('Esci', 'Leave')}">${icons.back}</button><button id="net" data-a="net"></button></div><div class="hero"><span>${figure(profile.fur)}</span></div><h1>${L('Cerco la stanza', 'Looking for the room')}</h1><p id="waitmsg"></p>` : want === 'lobby' ? lobbyHtml : want === 'final' ? '<div id="final"></div>' : playHtml
    if (want.startsWith('play')) buildBoard()
    scrollTo(0, 0)
    app.classList.remove('nuovo'); void app.offsetWidth; app.classList.add('nuovo')
  }
  if ($('net')) { $('net')!.className = 'net' + (net?.connected ? ' on' : ''); put('net', net?.connected ? L('Collegato', 'Connected') : L('Mi collego…', 'Connecting…')) }
  if (want === 'wait') put('waitmsg', net?.connected ? (showCode(secret) ? L(`Codice ${showCode(secret)}. `, `Code ${showCode(secret)}. `) : '') + L('Appena chi ti ha invitato apre il gioco, entri da solo. Se è già dentro, controlla che il codice sia giusto.', 'You will join as soon as the person who invited you opens the game. If they are already in, check the code.') : L('Mi sto collegando. Se non succede nulla, prova un\'altra rete o passa dal Wi-Fi ai dati.', 'Connecting. If nothing happens, try another network or switch from Wi-Fi to mobile data.'))
  if (want === 'classifica') drawChart()
  if (want === 'lobby') drawLobby()
  if (want === 'final') drawFinal()
  if (want.startsWith('play')) drawPlay()
}

const opt = (a: string, v: string | number, label: string, on: boolean, dis: boolean) => `<button role="radio" data-a="${a}" data-v="${v}" aria-checked="${on}" ${dis ? 'disabled' : ''}>${label}</button>`
function drawLobby() {
  const s = S!, r = s.room!, lead = s.leading
  const ids = [...new Set([...s.online, ...r.roster.filter(id => s.snapOf(id))])]
  put('code', showCode(secret) ? `<button class="panel stanza" data-a="copycode"><span>${L('Codice della stanza', 'Room code')}</span><b>${showCode(secret)}</b></button>` : '')
  put('who', ids.map(id => { const p = s.snapOf(id)!; return `<div class="row who ${s.isOnline(id) ? '' : 'off'}"><span class="av">${cat(p.fur)}</span><span class="nm">${esc(p.name)}${id === pid ? L(' (tu)', ' (you)') : ''}${r.wins[id] ? `<br><span class="muted">${r.wins[id]} ${r.wins[id] === 1 ? L('partita vinta', 'match won') : L('partite vinte', 'matches won')}</span>` : ''}</span>${lead ? `<button class="tag" data-a="easy" data-v="${esc(id)}" aria-pressed="${!!r.easy[id]}">${r.easy[id] ? L('Con aiutino', 'Has a boost') : L('Dai un aiutino', 'Give a boost')}</button>` : r.easy[id] ? `<span class="muted">${L('con aiutino', 'has a boost')}</span>` : ''}</div>`}).join('') + `<p class="muted">${L('Con l\'aiutino si hanno 5 pesciolini' + (r.mode === 'coop' ? ' e più aiuti.' : ' invece di 3.'), 'A boost gives 5 fish' + (r.mode === 'coop' ? ' and more hints.' : ' instead of 3.'))}</p>`)
  put('modes', (Object.keys(MODES) as (keyof typeof MODES)[]).map(m => `<button class="mode" role="radio" data-a="mode" data-v="${m}" aria-checked="${r.mode === m}" ${lead ? '' : 'disabled'}><b>${MODES[m][0]}</b><span class="muted">${MODES[m][1]}</span></button>`).join(''))
  put('diff', ([['morbida', L('Morbida', 'Gentle')], ['giusta', L('Giusta', 'Medium')], ['tosta', L('Tosta', 'Tough')]] as const).map(([v, l]) => opt('diff', v, l, r.diff === v, !lead)).join(''))
  put('rounds', [1, 3, 5, 7].map(v => opt('rounds', v, String(v), r.rounds === v, !lead)).join(''))
  const timed = r.mode === 'tempo', dn = $('durn') as HTMLInputElement, du = $('duru') as HTMLSelectElement
  $('roundsbox')!.hidden = timed; $('minsbox')!.hidden = !timed
  put('mins', TIMES.map(v => opt('mins', v, duration(v), r.mins === v, !lead)).join(''))
  dn.disabled = du.disabled = !lead
  if (document.activeElement !== dn && document.activeElement !== du) { const u = r.mins % 1440 === 0 && r.mins > 1440 ? 1440 : r.mins % 60 === 0 ? 60 : 1; dn.value = String(r.mins / u); du.value = String(u) }
  const st = $('stake') as HTMLInputElement
  st.disabled = !lead
  if (document.activeElement !== st) st.value = r.stake
  put('switches', `${timed ? '' : `<button class="sw" role="switch" data-a="handicap" aria-checked="${r.handicap}" ${lead ? '' : 'disabled'}><i></i><span><b>${L('Vantaggio automatico', 'Auto handicap')}</b><br><span class="muted">${L('Chi è in testa parte qualche secondo dopo.', 'Whoever is ahead starts a few seconds later.')}</span></span></button>`}<button class="sw" role="switch" data-a="calm" aria-checked="${s.me.calm}"><i></i><span><b>${L('Niente dispetti a me', 'No pranks on me')}</b><br><span class="muted">${L('Vale solo per te.', 'Only affects you.')}</span></span></button>`)
  $('modes')!.classList.toggle('fixed', !lead)
  const n = s.online.length
  put('go', lead ? `<button class="btn main" data-a="start" ${n > 1 || timed ? '' : 'disabled'}>${timed && n < 2 ? L('Comincia, gli altri entrano dopo', 'Start, others can join later') : n > 1 ? L(`Si comincia in ${n}`, `Start with ${n} players`) : L('Aspetto che entri qualcuno', 'Waiting for someone to join')}</button>` : `<p>${L(`Decide ${esc(s.who(s.leader).name)}. Aspetta il via.`, `${esc(s.who(s.leader).name)} decides. Wait for the start.`)}</p>`)
}

/** Misure in pixel interi: caselle e spazi tutti uguali, e niente può allargarli. */
function fitBoard() {
  const b = $('board'), n = S?.room && S.n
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
  const pos = (e: PointerEvent): [number, number] => [((e.clientX - q.left) / q.width) * g.n, ((e.clientY - q.top) / q.height) * g.n]
  const at = (e: PointerEvent) => {
    q = b.getBoundingClientRect()
    const [x, y] = pos(e).map(Math.floor)
    return x < 0 || y < 0 || x >= g.n || y >= g.n ? -1 : y * g.n + x
  }
  b.onpointerdown = e => {
    const c = at(e)
    if (c < 0 || !e.isPrimary || !s.canPlay) return
    // Un dito è già agganciato alla griglia, e fermare l'evento toglierebbe la vibrazione su iPhone.
    if (e.pointerType !== 'touch') e.preventDefault()
    if (e.pointerType !== 'touch') try { b.setPointerCapture(e.pointerId) } catch { /* dito già sollevato */ }
    if (tool === 'gatto') { stroke.on = false; place(c); return }
    const gap = Date.now() - tap.t, x = s.crosses().has(c) && !s.cats().has(c) && !s.wrongs().has(c)
    if (tap.c === c && gap < 420) {
      const { cleared } = tap
      tap.c = -1; stroke.on = false
      // Due tocchi svelti su una X vogliono dire "toglila", non "qui c'è un gatto".
      if (!cleared || (tip?.kind === 'cat' && tip.cells.includes(c))) place(c)
      else toast(L('X tolta. Per il gatto, altri due tocchi', 'X removed. Tap twice more for a cat'))
      return
    }
    if (tap.c === c && gap < 1100 && x && !tap.cleared) toast(L('Per mettere il gatto: due tocchi più veloci, oppure il pulsante X qui sotto', 'To place a cat, tap twice faster or use the X button below'))
    tap = { c, t: Date.now(), cleared: x }
    stroke = { on: true, v: x ? 0 : 1, path: new Stroke(c, g.n, ...pos(e)) }
    s.beginStroke()
    s.setMarks([c], stroke.v, true)
    play(stroke.v ? 'x' : 'togli')
  }
  b.onpointermove = e => {
    if (!stroke.on) return
    const c = at(e)
    const line = stroke.path!.move(...pos(e))
    if (!line.length) return
    tap.c = -1
    s.setMarks(line, stroke.v, true)
    play(stroke.v ? 'x' : 'togli', true)
  }
  b.onpointerup = b.onpointercancel = () => { stroke.on = false }
}
function place(c: number) {
  const s = S!, res = s.placeCat(c)
  if (res === 'no') {
    play('errore')
    const el = document.querySelector(`[data-c="${c}"]`)
    el?.classList.add('bad'); setTimeout(() => el?.classList.remove('bad'), 450)
    toast(s.room!.mode === 'conquista' ? L('Qui non c\'è: 5 secondi fermo', 'Not here: frozen for 5 seconds') : L('Qui non c\'è nessun gatto', 'There is no cat here'))
  } else if (res === 'gia') toast(L('Qui hai già provato: non c\'è', 'You already tried here: no cat'))
  else if (res === 'ok') play('gatto')
}

const progress = (s: Session, id: string, x: Snap | undefined) => {
  const r = s.room!
  if (r.mode === 'tempo') return points(s.standings().find(x => x.id === id)?.pts ?? 0)
  if (r.mode === 'conquista' || r.mode === 'coop') { let k = 0; for (const o of s.cats().values()) if (o === id) k++; return r.mode === 'coop' ? `${k} ${k === 1 ? L('trovato', 'found') : L('trovati', 'found')}` : `${k} ${k === 1 ? L('zona', 'area') : L('zone', 'areas')}` }
  return !x ? L('in arrivo', 'joining') : x.done ? L('finito!', 'done!') : x.out ? L('fuori', 'out') : `${x.cats.length} ${L('su', 'of')} ${r.n}`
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
    if (last.id !== pid) toast(L(`${s.who(last.id).name} ha sbagliato: un pesciolino in meno`, `${s.who(last.id).name} made a mistake: one fish less`))
  }
  if (s.powers.length > was.powers) toast(L('Hai un dispetto! Toccalo, poi scegli a chi farlo', 'You got a prank! Tap it, then pick a target'))
  const cats = s.cats(), xs = s.crosses(), bad = s.wrongs(), over = r.phase === 'result', solved = over || s.me.done > 0
  const won = over ? solvedByMe(s) : s.me.done > 0
  if (won && !heard.won && heard.key === s.key) play('risolto')
  heard = { key: s.key, won, wait: heard.key === s.key ? heard.wait : 0, curses: heard.key === s.key ? heard.curses : 0 }
  const endT = s.me.done || s.me.out || now
  if (r.mode === 'tempo') put('round', `${L('Griglia', 'Grid')}<b>${s.me.run.i + 1}</b>`)
  else put('round', `${r.daily ? L('Sfida', 'Daily') : r.mode === 'solo' ? L('Livello', 'Level') : 'Round'}<b>${r.daily ? L(r.daily.slice(8) + '/' + r.daily.slice(5, 7), r.daily.slice(5, 7) + '/' + r.daily.slice(8)) : r.round}${r.mode === 'solo' ? '' : '/' + r.rounds}</b>`)
  if (r.mode === 'tempo') put('time', `${L('Restano', 'Left')}<b>${left(s.endAt - Math.max(now, r.startAt))}</b>`)
  else put('time', `${L('Tempo', 'Time')}<b>${over && !s.me.done && !s.me.out ? '–' : clock(endT - r.startAt)}</b>`)
  put('fishes', s.maxLives ? Array.from({ length: s.maxLives }, (_, i) => `<span>${fish(i < s.lives)}</span>`).join('') : '')
  const rivals = r.mode === 'tempo' ? s.standings().map(x => x.id) : r.roster
  app.classList.toggle('many', rivals.length > 3)
  put('rivals', r.mode === 'solo' ? '' : rivals.map(id => {
    const p = s.snapOf(id), x = s.live(id), re = p?.react && Math.abs(now - p.react.t) < 4000 ? `<span class="bubble">${EMOJI.includes(p.react.e) ? p.react.e : ''}</span>` : ''
    const can = aim >= 0 && s.targets().includes(id)
    return `<button class="rival ${s.isOnline(id) ? '' : 'off'} ${can ? 'aim' : ''}" data-a="hit" data-v="${esc(id)}"><span class="av">${cat(s.who(id).fur, x?.done ? 'felice' : x?.out ? 'ko' : 'ok')}</span><div><div class="nm">${id === pid ? L('Tu', 'You') : esc(s.who(id).name)}</div><div class="sub">${s.isOnline(id) || r.mode === 'tempo' ? progress(s, id, x) : L('via', 'away')}</div></div>${re}</button>`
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
    const what = owner !== undefined ? 'g' + s.who(owner).fur + mood : reveal?.has(i) ? 'r' : bad.has(i) ? 'e' : xs.has(i) ? 'x' : ''
    if (drawn.get(el) !== what) {
      drawn.set(el, what)
      el.innerHTML = owner !== undefined ? `<div class="in">${cat(s.who(owner).fur, mood)}</div>` : reveal?.has(i) ? `<div style="opacity:.55">${cat(profile.fur, 'ko')}</div>` : bad.has(i) ? wrongCross : xs.has(i) ? cross : ''
      // A griglia finita i gatti saltano uno dopo l'altro.
      if (owner !== undefined && solved) { el.classList.add('festa'); (el.firstElementChild as HTMLElement).style.animationDelay = `${((i / g.n) | 0) * 60}ms` }
    }
    el.classList.toggle('target', target.has(i)); el.classList.toggle('focus', focus.has(i))
    el.classList.toggle('own', r.mode === 'conquista' && owner === pid)
    const lab = `${L('Riga', 'Row')} ${(i / g.n | 0) + 1}, ${L('colonna', 'column')} ${i % g.n + 1}, ${COLOR_NAMES[g.pal[g.reg[i]]]}${owner !== undefined ? L(', gatto', ', cat') : bad.has(i) ? L(', errore', ', mistake') : xs.has(i) ? ', X' : ''}`
    if (el.getAttribute('aria-label') !== lab) el.setAttribute('aria-label', lab)
  }

  // Sopra la griglia: conto alla rovescia, attese, dispetti.
  const wait = s.myStart - now
  const secs = !over && s.playing ? Math.max(0, Math.ceil(wait / 1000)) : 0
  if (secs !== heard.wait && r.mode !== 'solo') { if (secs && secs <= 3) play('conto'); else if (!secs && !over) play('via') }
  heard.wait = secs
  if (curses.length > heard.curses) play('dispetto')
  heard.curses = curses.length
  let veil = ''
  if (!over) {
    if (!s.playing) veil = `<div class="veil"><p>${L('Partita in corso.<br>Entri dal prossimo round.', 'Round in progress.<br>You join from the next one.')}</p></div>`
    else if (wait > 0) veil = `<div class="veil"><b>${Math.ceil(wait / 1000)}</b>${now > r.startAt ? `<p>${L('Sei in testa: gli altri hanno un po\' di vantaggio.', 'You are ahead: the others get a head start.')}</p>` : ''}</div>`
    else if (r.mode === 'tempo' && now >= s.endAt) veil = `<div class="veil light"><p><strong>${L('Tempo scaduto!', 'Time is up!')}</strong><br>${L('Conto i punti.', 'Counting the points.')}</p></div>`
    else if (r.mode === 'tempo' && s.me.done) veil = `<div class="veil light"><p><strong>+${points(s.earned()?.pts ?? 0)}${s.me.errs.length ? '' : L(', senza errori!', ', no mistakes!')}</strong><br>${L('Arriva la prossima griglia.', 'Next grid coming up.')}</p></div>`
    else if (r.mode === 'tempo' && s.me.out) veil = `<div class="veil light"><p><strong>${L('Pesciolini finiti', 'Out of fish')}</strong><br>${L('Questa griglia non vale. Arriva la prossima.', 'No points for this grid. Next one coming up.')}</p></div>`
    else if (s.blockedUntil > now) veil = `<div class="veil light"><b>${Math.ceil((s.blockedUntil - now) / 1000)}</b><p>${L('Fermo!', 'Frozen!')}</p></div>`
    else if (r.mode !== 'solo' && s.me.done) veil = `<div class="veil light"><p><strong>${s.me.errs.length ? L('Finito!', 'Done!') : L('Finito senza errori!', 'Done with no mistakes!')}</strong><br>${L('Aspettiamo gli altri', 'Waiting for the others')}${s.deadline ? L(', ancora ', ', time left: ') + clock(s.deadline - now) : ''}.</p></div>`
    else if (r.mode !== 'solo' && s.me.out) veil = `<div class="veil light"><p><strong>${L('Pesciolini finiti', 'Out of fish')}</strong><br>${L('Ogni errore ne costa uno: per questo round sei fuori. Aspetta gli altri.', 'Each mistake costs one: you are out for this round. Wait for the others.')}</p></div>`
    for (const c of curses) {
      let h = 0; for (const ch of c.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
      if (c.p === 'nebbia') veil += `<div class="fog" style="left:${8 + h % 36}%;top:${8 + (h >>> 8) % 36}%;width:46%;height:46%">${icons.nebbia}</div>`
      // Il gatto va avanti e indietro e lascia impronte che coprono le caselle; i tocchi passano comunque.
      if (c.p === 'gatto') {
        const top = 6 + h % 44
        for (let i = 0; i < 8; i++) veil += `<div class="orma" style="left:${3 + i * 10}%;top:${top + (i % 2 ? 30 : 8) + (h >>> i + 6) % 9}%;rotate:${70 + (h >>> i) % 40}deg;animation-delay:${(.3 + i * .33).toFixed(2)}s">${icons.gatto}</div>`
        veil += `<div class="walker" style="top:${top}%">${figure(s.who(c.from).fur, 'felice')}</div>`
      }
    }
  }
  put('over', veil)

  let note = ''
  const from = curses[0] && s.snapOf(curses[0].from)?.name
  if (flash.until > Date.now()) note = `<b>${esc(flash.s)}</b>`
  else if (tip) note = `${tip.text} <b>${tip.kind === 'cat' ? L('Metti il gatto dove vedi il bordo rosa.', 'Place the cat where you see the pink border.') : L('Metti la X dove vedi il bordo rosa.', 'Place an X where you see the pink border.')}</b>`
  else if (aim >= 0) note = s.targets().length ? L('Tocca chi vuoi colpire, qui sopra.', 'Tap your target, up above.') : L('Al momento non c\'è nessuno da colpire.', 'There is nobody to prank right now.')
  else if (from) note = `${esc(from)} ${L({ nebbia: 'ti ha mandato la nebbia', gatto: 'ti ha mandato il suo gatto a passeggio', sbiadito: 'ti ha scolorito la griglia' }, { nebbia: 'sent you some fog', gatto: 'sent a cat for a walk on your grid', sbiadito: 'faded your colors' })[curses[0].p]}. ${L('Passa tra poco!', 'It will pass soon!')}`
  else if (s.deadline && !s.me.done && !s.me.out && !over) note = `${L('Qualcuno ha finito: ti restano', 'Someone has finished. Time left:')} ${clock(s.deadline - now)}`
  else if (net && !net.connected) note = L('Connessione persa, sto riprovando. Puoi continuare a giocare.', 'Connection lost, trying again. You can keep playing.')
  else if (r.mode === 'conquista' && !over && !cats.size) note = L('Prendi più zone degli altri.', 'Claim more areas than the others.')
  put('note', note)
  $('note')!.hidden = !note && r.mode === 'dispetti' && s.powers.length > 0
  put('powers', r.mode !== 'dispetti' || over ? '' : s.powers.map((p, i) => `<button class="power" data-a="aim" data-v="${i}" aria-pressed="${aim === i}"><span>${icons[p]}</span>${POWERS[p]}</button>`).join(''))
  const h = s.helps(), dis = (k: number) => !s.canPlay || k <= 0 ? 'disabled' : ''
  const helpers = !s.helpful ? '' : `<button class="help" data-a="bulb" aria-label="${L('Suggerimento, ne hai', 'Hint, you have')} ${h.bulb}" ${dis(h.bulb)}>${icons.bulb}<em>${h.bulb}</em></button><button class="help" data-a="mouse" aria-label="${L('Segna le X ovvie, ne hai', 'Mark the obvious Xs, you have')} ${h.mouse}" ${dis(h.mouse)}>${icons.mouse}<em>${h.mouse}</em></button><button class="help" data-a="cat" aria-label="${L('Trova un gatto, ne hai', 'Find a cat, you have')} ${h.cat}" ${dis(h.cat)}>${cat(profile.fur, 'felice')}<em>${h.cat}</em></button>`
  put('helps', `<button class="help tool" data-a="tool" aria-label="${tool === 'x' ? L('Un tocco mette la X. Cambia: un tocco mette il gatto', 'One tap places an X. Switch to cats') : L('Un tocco mette il gatto. Cambia: un tocco mette la X', 'One tap places a cat. Switch to Xs')}" aria-pressed="${tool === 'gatto'}">${tool === 'x' ? `<i>${cross}</i>` : cat(profile.fur)}</button>` + helpers + `<button class="help" data-a="undo" aria-label="${L('Annulla', 'Undo')}" ${dis(s.undoStack.some(u => u.cells.length) ? 1 : 0)}>${icons.undo}</button>`)
  put('reacts', r.mode === 'solo' ? '' : EMOJI.map(e => `<button data-a="react" data-v="${e}" aria-label="${L('Reazione', 'Reaction')} ${e}">${e}</button>`).join(''))

  let sheet = ''
  if (helpOpen) sheet = `<div class="sheet"><div role="dialog" aria-label="${L('Regole', 'Rules')}"><h1>${r.mode === 'solo' ? L('Regole', 'Rules') : MODES[r.mode][0]}</h1>${r.mode === 'solo' ? '' : `<p>${MODES[r.mode][1]}${r.mode === 'tempo' ? ' ' + pointsRule : ''}</p>`}<div class="panel">${rules}<br>${helpRules(s.helpful)}</div><div class="panel suoni">${soundSwitch()}</div><button class="btn main" data-a="help">${L('Ho capito', 'Got it')}</button>${s.leading && r.mode !== 'solo' && !over ? `<button class="btn" data-a="close">${r.mode === 'tempo' ? L('Chiudi la sfida adesso', 'End the challenge now') : L('Chiudi questo round', 'End this round')}</button>` : ''}</div></div>`
  else if (over) sheet = peek ? `<div class="peek"><button class="btn main" data-a="peek">${L('Torna al risultato', 'Back to the result')}</button></div>` : resultHtml(s)
  put('sheet', sheet)
}
const solvedByMe = (s: Session) => s.cats().size === s.n

function board(s: Session, plus: Record<string, number> | null) {
  const r = s.room!
  return Object.entries(r.scores).sort((a, b) => b[1] - a[1]).map(([id, v]) => { const p = s.who(id); return `<div class="score"><span class="av">${cat(p.fur, plus?.[id] ? 'felice' : 'ok')}</span><span class="nm">${esc(p.name)}${plus && r.last?.clean?.includes(id) ? ` <span class="pulito" aria-label="${L('senza errori', 'no mistakes')}">${fish(true)}</span>` : ''}</span>${plus ? `<span class="plus">${plus[id] ? '+' + plus[id] : ''}</span>` : ''}<span class="tot">${v}</span></div>`}).join('')
}
function resultHtml(s: Session) {
  const r = s.room!, x = r.last!
  const name = (id?: string) => id === pid ? L('Hai vinto tu', 'You win') : L(`Vince ${esc(s.who(id ?? '').name)}`, `${esc(s.who(id ?? '').name)} wins`)
  let title: string, body: string, btn: string
  const e = s.earned(), got = e && chart.visible ? `<p class="muted">+${points(e.pts)} ${L('in classifica', 'on the leaderboard')}</p>` : ''
  const spotless = x.ok && !!x.clean?.length
  const star = spotless ? `<p class="clean">${fish(true)} ${L('Nessun errore!', 'No mistakes!')}</p>` : ''
  const gift = spotless ? L(' Al prossimo livello hai un pesciolino in più.', ' You get an extra fish on the next level.') : ''
  if (r.daily) {
    title = x.ok ? L('Sfida del giorno fatta!', 'Daily challenge done!') : L('Pesciolini finiti', 'Out of fish')
    body = x.ok ? `${star}${got}<p>${L(`Ci hai messo ${clock(s.me.done - r.startAt)}. Manda il tempo agli altri: la griglia di oggi è uguale per tutti.`, `Your time: ${clock(s.me.done - r.startAt)}. Send it to the others: today's grid is the same for everyone.`)}</p>` : `<p>${L('Puoi riprovare: il tempo riparte da zero.', 'You can try again: the clock restarts from zero.')}</p>`
    btn = x.ok ? `<button class="btn main" data-a="sharedaily">${L('Manda il tuo tempo', 'Send your time')}</button><button class="btn" data-a="leave">${L('Torna all\'inizio', 'Back to start')}</button>` : `<button class="btn main" data-a="retry">${L('Riprova', 'Try again')}</button>`
  } else if (r.mode === 'solo') {
    title = x.ok ? L('Risolto!', 'Solved!') : L('Pesciolini finiti', 'Out of fish')
    body = x.ok ? `${star}${got}<p>${L('Livello', 'Level')} ${r.round} ${L('in', 'in')} ${clock(s.me.done - r.startAt)}.${gift}</p>` : `<p>${L('Riprova con la stessa griglia.', 'Try the same grid again.')}</p>`
    btn = `<button class="btn main" data-a="${x.ok ? 'level' : 'retry'}">${x.ok ? L('Prossimo livello', 'Next level') : L('Riprova', 'Try again')}</button>`
  } else {
    if (r.mode === 'coop') { title = x.ok ? L('Livello superato', 'Level cleared') : L('Pesciolini finiti', 'Out of fish'); body = `${star}<p>${passedText(r.passed, r.rounds)}.${r.round < r.rounds ? gift : ''}</p>` }
    else {
      const top = Math.max(...Object.values(x.pts), 0), tie = Object.values(x.pts).filter(v => v === top).length > 1
      title = !x.ok ? L('Nessuno ce l\'ha fatta', 'Nobody made it') : tie ? L('Round in parità', 'Round tied') : name(Object.keys(x.pts).find(id => x.pts[id] === top))
      body = `<div class="panel">${board(s, x.pts)}</div>${x.clean?.length ? `<p class="muted">${fish(true)} ${L('senza errori', 'no mistakes')}: +${cleanBonus(r.mode, r.roster.length)}</p>` : ''}`
    }
    const last = r.round >= r.rounds || (r.mode === 'coop' && !x.ok)
    btn = s.leading ? `<button class="btn main" data-a="next">${last ? L('Vai al finale', 'See the final result') : L('Prossimo round', 'Next round')}</button>` : `<p class="muted">${L(`Il prossimo round lo fa partire ${esc(s.who(s.leader).name)}.`, `${esc(s.who(s.leader).name)} starts the next round.`)}</p>`
  }
  return `<div class="sheet"><div role="dialog" aria-label="${L('Risultato', 'Result')}"><h1>${title}</h1>${body}<div class="stack">${btn}<button class="btn" data-a="peek">${L('Guarda la griglia', 'Look at the grid')}</button></div></div></div>`
}
function drawFinal() {
  const s = S!, r = s.room!, lead = s.leading, timed = r.mode === 'tempo', table = timed ? s.standings() : []
  const rank = timed ? table.map(x => [x.id, x.pts] as [string, number]) : Object.entries(r.scores).sort((a, b) => b[1] - a[1])
  const pos = (v: number) => 1 + rank.filter(x => x[1] > v).length
  const winners = rank.filter(x => pos(x[1]) === 1), low = rank.at(-1)![1], losers = rank.filter(x => x[1] === low)
  const nm = (id: string) => esc(s.who(id).name)
  let html: string
  if (r.mode === 'coop') html = `<div class="hero">${rank.map(([id]) => `<span>${figure(s.who(id).fur, r.passed ? 'felice' : 'ko')}</span>`).join('')}</div><h1>${r.passed === r.rounds ? L('Tutti i livelli superati!', 'All levels cleared!') : passedText(r.passed, r.rounds)}</h1><p>${r.passed === r.rounds ? L('Provate la difficoltà più alta.', 'Try a harder difficulty.') : L('I pesciolini erano in comune: la colpa è di tutti.', 'You shared the fish, so you share the blame.')}</p>`
  else {
    const show = rank.slice(0, 3), order = show.length === 3 ? [show[1], show[0], show[2]] : show
    html = `<h1>${rank.length === 1 ? L(`Hai fatto ${points(rank[0][1])}`, `You scored ${points(rank[0][1])}`) : winners.length > 1 ? L(`Parità tra ${winners.map(x => nm(x[0])).join(' e ')}`, `Tie between ${winners.map(x => nm(x[0])).join(' and ')}`) : winners[0][0] === pid ? L('Hai vinto tu!', 'You win!') : L(`Ha vinto ${nm(winners[0][0])}`, `${nm(winners[0][0])} wins!`)}</h1>
    <div class="podium">${order.map(([id, v]) => `<div><div class="av">${cat(s.who(id).fur, pos(v) === 1 ? 'felice' : 'ok')}</div><div class="nm">${nm(id)}</div><div class="step" style="height:${[120, 90, 68][pos(v) - 1]}px">${v}<small>${v === 1 ? L('punto', 'point') : L('punti', 'points')}</small></div></div>`).join('')}</div>
    ${timed ? `<div class="panel">${table.map(x => `<div class="score posto"><b class="pos">${pos(x.pts)}</b><span class="nm">${nm(x.id)}<small>${gridsText(x.grids)}${x.clean ? L(`, ${x.clean} senza errori`, `, ${x.clean} with no mistakes`) : ''}</small></span><span class="tot">${x.pts}</span></div>`).join('')}</div><p class="muted stack">${L(`Sfida di ${duration(r.mins)}. Chi ha giocato senza rete porta i suoi punti appena si ricollega.`, `${duration(r.mins)} challenge. Anyone who played offline brings their points when they reconnect.`)}</p>` : rank.length > 3 ? `<div class="panel">${board(s, null)}</div>` : ''}
    ${r.stake && winners.length < rank.length ? `<h2>${L(`${losers.map(x => nm(x[0])).join(' e ')}, ${losers.length > 1 ? 'vi' : 'ti'} tocca:`, `${losers.map(x => nm(x[0])).join(' and ')}, your turn to:`)}</h2><p class="stake panel">${esc(r.stake)}</p>` : ''}`
  }
  put('final', `${html}<div class="stack">${lead ? `<button class="btn main" data-a="lobby">${L('Rivincita', 'Rematch')}</button>` : s.leader === pid ? `<p>${L('Chi ha creato la stanza è uscito: tra pochi secondi puoi far partire tu la rivincita.', 'The room owner has left: in a few seconds you can start the rematch.')}</p>` : `<p>${L(`Per la rivincita aspetta ${nm(s.leader)}.`, `Wait for ${nm(s.leader)} to start a rematch.`)}</p>`}<button class="btn" data-a="leave">${L('Esci', 'Leave')}</button></div>`)
}

// ---------- Comandi ----------
function needName(quiet = false) {
  const v = ($('name') as HTMLInputElement | null)?.value.trim() ?? profile.name
  if (!v && quiet) return false
  if (!v) { $('name')?.focus(); toast(L('Prima scrivi il tuo nome', 'Enter your name first')); return false }
  profile.name = v; store.set('name', v)
  return true
}
app.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLButtonElement>('[data-a]')
  if (!b || b.disabled) return
  const v = b.dataset.v ?? '', s = S!
  switch (b.dataset.a) {
    case 'lang': if (v !== lang) { needName(true); store.set('lang', v); location.reload() } break
    case 'fur': profile.fur = +v; store.set('fur', v); app.querySelectorAll('.furs button').forEach((x, i) => x.setAttribute('aria-pressed', String(i === +v))); break
    case 'create': if (needName()) enter(newCode(), true); break
    case 'join': if (needName()) enter(linkSecret() || store.get('last')!, false); break
    case 'daily': if (needName()) daily(); break
    case 'timed': if (needName()) enter(newCode(), true, 'tempo'); break
    case 'chart': needName(true); view = 'classifica'; chart.watch(); draw(); break
    case 'home': if (view === 'opzioni' && !needName()) break; if (view === 'classifica') chart.unwatch(); view = 'home'; draw(); break
    case 'insieme': if (needName()) { view = 'insieme'; draw() } break
    case 'opzioni': case 'regole': needName(true); view = b.dataset.a; draw(); break
    case 'avanti': if (needName()) { screen = ''; draw() } break
    case 'nojoin': needName(true); history.replaceState(null, '', location.pathname + location.search); screen = ''; draw(); break
    case 'span': span = +v; draw(); break
    case 'visible': chart.setVisible(!chart.visible); break
    case 'mins': s.configure({ mins: +v }); break
    case 'sharedaily': shareDaily(); break
    case 'close': if (confirm(s.timed ? L('Chiudere la sfida per tutti adesso?', 'End the challenge for everyone now?') : L('Chiudere il round per tutti? Contano i punti fatti fin qui.', 'End the round for everyone? Points earned so far will count.'))) { helpOpen = false; s.closeRound() } break
    case 'save': if (needName()) shareSave(); break
    case 'havelink': { const i = $('savelink') as HTMLInputElement; i.hidden = false; i.focus(); break }
    case 'load': loadSave(); break
    case 'entercode': enterCode(true); break
    case 'copycode': copyCode(); break
    case 'noload': closeSave(); break
    case 'copysave': copy(foundLink, L('Link copiato: ora incollalo nel gioco aperto dall\'icona', 'Link copied: now paste it in the app')); break
    case 'solo': if (needName()) solo(); break
    case 'leave': if (!s?.room || s.room.phase !== 'play' || s.room.mode === 'solo' || s.timeUp || confirm(s.timed ? L('Esci? Il tempo continua a scorrere. Puoi rientrare con lo stesso codice o link.', 'Leave? The clock keeps running. You can come back with the same code or link.') : L('Esci dalla partita? Puoi rientrare con lo stesso codice o link.', 'Leave the match? You can come back with the same code or link.'))) leave(); break
    case 'net': alert(net ? `${L('Servizi di collegamento (ne basta uno, lo stesso per tutti):', 'Connection services (one is enough, the same for everyone):')}\n\n${net.report().join('\n')}` : L('Collegamento in corso', 'Connecting')); break
    case 'share': share(); break
    case 'easy': s.configure({ easy: { ...s.room!.easy, [v]: !s.room!.easy[v] } }); break
    case 'mode': s.configure({ mode: v as Mode }); break
    case 'diff': s.configure({ diff: v as Diff }); break
    case 'rounds': s.configure({ rounds: +v }); break
    case 'handicap': s.configure({ handicap: !s.room!.handicap }); break
    case 'sound': setSound(!sound); b.setAttribute('aria-checked', String(sound)); play('gatto'); break
    case 'calm': profile.calm = !profile.calm; store.set('calm', profile.calm ? '1' : '0'); s.profile({ calm: profile.calm }); break
    case 'start': case 'next': if (net && !net.connected) { toast(L('Non sei collegato: riprovo da solo, attendi un attimo', 'Not connected: retrying, please wait a moment')); break } if (b.dataset.a === 'next') { s.next(); break } s.startMatch(); break
    case 'lobby': s.toLobby(); break
    case 'level': s.startSolo(s.room!.round + 1); break
    case 'retry': s.retrySolo(); break
    case 'help': helpOpen = !helpOpen; draw(); break
    case 'bulb': tip = tip ? null : s.useBulb(); draw(); break
    case 'tool': tool = tool === 'x' ? 'gatto' : 'x'; toast(tool === 'x' ? L('Ora un tocco mette la X', 'Now one tap places an X') : L('Ora un tocco mette il gatto', 'Now one tap places a cat')); draw(); break
    case 'peek': peek = !peek; draw(); break
    case 'mouse': if (!s.useMouse()) toast(L('Nessuna X ovvia da mettere', 'No obvious X to place')); break
    case 'cat': tip = null; s.useCat(); play('gatto'); break
    case 'undo': s.undo(); break
    case 'react': s.react(v); break
    case 'aim': flash.until = 0; aim = aim === +v ? -1 : +v; draw(); break
    case 'hit': if (aim >= 0 && s.targets().includes(v)) { const i = aim; aim = -1; if (s.cast(i, v)) toast(L(`Dispetto a ${s.snapOf(v)?.name}!`, `Prank on ${s.snapOf(v)?.name}!`)) } break
  }
})
/** Con il sesto carattere si entra da soli; il pulsante serve a chi sbaglia o incolla. */
function enterCode(asked: boolean) {
  const t = $('roomcode') as HTMLInputElement, c = readCode(t.value)
  if (!c) { if (asked) { t.focus(); toast(L('Il codice ha 6 caratteri, senza O, 0, I, 1, L, U e V', 'The code has 6 characters, never O, 0, I, 1, L, U or V')) } return }
  if (needName()) enter(c, false)
}
async function copyCode() { try { await navigator.clipboard.writeText(showCode(secret)); toast(L('Codice copiato', 'Code copied')) } catch { toast(showCode(secret)) } }
app.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as Element).id === 'roomcode') enterCode(true) })
app.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'savelink') offerSave(t.value); if (t.id === 'roomcode') enterCode(false) })
app.addEventListener('change', e => {
  const t = e.target as HTMLInputElement
  if (t.id === 'savelink' && t.value.trim() && !readSave(t.value)) toast(L('Questo non è un link di salvataggio completo', 'This is not a complete save link'))
  if (t.id === 'durn' || t.id === 'duru') S?.configure({ mins: Math.min(MAX_MINS, Math.max(1, Math.round(Number(($('durn') as HTMLInputElement).value) || 1) * Number(($('duru') as HTMLSelectElement).value))) })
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
window.addEventListener('hashchange', () => { if (linkSecret() !== secret) { if (net) net.close(); net = null; S = null; view = 'home'; screen = ''; draw() } if (!S) offerSave(location.hash) })
setInterval(() => {
  if (!S) { if (view === 'classifica') draw(); return }
  S.tick(); count(S)
  keepAwake(S.room?.phase === 'play')
  if (S.room?.daily && S.room.last?.ok && !store.get('daily.' + S.room.daily)) store.set('daily.' + S.room.daily, String(S.me.done - S.room.startAt))
  else if (S.room?.mode === 'solo' && !S.room.daily && S.room.phase === 'result' && S.room.last?.ok) store.set('level', String(Math.max(Number(store.get('level') ?? 1), S.room.round + 1)))
  draw()
}, 250)
// Chi ricarica la pagina a metà partita rientra subito.
if (linkSecret() && profile.name && store.get('room.' + linkSecret())) enter(linkSecret(), false)
else if (!offerSave(location.hash)) {
  if (location.hash.startsWith('#salva=')) { closeSave(); toast(L('Il link di salvataggio è incompleto: copialo di nuovo per intero', 'The save link is incomplete: copy it again in full')) } else draw()
}
chart.onChange = () => { if (!S && view === 'classifica') redraw() }
// I broker possono svuotarsi: chi ha giocato negli ultimi giorni rimette la sua scheda a ogni apertura.
setTimeout(() => chart.announce(), 2500)
const freeToUpdate = () => !S && !net && view === 'home' && !(document.activeElement instanceof HTMLInputElement)
void update(freeToUpdate)
document.addEventListener('visibilitychange', () => { if (!document.hidden) void update(freeToUpdate) })
