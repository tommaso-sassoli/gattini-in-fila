// Tratto a matita "fotocopiata": spessore irregolare, linee che scappano, doppio segno di bozzetto. Gira nel browser.
const NS = 'http://www.w3.org/2000/svg', probe = document.createElementNS(NS, 'path')
let sd = 1; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647
const noise = n => { const a = Array.from({ length: n + 3 }, () => rnd() * 2 - 1); return t => { const x = t * n, i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return a[i] * (1 - s) + a[i + 1] * s } }
function stroke(d, w, wob, a = 0, b = 1, over = 3) {
  probe.setAttribute('d', d); const len = probe.getTotalLength(), L = len * (b - a), n = Math.max(4, Math.round(L / 3)), nx = noise(Math.ceil(L / 16) + 1), ny = noise(Math.ceil(L / 16) + 1), nw = noise(Math.ceil(L / 11) + 1), l = [], r = []
  for (let i = 0; i <= n; i++) {
    const t = i / n, s = len * a - over + (L + 2 * over) * t, c = Math.min(len, Math.max(0, s)), p = probe.getPointAtLength(c), q = probe.getPointAtLength(Math.min(len, c + 1)), o = probe.getPointAtLength(Math.max(0, c - 1)), dx = q.x - o.x, dy = q.y - o.y, m = Math.hypot(dx, dy) || 1, e = s - c
    const x = p.x + dx / m * e + nx(t) * wob, y = p.y + dy / m * e + ny(t) * wob, h = w * (.22 + .78 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, t))), .55)) * (.8 + .45 * nw(t)) / 2
    l.push(`${(x - dy / m * h).toFixed(1)} ${(y + dx / m * h).toFixed(1)}`); r.unshift(`${(x + dy / m * h).toFixed(1)} ${(y - dx / m * h).toFixed(1)}`)
  }
  return `<path d="M${l.join('L')}L${r.join('L')}Z"/>`
}
const ink = (list, w = 2.4, ghost = 1) => list.map(d => { let s = stroke(d, w, .35); if (ghost && rnd() < .62) { const a = rnd() * .35; s += `<g opacity=".5">${stroke(d, w * .5, 2.4 * ghost, a, Math.min(1, a + .35 + rnd() * .4), 6)}</g>` } return s }).join('')
const el = (x, y, rx, ry) => `M${x - rx} ${y}C${x - rx} ${y - ry * 1.33} ${x + rx} ${y - ry * 1.33} ${x + rx} ${y}C${x + rx} ${y + ry * 1.33} ${x - rx} ${y + ry * 1.33} ${x - rx} ${y}Z`
const DEF = `<filter id="mat" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="4" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -4 3.6" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter>`


// Studiato sui fotogrammi: testa di tre quarti larga e bassa, fronte liscia, occhi piccoli distanti di un solo colore, naso grande su musetto tondo, inchiostro sottile, colore piatto.
// pelo: base, segno, petto, occhi, tipo, naso, interno orecchie
const FUR = [
  ['#c47a35', '#93521f', '#e6c793', '#a9c17a', 't', '#5a2a26', '#8d4c40'],
  ['#8b8e95', '#62666f', '#d9d8d0', '#dcb95a', 't', '#4a2f38', '#a77f80'],
  ['#dccbaa', '#6b4d40', '#eee3cb', '#6fa9cc', 'm', '#3f2a29', '#8f6458'],
  ['#ece6d8', '#c07a3d', '#faf6ea', '#8fb488', 'c', '#b5605c', '#dba9a0'],
  ['#47444c', '#2f2d35', '#a9a5a8', '#d9c45f', 'n', '#2a1c24', '#7a4c50'],
  ['#a897b3', '#7f6e8c', '#ddd3dc', '#7cbcb0', 'n', '#5b3547', '#c39aa6']]
