/* RoomCurve - dove sono le funzioni: l'Aiuto le cerca per nome o con parole di tutti i giorni e «Vai lì» apre la pagina giusta e accende il comando.
   Ogni funzione ha una casa sola: questo elenco dice qual è. Qui non c'è nessun calcolo. */
(function (root) {
  'use strict';
  // nome (it, en, de) · parole per cercarla (it, en, de) · pagina · comando da mostrare
  const F = [
    ['Volume', 'Volume', 'Lautstärke', 'alzare abbassare forte piano generale fader', 'raise lower loud quiet master fader', 'lauter leiser regler', 'sinottico:1', '#fVol'],
    ['Muto', 'Mute', 'Stumm', 'silenzio togliere audio zitto', 'silence sound off', 'ton aus stille', 'sinottico:1', '#fMuto'],
    ['Bilanciamento', 'Balance', 'Balance', 'sinistra destra spostare', 'left right', 'links rechts', 'sinottico:1', '#balRange'],
    ['Profilo d\'ascolto: Film, Musica, Notte', 'Listening profile: Film, Music, Night', 'Hörprofil: Film, Musik, Nacht', 'dialoghi esplosioni sera', 'dialogue explosions evening', 'dialoge explosionen abend', 'sinottico:1', '#profRow'],
    ['Banchi: cambiare calibrazione', 'Banks: change calibration', 'Speicherplätze: Kalibrierung wechseln', 'banco memoria confronto preset', 'bank memory compare preset', 'speicher vergleichen', 'sinottico:1', '#crBk'],
    ['Curva di ascolto', 'Listening curve', 'Hörkurve', 'piatta musica calda cinema salvata curve', 'flat music warm cinema saved curves', 'flach musik warm kino kurven', 'sinottico:1', '#volCurve'],
    ['Toni: bassi, medi e alti', 'Tone: bass, mids and treble', 'Klang: Bässe, Mitten und Höhen', 'acuti tono basso alto medio', 'tones low high', 'töne tief hoch', 'sinottico:2', '#tones'],
    ['Stereo su tutte le casse (All Channels)', 'Stereo on all speakers (All Channels)', 'Stereo auf allen Lautsprechern (All Channels)', 'upmix surround musica posteriori tutti canali', 'upmix surround music rear', 'upmix surround musik hinten', 'sinottico:2', '#upAuto'],
    ['Loudness: bassi e alti a volume basso', 'Loudness: bass and treble at low volume', 'Loudness: Bässe und Höhen bei kleiner Lautstärke', 'notte piano basso', 'quiet night', 'leise nacht', 'sinottico:2', '#eLoud'],
    ['Suono: voce, bassi e spazialità', 'Sound: voice, bass and width', 'Sound: Stimme, Bass und Breite', 'dialoghi larghezza dinamica intelligibilità centratura', 'dialogue width dynamics clarity', 'dialoge breite dynamik verständlichkeit', 'sinottico:3', '#stzBox'],
    ['Livelli di ingresso e uscita', 'Input and output levels', 'Eingangs- und Ausgangspegel', 'barre canali rosso clip meter', 'meters bars channels red clip', 'anzeige kanäle rot', 'sinottico:4', '.synmet'],
    ['Flusso del segnale', 'Signal flow', 'Signalfluss', 'percorso canali cosa esce uscita', 'path channels what comes out', 'weg kanäle', 'sinottico:4', '#signalFlow'],
    ['Stato: schede, formato e ritardo', 'Status: sound cards, format and delay', 'Status: Karten, Format und Verzögerung', 'latenza collegamento sincronia video', 'latency connection video sync', 'latenz verbindung synchron', 'sinottico:5', '#eInfo'],
    ['Volume di riferimento', 'Reference volume', 'Referenzlautstärke', 'cinema 85 decibel', 'cinema 85 decibel', 'kino 85 dezibel', 'sinottico:5', '#refPanel'],
    ['Test delle vibrazioni', 'Vibration test', 'Vibrationstest', 'mobili vibrano rumori basso', 'furniture rattle rumble', 'möbel klappern', 'sinottico:5', '.synx'],
    ['Schede audio: ingresso e uscita', 'Sound cards: input and output', 'Soundkarten: Eingang und Ausgang', 'cable asio wasapi dispositivo collegare', 'cable asio wasapi device connect', 'cable asio wasapi gerät verbinden', 'out', '#engPanel'],
    ['Una cassa suona dal posto sbagliato', 'A speaker plays from the wrong place', 'Ein Lautsprecher spielt an der falschen Stelle', 'uscite scambiate invertite canale asio', 'swapped outputs channel', 'vertauscht ausgänge kanal', 'out', '#asioMapPanel'],
    ['Impianto: quante casse', 'System: how many speakers', 'Anlage: wie viele Lautsprecher', '2.0 2.1 5.1 7.1 diffusori disposizione', '2.0 2.1 5.1 7.1 layout', '2.0 2.1 5.1 7.1', 'imp:1', ''],
    ['Quanti subwoofer', 'How many subwoofers', 'Wie viele Subwoofer', 'sub secondo aggiungere', 'sub second add', 'sub zweiter hinzufügen', 'imp:1', ''],
    ['Dati della stanza', 'Room data', 'Raumdaten', 'misure lunghezza larghezza altezza arredamento', 'size length width height furniture', 'länge breite höhe möbel', 'imp:2', ''],
    ['Microfono e file di calibrazione', 'Microphone and calibration file', 'Mikrofon und Kalibrierdatei', 'mic gradi umik caricare', 'mic degrees load', 'grad laden', 'mic', ''],
    ['Livelli delle casse per misurare', 'Speaker levels for measuring', 'Lautsprecherpegel zum Messen', 'regola volume prova', 'adjust volume test', 'pegel einstellen', 'vol', ''],
    ['Prova delle casse', 'Speaker test', 'Lautsprechertest', 'sentire una cassa alla volta canale', 'hear one speaker channel', 'einzeln hören kanal', 'vol', '#testPanel'],
    ['Dove ti siedi', 'Where you sit', 'Wo du sitzt', 'poltrona divano letto posizione punti', 'chair sofa bed position points', 'sessel sofa bett position punkte', 'dis', ''],
    ['Misura dei punti', 'Measuring the points', 'Punkte messen', 'nuova misurare sweep microfono rimisura', 'new measure sweep again', 'neu messung sweep', 'mis', ''],
    ['Importa misure (REW, WAV)', 'Import measurements (REW, WAV)', 'Messungen importieren (REW, WAV)', 'caricare file mdat', 'load file mdat', 'laden datei mdat', 'mis', '#misMore'],
    ['Quanto correggere e aumento massimo', 'How much to correct and maximum boost', 'Wie viel korrigieren und maximale Anhebung', '6 9 12 decibel alzare prudente', '6 9 12 decibel boost gentle', '6 9 12 dezibel anheben', 'fil', '.resl'],
    ['Zona corretta: fino a che nota', 'Corrected range: up to which note', 'Korrigierter Bereich', 'frequenza limite 500 acuti', 'frequency limit 500 treble', 'frequenz grenze 500', 'fil', '.resl'],
    ['Confronto prima e dopo', 'Before and after', 'Vorher und nachher', 'ascolta senza correzione differenza', 'listen without correction difference', 'ohne korrektur hören unterschied', 'fil', '.resab'],
    ['Incroci e subwoofer', 'Crossovers and subwoofer', 'Trennfrequenzen und Subwoofer', 'crossover incrocio taglio fase sub frequenza bassi', 'crossover cut phase bass', 'crossover trennung phase bass', 'incroci', ''],
    ['Tipo di filtro: fase minima, mista o lineare', 'Filter type: minimum, mixed or linear phase', 'Filtertyp: minimale, gemischte oder lineare Phase', 'fir correzione taps', 'fir correction taps', 'fir korrektur taps', 'fil+Correzione', ''],
    ['Curva obiettivo da disegnare', 'Target curve to draw', 'Zielkurve zeichnen', 'harman trascinare punti gialli curva riferimento', 'harman drag yellow points', 'harman ziehen gelbe punkte', 'fil+Curva di riferimento', ''],
    ['Salvare la calibrazione', 'Save the calibration', 'Kalibrierung speichern', 'banco attiva salva', 'bank activate', 'speichern platz aktivieren', 'esp:1', ''],
    ['Esporta o importa', 'Export or import', 'Exportieren oder importieren', 'rew apo camilladsp minidsp roon audyssey preset configurazione file filtri', 'rew apo camilladsp minidsp roon audyssey preset configuration filters', 'rew apo camilladsp minidsp roon audyssey konfiguration filter', 'esp:2', ''],
    ['Progetto e storico dei voti', 'Project and score history', 'Projekt und Verlauf', 'versioni precedenti salvare progetto', 'previous versions save project', 'frühere versionen', 'esp:3', ''],
    ['Livello e ritardo di ogni cassa', 'Level and delay of each speaker', 'Pegel und Verzögerung jedes Lautsprechers', 'dsp canale distanza fase solo muto millisecondi', 'dsp channel distance phase solo mute milliseconds', 'dsp kanal abstand phase solo millisekunden', 'dsp:1', ''],
    ['Equalizzatore', 'Equaliser', 'Equalizer', 'eq filtri parametrico bande', 'eq filters parametric bands', 'eq filter parametrisch bänder', 'dsp:2', ''],
    ['Bassi e ascolto in casa', 'Bass and home listening', 'Bass und Hören zu Hause', 'limitatore gestione bassi sub', 'limiter bass management sub', 'limiter bassmanagement sub', 'dsp:3', ''],
    ['Analizzatore', 'Analyser', 'Analysator', 'rta rumore rosa spettro tempo reale', 'rta pink noise spectrum real time', 'rta rosa rauschen spektrum', 'rta', ''],
    ['Correzione della cassa da vicino', 'Speaker correction up close', 'Lautsprecherkorrektur aus der Nähe', 'cassa filtro sperimentale', 'speaker filter experimental', 'filter experimentell', 'cassa', ''],
    ['EQ della cassa a mano', 'Speaker EQ by hand', 'Lautsprecher-EQ von Hand', 'cassa equalizzatore', 'speaker equaliser', 'equalizer', 'cassa', '#speakerEq'],
    ['Lingua', 'Language', 'Sprache', 'italiano inglese tedesco', 'english italian german', 'deutsch englisch italienisch', 'impostazioni:1', '#sLang'],
    ['Tema chiaro o scuro e colori delle pagine', 'Light or dark theme and page colours', 'Helles oder dunkles Design und Seitenfarben', 'aspetto sfondo immagine colore grandezza', 'appearance background image colour size', 'aussehen hintergrund bild farbe größe', 'impostazioni:1', '#thD'],
    ['Avvio automatico', 'Automatic start', 'Automatischer Start', 'accendere windows computer da solo', 'windows computer boot', 'windows computer', 'impostazioni:2', '#eAuto'],
    ['Limite del volume', 'Volume limit', 'Lautstärkegrenze', 'massimo sicurezza avvio', 'maximum safety startup', 'maximum sicherheit', 'impostazioni:2', '#sVolMax'],
    ['Tasti rapidi', 'Shortcut keys', 'Tastenkürzel', 'tastiera scorciatoie macro telecomando', 'keyboard shortcuts macro remote', 'tastatur makro fernbedienung', 'impostazioni:2', ''],
    ['Aggiornamenti', 'Updates', 'Updates', 'versione nuova scaricare', 'version new download', 'version neu laden', 'impostazioni:3', '#sAutoUpd'],
    ['Copia di sicurezza e ricomincia da capo', 'Backup and start over', 'Sicherung und neu anfangen', 'ripristina backup azzera configurazione', 'restore backup reset configuration', 'wiederherstellen zurücksetzen', 'impostazioni:3', '[data-a="cfg-bk"]'],
    ['Pacchetto debug e ultimo errore', 'Debug package and last error', 'Debug-Paket und letzter Fehler', 'blocco bloccato registro log problema errori', 'crash frozen log problem errors', 'absturz protokoll problem fehler', 'impostazioni:4', '[data-a="debug-pack"]'],
    ['Controllo dal telefono (browser)', 'Control from the phone (browser)', 'Steuerung mit dem Handy (Browser)', 'cellulare tablet rete', 'mobile tablet network', 'telefon tablet netzwerk', 'impostazioni:5', ''],
    ['Informazioni su RoomCurve', 'About RoomCurve', 'Über RoomCurve', 'versione autori licenza', 'version authors licence', 'version autoren lizenz', 'impostazioni:5', '.about']
  ];
  const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.]+/g, ' ').trim();
  const VIA = new Set('come dove cosa sono sta stanno trovo trova cerco cerca apro apre metto mette faccio fare posso voglio vorrei della delle dello degli dei del con per una uno gli che non piu mio mia miei quale quali quando quanto quanti perche nel nella sul sulla the how where what find open want can does with for and from this that are not set change change cambio cambiare cambia usare uso accendo spengo wie wo was finde offne kann ich ich den der die das ein eine und mit fur nicht ist auf andere'.split(' '));
  const simile = (a, b) => a === b || a.length > 3 && b.length > 3 && (a.startsWith(b.slice(0, Math.max(4, b.length - 2))) || b.startsWith(a.slice(0, Math.max(4, a.length - 2))));
  function cerca(q, l) {
    const t = [...new Set(norm(q).split(' ').filter(x => (x.length > 2 || /\d/.test(x)) && !VIA.has(x)))]; if (!t.length || t.length > 7) return [];
    return F.map((f, i) => { const n = norm(f[l]).split(' ').filter(x => !VIA.has(x)), k = norm(f[3 + l]).split(' '); let s = 0, c = 0; for (const x of t) { if (n.some(y => simile(x, y))) { s += 3; c++; } else if (k.some(y => simile(x, y))) { s += 1.6; c++; } } return { i, s: s / Math.sqrt(n.length + 2), c: c / t.length }; })
      .filter(x => x.c >= .6).sort((a, b) => b.c - a.c || b.s - a.s).filter((x, i, L) => x.s >= L[0].s * .4).slice(0, 3).map(x => x.i);
  }
  const api = { F, cerca }; if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  const $ = s => document.querySelector(s), T = (...x) => x[({ en: 1, de: 2 })[root.RC_LANG] || 0];
  const PASSO = { out: 1, imp: 1, mic: 1, vol: 2, dis: 2, mis: 2, fil: 3, esp: 4 }, NP = [T('Collega', 'Connect', 'Verbinden'), T('Misura', 'Measure', 'Messen'), T('Ascolta', 'Listen', 'Anhören'), T('Salva', 'Save', 'Speichern')];
  const MENU = { 'sinottico:1': ['Volume', 'Volume', 'Lautstärke'], 'sinottico:2': ['Toni', 'Tone', 'Klang'], 'sinottico:3': ['Suono', 'Sound', 'Sound'], 'sinottico:4': ['Livelli', 'Levels', 'Pegel'], 'sinottico:5': ['Stato e prove', 'Status and tests', 'Status und Tests'], dsp: ['DSP', 'DSP', 'DSP'], rta: ['Analizzatore', 'Analyser', 'Analysator'], cassa: ['Correzione cassa', 'Speaker correction', 'Lautsprecher'], impostazioni: ['Opzioni', 'Options', 'Optionen'], incroci: ['Incroci', 'Crossovers', 'Trennfrequenzen'] };
  // «Menu a sinistra › Livelli», «Passo 3 · Ascolta»
  function dove(i) { const d = F[i][6], [h] = d.split(/[:+]/); return PASSO[h] ? `${T('Passo', 'Step', 'Schritt')} ${PASSO[h]} · ${NP[PASSO[h] - 1]}` : `${T('Menu a sinistra', 'Menu on the left', 'Menü links')} › ${T(...(MENU[d] || MENU[h]))}`; }
  // arriva sul comando e lo accende per qualche secondo
  function mostra(sel) {
    let n = 0; const giro = () => { const e = [...document.querySelectorAll(sel)].find(x => x.checkVisibility() || x.closest('details')); if (!e) { if (++n < 25) setTimeout(giro, 120); return; }
      for (let d = e.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true; const c = e.closest('label,.row,.panel') || e, r = c.getBoundingClientRect(); if (!e.closest('#fascia')) scrollTo({ top: Math.max(0, r.top + scrollY - innerHeight * .32), behavior: 'instant' }); const x = r.height > innerHeight * .7 ? e : c; x.classList.add('trovato'); setTimeout(() => x.classList.remove('trovato'), 3200); }; setTimeout(giro, 260);
  }
  function vai(i) {
    const [, , , , , , d, sel] = F[i], [p, det] = d.split('+'), [h, s] = p.split(':'), k = PASSO[h];
    if (!k) { const b = $(`#lato [data-dopo="${h === 'sinottico' ? p : h}"]`); if (!b) return; b.click(); if (b.classList.contains('no')) return; if (s && h !== 'sinottico') root.RCSchede.go(h, +s); }
    else { const b = $(`#strada [data-p="${k}"]`); if (k > 2 && b && b.disabled && root.RCFascia) return root.RCFascia.manca($('#bAiuto'), F[i][({ en: 1, de: 2 })[root.RC_LANG] || 0]); if (det) root.__apriDet && root.__apriDet(det); else { location.hash = '#calibrazione'; root.__calGo(h); if (s) root.RCSchede.go('calibrazione:' + h, +s); } }
    if (sel) mostra(sel);
  }
  root.RCFunzioni = { F, cerca, dove, vai };
})(typeof window !== 'undefined' ? window : globalThis);
