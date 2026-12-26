// Rigenera i disegni in src/disegni a partire da matita.js. Serve solo se si cambia la grafica: node grafica/genera.mjs (richiede playwright e Python con Pillow).
import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path'
const { chromium } = createRequire(import.meta.url)('playwright'), qui = import.meta.dirname, out = join(qui, '../src/disegni'), tmp = mkdtempSync(join(tmpdir(), 'gattini-'))
const b = await chromium.launch(), g = await b.newPage(); await g.setContent('<body>'); await g.addScriptTag({ path: join(qui, 'matita.js') })
const art = await g.evaluate(() => {
  const G = {}, FIG = {}; for (const f of [0, 1, 2, 3, 4, 5]) for (const m of ['ok', 'felice', 'ko']) { G[f + m] = M.face(f, m); FIG[f + m] = M.figure(f, m) }
  const P = (d, c, o = 1) => `<path d="${d}" fill="${c}" opacity="${o}"/>`, rect = (x, y, w, h) => `M${x} ${y}L${x + w} ${y}L${x + w} ${y + h}L${x} ${y + h}Z`
  // Fondale: notte azzurra sui tetti, pochi colori vicini fra loro, disegno a china sopra la tempera.
  M.seed(42); const base = [], sh = [], L = [], T = [], far = []
  // città lontana, solo linea chiara
  let x = -4, d = 'M-4 575'; const hs = [34, 18, 44, 26, 52, 20, 38, 60, 24, 42, 30, 50, 22, 40]
  hs.forEach((h, i) => { const w = 24 + i * 7 % 13, t = 575 - h; d += `L${x} ${t}L${x + w * .5} ${t - (i % 3 ? 10 : 0)}L${x + w} ${t}`; far.push(`M${x + 4} ${t - 2}V${t - 14}H${x + 10}V${t - 4}`, `M${x + w} ${t}V${t + 40}`, `M${x + 7} ${t + 12}H${x + 12}V${t + 20}H${x + 7}Z`, `M${x + 16} ${t + 14}H${x + 20}V${t + 22}H${x + 16}Z`); x += w }); far.push(d + 'V575')
  base.push(P(d + 'V700H-4Z', '#8b93b8'))
  // tegole su una falda: righe parallele con giunti sfalsati e bordi smangiati
  const tiles = (o, u, v, n, m, id, c1, c2) => { const q = (i, j) => [o[0] + u[0] * i + v[0] * j, o[1] + u[1] * i + v[1] * j], f = a => a.map(k => k.toFixed(1)).join(' ')
    base.push(P(`M${f(q(0, 0))}L${f(q(n, 0))}L${f(q(n, m))}L${f(q(0, m))}Z`, c1))
    for (let j = 0; j <= m; j++) { L.push(`M${f(q(0, j))}L${f(q(n * .5, j + .05))}L${f(q(n, j))}`); if (j < m) for (let i = 0; i <= n; i++) { const k = i + j % 2 * .5, z = (i * 7 + j * 5) % 11; if (k > n) continue; T.push(`M${f(q(k, j))}L${f(q(k + .03, j + 1))}`); if (z < 3 && k + 1 <= n) sh.push(P(`M${f(q(k, j))}L${f(q(k + 1, j))}L${f(q(k + 1, j + 1))}L${f(q(k, j + 1))}Z`, z ? c2 : '#b0b1d0', .55)); if (z === 5) T.push(`M${f(q(k + .2, j + .8))}L${f(q(k + .7, j + .82))}`) } } }
  tiles([212, 700], [27, -34], [30, 26], 9, 8, 'a', '#8584ae', '#6d6b98')
  tiles([-70, 640], [30, 5], [-7, 27], 8, 9, 'b', '#7a79a6', '#63618f')
  // comignolo di mattoni con cappello e tubi
  const chim = (cx, cy, w, h) => { base.push(P(rect(cx, cy, w, h), '#7f7cab'), P(rect(cx + w * .6, cy, w * .4, h), '#56547f'), P(rect(cx - 8, cy - 15, w + 16, 16), '#9f9dc4'), P(rect(cx + 8, cy - 48, 13, 34), '#5d5a86'), P(rect(cx + 29, cy - 38, 13, 24), '#6a6794'), P(`M${cx + 1} ${cy - 48}L${cx + 14} ${cy - 62}L${cx + 28} ${cy - 48}Z`, '#8d8bb6'))
    L.push(`M${cx} ${cy}V${cy + h}`, `M${cx + w} ${cy}V${cy + h}`, `M${cx - 8} ${cy - 15}H${cx + w + 8}V${cy}H${cx - 8}Z`, `M${cx - 8} ${cy - 10}H${cx + w + 8}`, `M${cx + 8} ${cy - 15}V${cy - 48}M${cx + 21} ${cy - 48}V${cy - 15}`.split('M').slice(1).map(k => 'M' + k)[0], `M${cx + 21} ${cy - 48}V${cy - 15}`, `M${cx + 1} ${cy - 48}L${cx + 14} ${cy - 62}L${cx + 28} ${cy - 48}Z`, `M${cx + 29} ${cy - 15}V${cy - 38}H${cx + 42}V${cy - 15}`)
    for (let r = 0; r * 13 < h; r++) { T.push(`M${cx} ${cy + r * 13}H${cx + w}`); for (let k = r % 2 * 11 + 8; k < w; k += 22) T.push(`M${cx + k} ${cy + r * 13}V${cy + r * 13 + 13}`) } }
  chim(150, 668, 84, 200)
  const scr = []; for (let i = 0; i < 22; i++) { const a = rndP(i) * 380, c = 150 + rndP(i + 40) * 330; scr.push(`M${a} ${c}H${a + 10 + rndP(i + 9) * 26}`) }
  function rndP(i) { const k = Math.sin(i * 127.1 + 3) * 43758.5; return k - Math.floor(k) }
  const bg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 390 844" preserveAspectRatio="xMidYMax slice"><defs>${M.DEF}<linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5f6f98"/><stop offset=".45" stop-color="#7f90b5"/><stop offset=".7" stop-color="#a3aac6"/></linearGradient><filter id="vel" x="-3%" y="-3%" width="106%" height="106%"><feTurbulence type="fractalNoise" baseFrequency=".04" numOctaves="3" seed="8" result="a"/><feDisplacementMap in="SourceGraphic" in2="a" scale="5" xChannelSelector="R" yChannelSelector="G" result="d"/><feTurbulence type="fractalNoise" baseFrequency=".02 .03" numOctaves="4" seed="3" result="b"/><feColorMatrix in="b" values="0 0 0 0 .2  0 0 0 0 .2  0 0 0 0 .4  0 0 0 1.300 -.58" result="c"/><feComposite in="c" in2="d" operator="in" result="e"/><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" seed="6" result="g"/><feColorMatrix in="g" values="0 0 0 0 .95  0 0 0 0 .95  0 0 0 0 1  0 0 0 .5 -.2" result="i"/><feComposite in="i" in2="d" operator="in" result="l"/><feMerge><feMergeNode in="d"/><feMergeNode in="e"/><feMergeNode in="l"/></feMerge></filter></defs><g filter="url(#vel)"><rect x="-9" y="-9" width="410" height="862" fill="url(#cielo)"/>${P(M.el(318, 92, 40, 40), '#ecdcae')}${base.join('')}${sh.join('')}</g><g fill="#4d5480" opacity=".7">${M.ink(far, 1, 0)}</g><g filter="url(#mat)" fill="#1f1b2b">${M.ink(L, 1.7, .5)}${M.ink(T, 1.100, .3)}</g></svg>`
  // Quattro bordi diversi, così le caselle non sembrano timbrate.
  const edge = [1, 2, 3, 4].map(s => { M.seed(s * 97); return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><g fill="#2c2226" opacity=".8">${M.ink(['M7 4C24 3 40 4 54 5', 'M56 6C57 22 56 40 55 54', 'M54 56C38 57 20 56 6 55', 'M4 54C3 38 4 20 5 6'], 1.3, .4)}</g></svg>` })
  M.seed(9); const btn = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 52" preserveAspectRatio="none"><g fill="#2c2226">${M.ink(['M10 3C120 1 240 5 350 2', 'M355 6C358 20 357 34 354 46', 'M350 49C240 51 120 47 9 50', 'M5 47C2 32 3 18 6 5'], 1.2, .4)}</g></svg>`
  const round = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60"><g fill="#2c2226">${M.ink([M.el(30, 30, 27, 27)], 1.6, .6)}</g></svg>`
  const board = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 380" preserveAspectRatio="none"><g fill="#2c2226">${M.ink(['M8 4C120 2 260 5 372 3', 'M376 8C378 120 375 260 377 372', 'M372 377C260 375 120 379 8 376', 'M4 372C2 260 6 120 3 8'], 1.7, .6)}</g></svg>`
  return { G, FIG, bg, edge, btn, round, board }
})
art.edge.forEach((s, i) => writeFileSync(join(out, `casella${i + 1}.svg`), s)); for (const k of ['btn', 'round', 'board']) writeFileSync(join(out, k + '.svg'), art[k])
const foto = async (nome, svg, w, h, scala = 1, sfondo = 'transparent') => {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scala })
  await p.setContent(`<style>*{margin:0}body{background:${sfondo}}svg{display:block;width:${w}px;height:${h}px}</style>${svg}`)
  await p.screenshot({ path: join(tmp, nome + '.png'), omitBackground: true }); await p.close()
}
for (const k in art.G) { await foto('faccia-' + k, art.G[k], 216, 193); await foto('figura-' + k, art.FIG[k], 360, 366) }
await foto('fondo', art.bg, 390, 844, 1.6)
await foto('icona', `<div style="padding:46px 16px 0">${art.G['0ok'].replace('<svg ', '<svg style="width:480px;height:430px" ')}</div>`, 512, 512, 1, '#7f90b5')
await b.close()
execFileSync('python3', ['-c', `
import sys, glob, os
from PIL import Image
t, o = sys.argv[1:]
for f in glob.glob(t + '/*.png'):
    n = os.path.basename(f)[:-4]; m = Image.open(f)
    if n == 'icona': m.convert('RGB').save(o + '/../../public/icona.png', optimize=True)
    elif n == 'fondo': m.convert('RGB').save(o + '/fondo.webp', quality=62, method=6)
    else: m.save(o + '/' + n + '.webp', quality=82, method=6)
`, tmp, out], { stdio: 'inherit' })
