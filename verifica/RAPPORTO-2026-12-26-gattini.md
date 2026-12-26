# Verifica di "Gattini in fila", 26 dicembre 2026

1. **Esito:** su HEAD (cf1fc8b) si gioca bene. Quattro partite in parallelo, una per modo, 3 round e tre telefoni simulati ciascuna: griglie, punti e finali uguali su tutti, nessun errore nella pagina.
2. **Problemi della prima versione (40d6cb8):** 27 su 27 confermati: 8 alti, 14 medi, 5 bassi. Nessuno smentito.
3. **Stato su HEAD:** 22 corretti, 5 corretti in parte (A5, M10, M11, B3, B5).
4. **Difetti ancora aperti su HEAD:** 1 alto solo per chi ha già aperto la prima versione, 3 medi, 3 bassi.
5. **Cosa blocca:** nulla, se la prima versione non è mai stata usata su un telefono vero. Se lo è stata, va corretto prima N1. Subito dopo N2, che è nato da una correzione.

"Telefoni" qui vuol dire Chromium che imita un iPhone, con un broker locale. Script e registri sono in `smentita/vecchio` e `smentita/nuovo`, accanto a questo file.

## Problemi confermati

### Alti
| | Prova sul commit vecchio | Su HEAD |
|---|---|---|
| A1 orologio sbagliato | errore di 60 s dopo la ricarica, classifica invertita (`extra.log`); nel browser 235 s di attesa (`t4-clock.log`) | **corretto**: errore 50 ms, attesa sparita |
| A2 Annulla toglie il tratto prima | codice e prova simulata (`extra.log`, n. 4); nel browser lo script `drag.mjs` di oggi non l'ha riprodotto | **corretto**: dopo un trascinamento partito da un gatto resta il tratto precedente |
| A3 messaggio anomalo | B non riceve più; "room" incompleta: schermo vuoto anche dopo la ricarica (`t4-bad`, `t4-room`) | **corretto** per i messaggi in arrivo. Il salvataggio già sul telefono non è controllato: vedi N1 |
| A4 manca .at() | `errs.at is not a function`, livello mai concluso (`a5.log`) | **corretto**: livello finito con .at() tolto da tutto |
| A5 due tocchi su una X | "Qui non c'è nessun gatto", compare l'errore | **in parte**: non costa più pesciolini, ma ha creato N2 |
| A6 doppio tocco lento | nessun gatto, nessun messaggio | **corretto**: compare la spiegazione |
| A7 lampadina | il segno sparisce al primo tocco | **corretto**: dice "Metti la X" o "Metti il gatto" e resta finché serve |
| A8 pesciolini non spiegati | regole senza pesciolini | **corretto** |

### Medi
| | Prova sul commit vecchio | Su HEAD |
|---|---|---|
| M1 due conduttori | prova simulata fallita | **corretto** |
| M2 punti persi alla ricarica | due prove simulate fallite | **corretto** |
| M3 telefono bloccato = escluso | prova simulata fallita | **corretto**: entra al risveglio, se nessuno ha già finito; nel browser una ritardataria entra e gioca |
| M4 Annulla cancella la X altrui | prova simulata fallita | **corretto** |
| M5 ripresa lenta | 83 s (`t7.log`) | **corretto**: 5 s; dopo 18 s senza rete riprende in 6 s |
| M6 due schede | i punteggi vanno avanti e indietro (`t4-tabs.log`) | **corretto**: resta attiva l'ultima, si può tornare alla prima |
| M7 nebbia fuori | src/main.ts:242, `>>` dà valori negativi | **corretto**: bordo massimo 89% su 200.000 casi |
| M8 orizzontale | foto della fase 2 riguardata: griglia tagliata | **corretto**: griglia intera a 844x390 |
| M9 nomi con 6 giocatori | foto della fase 2: nomi illeggibili | **corretto**: due file; i nomi lunghi restano accorciati |
| M10 dispetti a 320 px | foto della fase 2: pulsante fuori dal bordo | **in parte**: pulsanti e aiuti dentro; le faccine finiscono sotto lo schermo di 19-58 px sui telefoni bassi, basta scorrere |
| M11 colori per daltonici | ottanio/magenta 4,3 e blu/viola 5,7 (`col.py`) | **in parte**: blu/viola 15,3; ottanio/magenta ancora 4,3, ma le zone unite si distinguono dalla forma |
| M12 tocco perso | dispetto non partito a dito premuto (`run3.log`) | **corretto**; il blocco si libera anche se il rilascio va perso |
| M13 messaggi | nel codice mancano gli avvisi (src/main.ts:192) | **corretto**: "Giulia ha sbagliato: un pesciolino in meno", "Tommi ti ha scolorito la griglia" |
| M14 tempo da soli | dopo un giorno 1440:03 | **corretto**: resta 0:02 |

