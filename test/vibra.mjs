// Vibrazione su iPhone (Safari simulato in Chromium): l'interruttore scatta solo con un gatto o un errore.
import { createRequire } from 'node:module'
import { serve } from './server.mjs'
import { phone, ready, solution } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const s = await serve(), b = await chromium.launch(), p = await phone(b, s, 'T', 0)
await p.addInitScript(() => {
  delete Navigator.prototype.vibrate
  Object.defineProperty(HTMLInputElement.prototype, 'switch', { get() { return true } })
  Object.defineProperty(Navigator.prototype, 'audioSession', { value: { type: 'auto' } })
  window.L = []
  const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (...t) { L.push('n:' + this.context.state); return o.call(this, ...t) }
  document.addEventListener('change', e => { if (e.target.closest('.pad')) L.push('TOCCO') }, true)
  const c = HTMLLabelElement.prototype.click; HTMLLabelElement.prototype.click = function () { L.push('finto'); return c.call(this) }
})
await p.reload(); await p.click('[data-a=solo]'); await ready(p)
const sol = await solution(p), n = sol.length
const take = async () => { await p.waitForTimeout(600); return p.evaluate(() => { const x = L.join(' '); L.length = 0; return x }) }
const tap = async c => { const q = await p.locator(`[data-c="${c}"]`).boundingBox(); await p.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2) }
const wrong = [...Array(n * n).keys()].filter(i => !sol.includes(i)), out = {}
const count = (t, k) => t.split(' ').filter(x => x === k).length
await take()
await tap(wrong[0]); out.X = await take()
await tap(sol[0]); await tap(sol[0]); out.gatto = await take()
await tap(wrong[3]); await tap(wrong[3]); out.errore = await take()
for (const c of sol.slice(1, -1)) { await tap(c); await tap(c); await p.waitForTimeout(60) }
await take(); await tap(sol.at(-1)); await tap(sol.at(-1)); out.risolto = await take()
out.sessione = await p.evaluate(() => navigator.audioSession.type)
console.log(out, p.errors)
const ok = !count(out.X, 'TOCCO') && ['gatto', 'errore', 'risolto'].every(k => count(out[k], 'TOCCO') === 1) && ['X', 'gatto', 'errore', 'risolto'].every(k => out[k].includes('n:running')) && out.sessione === 'playback' && !p.errors.length
console.log(ok ? 'ok' : 'NO'); process.exit(ok ? 0 : 1)