const INK = '#1f191b'
const EAR = {
  su: { l: 'M58 74C46 62 39 46 40 31C41 24 47 23 53 25C67 29 80 36 88 45', li: 'M60 69C51 58 46 46 47 34C59 36 71 42 79 50C70 54 64 60 60 69Z', lh: ['M52 38C57 44 62 49 67 52', 'M50 45C54 51 58 56 62 59', 'M60 39C64 43 68 46 72 48'], r: 'M144 41C151 31 161 22 172 18C178 16 182 19 183 24C185 39 182 55 175 68', ri: 'M152 45C158 36 166 29 176 25C178 38 176 50 171 61C167 53 160 48 152 45Z', rh: ['M174 32C170 39 167 43 163 47', 'M176 40C174 46 171 51 168 54'] },
  giu: { l: 'M57 86C40 90 20 88 8 77C4 73 5 69 10 66C28 55 54 48 80 50', li: 'M54 80C40 83 25 81 14 74C28 65 46 59 63 58C58 64 55 72 54 80Z', lh: ['M22 73C32 73 42 71 50 68', 'M30 78C38 78 45 77 52 74'], r: 'M150 45C170 41 196 46 214 58C218 61 218 65 214 68C202 78 188 81 177 79', ri: 'M163 50C179 49 196 54 208 63C198 71 188 74 178 73C176 64 171 56 163 50Z', rh: ['M200 63C190 63 182 62 175 60', 'M194 69C187 69 182 68 178 67'] } }