### Bassi
| | Prova sul commit vecchio | Su HEAD |
|---|---|---|
| B1 dispetti dopo aver finito | src/session.ts:341 chiede `canPlay` | **corretto**: il dispetto arriva |
| B2 round che non si chiude | 10 minuti simulati, sempre aperto | **corretto**: chi conduce ha "Chiudi questo round"; da solo non si chiude |
| B3 orologio e memoria del telefono | C "scollegato" con 380 s di attesa; errore con memoria negata o brokers corrotto | **in parte**: bene ricarica in stanza e memoria; resta N5 |
| B4 badge, tastiera, testi | src/style.css:98, tastiera senza effetto, testi nel codice | **corretto** |
| B5 prove deboli | elenco della fase 2, non rifatto | **in parte**: su 42 guasti 31 presi, 7 non presi (S8, S11, S13, S23, S32, S38, S39), 4 non applicabili al codice nuovo |

## Difetti aperti su HEAD

**N1, alto solo per chi ha già aperto la prima versione: i vecchi salvataggi rompono la pagina.**
Stanza senza giocatori né pulsante di avvio; round e gioco da soli senza aiuti. Visto in tutti e tre i casi: `Cannot read properties of undefined`.
Dove: src/session.ts, costruttore, `this.room = o.room` senza controllo; poi `names[id]` in `who()` e `r.wins[id]` in `drawLobby()`.
Proposta: completare i campi mancanti (`wins`, `names`, `daily`) alla lettura e scartare una stanza illeggibile.
Rifare: `node a2.mjs`, foto `foto/salvataggio-round.png`.

**N2, medio, nato dalla correzione di A5: due tocchi svelti su una X non mettono mai il gatto.**
La X sparisce e non compare nessun messaggio, anche se la casella è giusta. La lampadina però dice "questa X è sbagliata: metti il gatto dove vedi il bordo rosa". Al secondo doppio tocco funziona. Se la X è stata messa da meno di 1,1 s, esce un consiglio fuori luogo ("due tocchi più veloci"). La prima versione metteva il gatto.
Dove: src/main.ts, `onpointerdown`, `if (!cleared) place(c)`.
Proposta: mettere il gatto se la casella è quella indicata dalla lampadina; negli altri casi scrivere "X tolta. Per il gatto: altri due tocchi".
Rifare: `node a5.mjs` (riga A5b), `node a1.mjs` (riga xgatto).

**N3, medio, c'era già: nel finale chi resta solo non può fare la rivincita.**
Se chi ha creato la stanza esce, dopo 24-27 s Giulia legge ancora "Per la rivincita aspetta Giulia", cioè sé stessa, e il pulsante non compare. Può solo uscire e rientrare.
Dove: src/main.ts, ultimo `setInterval`, `if (screen !== 'final') draw()`.
Proposta: ridisegnare anche il finale; `put()` riscrive solo se cambia qualcosa.
Rifare: `node a6.mjs`, foto `foto/finale-ospite.png`.

**N4, medio, c'era già: con un telefono bloccato, chi resta senza pesciolini chiude il round per tutti.**
Il round finisce dopo circa 1 s e al risveglio l'altra persona trova "Nessuno ce l'ha fatta". Se invece qualcuno ha finito la griglia, i 15 s di attesa ci sono. Visto solo nella simulazione.
Dove: src/session.ts, `judge()`, `(!winners.length || now > lastEnd + 15000)`. Il commento sopra promette 15 s a tutti.
Proposta: attendere anche senza vincitori, magari 60 s. Può essere una scelta voluta: da decidere.
Rifare: `node test/out/att.mjs`.

**N5, basso, resto di B3: orologio del telefono spostato indietro.**
Da soli, con un'ora in meno e una ricarica, compare un conto di 3600 s. In partita, 10 minuti indietro fermano quel telefono finché l'orologio non recupera. Caso raro.
Dove: src/session.ts, `myStart`, `publish()` e `tick()`.
Proposta: da soli riportare `startAt` a adesso se è nel futuro; in partita azzerare `lastSent` se il tempo torna indietro.
Rifare: `node a6.mjs`, `node test/out/att.mjs`.

**N6, basso, c'era già: link d'invito incollato mentre è aperta la prima schermata.**
"Entra nella stanza" non compare finché non si ricarica.
Dove: src/main.ts, `hashchange`: `draw()` non rifà la schermata, che è sempre "home".
Proposta: azzerare `screen` prima di `draw()`.
Rifare: `node a6.mjs`.

