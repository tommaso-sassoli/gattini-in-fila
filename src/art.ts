import { L } from './i18n'
// Disegni originali, tutti in SVG.
export interface Fur { name: string; base: string; dark: string; muzzle: string; ink: string; kind: 'tigrato' | 'maschera' | 'macchie' | 'liscio' }
export const FURS: Fur[] = [
  { name: L('Rosso', 'Ginger'), base: '#f0964a', dark: '#c9682a', muzzle: '#fff1df', ink: '#4a2a1c', kind: 'tigrato' },
  { name: L('Grigio', 'Gray'), base: '#9aa3b2', dark: '#667085', muzzle: '#f1f3f7', ink: '#2c3140', kind: 'tigrato' },
  { name: L('Siamese', 'Siamese'), base: '#f3e3cd', dark: '#6b4a3c', muzzle: '#6b4a3c', ink: '#2f6fb0', kind: 'maschera' },
  { name: L('Calico', 'Calico'), base: '#fffaf2', dark: '#e58b3f', muzzle: '#ffffff', ink: '#3b2a26', kind: 'macchie' },
  { name: L('Nero', 'Black'), base: '#3f3b47', dark: '#29262f', muzzle: '#57525f', ink: '#ffd45c', kind: 'liscio' },
  { name: L('Lilla', 'Lilac'), base: '#cbb4dc', dark: '#9a7bb4', muzzle: '#f7effc', ink: '#43305a', kind: 'liscio' },
]
export type Mood = 'ok' | 'felice' | 'ko'

export function cat(fur: number, mood: Mood = 'ok'): string {
  const f = FURS[fur] ?? FURS[0]
  const head = 'M14 14 Q17 7 24 12 L39 24 Q50 21 61 24 L76 12 Q83 7 86 14 L90 46 Q92 88 50 90 Q8 88 10 46 Z'
  const coat = {
    tigrato: `<path d="M50 23v14M39 25l3 11M61 25l-3 11M11 56l12 2M12 67l11-1M89 56l-12 2M88 67l-11-1" stroke="${f.dark}" stroke-width="5" stroke-linecap="round" fill="none"/>`,
    maschera: `<path d="M14 14Q17 7 24 12L38 24 12 40ZM86 14Q83 7 76 12L62 24 88 40Z" fill="${f.dark}"/><ellipse cx="50" cy="64" rx="25" ry="22" fill="${f.dark}" opacity=".85"/>`,
    macchie: `<path d="M14 14Q17 7 24 12L39 24Q46 40 30 48 18 52 10 46Z" fill="${f.dark}"/><path d="M86 14Q83 7 76 12L61 24Q62 36 74 40L89 38Z" fill="#4b403f"/>`,
    liscio: '',
  }[f.kind]
  const eyes = mood === 'felice'
    ? `<path d="M26 53q7-10 14 0M60 53q7-10 14 0" stroke="${f.ink}" stroke-width="5" stroke-linecap="round" fill="none"/>`
    : mood === 'ko'
      ? `<path d="M27 46l12 10M39 46L27 56M61 46l12 10M73 46L61 56" stroke="${f.ink}" stroke-width="5" stroke-linecap="round"/>`
      : `<circle cx="33" cy="51" r="7.5" fill="${f.ink}"/><circle cx="67" cy="51" r="7.5" fill="${f.ink}"/><circle cx="35.5" cy="48.5" r="2.5" fill="#fff"/><circle cx="69.500" cy="48.5" r="2.5" fill="#fff"/>`
  const line = f.kind === 'maschera' ? '#f3e3cd' : f.kind === 'liscio' && fur === 4 ? '#efe9f5' : '#4a2f2b'
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${head}" fill="${f.base}"/><path d="M20 20l12 9-12 12ZM80 20l-12 9 12 12Z" fill="#f4a3a8" opacity=".75"/>${coat}${f.kind === 'maschera' ? '' : `<ellipse cx="50" cy="70" rx="19" ry="13" fill="${f.muzzle}"/>`}${eyes}<path d="M45 61h10l-5 6Z" fill="#ee7f8b"/><path d="M50 67q-1 8-9 6M50 67q1 8 9 6" stroke="${line}" stroke-width="3" stroke-linecap="round" fill="none"/></svg>`
}

