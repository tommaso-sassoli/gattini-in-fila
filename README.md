# Gattini in fila

Rompicapo di gatti da giocare in contemporanea, ognuno dal suo telefono. Una sola pagina, nessun server nostro, nessuna registrazione.

## Metterlo online (GitHub Pages)
1. Crea un repository pubblico e carica questa cartella sul ramo `main`.
2. In Settings, Pages, scegli "GitHub Actions" come Source.
3. A ogni push la pagina si aggiorna da sola.

In alternativa `npm ci && npm run build` crea `dist/index.html`: un file unico che funziona su qualunque hosting statico in HTTPS.

## Come funziona
- `src/game.ts`: regole, generatore (una sola soluzione, senza tirare a indovinare), suggerimenti.
- `src/session.ts`: stanza, modi di gioco, punti, rientro. Ognuno pubblica la propria scheda completa, quindi i messaggi persi si recuperano da soli.
- `src/net.ts`: due broker MQTT pubblici usati insieme (EMQX e HiveMQ), messaggi cifrati con la chiave che sta nel link dopo `#`.
- `src/main.ts`, `art.ts`, `style.css`: interfaccia e disegni.

I broker pubblici non danno garanzie di servizio: se sono fermi entrambi, si può giocare solo da soli. Chi ha il link può entrare nella stanza.

## Prove
- `npm test`: regole e partite simulate con ritardi, messaggi persi e telefoni spenti.
- `npm run build && node test/phones.mjs`: tre telefoni in un browser vero con broker locale (serve Playwright).
- `node test/server.mjs`: broker e pagina locali per provare a mano.
