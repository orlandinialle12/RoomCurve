# RoomCurve changelog

All releases in one place, newest first. Full notes (English and Italian) are on the
[Releases page](https://github.com/orlandinialle12/RoomCurve/releases).

##  3.26.1  -  2027-01-01
**Italiano**

-  **Volume  prove:  75  e  85  dB  veri**  (Stefano  Barucchi,  fonometro;  PR  #88).  Livelli  precedenti,  predefinito  e  tetto  -6  dBFS  invariati;  calibrazioni  salvate  identiche.  Prova  impianto  vero/Mac  consigliata.

**English**

-  **Test  volume:  true  75  and  85  dB**  (Stefano  Barucchi,  meter;  PR  #88).  Previous  levels,  default  and  -6  dBFS  ceiling  unchanged;  saved  calibrations  identical.  Real-system/Mac  test  recommended.

## 3.26.0 — 2026-12-31
**Italiano**

- **Bassi coordinati rifatti** (segnalazione di **cheekit56**). Le casse che aiutano il subwoofer potevano scavare un buco vicino all'incrocio. Ora RoomCurve prova più soluzioni, calcola come si sommano davvero casse e subwoofer in ogni punto e tiene la migliore. Il risultato si legge accanto alla scelta. Vale per le misure nuove; per quelle già fatte premi «Ricalcola i bassi», senza rimisurare.
- **Corretto un errore con le casse girate** (dalla 3.24.0). Se RoomCurve aveva girato una cassa collegata al contrario e i bassi coordinati erano accesi, quella cassa aiutava il subwoofer nel verso sbagliato. Se è il tuo caso, riapri la calibrazione, premi «Ricalcola i bassi» e salva di nuovo. Senza bassi coordinati non cambia niente.
- **Rumore rosa più preciso con il subwoofer**. La distorsione del sub poteva finire nella misura di un'altra cassa, tra 100 e 200 Hz. Adesso cade dove non suona nessuno. In 5.1 un punto dura circa 17 secondi invece di 9; in stereo e 2.1 non cambia.
- **Livelli in alto a destra più calmi**: le tacche spente non tremano più e le barre scendono con regolarità.
- **RoomCurve OS: correzione della singola cassa** (**Jordan Koehn**). «Annulla» ferma subito la misura, e un pulsante cerca di nuovo i microfoni.
- **Le calibrazioni salvate restano identiche**. Le novità su bassi e rumore rosa sono provate con i calcoli e con misure vere già fatte, non ancora all'ascolto: decide il tuo orecchio.

**English**

- **Coordinated bass redone** (reported by **cheekit56**). The speakers that help the subwoofer could dig a hole near the crossover. RoomCurve now tries several solutions, calculates how speakers and subwoofer really add up at every point and keeps the best one. You read the result next to the choice. It applies to new measurements; for those already made press “Recalculate the bass”, with no need to measure again.
- **Fixed an error with flipped speakers** (since 3.24.0). If RoomCurve had flipped a speaker wired the wrong way round and coordinated bass was on, that speaker helped the subwoofer with the wrong polarity. If this is your case, reopen the calibration, press “Recalculate the bass” and save again. Without coordinated bass nothing changes.
- **More precise pink noise with a subwoofer**. Subwoofer distortion could end up in the measurement of another speaker, between 100 and 200 Hz. It now falls where nothing is playing. In 5.1 a point takes about 17 seconds instead of 9; stereo and 2.1 do not change.
- **Calmer levels at the top right**: the unlit segments no longer shimmer and the bars fall evenly.
- **RoomCurve OS: single speaker correction** (**Jordan Koehn**). “Cancel” stops the measurement at once, and a button looks for microphones again.
- **Saved calibrations stay identical**. The changes to bass and pink noise were tested with calculations and with real measurements already taken, not by listening yet: your ears decide.

## 3.25.0 — 2026-12-30

**Italiano**

- **Confronto degli incroci** (**cheekit56**), facoltativo. In Ascolta, con i dettagli aperti, pannello «Bassi», premi «Confronta»: RoomCurve rifà tutto il calcolo con altri incroci tra casse e subwoofer e mostra punteggio, volume che si perde e risultato di ogni gruppo di casse. Non suona niente e non cambia niente finché non premi «Applica», e si torna indietro con un pulsante. Si ferma da solo dopo 90 secondi e tiene il meglio trovato.
- **Decide l'ascolto**: il confronto è una stima dalle tue misure. Il guadagno spesso è piccolo, e RoomCurve lo scrive. Con incroci alti si può sentire da dove arriva il subwoofer. Chi l'ha provato su casse vere ha preferito tenere il suo incrocio.
- **RoomCurve OS: l'uscita iPod si installa anche da zero** (**Jordan Koehn**). Su una macchina nuova l'installazione si fermava con un errore.
- **Le calibrazioni salvate restano identiche**: non serve rifare la misura.

**English**

- **Crossover comparison** (**cheekit56**), optional. In Listen, with the details open, “Bass” panel, press “Compare”: RoomCurve redoes the whole calculation with other crossovers between speakers and subwoofer and shows score, volume lost and the result for each group of speakers. It plays nothing and changes nothing until you press “Apply”, and one button takes you back. It stops by itself after 90 seconds and keeps the best result found.
- **Listening decides**: the comparison is an estimate from your measurements. The gain is often small, and RoomCurve says so. With high crossovers you may hear where the subwoofer is. The person who tried it on real speakers preferred to keep his own crossover.
- **RoomCurve OS: the iPod output also installs from scratch** (**Jordan Koehn**). On a new machine the installation stopped with an error.
- **Saved calibrations stay identical**: there is no need to measure again.

## 3.24.1 — 2026-12-30

**Italiano**

- **Il subwoofer non risulta più debole per sbaglio** (**Stefano Barucchi**). RoomCurve contava anche il fruscio degli acuti, che un sub non suona: diceva «segnale debole» o faceva ripetere il punto anche con il sub forte. Ora lo giudica sotto i 200 Hz, con il rumore rosa e con lo sweep. Se a coprirlo è un rumore basso, come clima o frigo, lo dice. Nella verifica la curva del sub non perde più l'inizio. Provato in simulazione, da confermare con casse vere.
- **Cassa collegata al contrario: solo quando è chiaro**. L'avviso compare se bassi e medi lo dicono insieme in almeno 6 punti su 10, con almeno 3 punti misurati. Se non si capisce, lo scrive e chiede di controllare i fili; con meno di 3 punti dice che ne servono 3. Se una cassa era già stata girata e le misure non lo confermano, te lo dice e puoi rimetterla com'era. Una cassa girata davvero può comunque sfuggire.
- **Bassi coordinati: con e senza, a confronto**. Accanto alla scelta leggi il voto e i picchi dei bassi con le stesse misure, e se conviene tenerli o spegnerli. Medi e alti non cambiano.
- **Rapporto più completo**: scrive il ritardo vero del subwoofer anche con i bassi coordinati, quali casse aiutano nei bassi e quale cassa è girata.
- **Voto calcolato e voto verificato spiegati**: il primo è la media di tutti i punti, il secondo vale solo al punto 1. Non si confrontano tra loro: guarda se in ognuno il dopo è più alto del prima.
- **Controllo da browser molto più veloce**, su iPad, telefono e altri computer. Prima a ogni movimento dei livelli viaggiava la pagina intera, con tutti i grafici, e veniva ridisegnata da capo: qualche tocco si perdeva. Ora viaggia solo quello che cambia, compresso. In una prova con i livelli in movimento, in 8 secondi si passa da 4,2 MB a 24 KB. La pagina torna anche uguale a quella del programma: dalla 3.23.0 si vedeva in disordine. Provato in simulazione, da confermare su un iPad vero.
- **Le calibrazioni salvate restano identiche**. Se il sub ti risultava debole, rifai la misura.

**English**

- **The subwoofer is no longer reported as weak by mistake** (**Stefano Barucchi**). RoomCurve also counted the high-frequency hiss, which a sub does not play: it said “weak signal” or made you repeat the point even with a loud sub. Now it is judged below 200 Hz, with pink noise and with the sweep. If low-frequency noise covers it, such as air conditioning or a fridge, it says so. In the check, the sub curve no longer loses its beginning. Tested in simulation, to be confirmed with real speakers.
- **Speaker wired the wrong way round: only when it is clear**. The warning appears if bass and mids agree in at least 6 points out of 10, with at least 3 points measured. If it is not clear, it says so and asks you to check the wires; with fewer than 3 points it says 3 are needed. If a speaker was already flipped and the measurements do not confirm it, it tells you and you can put it back. A speaker that really is reversed can still be missed.
- **Coordinated bass: with and without, side by side**. Next to the choice you read the score and the bass peaks with the same measurements, and whether to keep it or turn it off. Mids and highs do not change.
- **More complete report**: it shows the real subwoofer delay with coordinated bass too, which speakers help with the bass and which speaker is flipped.
- **Calculated and verified score explained**: the first is the average of all the points, the second is only for point 1. Do not compare them with each other: check that in each one after is higher than before.
- **Browser control is much faster**, on iPad, phone and other computers. Before, every movement of the level meters sent the whole page, with all the graphs, and it was redrawn from scratch: some taps were lost. Now only what changes is sent, compressed. In a test with moving meters, 8 seconds went from 4.2 MB to 24 KB. The page also looks like the program again: since 3.23.0 it was out of order. Tested in simulation, to be confirmed on a real iPad.
- **Saved calibrations stay identical**. If your sub was reported as weak, measure again.

## 3.24.0 — 2026-12-30

**Italiano**

- **Impulsi di prova sempre alla stessa distanza** (segnalato da **Mauro Ottonello**). Con silenzio assoluto tra un impulso e l'altro il motore di Windows poteva rimettere a posto la sua riserva con un salto di 10 millesimi di secondo: l'impulso dopo usciva spostato e la prova sembrava non ripetibile, con qualsiasi filtro. Ora succede solo dopo 10 secondi di silenzio vero. Musica e film non cambiano. Provato al computer, da confermare sul suo impianto.
- **Due o più subwoofer lavorano davvero insieme**. Per sommarli il programma scambiava il taglio dell'incrocio per un calo da riempire: in alcune stanze girava un sub al contrario e i bassi profondi si perdevano. Ora no: in 24 prove su stanze finte, con 2–6 sub, i bassi escono più uguali tra i posti e i sub si aiutano invece di cancellarsi. Vale per le misure nuove. Per quelle già fatte premi «Ricalcola i bassi» nel passo Salva: non serve rimisurare. Con un sub solo, senza casse che aiutano i bassi, o in stereo non cambia niente. Da confermare su impianti veri.
- **Correzione cassa singola, più chiara** (facoltativa). Un riquadro in alto dice sempre a che punto sei: sto misurando, misura non riuscita con «Riprova», misure finite ma non ancora applicate, applicata, spenta. Una tabella mostra ogni cassa prima e dopo. Il pulsante grande applica le misure fatte: prima diceva «Salta» e il lavoro si perdeva. In Misura e in Salva una riga dice se è compresa oppure no.
- **Le casse a due a due, prima e dopo**, dal 2.0 al 7.1 con fino a 6 sub: quanto una arriva dopo l'altra, quanto suona più forte e quanto si somma con il sub. Le coppie sbagliate si vedono subito.
- **Una cassa collegata al contrario si può girare da RoomCurve**, se non puoi sistemare i fili: premi «Girala con RoomCurve». Non succede mai da solo e si torna indietro con un pulsante.
- **Più chiaro**: i cursori del suono mossi da te si leggono come «Regolati da te», lo sfasamento avvisa che sposta il centro, e il controllo del rumore dice che dipende da stanza, microfono e volume, non dai filtri.
- **Il voto segue la curva che ascolti** (**cheekit56**). Cambiando la curva di ascolto in Volume, voto, cruscotto e rapporto mostrano i numeri di quella curva e del banco in uso. Il suono non cambia.
- **CamillaDSP: la grandezza dei blocchi si sceglie da un menu** (**Jordan Koehn**), 2048 o 1024, al posto della casella. Solo su Linux, di serie resta 2048.
- **Le calibrazioni salvate restano identiche**: non serve rifare la misura.

**English**

- **Test impulses always the same distance apart** (reported by **Mauro Ottonello**). With absolute silence between one impulse and the next, the Windows engine could put its reserve back in place with a jump of 10 thousandths of a second: the next impulse came out shifted and the test looked non-repeatable, with any filter. Now this happens only after 10 seconds of real silence. Music and films do not change. Tested on the computer, to be confirmed on his system.
- **Two or more subwoofers really work together**. To add them up, the program mistook the crossover cut for a dip to fill: in some rooms it flipped one sub and deep bass was lost. Not any more: in 24 tests on simulated rooms, with 2–6 subs, the bass is more even between seats and the subs help each other instead of cancelling. It applies to new measurements. For those already made, press “Recalculate the bass” in the Save step: there is no need to measure again. With a single sub and no speakers helping the bass, or in stereo, nothing changes. To be confirmed on real systems.
- **Single speaker correction, clearer** (optional). A box at the top always says where you are: measuring, measurement failed with “Try again”, measurements finished but not applied yet, applied, off. A table shows each speaker before and after. The big button applies the measurements you made: before, it said “Skip” and the work was lost. In Measure and in Save a line says whether it is included or not.
- **Speakers two by two, before and after**, from 2.0 to 7.1 with up to 6 subs: how much later one arrives, how much louder it is and how well it adds up with the sub. Wrong pairs are visible at once.
- **A speaker wired the wrong way round can be flipped by RoomCurve**, if you cannot fix the wires: press “Flip it with RoomCurve”. It never happens by itself and one button takes you back.
- **Clearer**: the sound sliders you moved are shown as “Set by you”, the phase shift warns that it moves the centre, and the noise check says that it depends on room, microphone and volume, not on the filters.
- **The score follows the curve you listen to** (**cheekit56**). When you change the listening curve in Volume, score, dashboard and report show the figures of that curve and of the bank in use. The sound does not change.
- **CamillaDSP: the block size is chosen from a menu** (**Jordan Koehn**), 2048 or 1024, instead of the box. Linux only, the default stays 2048.
- **Saved calibrations stay identical**: there is no need to measure again.

## 3.23.2 — 2026-12-29

**Italiano**

- **Il rumore di misura non resta più senza audio** (segnalato da Mauro Ottonello). Su Windows con WASAPI esclusivo o ASIO il motore poteva restare a secco per pochi millisecondi, più volte al secondo: il rumore strappava dalle casse e il punto non si salvava. Ora riceve l'audio più spesso e in misura tiene una riserva doppia. Provato al computer, da confermare con le schede vere.
- **I punti buoni non si buttano più**. A volte il suono era intero, ma il programma scartava il punto: il contatore interno faceva un passo falso, oppure microfono e scheda virtuale avevano orologi un po' diversi. Ora RoomCurve controlla il suono, non il contatore. Un pezzo perso davvero resta scartato.
- **Se un punto non si salva, RoomCurve dice perché**: suono interrotto davvero oppure campioni persi dal microfono. I numeri di ogni misura (scheda, collegamento, frequenza, buffer, interruzioni, carico) finiscono nel pacchetto debug.
- **Dinamica dei bassi, spazialità e intelligibilità della voce si sentono davvero** (segnalato da Mauro Ottonello). Prima, muovendo la levetta, il volume generale scendeva della stessa quantità e l'effetto spariva. Ora l'effetto è intero e vale anche con la correzione spenta. RoomCurve abbassa solo se il suono sta per superare il massimo. Se avevi già mosso queste levette, il suono sarà più forte di prima.
- **Ingresso ottico Toslink su RoomCurve OS** (Jordan Koehn), facoltativo e sperimentale. La scheda USB si riconosce da sola: non serve più scriverne il nome. Il ritardo dell'ingresso è più basso. Se la sorgente si ferma, cambia formato o la scheda si stacca, l'ingresso resta acceso, riprova ogni secondo e riparte da solo.
- **Una casella per chi usa questo ingresso**, solo su Linux con CamillaDSP e PulseAudio o PipeWire: passo Collega, «Canali, frequenza e programma CamillaDSP», «Ingresso Toslink: blocchi da 1024». Accesa, toglie un altro po' di ritardo. È spenta di serie: per tutti gli altri i blocchi restano da 2048 campioni, come prima, per evitare interruzioni su un computer carico.
- **Ancora da provare**: Jordan deve ancora fare la prova di 30 minuti senza interruzioni con una scheda vera e con questa versione. Finora ci sono solo prove automatiche e simulazioni al computer. Se senti stacchi, togli la spunta dalla casella e diccelo.
- **Calibrazioni salvate**: restano identiche, non serve rifare la misura. Schermate e manuale sono quelli della 3.23.1.

**English**

- **The measurement noise no longer runs out of audio** (reported by Mauro Ottonello). On Windows with exclusive WASAPI or ASIO the engine could run dry for a few milliseconds, several times a second: the noise broke up at the speakers and the point was not saved. It now receives audio more often and keeps twice the reserve while measuring. Tested on the computer, still to be confirmed with real cards.
- **Good points are no longer thrown away**. Sometimes the sound was whole but the program discarded the point: the internal counter made a false step, or microphone and virtual card had slightly different clocks. RoomCurve now checks the sound, not the counter. A piece that is really lost is still discarded.
- **If a point is not saved, RoomCurve says why**: a real dropout, or samples lost by the microphone. The figures of every measurement (card, connection, sample rate, buffer, dropouts, load) go into the debug package.
- **Bass dynamics, width and voice clarity can now really be heard** (reported by Mauro Ottonello). Before, moving the slider lowered the overall volume by the same amount and the effect disappeared. Now the effect is whole and works with the correction off too. RoomCurve lowers the volume only if the sound is about to exceed the maximum. If you had already moved these sliders, the sound will be louder than before.
- **Optical Toslink input on RoomCurve OS** (Jordan Koehn), optional and experimental. The USB card is recognised by itself: you no longer have to write its name. The input delay is lower. If the source stops, changes format or the card is unplugged, the input stays on, tries again every second and restarts by itself.
- **A box for those who use this input**, only on Linux with CamillaDSP and PulseAudio or PipeWire: Connect step, “Channels, sample rate and CamillaDSP program”, “Toslink input: 1024-frame blocks”. When on, it removes a little more delay. It is off by default: for everyone else the blocks stay at 2048 samples, as before, to avoid dropouts on a busy computer.
- **Still to be tested**: Jordan still has to do the 30-minute test without dropouts on a real card with this version. So far there are only automatic tests and computer simulations. If you hear dropouts, clear the box and tell us.
- **Saved calibrations** stay identical: there is no need to measure again. Screens and manual are those of 3.23.1.

## 3.23.1 — 2026-12-29

**Italiano**

- **Il tipo di correzione è sempre in vista** (segnalato da Mauro Ottonello). Al passo Ascolta, prima di Salva, scegli Equalizzatore, FIR fase minima (consigliata) o FIR fase mista: sotto ognuno una frase dice cosa fa, quando usarlo e quanto ritardo aggiunge. Subito sotto ci sono curva, aumento massimo 6, 9 o 12 dB, bassi e profilo. Cambiando una scelta, grafico, voto, bassi e volume massimo si rifanno subito sulle stesse misure. Anche «Vai lì» dell'Aiuto porta qui.
- **Rifare una calibrazione: il rumore di misura esce al volume giusto** (segnalato da Mauro Ottonello). Dopo una calibrazione il segnale usciva più basso, anche di 6, 9 o 12 dB, perché restava il volume massimo di quella di prima, pure con la correzione spenta. Ora rumore rosa, sweep, «Regola il volume», prova delle casse e verifica escono al volume delle prove, e una scritta lo dice. Finita o annullata la misura tornano banco, correzione, volume, muto e ritardo di prima. La prima volta il volume delle prove parte dalla forza che avevi: se è basso, premi «Regola il volume».
- **Importare un file .txt di filtri non blocca più il programma** (segnalato da Mauro Ottonello, correzione di Stefano Barucchi). Il riquadro compare con i suoi pulsanti e la lista nel DSP si aggiorna subito.
- **Inglese e tedesco completi**. «Incroci» e altre scritte erano rimaste in italiano, e in tedesco alcune erano in inglese.
- **Piccole correzioni**. In «Livelli, ritardi e consigli» sono andate via cinque schede che lì non facevano niente. «Regola il volume» funziona anche dopo una misura annullata.
- **Calibrazioni salvate**: filtri, livelli e ritardi restano identici se non tocchi niente. Non serve rifare la misura.
- **Provata al computer**: prove automatiche e simulazioni. Con casse, schede e microfoni veri è ancora da provare: dicci come va da te.

**English**

- **The correction type is always in view** (reported by Mauro Ottonello). In the Listen step, before Save, choose Equaliser, Minimum-phase FIR (recommended) or Mixed-phase FIR: below each one a sentence says what it does, when to use it and how much delay it adds. Right below are curve, maximum boost of 6, 9 or 12 dB, bass and profile. When you change a choice, graph, score, bass and maximum volume are worked out again at once on the same measurements. “Go there” in Help leads here too.
- **Calibrating again: the measurement noise plays at the right volume** (reported by Mauro Ottonello). After a calibration the signal came out quieter, even by 6, 9 or 12 dB, because the maximum volume of the previous one was still applied, even with the correction off. Now pink noise, sweep, “Set the volume”, speaker test and check play at the test volume, and a line says so. When the measurement ends or is cancelled, the previous bank, correction, volume, mute and delay come back. The first time, the test volume starts from the strength you had: if it is low, press “Set the volume”.
- **Importing a .txt filter file no longer freezes the program** (reported by Mauro Ottonello, fixed by Stefano Barucchi). The box appears with its buttons and the list in the DSP updates at once.
- **English and German complete**. “Crossovers” and other texts were still in Italian, and some German texts were in English.
- **Small fixes**. Five tabs that did nothing are gone from “Levels, delays and advice”. “Set the volume” works after a cancelled measurement too.
- **Saved calibrations**: filters, levels and delays stay identical if you do not touch anything. There is no need to measure again.
- **Tested on the computer**: automatic tests and simulations. It is still to be tried with real speakers, sound cards and microphones: tell us how it goes at your place.

## 3.23.0 — 2026-12-29

**Italiano**

- **Aspetto nuovo, da strumento professionale**. Menu stretto a sinistra con otto voci e, in alto, una fascia sempre visibile: banco attivo, stato dell'audio, volume, muto, ingresso, formato, correzione, stato e livelli di ogni cassa. La calibrazione resta in quattro passi. Le funzioni ci sono tutte: l'Aiuto le cerca per nome e «Vai lì» apre la pagina giusta. I colori diversi per argomento sono ora una scelta in Opzioni.
- **Un file rovinato non blocca più il programma**. Misure, progetti, preset e impostazioni si controllano a parte, con un pulsante per annullare, prima di toccare quello che c'è. La calibrazione di prima resta al sicuro e si rimette con un pulsante. Se RoomCurve si chiude male, quando lo riapri dice cosa stava facendo e propone di ripartire senza quel file, copiare l'errore o salvare il pacchetto debug: un solo file, senza password, audio o dati personali.
- **Scene e ritardo audio**. Nella pagina Volume un pulsante richiama banco, curva, profilo, ingresso, volume massimo, muto e ritardo audio. Il volume non sale mai da solo. Il ritardo audio, da 0 a 500 ms, sposta tutto il suono per le labbra e non tocca i ritardi delle casse.
- **Prova delle casse e verifica**. Una voce dice il nome del canale: rispondi se arriva dal posto giusto e RoomCurve trova cavi scambiati, canali spenti e uscite sbagliate. Dopo la calibrazione «Verifica con il microfono» dice con una frase se la correzione è arrivata alle casse, con voto e grafico prima e dopo, e mette vicini il valore calcolato e quello misurato. Se è peggio, un pulsante torna alla calibrazione di prima.
- **Copia completa e rapporto PDF**, in Salva. Un file solo con banchi, misure, curve, scene, opzioni e registro. Prima di ripristinarlo si controlla tutto; se è rovinato non cambia niente, e se il PC si spegne a metà torna com'era. Il rapporto mette in un PDF impianto, voto, grafici, livelli, ritardi, incroci e avvisi.
- **Registro eventi, blocco con PIN e pianta della stanza**. Il registro dice data, codice, causa e dove si sistema. Il PIN, facoltativo, evita modifiche per sbaglio: volume, banchi e scene restano liberi. La pianta mostra casse, distanze e il punto da misurare adesso.
- **Un punto con campioni persi non si salva più** (Stefano Barucchi). Se durante la misura con il rumore rosa la scheda perdeva qualche campione, il punto si salvava lo stesso con la curva sbagliata: in simulazione fino a 7 dB con 4 campioni persi e fino a 11 con 32. Ora RoomCurve se ne accorge e chiede di rifare solo quel punto. Le misure già salvate restano come sono. Un salto dentro lo sweep non si riconosce ancora.
- **Rumore di fondo controllato fascia per fascia** (Stefano Barucchi). Alla fine di «Regola il volume» RoomCurve ascolta la stanza in silenzio per 2,5 secondi e dice se la misura è abbastanza sopra il rumore, o a quali frequenze non lo è: per esempio per il ronzio di un frigorifero o di una ventola. È solo un consiglio: non cambia il volume e non ferma la misura. Resta in silenzio fino alla fine. Sul Mac, con l'ingresso del sistema, resta il numero unico di prima.
- **Ingresso ottico Toslink su RoomCurve OS** (Jordan Koehn), facoltativo e sperimentale: con una scheda USB CM6206 o simile RoomCurve riceve la musica stereo e il 5.1 in AC3 dal cavo ottico. Si installa a parte, con le istruzioni della guida, e nel programma per PC non cambia niente. Provato su una CM6206 vera. Se stacchi e riattacchi il cavo mentre suona un 5.1 può passare un colpo secco: fallo a volume basso. Dopo ogni avvio può mancare il primo secondo di musica stereo. Se la sorgente e la scheda non vanno proprio alla stessa velocità, ogni tanto può saltare un istante di suono: in simulazione, con lo 0,01% di differenza, un salto di 43 millesimi di secondo in 5 minuti e mezzo.
- **Calibrazioni salvate**: filtri, livelli e ritardi restano identici se non tocchi niente. Non serve rifare la misura.
- **Provata al computer**: prove automatiche, simulazioni e calcoli su misure vere. La verifica con il microfono, la prova delle casse, l'avviso sul rumore e quello sui campioni persi non sono ancora stati provati con casse, schede e microfoni veri. Dicci come va da te.

**English**

- **New look, like a professional instrument**. A narrow left menu with eight entries and an always visible band at the top: active bank, audio status, volume, mute, input, format, correction, status and the level of every speaker. Calibration is still in four steps. All the functions are there: Help finds them by name and “Go there” opens the right page. Different colours for each topic are now a choice in Options.
- **A broken file no longer freezes the program**. Measurements, projects, presets and settings are checked separately, with a button to cancel, before anything is touched. The previous calibration stays safe and can be put back with one button. If RoomCurve closes badly, when you reopen it it says what it was doing and offers to start without that file, copy the error or save the debug package: a single file, without passwords, audio or personal data.
- **Scenes and audio delay**. On the Volume page one button recalls bank, curve, profile, input, maximum volume, mute and audio delay. The volume never goes up by itself. The audio delay, from 0 to 500 ms, moves all the sound for lip sync and does not touch the speaker delays.
- **Speaker test and verification**. A voice says the name of the channel: answer whether it comes from the right place and RoomCurve finds swapped cables, channels that are off and wrong outputs. After the calibration “Verify with the microphone” says in one sentence whether the correction has reached the speakers, with score and graph before and after, and puts the calculated and the measured value side by side. If it is worse, one button goes back to the previous calibration.
- **Full copy and PDF report**, in Save. A single file with banks, measurements, curves, scenes, options and log. Before restoring it everything is checked; if it is damaged nothing changes, and if the PC turns off halfway it goes back as it was. The report puts system, score, graphs, levels, delays, crossovers and warnings in a PDF.
- **Event log, lock with a PIN and plan of the room**. The log gives date, code, cause and where to fix it. The optional PIN avoids changes by mistake: volume, banks and scenes stay free. The plan shows speakers, distances and the point to measure now.
- **A point with lost samples is no longer saved** (Stefano Barucchi). If the sound card lost a few samples while measuring with pink noise, the point was saved anyway with the wrong curve: in simulation up to 7 dB with 4 lost samples and up to 11 with 32. Now RoomCurve notices it and asks you to repeat only that point. Measurements already saved stay as they are. A jump inside the sweep is not recognised yet.
- **Background noise checked band by band** (Stefano Barucchi). At the end of “Set the volume” RoomCurve listens to the silent room for 2.5 seconds and says whether the measurement is far enough above the noise, or at which frequencies it is not: for example because of a humming fridge or a fan. It is only advice: it does not change the volume and does not stop the measurement. Stay quiet until the end. On the Mac, with the system input, the single number stays as before.
- **Optical Toslink input on RoomCurve OS** (Jordan Koehn), optional and experimental: with a CM6206 USB card or similar, RoomCurve receives stereo music and AC3 5.1 from the optical cable. It is installed separately, with the instructions in the guide, and nothing changes in the PC program. Tested on a real CM6206. If you unplug and replug the cable while a 5.1 source is playing, a sharp click can get through: do it at low volume. After every start the first second of stereo music may be missing. If the source and the card do not run at exactly the same speed, a moment of sound can drop out now and then: in simulation, with a 0.01% difference, one gap of 43 thousandths of a second in 5 and a half minutes.
- **Saved calibrations**: filters, levels and delays stay identical if you do not touch anything. There is no need to measure again.
- **Tested on the computer**: automatic tests, simulations and calculations on real measurements. The microphone verification, the speaker test, the noise message and the lost-samples check have not been tried yet with real speakers, sound cards and microphones. Tell us how it goes at your place.

## 3.22.2 — 2026-12-28

**Italiano**

- **Le casse spente non si correggono più.** Con un canale spento il microfono sentiva la distorsione e i resti dell'altra cassa, li prendeva per una misura buona, alzava quel canale di quasi 15 dB e abbassava di altrettanto quello che suonava bene. Ora il punto non si salva e una scritta rossa dice quale canale controllare: cavo, amplificatore e volume. Se una cassa è da 10 a 20 dB più debole della compagna, la misura si salva con un avviso. Vale con il rumore rosa e con lo sweep, per EQ, fase minima e fase mista. In una calibrazione riaperta, il canale che era spento resta com'è. Se hai misurato con una cassa spenta, rifai la misura.
- **Bassi corretti già di serie, con una misura nuova.** Un vuoto della stanza tra 50 e 80 Hz sembrava la fine della cassa, e sotto i 100 Hz non si correggeva quasi niente, nemmeno scegliendo 9 o 12 dB. Ora RoomCurve guarda se il suono torna più in basso. Con le misure di **Mauro Ottonello**, di serie con 6 dB: a 50 Hz da 0 a +3,0 dB, a 60 Hz da 0 a +5,5, a 70 Hz da 0 a +6,0, uguale a sinistra e a destra. Vale per fase minima, fase mista ed EQ. Se la cassa finisce davvero prima, sotto non si forza.
- **Riflessioni forti lette bene** (Stefano Barucchi): se il tavolo o una parete vicina rimandano il suono più forte di quello diretto, la curva usata per i calcoli partiva dalla riflessione e lasciava fuori il suono diretto. Nascevano picchi che nella misura non c'erano: potevano finire nei filtri e nel pareggio di livello tra sinistra e destra, e spostare il centro. Ora si parte sempre dal primo arrivo. In simulazione i picchi falsi, da 6 a 26 dB, tornano al livello normale e l'errore di livello tra le casse scende in media da 1,8 a 0,1 dB. Potrebbe essere uno dei motivi per cui le voci perdono il fuoco: è da confermare all'ascolto. I banchi salvati non cambiano; per averla riapri la calibrazione, ricalcola e salva, oppure misura di nuovo. Le misure fatte fino alla 3.19.0 si leggono come prima.
- **Pulsanti 6, 9 e 12 dB sempre in vista al passo Ascolta.** Premendoli, grafico, dB usati e volume massimo cambiano subito; anche il numero scritto a mano ora vale da solo, senza Invio. Sopra i 6 dB l'avviso compare una volta sola. Sotto i pulsanti c'è scritto quanto alza ogni cassa, a quale nota si ferma e perché: il massimo scelto, la protezione, un calo stretto o l'inizio della zona corretta. Per esempio: «A 50 Hz fermato a 7,9 dB per protezione, anche con 12».
- **Limiti più alti nei bassi, solo sbloccando i 9 o 12 dB e solo con una misura nuova**: 6 dB a 40 Hz, 8 a 50, 10 a 60 e 12 da 80 Hz a 1 kHz. Le protezioni restano sempre attive e chi non sblocca resta ai limiti di prima. Con le misure di **Mauro Ottonello**, con 12 dB da 30 Hz: a 50 Hz da 3,0 a 7,9 dB, a 60 Hz da 5,8 a 9,9, a 70 Hz da 7,6 a 8,8 a sinistra e 8,2 a destra. **Con 9 o 12 dB parti a volume basso. Se senti distorsione, colpi secchi o fruscii, abbassa subito e torna a 6 dB.** Va bene se ascolti da vicino e le casse hanno riserva.
- **La fase minima è la scelta consigliata**, senza ritardo aggiunto e senza pre-eco. La fase mista corregge la fase solo se nei punti misurati rende i bassi più asciutti; altrimenti lo scrive e usa gli stessi filtri della fase minima, senza ritardo in più. Se le voci perdono il fuoco, scegli la fase minima. Chi aveva già scelto la fase mista la ritrova, e per avere il controllo nuovo serve una misura nuova.
- **Dal confronto con StanzaEQ, di **Mauro Ottonello****: nei bassi i tagli seguono la misura più da vicino e i comandi agiscono subito. Tutto è riscritto dentro le scelte che c'erano già, senza copiare codice. I cali sottili, dove le onde si annullano, non si inseguono neanche con 480 punti di correzione.
- **Una cassa più debole non si corregge due volte.** Se una delle due casse era molto più piano, la differenza finiva sia nel livello sia nell'EQ: con 14 dB di differenza la cassa forte perdeva 7 dB di livello e circa altri 7 di EQ. Ora si corregge solo il livello.
- **Grafico del banco nella pagina Volume**: sinistra e destra stanno sulla stessa scala. Prima ognuna era riportata a zero da sola, e una cassa spenta sembrava forte come l'altra.
- **Banchi pareggiati a ogni volume** (Stefano Barucchi): vicino al volume massimo un ritocco di livello in più si perdeva e i banchi restavano diversi anche di 2–3 dB. Ora la differenza misurata resta uguale, e accendendo o spegnendo il pareggio il volume si aggiorna subito. Con il pareggio e un ritocco in più il volume massimo scende di quanto serve.
- **«9 dB» funziona davvero anche nei banchi vecchi** (Stefano Barucchi): un banco della 3.21.0 salvato a 9 dB suona come prima finché non lo tocchi. Premendo «9 dB» e salvando di nuovo, ora si sblocca davvero.
- **Riquadro del volume in Windows** (cheekit56): con il programma ridotto vicino all'orologio, il riquadro del volume sullo schermo ora ricompare anche dopo un po' di tempo. Da confermare su PC veri.
- **Aiuto e manuale con risposte nuove**: «canale spento», «12 dB ma non alza a 50 Hz», «480 punti ma non alza», «la fase mista perde il fuoco», «dove usa i punti misurati», un capitolo di domande comuni. L'Aiuto capisce meglio chi scrive in fretta o con errori e, se non trova, propone le tre domande più vicine. Le risposte vengono solo dal manuale, senza internet e senza IA.
- **Calibrazioni salvate**: filtri, livelli e ritardi restano identici se non tocchi niente. Per i bassi nuovi, i limiti nuovi e il controllo della fase serve una misura nuova.
- **Provata al computer, l'ascolto vero è ancora da raccogliere**: calcoli su misure di tre stanze vere e prove simulate. Dicci come suona da te: impianto, 6, 9 o 12 dB, se i bassi vanno bene e se senti distorsione.

**English**

- **Speakers that are off are no longer corrected.** With one channel off, the microphone heard the distortion and leakage of the other speaker, took them for a good measurement, raised that channel by almost 15 dB and lowered by the same amount the one that was playing correctly. Now the point is not saved and a red message says which channel to check: cable, amplifier and volume. If a speaker is 10 to 20 dB weaker than its partner, the measurement is saved with a warning. It applies to pink noise and sweep, and to EQ, minimum phase and mixed phase. In a reopened calibration, the channel that was off is left as it is. If you measured with a speaker off, measure again.
- **Bass corrected by default, with a new measurement.** A room dip between 50 and 80 Hz looked like the end of the speaker, and below 100 Hz almost nothing was corrected, not even when choosing 9 or 12 dB. Now RoomCurve checks whether the sound comes back lower down. With the measurements by **Mauro Ottonello**, by default with 6 dB: at 50 Hz from 0 to +3.0 dB, at 60 Hz from 0 to +5.5, at 70 Hz from 0 to +6.0, the same left and right. It applies to minimum phase, mixed phase and EQ. If the speaker really ends earlier, nothing is forced below that.
- **Strong reflections read correctly** (Stefano Barucchi): if the desk or a nearby wall sends the sound back louder than the direct one, the curve used for the calculations started from the reflection and left the direct sound out. Peaks appeared that were not in the measurement: they could end up in the filters and in the level match between left and right, and shift the centre. Now it always starts from the first arrival. In simulation the false peaks, from 6 to 26 dB, go back to the normal level and the level error between the speakers drops on average from 1.8 to 0.1 dB. It may be one of the reasons why voices lose focus: to be confirmed by listening. Saved banks do not change; to get it, reopen the calibration, recalculate and save, or measure again. Measurements made up to 3.19.0 are read as before.
- **6, 9 and 12 dB buttons always in view in the Listen step.** When you press them, the graph, the dB used and the maximum volume change at once; a number typed by hand now works by itself too, without Enter. Above 6 dB the warning appears only once. Under the buttons it says how much each speaker boosts, at which frequency it stops and why: the maximum you chose, the protection, a narrow dip or the start of the corrected range. For example: “At 50 Hz stopped at 7.9 dB for protection, even with 12”.
- **Higher bass limits, only when you unlock 9 or 12 dB and only with a new measurement**: 6 dB at 40 Hz, 8 at 50, 10 at 60 and 12 from 80 Hz to 1 kHz. The protections stay on at all times, and without unlocking the earlier limits stay. With the measurements by **Mauro Ottonello**, with 12 dB from 30 Hz: at 50 Hz from 3.0 to 7.9 dB, at 60 Hz from 5.8 to 9.9, at 70 Hz from 7.6 to 8.8 left and 8.2 right. **With 9 or 12 dB start at low volume. If you hear distortion, knocks or rustling, turn it down at once and go back to 6 dB.** It is fine if you listen from close up and the speakers have some reserve.
- **Minimum phase is the recommended choice**, with no added delay and no pre-echo. Mixed phase corrects the phase only if it makes the bass tighter at the measured points; otherwise it says so and uses the same filters as minimum phase, with no extra delay. If voices lose focus, choose minimum phase. If you had already chosen mixed phase you will find it as you left it, and the new check takes a new measurement.
- **From the comparison with StanzaEQ by **Mauro Ottonello****: in the bass, cuts follow the measurement more closely and the controls act at once. Everything is rewritten inside the choices that were already there, without copying code. Thin dips, where the waves cancel out, are not chased even with 480 correction points.
- **A weaker speaker is not corrected twice.** If one of the two speakers was much quieter, the difference ended up both in the level and in the EQ: with a 14 dB difference the louder speaker lost 7 dB of level and about another 7 of EQ. Now only the level is corrected.
- **Bank graph on the Volume page**: left and right share the same scale. Before, each one was brought to zero on its own, and a speaker that was off looked as loud as the other.
- **Banks matched at every volume** (Stefano Barucchi): near the maximum volume a positive level trim was lost and the banks stayed up to 2–3 dB apart. Now the measured difference stays the same, and turning matching on or off updates the volume at once. With matching and a positive trim, the maximum volume drops by as much as needed.
- **“9 dB” really works in old banks too** (Stefano Barucchi): a 3.21.0 bank saved at 9 dB sounds as before until you touch it. Pressing “9 dB” and saving again now really unlocks it.
- **On-screen volume in Windows** (cheekit56): with the program minimised next to the clock, the on-screen volume box now comes back even after some time. To be confirmed on real PCs.
- **Help and manual with new answers**: “a channel is off”, “12 dB but no boost at 50 Hz”, “480 points but it does not boost”, “mixed phase loses focus”, “where the measured points are used”, and a chapter of common questions. Help copes better with quick or misspelt writing and, if it finds nothing, offers the three closest questions. Answers come only from the manual, without the internet and without AI.
- **Saved calibrations**: filters, levels and delays stay identical if you do not touch anything. The new bass, the new limits and the phase check take a new measurement.
- **Tested on the computer, real listening still to be collected**: calculations on measurements of three real rooms and simulated tests. Tell us how it sounds at your place: system, 6, 9 or 12 dB, whether the bass is right and whether you hear distortion.

## 3.22.1 — 2026-12-27

**Italiano**

- **Banchi pareggiati davvero anche a volume pieno** (trovato e corretto da **Stefano Barucchi**): se un banco aveva un ritocco di livello in più, vicino al volume massimo il ritocco si perdeva e i banchi restavano diversi anche di 2–3 dB. Ora la differenza resta quella misurata a ogni volume. Con il pareggio acceso e un ritocco in più il volume massimo scende di quanto serve; a volume basso non cambia niente.
- **Il pareggio si aggiorna subito**: accendendolo, spegnendolo o cambiando i ritocchi il volume si ricalcola senza cambiare banco. Rifacendo il pareggio a volume pieno i ritocchi non crescono più a ogni giro (Stefano Barucchi).
- **Misure**: contano solo i filtri del banco in uso. Prima, a volume alto, un altro banco salvato poteva abbassare il segnale di prova, in un caso calcolato di 8 dB (Stefano Barucchi).
- **«9 dB» si sblocca davvero anche nei banchi della 3.21.0**: quei banchi mostravano 9 dB già scelto, ma correggevano meno, e premerlo non faceva niente. Ora «9 dB» risulta scelto solo se è sbloccato: premendolo compare l'avviso, la prima volta, e poi vale. Chi non tocca niente tiene il suono di prima (Stefano Barucchi).
- **Progetti salvati con più di 6 dB**: aprendoli compare l'avviso. Con «Torna indietro» il massimo torna a 6 dB, con «Ho capito, continua» resta il valore del progetto (Stefano Barucchi).
- **Volume sullo schermo in Windows** (**cheekit56**): con RoomCurve ridotto vicino all'orologio il riquadro a volte non compariva, anche se il volume cambiava. Ora si ricrea ogni volta che serve. Da confermare su PC veri.
- **Aiuto più bravo con chi scrive in fretta**: capisce parole senza accenti, tronche o con errori, per esempio «microfono nn va», «pipe wire» o «gihub». Se non è sicuro propone subito le tre domande più vicine. Il manuale ha un capitolo nuovo, «Domande comuni», con 27 risposte brevi: costo, collegamenti, HDMI e ottico, frequenze, misura che non riesce, PEQ o FIR, Spotify, televisore, Atmos e altri limiti. Le risposte vengono sempre e solo dal manuale, senza internet e senza IA.
- **Calibrazioni salvate**: filtri, livelli e ritardi restano identici a chi non tocca niente. Chi ha misurato con la 3.21.0, il rumore rosa e la scheda a 96 o 192 kHz deve ancora rifare la misura, come scritto nella 3.22.0.
- **Provato al computer, non ancora all'ascolto**: dicci come va. Su Mac serve macOS 13 o successivo; con macOS 11 o 12 resta sulla 3.16.21.

**English**

- **Banks really matched at full volume too** (found and fixed by **Stefano Barucchi**): if a bank had a positive level trim, the trim was lost near the maximum volume and the banks stayed up to 2–3 dB apart. The measured difference now holds at every volume. With matching on and a positive trim, the maximum volume drops by as much as needed; at low volume nothing changes.
- **Matching updates at once**: turning it on or off, or changing the trims, recalculates the volume without changing bank. Repeating the matching at full volume no longer makes the trims grow each time (Stefano Barucchi).
- **Measurements**: only the filters of the bank in use count. Before, at high volume, another saved bank could lower the test signal, by 8 dB in one calculated case (Stefano Barucchi).
- **“9 dB” now really unlocks in banks from 3.21.0 too**: those banks showed 9 dB as already chosen but corrected less, and pressing it did nothing. “9 dB” is now shown as chosen only when it is unlocked: pressing it shows the warning, the first time, and then it applies. If you touch nothing, the sound stays as it was (Stefano Barucchi).
- **Projects saved with more than 6 dB**: opening them shows the warning. “Go back” sets the maximum to 6 dB, “I understand, continue” keeps the value of the project (Stefano Barucchi).
- **On-screen volume in Windows** (**cheekit56**): with RoomCurve in the tray the box sometimes did not appear, even though the volume changed. It is now created again each time it is needed. To be confirmed on real PCs.
- **Help copes better with hurried writing**: it understands words without accents, shortened or misspelt, for example “mic not workin”, “pipe wire” or “gihub”. If it is not sure it suggests the three closest questions at once. The manual has a new chapter, “Common questions”, with 27 short answers: cost, connections, HDMI and optical, sample rates, a measurement that fails, PEQ or FIR, Spotify, TV, Atmos and other limits. Answers always come only from the manual, without the internet and without AI.
- **Saved calibrations**: filters, levels and delays stay identical if you do not touch anything. If you measured with 3.21.0 using pink noise and a card at 96 or 192 kHz, you still need to measure again, as written in 3.22.0.
- **Tested on the computer, not yet by listening**: tell us how it goes. Mac needs macOS 13 or later; with macOS 11 or 12 stay on 3.16.21.

## 3.22.0 — 2026-12-27

**Italiano**

- **Corregge di più dove manca davvero** (segnalato da **Mauro Ottonello**, correzione di **Stefano Barucchi**): un rimbombo, per esempio a 40 Hz, non nasconde più il calo accanto, fra 60 e 80 Hz. Con le misure di Mauro, «Da 40 Hz» e 6 dB di massimo, il calo ora sale di 6,0 dB; prima 2,4–4,6. In automatico sale ancora solo di 1,5–2 dB, perché il programma crede che la cassa finisca lì: se sai che scende di più, scegli «Bassi: da dove correggere › Da 40 Hz».
- **Aumento massimo in vista, fino a 12 dB**: al passo Ascolta scegli 6, 9 o 12 dB. Sopra i 6 dB un avviso, una volta sola, spiega che casse e amplificatore lavorano molto più forte e di partire a volume basso. Il limite è 12 dB e le protezioni restano sempre attive. La scelta vale per il banco che salvi.
- **Bassi**: un rimbombo appena sopra il punto dove la cassa cala si taglia di nuovo, come nella 3.20.0. Sotto la zona corretta passa tutto, con ogni tipo di filtro. Vale per le calibrazioni nuove (Stefano Barucchi).
- **Se hai misurato con la 3.21.0 con il rumore rosa e la scheda a 96 o 192 kHz, rifai la misura**: i bassi erano letti male, fino a 5 dB di errore. A 44,1 e 48 kHz andava già bene. Ora si legge anche il riverbero fino a circa 1 secondo (Stefano Barucchi).
- **Volume a 0 dB**: ora agiscono anche il pareggio fra banchi e il «Livello» in meno, e un ritocco in più non supera il volume massimo. **Chi con la 3.21.0 aveva un ritocco in meno sentirà un volume più basso a 0 dB**: prima quel ritocco non agiva (Stefano Barucchi).
- **Banchi pareggiati anche a 0 dB**: con il pareggio acceso, due banchi salvati dalla 3.21.0 in poi che alzano in modo diverso ora suonano uguali anche a volume pieno, abbassando il più forte. Con un banco solo non cambia niente.
- **Ogni banco vecchio passa da 2 a 6 dB di aumento massimo alla sua prima misura nuova.** Chi con la 3.21.0 aveva scelto apposta 2 dB può ritrovare 6 una volta: rimesso a 2, resta (Stefano Barucchi).
- **Una strada sola, più chiara**: i quattro passi Collega, Misura, Ascolta, Salva, e sotto la riga «Dopo aver salvato» con Volume, Toni, Suono, Livelli, Stato e prove, Analizzatore, DSP e Opzioni. **Ogni argomento ha il suo colore di sfondo**, chiaro e scuro, idea di Mauro Ottonello.
- **Niente doppioni**: alcune funzioni hanno cambiato posto, nessuna è sparita. Esportare e importare: solo in Salva › Esporta. Prova delle casse: in Misura › Livelli. Flusso del segnale: in Volume › Livelli. Volume di riferimento come al cinema: in Volume › Stato e prove. EQ della cassa a mano: nella pagina Correzione della cassa. Avvio da solo dell'audio: in Opzioni › Ascolto e avvio.
- **Menu in alto corretti**: passando con un clic da un menu aperto a quello accanto, il secondo si richiudeva subito (segnalato da Mauro Ottonello). Le voci grigie ora dicono perché. Nelle finestre basse la barra in alto copriva «Chiudi» nel grafico grande delle misure.
- **Schermate intere anche su schermi piccoli**: i quattro passi e Volume stanno in una schermata anche a 1366×768. La linea Obiettivo si spegne dove RoomCurve non corregge più, e una frase lo dice. «Salva» senza misure mostra i banchi già salvati.
- **Aiuto e manuale aggiornati**: l'Aiuto risponde anche a «si sente poco», «corregge poco» e «ho messo 6 dB ma non alza». Per il microfono parte da quello USB, poi parla delle schede a due ingressi. Il manuale segue i nuovi posti delle funzioni.
- **Linux** (segnalato da El_Duderino): quando CamillaDSP non riesce ad aprire Loopback o la scheda, ora si legge il motivo vero e cosa fare. La strada più semplice è scegliere «PulseAudio / PipeWire» al passo Collega.
- **Calibrazioni salvate**: filtri, livelli e ritardi restano identici a chi non tocca niente. Ricalcolando una misura fatta con la 3.21.0 il risultato può cambiare.
- **Provato al computer, non ancora all'ascolto**: aiutaci a provarlo e dicci come va. Su Mac serve macOS 13 o successivo; con macOS 11 o 12 resta sulla 3.16.21.

**English**

- **It corrects more where something is really missing** (reported by **Mauro Ottonello**, fixed by **Stefano Barucchi**): a boom, for example at 40 Hz, no longer hides the dip next to it, between 60 and 80 Hz. With Mauro's measurements, “From 40 Hz” and a 6 dB maximum, the dip now rises by 6.0 dB; before it was 2.4–4.6. On automatic it still rises by only 1.5–2 dB, because the program thinks the speaker ends there: if you know it goes lower, choose “Bass: where to start correcting › From 40 Hz”.
- **Maximum boost in plain sight, up to 12 dB**: in the Listen step you choose 6, 9 or 12 dB. Above 6 dB a warning, shown only once, explains that speakers and amplifier work much harder and to start at low volume. The limit is 12 dB and the protections are always on. The choice belongs to the bank you save.
- **Bass**: a boom just above the point where the speaker rolls off is cut again, as in 3.20.0. Below the corrected range everything passes, with every filter type. New calibrations only (Stefano Barucchi).
- **If you measured with 3.21.0 using pink noise and a card at 96 or 192 kHz, measure again**: the bass was read wrongly, by up to 5 dB. 44.1 and 48 kHz were already fine. Reverberation up to about 1 second is now read too (Stefano Barucchi).
- **Volume at 0 dB**: bank matching and a lower “Level” now work there too, and a higher trim never goes above the maximum volume. **If you had a lower trim in 3.21.0, 0 dB will be quieter**: that trim had no effect before (Stefano Barucchi).
- **Banks matched at 0 dB too**: with matching on, two banks saved from 3.21.0 on that boost differently now sound equally loud at full volume as well, by lowering the louder one. With a single bank nothing changes.
- **Each old bank goes from 2 to 6 dB of maximum boost at its first new measurement.** If you chose 2 dB on purpose in 3.21.0 you may find 6 once: set it back to 2 and it stays (Stefano Barucchi).
- **One clearer path**: the four steps Connect, Measure, Listen, Save, and below them the “After saving” row with Volume, Tone, Sound, Levels, Status and tests, Analyser, DSP and Options. **Each topic has its own background colour**, light and dark, an idea by Mauro Ottonello.
- **No duplicates**: some functions moved, none is gone. Exporting and importing: only in Save › Export. Speaker test: in Measure › Levels. Signal flow: in Volume › Levels. Cinema reference volume: in Volume › Status and tests. Speaker EQ by hand: on the Speaker correction page. Starting the audio by itself: in Options › Listening and startup.
- **Top menus fixed**: clicking from one open menu to the next closed the second one at once (reported by Mauro Ottonello). Greyed-out items now say why. In low windows the top bar covered “Close” in the large measurement graph.
- **Whole pages on small screens too**: the four steps and Volume fit in one screen even at 1366×768. The Target line fades where RoomCurve no longer corrects, and a sentence says so. “Save” without measurements shows the banks already saved.
- **Help and manual updated**: Help also answers “too quiet”, “it corrects too little” and “I set 6 dB but it does not boost”. For the microphone it starts from the USB one, then covers cards with two inputs. The manual follows the new places of the functions.
- **Linux** (reported by El_Duderino): when CamillaDSP cannot open Loopback or the card, you now read the real reason and what to do. The easiest way is to choose “PulseAudio / PipeWire” in the Connect step.
- **Saved calibrations**: filters, levels and delays stay identical if you do not touch anything. Recalculating a measurement made with 3.21.0 may give a different result.
- **Tested on the computer, not yet by listening**: help us try it and tell us how it goes. Mac needs macOS 13 or later; with macOS 11 or 12 stay on 3.16.21.

## 3.21.0 — 2026-12-27

**Italiano**
- **Cruscotto**, su idea di **Mauro Ottonello**: la pagina Volume mostra insieme i quattro banchi di memoria, il volume con le regolazioni e un grafico grande con la curva di ingresso, quella di uscita e quanto la correzione alza e abbassa. Ogni banco dice i suoi numeri, si cambia con un clic e si può confrontare con un altro.
- **Una modalità sola**: non ci sono più Semplice ed Esperto. I quattro passi propongono la scelta giusta e tutte le regolazioni sono lì. Le tue calibrazioni restano com'erano.
- **Menu in alto**: File, Configura, Strumenti e Info, con le scorciatoie, al posto della colonna a sinistra. Le pagine stanno in una schermata, con un gruppo di comandi per volta. Non manca niente di quello che c'era.
- **Misure più precise**: di serie c'è il «Rumore rosa veloce», a righe alterne (metodo di **Mauro Ottonello**, da StanzaEQ), con tutte le casse insieme e circa 8 secondi a punto in stereo. Lo sweep resta e prende i tempi tra le casse con lo stesso metodo, quindi con la stessa precisione: un salto dell'orologio del microfono non sposta più una cassa rispetto all'altra. Tolto il rumore rosa di prima. Provato in simulazione, da confermare su impianti veri.
- **Bassi con più mordente, solo nelle calibrazioni nuove**: l'aumento massimo di base passa da 2 a 6 dB, con le protezioni sempre attive. «Bassi: da dove correggere» serve se RoomCurve scambia un buco della stanza per la fine della cassa.
- **Bassi profondi sempre interi, solo nelle calibrazioni nuove**: sotto la zona corretta il suono passa tutto, senza cali, con ogni tipo di filtro e con i bassi coordinati. Prima un rimbombo tra 20 e 30 Hz poteva togliere qualche dB anche più in basso. Misurato nel motore da 10 a 40 Hz, da confermare con un sub vero.
- **Volume più pieno con la correzione, solo nelle calibrazioni nuove**: il margine contro la distorsione è un volume massimo e non abbassa più chi ascolta piano; in stereo la correzione suona allo stesso livello dell'audio senza correzione (prima 3 dB più piano).
- **Regolazioni del suono**, dal programma StanzaEQ di **Mauro Ottonello**, con il suo consenso: dinamica dei bassi, spazialità, voce, centratura, fase, tempi e livelli, più quantità e punti di correzione. Tutto spento di base; alcune ci sono solo su Windows.
- **Tre strumenti di cheekit56**: Flusso del segnale (cosa esce da ogni uscita), Qualità della misura punto per punto, EQ della cassa a mano (facoltativo, spento di base).
- **Strumenti in più, facoltativi**, di **cheekit56**: prova di più sub sulle misure, un incrocio uguale per tutti, tabella «Chi aiuta chi» per i bassi per canale, pareggio del volume tra due banchi senza microfono, scene di ascolto, prova di un compressore. Se non li apri non cambia niente.
- **Aiuto dentro il programma**: il pulsante «Aiuto» è in alto a destra, in ogni schermata. Scrivi la domanda con parole tue e RoomCurve la cerca nel manuale della stessa versione, senza internet e senza intelligenza artificiale. Mostra solo pezzi veri del manuale con il loro capitolo. «Apri nel manuale» va a quel punto, «Vai a…» porta alla schermata. Ci sono anche le domande più comuni già pronte. Quando lo chiudi sei esattamente dov'eri. La ricerca può sbagliare: se la risposta non è quella giusta, prova con altre parole.
- **Ticket dall'Aiuto**, idea di **Stefano Barucchi**: se la risposta non c'è, «Scrivi il problema» prepara la segnalazione con versione, sistema operativo, schermata e domanda fatta. Un pulsante copia il testo e apre GitHub, dove lo incolli. Puoi registrare anche un messaggio vocale, al massimo 2 minuti: resta sul tuo computer e lo alleghi tu. RoomCurve non manda niente da solo. Serve un account GitHub gratuito e le segnalazioni sono pubbliche. Dal browser del telefono il messaggio vocale non c'è, il testo sì.
- **Un livello per ogni subwoofer**, di **cheekit56**, su Windows: con 2 o più sub ognuno ha il suo cursore e il suo tasto di prova, con scritta l'uscita a cui è collegato. Se non li tocchi seguono la regolazione automatica del primo; muovendone uno a mano cambia solo quello. «Abbassa in ascolto» abbassa un sub da 0 a −20 dB nella calibrazione in uso. Da confermare su impianti veri: la prima volta prova a volume basso.
- **Tasti volume e avvio più sicuri**, di **cheekit56**, tutto spento di base (Opzioni): passo dei tasti da 0,5, 1, 1,5 o 2 dB; F1 e F2 al posto dei tasti volume, per le manopole che mandano quelli (finché è acceso non funzionano negli altri programmi); avvio in muto; limite di volume all'avvio; un limite in più per ogni banco.
- **Guadagno e picco nella prova dei livelli**, di **cheekit56**: mentre una cassa suona una riga mostra il segnale di prova, il volume e il picco digitale sull'uscita. Serve a cercare un guasto: non dice quanto è forte il suono in stanza.
- **ASIO diretto, sperimentale**, di **cheekit56**, solo Windows e spento di base (Collega): usa solo il driver ASIO scelto, senza passare da un'uscita di Windows. È per le schede che in Windows compaiono come tante uscite stereo. Non è ancora stato provato su schede vere: se non parte, togli la spunta.
- **RoomCurve OS: riquadro per i ricevitori aggiuntivi, sperimentale**, di **Jordan Koehn**: chi installa a parte un altro ricevitore audio ne vede stato, codice di abbinamento e brano. RoomCurve non contiene, non avvia e non configura questi componenti. Senza componenti il riquadro non compare, e nel programma normale non c'è.
- **Grafici ingranditi**: lasciano libera la barra in alto, così Aiuto si può premere sempre.
- **Calibrazioni salvate: stesso suono**. Chi non tocca niente manda all'audio gli stessi filtri, livelli e ritardi della 3.20.0.
- **Manuali, sito e immagini aggiornati** in italiano e inglese. Il manuale tedesco è in revisione: per ora con l'interfaccia in tedesco l'Aiuto mostra i pezzi del manuale inglese, e lo dice.
- **Provato al computer, non ancora all'ascolto**: aiutaci a provarlo e dicci come va. Su Mac serve macOS 13 o successivo; con macOS 11 o 12 resta sulla 3.16.21.

**English**
- **Dashboard**, an idea by **Mauro Ottonello**: the Volume page shows together the four memory banks, the volume with its adjustments and a large graph with the input curve, the output curve and how much the correction raises and lowers. Each bank shows its numbers, changes with one click and can be compared with another.
- **One mode only**: Simple and Expert are gone. The four steps suggest the right choice and every setting is there. Your calibrations stay as they were.
- **Menus at the top**: File, Set up, Tools and Info, with shortcuts, instead of the column on the left. Pages fit in one screen, with one group of controls at a time. Nothing that was there is missing.
- **More accurate measurements**: the default is “Fast pink noise”, interleaved (method by **Mauro Ottonello**, from StanzaEQ), with all speakers together and about 8 seconds per point in stereo. The sweep stays and takes the timing between speakers with the same method, so with the same accuracy: a jump of the microphone clock no longer shifts one speaker against the other. The previous pink noise is gone. Tested in simulation, to be confirmed on real systems.
- **Stronger bass, only in new calibrations**: the default maximum boost goes from 2 to 6 dB, with the protections always on. “Bass: where to start correcting” helps when RoomCurve mistakes a room dip for the end of the speaker.
- **Deep bass always whole, only in new calibrations**: below the corrected range all the sound passes, with no drop, with every filter type and with coordinated bass. Before, a boom between 20 and 30 Hz could take a few dB away further down too. Measured in the engine from 10 to 40 Hz, to be confirmed with a real sub.
- **Fuller volume with the correction, only in new calibrations**: the margin against distortion is a maximum volume and no longer turns down people who listen quietly; in stereo the correction plays at the same level as the audio without correction (it was 3 dB lower).
- **Sound settings**, from the StanzaEQ program by **Mauro Ottonello**, with his consent: bass dynamics, width, voice, centring, phase, timing and levels, plus correction amount and points. All off by default; some are available only on Windows.
- **Three tools by cheekit56**: Signal flow (what leaves each output), Measurement quality point by point, Speaker EQ by hand (optional, off by default).
- **More tools, optional**, by **cheekit56**: trying several subs on the measurements, one crossover for all, a “Who helps whom” table for per-channel bass, volume matching of two banks without the microphone, listening scenes, a compressor trial. If you do not open them nothing changes.
- **Help inside the program**: the “Help” button is at the top right on every screen. Type your question in your own words and RoomCurve looks it up in the manual of the same version, without the internet and without artificial intelligence. It only shows real passages of the manual with their chapter. “Open in the manual” goes to that point, “Go to…” takes you to the screen. The most common questions are ready to press. When you close it you are exactly where you were. The search can be wrong: if the answer is not the right one, try other words.
- **Ticket from Help**, an idea by **Stefano Barucchi**: if the answer is not there, “Write the problem” prepares the report with version, operating system, screen and the question you asked. One button copies the text and opens GitHub, where you paste it. You can also record a voice message, 2 minutes at most: it stays on your computer and you attach it yourself. RoomCurve sends nothing by itself. You need a free GitHub account and reports are public. From a phone browser the voice message is not available, the text is.
- **A level for each subwoofer**, by **cheekit56**, on Windows: with 2 or more subs each one has its own slider and test button, with the output it is connected to. If you do not touch them they follow the automatic level of the first one; moving one by hand changes only that one. “Lower while listening” lowers a sub from 0 to −20 dB in the calibration in use. To be confirmed on real systems: try it at low volume the first time.
- **Volume keys and a safer start**, by **cheekit56**, all off by default (Options): key step of 0.5, 1, 1.5 or 2 dB; F1 and F2 instead of the volume keys, for knobs that send those (while this is on they do not work in other programs); start muted; volume ceiling at start-up; an extra ceiling for each bank.
- **Gain and peak in the level test**, by **cheekit56**: while a speaker plays, a line shows the test signal, the volume and the digital peak at the output. It helps to find a fault: it does not say how loud the sound is in the room.
- **Direct ASIO, experimental**, by **cheekit56**, Windows only and off by default (Connect): it uses only the chosen ASIO driver, without going through a Windows output. It is for cards that Windows shows as many stereo outputs. It has not been tested on real cards yet: if it does not start, untick it.
- **RoomCurve OS: box for receiver add-ons, experimental**, by **Jordan Koehn**: if you install another audio receiver separately, you see its status, pairing code and track. RoomCurve does not contain, start or configure these add-ons. Without add-ons the box does not appear, and it is not in the normal program.
- **Enlarged graphs**: they leave the top bar free, so Help can always be pressed.
- **Saved calibrations: same sound**. If you do not touch anything, the audio gets the same filters, levels and delays as in 3.20.0.
- **Manuals, website and pictures updated** in Italian and English. The German manual is being reviewed: for now, with the German interface, Help shows the passages of the English manual, and says so.
- **Tested on the computer, not yet by listening**: help us try it and tell us how it goes. On Mac, macOS 13 or later is required; with macOS 11 or 12 stay on 3.16.21.

## 3.20.0 — 2026-12-26

**Italiano**
- **Misura più corta**: al punto 1 le passate di controllo sono brevi (in stereo da circa 32 a 23 secondi). Il punto dopo parte da solo con un conto alla rovescia di 15 secondi, che puoi cambiare o fermare con «Ferma il conto» o Esc. In Salva e in Volume, «Rifai con le stesse scelte» ti porta subito a Misura.
- **Sinistra e destra allineate sulla fase del suono diretto**, solo per le misure nuove. Se il calcolo è dubbio restano gli arrivi di prima, e lo dice. Meglio almeno 5 punti. In 240 stanze simulate l'errore tipico è 0,01 ms; all'ascolto deve ancora essere confermato.
- **Rumore rosa veloce, sperimentale**, accanto allo sweep: tutte le casse suonano insieme e un punto dura meno di 8 secondi. Nasce da un'idea di **Mauro Ottonello** (StanzaEQ). Per ora è provato in simulazione: lo sweep resta la scelta consigliata.
- **Bassi profondi interi**: con un picco della stanza vicino a 20 Hz i filtri FIR continuavano a togliere anche sotto (5 dB a 12 Hz). Ora la correzione finisce tra 20 e 16 Hz. Vale per le misure nuove.
- **Audio più pulito su Windows** (segnalato da **Mauro Ottonello**): la velocità di lettura non insegue più i pacchetti dell'audio, che aggiungevano distorsione. Con la correzione spenta, la stessa frequenza e orologi uguali i campioni passano identici. Provato in simulazione, da confermare sulle schede vere.
- **Misure più fedeli**, di **Stefano Barucchi**: i bassi intorno ai 30 Hz si leggevano 1–2 dB più bassi del vero; un avviso segnala l'arrivo del sub dubbio; il ritardo della scheda non viene più scambiato per distanza. I filtri importati da REW con Q, notch e migliaia entrano giusti, e la coerenza dell'analizzatore non segna più quasi 0 con una cassa perfetta.
- **Protezioni con gli aumenti forti**: oltre 2 dB valgono i limiti alle basse frequenze, i buchi stretti si riempiono al massimo di 2 dB e il volume scende di quanto alzano i filtri. Una nuova calibrazione «Decisa» suona circa 3 dB più piano: è normale.
- **Impianti 2.1, profilo Notte e filtri stretti corretti**, di **Stefano Barucchi**: in 2.1 i bassi dei film erano 3 dB troppo forti e la musica con All Channels saltava di 3 dB; in Notte un suono a sinistra scivolava verso il centro; con i filtri stretti il volume scendeva troppo poco. **Valgono solo per le calibrazioni salvate da questa versione in poi.** Per averle su una vecchia, aprila con «Riapri e modifica» e salvala di nuovo.
- **Calibrazioni salvate: stesso suono**. Chi non tocca niente manda all'audio gli stessi filtri, livelli e ritardi della 3.19.0, in tutti gli impianti e i profili.
- **Scorciatoie da tastiera**, di **cheekit56**, spente di base (Opzioni): Ctrl+Alt+1–4 cambia calibrazione, Ctrl+Alt+F/M/W/C cambia curva, anche con RoomCurve nascosto. Con la tastiera italiana non toccano € e @. Con alcune straniere sì: in quel caso lasciale spente.
- **La curva scelta sul desktop**, di **cheekit56**, spenta di base (Opzioni): compare per un paio di secondi quando cambi curva, o con Ctrl+Alt+G.
- **Livelli e misura più sicuri**, di **cheekit56**: la prova a mano dei livelli parte e si ferma senza scatti, e se il computer perde un pezzo di audio il punto non viene salvato e lo dice.
- **Più facile da leggere**: grafici grandi con gli stessi colori ovunque e una frase semplice sotto, titoli del DSP più grandi, riquadri che restano aperti. La **Correzione della cassa** è una scheda facoltativa di Misura. Il riquadro «Fatto» sparisce da solo.
- **Avviso «centrale e subwoofer scambiati» corretto**: scattava anche con i cavi giusti, quando il rumore della stanza riempiva gli alti del canale del sub. Ora serve che a un'altra cassa manchino davvero gli alti.
- **Installazione su Windows**: su alcuni PC la prima installazione silenziosa si chiudeva senza installare niente. Corretto. Gli aggiornamenti non erano toccati.
- **RoomCurve OS pronto da scaricare, sperimentale**: un'immagine per PC e una per Raspberry Pi a 64 bit (Pi 2 v1.2, 3, 4, 5, 400, 500, Zero 2 W). Trasforma un piccolo computer in un correttore comandato dal browser di telefono o tablet, con il microfono di misura collegato alla macchina. Provate solo in macchina virtuale, non ancora su un Raspberry vero. RoomCurve OS è di **Jordan Koehn**. I modelli a 32 bit (Pi 1, Zero, Zero W, Pi 2 v1.1) non sono supportati.
- **Uscita per iPod, sperimentale**, di **Jordan Koehn**: per RoomCurve OS, separata e spenta di base. Non provata su un apparecchio vero.
- **Manuali, sito e immagini aggiornati** in italiano e inglese. Su Mac serve macOS 13 o successivo; con macOS 11 o 12 resta sulla 3.16.21.

**English**
- **Shorter measuring**: at point 1 the check passes are short (in stereo from about 32 to 23 seconds). The next point starts by itself after a 15-second countdown, which you can change or stop with “Stop the countdown” or Esc. In Save and in Volume, “Redo with the same choices” takes you straight to Measure.
- **Left and right aligned on the phase of the direct sound**, only for new measurements. If the calculation is doubtful the arrivals are used as before, and it says so. At least 5 points are better. In 240 simulated rooms the typical error is 0.01 ms; it still has to be confirmed by listening.
- **Fast pink noise, experimental**, next to the sweep: all speakers play together and a point takes less than 8 seconds. It comes from an idea by **Mauro Ottonello** (StanzaEQ). So far it has been tested in simulation: the sweep remains the recommended choice.
- **Deep bass left whole**: with a room peak near 20 Hz the FIR filters kept cutting below it too (5 dB at 12 Hz). The correction now ends between 20 and 16 Hz. This applies to new measurements.
- **Cleaner audio on Windows** (reported by **Mauro Ottonello**): the reading speed no longer chases the audio packets, which added distortion. With the correction off, the same sample rate and equal clocks, samples pass through identical. Tested in simulation, to be confirmed on real sound cards.
- **More faithful measurements**, by **Stefano Barucchi**: bass around 30 Hz was read 1–2 dB lower than it is; a warning tells you when the sub arrival is doubtful; the sound card delay is no longer mistaken for distance. Filters imported from REW with Q, notches and thousands separators are read correctly, and the analyser coherence no longer shows almost 0 with a perfect speaker.
- **Protections with strong boosts**: above 2 dB the low-frequency limits apply, narrow dips are filled by 2 dB at most, and the volume goes down by as much as the filters go up. A new “Strong” calibration plays about 3 dB quieter: this is normal.
- **2.1 systems, Night profile and narrow filters fixed**, by **Stefano Barucchi**: in 2.1 film bass was 3 dB too loud and music with All Channels jumped by 3 dB; in Night a sound on the left slid towards the centre; with narrow filters the volume was lowered too little. **This only applies to calibrations saved from this version on.** To have it on an older one, open it with “Reopen and edit” and save it again.
- **Saved calibrations: same sound**. If you do not touch anything, the audio gets the same filters, levels and delays as in 3.19.0, with every system and profile.
- **Keyboard shortcuts**, by **cheekit56**, off by default (Options): Ctrl+Alt+1–4 changes calibration, Ctrl+Alt+F/M/W/C changes curve, even with RoomCurve hidden. On some keyboards (Spanish, Portuguese, Swiss, Belgian, Nordic, UK) they take over characters typed with AltGr, such as @ or €: in that case leave them off.
- **The chosen curve on the desktop**, by **cheekit56**, off by default (Options): it appears for a couple of seconds when you change curve, or with Ctrl+Alt+G.
- **Safer levels and measuring**, by **cheekit56**: the manual level test starts and stops without jumps, and if the computer drops a piece of audio the point is not saved and it says so.
- **Easier to read**: large graphs with the same colours everywhere and a plain sentence below, larger DSP headings, boxes that stay open. **Speaker correction** is an optional tab of Measure. The “Done” box goes away by itself.
- **“Centre and subwoofer swapped” warning fixed**: it also appeared with the right cables, when the noise of the room filled the highs of the sub channel. Now another speaker must really be missing its highs.
- **Installing on Windows**: on some PCs the first silent installation closed without installing anything. Fixed. Updates were not affected.
- **RoomCurve OS ready to download, experimental**: one image for PC and one for 64-bit Raspberry Pi (Pi 2 v1.2, 3, 4, 5, 400, 500, Zero 2 W). It turns a small computer into a corrector controlled from the browser of a phone or tablet, with the measurement microphone connected to the machine. Tested only in a virtual machine, not yet on a real Raspberry Pi. RoomCurve OS is by **Jordan Koehn**. 32-bit models (Pi 1, Zero, Zero W, Pi 2 v1.1) are not supported.
- **iPod output, experimental**, by **Jordan Koehn**: for RoomCurve OS, separate and off by default. Not tested on a real device.
- **Manuals, website and pictures updated** in Italian and English. On Mac, macOS 13 or later is required; with macOS 11 or 12 stay on 3.16.21.

## 3.19.0 — 2026-12-25
- **Quattro passi, sempre in alto: Collega, Misura, Ascolta, Salva.** Il pulsante grande che va avanti è uno solo, sempre nello stesso posto; se manca qualcosa, una riga lo dice. Si torna indietro quando vuoi, le misure restano.
- **Semplice: una domanda alla volta**, con la risposta giusta già proposta. Titolo e riquadri sono grandi e al centro. Il resto sta sotto «Cambia» o «Vedi i dettagli», e i dettagli della curva sono leggeri: quelli completi sono in Esperto.
- **Ascolti prima di salvare**: finite le misure vedi il voto prima e dopo e premi «Ascolta prima» e «Ascolta dopo» con la tua musica. È una prova: se non salvi, tutto torna com'era.
- **Mai più silenzio** (richiesta di ManCaveAudio): quando il programma lavora dice «Sto…», poi «Fatto», cosa manca e cosa fare adesso. «Cosa è stato fatto» apre il registro. Vale per misure REW, calcolo, salvataggi ed esportazioni.
- **Misure di REW più facili**: si caricano da Microfono o da Misura. RoomCurve dice quante casse e quanti punti ha riconosciuto, cosa manca, e va avanti senza chiedere il microfono.
- **Test e misura leggono lo stesso canale del microfono** (segnalato da Mauro Ottonello: test destro e sinistro a posto, misura solo a sinistra). Con un ingresso stereo la barra sommava i due canali e la misura ne leggeva uno solo. Ora funziona anche il microfono nell'ingresso 2, e se hai scelto il suono del PC invece del microfono RoomCurve lo dice. Se una cassa è esclusa dalla misura c'è scritto, con il pulsante per rimetterla. **La correzione è provata in simulazione: resta da confermare sulla Scarlett di Mauro.**
- **L'audio parte da solo quando apri RoomCurve** (segnalato da Mauro Ottonello), se è tutto a posto; altrimenti dice cosa manca. Lo fermi quando vuoi e si può togliere.
- **Una curva di ascolto per ogni calibrazione salvata**, di **cheekit56**: Salvata, Piatta, Musica, Calda o Cinema senza rimisurare, anche per chi calibra in Semplice. La prima volta il calcolo dura qualche secondo.
- **Esperto ordinato in schede**: ogni pagina è divisa per compito e «? Spiegazioni» accende e spegne i testi. Un solo pulsante «Importa da REW» e avvisi uguali riuniti in una riga. Il Sinottico ora si chiama **Volume**, Input è il passo **Collega**.
- **Ogni cosa una volta sola**, in Semplice e in Esperto: i passi stanno solo in alto, a sinistra ci sono solo le pagine e il riquadro dell'audio (stato, Ferma l'audio, con e senza correzione). Calibrazione e curva di ascolto si scelgono nella barra in alto di Volume. Tolti solo i doppioni, nessuna funzione.
- **Volume più chiaro**: a schermo volume, bilanciamento e profilo; bassi, alti, dialoghi e All Channels sono sotto «Regolazioni», che anche chiusa dice cosa hai cambiato. Testi più grandi.
- **Esperto ha anche** la curva per la tua stanza, L e R separati e «Tutte le misure» nel passo Ascolta, che prima erano solo in Semplice.
- **Errori che dicono cosa fare**, con il pulsante giusto accanto.
- **RoomCurve OS e Bluetooth: sperimentali**, facoltativi e separati, di **Jordan Koehn**. RoomCurve OS è un mini PC Linux che fa solo la correzione, comandato dal browser, con l'uscita rimessa sulla scheda giusta da **Stefano Barucchi**. Il Bluetooth è spento di base, si accende per 120 secondi quando lo chiedi, e gli adattatori USB non sono provati. Il programma normale non cambia.
- **Calibrazioni salvate**: suonano come prima, con gli stessi dati mandati all'audio della 3.18.0. La nuova strada è provata al computer e in simulazione: dicci come ti trovi.
- **Corretto**: ripristinando una copia normale sopra una calibrazione che usava l'aumento fino a 12 dB, restava acceso il margine di volume di quella scelta.
- **Linux**: il controllo delle schede audio non dipende più dalla lingua del sistema.
- **Manuali e immagini rifatti** in italiano e inglese. Su Mac serve macOS 13 o successivo; con macOS 11 o 12 resta sulla 3.16.21.

## 3.18.0 — 2026-12-24
- **La grafica si adatta allo schermo**: tutta la finestra si ingrandisce o si rimpicciolisce da sola, dal Full HD al 4K, anche con il testo di Windows ingrandito. In 4K riempie lo schermo invece di restare piccola. In Full HD e in 4K a pieno schermo le pagine stanno senza barre di scorrimento; in finestre molto piccole la barra può ancora comparire. In **Opzioni › Grandezza** trovi *Adatta allo schermo* (di partenza) e *Normale*, che lascia tutto grande come prima.
- **La finestra ricorda grandezza e posizione**: la prima volta si apre a schermo pieno, poi come l'hai lasciata.
- **Sinottico senza vuoti**: «Suono» sta sotto il volume e le barre dei livelli occupano lo spazio che avanza. Le funzioni sono le stesse.
- **Pagina Curva in Esperto più ordinata**: grafico più grande e comandi in cinque schede (Canali, Curva, Bassi, Correzione, Vista). «? Spiegazioni» mostra o nasconde i testi di aiuto. «Rinforzo bassi», «Inclinazione alti» e «Crea la curva con questi valori» sono sempre tutti visibili.
- **Via «Tende automatiche»**: era un doppione. Ora c'è una scelta sola, **Dove correggere**: solo bassi fino a 300 Hz, solo bassi fino a 500 Hz, tutta la gamma. Quella attiva è evidenziata, ed è la stessa di «Correggi fino a» in Semplice.
- **«Tutta la gamma» ora corregge davvero tutta la gamma**: in Esperto, con intensità Normale, la correzione si fermava lo stesso a 500 Hz. Le calibrazioni salvate suonano come prima: cambia qualcosa solo se riapri la calibrazione, la scegli e salvi di nuovo.
- **Pulsanti con nomi chiari**: «Annulla l'ultima modifica», «Rimetti la modifica», «Togli tutte le modifiche». Il nome della curva è scritto una volta sola e intero, gli slot vuoti non compaiono più due volte e «Istantanea» si accende solo quando ne hai scattata una.
- **Aumento massimo fino a 12 dB, solo in Esperto** (dalla proposta di Mauro Ottonello). **È una scelta da Esperto: chi non la tocca non cambia niente.** Il valore di serie resta 2 dB e le calibrazioni salvate suonano identiche. Si sblocca in Curva › Correzione, dopo un avviso da confermare.
- **Le protezioni dei 12 dB, sempre attive**: al massimo 3 dB sotto i 50 Hz, 6 dB a 60 Hz, 9 dB a 80 Hz, 12 dB da 100 Hz a 1 kHz, poi sempre meno fino a 3 dB da 6 kHz in su. Il limite vale per la somma di tutti i filtri, correzione della cassa compresa. I buchi stretti non si riempiono mai. Il volume scende da solo di quanto alzano i filtri, sub compreso, per non saturare: è normale sentire più piano.
- **Attenzione con i 12 dB**: chiedono fino a 16 volte la potenza. Se senti distorsione, colpi secchi o fruscii, abbassa subito e premi «Torna ai limiti normali», poi risalva lo slot. La funzione è provata in simulazione; le prove d'ascolto su impianti diversi devono ancora arrivare.
- **VB-CABLE per chi inizia** (Windows): se manca o è guasto, in cima a Input c'è un riquadro con «Scarica e installa VB-CABLE», preso solo dal sito ufficiale VB-Audio con controllo della firma. Prima, su alcuni PC, il pulsante non compariva. **Dopo l'installazione è consigliato riavviare il PC.** Al riavvio RoomCurve se ne accorge da solo e dice cosa manca: canali e scheda predefinita. Se non si scarica, lo scrive e dà il link. Chi ce l'ha già a posto non vede niente.
- **Controllo dei tempi da leggere**: in Esperto, passo Misura, una riga mostra per ogni cassa i tre arrivi del punto 1, lo scarto e il valore tenuto, e per ogni punto lo scivolamento tra microfono e scheda, corretto o no. «Copia i dati» li mette negli appunti e sono in cima al pacchetto per l'aiuto. I calcoli sono gli stessi; in Semplice compare solo l'avviso quando serve rimisurare.
- **L'avviso del ritardo di circa 45 ms** dei bassi per canale resta sempre in vista. Tradotti i testi che in inglese e tedesco erano rimasti in italiano.
- **Manuali aggiornati** in italiano e inglese, con le schermate nuove.
- **Chi non cambia niente sente come prima**: calibrazioni, profili, slot e misure restano e l'audio è identico. Su Mac serve sempre macOS 13 o successivo; con macOS 11 o 12 resta sulla 3.16.21.

## 3.17.0 — 2026-12-24
- **Mac: serve macOS 13 Ventura o successivo. Con macOS 11 o 12 resta sulla 3.16.21**: il nuovo Electron lì non parte. Se il programma ti propone la 3.17.0, non trascinarla in Applicazioni; se l'hai già fatto, reinstalla la 3.16.21: calibrazioni e dati restano.
- **Tutte le pagine in uno schermo 1920×1080 senza barre di scorrimento**, in Semplice e in Esperto. Con schermi più piccoli o testo ingrandito da Windows la barra può ancora comparire.
- **Sinottico con un solo volume**, grande e in alto. Via la scheda «Canali» e la seconda regolazione di livello dei profili. Se avevi già impostato un livello di profilo resta attivo e scritto lì, con il pulsante «Riporta a 0».
- **Ritardi, livelli delle singole casse, fase, muto e Solo** sono solo nella pagina **DSP** (Esperto), dove tabella, bassi, grafico e filtri ora sono affiancati.
- **Sei disegni delle sedute rifatti**, tutti con lo stesso stile e misure reali: poltrona, divano, scrivania, letto singolo, letto per due e sala. I punti stanno dove va davvero il microfono e i numeri non si sovrappongono da nessun lato.
- **Colori dei punti**: un solo punto giallo che pulsa per quello da misurare adesso, verdi quelli fatti, grigi quelli che mancano. Lo schermo si riconosce sempre.
- **La grafica nuova non tocca i calcoli audio**: cambia solo l'EQ parametrica quando la ricalcoli, come scritto sotto.
- **Electron aggiornato dalla 33 alla 45**: è la base che apre la finestra del programma, e la 33 non riceve più correzioni di sicurezza. Il motore audio e i calcoli non cambiano per questo.
- **Calibrazioni, profili, slot e misure restano** dopo l'aggiornamento. Puoi tornare alla 3.16.21 reinstallandola: i dati restano anche così.
- **EQ parametrica: «Aumento max» ora vale davvero**, di **Stefano Barucchi**, dalle osservazioni di Mauro Ottonello. Il limite valeva per ogni filtro e non per la somma: più filtri vicini potevano alzare molto oltre. Ora vale per la correzione intera, come nel FIR; anche il taglio massimo vale per la somma, con 0,5 dB di tolleranza. Le calibrazioni salvate suonano come prima finché non le ricalcoli; ricalcolando, i filtri parametrici saranno diversi.
- **Avviso «Ritardi non sicuri» su tutti i punti**, di Stefano Barucchi: prima guardava solo il punto 1, quindi rimisurando solo quello l'avviso spariva anche se gli altri punti erano vecchi.
- **Linux .deb: RoomCurve si apre su Ubuntu 24.04 e simili.** Il pacchetto non metteva un permesso richiesto da queste versioni e il programma non partiva; succedeva anche con la 3.16.21. L'AppImage non aveva il problema.
- **Restano come prima**: le finestre «Apri» ripartono dall'ultima cartella usata, «Copia» e «Incolla» funzionano, e su Linux con Wayland il programma continua a usare X11 (XWayland) quando c'è, così il riquadro e i tasti del volume lavorano come prima.
- **Non ancora dentro**: le curve di ascolto diverse per ogni slot, proposte da cheekit56, arriveranno in una versione successiva, dopo le correzioni e la prova all'ascolto.

## 3.16.21 — 2026-12-23
- **Ritardi e fase giusti con WASAPI esclusivo e ASIO** (trovato grazie alle misure di Mauro Ottonello): mentre si misurava, il motore cambiava di pochissimo la velocità del suono per seguire i due orologi. Così sinistra e destra potevano risultare sfasate di circa 3 ms o più anche a distanza uguale, e la fase della misura si sporcava. Ora durante le misure la velocità è fissa. L'ascolto non cambia. **Se hai calibrato in WASAPI esclusivo o ASIO, rimisura i punti e salva di nuovo.** In WASAPI condiviso le misure non passano dal motore. Provato in simulazione e con le autoverifiche del motore; la prova d'ascolto è in corso.
- **Avviso «Ritardi non sicuri»**: se il tempo salta durante la misura, se gli arrivi di sinistra e destra cambiano in modo impossibile da un punto all'altro, o se le misure sono state fatte in esclusivo o ASIO con una versione precedente, RoomCurve lo scrive in Curva e in Salva e attiva.
- **Misura spiega cosa succede**: alla fine di ogni punto la prima cassa suona di nuovo per controllare il tempo tra microfono e scheda. Ora è scritto mentre succede: non è un errore.
- **Pagine più corte**: in Calibrazione «Torna» e «Vai» ci sono una volta sola, sempre in vista in fondo. Microfono è su due riquadri. Nel Sinottico il volume c'è una volta sola e la pagina è più corta di un terzo, con tutte le funzioni di prima.
- **Tema scuro blu-grigio e immagine di sfondo**: in Opzioni scegli chiaro o scuro e, a parte, se vuoi un disegno leggerissimo della stanza dietro ai riquadri. Si parte con scuro e immagine; chi aveva già scelto un tema tiene il suo. Sul tema scuro le scritte piccole sono più chiare.
- **Correzione della cassa**: conta anche il soffitto. Ci sono due campi nuovi, altezza dell'altoparlante più alto e altezza del soffitto. I filtri già salvati delle altre casse restano quando ne aggiungi una. **Se con la 3.16.20 hai salvato il filtro di una cassa in alto**, controlla le altezze, salva di nuovo e rimisura la stanza. Se il computer perde un pezzo di audio durante la misura da vicino, RoomCurve la rifà da solo e, se succede ancora, lo dice.
- **Linux e Mac con CamillaDSP**: se CamillaDSP si ferma perché il computer è troppo carico, i tentativi di farlo ripartire tornano a zero dopo un minuto di funzionamento.
- **Manuali aggiornati** in italiano e inglese. Calibrazioni, profili e slot salvati restano e suonano come prima.

## 3.16.20 — 2026-12-23
- **Stesso percorso in Semplice ed Esperto**: i 7 passi hanno gli stessi nomi (Impianto, Microfono, Livelli, Posizione, Misura, Curva, Salva e attiva) e ci sono una volta sola, a sinistra. «Torna» e «Vai» sono sempre in vista e le misure fatte restano.
- **Correzione della cassa: ora si misura dentro RoomCurve** (sperimentale). Una cassa alla volta, a circa 1 metro, senza REW: RoomCurve sceglie il volume, mette la misura sul canale giusto e passa alla prossima. Le casse difficili si saltano, il sub resta fuori. Con il filtro acceso puoi rimisurare per controllo. L'import da REW c'è ancora. Sempre facoltativa e spenta di serie; non ancora provata su casse vere.
- **Misura più chiara**: gli import da REW e «Tutte le misure» sono subito in vista, uguali nelle due modalità. RoomCurve dice quale punto tocca adesso; a punti finiti la rimisura del punto 1 è un controllo facoltativo. Prima, con misure importate o riaperte, poteva scrivere «Prossimo, punto 1» anche se era già fatto.
- **Curva: scritto giusto fin dove si corregge**. Con «Correggi fino a 500 Hz» sotto il grafico c'era scritto fino a 20 kHz: era la scritta sbagliata, il filtro si ferma a 500 Hz. Ora le due cose coincidono, e una riga dice dove corregge forte e dove solo l'andamento largo. Il suono non cambia.
- **Input più semplice in Semplice**: in vista scheda virtuale, scheda vera, avvio e passo successivo. Collegamento, uscite ASIO, prova canali e taratura a 85 dB si aprono con un clic. In Esperto è tutto visibile.
- **Sinottico più ordinato**, senza colonna vuota, ed etichetta dei 20 kHz intera nel grafico DSP.
- **Crediti completi** anche in Impianto: Alessandro Orlandini, Mauro Ottonello e Stefano Barucchi, con la collaborazione di cheekit56.
- **I calcoli audio non cambiano**: calibrazioni, profili e slot salvati suonano come prima.

## 3.16.19 — 2026-12-22
- **Bassi coordinati più precisi**, di **Stefano Barucchi**: i conti ora si fanno sul filtro vero che suona, non su quello ideale. In 32 stanze simulate il miglioramento vero cresce di circa un quarto, e nessuna cassa d'aiuto supera più +6 dB rispetto al sub (prima fino a +7,8). Vale anche per l'EQ del sub.
- **Bassi «Per canale (sperimentale)»: limiti rispettati davvero**, di Stefano Barucchi: le protezioni di sub e casse si controllano sui filtri finiti.
- **Taratura a 85 dB più sicura**, di Stefano Barucchi: se il volume di registrazione del microfono è troppo basso la taratura non si salva, e RoomCurve dice di controllare il microfono invece di alzare l'amplificatore. Il fonometro si può usare sempre come controllo, con il pulsante «Annulla», e dopo la prova torna il volume di prima.
- **Correzione della cassa (sperimentale)**, di Stefano Barucchi: un filtro a parte per ogni cassa, da una misura fatta a circa 1 metro. È facoltativo e parte spento: finché non lo accendi non cambia niente. Usa solo il suono che arriva prima del primo rimbalzo; dopo averlo acceso RoomCurve ricorda di rimisurare la stanza. Il risultato mostrato è calcolato: non è ancora provato su casse vere.
- **Import da REW con frequenze diverse**, di Stefano Barucchi: importando insieme file a 44,1, 48 o 96 kHz il livello cambiava anche di 6 dB e gli alti calavano. Ora restano uguali. Se hai importato misure così, importale e salva di nuovo.
- **RoomCurve Server con Docker più affidabile**, grazie a **Jordan Koehn** (jordankoehn su GitHub), che ha scritto e proposto le correzioni: il container parte bene, le impostazioni restano salvate, il registro si legge con «docker logs» e si possono usare anche le uscite PulseAudio e PipeWire del PC. Grazie Jordan!
- **Linux: ogni canale dalla sua cassa**. Con PulseAudio e PipeWire il multicanale non funzionava bene: con 8 canali la correzione non partiva, con 6 il sub e i surround finivano nelle casse sbagliate. Ora è corretto fino al 7.1, provato registrando il suono canale per canale. Serve il pacchetto libasound2-plugins (Fedora: alsa-plugins-pulseaudio).
- **Grafico più pulito**: tolte le tende rosse. Fin dove si corregge è scritto sotto il grafico.
- **Grafico dell'equalizzatore in DSP più chiaro**, di Stefano Barucchi, su segnalazione di Mauro Ottonello: la legenda elenca solo le linee disegnate, con lo stesso segno, e nel tema chiaro la curva misurata si vede. Il grafico ora conta anche i filtri FIR: prima la correzione appariva piatta e «Dopo la correzione» uguale alla misura. Cambia solo il disegno, il suono resta quello di prima.
- **RoomCurve Server, modalità leggera** (sperimentale), di **Jordan Koehn**: gira solo con Node, senza Electron, con meno memoria. Dopo un riavvio la correzione riparte da sola, e comanda una pagina alla volta, così due dispositivi non si cancellano le impostazioni. È una scelta in più: il server di sempre resta, e serve per misurare con il microfono collegato al mini PC.
- **Le calibrazioni salvate suonano come prima**. Per avere i bassi coordinati nuovi apri la calibrazione e salvala di nuovo nello slot: non serve rimisurare. Sono calcoli, non ancora ascolti.

## 3.16.18 — 2026-12-22
- **Si vede se i bassi coordinati lavorano davvero**: ogni slot salvato ora dice se sono attivi, attivi solo sull'LFE, spenti dal calcolo oppure «in attesa, servono 3 punti misurati». Prima risultavano accesi anche quando non facevano niente, e i due slot suonavano uguali.
- **Avviso con l'incrocio spento**: con l'incrocio dei bassi spento i bassi coordinati lavorano solo sul canale LFE dei film; sulla musica stereo non cambia niente. Ora il programma lo scrive.
- **Bassi «Per canale (sperimentale)» rifatti**: partono dai bassi coordinati classici e li rifiniscono canale per canale, guardando insieme differenza tra i posti, curva e rimbombo. Prima ripartivano da zero e il rimbombo restava lungo. In 32 stanze simulate il rimbombo medio passa da 340 a 231 ms (classico: 280 ms); la differenza tra i posti è in media quasi uguale a prima, in alcune stanze un po' più grande. Sono calcoli, non ancora ascolti.
- **Mai peggio del classico nei punti misurati**: «Per canale» si tiene solo se è migliore e se posti e rimbombo non peggiorano; altrimenti restano i bassi coordinati classici.
- **«Per canale», due errori corretti**: con i bassi coordinati accesi i bassi uscivano circa 1,5 dB più deboli di quelli calibrati, e la scelta «Casse che aiutano» veniva ignorata (usava sempre tutte le casse).
- **Più protezione per il sub in «Per canale»**: al massimo 6 dB sopra il suo livello di partenza (prima 12), e sotto i 30 Hz al massimo 1 dB.
- **Se usi «Per canale»**, apri la calibrazione e salvala di nuovo nello slot per avere il calcolo nuovo: non serve rimisurare.
- **Traduzioni**: alcuni avvisi e suggerimenti che restavano in italiano ora sono tradotti in inglese e tedesco.
- **Tutto il resto suona come prima**: misure, profili e slot restano, e il calcolo classico non è cambiato.

## 3.16.17 — 2026-12-22
- **Livelli giusti anche con le casse vicine**: con le casse a circa 1 m e punti di misura larghi, alcuni punti finivano quasi addosso a una cassa e i livelli venivano sbagliati anche di 10 dB o più. Ora RoomCurve se ne accorge da solo (oltre 3 dB di differenza) e calcola i livelli, sub compreso, solo con i punti entro 35 cm dalla testa. Un avviso te lo dice. Le curve usano sempre tutti i punti. Con le casse lontane non cambia niente.
- **Sub al livello richiesto**: il livello del sub si calcola dopo l'EQ. Prima l'EQ tagliava i picchi e il sub usciva circa 1 dB più basso di quello scelto. Vale quando salvi di nuovo la calibrazione; con «Delicata» i livelli restano com'erano.
- **Sinottico › Canali corretto**: dopo una nuova calibrazione dello stesso slot il pannello mostrava ancora livelli e ritardi vecchi, e «Sovrascrivi lo slot» li salvava sopra quelli nuovi. Ora mostra sempre i valori veri, salva solo quelli che hai cambiato, e una prova non salvata non copre più la calibrazione nuova.
- **Se hai ricalibrato uno slot e poi premuto «Sovrascrivi lo slot»** con la 3.16.16 o prima, apri Calibrazione e salva di nuovo in quello slot: non serve rimisurare.
- **Misura di verifica più precisa**: i livelli «prima» e «dopo» sono quelli veri, senza il pareggio del volume. Durante la prova toni, bilanciamento, Notte e All Channels si spengono da soli e poi tornano com'erano. I file «Esporta per REW (prima e dopo)» hanno gli stessi livelli veri.
- **Arrivi e livelli misurati**: dopo la Misura di verifica, in Esperto (Curve e filtri › 3 · Prima e dopo) una tabella mostra quando arriva e quanto è forte ogni cassa, senza e con la correzione.
- **Import da REW con riferimento di tempo**: il sub veniva allineato male, anche di 8 ms. Ora è uguale a una misura fatta con RoomCurve. Se hai importato misure così, importale e salva di nuovo.
- **Avvisi sulla polarità**: sinistra e destra collegate al contrario tra loro vengono segnalate anche con un solo punto misurato, e non fanno più uscire falsi avvisi su centrale e surround.
- **Misure che potevano bloccarsi** se intanto toccavi un comando: corretto.
- **Misure, profili e slot restano**: dopo l'aggiornamento suonano come prima. Per avere i nuovi livelli apri la calibrazione e salvala di nuovo nello slot, senza rimisurare.

## 3.16.16 — 2026-12-22
- **Prima e dopo, una cassa alla volta** (richiesta di Mauro Ottonello): in Curva, nella scheda «3 · Prima e dopo» in Esperto e con il pulsante «📊 Prima e dopo» sotto il grafico in Semplice. Linea blu = prima (media dei punti senza correzione), verde = dopo (calcolata), gialla tratteggiata = obiettivo; sotto, la correzione da sola in dB: quanto alza o abbassa a ogni frequenza. Tocchi il grafico e leggi i valori; sotto c'è scritto di quanto abbassa e alza al massimo, il livello e il ritardo. Solo disegno: nessun calcolo cambia.
- **Ritardi controllati con 3 misure di fila al punto 1** (come fa Mauro Ottonello nel suo programma): i ritardi vengono solo dal punto 1, e lì ogni cassa suona 3 volte di fila. Se i ritardi tornano uguali (entro 0,1 ms, 0,5 ms per il sub) sono giusti; si tiene la mediana, così una passata storta non conta, e se differiscono RoomCurve avvisa di rimisurare. Il punto 1 dura circa 3 volte di più, gli altri punti come prima.
- **Ritardi giusti anche con microfono USB (UMIK-1) e scheda con orologi diversi** (idea di Mauro Ottonello): alla fine di ogni punto la prima cassa suona di nuovo con lo stesso segnale. RoomCurve misura quanto è scivolato il tempo tra microfono e scheda durante il punto e corregge gli arrivi di ogni cassa in proporzione. La stessa correzione va anche sulla fase di ogni cassa, così anche il sub (allineato con la fase) resta giusto. In simulazione, con un microfono a +60 o -100 ppm l'errore sui ritardi scende da più di 1 ms a meno di 0,1 ms. Con orologi sincroni (sotto 2 campioni) non cambia niente; oltre 0,3 ms al secondo è un salto, non uno scivolamento: non corregge e chiede di rimisurare il punto. Ogni punto dura circa 3,5 s in più.
- **Tolti zero, centratura del microfono e null test** (Mauro: in near field sbagliavano livelli e ritardi). Si misura subito, senza passi prima dei punti. Livelli e ritardi vengono solo dalle misure dei punti: ogni punto pesa allo stesso modo e L e R si allineano sugli arrivi misurati al punto 1.
- Restano i controlli automatici dalle misure su centrale, surround e sub, in cima al passo Misura, con il loro «Salta».
- **Tolte le maniglie rosse** del grafico di Curve e filtri, che tornavano al loro posto: la zona corretta è sempre quella automatica (le zone ai lati si vedono ancora).
- Per chi non usava zero e null test il calcolo è identico. Le misure già fatte restano: non serve rifarle, basta ricalcolare la correzione.

## 3.16.15 — 2026-12-22
- **Esportazioni delle misure tutte nella pagina Esporta** (Esperto), riquadro «Esporta le misure»: «Esporta per REW (prima e dopo)», «Invia a REW», «Per REW» ed «Esporta misure». Nel passo Misura restano le importazioni («Importa misure»).
- **Esporta per REW (prima e dopo)**: cartella 1 con PRIMA (media dei punti) e **DOPO calcolato** (con la correzione di Curve e filtri), che c'è sempre anche senza rimisurare; cartella 2 con PRIMA e DOPO misurato dalla Misura di verifica; cartella 3 con le misure dei punti.
- I .wav esportati sono alzati tutti dello stesso guadagno (il più forte a -6 dBFS) così si vedono anche in un editor; le differenze di livello tra i file restano quelle vere. Il LEGGIMI dice il guadagno e che vanno aperti in REW.
- Le misure già fatte restano dopo l'aggiornamento: non serve rifarle.

## 3.16.14 — 2026-12-22
- **Esporta per REW (prima e dopo)** (Esperto: nel passo Misura sotto «Importa / esporta misure», e in Curve e filtri › Prima e dopo accanto a «Misura di verifica»): una cartella da aprire in REW con «1 PRIMA - senza correzione» e «2 DOPO - con la correzione», la stessa cassa al punto 1 dalla Misura di verifica, allo stesso volume percepito, più «3 Misure della calibrazione - senza correzione» con tutte le misure dei punti. File .txt (risposta in frequenza con il file del microfono, come i grafici) e .wav (risposta all'impulso), nomi «PRIMA P1 L» / «DOPO P1 L», LEGGIMI in italiano e inglese. Le misure senza correzione si esportano anche prima di calibrare.
- La Misura di verifica salva anche la risposta all'impulso (stessa procedura di prima). Con una verifica fatta da una versione precedente prima e dopo escono solo in .txt.
- Manuale aggiornato all'interfaccia attuale, con le foto nuove. Corretto «‹ Torna a…» rimasto in italiano in inglese e tedesco.

## 3.16.13 — 2026-12-21
- **Uscita digitale codificata AC3 / E-AC-3** (sperimentale, solo Windows, Esperto › Input › «Uscita digitale codificata»): il 5.1 corretto viene codificato con FFmpeg (AC3 640 kbit/s, E-AC-3 1024 kbit/s) e mandato come IEC 61937 in WASAPI esclusivo (AC3: 2 canali 16 bit 48 kHz, ottica o HDMI; E-AC-3: 192 kHz, solo HDMI). Per gli amplificatori che accettano solo audio compresso. Spenta di serie; il percorso PCM (esclusivo, ASIO, condiviso) non cambia. Le misure passano dallo stesso percorso.
- Ritardo aggiunto circa 100–150 ms (codifica ~45 ms, riserva ~40 ms, uscita ~30 ms, più la decodifica dell'amplificatore), contato nel ritardo da dare al lettore video. Solo 5.1, niente 7.1 né Atmos.
- FFmpeg 6.1.2 ridotto (LGPL 2.1+, solo pcm_f32le, ac3, eac3, spdif), compilato da `build/ffmpeg-ac3.sh`; note in THIRD-PARTY.txt e FFmpeg-LICENSE.txt. Nessun logo o marchio Dolby nel programma.
- Autotest del motore `--test-bitstream` nei controlli di GitHub (pacchetti IEC 61937, tipo, cadenza, ritardo).
- Linux e Mac non ancora: su Linux manca un orologio comune tra cattura e uscita digitale, su Mac serve codice nativo e l'E-AC-3 verso l'HDMI non è aperto alle altre app.

## 3.16.12 — 2026-12-21
- **Audio con o senza correzione**: stato «Audio attivo con correzione» / «Audio attivo senza correzione» / «Audio fermo» con il tasto per passare dall'uno all'altro; prima della calibrazione «Correzione non ancora fatta» e «Audio con correzione» spento. In Input «Avvia l'audio» (o «Avvia l'audio con correzione» se c'è una calibrazione) e «Ferma l'audio».
- **Audio senza correzione = piatto**: passaggio diretto del motore (solo volume, allineato per il confronto), verificato sulla configurazione mandata al motore.
- **«Avvia l'audio con correzione»** premuto a mano riaccende la correzione se era rimasto «senza» (prima ripartiva senza); l'avvio automatico rispetta l'ultima scelta.
- **Annulla la misura**: la pagina si ridisegna all'inizio della misura, così il pulsante per fermarla compare subito (errore vecchio). Stesso per la prova dei cavi.
- **Salvare in qualsiasi slot da Curve e filtri**: gli slot vuoti non sono più spenti («vuoto, salva qui»), accanto a «Sovrascrivi lo slot e attiva» si sceglie un altro slot; sovrascrivere uno slot pieno diverso da quello in uso chiede conferma.
- **Livello solo con la correzione**: cursore «Livello» (−6…+6 dB, passo 0,1) nelle regolazioni del profilo, come bassi, alti e bilanciamento; «Audio senza correzione» resta piatto. Volume e livelli dei canali a passi di 0,1 dB.
- Assistente: il limite dei passaggi del manuale conta anche le righe vuote.

## 3.16.11 — 2026-12-21
- **Sinottico › Bilanciamento**: andava al contrario; ora «verso destra» abbassa la sinistra (centrale di metà) e viceversa.
- **Sinottico › Canali: livello e ritardo**: i valori si sentono subito; «Sovrascrivi lo slot» salva, «Ripristina i valori dello slot» annulla.
- **Zero, centratura e null test una volta sola per calibrazione**: l'impronta di scheda/microfono non dipende più dalla frequenza dell'audio non ancora aperto; non vengono richiesti cancellando o cambiando punto. Impronte vecchie ancora valide.
- **Misura**: corretto l'errore «Cannot read properties of undefined (reading 'pts')» che salvava il punto senza passare al successivo (doppia apertura dei microfoni).
- **Centro dell'immagine**: null test usato solo se coerente con gli arrivi del punto 1 (entro 0,12 ms), altrimenti avviso; ritocco del centrale sul fronte limitato a 0,25 ms e solo con punti concordi.
- **Scheda Misura**: doppio clic ingrandisce il disegno della poltrona, un clic lo rimpicciolisce; avviso del file di calibrazione solo in Microfoni. Tolta la scritta UMIK: file di calibrazione a 90° o 0°.
- Calcolo di livelli e ritardi confrontato con 3.14.0 e 3.15.2: risultati identici senza zero e null test.

## 3.16.10 — 2026-12-21
- **Bassi coordinati**: nuovo nome dei bassi coordinati; le altre casse aiutano il sub a togliere il rimbombo della stanza.
- Ogni profilo resta suo: Bassi coordinati, All Channels, Film/Musica/Notte, toni, volume, bilanciamento, muto, loudness, curva, FIR/PEQ, livelli e ritardi non si attivano negli altri profili cambiando avanti/indietro.
- Vecchi profili conservati e riconosciuti dai filtri salvati; backup/export per slot.
- DSP › Ascolto in casa: «All Channels» al posto di «Stereo su 5.1»; limitatore e margine automatico spenti di serie nei nuovi profili, scelte salvate intatte.

## 3.16.9 — 2026-12-21
- **Profili e slot indipendenti**: tutto diviso tra i profili. Ogni slot ricorda misure, bassi coordinati, curva, All Channels, profilo Film/Musica/Notte, toni, volume, bilanciamento, muto e loudness. Uno slot con bassi coordinati e uno senza, nessuna contaminazione cambiando profilo.
- Riaprendo uno slot si caricano solo le sue scelte/misure; risalvare non fa sparire i bassi coordinati. Backup/export per slot; conferma prima di sovrascrivere uno slot diverso da quello riaperto.
- Profili vecchi conservati; solo scheda, microfono e impianto fisico restano comuni.

## 3.16.8 — 2026-12-21
- **RoomCurve Server**: pacchetto separato (`server/`) per mini PC/Raspberry Pi Linux sempre acceso e senza schermo: avvio automatico systemd, controllo completo da browser sulla rete di casa con codice segreto, porta/codice stabili salvati sul server, Docker Compose come base per esperti. Grazie a George per l'idea.
- Programma normale intatto: senza `ROOMCURVE_SERVER=1`, desktop Windows/Mac/Linux identico alla 3.16.7.
- Da provare sul campo: schede USB 5.1/7.1 su mini PC/Raspberry Pi; prima prova a volume basso, solo rete di casa.

## 3.16.7 — 2026-12-21
- Controllo completo da browser al posto del Telecomando dal telefono: spento di serie, QR/link con codice segreto, solo rete di casa, interfaccia completa sincronizzata; microfono sul PC. Grazie a George per l'idea.
- All Channels sistemato meglio: frontali/surround/posteriori 0 dB, centrale voce +1,5 dB / stereo largo −1,5 dB, film 5.1 riempie posteriori 7.1, auto anche Mac/Linux CamillaDSP, LFE senza sub su tutte le casse, margine anti-saturazione −2 dB.
- Ripresa automatica quando la scheda audio viene scollegata e ricollegata, senza riavvio manuale della correzione.
- Livelli calibrazione di cheekit56 (pull #13): niente salto nascosto a −15 dB, segnale di prova −40/−3 dBFS, muto rispettato in misura.

## 3.16.6 — 2026-12-21
- **All Channels** replaces “Upmix to 5.1”: it was not true 5.1, so stereo now plays on every speaker at the
  same level — fronts, surrounds and rears at 0 dB, centre voice at 0 dB (centre = (L+R)/2), subwoofer still
  fed by bass management. No channel exceeds the input level, so no new clipping. Same matrix on Windows,
  macOS and Linux; saved “upmix on/auto” settings keep working.
- **Optional on-screen volume** by cheekit56 (pull request #12): “Show volume on screen” in Options › Listening,
  off by default; keyboard volume/mute keys work while RoomCurve sits in the tray, with a small dB bar that
  turns red on mute. Also fixes a 0 dB maximum-volume ceiling being replaced by +12.
- Credits: Alessandro Orlandini, Mauro Ottonello and Stefano Barucchi, with contributions from cheekit56.

## 3.16.5 — 2026-12-21
- **Clear path in the menu**: 1 · Input (cards and outputs) → 2 · Calibration (measure, save and activate) →
  3 · Synoptic (fine-tune listening). Analyser, DSP (Expert) and Options are below as extra features.
  First run opens on Input; with a saved calibration it opens on the Synoptic page.
- **Calibration navigation restored as Mauro wanted**: steps on the left always visible and clickable in Simple
  and Expert, steps clickable at the top too, “Back to… / Go to…” at the bottom of every step, “Start over”,
  back never blocked.
- **Measure without scrolling in Simple mode** (1360×900): the 3 preparations (Zero, microphone centring,
  L/R null test) sit before the points in three columns, each explained in one line — Zero feeds the real
  speaker distances and point weighting, centring puts the microphone in the true centre, the null test
  result sets the L/R delays — with a clear “Skip”. Distance/alignment details are in a collapsible box.
  Expert Measure, Synoptic, Analyser, DSP and Options compacted (pink-noise calibration and slot matching
  are now collapsible extra features in the Analyser).
- **Stereo → 5.1 upmix: surrounds fixed**. With real music (coherence ≈0.8) the surrounds sat about 9 dB
  below the fronts and were barely heard; now about 3–4 dB below — ambience present, not intrusive,
  centre voice kept out of the surrounds, surrounds never above the fronts (no new clipping). Fixed matrix
  on Mac/Linux likewise (about 3 dB → about 1 dB below the fronts with uncorrelated ambience).
- Fixed new-label translations (English/German were swapped), Guide reachable from Options.
- Bypass unchanged: correction/FIR off passes flat, with the Before/After level matching left as it was.

## 3.16.4 — 2026-12-21
- **New Synoptic page** that stays open after calibration: large volume with mute, balance, Film/Music/Night profiles with
  bass/treble/dialogue tones, input/output meters with saturation warning, per-speaker level and delay adjustable by hand with
  “Overwrite the slot”, vibration test, stereo-to-5.1 upmix.
- **Input page** (formerly Listening settings): input settings, channel test and reference-volume microphone calibration.
  Listening page no longer scrolls; Measure page compacted without scrolling.
- **Configurable ASIO outputs, also in Simple mode**: choose which physical output each speaker goes to (or “Not connected”),
  default is the standard order, conflicts are prevented, choice is saved and applies to calibration, levels and listening.
  Engine support added with tests, including surrounds on outputs 5–6.
- **Analyser kept and moved** after the Synoptic page: pink-noise cycle over all channels and a coherence check
  (sent noise vs microphone, 50 Hz–8 kHz). Curve page traces now match the before/after legend; DSP equaliser graph clearer
  (measured, corrected, applied correction); visible confirmation when the Zero calibration is done.
- **7-step wizard**: FIR step removed, mixed-phase FIR by default and active after calibration; minimum/linear/PEQ-only
  remain in Expert. Advanced windows removed from the wizard.
- **Safety cap in “Adjust automatically”**: the test signal is no longer pushed above −6 dBFS; if the microphone reads low,
  the message asks to check that the Windows microphone input volume is at 100 instead of turning the system up.
- Credits: Alessandro Orlandini, Mauro Ottonello and Stefano Barucchi, with the collaboration of cheekit56.

## 3.16.3 — 2026-12-21
- **RTA: bass levels corrected** (Stefano Barucchi, pull request #11): FFT bins at the edges of a third-octave band now count only
  for the part inside the band (`CAL.bandPower`). Before, bass bands read too high (about +1.9 dB at 20 Hz and +1.0 dB at 40 Hz
  at 48 kHz with ideal pink noise; more at 96 kHz). Ideal pink noise now reads flat across third-octave bands; regression test.
- This is now the latest/stable release, replacing 3.15.2 as the recommended download.

## 3.16.2 — 2026-12-18
- **Fix: Curve page did not open** (3.16.1) when layer B produced a surround/rear warning: the warnings were pushed to `out.warn`
  before it was created (`TypeError … reading 'push'`, seen in the user's log). They are now collected and added after; regression test.
- Wizard › System: the subwoofer selector now offers 1–6 subs (SW1–SW6), matching the advanced panel, the engine (S2..S6) and the
  "up to 7.1 + 6 subs" note; before it stopped at 4.  Manual screenshots updated.
- winget: manifest for `AlessandroOrlandini.RoomCurve` and the "Scheda winget" workflow, which on every stable release generates the
  updated manifest and tests it on a clean Windows runner. The 3.16.2 manifest was then submitted to Microsoft
  (microsoft/winget-pkgs pull request #510335) and is under review; RoomCurve is not in the winget catalogue yet.

## 3.16.1 — 2026-12-18
- **Layered phase for stereo and multichannel** (up to 7.1 + SW1–SW6; Atmos/height explicitly not supported in UI, tooltips and help):
  - **Zero** = the front's base reference (L by default), done once for all channels and subs.
  - **Layer A, front L/R**: 1 kHz null test unchanged (±0.5 ms, shallow-minimum warning).
  - **Layer B, C/surrounds/rears** (from the point IRs, `CAL.frontPhase`): centre aligned to the L+R average in 300–3000 Hz
    (residual delay beyond the arrival, applied only within ±1 ms and with normal polarity); surrounds/rears checked in 200–2000 Hz
    (polarity vote ≥ 70 % of points, residual delay tolerance 2 ms for room reflections) → warnings only, delays unchanged.
  - **Layer C, subs/bass management**: no 1 kHz null test; existing multi-sub coherence (support/MIMO) then sub/LFE group alignment to
    the front in the crossover band, shown with its result.
  - Per-channel and per-layer "Skip"; "Resume this step" clears skip flags and leftover messages; messages are reset when changing
    wizard step; completing a step clears its skip.
- Labels: explicit separation front L/R · centre/surrounds/rears · subs and bass management; "Crossover frequency … Hz" with the
  bass-management tooltip confirmed (IT/EN/DE).
- EQ/FIR logic unchanged. Tests for layer B (aligned centre, inverted centre/surround, no L/R, subs excluded), skip/reset, Atmos scope.

## 3.16.0 — 2026-12-17
- **Standard measurement sequence (with Mauro)**, mandatory before the points, each step with a non-blocking "Skip" (unusual cards,
  non-UMIK mics, e.g. Zoom F8 on Linux): **1) zero** at the grille (real distances + point weighting), **2) microphone centring** at the
  listening point (existing real-time L/R arrival tool), **3) 1 kHz null test on L/R**: tone on both → level stored → R polarity inverted
  → live search of R's delay for the minimum within ±0.5 ms around the measured arrival difference (coarse 50 µs, fine 5 µs, Goertzel at
  1 kHz). The result fixes R − L in the final delays (centre focus), keeps polarity normal, never makes delays negative, and is valid only
  for the same card/connection/mic. The optional "Real distances" panel and the weighting switch are removed (weighting applies with a
  valid zero).
- Multichannel: same acquisition for all active channels; levels follow the home standard (all mains at the same reference, LFE/sub
  handled separately — no fixed surround offset).
- UI: per-speaker crossover "General (80)" → "Crossover frequency 80 Hz"; tooltip "To enable it, go to bass management".
- EQ/FIR unchanged (waiting for Mauro's tests). Tests, EN/DE translations, update popup, manuals.

## 3.15.2 — 2026-12-17
- **Fix #10 — Linux/macOS with CamillaDSP: no way to choose the output.** The Listening page (which holds Correction › output card) was
  in the menu only after a calibration had been saved, while the wizard's System step said "choose the card in the Correction page".
  The route also redirected Listening/Analyzer to Calibration while no slot was saved (the "no microphone" + save slot workaround
  worked only because it creates a slot). Now Listening and Analyzer are always in the menu and reachable in CamillaDSP mode, the System step has its own **Output (real sound card)** selector
  (filled from the device list, refreshed when the list arrives, with errors shown), and "Start the correction" without an output
  refreshes the devices and opens the Listening page.
- **CamillaDSP version**: RoomCurve requires CamillaDSP **4** (4.0–4.1.x); **4.1.3** is the version tested in CI and recommended.
  The engine now checks `GetVersion` on connect: other major versions (5.x beta, which changes the websocket protocol, or ≤ 3) get a
  clear message. Download links point to the v4.1.3 release.
- **Linux download**: the app now suggests `camilladsp-linux-pulseaudio-amd64.tar.gz` (the plain `camilladsp-linux-amd64` is ALSA-only
  and cannot use the RoomCurve PulseAudio/PipeWire virtual card); that case gets its own explanation. Missing `pactl` message now
  shows the Fedora command too. README and manuals (IT/EN) state the supported version.

## 3.15.1 — 2026-12-17
- **Fix #9 — ASIO inherited the stereo WASAPI output mapping** (e.g. TOPPING E8x8 Pre, Windows output Playback 1/2): the engine took
  channel count and map from the Windows endpoint and padded the extra ASIO outputs with −1, so only L/R played. Now, once the driver
  passes its checks, ASIO uses the driver's channel count (up to 16) and an explicit output order — the same WAV 7.1 order used by
  WASAPI 7.1, CamillaDSP ("wav") and the manual: 1 L, 2 R, 3 C, 4 LFE, 5–6 rear, 7–8 side surround, 9+ free — then applies the extra-sub
  routing (EffMap). If ASIO fails, the Windows endpoint map and channel count are restored before falling back to WASAPI.
- Engine status now reports `outputBase` and the effective `outputMap` (also re-emitted as `outmap` when the sub routing changes);
  `map` is still the input map. New **Output map** row in Listening › Correction › Status.
- The Advanced sub selector uses the real output map of the running engine (WASAPI or ASIO) instead of the virtual input's WAV order,
  so an extra sub can no longer be put on an output already used by the surrounds.
- Tests: engine self-test in CI (ASIO 2/4/6/8/10 channels, sub routing, invalid entries) and app tests checking that the engine's
  ASIO order equals the selector/CamillaDSP order. Manuals updated (IT/EN). Thanks to cheekit56 for the detailed report.

## 3.15.0 — 2026-12-17
- **Point weighting from real distances (optional, Expert)**: with a valid zero, each point's weight in a speaker's average
  (EQ and levels) is multiplied by s(r, 3 m) / s(r, d), where s(r, x) = 20·log10(1 + r/x), d = speaker distance at point 1 and r =
  the point's nominal offset from point 1; clamped to 25–100 %. d ≥ 3 m → unchanged. Subs/bass channels excluded.
- Strictly optional: no zero, zero from another card/connection/mic/sample rate, measurements without distances, or the switch
  "Use the distances to weight the points" off → exactly the classic calculation. Delays and the "don't make it worse" rule unchanged.
- Edge cases: consistency check (|d_i − d_1| ≤ r + 0.25 m, otherwise standard weighting for that speaker, warned); speakers reading
  > 8 m (DSP/internal latency) flagged — overestimated distance moves weights toward 100 % (cautious); clipping during the zero warned.
- Zero box shows per-speaker weighting; update popup, manuals (IT/EN), EN/DE translations, unit tests for every case.

## 3.14.0 — 2026-12-17
- **Real speaker distances (optional, Expert › Calibration › Measure)**: a one-off "zero" — the microphone against the grille of one
  speaker (distance from the grille settable in cm) — gives the system latency; every point measured afterwards shows how far each
  speaker is: distance = (arrival − zero − latency change) × 343 m/s. Latency changes after a restart (browser output latency and the
  engine's measured latency) are subtracted, so the zero stays valid across restarts and correction stop/start; it is invalidated
  only when sound card, connection mode, microphone or sample rate change (fingerprint), and the box says so.
- Informational only: never changes levels, delays or filters and is never required to continue. Typical accuracy ±10–20 cm;
  active subs and DSP speakers may read farther because of their internal latency (stated in the box).
- Update popup explains how it works; manuals updated (IT/EN), translations EN/DE, unit tests.

## 3.13.1 — 2026-12-17
- Guided calibration (Position step, and Measure step before the second point): short practical reminder that near a speaker a few
  centimetres matter much more than far away (10 cm ≈ 1 dB at 1 m, ≈ 0.3 dB at 3 m; 20·log10 of the distance ratio), with home
  distances of 1 m, 3 m or more all treated as normal. Levels, delays and the calculation are unchanged. Manuals updated.

## 3.13.0 — 2026-12-17
- **Version** shown under the RoomCurve name (top left) and in Options › Configuration, read at run time from `app.getVersion()`
  (package.json), never hard-coded.
- **Analyzer microphone** ("Could not start audio source" = Chromium NotReadableError): before opening, the calibration microphone
  streams are released; one retry after 400 ms; if the saved device id is gone the available/default microphone is used and the user
  is told; errors become a persistent box naming the microphone and what to check (other programs, Windows exclusive control,
  48 kHz, replug) with a Retry button; a disconnected microphone stops the analyzer cleanly (track `ended`).
- **Analyzer in Simple mode** with the essential controls only (channels, noise level, microphone); path, SPL scale/reference,
  target curves, averaging, memory, pink-noise calibration and slot level matching are Expert-only.
- **Active bass**: supporting main speakers require ≥ 3 points measured with all of them and the sub (otherwise they are dropped and
  a message explains why); their lead over the sub is limited to 5 ms (extra subs keep −20…30 ms) so the main sub is not delayed
  away from its crossover alignment. Simple shows one line (seat-to-seat difference before → after); irregularity, EDT, MIMO,
  per-speaker level/delay/polarity/high-pass and the bass check are in Expert ("Technical details"). Text fixes.
- **Levels and distance (home, indoor only)**: levels stay the average of all measured points at the listening area (distance and
  room reflections are already in the measurement, no double compensation, no point excluded for being near or far). Only an
  informational warning when one point is > 9 dB louder than the median for a speaker. No-microphone mode (floor plan) now uses a
  room-like drop of ~3.6 dB per doubling of distance instead of the free-field 6 dB.
- **Curves and filters / Export (Advanced)**: side panels become an accordion (one open at a time; all closed at first in Expert),
  curve tools in a collapsible section, compact header (score, save, slots on one row), the graph height fits the window.
  Measured: no page scroll at 1366×768 and 1920×1080 in Simple; Expert Export fits, Expert Curves and filters fits with the panels
  closed (opening a long panel may scroll).
- Manuals: interface (version, Analyzer in Simple), Analyzer microphone errors, active bass prerequisites, home levels/distance,
  Advanced accordion; screenshots regenerated.

## 3.12.2 — 2026-12-17
- Active bass is now reachable in the wizard: Curve step, Subwoofer group (switch, which speakers help: front L/R or all, explanation,
  minimum-points hint, result box). Before it was only in Advanced › Bass management.
- Manual (IT/EN): new "Advanced: all the settings" section listing what the Advanced view contains (bass management, active bass and
  MIMO filters, several subs, correction type/intensity/limits, curve tools, measurement import and checks) and how to get back.

## 3.12.1 — 2026-12-17
- Graphs clip their curves to the plot frame (Curve, classic Measure, All measurements): curves below the scale no longer run over the
  axis labels and outside the box.
- All measurements › Single: the chosen points are checked against the current measurements every time the window opens (after a new
  import the old point selection could hide every curve: "Choose at least one channel and one point").
- Wizard header: the "☰ Step N of 8" row is removed; "Step N of 8" is a small label above the title and "Advanced" is a button on the
  right of the header. Manual screenshots updated.
- L and R: with L/R linking on, the two channels share one average above ~300 Hz for the correction, and the graph showed that shared
  curve for both (L looked identical to R, hidden under it). The graph, the score and the "don't make it worse" check now use each
  channel's own measurement; the correction stays linked. New option on the Curve page: "Correct L and R separately".
- "Don't make it worse" is a fixed rule (no switch), as in 3.12.0's final build.

## 3.12.0 — 2026-12-17
- **All measurements** window (Measure and Curve steps): single curves overlaid by channel and point (like REW), averages
  before/after/target, and a Subwoofer view with each sub (SW1…SW4) averaged over the points, their raw complex sum, the aligned sum
  before and after the correction and the target, 15–300 Hz zoom; smoothing 1/3…1/48 octave, values on hover.
- **Reopen and edit** saved calibrations: measurements and settings are stored with the slot (`cal-<id>.json`) and can be reopened
  in Curve without measuring again (calibrations saved before 3.12 have no stored measurements: a message says so).
- **Don't make it worse** (fixed rule, no switch): a main channel whose 1/3-octave deviation from the target is already < 1 dB, or
  that the correction would improve by less than 5%, is left untouched (identity FIR with the same latency, no PEQ; level and delay
  still set). The Curve page lists those channels.
- **REW .mdat**: decimated impulse responses (REW stores LF-only/sub sweeps at a lower rate, e.g. 1500 Hz) are now resampled to the
  card rate with a windowed sinc and the right gain — the CP750 LFE was ~30 dB too high before. Channel guess picks the first name
  present in the layout ("BL SL" → Ls in 5.1), dates like "Oct 16" or 16/10/2026 are no longer read as point numbers, sums ("L+R")
  default to "don't import". After an import the wizard goes straight to Curve, one point is enough, no microphone warnings.
- **Engine drift control**: the FIFO error is low-pass filtered (~0.3 s) and the integral is slow (2e-6 after a 4 s fast lock at
  2e-5), with a stronger proportional term. Simulated with bursty 10 ms capture packets and drifts from 0 to ±1500 ppm: resampling
  ratio wobble drops from ±600–900 ppm to ±40–60 ppm with the same FIFO margins.
- **Listening status**: delay averaged over ~5 s (shown in 5 ms steps) and drift over ~8 s with category hysteresis; the two
  explanation boxes keep a fixed height, so the page no longer moves.

## 3.11.1 — 2026-12-16
- **REW .mdat import** (Measure step, and Advanced › Measure): a safe reader written from the public Java Object Serialization
  stream specification reads only data (class names are just text, no code is loaded or run; size and count limits; clear error on
  broken files). Impulse responses, sample rate and start time are taken from each measurement; channel and point are suggested from
  the name (SW1…SW4 → LFE/Sub 1, Sub 2…4; P01…P14 → points 1…14), extra subs are added with a free output to check in System, and the
  "Room" layout (17 points) is chosen when more than the current points are needed. Tested with a 91 MB file (56 measurements,
  4 subs × 14 positions): read in ~0.2 s, dialog in ~0.5 s.
- **PEQ import**: the DSP "Import" button no longer says "File not valid" for a REW .txt: it reads it as PEQ filters. The PEQ reader
  accepts decimal commas, "LS 6dB"/"HS 12dB", "BW Oct", skips "None" filters, and UTF-16 files.
- **Status box** (Listening): delay and clock drift are smoothed (change only by ≥5 ms / ≥50 ppm), the total equals the sum of the
  parts, the box is redrawn only when its text changes, long explanations wrap on their own line without overlapping.

## 3.11.0 — 2026-12-16
- **Microphone question** in the System step: "Do you have a measurement microphone?" Yes / No; No opens the room floor plan
  (delays, estimated levels, crossovers, no EQ). (Includes 3.10.1, never published: "No microphone?" also in the Microphone step.)
- **Limiter off by default**, also in new calibrations and (one-time migration) in slots already saved; the automatic headroom keeps
  protecting from clipping. Simple explanation on the DSP page.
- DSP: "Use only the parametric EQ" removed; a badge shows which calibration correction is active (go back to the FIR step to change it).
- Save and activate: only one "Listen without correction" (left column); slot name shown in full (wraps) and clearly renamable.
- System: virtual outputs (CABLE, VB-Audio, Voicemeeter) hidden or marked "not the real output".
- Measure: the chosen point keeps its number visible, plus the green tick when measured.
- "Pink noise" no longer marked experimental (the sweep stays the default).
- Speed: the mixed-phase FIR design used two O(n²) 1/6-octave averages; now prefix sums (same result, ~3.3 s → 0.33 s per channel).
  App start with 9 measured points: 19 s → 3 s.
- No truncated texts: notes no longer clamped, long values wrap, the full text of a select that doesn't fit is shown below it.
- Listening: the output shows the real card in use; the delay is explained in parts (audio path + FIR filter + bass); clock drift now
  shows only the slow clock difference (ppm) with a plain explanation (≤200 normal, ≤1000 handled, above: check the rates).
- Analyzer: "No signal…" message on the graph when nothing arrives from the microphone.
- Export: optional short minimum-phase FIRs with a chosen number of taps (4096/2048/1024/1023/512), one per channel, with a README
  (levels and delays to set by hand). REW .mdat is not read (proprietary format): use WAV export or the REW API.
- Audyssey (.ady, on trial): shorter guide; verified it writes only the target curve into a copy and asks for a backup first.
- Raspberry Pi / CamillaDSP: safe path explained in the program, the export README and the manuals.
- Translations (EN/DE) and IT/EN manuals updated.

## 3.10.1 — 2026-12-16
- The no-microphone room planner (floor plan with draggable speakers and seat: delays, estimated levels, crossovers) was reachable only
  from the Advanced view; the guided steps now show "No microphone?" in the System and Microphone steps. Manuals updated.

## 3.10.0 — 2026-12-16
- **New look**: calibration steps listed vertically on the left (numbered, ticks on finished steps), logo colours (near-black,
  blue, yellow) in dark and light themes, rounded buttons, logo and "Created by Alessandro Orlandini and Mauro Ottonello" at the start
  and in Options. Correction status and a **FIR on/off** button at the bottom left (compare with and without the FIR filters).
- **New FIR step** between Curve and Save and activate: mixed-phase FIR (recommended, preselected), minimum-phase FIR, parametric EQ
  only, linear-phase FIR (amplitude only, new: symmetric FIR, constant delay of 4096 samples). Delays shown on the page are computed
  from the sample rate of the measurements. After "Save and activate" the correction turns on by itself (DSP on, FIR on, engine started
  if ready) with a large confirmation, or a clear "not active" box with a start button.
- **Multi-point averaging**: per frequency RoomCurve measures how much the points disagree (standard deviation in dB) and pulls the
  average towards the target where a deviation is small compared with that spread: deviations common to all points are corrected,
  position-dependent peaks and dips much less. Synthetic test: common 45 Hz peak −8.0 → −8.0 dB, position-dependent 110 Hz feature
  −2.4 → 0.0 dB; 9-point example data: 12% less correction with the same error from the target at the 9 points.
- System: speaker types on-wall/in-wall, soundbar, cinema speakers behind the screen; furnishing heavily furnished with bookcases,
  open to another room; both lists open upwards.
- Microphone: virtual inputs (VB-CABLE, stereo mix) listed last and marked "not a real microphone"; calibration file name with a green
  tick; warning without a calibration file.
- Levels: "Levels OK" / "Turn up the amplifier volume" result, note that the correction is off during the test, larger test-signal value.
- Position and Measure: "Only 3 points, quick"; next microphone position in centimetres from point 1; "✓ Point done" after each point;
  larger Measure button.
- Curve: explanation of the pink zone and red handles, larger legend, separate "Listen before" / "Listen after" buttons, "higher is
  better" under the room score, low reliability of the room curve explained.
- Save and activate: slots can be named before saving, levels/delays table one row per speaker with aligned columns.
- Export: FIRs ready at 44.1, 48, 88.2, 96, 176.4 and 192 kHz (one folder per rate, per channel and multichannel), README updated.
- DSP page: import of PEQ .txt files in REW, Topping and AutoEq format (Preamp, PK, LSC, HSC, HP, LP, OFF filters), channel chosen in a
  dialog, unsupported types reported.
- Manuals (IT/EN) and translations (EN/DE) updated.

## 3.9.9 — 2026-12-15
- **📐 Curve calculated for your room** (Curve page, new button): RoomCurve measures the reverberation time (RT60) per octave from the
  measurements (ISO 3382 method: Schroeder backward integration, Lundeby noise handling, T20/T30, time-reversed octave filters so that very
  short decays are measured too) and, with the optional room data entered in the System step (dimensions, listening distance, speaker type,
  furnishing, each with "Don't know"), suggests a target curve. Public formulas only: critical distance (Sabine), Barron's revised theory
  (Barron & Lee, 1988), Eyring's formula and room constant for dead rooms, Schroeder frequency. Below the Schroeder frequency and in the
  transition zone (up to about 4×) the bass and midrange of the chosen curve stay. The suggestion is a dashed light-blue line and is never
  active by itself: "Use it as a starting point" turns it into an editable curve; "How much compensation" goes from 0% (flat) to 100%.
  The "Where it comes from" panel shows every number and whether it is measured, entered or typical, plus a reliability level.
- **Every room**: heavily treated room (RT60 ≈ 0.1 s) → almost flat (about −2 dB at 10 kHz); furnished → about −4 to −5 dB at 10 kHz;
  bare and reverberant → about −5 dB, never steeper than −1.5 dB/octave. When the measured reverberation is not usable the chosen
  furnishing is used and the reliability drops; the curve is always suggested, never an error.
- **Target curves cleaned up**: removed "X-curve for small rooms" and "X-curve with home bass" (not a correct application of ST 202);
  "X-curve SMPTE ST 202" now follows the standard's table and is marked for cinema auditoriums over 125 m³ only; "Home theater" is now
  "Home cinema". Projects using a removed curve move to "Home cinema" (hand-edited points are kept). The default for new users is "Music".
- Manuals updated (new section and screenshots).

## 3.9.8 — 2026-12-15
- **Fix: automatic updates stuck on the old version.** The installer was always saved as `RoomCurve-Windows.exe`; right after an
  update it is still locked by Windows, so it could not be removed, and the next download was skipped because a file with that name
  already existed: "Install now" reinstalled the previous version forever. Now each download has the version in its name, is always
  downloaded fresh, old files are removed (and retried a minute later if still locked), and the SHA-256 checksums are really uploaded
  to the release (they were created but not uploaded). **If you are stuck on 3.9.6 or 3.9.7, install 3.9.8 once by hand from the release page.**
- **No measurement without a microphone** (like other room-correction programs): if the recorded level does not rise at least 6 dB above
  the silence before the sweep, or the signal-to-noise ratio is below 12 dB, the point is not saved and the message says what to check.
  Before, a "response" made only of background noise was saved.
- **Curve page fits on one screen** (also at 1093×614, i.e. 1366×768 at 125% scaling): compact right column, graph height follows the window.
- **Measurement points**: the Position step says clearly that at least 3 points are needed to go on (all of them is best), and the
  reason is shown next to the disabled "Go to Curve" button.
- **Pink noise checked**: all three generators are full range (flat within ±0.5 dB per 1/3 octave from 20 Hz to 16 kHz). Bass below the
  crossover is sent to the subwoofer by bass management, so a speaker measured alone can look cut below ~100 Hz: the Analyzer now says so
  and suggests the direct path. The automatic upmix is turned off while a test signal plays (a single channel looked like "stereo").
- Manuals updated.

## 3.9.7 — 2026-12-15
- **New manuals** (English and Italian, 13 pages) for the new guided interface, with fresh screenshots; the in-app assistant's
  knowledge and the website are updated too (the old manuals were still from 3.1.0).
- Slot names ("Slot 1 · Music · EQ"), the "next point" line and the profile description now follow the interface language.

## 3.9.6 — 2026-12-15 (stable, for everyone)
Includes everything from the 3.9.3, 3.9.4 and 3.9.5 test versions, plus:
- **Fix: mixed phase "out of phase" on stereo systems.** With L and R linked, each speaker could still end up
  with a different phase-correction strength (full on one side, halved or none on the other, when the pre-ringing
  guard kicked in on one side only), and a partial recalculation could update one side and not the other.
  Now both sides always get the same strength and are always recalculated together. Redo "Save and activate" once.
- **Fix: filter sample rate of old slots.** For slots calibrated before 3.9.3 the FIR sample rate was taken from the
  measurements currently loaded in Calibrate: opening Calibrate or measuring again (even at another rate) could
  suddenly resample the active slot's filters from the wrong rate. It is now fixed once at startup.
- **Treble stays gentle**: above 300-500 Hz the correction follows only the broad (1-octave) trend, in FIR and PEQ,
  also with "Strong"; PEQ filters there are at most Q 2.
- **Default "Music" target with gently falling highs** (0 dB at 1 kHz, −1.5 at 5 kHz, −2.5 at 10 kHz, −4 at 20 kHz),
  in the spirit of Toole's in-room research. Unchanged old default curves switch automatically.
- macOS build back on the stable `macos-15` runners (`macos-26` jobs stayed queued and were cancelled).

## 3.9.5 TEST — 2026-12-15 (pre-release)
Testers' reports.
- **Start with Windows, no black window**: when an update was installed at startup (e.g. at Windows boot),
  the installer was launched through the command prompt, which showed a black window. It now starts directly.
- **Start with Windows, straight to the tray**: after an update installed at Windows boot, the new version
  reopened with its window instead of staying in the tray. It now stays hidden, like a normal start with Windows.
- **Calibration warnings worded as suspicions, not certainties**: "may be swapped", "seems quieter", with a note
  that these are automatic checks and can be wrong; no more red ✕ on connection items.

## 3.9.4 TEST — 2026-12-15 (pre-release)
All the changes from the full audio audit (3.9.3 had the first two).
- **Honest room score — the numbers go down, on purpose.** Until now the "after" score was computed on a
  more heavily smoothed curve (1/6 octave) than the "before" (1/12 octave): smoothing alone made the
  score rise. On a rough test room it went from 73 to 82 with **no correction at all**, and to 87 with
  the real correction: about two thirds of the improvement shown came from smoothing. Now "before" and
  "after" are the same measurement with the same smoothing, plus the correction, so the improvement shown
  is only what the correction really does. Expect lower "after" numbers than before.
- **Microphone verification measures before and after at the same point**: first with the correction off,
  then on, with the same calculation, and shows both scores.
- Fix: "Verify with the microphone" stopped immediately with an internal error since 3.6.0.
- **Gentle is now a touch-up for already tuned systems**: it only cuts peaks (the reference is the speakers'
  own trend with the room peaks removed, so a real 5 dB peak is cut by ~4 dB instead of 2, while a flat
  system is left almost untouched) and leaves levels, delays and the sub as they are. Large differences
  (over 1 dB or 0.2 ms) are listed and corrected only with "Correct these too".
- **Stereo center**: in mixed-phase mode the phase correction is calculated on L and R together, so both
  speakers get the same phase; L/R level differences under 0.5 dB and delay differences under 0.1 ms
  (measurement noise) are no longer applied; the Curve step shows both L/R delay and level.
- **Windows engine: one limiter for all channels.** Each speaker had its own limiter, so a peak on one side
  turned only that side down for a moment and the stereo image jumped; now all channels are turned down together.
- **Subwoofer alignment**: calculated with the levels the speakers and the sub will really have; when two
  solutions are almost equal (within 0.5 dB) the one with the smallest delay and normal polarity wins, so the sub
  is no longer "inverted with half a period of delay" for a 0.1 dB gain.
- **Speaker polarity check by pairs** (L with R, surround left with right, center with L and R): no more false
  "inverted?" warnings when the center is a different speaker; the message now says "to be checked".
- **Before/After at the same loudness, for real**: the level difference is now calculated on the whole band with
  pink noise and loudness (K) weighting, levels included. Before it was the average correction between 200 Hz and
  4 kHz: with the 500 Hz limit it was almost always 0, while the real cuts are in the bass, so "After" sounded
  quieter and thinner. Save the slot again to use the new calculation.
- **Mixed phase without pre-ringing**: the phase correction now stops at 200 Hz by default (was 350), it is
  weighted by how much the measured points agree (above 150-200 Hz their phases are too different to correct),
  and every filter is checked: if the energy before the main sound is above −40 dB the phase correction is halved,
  and if that is not enough that speaker uses minimum phase. In a simulated room with strong modes the
  pre-ringing went from −34 dB to −59 dB.
- **Pink noise is now marked "experimental"**. In a simulated measurement it was less accurate than the sweep
  (0.96 against 0.53 dB average deviation; 1.2 against 0.29 dB when the speakers distort, because the sweep
  separates distortion and pink noise cannot). A periodic version was tested and gave no improvement, so it was
  not added. Use the sweep for the real calibration.
- **Softer dead band**: deviations under 1 dB are still left alone, but larger ones are no longer all reduced by
  1 dB (a 6 dB peak is now cut by ~6 dB, not 5); between 1 and 2 dB there is a smooth transition.
- **Windows engine**: TPDF dither when the sound card only accepts 16 bit; the latency shown (to set in the video
  player) now includes the per-channel bass filters too.
- **Parametric EQ follows Gentle, the dead band and the correction limit** like the FIR modes (before, in PEQ
  mode Gentle was the same as Normal and could boost).

## 3.9.3 TEST — 2026-12-14 (pre-release)
First fixes from the full audio audit.
- **Windows engine, treble**: the adaptive resampler between the virtual cable and the real sound card
  used cubic interpolation, which cut the treble by a varying amount (0 to −3 dB at 16 kHz, up to −8 dB
  at 20 kHz) as the two clocks drifted, so the highs kept "breathing". It is now a windowed-sinc
  resampler: flat within 0.02 dB up to 20 kHz, spurious tones below −100 dB. This also applies with
  the correction off ("Before") and during measurements.
- **FIR filters at the right sample rate**: each slot now remembers the rate its filters were
  calculated at; if the sound card (or CamillaDSP) runs at another rate, the filters are converted
  automatically (before, a 48 kHz calibration played at 96 kHz moved the whole correction an octave up).
- Fix: the **RoomCurve preset** (.roomcurve) now also contains the FIR filters.

## 3.9.2 — 2026-12-14 (tester version)
Why an already tuned system could get worse: the correction reached 20 kHz (above ~500 Hz the
measurement is the speaker plus local reflections, not the room), small deviations were corrected
too, and different minimum-phase filters on L and R above 500 Hz shifted the stereo center.
- **Correction limit** (default **500 Hz**; 300 / 1000 Hz / full range), with a half-octave fade.
- **Dead band**: deviations under 1 dB are left alone. **Max boost 2 dB** (was 3).
- **Gentle** follows the speakers' natural response (1-octave smoothed) and only cuts peaks.
  **Strong** keeps the previous full-range correction.
- **L/R linked above 200 Hz**: both channels get the same correction, so their phase stays matched.
- **L/R delay check** in the Curve step, with an "Equal L/R delays" option.
- **Sweep or pink noise** measurement signal (periodic pink multisine, deconvolved like the sweep).
- The sound card list appears right away in the first step.
- **New exports** (Save and activate › Export for other programs):
  generic **PEQ** as .txt and .csv (frequency, gain, Q per filter, plus level and delay);
  a ready-made **Roon convolution package** (.zip: one WAV per channel and a .cfg for 44.1 and 48 kHz);
  the **target curve** as a .txt breakpoint file for other room-correction programs;
  a **RoomCurve preset** (.roomcurve) to move filters, curves and settings to another PC
  (sound card and microphone are not copied; a backup is saved before importing);
  **Audyssey .ady** (testing): writes only the custom target curves into a new copy of your
  MultEQ Editor file. Make a backup of your .ady first.

## 3.9.1 — 2026-12-14 (tester version)
The new interface is now published for everyone as a **tester version**: it is not complete
yet, please report problems on Discord or GitHub.
- Added a **☕ Support RoomCurve** button (Ko-fi) in the left panel and in Options › About.
- Removed the Guide page: the guided calibration explains each step.

## 3.9.0 TEST — 2026-12-14 (pre-release, not a complete version)
This is a **test build** published so people can try the new interface. It is not a
finished version: report problems on Discord or GitHub. Stable users stay on 3.8.4
(automatic updates do not install pre-releases).
- New full-screen guided calibration in 7 steps (System, Microphone, Levels, Position,
  Measure, Curve, Save and activate) with a fixed left panel; light theme by default
  (dark theme in Options).
- New microphone centering tool (left/right pulses) in the Measure step, based on the
  method of Mic Centering 1.1 (MIT license).
- Simple / Expert switch for the whole program: Listening, DSP and Analyzer pages appear
  after a calibration is saved; duplicate controls removed.
- Removed the AI assistant. New About panel (created by Alessandro Orlandini and
  Mauro Ottonello) and a "Start from scratch" button in Options.

## 3.8.4 — 2026-12-11
- Added an RPM package for Fedora and other RPM-based Linux distributions.
  Fedora users can install RoomCurve without FUSE 2 or the `--appimage-extract-and-run`
  workaround.
- Linux updates now keep the installed package format: RPM installations select the
  RPM release, AppImage installations select the AppImage, and DEB installations
  select the DEB package.

## 3.8.3 — 2026-12-11
- Added a local AI assistant powered by Ollama. Ollama must be downloaded and
  started separately; setup and model guidance are in Options.
- Added SigmaStudio export sheets for ADAU170x DSPs: 5.23 biquad coefficients,
  one file per channel, with channel delay, level, crossover, and sample-rate
  information. FIR/mixed calibration exports a PEQ approximation, not FIR data.

## 3.8.2 — 2026-12-11
- DSP off now sends audio through a true bypass; DSP on applies the selected slot's
  correction filters. Volume control and device routing remain active.
- Completed the German translation of the no-microphone room geometry, its guide,
  and dynamic messages.

## 3.8.0 — 2026-12-11
- Added a complete German interface. German can be selected in the Windows
  installer or changed later in Options; the installer selection is remembered.
- Translated the tray menu, native dialogs, phone remote, and VB-CABLE setup
  messages.

## 3.8.1 — 2026-12-11
- Refined the German translation throughout the interface, improving phrasing
  and making audio terminology more consistent.

## 3.7.9 — 2026-12-09
- Active bass (other speakers help the sub): the sub level was wrongly lowered by
  about 20 dB, because the sub + speakers sum was computed on a different scale than
  the calibrated measurements, so the bass disappeared. Save the slot again after
  updating.
- If the chosen output device is not connected, the Correction page now says
  clearly that the correction is stopped and audio is not going through RoomCurve
  (which is why Before and After sound the same).

## 3.7.8 — 2026-12-09
- The "What's new" window can always be closed: it never gets taller than the
  screen, shows at most the last 8 items (with a link to the full changelog) and
  closes with Esc. Updating from an old version used to show a list so long that
  the button was off screen.
- Automatic checks now also verify the syntax of every program file.

## 3.7.7 — 2026-12-09
- FIR correction no longer fills narrow dips in the bass (wall/floor cancellations):
  boosting them only wastes amplifier power and driver excursion. Broad dips are
  still corrected and peaks are always cut.
- Room peaks just above the speakers' crossover (e.g. 80–120 Hz) are now corrected:
  the low limit detection started the correction too high when the speaker rolls off
  below the crossover.
- The sub notes explain the numbers: how the DSP sub delay is built (left delay +
  sub alignment) and that the sub "Level" already includes the +10 dB LFE level.

## 3.7.6 — 2026-12-09
- Drop-down menus are readable on Windows (the open list was light grey on white);
  saved slots come first in the calibration menu, repeated names are numbered.
- "Copy graph" in Result › Before and after: copies the before/after graph to the
  clipboard with a small RoomCurve signature, ready for Facebook, Discord or forums.
- Stricter room score: 100 only with an almost perfect response; the calculated
  "after" score stops at 97 (the Verification measurement gives the real one).
- Clearer screens: crossovers readable in full, shorter slot names, DSP distances
  explained, the sub note on the before/after graph shows the real LFE level,
  bass decay legend moved under the graph, Simple mode is leaner on the Correction page.
- The microphone check in the Guide is ticked only when a microphone is chosen.
- Default maximum volume is now +6 dB above the calibration level (was +12).

## 3.7.5 — 2026-12-09
- Level-matched slot comparison (idea by hansbkk): on the RTA page, "Match the
  slot levels" measures pink noise with each saved slot and gives each one a small
  volume trim, so the ⇄ button compares calibrations at the same volume.
- Each profile can remember its slot (e.g. Film → all subs together,
  Music → stereo subs).
- Simpler CamillaDSP setup on Mac/Linux (ideas by Antonio): only the audio
  backends of your system are listed, with download buttons for CamillaDSP and
  BlackHole. Updated macOS "can't verify" instructions.

## 3.7.4 — 2026-12-08
- Importing measurements now also accepts the RoomCurve project file
  (`progetto-roomcurve.json`) and switches to the seating layout the measurements
  were made with, so the next measurement doesn't erase them.

## 3.7.3 — 2026-12-08
- Reliable in-app updates on Windows: the setup starts only once RoomCurve is
  fully closed and waits for every RoomCurve process to be gone.
- Settings kept safe: if `config.json` is missing or damaged, RoomCurve restores
  the latest daily backup automatically.

## 3.7.2 — 2026-12-08
- Correction strength (Gentle / Normal / Strong): below 300 Hz the correction
  always stays full; above 500 Hz "Gentle" keeps more of the speakers' own sound.
- Clearer, neutral names for per-channel bass and active bass.

## 3.7.1 — 2026-12-08
- Per-channel bass now also works on Mac and Linux via CamillaDSP.
- Moving microphone (MMM) in the pink-noise calibration: one long measurement
  per channel while you slowly move the mic around your head.

## 3.7.0 — 2026-12-08
- Per-channel bass (experimental, Windows engine): each channel
  sends its own bass to all subs and, if enabled, to the other speakers.
- Independent subs: mark each sub as left / right / centre; left channels use
  only the left subs, right channels only the right ones.
- When per-channel bass is on, it adds about 45 ms of latency to all audio.

## 3.6.13 — 2026-12-08
- CamillaDSP (Mac/Linux): the "Input channels" choice is now really saved
  (in 3.6.12 it always jumped back to 8). Thanks DavidL for the report!

## 3.6.12 — 2026-12-08
- CamillaDSP (Mac/Linux): new "Input channels" choice (2, 6 or 8) next to
  "Output channels", for 6-channel virtual devices such as BlackHole 6ch.

## 3.6.11 — 2026-12-08
- Volume fixes: the anti-clipping margin now looks only at the main speakers
  and never exceeds 6 dB; raising the profile's bass no longer lowers mids
  and treble.

## 3.6.10 — 2026-12-08
- "Convert to 5.1" rebuilt: the app detects, frequency by frequency, what is in
  the centre (the voice) and what is ambience; surrounds get only the ambience.

## 3.6.9
- "Convert to 5.1" now also works with the Music profile (and the automatic
  profile). New Discord server button in Options › Getting help.

## 3.6.8
- In-app updates on Windows work again: the setup itself closes RoomCurve,
  installs silently and reopens it. If an update ever fails, RoomCurve says
  so at the next start and offers the normal setup.
- If you have 3.6.5, 3.6.6 or 3.6.7, install this version by hand once; from
  3.6.8 on, updates from the app work by themselves.

## 3.6.7
- Better treble correction above 8 kHz (gentler, more accurate) and safer EQ:
  boosts are always wide, cuts stay precise.
- Frequency-dependent window, filters with the same shape at 44.1, 48 and
  96 kHz, and automatic clipping headroom.

## 3.6.6
- Listening profiles: "Reset" now puts bass, treble and dialogue back to
  their starting values straight away.
- Includes 3.6.5: Windows in-app updates wait for RoomCurve and its audio
  engine to close, then reopen the new version.
