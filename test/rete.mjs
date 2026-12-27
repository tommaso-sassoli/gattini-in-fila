// Guasti di rete su telefoni simulati, scenari in parallelo. Uso: node test/rete.mjs
import { createRequire } from 'node:module'
import { serve } from './server.mjs'
import { phone, place, ready, solution } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const browser = await chromium.launch()
const wait = ms => new Promise(r => setTimeout(r, ms))
const progress = (p, who) => p.locator('.rival', { hasText: who }).locator('.sub').textContent()
const until = async (what, f, ms = 15000) => { const t = Date.now(); while (!(await f().catch(() => false))) { if (Date.now() - t > ms) { if (process.env.FOTO) for (const c of browser.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: `test/out/guasto-${what.slice(0, 5)}-${browser.contexts().indexOf(c)}.png` }).catch(() => {}); throw Error('mai: ' + what) }; await wait(100) } return ((Date.now() - t) / 1000).toFixed(1) + 's' }
async function game(srv, mode = 'gara') {
  const A = await phone(browser, srv, 'Tommi', 0)
  await A.click('[data-a=insieme]'); await A.click('[data-a=create]'); await A.waitForSelector('.net.on')
  const hash = '#' + A.url().split('#')[1]
  const B = await phone(browser, srv, 'Giulia', 2, hash)
  await B.click('[data-a=join]'); await A.waitForSelector('#who .who >> nth=1')
  await A.click(`[data-v=${mode}]`); await A.click('[data-a=start]')
  await Promise.all([A, B].map(ready))
  return { A, B, hash, sol: await solution(A) }
}
const scenari = {
  async 'collegamento muto (dopo il blocco schermo): si rifà da solo'(srv) {
    const { A, B, sol } = await game(srv)
    srv.wss.clients.forEach(c => c.pause())
    await place(B, sol[0])
    return until('mossa di B vista da A', async () => await progress(A, 'Giulia') === '1 su 7', 25000)
  },
  async 'ritorno in primo piano con collegamento muto'(srv) {
    const { A, B, sol } = await game(srv)
    srv.wss.clients.forEach(c => c.pause())
    await place(B, sol[0])
    for (const p of [A, B]) await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    return until('mossa di B vista da A', async () => await progress(A, 'Giulia') === '1 su 7', 9000)
  },
  async 'broker che cade e torna'(srv) {
    const { A, B, sol } = await game(srv)
    srv.wss.clients.forEach(c => c.terminate()); await place(B, sol[0])
    return until('mossa di B vista da A', async () => await progress(A, 'Giulia') === '1 su 7', 9000)
  },
  async 'ricarica di chi ha creato e di chi ospita'(srv) {
    const { A, B, sol } = await game(srv)
    await place(A, sol[0]); await place(B, sol[0]); await place(B, sol[1]); await wait(400)
    await Promise.all([A.reload(), B.reload()])
    return until('avanzamenti ritrovati', async () => await progress(A, 'Giulia') === '2 su 7' && await progress(B, 'Tommi') === '1 su 7')
  },
  async 'due schede: resta attiva solo l\'ultima'(srv) {
    const { A, B, hash } = await game(srv)
    const B2 = await B.context().newPage(); await B2.goto(srv.url + hash)
    await B2.waitForSelector('#board')
    const t = await until('prima scheda chiusa', async () => await B.locator('.menu').count() === 1)
    await wait(1500); if (/via/.test(await progress(A, 'Giulia'))) throw Error('Giulia risulta uscita')
    return t
  },
  async 'un broker morto su due'(srv) {
    const real = srv.broker; srv.broker = 'ws://localhost:9/mqtt'
    const A = await phone(browser, srv, 'Tommi', 0); srv.broker = real
    await A.evaluate(b => localStorage.setItem('gattini.brokers', JSON.stringify(['ws://localhost:9/mqtt', b])), real)
    await A.addInitScript(b => localStorage.setItem('gattini.brokers', JSON.stringify(['ws://localhost:9/mqtt', b])), real)
    await A.reload(); await A.click('[data-a=insieme]'); await A.click('[data-a=create]')
    return until('collegato', async () => await A.locator('.net.on').count() === 1)
  },
  async 'chi ha creato esce: l\'altro porta avanti la partita'(srv) {
    const { A, B, sol } = await game(srv)
    for (const c of sol) await place(A, c)
    A.on('dialog', d => d.accept()); await A.click('[data-a=leave]')
    for (const c of sol) await place(B, c)
    return until('B può proseguire', async () => await B.locator('[data-a=next]').count() === 1, 30000)
  },
}
let bad = 0
await Promise.all(Object.entries(scenari).map(async ([n, f]) => {
  const srv = await serve()
  try { console.log('ok ', n, await f(srv)) } catch (e) { bad++; console.log('NO ', n, String(e).split('\n')[0]) }
  srv.close()
}))
await browser.close(); process.exit(bad ? 1 : 0)