export const earShape = (color: string) => `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M14 14Q17 7 24 12L39 24Q50 21 61 24L76 12Q83 7 86 14L90 46Q92 88 50 90Q8 88 10 46Z" fill="${color}"/></svg>`
export const cross = `<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M30 30L70 70M70 30L30 70" stroke="#fff" stroke-width="17" stroke-linecap="round"/></svg>`
export const fish = (on: boolean) => `<svg viewBox="0 0 100 60" aria-hidden="true"><path d="M66 30Q84 6 95 9 88 30 95 51 84 54 66 30Z" fill="${on ? '#e08a1c' : '#d9cdc6'}"/><ellipse cx="40" cy="30" rx="35" ry="22" fill="${on ? '#f7b733' : '#e6dcd6'}"/><path d="M46 16q10 14 0 28" stroke="${on ? '#e08a1c' : '#d3c6be'}" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="23" cy="25" r="4" fill="${on ? '#5b3420' : '#b9aaa2'}"/></svg>`

const ic = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
export const icons = {
  back: ic('<path d="M20 12H5M11 5l-7 7 7 7"/>'),
  help: ic('<path d="M9 9a3 3 0 1 1 4.500 2.600c-1 .6-1.500 1.200-1.500 2.400M12 18v.01"/>'),
  bulb: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 4a14 14 0 0 0-8 25c2 2 3 4 3 6h10c0-2 1-4 3-6a14 14 0 0 0-8-25Z" fill="#ffc53d"/><path d="M17 13q3-5 8-5" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M19 38h10M21 43h6" stroke="#8a6bb0" stroke-width="4" stroke-linecap="round"/></svg>`,
  mouse: `<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="12" cy="14" r="9" fill="#a9a6ad"/><circle cx="36" cy="14" r="9" fill="#a9a6ad"/><circle cx="12" cy="14" r="5" fill="#f4a3a8"/><circle cx="36" cy="14" r="5" fill="#f4a3a8"/><path d="M24 12c11 0 15 8 15 15S31 43 24 43 9 34 9 27s4-15 15-15Z" fill="#bdbac2"/><circle cx="18" cy="26" r="2.600" fill="#3b3540"/><circle cx="30" cy="26" r="2.600" fill="#3b3540"/><circle cx="24" cy="34" r="3" fill="#ee7f8b"/><path d="M12 33l-8-1M12 37l-7 3M36 33l8-1M36 37l7 3" stroke="#8d8993" stroke-width="1.600" stroke-linecap="round"/></svg>`,
  undo: `<svg viewBox="0 0 48 48" fill="none" stroke="#2c9fd6" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 8L7 18l10 10M8 18h19a11 11 0 0 1 0 22h-6"/></svg>`,
  nebbia: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M14 30a9 9 0 0 1 1-18 12 12 0 0 1 22 4 7 7 0 0 1-1 14Z" fill="#a9bccb"/><path d="M8 36h24M16 42h24" stroke="#8aa1b3" stroke-width="4" stroke-linecap="round"/></svg>`,
  gatto: `<svg viewBox="0 0 48 48" aria-hidden="true"><ellipse cx="24" cy="32" rx="11" ry="9" fill="#8a5550"/><circle cx="9" cy="22" r="4.500" fill="#8a5550"/><circle cx="19" cy="13" r="5" fill="#8a5550"/><circle cx="30" cy="13" r="5" fill="#8a5550"/><circle cx="39" cy="22" r="4.500" fill="#8a5550"/></svg>`,
  sbiadito: `<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M24 5s14 15 14 25a14 14 0 0 1-28 0C10 20 24 5 24 5Z" fill="#c9c2be"/><path d="M24 5s14 15 14 25a14 14 0 0 1-14 14Z" fill="#c86aa8"/></svg>`,
}
