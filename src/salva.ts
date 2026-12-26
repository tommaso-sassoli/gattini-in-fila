// I progressi in un link: niente server, niente account. Dopo il # i dati non arrivano nemmeno al sito che ospita il gioco.
export interface Save { level: number; name: string; fur: number; daily?: [string, number] }

const MARK = '#salva='
export function saveLink(base: string, s: Save): string {
  const bytes = new TextEncoder().encode(JSON.stringify([1, s.level, s.name, s.fur, ...(s.daily ?? [])]))
  return base + MARK + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
/** Legge un link di salvataggio, anche incollato insieme al messaggio intero. Se qualcosa non torna, null. */
export function readSave(text: string): Save | null {
  const m = /#salva=([\w-]{1,400})/.exec(text)
  if (!m) return null
  try {
    const raw = atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))
    const [v, level, name, fur, day, ms] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(raw, c => c.charCodeAt(0))))
    const int = (x: unknown, lo: number, hi: number) => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi
    if (v !== 1 || !int(level, 1, 99999) || !int(fur, 0, 5) || typeof name !== 'string' || !name.trim() || name.length > 14) return null
    const daily = typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) && int(ms, 1, 864e5) ? [day, ms] as [string, number] : undefined
    return { level, name: name.trim(), fur, daily }
  } catch { return null }
}
