/* RoomCurve - cornice del programma: menu a sinistra con otto voci, le schede di ogni voce in cima alla pagina, e la fascia in alto sempre visibile
   con banco attivo, audio, volume, muto e livelli. Qui non c'è nessun calcolo: ogni pulsante preme un comando che c'era già.
   RoomCurve - program frame: left menu with eight entries, the tabs of each entry at the top of the page, and an always visible top band. Display only. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s), A = () => window.__app, T = (it, en, de) => ({ en, de })[window.RC_LANG] || it;
  const nav = $('#nav'), main = $('main'); if (!nav || !main) return;
  // voce del menu: nome, e le sue schede [dove, nome, a cosa serve]. Ogni funzione sta in un posto solo
  const SEZ = [
    ['volume', T('Volume', 'Volume', 'Lautstärke'), [
      ['sinottico:1', T('Volume', 'Volume', 'Lautstärke'), T('Volume, bilanciamento e curva di ascolto', 'Volume, balance and listening curve', 'Lautstärke, Balance und Hörkurve')],
      ['sinottico:2', T('Toni', 'Tone', 'Klang'), T('Bassi, medi e alti', 'Bass, mids and treble', 'Bässe, Mitten und Höhen')],
      ['sinottico:3', T('Suono', 'Sound', 'Sound'), T('Voci, bassi e larghezza del suono', 'Voices, bass and width of the sound', 'Stimmen, Bass und Breite des Klangs')],
      ['sinottico:4', T('Livelli', 'Levels', 'Pegel'), T('Quanto suona forte ogni cassa, adesso', 'How loud each speaker is playing right now', 'Wie laut jeder Lautsprecher gerade spielt')]]],
    ['cal', T('Calibrazione', 'Calibration', 'Kalibrierung'), []],
    ['eq', T('Equalizzazione', 'Equalisation', 'Equalizer'), [
      ['dsp:1', T('Canali', 'Channels', 'Kanäle'), T('Livello, ritardo e incrocio di ogni cassa', 'Level, delay and crossover of each speaker', 'Pegel, Verzögerung und Trennung jedes Lautsprechers') + ' (Ctrl+D)'],
      ['dsp:2', T('Equalizzatore', 'Equaliser', 'Equalizer'), T('Alza o abbassa le note a mano, una cassa alla volta', 'Raise or lower notes by hand, one speaker at a time', 'Töne von Hand anheben oder absenken')],
      ['dsp:3', T('Bassi', 'Bass', 'Bass'), T('Gestione dei bassi, sub e ascolto in casa', 'Bass management, subs and home listening', 'Bassmanagement, Subs und Hören zu Hause')],
      ['incroci', T('Incroci', 'Crossovers', 'Trennfrequenzen'), T('Da quale nota in giù suona il subwoofer', 'Below which note the subwoofer plays', 'Unter welchem Ton der Subwoofer spielt')],
      ['cassa', T('Correzione cassa', 'Speaker correction', 'Lautsprecherkorrektur'), T('Corregge la cassa da sola, misurata da vicino', 'Corrects the speaker itself, measured up close', 'Korrigiert den Lautsprecher selbst, aus der Nähe gemessen')]]],
    ['stanza', T('Stanza', 'Room', 'Raum'), [
      ['imp:1', T('Impianto', 'System', 'Anlage'), T('Quante casse e quanti subwoofer', 'How many speakers and subwoofers', 'Wie viele Lautsprecher und Subwoofer')],
      ['imp:2', T('Dati della stanza', 'Room data', 'Raumdaten'), T('Misure e arredamento, facoltativi', 'Size and furniture, optional', 'Maße und Möbel, freiwillig')],
      ['dis', T('Dove ti siedi', 'Where you sit', 'Sitzplatz'), T('Il posto di ascolto e i punti da misurare', 'The listening place and the points to measure', 'Der Hörplatz und die Messpunkte')]]],
    ['strumenti', T('Strumenti', 'Tools', 'Werkzeuge'), [
      ['rta', T('Analizzatore', 'Analyser', 'Analysator'), T('Quello che il microfono sente in questo momento', 'What the microphone hears right now', 'Was das Mikrofon gerade hört') + ' (Ctrl+R)'],
      ['altro', T('Altre funzioni', 'More functions', 'Weitere Funktionen'), T('File, importa ed esporta, comandi e pacchetto debug', 'Files, import and export, commands and debug package', 'Dateien, Import und Export, Befehle und Debug-Paket')]]],
    ['stato', T('Stato e prove', 'Status and tests', 'Status und Tests'), [['sinottico:5', T('Stato e prove', 'Status and tests', 'Status und Tests'), T('Collegamento, ritardo e prove dell\'impianto', 'Connection, delay and system tests', 'Verbindung, Verzögerung und Tests der Anlage')]]],
    ['opzioni', T('Opzioni', 'Options', 'Optionen'), [['impostazioni', T('Opzioni', 'Options', 'Optionen'), T('Lingua, aspetto, avvio, aggiornamenti', 'Language, appearance, startup, updates', 'Sprache, Aussehen, Start, Updates') + ' (Ctrl+,)']]]];
  const PASSI = [T('Collega', 'Connect', 'Verbinden'), T('Misura', 'Measure', 'Messen'), T('Ascolta', 'Listen', 'Hören'), T('Salva', 'Save', 'Speichern')];
  // le pagine Impianto, Dove ti siedi, Incroci e Correzione cassa servono anche nel percorso: «modo» ricorda da quale voce ci si è arrivati
  let modo = null; const ora = () => { const h = location.hash.slice(1) || 'motore', a = A(); return h === 'calibrazione' ? h + ':' + ((a && a.D.calib) || {}).step : h; };
  const tab = k => ((A().D.tabs || {})[k]) || 1;
  function dove() {   // [voce, scheda]
    const k = ora(); if (modo && modo.k !== k) modo = null; if (modo) return [modo.s, modo.t];
    if (k === 'sinottico') return tab(k) === 5 ? ['stato', 'sinottico:5'] : ['volume', 'sinottico:' + tab(k)]; if (k === 'dsp') return ['eq', 'dsp:' + tab(k)];
    if (k === 'rta' || k === 'altro') return ['strumenti', k]; if (k === 'impostazioni' || k === 'guida') return ['opzioni', 'impostazioni']; return ['cal', ''];
  }
  const parte = k => { if (!A() || !A().D) return 0; if (k === 'sinottico' || k === 'dsp') return tab(k); if (k === 'calibrazione:imp' && modo && modo.k === k) return +modo.t.split(':')[1]; return 0; };
  // si può aprire? Volume, Stato e Analizzatore vogliono una calibrazione salvata, gli incroci almeno una misura
  const pronta = t => /^(sinottico|rta)/.test(t) ? A().savedSlots().length > 0 || A().camMode() : t === 'incroci' ? !!(window.__misurati && window.__misurati()) : true;
  function vai(t, da) {
    const s = SEZ.find(x => x[2].some(y => y[0] === t)); if (!s) return false; if (!pronta(t)) { dici(da || $(`#lato [data-sez="${s[0]}"]`), s[2].find(y => y[0] === t)[1]); return false; }
    const [h, i] = t.split(':'), a = A(); modo = null;
    if (h === 'incroci' || h === 'imp' || h === 'dis') { const p = h === 'incroci' ? 'fil' : h; if (location.hash !== '#calibrazione') { a.D.calib.step = p; location.hash = '#calibrazione'; } modo = { k: 'calibrazione:' + p, s: s[0], t }; if (h === 'incroci') window.__apriDet('Gestione dei bassi'); else window.__calGo(p); if (ora() !== modo.k) modo = null; }
    else { if (h === 'cassa') modo = { k: 'cassa', s: 'eq', t }; location.hash = '#' + h; if (i) window.RCSchede.go(h, +i); }
    scrollTo(0, 0); window.RCSchede.apply(); if (window.RCStrada) window.RCStrada.render(); aggiorna(); return true;
  }
  function percorso() {   // la voce Calibrazione: torna al passo dove si era, o al primo che manca
    modo = null; let s = null; try { s = window.__strada && window.__strada(); } catch (e) {}
    const k = ora(); if (!/^calibrazione|^motore/.test(k)) { const d = (s && s.done) || [], q = [0, 1, 2, 3].findIndex(i => !d[i]); if (q === 0) window.RCWz.go('out'); else location.hash = '#calibrazione'; } window.RCSchede.apply(); if (window.RCStrada) window.RCStrada.render(); window.__calRefresh && location.hash === '#calibrazione' && window.__calRefresh(); aggiorna();
  }
  // menu a sinistra
  const lato = document.createElement('div'); lato.id = 'lato'; lato.dataset.noI18n = ''; lato.setAttribute('role', 'navigation'); lato.innerHTML = SEZ.map(([k, n]) => `<button data-sez="${k}">${n}</button>`).join(''); nav.querySelector('.shbrand').after(lato);
  lato.addEventListener('click', e => { const b = e.target.closest('[data-sez]'); if (!b) return; const s = SEZ.find(x => x[0] === b.dataset.sez); if (s[0] === 'cal') return percorso(); const [qs, qt] = dove(); if (qs === s[0] && qt !== s[2][0][0]) return vai(s[2][0][0], b); const t = s[2].find(y => pronta(y[0])); if (t) vai(t[0], b); else dici(b, s[1]); });
  // le schede della voce aperta
  const sz = document.createElement('div'); sz.id = 'sezioni'; sz.className = 'sezioni'; sz.hidden = true; sz.dataset.noI18n = ''; main.prepend(sz);
  sz.addEventListener('click', e => { const b = e.target.closest('[data-vai]'); if (b) vai(b.dataset.vai, b); });
  // una voce che ancora non si può usare dice cosa manca e ci porta: niente pulsanti spenti senza spiegazione
  const manca = document.createElement('div'); manca.id = 'manca'; manca.hidden = true; manca.dataset.noI18n = ''; manca.setAttribute('role', 'alertdialog'); manca.setAttribute('aria-labelledby', 'mancaT'); document.body.append(manca);
  const via = () => { manca.hidden = true; };
  function dici(b, nome) {
    let s = null; try { s = window.__strada && window.__strada(); } catch (e) {}
    const d = (s && s.done) || [], q = Math.max(0, [0, 1, 2, 3].findIndex(i => !d[i])), n = nome || b.textContent, mis = !(window.__misurati && window.__misurati()) && n === SEZ[2][2][3][1];
    manca.innerHTML = `<b id="mancaT">${mis ? T(`${n}: prima misura almeno un punto`, `${n}: measure at least one point first`, `${n}: zuerst mindestens einen Punkt messen`) : T(`${n}: prima salva una calibrazione`, `${n}: save a calibration first`, `${n}: zuerst eine Kalibrierung speichern`)}</b><p>${T('Adesso manca il passo', 'The missing step is', 'Es fehlt der Schritt')} <b>${q + 1} · ${PASSI[q]}</b>.</p><div class="row"><button class="wznext" data-mv="${q + 1}">${T('Vai a', 'Go to', 'Gehe zu')} ${PASSI[q]}</button><button data-mv="0">${T('Chiudi', 'Close', 'Schließen')}</button></div>`;
    manca.hidden = false; const r = b.getBoundingClientRect(); manca.style.top = Math.max(8, Math.min(innerHeight - manca.offsetHeight - 8, r.top)) + 'px'; manca.style.left = Math.min(innerWidth - manca.offsetWidth - 8, Math.max(8, r.left < 40 ? r.right + 8 : r.left)) + 'px'; manca.querySelector('button').focus();
  }
  manca.addEventListener('click', e => { const b = e.target.closest('[data-mv]'); if (!b) return; via(); const p = +b.dataset.mv; if (!p) return; modo = null; window.RCWz.go(['out', 'mis', 'fil', 'esp'][p - 1]); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !manca.hidden) { e.stopPropagation(); via(); } }, true);
  document.addEventListener('pointerdown', e => { if (!manca.hidden && !manca.contains(e.target)) via(); }, true); window.addEventListener('hashchange', via);
  // fascia in alto, una riga sola: nome del banco attivo (si sceglie nella pagina Volume), stato dell'audio, volume, muto e livelli. I comandi secondari dell'audio stanno nel piccolo menu «Cambia»
  const st = $('#shState'); if (st) $('#fStato').append(st);
  // i pulsanti «Vai» delle tabelle di stato e delle righe che rimandano a un'altra pagina
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-vaif]'); if (!b) return; const k = b.dataset.vaif; if (/^(out|mic|mis|esp|vol)$/.test(k)) { modo = null; window.RCWz.go(k); } else vai(k, b); });
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-fm]'), p = $('#fStato .fpop'); if (!p) return; const o = !!b && p.hidden; p.hidden = !o; const q = $('#fStato [data-fm]'); if (q) q.setAttribute('aria-expanded', String(o)); });
  // la curva di ascolto è una riga del riquadro Volume
  { const c = $('#volCurve'), bal = $('.volp .synprof'); if (c && bal) bal.after(c); }
  function aggiorna() {
    const a = A(); if (!a || !a.D) return; const D = a.D, v = (Math.round(D.vol * 10) / 10).toFixed(1), o = $('#fVol'), t = (D.vol > 0 ? '+' : '') + (window.RC_LANG === 'en' ? v : v.replace('.', ',')); if (o.dataset.v !== t) { o.dataset.v = t; o.textContent = t; }
    const m = $('#fMuto'); m.classList.toggle('on', !!D.mute); m.setAttribute('aria-pressed', String(!!D.mute)); const s = m.querySelector('span'), q = D.mute ? 'Muto attivo' : 'Muto'; if (s.dataset.q !== q) { s.dataset.q = q; s.textContent = q; }
    { const sv = a.savedSlots(), x = sv.find(y => y.p.id === D.dsp.cur), n = a.trial ? T('prova, non salvata', 'trial, not saved', 'Probe, nicht gespeichert') : x ? (x.i + 1) + ' · ' + a.calNm(x.p.name) : a.curPreset() && a.hasCorr(a.curPreset()) ? a.calNm(a.curPreset().name) : T('nessuno', 'none', 'keiner'), e = $('#fNome'); if (e.__n !== n) { e.__n = n; e.textContent = n; e.title = n; } }
    if (window.RCStato) window.RCStato.disegna();
    const [sez, sch] = dove(), solo = (() => { try { const x = window.__strada && window.__strada(); return !!(x && x.solo); } catch (e) { return false; } })();
    lato.querySelectorAll('[data-sez]').forEach(b => { const x = SEZ.find(y => y[0] === b.dataset.sez), no = x[2].length > 0 && !x[2].some(y => pronta(y[0])), c = x[0] === sez; b.classList.toggle('cur', c); b.classList.toggle('no', no); b.setAttribute('aria-current', c ? 'page' : 'false'); });
    const S = SEZ.find(x => x[0] === sez), h = S[2].length ? (S[2].length === 1 ? `<h1 class="szn">${S[1]}</h1>` : `<div class="szt" role="tablist">${S[2].map(([k, n, x]) => `<button role="tab" data-vai="${k}" title="${x}" class="${k === sch ? 'act' : ''}${pronta(k) ? '' : ' no'}" aria-selected="${k === sch}">${n}</button>`).join('')}</div>`) + `<button class="stq${D.why ? ' act' : ''}" data-why aria-pressed="${!!D.why}">? ${T('Spiegazioni', 'Explanations', 'Erklärungen')}</button>` : '';
    sz.hidden = !h || solo; if (sz.__h !== h) { sz.__h = h; sz.innerHTML = h; } document.body.dataset.sez = sez; document.body.dataset.sch = sch.split(':')[0]; document.body.dataset.parte = sch.split(':')[1] || '';
  }
  const parti = setInterval(() => { if (A() && A().D) { clearInterval(parti); aggiorna(); } }, 60);
  window.addEventListener('hashchange', aggiorna); window.RCFascia = { aggiorna, manca: dici, vai, parte, percorso, sez: () => A() && A().D ? dove()[0] : 'cal', sch: () => dove()[1], SEZ }; document.documentElement.classList.add('cornice');
})();
