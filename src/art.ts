import { L } from './i18n'
// Disegni originali. Icone in SVG, gatti in src/disegni.
export const FURS = [L('Rosso', 'Ginger'), L('Grigio', 'Gray'), L('Siamese', 'Siamese'), L('Calico', 'Calico'), L('Nero', 'Black'), L('Lilla', 'Lilac')].map(name => ({ name }))
export type Mood = 'ok' | 'felice' | 'ko'
const known = (fur: number) => FURS[fur] ? fur : 0
// I gatti sono immagini preparate da grafica/genera.mjs; stanno nel CSS una volta sola.
/** Solo il muso: griglia, avatar, pulsanti. */
export const cat = (fur: number, mood: Mood = 'ok') => `<u class="g g${known(fur)}${mood}" aria-hidden="true"></u>`
/** Figura intera, per le schermate grandi. */
export const figure = (fur: number, mood: Mood = 'ok') => `<u class="g f${known(fur)}${mood}" aria-hidden="true"></u>`

export const earShape = (color: string) => `<svg viewBox="16 12 190 146" aria-hidden="true"><path d="M58 74C46 62 39 46 40 31C41 24 47 23 53 25C67 29 80 36 88 45C98 36 130 32 150 45C151 31 161 22 172 18C178 16 182 19 183 24C185 39 182 55 175 68C179 78 184 88 198 96C191 99 187 100 184 101C188 107 191 111 197 116C187 118 179 121 173 127C164 139 148 148 128 149C104 150 80 143 66 129C56 130 45 129 33 125C41 121 46 118 49 114C40 113 32 110 24 104C38 101 48 93 54 78Z" fill="${color}"/></svg>`
export const cross = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M31 30L69 71M70 29L30 70" stroke="#2c2226" stroke-width="23" stroke-linecap="round" opacity=".55"/><path d="M31 30L69 71M70 29L30 70" stroke="#fff3d6" stroke-width="14" stroke-linecap="round"/></svg>`
export const fish = (on: boolean) => `<svg viewBox="0 0 100 60" aria-hidden="true"><path d="M66 30Q84 6 95 9 88 30 95 51 84 54 66 30Z" fill="${on ? '#e08a1c' : '#a3967c'}"/><ellipse cx="40" cy="30" rx="35" ry="22" fill="${on ? '#f7b733' : '#bfb294'}"/><path d="M46 16q10 14 0 28" stroke="${on ? '#e08a1c' : '#a3967c'}" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="23" cy="25" r="4" fill="${on ? '#5b3420' : '#8c7f66'}"/></svg>`

const ic = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
/** Errore: rossa con il bordo chiaro, si distingue su ogni colore della griglia. */
export const wrongCross = cross.replaceAll('stroke="#fff3d6"', 'stroke="#c8201c"').replace('stroke="#2c2226" stroke-width="23"', 'stroke="#fff6e0" stroke-width="27"').replace('opacity=".55"', '')
export const icons = {
  gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="12" cy="12" r="6.2"/><circle cx="12" cy="12" r="2"/><path d="M12 2.6v3M12 18.4v3M2.6 12h3M18.4 12h3M5.4 5.4l2 2M16.6 16.6l2 2M5.4 18.6l2-2M16.6 7.4l2-2"/></svg>',
  back: ic('<path d="M20 12H5M11 5l-7 7 7 7"/>'),
  help: ic('<path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18v.01"/>'),
  bulb: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4a14 14 0 0 0-8 25c2 2 3 4 3 6h10c0-2 1-4 3-6a14 14 0 0 0-8-25Z" fill="#ffc53d"/><path d="M17 13q3-5 8-5" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M19 38h10M21 43h6" stroke="#8a6bb0" stroke-width="4" stroke-linecap="round"/></svg>`,
  mouse: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="12" cy="14" r="9" fill="#a9a6ad"/><circle cx="36" cy="14" r="9" fill="#a9a6ad"/><circle cx="12" cy="14" r="5" fill="#f4a3a8"/><circle cx="36" cy="14" r="5" fill="#f4a3a8"/><path d="M24 12c11 0 15 8 15 15S31 43 24 43 9 34 9 27s4-15 15-15Z" fill="#bdbac2"/><circle cx="18" cy="26" r="2.600" fill="#3b3540"/><circle cx="30" cy="26" r="2.600" fill="#3b3540"/><circle cx="24" cy="34" r="3" fill="#ee7f8b"/><path d="M12 33l-8-1M12 37l-7 3M36 33l8-1M36 37l7 3" stroke="#8d8993" stroke-width="1.600" stroke-linecap="round"/></svg>`,
  undo: `<svg viewBox="0 0 48 48" fill="none" stroke="#2c9fd6" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 8L7 18l10 10M8 18h19a11 11 0 0 1 0 22h-6"/></svg>`,
  nebbia: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 30a9 9 0 0 1 1-18 12 12 0 0 1 22 4 7 7 0 0 1-1 14Z" fill="#a9bccb"/><path d="M8 36h24M16 42h24" stroke="#8aa1b3" stroke-width="4" stroke-linecap="round"/></svg>`,
  gatto: `<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="32" rx="11" ry="9" fill="#8a5550"/><circle cx="9" cy="22" r="4.500" fill="#8a5550"/><circle cx="19" cy="13" r="5" fill="#8a5550"/><circle cx="30" cy="13" r="5" fill="#8a5550"/><circle cx="39" cy="22" r="4.500" fill="#8a5550"/></svg>`,
  sbiadito: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5s14 15 14 25a14 14 0 0 1-28 0C10 20 24 5 24 5Z" fill="#c9c2be"/><path d="M24 5s14 15 14 25a14 14 0 0 1-14 14Z" fill="#c86aa8"/></svg>`,
}