**N7, basso, nuovo: il messaggio "Hai un dispetto!" copre l'istruzione successiva.**
Chi tocca subito il dispetto non legge "Tocca chi vuoi colpire" per un massimo di 2,8 s.
Dove: src/main.ts, `drawPlay()`, `flash` ha la precedenza su `aim`.
Proposta: azzerare `flash` quando si tocca un dispetto.
Rifare: `node a3.mjs`.

## Attacchi andati a vuoto
- Vittorie: contate una volta sola, anche con ricarica nel finale, doppio "Avanti" o due conduttori separati.
- Broker che non rimanda i messaggi accanto a uno buono: 4 ricollegamenti in 40 s con due telefoni, collegamenti vivi sempre 2, gioco mai scollegato. Nessun accumulo.
- Ricarica in stanza, conto alla rovescia, round, risultato, finale, gioco da soli e sfida del giorno: si ritrova tutto.
- Stanza abbandonata da 20 ore: torna alla scelta del gioco, vittorie conservate.
- Sfida del giorno: stessa griglia su due telefoni, "Riprova" e tempo salvato funzionano. "Guarda la griglia" funziona.
- Posta scritta e subito "Si comincia": conservata.
- "subs diverso" in `partite.log` (6 volte) è un falso allarme dello script: ognuno vede "Tu" al posto del proprio nome.

## Smentiti
Nessuno. Precisazioni: A2 confermato dal codice e dalla simulazione, non rivisto oggi nel browser; M8, M9 e M10 confermati riguardando le foto della fase 2; M13, B1 e i testi di B4 leggendo il codice; B5 preso dall'elenco della fase 2.

## Scelte fatte senza chiedere
- HEAD è cf1fc8b. Durante la verifica nella cartella del progetto sono comparse modifiche non salvate a README.md, src/main.ts e src/net.ts (elenco dei broker al tocco su "Collegato"): **non sono state verificate**.
- Riusati gli script delle fasi 2 e 3, più prove nuove scritte per questa fase.
- Con perdita di messaggi estrema (40% effettivo) la prova `extra` fallisce ancora in 18 partite su 80 (prima 29); al 16% nessuna. Non contato come difetto.
- La prova sulla memoria del telefono (`t4 storage`) ha fatto partire tentativi di collegamento ai broker veri, contro la regola di non contattare siti esterni. Quelli registrati, verso mqtt.eclipseprojects.io, sono stati rifiutati dal proxy. Prova non ripetuta.

## Token e tempo per fase
| Fase | Modello | Token | Tempo |
|---|---|---|---|
| 1 Mappa | Haiku | 123.000 | 1 min 26 s |
| 2 Guasti nel codice | Sonnet | 136.000 | 4 min 36 s |
| 2 Tre in contemporanea | Sonnet | 148.000 | 16 min 36 s |
| 2 Utente non tecnico | Sonnet | 145.000 | 5 min 5 s |
| 2 Controllo tecnico | Sonnet | 140.000 | 5 min 22 s |
| 3 Rete | Sonnet | 146.000 | 8 min 32 s |
| 4 Smentita e rapporto | Opus | 234.000 | 8 min 51 s |

Le fasi 2 e 3 sono andate in parallelo.

## Da controllare dal vivo
- I tre broker veri: raggiungibili, rimandano i messaggi, da Wi-Fi e da rete mobile.
- iPhone vero: blocco e sblocco schermo in partita, doppio tocco, tastiera aperta e "Si comincia", condivisione del link, schermo che resta acceso, aggiunta alla schermata Home.
- Una partita vera in tre, con almeno una ricarica e un telefono bloccato.

## Aggiunta dopo il rapporto (non rivista da un agente indipendente)
Il testo sopra descrive il commit cf1fc8b. Dopo, chi ha scritto il gioco ha corretto:
- **N1**: i salvataggi vecchi si completano alla lettura (prova automatica).
- **N2**: due tocchi sulla casella indicata dalla lampadina mettono il gatto; altrove appare "X tolta. Per il gatto, altri due tocchi" (provato nel browser).
- **N3**: chi resta nel finale può far partire la rivincita dopo pochi secondi (provato nel browser).
- **N4**: i 15 secondi di attesa valgono anche se nessuno ha finito (prova automatica).
- **N5**: da soli, un orologio spostato indietro non blocca più (prova automatica). In partita resta aperto.
- **N6**: un link incollato con il gioco già aperto viene riconosciuto (provato nel browser).
- **N7**: toccando un dispetto appare subito l'istruzione (non provato a parte).

Restano: N5 in partita, le reazioni sotto lo schermo sui telefoni bassi, ottanio e magenta simili per chi è daltonico.
