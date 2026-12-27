// La pagina non deve scorrere di lato, su nessuna larghezza di telefono. Uso: node test/larghezza.mjs [foto.png]
import { createRequire } from 'node:module'
import { serve } from './server.mjs'
import { ready } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const srv = await serve(), b = await chromium.launch(), bad = []
const misura = (p, dove) => p.evaluate(() => {
  const w = document.documentElement.clientWidth, h = document.querySelector('.hero'), k = h && [...h.children].map(e => e.getBoundingClientRect())
  document.documentElement.scrollLeft = 99; const x = window.scrollX; window.scrollTo(0, 0)
  return { w, largo: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth), x, centro: k ? Math.round((k[0].left + k.at(-1).right) / 2 - w / 2) : 0, fuori: [...document.querySelectorAll('main *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > w + .5 || r.left < -.5) && !e.closest('svg,.pad') }).map(e => e.className || e.tagName).slice(0, 5) }
}).then(r => { if (r.largo > r.w || r.x || Math.abs(r.centro) > 1 || r.fuori.length) bad.push([dove, r]) })
await Promise.all([320, 360, 375, 390, 393, 402, 412, 430, 440].map(async w => {
  const c = await b.newContext({ viewport: { width: w, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, locale: 'it-IT' }), p = await c.newPage()
  await p.addInitScript(u => { localStorage.setItem('gattini.brokers', JSON.stringify([u])); localStorage.setItem('gattini.name', 'Micia') }, srv.broker)
  await p.goto(srv.url); await p.evaluate(() => document.fonts.ready); await misura(p, w + ' casa'); for (const v of ['opzioni', 'regole']) { await p.locator(`[data-a=${v}]`).tap(); await misura(p, w + ' ' + v); await p.locator('[data-a=home]').tap() } if (w === 390 && process.argv[2]) await p.screenshot({ path: process.argv[2] })
  await p.locator('[data-a=solo]').tap(); await ready(p); await misura(p, w + ' gioco'); await p.locator('[data-a=leave]').tap()
  await p.locator('[data-a=insieme]').tap(); await misura(p, w + ' insieme'); await p.locator('[data-a=create]').tap(); await p.waitForSelector('#who .who'); await misura(p, w + ' stanza'); await p.locator('[data-a=mode][data-v=tempo]').tap(); await p.waitForSelector('#mins button'); await misura(p, w + ' a tempo'); await p.waitForSelector('.net.on'); await p.locator('[data-a=start]').tap(); await ready(p); await misura(p, w + ' partita a tempo')
  p.on('dialog', d => d.accept()); await p.locator('[data-a=leave]').tap(); await p.waitForSelector('.menu'); await misura(p, w + ' casa con sfida'); await p.evaluate(() => localStorage.setItem('gattini.classifica.mie', JSON.stringify({ at: Date.now() - 9e6, hours: [[Math.floor(Date.now() / 36e5), 1234, 120, 99]] }))); await p.locator('[data-a=chart]').tap(); await p.waitForSelector('.posto'); await misura(p, w + ' classifica'); await c.close()
}))
for (const x of bad) console.log(JSON.stringify(x))
console.log('schermate che scorrono di lato o storte:', bad.length); process.exit(bad.length ? 1 : 0)
