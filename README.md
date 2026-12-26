# Gattini in fila

Rompicapo di gatti da giocare in contemporanea, ognuno dal suo telefono. Una sola pagina, nessun server nostro, nessuna registrazione, nessuna pubblicità.

**Modi:** gara, conquista, dispetti, tutti insieme, da soli, sfida del giorno (stessa griglia per tutti in quella data).

## Metterlo online con GitHub Pages
**Modo semplice, dal browser**
1. Crea un repository pubblico su GitHub.
2. "Add file", "Upload files": trascina i tre file di `dist/` (`index.html`, `icona.png`, `manifest.webmanifest`) e conferma.
3. Settings, Pages, Source "Deploy from a branch", ramo `main`, cartella `/ (root)`, Save.
4. Dopo un paio di minuti il gioco è su `https://TUO-NOME.github.io/NOME-REPOSITORY/`.

**Con i sorgenti:** carica tutta la cartella sul ramo `main` e in Settings, Pages scegli "GitHub Actions". A ogni modifica prove e pubblicazione partono da sole.

Va bene qualunque altro hosting statico, purché in HTTPS.

## Come funziona
- `src/game.ts`: regole, generatore (una sola soluzione, senza tirare a indovinare), suggerimenti.
- `src/session.ts`: stanza, modi di gioco, punti, rientro. Ognuno pubblica la propria scheda completa, quindi i messaggi persi si recuperano da soli.
- `src/net.ts`: tre broker MQTT pubblici usati insieme (EMQX, HiveMQ, Eclipse); messaggi cifrati con la chiave che sta nel link dopo `#`.
- `src/main.ts`, `art.ts`, `style.css`: interfaccia e disegni.

I broker pubblici non garantiscono il servizio: ne basta uno raggiungibile da tutti, ma se sono fermi tutti e tre si può giocare solo da soli. Nella stanza, toccando "Collegato" si vede quali rispondono. Chi ha il link può entrare nella stanza: non pubblicarlo.

## Prove
- `npm ci`, poi `npm test`: regole e partite simulate con ritardi, messaggi persi, orologi sbagliati e telefoni spenti.
- `npm run build && node test/phones.mjs`: quattro stanze da tre telefoni in un browser vero, con broker locale (serve Playwright).
- `node test/rete.mjs`: guasti di rete.
- `node test/server.mjs`: broker e pagina locali per provare a mano.
