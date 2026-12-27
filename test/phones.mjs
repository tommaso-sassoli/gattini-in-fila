// Tre telefoni simulati nel browser vero, contro il broker locale. Uso: node test/phones.mjs [cartella foto]
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { serve } from './server.mjs'
const { chromium, devices } = createRequire(import.meta.url)('playwright')

export async function phone(browser, srv, name, fur, hash = '', device = 'iPhone 13', locale = 'it-IT') {
  const { defaultBrowserType, ...d } = devices[device]
  const ctx = await browser.newContext({ ...d, locale })
  await ctx.addInitScript(([b, n, f]) => {
    localStorage.setItem('gattini.brokers', JSON.stringify([b]))
    if (!localStorage.getItem('gattini.name')) { localStorage.setItem('gattini.name', n); localStorage.setItem('gattini.fur', String(f)) }
  }, [srv.broker, name, fur])
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', e => page.errors.push(String(e)))
  await page.goto(srv.url + hash)
  return page
}
/** Risolve la griglia leggendo i colori a schermo, come farebbe una persona. */
export const solution = page => page.evaluate(() => {
  const cells = [...document.querySelectorAll('.cell')], n = Math.sqrt(cells.length), col = cells.map(c => c.style.background)
  const go = (r, used, prev, acc) => {
    if (r === n) return acc
    for (let c = 0; c < n; c++) {
      const k = col[r * n + c]
      if (acc.some(x => x % n === c) || used.includes(k) || Math.abs(c - prev) < 2) continue
      const z = go(r + 1, [...used, k], c, [...acc, r * n + c]); if (z) return z
    }
  }
  return go(0, [], -9, [])
})
export async function place(page, c) { const l = page.locator(`[data-c="${c}"]`); await l.tap(); await l.tap(); await page.waitForTimeout(60) }
export const ready = page => page.waitForFunction(() => document.querySelector('#board') && !document.querySelector('.veil') && !document.querySelector('.sheet'), null, { timeout: 20000 })

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] ?? 'test/out'; mkdirSync(dir, { recursive: true })
  const srv = await serve(), browser = await chromium.launch()
  const shot = (p, n) => p.screenshot({ path: `${dir}/${n}.png` })
  const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a)
  // Una stanza per modo di gioco, tutte insieme sullo stesso broker.
  const errs = (await Promise.all(['gara', 'conquista', 'dispetti', 'coop'].map(match))).flat()
  log('errori nella pagina:', errs.length, errs.slice(0, 3))
  await browser.close(); srv.close(); process.exit(errs.length ? 1 : 0)

 async function match(mode) {
  const A = await phone(browser, srv, 'Tommi', 0)
  await shot(A, '1-home')
  await A.click('[data-a=insieme]'); await A.click('[data-a=create]'); await A.waitForSelector('.net.on')
  const hash = '#' + A.url().split('#')[1]
  const B = await phone(browser, srv, 'Giulia', 2, hash), C = await phone(browser, srv, 'Mamma', 1, hash, 'iPhone SE')
  await shot(B, '2-invito')
  for (const p of [B, C]) await p.click('[data-a=join]')
  await A.waitForFunction(() => document.querySelectorAll('#who .who').length === 3)
  await A.fill('#stake', 'lava i piatti'); await A.locator('#stake').blur()
  {
    await A.click(`[data-v=${mode}]`); await A.click('[data-a=rounds][data-v="1"]')
    if (mode === 'gara') { await A.waitForTimeout(3200); await A.screenshot({ path: `${dir}/3-stanza.png`, fullPage: true }); await C.screenshot({ path: `${dir}/3-stanza-ospite.png`, fullPage: true }) }
    await A.waitForFunction(() => !document.querySelector('[data-a=start]').disabled)
    await A.click('[data-a=start]')
    await B.waitForSelector('.veil'); if (mode === 'gara') await shot(B, '4-conto')
    await Promise.all([A, B, C].map(ready))
    const sol = await solution(A)
    if (JSON.stringify(sol) !== JSON.stringify(await solution(C))) throw Error('griglie diverse')
    if (mode === 'gara' || mode === 'dispetti') {
      for (const c of sol.slice(0, 3)) await place(A, c)
      await place(B, sol[0])
      if (mode === 'dispetti') {
        await A.click('[data-a=aim]'); await shot(A, 'dispetti-mira'); await A.locator('.rival.aim', { hasText: 'Mamma' }).click()
        await C.waitForFunction(() => /Tommi ti ha/.test(document.querySelector('#note').textContent)); await shot(C, 'dispetti-colpita')
      }
      await A.click('[data-a=react] >> nth=0'); if (await A.locator('[data-a=mouse],[data-a=bulb],[data-a=cat]').count()) throw Error('aiuti in gara'); await A.waitForTimeout(400)
      await shot(A, mode + '-gioco'); await C.waitForTimeout(500); await shot(C, mode + '-piccolo')
      for (const c of sol.slice(3)) await place(A, c)
      await shot(A, mode + '-finito')
      for (const c of sol.slice(1)) await place(B, c)
      const wrong = [0, 1, 2, 3, 4, 5, 6, 7].filter(x => !sol.includes(x)).slice(0, 3)
      for (const c of wrong) await place(C, c)
    } else {
      await Promise.all([A, B, C].map(async (p, i) => { for (const c of sol.filter((_, k) => k % 3 === i).slice(0, 1)) await place(p, c) }))
      await place(C, sol.includes(0) ? 1 : 0); await C.waitForTimeout(300); await shot(C, mode + '-gioco')
      await A.waitForTimeout(400)
      for (const [k, c] of sol.entries()) if (k > 2) await place(A, c)
    }
    await Promise.all([A, B, C].map(p => p.waitForSelector('.sheet', { timeout: 15000 })))
    await A.waitForTimeout(400); await shot(A, mode + '-esito')
    await A.waitForSelector('[data-a=next]'); await A.click('[data-a=next]')
    await Promise.all([A, B, C].map(p => p.waitForSelector('#final h1', { timeout: 9000 }).catch(async e => { await shot(p, 'guasto'); console.log(p.errors.slice(0,3), (await p.textContent('#app')).slice(0,200)); throw e })))
    await shot(C, mode + '-finale')
    log(mode, '|', (await A.textContent('#final')).replace(/\s+/g, ' ').slice(0, 90))
    await A.click('[data-a=lobby]'); await B.waitForSelector('#who')
  }
  return [A, B, C].flatMap(p => p.errors)
 }
}
