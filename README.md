# Gattini in fila

Rompicapo di gatti da giocare in contemporanea, ognuno dal suo telefono. Una sola pagina, nessun server nostro, nessuna registrazione, nessuna pubblicità.

**Modi:** gara, conquista, dispetti, tutti insieme, a tempo (da un minuto a 7 giorni, anche in momenti diversi), da soli, sfida del giorno (stessa griglia per tutti in quella data).

## Metterlo online con GitHub Pages
**Modo semplice, dal browser**
1. Crea un repository pubblico su GitHub.
2. "Add file", "Upload files": trascina i file di `dist/` (`index.html`, `versione.txt`, `icona.png`, `manifest.webmanifest`) e conferma.
3. Settings, Pages, Source "Deploy from a branch", ramo `main`, cartella `/ (root)`, Save.
4. Dopo un paio di minuti il gioco è su `https://TUO-NOME.github.io/NOME-REPOSITORY/`.

**Con i sorgenti:** carica tutta la cartella sul ramo `main` e in Settings, Pages scegli "GitHub Actions". A ogni modifica prove e pubblicazione partono da sole.

Va bene qualunque altro hosting statico, purché in HTTPS.

## Come funziona
- `src/game.ts`: regole, generatore (una sola soluzione, senza tirare a indovinare), suggerimenti.
- `src/session.ts`: stanza, modi di gioco, punti, rientro. Ognuno pubblica la propria scheda completa, quindi i messaggi persi si recuperano da soli.
- `src/tratto.ts`: il tratto del dito resta sulla riga o colonna di partenza, si gira solo con una svolta decisa.
- `src/net.ts`: tre broker MQTT pubblici usati insieme (EMQX, HiveMQ, Eclipse); messaggi cifrati. Ogni stanza ha un codice di 6 caratteri, da scrivere a mano o già dentro il link dopo `#`; la chiave si ricava da lì (PBKDF2).
- `src/main.ts`, `art.ts`, `style.css`: interfaccia. `src/disegni/`: gatti, sfondo, bordi e caratteri, già pronti.
- `grafica/`: il codice che disegna i gatti (`matita.js`) e rigenera `src/disegni/` (`node grafica/genera.mjs`). Caratteri Chelsea Market e Overlock, licenza OFL in `grafica/caratteri/`. `grafica/suoni/`: registrazioni di partenza, licenze e montaggio dei suoni.

I broker pubblici non garantiscono il servizio: ne basta uno raggiungibile da tutti, ma se sono fermi tutti e tre si può giocare solo da soli. Nella stanza, toccando "Collegato" si vede quali rispondono. Chi ha il codice o il link può entrare nella stanza: non pubblicarlo.

## Aiuti
Lampadina, topolino e gatto solo da soli e in "Tutti insieme": dove si gareggia non ci sono.

## Punti
In gara e dispetti: tanti punti quanti i giocatori al primo, uno in meno a ogni posto. Chi finisce **senza errori** prende +2 (in due giocatori +1); in conquista +3. Da soli e insieme, un livello senza errori regala un pesciolino al successivo. Dopo il primo arrivato gli altri hanno 90, 150 o 180 secondi secondo la difficoltà. I valori (`cleanBonus`, `LAST_CALL`) sono scelti in modo che ragionare e tirare a indovinare rendano più o meno uguale: vedi `test/bilancia.ts`, `test/bilancia-conquista.ts` (confronto fra regole) e `test/partite.ts` (partite intere con il motore vero).

## Sfida a tempo
Ognuno va avanti per conto suo su una serie di griglie ricavate dal codice della partita, quindi uguali per tutti. Stanza e schede restano sui broker come messaggi conservati (cifrati), così si entra e si vedono i punti anche se gli altri sono scollegati. Alla fine ogni telefono ricava la stessa classifica dalle schede.

## Classifica pubblica
Punti delle ultime 24 ore e degli ultimi 7 giorni, contati per ora: 1 per ogni gatto trovato da soli in una griglia finita, 3 in più senza errori. `src/classifica.ts`: ogni telefono lascia sui broker una scheda firmata (ECDSA, chiave sul telefono) con nome, gatto, punti e ora dell'ultima griglia, leggibile da chiunque; chi apre la classifica rimette le schede che su un broker mancano. Chi non vuole comparire si toglie dalla schermata Classifica. La firma impedisce di scrivere al posto di un altro, non di barare sui propri punti: per quello servirebbe un server.

## Lingue
Italiano e inglese, scelta automatica dal telefono e modificabile dalle impostazioni. Ogni testo è scritto come `L('italiano', 'inglese')`.

## Progressi
Livello, nome e gatto restano sul telefono (`localStorage`). "Salva con un link" li mette dopo il `#` di un link (`src/salva.ts`), che si apre o si incolla altrove; prima di cambiare qualcosa il gioco chiede conferma e un livello più alto non si perde mai.

## Prove
- `npm ci`, poi `npm test`: regole e partite simulate con ritardi, messaggi persi, orologi sbagliati e telefoni spenti.
- `npm run build && node test/phones.mjs`: quattro stanze da tre telefoni in un browser vero, con broker locale (serve Playwright).
- `node test/rete.mjs`: guasti di rete. `node test/vibra.mjs`: vibrazione su iPhone. `node test/inglese.mjs`: tutte le schermate in inglese. `node test/salva.mjs`: link di salvataggio. `node test/tempo.mjs`: sfida a tempo e classifica. `node test/dispetti.mjs`: i dispetti si vedono e passano. `node test/codice.mjs`: ingresso con il codice. `node test/aggiorna.mjs`: aggiornamento da soli. `node test/larghezza.mjs`: niente scorrimento di lato.
- `node test/server.mjs`: broker e pagina locali per provare a mano.
