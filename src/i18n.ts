// Lingua: italiano o inglese. Ogni testo sta accanto alla sua traduzione, così non se ne perde nessuna.
export type Lang = 'it' | 'en'
const read = () => { try { return localStorage.getItem('gattini.lang') } catch { return null } }
export const lang: Lang = (() => {
  if (typeof document === 'undefined') return 'it'   // prove automatiche
  const saved = read()
  return saved === 'it' || saved === 'en' ? saved : /^it\b/i.test(navigator.language) ? 'it' : 'en'
})()
export const L = <T>(it: T, en: T): T => (lang === 'en' ? en : it)