const SKULL = 'C98 36 130 32 150 45'
const CHEEKR = 'C179 78 184 88 198 96C191 99 187 100 184 101C188 107 191 111 197 116C187 118 179 121 173 127C164 139 148 148 128 149'
const CHEEKL = 'C104 150 80 143 66 129C56 130 45 129 33 125C41 121 46 118 49 114C40 113 32 110 24 104C38 101 48 93 54 78'
const HEAD = `M58 74C46 62 39 46 40 31C41 24 47 23 53 25C67 29 80 36 88 45${SKULL}C151 31 161 22 172 18C178 16 182 19 183 24C185 39 182 55 175 68${CHEEKR}${CHEEKL}Z`
const HEADKO = `M57 86C40 90 20 88 8 77C4 73 5 69 10 66C28 55 54 48 80 50C98 40 130 36 150 45C170 41 196 46 214 58C218 61 218 65 214 68C202 78 188 81 177 79${CHEEKR.replace('C179 78 184', 'C180 84 186')}${CHEEKL}Z`
function head(f, mood) {
  const [b, s, m, ir, k, nz, inn] = FUR[f], ko = mood === 'ko', E = ko ? EAR.giu : EAR.su, H = ko ? HEADKO : HEAD, id = `h${f}${mood}`, P = (d, c, o = 1) => `<path d="${d}" fill="${c}" opacity="${o}"/>`
  let c = ''
  if (k === 't') c += P('M107 30C108 42 110 50 113 58C117 50 119 42 119 30ZM92 34C95 44 98 50 103 55C103 46 102 40 101 30ZM126 30C125 42 124 48 123 55C129 50 133 42 135 32Z', s) + P('M20 100C36 101 48 103 57 108C46 109 34 110 24 108ZM30 121C42 117 52 116 60 118C54 123 44 127 34 128ZM202 94C192 95 184 97 179 101C185 104 192 105 200 103ZM200 114C190 111 182 111 176 113C181 118 188 121 196 120Z', s)
  if (k === 'm') c += P(ko ? 'M0 40H74C66 58 60 74 54 92H0ZM230 40H156C168 52 174 66 178 84H230Z' : 'M30 6H64L88 45C74 50 63 60 57 78L30 80ZM190 0H160L146 42C158 47 168 56 175 70L196 74Z', s) + P('M118 88C130 78 148 82 153 96C158 112 152 132 134 136C114 138 100 126 101 110C102 100 110 94 118 88Z', s, .85)
  if (k === 'c') c += P('M0 0H92C104 40 108 58 96 74C84 88 66 92 40 90L0 100Z', s) + P('M220 0H142C140 30 146 46 160 54C168 60 174 66 178 76L220 78Z', '#5c4a42')
  if (f === 1) c += P('M116 100C128 92 146 94 151 106C156 122 146 146 126 152C106 152 98 138 102 120C104 110 108 104 116 100Z', m)
  if (f === 4) c += ''
  const inner = P(E.li, inn) + P(E.ri, inn)
  const lines = [], thick = []
  let eyes = ''
  // occhi: ovale pieno di un colore, pupilla in alto verso lo sguardo, palpebra spessa
  if (mood === 'felice') thick.push('M80 92C85 81 98 80 104 90', 'M142 88C146 79 157 78 161 86')
  else {
    const eye = (x, y, rx, ry, px, py, a) => `<g transform="rotate(${a} ${x} ${y})">` + P(el(x, y, rx, ry), ko ? '#ece8d6' : ir) + P(ko ? el(x + px * .4, y + 1, 2.6, 3.6) : el(x + px, y + py, rx * .52, ry * .56), INK) + (ko ? '' : P(el(x + px + 1.6, y + py - 3, 1.3, 1.7), '#fff')) + '</g>'
    eyes = ko ? eye(93, 86, 11, 14.5, 3, 0, 4) + eye(151, 83, 9.500, 13.500, 2, 0, -4) : eye(93, 87, 10.800, 13.800, 2.600, -1.500, 8) + eye(151, 83, 9, 13, 1.500, -1.500, -6)
    if (ko) lines.push(el(93, 86, 11, 14.5), el(151, 83, 9.500, 13.500)); else { thick.push('M80 87C81 76 88 72 95 73C101 75 104 81 104 87', 'M142 83C143 73 148 69 153 70C158 71 160 77 160 83'); lines.push('M84 95C88 101 96 102 101 96', 'M145 92C148 97 154 97 158 92', 'M83 82L77 78', 'M86 78L81 73', 'M158 78L163 73') }
  }
  const brow = ko ? ['M76 70C80 63 87 60 95 61', 'M148 58C155 57 162 60 166 66'] : mood === 'felice' ? ['M78 68C83 60 92 58 100 62', 'M144 60C149 55 157 55 162 60'] : ['M78 69C82 62 90 59 98 62', 'M145 61C149 57 156 56 161 60']
  // muso
  const mz = f === 4 || k === 'm' ? '#00000000' : m
  let mouth = '', ml
  if (mood === 'felice') { mouth = P('M112 121C120 126 134 127 144 120C146 132 140 143 130 144C120 144 113 134 112 121Z', '#6d2a33') + P('M118 136C123 131 134 131 139 136C135 143 123 144 118 136Z', '#d0808a'); ml = ['M131 109V117', 'M107 119C113 124 123 124 131 117C137 123 145 122 150 116', 'M112 122C113 135 120 144 130 144C140 143 146 133 144 121'] }
  else if (ko) { mouth = P('M126 122C129 118 136 118 139 122C141 129 137 134 132 134C127 134 124 128 126 122Z', '#6d2a33'); ml = ['M131 109V117', 'M126 122C129 118 136 118 139 122C141 129 137 134 132 134C127 134 124 128 126 122Z'] }
  else ml = ['M131 109V116', 'M113 118C117 125 127 124 131 116C136 123 144 122 148 115', 'M123 131C128 134 134 134 138 131']
  const muz = ['M113 98C107 103 106 111 110 117', 'M147 95C153 100 154 108 150 114']
  const whisk = ['M106 106C92 101 78 101 64 106', 'M106 111C93 110 80 114 68 121', 'M109 117C99 120 90 127 83 135', 'M155 103C164 97 175 95 186 96', 'M155 108C165 106 175 108 185 113', 'M152 113C160 116 167 122 172 130']
  const dots = [[116, 109], [119, 114], [114, 114], [143, 107], [146, 111], [141, 112]].map(([x, y]) => P(el(x, y, .9, .9), INK)).join('')
  const nose = 'M119 97C123 92 137 91 142 95C144 100 137 109 131 110C125 109 118 103 119 97Z'
  const out = [E.l, E.r, ko ? 'M80 50C98 40 130 36 150 45' : 'M86 45C98 36 130 32 146 42', 'M175 68C179 78 184 88 198 96', 'M198 96C191 99 187 100 183 101C188 107 191 111 197 116', 'M197 116C187 118 179 121 173 127C164 139 148 148 128 149', 'M130 149C104 150 80 143 66 129', 'M67 129C56 130 45 129 33 125C41 121 46 118 50 114', 'M50 114C40 113 32 110 24 104C38 101 48 93 54 78']
  const hair = ['M104 39C108 33 114 30 122 30', 'M110 38C115 34 121 33 128 35', 'M98 41C100 37 104 34 108 32', 'M29 109L40 117', 'M40 131C46 134 52 134 58 133', 'M187 94L199 101', 'M185 120L193 122', ...(ko ? ['M100 40L96 28', 'M112 38L112 25', 'M124 37L129 26'] : [])]
  sd = 11 + f * 7 + mood.length
  const wl = f === 4 ? '#0f0c0e' : INK, I = (l, w, g = 0, col = INK) => `<g fill="${col}">${ink(l, w, g)}</g>`
  return `<clipPath id="${id}"><path d="${H}"/></clipPath>${P(H, b)}<g clip-path="url(#${id})">${c}</g>${inner}${mz.length < 8 && f !== 0 ? '' : ''}${eyes}${mouth}${P(nose, nz)}${P('M124 96C127 94 132 94 135 95C133 98 127 99 124 96Z', '#fff', .28)}${dots}
  <g filter="url(#mat)">${I(out, 2.5, .35, wl)}${I(hair, 1.3, 0, wl)}${I([...E.lh, ...E.rh], 1.2, 0)}${I(muz, 1.3)}${I(whisk, 1.150, 0, f === 4 ? '#8d878c' : INK)}${I(ml, 1.7)}${I([nose], 1.300)}${I(lines, 1.300)}${I(thick, 3)}${I(brow, 3.4, 0, wl)}</g>` + acc(f, ko)
}
function acc(f, ko) {
  const P = (d, c) => `<path d="${d}" fill="${c}"/>`, I = (l, w = 1.8) => `<g filter="url(#mat)" fill="${INK}">${ink(l, w, .3)}</g>`
  if (f === 1) return `<g transform="${ko ? 'translate(-2 2)' : 'translate(0 1)'}">` + P('M80 46C70 30 88 12 118 9C146 7 162 20 152 38C132 32 106 36 92 48C87 52 82 50 80 46Z', '#8c3f3a') + I(['M80 46C70 30 88 12 118 9', 'M118 9C146 7 162 20 152 38', 'M152 38C132 32 106 36 92 48C87 52 82 50 80 46', 'M114 9C113 4 116 0 120 -2', 'M96 32C104 23 114 19 126 19', 'M134 17C140 19 144 22 146 26']) + '</g>'
  if (f === 3) return `<g transform="translate(152 42) scale(.72)">${[0, 72, 144, 216, 288].map(a => `<g transform="rotate(${a})">${P('M0 0C-12 -8 -10 -24 1 -24C12 -24 12 -8 0 0Z', '#7d6da0')}${I(['M0 0C-12 -8 -10 -24 1 -24', 'M1 -24C12 -24 12 -8 0 0', 'M0 -6V-15'], 2)}</g>`).join('')}${P(el(0, 0, 6, 6), '#d3a94e')}${I([el(0, 0, 6, 6)], 1.8)}</g>`
  return ''
}
// collari: stanno sotto la testa
function neck(f) {
  const P = (d, c) => `<path d="${d}" fill="${c}"/>`, I = (l, w = 1.8) => `<g filter="url(#mat)" fill="${INK}">${ink(l, w, .3)}</g>`
  if (f === 0) return P('M84 138C100 154 144 158 164 138L170 150C150 172 100 170 78 152ZM140 160L160 156L172 192L152 198Z', '#5b7a5f') + P('M96 146L91 160L101 165L105 151ZM122 152L121 168L131 168L132 152ZM147 148L153 161L161 156L156 143ZM147 176L166 170L168 178L149 185Z', '#ddd0a6') + I(['M84 138L78 152C100 170 150 172 170 150L164 138', 'M140 162L152 198L172 192L160 157', 'M154 197L153 203M159 196L160 202M165 194L167 200M170 193L173 198'])
  if (f === 2) return [[84, 146], [94, 153], [105, 158], [117, 161], [129, 161], [141, 158], [152, 153], [161, 146]].map(([x, y]) => P(el(x, y, 6, 6), '#efe7d3') + I([el(x, y, 6, 6)], 1.3)).join('')
  if (f === 4) return P('M84 140C104 156 144 158 164 138L167 146C148 166 102 166 81 149Z', '#8c3f3a') + P(el(128, 169, 9.500, 9.500), '#d3a94e') + I(['M84 140L81 149C102 166 148 166 167 146L164 138', el(128, 169, 9.500, 9.500), 'M119 168H137', 'M128 171V177'])
  if (f === 5) return P('M82 138C102 156 146 158 166 136L172 148C160 158 148 163 138 165L128 196L108 164C96 162 84 157 76 150Z', '#4f6f93') + I(['M82 138L76 150C84 157 96 162 108 164L128 196L138 165C148 163 160 158 172 148L166 136', 'M112 163C120 166 130 166 137 164', 'M118 170L126 186', 'M92 152L98 160'])
  return ''
}
// corpo: seduto di tre quarti, petto a goccia, zampe grosse
const BACK = 'M88 134C70 150 57 172 54 198C52 210 53 220 58 228C74 236 94 236 104 232C124 240 150 240 160 230C172 234 186 230 190 220C184 196 178 160 162 134Z'
const TAIL = { fill: 'M180 224C206 226 226 208 226 184C226 168 216 156 219 144C220 139 215 137 211 141C199 151 204 168 205 182C206 196 194 205 178 206Z', l: ['M180 225C206 226 226 208 226 184', 'M226 184C226 168 216 156 219 144C220 139 215 137 211 141', 'M211 141C199 151 204 168 205 182C206 196 194 205 184 206', 'M214 146L211 154', 'M218 151L216 158'] }
const TAILKO = { fill: 'M180 226C214 230 238 206 240 176L250 170L240 162L250 150L238 148L242 134L230 138L226 124L217 137L204 132L207 147L196 152L204 162L195 171L205 180C205 194 194 204 178 206Z', l: ['M180 227C214 230 238 206 240 176', 'M240 176L250 170L240 162L250 150L238 148L242 134', 'M242 134L230 138L226 124L217 137L204 132', 'M204 132L207 147L196 152L204 162L195 171', 'M195 171L205 180C205 194 194 204 184 206', 'M226 134L223 144M236 152L228 156M233 168L224 170'] }
const paw = (x, y, s = 1) => { const q = (a, b) => `${(x + a * s).toFixed(1)} ${(y + b * s).toFixed(1)}`; return { fill: `M${q(-19, 4)}C${q(-20, -8)} ${q(-8, -15)} ${q(3, -14)}C${q(15, -13)} ${q(22, -5)} ${q(20, 5)}C${q(18, 13)} ${q(-16, 14)} ${q(-19, 4)}Z`, l: [`M${q(-13, -9)}C${q(-20, -5)} ${q(-22, 4)} ${q(-17, 8)}C${q(-8, 13)} ${q(10, 13)} ${q(17, 8)}C${q(23, 2)} ${q(20, -7)} ${q(13, -10)}`, `M${q(-6, -4)}C${q(-9, 0)} ${q(-9, 6)} ${q(-6, 10)}`, `M${q(6, -4)}C${q(4, 0)} ${q(4, 6)} ${q(6, 10)}`] } }
function figure(f, mood) {
  const [b, s, m, , k] = FUR[f], P = (d, c, o = 1) => `<path d="${d}" fill="${c}" opacity="${o}"/>`, id = `b${f}${mood}`, T = mood === 'ko' ? TAILKO : TAIL, wl = f === 4 ? '#0f0c0e' : INK, h = head(f, mood)
  const pt = k === 'm' ? s : b, sock = k === 'm' ? s : f === 1 || f === 4 && 0 ? m : f === 5 ? m : b, tail = k === 'm' || k === 'c' ? s : b
  const hl = paw(68, 226, .86), hr = paw(180, 224, .8), fl = paw(101, 232, 1.02), fr = paw(146, 231, .98)
  const legs = ['M99 176C95 192 92 206 91 219', 'M118 190C118 202 118 212 117 220', ...['M134 190C134 202 133 212 132 219', 'M160 172C162 190 162 206 160 219']]
  const back = ['M88 134C70 150 57 172 54 198C52 206 52 212 54 217', 'M162 134C178 160 184 190 189 214', 'M64 196C74 190 84 198 87 212', 'M184 200C178 194 170 198 166 210', 'M64 168L60 178', 'M66 172L63 180']
  const chest = 'M108 158C104 172 104 180 108 188L112 184L114 198L119 192L125 208L130 193L136 197L137 184L142 186C146 176 145 168 142 157Z', cl = ['M107 164C104 174 104 181 108 188L112 184', 'M112 184L114 198L119 192', 'M119 192L125 208L130 193', 'M130 193L136 197L137 184L142 186', 'M142 186C146 176 145 168 143 160', 'M111 190L112 196M134 191L134 198M121 200L122 206']
  sd = 5 + f * 13 + mood.length
  const I = (l, w, g = .3) => `<g fill="${wl}">${ink(l, w, g)}</g>`
  return `<svg xmlns="${NS}" viewBox="0 -8 252 256"><defs>${DEF}<clipPath id="${id}"><path d="${BACK}"/></clipPath></defs>${P('M40 236C70 224 190 222 232 230C240 240 190 248 130 248C80 248 40 246 40 236Z', '#241d2c', .22)}
  ${P(T.fill, tail)}${k === 't' && mood !== 'ko' ? P('M226 176L206 174L205 183L225 188ZM221 158L203 160L204 168L225 170ZM216 206L200 194L195 200L206 216Z', s) : ''}${P(BACK, b)}<g clip-path="url(#${id})">${k === 't' ? P('M50 170L74 176L52 182ZM48 190L68 194L48 202ZM190 172L170 176L190 184ZM194 190L176 192L194 200Z', s) : ''}${k === 'c' ? P('M40 170C66 156 92 170 90 200C88 222 70 236 40 236Z', s) + P('M200 130H150C160 146 164 160 190 170Z', '#5c4a42') : ''}</g>
  ${P(hl.fill, k === 'c' ? s : sock)}${P(hr.fill, sock)}<g filter="url(#mat)">${I(T.l, 2.3)}${I(back, 2.4)}${I([...hl.l, ...hr.l], 1.8, .2)}</g>
  ${P('M99 172C95 192 90 210 88 226H118V188Z', b)}${P('M134 188L132 226H162C163 206 163 190 160 172Z', b)}${k === 'm' ? P('M93 206C102 210 110 210 118 206V228H88Z', s) + (P('M133 206C142 210 152 210 162 206V228H130Z', s)) : ''}${P(chest, m)}${P(fl.fill, sock)}${P(fr.fill, sock)}
  <g filter="url(#mat)">${I(legs, 2.3)}${I(cl, 1.5, 0)}${I(fl.l, 2.3, .2)}${I(fr.l, 2.3, .2)}</g>
  ${neck(f)}<g transform="${mood === 'felice' ? 'rotate(-5 126 140)' : mood === 'ko' ? 'translate(0 5)' : ''}">${h}</g></svg>`
}
const face = (f, mood) => `<svg xmlns="${NS}" viewBox="${mood === 'ko' ? '4 -8 212 170' : '16 -8 190 170'}" aria-hidden="true"><defs>${DEF}</defs>${head(f, mood)}</svg>`
window.M = { HEAD, figure, face, ink, stroke, el, DEF, seed: n => { sd = n } }
