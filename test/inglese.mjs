// Tutto il gioco in inglese: nessuna parola italiana rimasta, nessun testo fuori dallo schermo. Uso: node test/inglese.mjs [cartella foto]
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { serve } from './server.mjs'
import { phone, place, ready, solution } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2] ?? 'test/out'; mkdirSync(dir, { recursive: true })
const srv = await serve(), b = await chromium.launch()
const IT = /\b(il|lo|la|gli|le|un|una|di|del|della|che|chi|con|non|qui|sei|hai|ha|gatto|gatti|zona|zone|riga|colonna|punto|punti|livell\w+|pesciolin\w+|errore|errori|stanza|gioc\w+|sfida|gara|dispett\w+|vint\w+|tutti|insieme|prossimo|riprova|esci|tocca|tocco|metti|regole|tempo|finito|fuori|aspett\w+|collegat\w+|giusta|tosta|morbida|marrone|arancione|gialla|verde|ottanio|celeste|viola|rosa|aiutino|suoni|annulla|griglia)\b/gi
const bad = [], done = []
async function check(p, where) {
  await p.waitForTimeout(250)
  const r = await p.evaluate(() => {
    const t = [], out = []
    for (const e of document.querySelectorAll('body *')) {
      if (e.closest('.lingua') || ['SCRIPT', 'STYLE'].includes(e.tagName)) continue
      for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) t.push(n.textContent.trim())
      for (const a of ['aria-label', 'placeholder']) if (e.getAttribute(a)) t.push(e.getAttribute(a))
      const q = e.getBoundingClientRect(); if (e.matches('.g') && q.width && q.height < 8) out.push('gatto invisibile in ' + e.parentElement.className); if (q.width && !e.closest('svg,.walker,.fog,#toast,.bubble,.pad') && (q.right > innerWidth + 1 || q.left < -1)) out.push(e.className || e.tagName)
    }
    return { t, out, lang: document.documentElement.lang }
  })
  const it = r.t.filter(x => (x.match(IT) ?? []).length)
  if (it.length || r.out.length || r.lang !== 'en') bad.push([where, [...new Set(it)], [...new Set(r.out)], r.lang])
  done.push(where); await p.screenshot({ path: `${dir}/en-${where}.png` })
}
async function room(mode, small) {
  const A = await phone(b, srv, 'Tom', 0, '', small ? 'iPhone SE' : 'iPhone 13', 'en-US')
  await A.click('[data-a=insieme]'); await A.click('[data-a=create]'); await A.waitForSelector('.net.on')
  const B = await phone(b, srv, 'Julia', 2, '#' + A.url().split('#')[1], 'iPhone 13', 'en-GB')
  if (mode === 'gara') await check(B, 'invito')
  await B.click('[data-a=join]'); await A.waitForSelector('#who .who >> nth=1'); await A.fill('#stake', 'wash the dishes'); await A.locator('#stake').blur()
  await A.click(`[data-v=${mode}]`); await A.click('[data-a=rounds][data-v="1"]')
  if (mode === 'gara') { await A.waitForTimeout(400); await check(A, 'stanza'); await check(B, 'stanza-ospite') }
  await A.waitForFunction(() => !document.querySelector('[data-a=start]').disabled); await A.click('[data-a=start]'); await Promise.all([A, B].map(ready))
  const sol = await solution(A), n = sol.length, wrong = [...Array(n * n).keys()].filter(i => !sol.includes(i))
  await place(B, wrong[0]); await check(B, mode + '-errore'); if (mode === 'conquista') await B.waitForTimeout(5200)
  await A.click('[data-a=help]'); await check(A, mode + '-regole'); await A.click('.sheet [data-a=help]')
  if (await A.locator('[data-a=bulb]').count() !== (mode === 'coop' ? 1 : 0)) bad.push([mode, 'aiuti'])
  if (mode === 'coop') { for (let k = 0; k < 3; k++) { await A.click('[data-a=bulb]'); await A.waitForTimeout(100); await check(A, `${mode}-lampadina${k}`); if (k < 2) await A.click('[data-a=bulb]') } }
  if (mode === 'dispetti') { for (const c of sol.slice(0, 2)) await place(A, c); await check(A, 'dispetti-ricevuto'); await A.click('[data-a=aim]'); await check(A, 'dispetti-mira'); await A.locator('.rival.aim').click(); await check(B, 'dispetti-colpita'); await A.waitForTimeout(1) }
  if (mode === 'conquista' || mode === 'coop') { for (const c of sol.slice(0, 2)) await place(B, c); for (const c of sol.slice(2)) await place(A, c) }
  else { for (const c of sol) if (await A.locator(`[data-c="${c}"] .in`).count() === 0) await place(A, c); await check(A, mode + '-finito'); await check(B, mode + '-scadenza'); for (const c of sol) await place(B, c) }
  await Promise.all([A, B].map(p => p.waitForSelector('.sheet', { timeout: 15000 }))); await check(A, mode + '-esito'); await check(B, mode + '-esito-ospite')
  await A.click('[data-a=next]'); await Promise.all([A, B].map(p => p.waitForSelector('#final h1'))); await check(A, mode + '-finale'); await check(B, mode + '-finale-ospite')
  return [...A.errors, ...B.errors]
}
async function alone() {
  const p = await phone(b, srv, 'Tom', 0, '', 'iPhone SE', 'en-US'); await check(p, 'inizio')
  await p.click('[data-a=solo]'); await ready(p); const sol = await solution(p); for (const c of sol) await place(p, c)
  await p.waitForSelector('.sheet'); await check(p, 'solo-esito'); await p.click('[data-a=level]'); await ready(p)
  const fish = await p.locator('#fishes span').count(); if (fish !== 4) bad.push(['pesciolino in premio', fish])
  const s2 = await solution(p), wrong = [...Array(49).keys()].filter(i => !s2.includes(i)); for (const c of wrong.slice(0, 4)) await place(p, c)
  await p.waitForSelector('.sheet'); await check(p, 'solo-perso'); await p.click('[data-a=retry]'); await p.click('[data-a=leave]')
  await p.click('[data-a=daily]'); await ready(p); await check(p, 'giorno'); for (const c of await solution(p)) await place(p, c)
  await p.waitForSelector('.sheet'); await check(p, 'giorno-esito'); await p.click('.sheet [data-a=leave]')
  await p.click('[data-a=chart]'); await p.waitForSelector('.posto'); await check(p, 'classifica'); await p.click('[data-a=home]')
  await p.click('[data-a=insieme]'); await p.click('[data-a=timed]'); await p.waitForSelector('.net.on'); await check(p, 'tempo-stanza'); await p.click('[data-a=start]'); await ready(p); for (const c of await solution(p)) await place(p, c); await check(p, 'tempo-punti'); await ready(p); await p.click('[data-a=help]'); await check(p, 'tempo-regole'); p.on('dialog', d => d.accept()); await p.waitForTimeout(500); await p.click('[data-a=close]'); await p.waitForSelector('#final h1'); await check(p, 'tempo-finale'); await p.click('[data-a=leave]')
  for (const v of ['insieme', 'regole', 'opzioni']) { await p.click(`[data-a=${v}]`); await check(p, v); if (v !== 'opzioni') await p.click('[data-a=home]') }
  await p.click('[data-a=lang][data-v=it]'); await p.waitForFunction(() => document.documentElement.lang === 'it')
  const h = await p.textContent('h1'); if (h !== 'Gattini in fila') bad.push(['cambio lingua', h])
  await p.reload(); if (await p.evaluate(() => document.documentElement.lang) !== 'it') bad.push(['lingua non ricordata'])
  return p.errors
}
const errs = (await Promise.all([alone(), room('gara', true), room('conquista'), room('dispetti', true), room('coop')])).flat()
console.log(`${done.length} schermate in inglese, problemi: ${bad.length}, errori di pagina: ${errs.length}`)
for (const x of bad) console.log(JSON.stringify(x)); if (errs.length) console.log(errs.slice(0, 3))
process.exit(bad.length || errs.length ? 1 : 0)
