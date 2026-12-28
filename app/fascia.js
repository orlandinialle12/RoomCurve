/* RoomCurve - cornice del programma: menu a sinistra e fascia in alto sempre visibile con banco, volume, muto, audio e livelli.
   Qui non c'è nessuna funzione nuova e nessun calcolo: ogni pulsante preme un comando che c'era già, ogni valore si legge soltanto.
   RoomCurve - program frame: left menu and an always visible top band. Display only. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), A = () => window.__app, T = (it, en, de) => ({ en, de })[window.RC_LANG] || it;
  const nav = $('#nav'), wrap = $('.wrap'); if (!nav || !wrap) return;
  // pagina, nome, a cosa serve in parole semplici
  const VOCI = [
    ['', [['sinottico:1', T('Volume', 'Volume', 'Lautstärke'), T('Volume, bilanciamento e calibrazione in uso', 'Volume, balance and calibration in use', 'Lautstärke, Balance und aktive Kalibrierung')]]],
    [T('Ascolto', 'Listening', 'Hören'), [['sinottico:2', T('Toni', 'Tone', 'Klang'), T('Bassi, medi e alti', 'Bass, mids and treble', 'Bässe, Mitten und Höhen')], ['sinottico:3', T('Suono', 'Sound', 'Sound'), T('Voci, bassi e larghezza del suono', 'Voices, bass and width of the sound', 'Stimmen, Bass und Breite des Klangs')], ['sinottico:4', T('Livelli', 'Levels', 'Pegel'), T('Quanto suona forte ogni cassa, adesso', 'How loud each speaker is playing right now', 'Wie laut jeder Lautsprecher gerade spielt')]]],
    [T('Strumenti', 'Tools', 'Werkzeuge'), [['dsp', T('DSP: canali', 'DSP: channels', 'DSP: Kanäle'), T('Regola a mano livello, ritardo ed equalizzatore di ogni cassa', 'Adjust level, delay and equaliser of each speaker by hand', 'Pegel, Verzögerung und Equalizer jedes Lautsprechers von Hand') + ' (Ctrl+D)'], ['incroci', T('Incroci', 'Crossovers', 'Trennfrequenzen'), T('Da quale nota in giù suona il subwoofer', 'Below which note the subwoofer plays', 'Unter welchem Ton der Subwoofer spielt')], ['rta', T('Analizzatore', 'Analyser', 'Analysator'), T('Quello che il microfono sente in questo momento', 'What the microphone hears right now', 'Was das Mikrofon gerade hört') + ' (Ctrl+R)'], ['cassa', T('Correzione cassa', 'Speaker correction', 'Lautsprecher'), T('Corregge la cassa da sola, misurata da vicino', 'Corrects the speaker itself, measured up close', 'Korrigiert den Lautsprecher selbst, aus der Nähe gemessen')], ['sinottico:5', T('Stato e prove', 'Status and tests', 'Status und Tests'), T('Collegamento, ritardo e prove dell\'impianto', 'Connection, delay and system tests', 'Verbindung, Verzögerung und Tests der Anlage')]]],
    [T('Programma', 'Program', 'Programm'), [['impostazioni', T('Opzioni', 'Options', 'Optionen'), T('Lingua, colori, avvio, aggiornamenti', 'Language, colours, startup, updates', 'Sprache, Farben, Start, Updates') + ' (Ctrl+,)']]]];
  const DOPO = /^(sinottico|dsp|rta|incroci)/, PASSI = [T('Collega', 'Connect', 'Verbinden'), T('Misura', 'Measure', 'Messen'), T('Ascolta', 'Listen', 'Hören'), T('Salva', 'Save', 'Speichern')];
  // menu a sinistra
  const lato = document.createElement('div'); lato.id = 'lato'; lato.dataset.noI18n = '';
  lato.innerHTML = VOCI.map(([g, L]) => `<div class="lg" role="group"${g ? ` aria-label="${g}"` : ''}>${g ? `<b>${g}</b>` : ''}${L.map(([k, n, x]) => `<button data-dopo="${k}" title="${x}">${n}</button>`).join('')}</div>`).join('');
  const marca = nav.querySelector('.shbrand'), menu = $('#shMenu'); marca.after(lato);
  // i menu File, Configura e Info stanno chiusi in «Altre funzioni» finché non servono
  if (menu) {
    const b = document.createElement('button'); b.className = 'apri'; b.id = 'altreFun'; b.textContent = T('Altre funzioni', 'More functions', 'Weitere Funktionen');
    const apri = v => { menu.hidden = !v; b.setAttribute('aria-expanded', String(!!v)); if (v) menu.scrollIntoView({ block: 'nearest' }); }; b.addEventListener('click', () => apri(menu.hidden));
    const g = lato.lastElementChild; g.append(b, menu); apri(false); menu.dataset.sm = '1'; window.RCAltre = apri;
  }
  // una voce che ancora non si può usare dice cosa manca e ci porta: niente pulsanti spenti senza spiegazione
  const manca = document.createElement('div'); manca.id = 'manca'; manca.hidden = true; manca.dataset.noI18n = ''; manca.setAttribute('role', 'alertdialog'); manca.setAttribute('aria-labelledby', 'mancaT'); document.body.append(manca);
  const via = () => { manca.hidden = true; };
  function dici(b, nome) {
    let s = null; try { s = window.__strada && window.__strada(); } catch (e) {}
    const d = (s && s.done) || [], q = Math.max(0, [0, 1, 2, 3].findIndex(i => !d[i])), n = nome || b.textContent;
    manca.innerHTML = `<b id="mancaT">${T(`${n}: prima salva una calibrazione`, `${n}: save a calibration first`, `${n}: zuerst eine Kalibrierung speichern`)}</b><p>${T('Adesso manca il passo', 'The missing step is', 'Es fehlt der Schritt')} <b>${q + 1} · ${PASSI[q]}</b>.</p><div class="row"><button class="wznext" data-mv="${q + 1}">${T('Vai a', 'Go to', 'Gehe zu')} ${PASSI[q]}</button><button data-mv="0">${T('Chiudi', 'Close', 'Schließen')}</button></div>`;
    manca.hidden = false; const r = b.getBoundingClientRect(); manca.style.top = Math.max(8, Math.min(innerHeight - manca.offsetHeight - 8, r.top - 12)) + 'px'; manca.querySelector('button').focus();
  }
  manca.addEventListener('click', e => { const b = e.target.closest('[data-mv]'); if (!b) return; via(); const p = +b.dataset.mv; if (!p) return; const x = $(`#strada [data-p="${p}"]`); if (x && !x.disabled) x.click(); else window.RCWz.go(['out', 'mis', 'fil', 'esp'][p - 1]); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !manca.hidden) { e.stopPropagation(); via(); } }, true);
  document.addEventListener('pointerdown', e => { if (!manca.hidden && !manca.contains(e.target)) via(); }, true); window.addEventListener('hashchange', via);
  lato.addEventListener('click', e => { const b = e.target.closest('[data-dopo].no'); if (b) { e.stopPropagation(); dici(b); } });
  // fascia in alto: il disegno è in index.html, qui ci si portano banco, confronto e stato dell'audio
  const slot = $('.top .slotq'), swap = $('.top .swapb'), st = $('#shState');
  if (slot) $('#fBanco').append(slot); if (swap) $('#fBanco').append(swap); if (st) $('#fStato').append(st);
  function aggiorna() {
    const a = A(); if (!a || !a.D) return; const D = a.D, v = (Math.round(D.vol * 10) / 10).toFixed(1), o = $('#fVol'), t = (D.vol > 0 ? '+' : '') + (window.RC_LANG === 'en' ? v : v.replace('.', ',')); if (o.dataset.v !== t) { o.dataset.v = t; o.innerHTML = `${t}<small>dB</small>`; }
    const m = $('#fMuto'); m.classList.toggle('on', !!D.mute); m.setAttribute('aria-pressed', String(!!D.mute)); const s = m.querySelector('span'), q = D.mute ? 'Muto attivo' : 'Muto'; if (s.dataset.q !== q) { s.dataset.q = q; s.textContent = q; }
    const c = a.savedSlots().length > 0 || a.camMode(), h = location.hash.slice(1) || 'motore', cal = D.calib || {}, ora = h === 'sinottico' ? 'sinottico:' + ((D.tabs || {}).sinottico || 1) : h === 'calibrazione' ? (cal.step === 'fil' && window.__incOn && window.__incOn() ? 'incroci' : '') : h;
    lato.querySelectorAll('[data-dopo]').forEach(b => { const k = b.dataset.dopo, no = !c && DOPO.test(k) && k !== 'dsp'; b.classList.toggle('cur', k === ora); b.setAttribute('aria-current', k === ora ? 'page' : 'false'); b.classList.toggle('no', no); b.toggleAttribute('data-manca', no); });
  }
  const parti = setInterval(() => { if (A() && A().D) { clearInterval(parti); aggiorna(); } }, 60);
  window.addEventListener('hashchange', aggiorna); window.RCFascia = { aggiorna, manca: dici }; document.documentElement.classList.add('cornice');
})();
