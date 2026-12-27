// Entrare nella stanza con il codice. Uso: node test/codice.mjs [cartella foto]
import { createRequire } from 'node:module'
import { serve } from './server.mjs'
import { phone, ready } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2], s = await serve(), b = await chromium.launch(), out = {}
const A = await phone(b, s, 'Tommi', 0), nomi = p => p.locator('#who .who').count()
await A.tap('[data-a=insieme]'); await A.tap('[data-a=create]'); await A.waitForSelector('.net.on')
const code = (await A.textContent('.stanza b')).trim(); out['codice di 6 caratteri, uguale nel link'] = /^[A-HJKMNP-TW-Z2-9]{3} [A-HJKMNP-TW-Z2-9]{3}$/.test(code) && A.url().endsWith('#' + code.replace(' ', ''))
const enter = async (name, fur, text) => { const p = await phone(b, s, name, fur); await p.tap('[data-a=insieme]'); await p.locator('#roomcode').pressSequentially(text); return p }
const G = await enter('Giulia', 2, code.toLowerCase()); await G.waitForSelector('#who .who >> nth=1'); out['scritto minuscolo e con lo spazio: entra da solo'] = true
out['anche chi entra vede il codice'] = (await G.textContent('.stanza b')).trim() === code
const M = await phone(b, s, 'Mamma', 3); await M.tap('[data-a=insieme]'); await M.fill('#roomcode', `Tommi ti sfida! ${A.url()}`); await A.waitForSelector('#who .who >> nth=2'); out['link incollato nel campo: entra'] = true
if (dir) await A.screenshot({ path: dir + '/codice-stanza.png' })
const X = await enter('Zia', 4, 'O01'); await X.tap('[data-a=entercode]'); await X.waitForSelector('#toast.on'); out['codice sbagliato: lo spiega e resta lì'] = /6 caratteri/.test(await X.textContent('#toast')) && await X.locator('#roomcode').isVisible()
if (dir) await X.screenshot({ path: dir + '/codice-casa.png' })
await X.fill('#roomcode', 'ZZZ999'); await X.waitForFunction(() => /ZZZ 999.*controlla/.test(document.querySelector('#waitmsg')?.textContent)); out['stanza inesistente: dice di controllare'] = await nomi(A) === 3
const N = await phone(b, s, '', 1); await N.tap('[data-a=avanti]'); out['senza nome lo chiede prima'] = await N.locator('#name').evaluate(e => e === document.activeElement); await N.fill('#name', 'Nonna'); await N.tap('[data-a=avanti]'); if (dir) await N.screenshot({ path: dir + '/menu-prima.png' }); await N.tap('[data-a=insieme]'); if (dir) await N.screenshot({ path: dir + '/menu-insieme.png' }); await N.fill('#roomcode', code); await A.waitForSelector('#who .who >> nth=3'); out['poi entra'] = true
await A.waitForFunction(() => !document.querySelector('[data-a=start]').disabled); await A.tap('[data-a=start]'); await Promise.all([A, G].map(ready)); out['la partita parte per tutti'] = await A.locator('.cell').count() === await G.locator('.cell').count()
await G.reload(); await ready(G); out['ricaricando si rientra'] = true
const old = await phone(b, s, 'Vecchia', 5, '#abcdefghijklmnopqrstuA'); await old.tap('[data-a=join]'); await old.waitForSelector('.net.on'); out['i vecchi link valgono ancora'] = true
const errs = [A, G, M, X, N, old].flatMap(p => p.errors); out['nessun errore di pagina'] = !errs.length
for (const [n, v] of Object.entries(out)) console.log(v ? 'ok ' : 'NO ', n); if (errs.length) console.log(errs)
process.exit(Object.values(out).every(Boolean) ? 0 : 1)
