// Chi ha in memoria la pagina vecchia passa da solo a quella nuova, una volta sola e mai durante una partita. Uso: node test/aggiorna.mjs
import { createRequire } from 'node:module'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { ready } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const html = readFileSync('dist/index.html', 'utf8'), v = readFileSync('dist/versione.txt', 'utf8'), v2 = 'abcdef012345', nuova = html.replaceAll(v, v2)
let online = html, ver = v, pagine = 0
const srv = createServer((q, r) => { if (q.url.includes('versione.txt')) return r.end(ver); pagine++; r.setHeader('content-type', 'text/html'); r.setHeader('cache-control', 'max-age=600'); r.end(online) })
await new Promise(r => srv.listen(0, r))
const url = `http://localhost:${srv.address().port}/`, b = await chromium.launch(), c = await b.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 760 } }), p = await c.newPage(), out = {}
await p.addInitScript(() => { localStorage.setItem('gattini.name', 'Micia'); localStorage.setItem('gattini.level', '12') })
const quale = () => p.evaluate(n => document.documentElement.innerHTML.includes(n), v2), torna = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
await p.goto(url); await p.waitForTimeout(500); out['stessa versione: nessuna ricarica'] = pagine === 1
await p.locator('[data-a=solo]').tap(); await ready(p); online = nuova; ver = v2; await torna(); await p.waitForTimeout(700); out['in partita non si tocca niente'] = !await quale() && await p.locator('.cell').count() > 0
await p.goto('about:blank'); await p.goto(url); await p.waitForTimeout(1500); out['dalla schermata iniziale si aggiorna'] = await quale()
out['progressi intatti'] = /12/.test(await p.textContent('[data-a=solo]')); const k = pagine; await torna(); await p.waitForTimeout(600); out['non ricarica di continuo'] = pagine === k
for (const [n, x] of Object.entries(out)) console.log(x ? 'ok ' : 'NO ', n)
process.exit(Object.values(out).every(Boolean) ? 0 : 1)
