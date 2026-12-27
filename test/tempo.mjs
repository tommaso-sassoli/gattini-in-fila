// Sfida a tempo e classifica pubblica, su telefoni simulati. Uso: node test/tempo.mjs [cartella foto]
import { createRequire } from 'node:module'
import { serve } from './server.mjs'
import { phone, ready, solution, place } from './phones.mjs'
const { chromium } = createRequire(import.meta.url)('playwright')
const dir = process.argv[2], s = await serve(), b = await chromium.launch(), out = {}, foto = (p, n) => dir && p.screenshot({ path: `${dir}/${n}.png` })
const griglia = p => p.evaluate(() => [...document.querySelectorAll('.cell')].map(c => c.style.background).join())
const risolvi = async (p, sbaglia) => { const x = await solution(p), g = await griglia(p); if (sbaglia) await place(p, [...Array(x.length ** 2).keys()].find(i => !x.includes(i))); for (const c of x) await place(p, c); await foto(p, 'tempo-punti'); await p.waitForFunction(n => /Griglia/.test(document.querySelector('#round')?.textContent) && document.querySelector('#round b').textContent === String(n), x.n ?? await p.evaluate(() => +document.querySelector('#round b').textContent + 1)); await ready(p); return g }
const A = await phone(b, s, 'Tommi', 0)
await A.tap('[data-a=insieme]'); await A.tap('[data-a=timed]'); await A.waitForSelector('.net.on'); await A.tap('[data-a=diff][data-v=morbida]')
await A.fill('#durn', '2'); await A.selectOption('#duru', '60'); await A.locator('#duru').blur(); await A.waitForTimeout(400); out['durata a scelta: 2 ore'] = await A.inputValue('#durn') === '2' && await A.locator('#mins [aria-checked=true]').count() === 0
await A.tap('[data-a=mins][data-v="1440"]'); await A.waitForTimeout(300); out['24 ore'] = await A.locator('#mins [aria-checked=true]').textContent() === '24 ore'
await A.locator('#minsbox').scrollIntoViewIfNeeded(); await foto(A, 'tempo-stanza')
const code = A.url().split('#')[1]
await A.tap('[data-a=start]'); await ready(A); const g1 = await risolvi(A), g2 = await griglia(A); out['griglia dopo griglia'] = g1 !== g2
A.on('dialog', d => d.accept()); await A.tap('[data-a=leave]'); await A.waitForSelector('.menu'); out['dalla schermata iniziale si vede quanto resta'] = /restano 23h/.test(await A.textContent('[data-a=join]')); await foto(A, 'tempo-casa')
await A.context().setOffline(true); await A.goto('about:blank').catch(() => {}); A.errors.length = 0   // la pagina vuota non ha localStorage
// Giulia entra quando chi ha creato è spento.
const G = await phone(b, s, 'Giulia', 2); await G.tap('[data-a=insieme]'); await G.fill('#roomcode', code); await ready(G)
out['si entra anche se chi ha creato non c\'è'] = await griglia(G) === g1; out['si vedono i suoi punti'] = /Tommi\s*9 punti/.test(await G.textContent('#rivals'))
await risolvi(G, true); out['un errore: niente premio'] = /Tu\s*6 punti/.test(await G.textContent('#rivals')); out['stessa seconda griglia'] = await griglia(G) === g2
await foto(G, 'tempo-partita'); await risolvi(G); out['sorpasso'] = /^\s*Tu\s*16 punti/.test(await G.textContent('#rivals'))
// Tommi si ricollega, chiude la sfida.
await A.context().setOffline(false); await A.goto(s.url); await A.tap('[data-a=join]'); await ready(A); await A.waitForFunction(() => /Giulia\s*16 punti/.test(document.querySelector('#rivals').textContent)); out['chi torna trova punti e griglia'] = /Tu\s*9 punti/.test(await A.textContent('#rivals')) && await griglia(A) === g2
await A.waitForTimeout(3000); await A.tap('[data-a=help]'); await A.tap('[data-a=close]'); await Promise.all([A, G].map(p => p.waitForSelector('#final h1'))); out['finale uguale'] = /Ha vinto Giulia/.test(await A.textContent('#final h1')) && /Hai vinto tu/.test(await G.textContent('#final h1')); await G.waitForTimeout(300); await foto(G, 'tempo-finale')
// Classifica pubblica: chi non ha mai giocato con loro li vede.
await Promise.all([A, G].map(p => p.tap('[data-a=leave]')))
const Z = await phone(b, s, 'Zia', 4); await Z.tap('[data-a=chart]'); await Z.waitForSelector('.posto >> nth=1'); const righe = p => p.locator('#ranks .posto').allTextContents()
let r = await righe(Z); out['classifica pubblica in ordine'] = /^1Giulia.*2 griglie, 1 senza errori16$/.test(r[0]) && /^2Tommi.*1 griglia, 1 senza errori9$/.test(r[1]) && r.length === 2
await G.tap('[data-a=chart]'); await G.waitForSelector('.posto >> nth=1'); await G.waitForTimeout(300); await foto(G, 'classifica'); out['la propria riga è segnata'] = /Giulia \(tu\)/.test(await G.textContent('.posto.io'))
await G.tap('[data-a=span][data-v="168"]'); out['7 giorni'] = (await righe(G)).length === 2
await A.tap('[data-a=chart]'); await A.waitForSelector('.posto'); await A.tap('[data-a=visible]'); await Z.waitForFunction(() => document.querySelectorAll('#ranks .posto').length === 1); out['chi si toglie sparisce per tutti'] = true
await Z.waitForTimeout(5500); await Z.reload(); await Z.tap('[data-a=chart]'); await Z.waitForSelector('.posto'); await Z.waitForTimeout(1500); r = await righe(Z); out['e non ritorna'] = r.length === 1 && /Giulia/.test(r[0])
await A.tap('[data-a=visible]'); await Z.waitForSelector('.posto >> nth=1'); out['e può tornare'] = true
await G.tap('[data-a=home]'); await G.tap('[data-a=solo]'); await ready(G); for (const c of await solution(G)) await place(G, c); await G.waitForSelector('.sheet'); await foto(G, 'solo-punti'); await Z.waitForFunction(() => /3 griglie/.test(document.querySelector('.posto').textContent)); out['anche da soli si sale'] = /\+10 punti/.test(await G.textContent('.sheet'))
await G.reload(); await G.tap('[data-a=solo]'); await G.waitForSelector('.board'); await G.waitForTimeout(800); r = await righe(Z); out['ricaricando non si conta due volte'] = /3 griglie/.test(r[0])
const errs = [A, G, Z].flatMap(p => p.errors); out['nessun errore di pagina'] = !errs.length
for (const [n, v] of Object.entries(out)) console.log(v ? 'ok ' : 'NO ', n); if (errs.length) console.log(errs); if (Object.values(out).includes(false)) console.log(r)
process.exit(Object.values(out).every(Boolean) ? 0 : 1)
