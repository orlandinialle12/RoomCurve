/* RoomCurve - pagina «Altre funzioni» (Strumenti) e scorciatoie da tastiera. Riquadri con etichetta e comando, come le altre schermate:
   qui sta solo quello che non ha una voce o una scheda sua nel menu a sinistra. Nessuna funzione nuova: ogni pulsante preme un comando che c'era già. */
(function () {
  'use strict';
  const l = ({ en: 1, de: 2 })[window.RC_LANG] || 0, T = (...x) => x[l], $ = s => document.querySelector(s), A = () => window.__app;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const passo = (k, scheda) => () => { if (scheda) window.RCSchede.go('calibrazione:' + k, scheda); window.RCWz.go(k); }, pagina = (h, scheda) => () => { if (scheda) window.RCSchede.go(h, scheda); location.hash = '#' + h; };
  const premi = (a, v) => () => { const b = document.createElement('button'); b.hidden = true; b.dataset.a = a; if (v) b.dataset.u = v; document.body.append(b); b.click(); b.remove(); };
  const apriDet = q => setTimeout(() => { const d = $(q); if (d) { d.open = true; d.scrollIntoView({ block: 'nearest' }); } }, 350);
  const aiuto = () => { const b = $('#bAiuto'); if (b && $('#aiuto').hidden) b.click(); };
  // scorciatoie da tastiera delle pagine e dei comandi: [tasti, a cosa servono, azione]. Valgono in ogni pagina
  const TASTI = [
    ['Ctrl+N', T('Nuova misura', 'New measurement', 'Neue Messung'), passo('mis')],
    ['Ctrl+I', T('Importa misure', 'Import measurements', 'Messungen importieren'), () => { passo('mis')(); setTimeout(() => { const m = $('#misMore'); if (m) m.open = true; }, 400); }],
    ['Ctrl+S', T('Salva la calibrazione', 'Save the calibration', 'Kalibrierung speichern'), passo('esp', 1)],
    ['Ctrl+E', T('Esporta o importa', 'Export or import', 'Exportieren oder importieren'), passo('esp', 2)],
    ['Ctrl+D', T('Canali', 'Channels', 'Kanäle'), () => window.RCFascia.vai('dsp:1')], ['Ctrl+R', T('Analizzatore', 'Analyser', 'Analysator'), () => window.RCFascia.vai('rta')], ['Ctrl+,', T('Opzioni', 'Options', 'Optionen'), () => window.RCFascia.vai('impostazioni')],
    ['F1', T('Aiuto', 'Help', 'Hilfe'), aiuto], ['F5', T('Aggiorna l\'elenco delle schede', 'Refresh the device list', 'Geräteliste aktualisieren'), () => { premi('dev-ref')(); A().toast(T('Elenco delle schede aggiornato', 'Device list refreshed', 'Geräteliste aktualisiert')); }],
    ['B', T('Con o senza correzione', 'With or without correction', 'Mit oder ohne Korrektur')], ['S', T('Confronta le ultime due calibrazioni', 'Compare the last two calibrations', 'Die letzten zwei Kalibrierungen vergleichen')]];
  const tasto = k => TASTI.find(x => x[0] === k)[2];
  // riga: etichetta, spiegazione corta, comandi [nome, azione, { off, on }]. Qui sta solo quello che non ha già una voce o una scheda sua nel menu a sinistra
  const RIGHE = () => { const a = A(), p = a.curPreset(), c = a.savedSlots().length > 0 || a.camMode(), on = !!a.D.dsp.on, fir = !a.D.dsp.firOff, noF = !(p && p.useFir && c); return [
    ['corr', T('Correzione', 'Correction', 'Korrektur'), [
      [T('Correzione della stanza', 'Room correction', 'Raumkorrektur'), T('Accende o spegne tutti i filtri', 'Turns all filters on or off', 'Schaltet alle Filter ein oder aus'), [[on ? T('Accesa', 'On', 'An') : T('Spenta', 'Off', 'Aus'), premi('ab'), { on, off: !c }]]],
      [T('Filtri FIR', 'FIR filters', 'FIR-Filter'), noF && c ? T('La calibrazione in uso non ne ha', 'The calibration in use has none', 'Die aktive Kalibrierung hat keine') : T('Solo i filtri lunghi, il resto non cambia', 'Only the long filters, nothing else changes', 'Nur die langen Filter, sonst ändert sich nichts'), [[fir ? T('Accesi', 'On', 'An') : T('Spenti', 'Off', 'Aus'), premi('fir-tog'), { on: fir && !noF, off: noF }]]],
      [T('Regolazioni del suono', 'Sound settings', 'Klangeinstellungen'), T('Voce, bassi e larghezza tornano a zero', 'Voice, bass and width go back to zero', 'Stimme, Bass und Breite zurück auf null'), [[T('Azzera', 'Reset', 'Zurücksetzen'), premi('stz-reset')]]]]],
    ['file', T('Misure e file', 'Measurements and files', 'Messungen und Dateien'), [
      [T('Importa misure', 'Import measurements', 'Messungen importieren'), T('Da REW, da file WAV o da RoomCurve', 'From REW, WAV files or RoomCurve', 'Aus REW, WAV-Dateien oder RoomCurve'), [[T('Importa…', 'Import…', 'Importieren…'), tasto('Ctrl+I')]]],
      [T('Esporta o importa', 'Export or import', 'Exportieren oder importieren'), T('Banchi, impostazioni, misure e filtri', 'Banks, settings, measurements and filters', 'Plätze, Einstellungen, Messungen und Filter'), [[T('Apri', 'Open', 'Öffnen'), tasto('Ctrl+E')]]]]],
    ['prove', T('Casse e schede', 'Speakers and cards', 'Lautsprecher und Karten'), [
      [T('Prova delle casse', 'Speaker test', 'Lautsprechertest'), T('Un rumore da una cassa alla volta', 'A noise from one speaker at a time', 'Ein Rauschen aus einem Lautsprecher nach dem anderen'), [[T('Apri', 'Open', 'Öffnen'), () => { passo('vol')(); apriDet('#testPanel'); }]]],
      [T('Livelli delle casse', 'Speaker levels', 'Lautsprecherpegel'), T('Con il rumore di prova e il microfono', 'With the test noise and the microphone', 'Mit Testrauschen und Mikrofon'), [[T('Apri', 'Open', 'Öffnen'), passo('vol')]]],
      [T('Elenco delle schede audio', 'Sound card list', 'Liste der Soundkarten'), T('Se ne hai appena collegata una', 'If you have just connected one', 'Wenn gerade eine angeschlossen wurde'), [[T('Aggiorna', 'Refresh', 'Aktualisieren'), tasto('F5')]]]]]]; };
  const serve = T('Prima serve una calibrazione salvata: segui i passi 1, 2, 3 e 4', 'You need a saved calibration first: follow steps 1, 2, 3 and 4', 'Zuerst wird eine gespeicherte Kalibrierung gebraucht: folge den Schritten 1, 2, 3 und 4');
  // pagina «Altre funzioni» (Strumenti): riquadri con etichetta e comando, come le altre schermate
  function pagina1() {
    const v = $('#v-altro'); if (!v || !v.classList.contains('cur') || !A() || !A().D) return;
    const R = RIGHE(), h = R.map(([k, n, L]) => `<div class="panel" data-mn="${k}"><h3>${n}</h3>${L.map(([e, d, C], i) => `<div class="espr"><span><b>${e}</b><small>${d}</small></span><div class="espb">${C.map(([t, , o = {}], j) => `<button type="button" data-mi="${k}:${i}:${j}"${o.on !== undefined ? ` class="${o.on ? 'act' : ''}" aria-pressed="${!!o.on}"` : ''}${o.off ? ' disabled title="' + esc(serve) + '"' : ''}>${esc(t)}</button>`).join('')}</div></div>`).join('')}${L.some(x => x[2].some(y => y[2] && y[2].off)) && !(A().savedSlots().length || A().camMode()) ? `<p class="note">${esc(serve)}</p>` : ''}</div>`).join('')
      + `<div class="panel" data-mn="tasti"><h3>${T('Tasti', 'Keys', 'Tasten')}</h3><table class="tst tsk"><tbody>${TASTI.map(([t, n]) => `<tr><td>${esc(n)}</td><td><kbd>${t}</kbd></td></tr>`).join('')}</tbody></table></div>`;
    if (v.__h !== h) { v.__h = h; v.innerHTML = '<div class="ovg2 pila" data-no-i18n>' + h + '</div>'; }
  }
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('#v-altro [data-mi]'); if (b) { const [k, i, j] = b.dataset.mi.split(':'); RIGHE().find(m => m[0] === k)[2][+i][2][+j][1](); } if (location.hash === '#altro') setTimeout(pagina1, 60); });
  window.addEventListener('hashchange', () => setTimeout(pagina1, 0));
  // scorciatoie: solo con Ctrl (o F1 e F5), mai mentre è aperta una finestra. B e S le ascolta app.js
  document.addEventListener('keydown', e => {
    const m = $('#modal'); if (!A() || !A().D || (m && !m.hidden) || e.altKey || e.shiftKey || e.repeat) return; const c = e.ctrlKey || e.metaKey, t = c ? 'Ctrl+' + e.key.toUpperCase() : e.key; if (!c && t !== 'F1' && t !== 'F5') return;
    const x = TASTI.find(y => y[0] === t && y[2]); if (x) { e.preventDefault(); x[2](); }
  });
  // altezza della barra: serve al riquadro Aiuto e ai grafici ingranditi, che le stanno sotto
  // --barra: quanto spazio occupa in alto la fascia sempre visibile (0 quando scorre con la pagina)
  const fas = $('#fascia') || nav, alta = () => { const v = (getComputedStyle(fas).position === 'fixed' ? fas.offsetHeight : 0) + 'px'; if (document.documentElement.style.getPropertyValue('--barra') !== v) document.documentElement.style.setProperty('--barra', v); }; alta(); window.addEventListener('resize', alta); if (window.ResizeObserver) new ResizeObserver(alta).observe(fas, { box: 'border-box' });
  window.RCMenu = { righe: RIGHE, tasti: TASTI, disegna: pagina1 };
})();
