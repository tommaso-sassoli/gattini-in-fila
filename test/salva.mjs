// Link di salvataggio: da un telefono a un altro, incollato, rovinato, e senza perdere un livello più alto.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { serve } from './server.mjs'
import { phone, ready } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
mkdirSync('test/out', { recursive: true })
const srv = await serve(), b = await chromium.launch(), res = []
const ok = (n, v) => { res.push(!!v); console.log(v ? 'ok' : 'NO', n) }
const get = (p, k) => p.evaluate(k => localStorage.getItem('gattini.' + k), k)
const link = async p => { await p.evaluate(() => { window.L = null; navigator.share = async x => { window.L = x } }); await p.click('[data-a=opzioni]'); await p.click('[data-a=save]'); await p.waitForFunction(() => window.L); return p.evaluate(() => window.L.url) }
const A = await phone(b, srv, 'Zoè', 3); await A.evaluate(() => localStorage.setItem('gattini.level', '27')); await A.reload()
const url = await link(A), hash = url.slice(url.indexOf('#')); console.log(hash, hash.length)
await A.screenshot({ path: 'test/out/salva-home.png', fullPage: true })

const B = await phone(b, srv, 'Vecchio', 0); await B.click('[data-a=solo]'); await ready(B); await B.goto(srv.url + '?x' + hash)
ok('chiede prima di cambiare', await B.locator('.salva').isVisible() && await get(B, 'name') === 'Vecchio' && await get(B, 'level') === null)
await B.screenshot({ path: 'test/out/salva-offerta.png' })
await B.click('[data-a=load]'); ok('livello, nome accentato e gatto', await get(B, 'level') === '27' && await get(B, 'name') === 'Zoè' && await get(B, 'fur') === '3' && !await B.evaluate(() => location.hash))
await B.click('[data-a=solo]'); await ready(B); ok('riparte dal livello 27, non dalla griglia vecchia', (await B.textContent('#round')).includes('27'))

const C = await phone(b, srv, 'Forte', 1); await C.evaluate(() => localStorage.setItem('gattini.level', '90')); await C.reload()
await C.click('[data-a=opzioni]'); await C.click('[data-a=havelink]'); await C.fill('#savelink', 'I miei progressi: ' + url + ' ciao'); ok('incollato con tutto il messaggio', await C.locator('.salva').isVisible())
await C.click('[data-a=noload]'); ok('no lascia tutto', await get(C, 'name') === 'Forte' && await get(C, 'level') === '90')
await C.click('[data-a=opzioni]'); await C.click('[data-a=havelink]'); await C.fill('#savelink', url); await C.click('[data-a=load]'); ok('un livello più alto non si perde', await get(C, 'level') === '90')

for (const [n, h] of [['tagliato', hash.slice(0, -6)], ['a caso', '#salva=abc'], ['con codice dentro', '#salva=' + Buffer.from(JSON.stringify([1, 5, '<img src=x>', 0])).toString('base64url')], ['livello assurdo', '#salva=' + Buffer.from(JSON.stringify([1, -4, 'a', 0])).toString('base64url')]]) {
  const D = await phone(b, srv, 'D', 0, h); const vis = await D.locator('.salva').isVisible()
  ok('link ' + n, n === 'con codice dentro' ? vis && !await D.locator('.salva img').count() : !vis && await D.locator('h1').isVisible()); ok('  senza errori', !D.errors.length); await D.context().close()
}
const E = await phone(b, srv, 'Tom', 0, '', 'iPhone SE', 'en-US'); await E.goto(srv.url + '?x' + hash)
ok('in inglese', /progress/.test(await E.textContent('.salva')) && !/Livello/.test(await E.textContent('.salva')) && await E.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
ok('nessun errore di pagina', ![A, B, C, E].some(p => p.errors.length)); await b.close(); srv.close(); process.exit(res.every(Boolean) ? 0 : 1)
