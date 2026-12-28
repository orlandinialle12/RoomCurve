/* RoomCurve - pagina «Altre funzioni» (Strumenti), con File, Configura e Info: quello che non serve ogni giorno sta qui.
   Le pagine sono voci e schede del menu a sinistra: qui non si ripetono.
   L'idea dell'organizzazione è di Mauro Ottonello (StanzaEQ). Qui non c'è nessuna funzione nuova: ogni voce apre una pagina o preme un comando che c'era già. */
(function () {
  'use strict';
  const l = ({ en: 1, de: 2 })[window.RC_LANG] || 0, T = (...x) => x[l], $ = s => document.querySelector(s), A = () => window.__app;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const passo = (k, scheda) => () => { if (scheda) window.RCSchede.go('calibrazione:' + k, scheda); window.RCWz.go(k); }, pagina = (h, scheda) => () => { if (scheda) window.RCSchede.go(h, scheda); location.hash = '#' + h; };
  const premi = (a, v) => () => { const b = document.createElement('button'); b.hidden = true; b.dataset.a = a; if (v) b.dataset.u = v; document.body.append(b); b.click(); b.remove(); };
  const apriDet = q => setTimeout(() => { const d = $(q); if (d) { d.open = true; d.scrollIntoView({ block: 'nearest' }); } }, 350);
  const aiuto = () => { const b = $('#bAiuto'); if (b && $('#aiuto').hidden) b.click(); };
  // nome, azione, scorciatoia, { off, on (spunta) }; null = riga
  const MENU = [
    { k: 'file', n: T('File', 'File', 'Datei'), v: () => { const a = A(), s = a.savedSlots(), sal = s.length > 0; return [
      [T('Nuova misura', 'New measurement', 'Neue Messung'), passo('mis'), 'Ctrl+N'],
      [T('Importa misure (REW, WAV)…', 'Import measurements (REW, WAV)…', 'Messungen importieren (REW, WAV)…'), () => { passo('mis')(); setTimeout(() => { const m = $('#misMore'); if (m) m.open = true; }, 400); }, 'Ctrl+I'], null,
      ...s.map(x => [T('Banco', 'Bank', 'Platz') + ' ' + (x.i + 1) + ' · ' + a.calNm(x.p.name), () => a.setPreset(x.p.id, T('menu', 'menu', 'Menü'), true), '', { on: x.p.id === a.D.dsp.cur }]), ...(sal ? [null] : []),
      [T('Salva la calibrazione…', 'Save the calibration…', 'Kalibrierung speichern…'), passo('esp', 1), 'Ctrl+S'],
      [T('Esporta o importa filtri e impostazioni…', 'Export or import filters and settings…', 'Filter und Einstellungen exportieren oder importieren…'), passo('esp', 2), 'Ctrl+E'], null,
      [T('Esci', 'Quit', 'Beenden'), premi('quit'), 'Alt+F4']]; } },
    { k: 'conf', n: T('Configura', 'Set up', 'Einrichten'), v: () => { const a = A(), p = a.curPreset(), c = a.savedSlots().length > 0 || a.camMode(); return [
      [T('Schede audio…', 'Sound cards…', 'Soundkarten…'), passo('out', 0)], [T('Impianto e subwoofer…', 'Speakers and subwoofers…', 'Lautsprecher und Subwoofer…'), () => window.RCFascia.vai('imp:1')], [T('Dati della stanza…', 'Room data…', 'Raumdaten…'), () => window.RCFascia.vai('imp:2')],
      [T('Microfono e file di calibrazione…', 'Microphone and calibration file…', 'Mikrofon und Kalibrierdatei…'), passo('mic')], [T('Dove ti siedi…', 'Where you sit…', 'Sitzplatz…'), () => window.RCFascia.vai('dis')], [T('Livelli delle casse…', 'Speaker levels…', 'Lautsprecherpegel…'), passo('vol')], null,
      [T('Prova delle casse…', 'Speaker test…', 'Lautsprechertest…'), () => { passo('vol')(); apriDet('#testPanel'); }], [T('Volume di riferimento…', 'Reference volume…', 'Referenzlautstärke…'), () => { pagina('sinottico', 5)(); apriDet('#refPanel'); }, '', { off: !a.savedSlots().length && !a.camMode(), cal: 1 }],
      [T('Aggiorna l\'elenco delle schede', 'Refresh the device list', 'Geräteliste aktualisieren'), () => { premi('dev-ref')(); A().toast(T('Elenco delle schede aggiornato', 'Device list refreshed', 'Geräteliste aktualisiert')); }, 'F5'],
      null,
      [T('Correzione accesa', 'Correction on', 'Korrektur an'), premi('ab'), 'B', { on: !!a.D.dsp.on, off: !c, cal: 1 }], [T('Filtri FIR accesi', 'FIR filters on', 'FIR-Filter an'), premi('fir-tog'), '', { on: !a.D.dsp.firOff, off: !(p && p.useFir && c) }],
      [T('Azzera le regolazioni del suono', 'Reset the sound settings', 'Klangeinstellungen zurücksetzen'), premi('stz-reset')]]; } },
    { k: 'info', n: 'Info', v: () => [
      [T('Aiuto e manuale', 'Help and manual', 'Hilfe und Handbuch'), aiuto, 'F1'], [T('Spiegazioni sotto ai comandi', 'Explanations under the controls', 'Erklärungen unter den Reglern'), () => { const b = $('[data-why]'); if (b) b.click(); }, '', { on: !!A().D.why, off: !$('[data-why]') }], null,
      ['Discord', premi('url', 'https://discord.gg/nB8nzaXsCv')], ['GitHub', premi('url', 'https://github.com/orlandinialle12/RoomCurve')], null,
      [T('Salva il pacchetto debug…', 'Save the debug package…', 'Debug-Paket speichern…'), premi('debug-pack')], [T('Copia l\'ultimo errore', 'Copy the last error', 'Letzten Fehler kopieren'), premi('debug-copia')],
      [T('Cosa ha fatto RoomCurve', 'What RoomCurve has done', 'Was RoomCurve getan hat'), () => window.RCLavoro.registro()], [T('Cartella del registro', 'Log folder', 'Protokollordner'), () => { premi('logs')(); A().toast(T('Ho aperto la cartella del registro', 'I opened the log folder', 'Der Protokollordner ist offen')); }], null,
      ['☕ ' + T('Sostieni RoomCurve', 'Support RoomCurve', 'RoomCurve unterstützen'), premi('url', 'https://ko-fi.com/roomcurve')], null,
      [T('Informazioni su RoomCurve', 'About RoomCurve', 'Über RoomCurve'), pagina('impostazioni', 5)]] }
  ];
  const serve = T('Prima serve una calibrazione salvata: segui i passi 1, 2, 3 e 4', 'You need a saved calibration first: follow steps 1, 2, 3 and 4', 'Zuerst wird eine gespeicherte Kalibrierung gebraucht: folge den Schritten 1, 2, 3 und 4');
  // pagina «Altre funzioni» (Strumenti): un riquadro per gruppo, una riga per comando
  function pagina1() {
    const v = $('#v-altro'); if (!v || !v.classList.contains('cur') || !A() || !A().D) return; const NOTE = { file: T('Misure, banchi, importare ed esportare', 'Measurements, banks, import and export', 'Messungen, Plätze, Import und Export'), conf: T('Scorciatoie ai passi e comandi della correzione', 'Shortcuts to the steps and correction commands', 'Abkürzungen zu den Schritten und Befehle der Korrektur'), info: T('Aiuto, registro e pacchetto debug', 'Help, log and debug package', 'Hilfe, Protokoll und Debug-Paket') };
    const h = MENU.map(m => { const L = m.v(); return `<div class="panel" data-mn="${m.k}"><h3>${m.n}</h3><p class="gsay">${NOTE[m.k]}</p><div class="rgs">${L.map((x, i) => { if (!x) return '<hr>'; const o = x[3] || {}, no = o.off; return `<button type="button" data-mi="${m.k}:${i}"${o.on !== undefined ? ` aria-pressed="${o.on}"` : ''}${no ? ' disabled title="' + esc(serve) + '"' : ''}><i>${o.on ? '✓' : ''}</i><span>${esc(x[0])}</span><kbd>${x[2] || ''}</kbd></button>`; }).join('')}${L.some(x => x && x[3] && x[3].off && x[3].cal) ? `<p class="note">${esc(serve)}</p>` : ''}</div></div>`; }).join('');
    if (v.__h !== h) { v.__h = h; v.innerHTML = '<div class="ovg3" data-no-i18n>' + h + '</div>'; }
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#v-altro [data-mi]'); if (b) { const [k, i] = b.dataset.mi.split(':'); MENU.find(m => m.k === k).v()[+i][1](); } if (location.hash === '#altro') setTimeout(pagina1, 60); });
  window.addEventListener('hashchange', () => setTimeout(pagina1, 0));
  // scorciatoie scritte nei menu: solo con Ctrl (o F1 e F5), mai mentre è aperta una finestra
  const PAGINE = { 'Ctrl+D': 'dsp:1', 'Ctrl+R': 'rta', 'Ctrl+,': 'impostazioni' };
  document.addEventListener('keydown', e => {
    const m = $('#modal'); if (!A() || !A().D || (m && !m.hidden) || e.altKey || e.shiftKey || e.repeat) return; const c = e.ctrlKey || e.metaKey, t = c ? 'Ctrl+' + e.key.toUpperCase() : e.key; if (!c && t !== 'F1' && t !== 'F5') return;
    if (PAGINE[t]) { e.preventDefault(); window.RCFascia.vai(PAGINE[t]); return; }
    for (const g of MENU) for (const x of g.v()) if (x && x[2] === t && !(x[3] && x[3].off)) { e.preventDefault(); x[1](); return; }
  });
  // altezza della barra: serve al riquadro Aiuto e ai grafici ingranditi, che le stanno sotto
  // --barra: quanto spazio occupa in alto la fascia sempre visibile (0 quando scorre con la pagina)
  const fas = $('#fascia') || nav, alta = () => { const v = (getComputedStyle(fas).position === 'fixed' ? fas.offsetHeight : 0) + 'px'; if (document.documentElement.style.getPropertyValue('--barra') !== v) document.documentElement.style.setProperty('--barra', v); }; alta(); window.addEventListener('resize', alta); if (window.ResizeObserver) new ResizeObserver(alta).observe(fas, { box: 'border-box' });
  window.RCMenu = { voci: k => MENU.find(m => m.k === k).v(), disegna: pagina1 };
})();
