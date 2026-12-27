import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
if (process.argv.includes('--test')) {
  await build({ entryPoints: ['test/session.test.ts'], bundle: true, platform: 'node', format: 'esm', outdir: 'test/out', outExtension: { '.js': '.test.mjs' }, entryNames: 'session', external: ['mqtt'] })
} else {
  // Un solo file, senza dipendenze esterne: si può caricare su qualunque hosting statico.
  const r = await build({ entryPoints: ['src/main.ts'], bundle: true, minify: true, write: false, format: 'iife', target: 'safari15', platform: 'browser', loader: { '.css': 'text', '.mp3': 'binary' } })
  const css = (await build({ entryPoints: ['src/style.css'], bundle: true, minify: true, write: false, loader: { '.webp': 'dataurl', '.svg': 'dataurl', '.woff2': 'dataurl' } })).outputFiles[0].text
  const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script')
  mkdirSync('dist', { recursive: true })
  cpSync('public', 'dist', { recursive: true })   // icona per la schermata Home; il gioco funziona anche senza
  const page = readFileSync('src/index.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js)
  // La versione è l'impronta della pagina: chi ha in memoria quella vecchia se ne accorge e si aggiorna.
  const version = createHash('sha256').update(page).digest('hex').slice(0, 12), html = page.replaceAll('VERSIONE_PAGINA', version)
  writeFileSync('dist/versione.txt', version)
  writeFileSync('dist/index.html', html)
  console.log('dist/index.html', (html.length / 1024).toFixed(0) + ' KB')
}
