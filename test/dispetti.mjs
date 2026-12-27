// I tre dispetti si devono vedere davvero sul telefono di chi li riceve, e poi passare. Uso: node test/dispetti.mjs
import { createRequire } from 'node:module'
import { serve } from './server.mjs'
import { phone, ready, solution, place } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const s = await serve(), b = await chromium.launch(), out = {}
await Promise.all([['Nebbia', 0], ['Zampette', 1], ['Scolora', 2]].map(async ([nome, k]) => {
  const A = await phone(b, s, 'Tommi', 0); await A.tap('[data-a=insieme]'); await A.tap('[data-a=create]'); await A.waitForSelector('.net.on')
  const B = await phone(b, s, 'Giulia', 2, '#' + A.url().split('#')[1]); await B.tap('[data-a=join]'); await A.waitForSelector('#who .who >> nth=1')
  await A.tap('[data-v=dispetti]'); await A.waitForFunction(() => !document.querySelector('[data-a=start]').disabled); await A.tap('[data-a=start]'); await Promise.all([A, B].map(ready))
  // Il dispetto è estratto a sorte: qui si sceglie quale esce.
  await A.evaluate(k => { const g = crypto.getRandomValues.bind(crypto); crypto.getRandomValues = a => { if (a instanceof Uint32Array) { a[0] = (k + .5) / 3 * 2 ** 32; return a } return g(a) } }, k)
  const x = await solution(A); for (const c of x.slice(0, 2)) await place(A, c)
  out[nome + ': arriva'] = (await A.textContent('#powers')).trim() === nome; await A.tap('[data-a=aim]'); await A.tap('.rival.aim')
  await B.waitForFunction(() => /ti ha/.test(document.querySelector('#note').textContent)); await B.waitForTimeout(1500)
  const v = await B.evaluate(() => { const q = document.querySelector('#board').getBoundingClientRect(), area = c => [...document.querySelectorAll(c)].reduce((a, e) => { const r = e.getBoundingClientRect(); return a + r.width * r.height }, 0) / (q.width * q.height); return { Nebbia: area('.fog'), Zampette: area('.walker .g'), orme: document.querySelectorAll('.orma svg').length, Scolora: getComputedStyle(document.querySelector('#board')).filter !== 'none' ? 1 : 0 } })
  out[nome + ': si vede'] = v[nome] > .15 && (k !== 1 || v.orme === 8)
  await place(B, x[0]); out[nome + ': si può giocare lo stesso'] = await B.locator(`[data-c="${x[0]}"] .in`).count() === 1
  await B.waitForFunction(() => !document.querySelector('.fog,.walker,.orma,.board.sbiadito'), null, { timeout: 12000 }); out[nome + ': poi passa'] = true
  out[nome + ': nessun errore'] = !A.errors.length && !B.errors.length
}))
for (const [n, v] of Object.entries(out)) console.log(v ? 'ok ' : 'NO ', n)
process.exit(Object.values(out).every(Boolean) ? 0 : 1)
