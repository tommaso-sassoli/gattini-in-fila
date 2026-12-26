// I telefoni tengono in memoria la pagina: qui si controlla se online ce n'è una più nuova.
const MINE = 'VERSIONE_PAGINA'
/** Scarica la pagina nuova e la riapre, solo se `free()` dice che nessuno sta giocando. */
export async function update(free: () => boolean) {
  try {
    if (!location.protocol.startsWith('http') || !free()) return
    const v = (await (await fetch(`versione.txt?${Date.now()}`, { cache: 'no-store' })).text()).trim()
    if (!/^[0-9a-f]{12}$/.test(v) || v === MINE || sessionStorage.getItem('gattini.nuova') === v) return
    const page = await (await fetch(location.pathname + location.search, { cache: 'reload' })).text()
    if (!page.includes(v) || !free()) return
    sessionStorage.setItem('gattini.nuova', v)   // un solo tentativo per versione, mai un giro infinito
    location.reload()
  } catch { /* senza rete si gioca con quella che c'è */ }
}
