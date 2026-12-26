/* RoomCurve - «Avvia l'audio» da solo all'apertura: si può partire? Se no, cosa manca.
   Solo decisioni e testi, provabili senza schede. La scheda si riconosce come fa il motore (ID, oppure nome esatto se è uno solo).
   RoomCurve - automatic "Start audio" at launch: can it start? If not, what is missing. Decisions and texts only. */
(function (root, make) { const m = make(root); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCAutoStart = m; })(typeof window !== 'undefined' ? window : globalThis, function (root) {
  const RC = () => root.RCReconnect || require('./reconnect.js'), VB = () => root.RCVbCable || require('./vbcable.js');
  /* o: ready, devs, eng {in,out,inName,outName,outGuess}, used, layout; con CamillaDSP: cam (impostazioni) e camdev (elenco).
     k: ok = si può partire, wait = elenco non ancora arrivato, altrimenti cosa manca.
     used = l'audio andava già o c'è una calibrazione salvata: canali e uscita scelta non si rimettono in discussione, si parte come sempre. */
  function direct(e, layout) {
    return !!e && e.kind !== 'camilla' && e.mode === 'asio' && e.asioDirect === true &&
      (layout === '7.1' || !['ac3','eac3'].includes(e.bits));
  }
  function check(o) {
    if (!o || !o.ready) return { k: 'wait' };
    const e = o.eng || {};
    if (o.cam) {
      const c = o.cam, L = o.camdev; if (!L) return { k: 'wait' };
      if (L.msg) return { k: 'sys', msg: L.msg };
      if (c.backend !== 'Pulse' && !c.capture) return { k: 'in0' };
      if (!c.playback) return { k: 'out0' };
      if ((L.playback || []).length && !L.playback.some(d => d.id === c.playback)) return { k: 'outgone', name: c.playback };
      if (c.backend !== 'Pulse' && (L.capture || []).length && !L.capture.some(d => d.id === c.capture)) return { k: 'ingone', name: c.capture };
      return { k: 'ok' };
    }
    const devs = o.devs || [], find = (id, n) => RC().resolveDevice(devs, id, n), need = VB().need(o.layout);
    const i = e.in || e.inName ? find(e.in, e.inName) : null, u = e.out || e.outName ? find(e.out, e.outName) : null;
    if (!i) return devs.some(d => VB().isCable(d.name)) ? (e.in ? { k: 'ingone', name: e.inName || '' } : { k: 'in0' }) : { k: 'cable' };
    if (direct(e, o.layout)) {
      if (!e.asio) return { k: 'out0' };
      if (!(o.asio || []).includes(e.asio)) return { k: 'outgone', name: 'ASIO: ' + e.asio };
      if (!o.used && (i.ch || 0) < need) return { k: 'ch', ch: i.ch || 0, need };
      return { k: 'ok' };
    }
    if (!e.out) return { k: 'out0' };
    if (!u) return { k: 'outgone', name: e.outName || '' };
    if (i.id === u.id) return { k: 'same' };
    if (!o.used) {
      if (/cable|vb-audio|voicemeeter|virtual/i.test(u.name || '')) return { k: 'outvirt', name: u.name };
      if ((i.ch || 0) < need) return { k: 'ch', ch: i.ch || 0, need };
      if (e.outGuess) return { k: 'guess', name: u.name };
    }
    return { k: 'ok' };
  }
  // manca solo che la scheda torni: si aspetta e poi si parte da soli
  const waits = s => !!s && (s.k === 'outgone' || s.k === 'ingone');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function text(s, lang) {
    const T = (it, en, de) => lang === 'en' ? en : lang === 'de' ? de : it, n = s.name ? ': ' + s.name : '';
    const sur = s.need === 8 ? '7.1 Surround' : '5.1 Surround';
    switch (s.k) {
      case 'cable': return { s: T('Manca la scheda virtuale', 'The virtual card is missing', 'Das virtuelle Gerät fehlt'), t: T('Manca la scheda audio virtuale (VB-CABLE)', 'The virtual audio card (VB-CABLE) is missing', 'Das virtuelle Audiogerät (VB-CABLE) fehlt'), p: T('Senza, l\'audio del PC non può passare da RoomCurve. Al passo Collega trovi il pulsante per installarla.', 'Without it the PC\'s audio cannot pass through RoomCurve. The Connect step has the button to install it.', 'Ohne es kann der PC-Ton nicht durch RoomCurve laufen. Im Schritt Verbinden gibt es die Schaltfläche zum Installieren.') };
      case 'in0': return { s: T('Scegli la scheda virtuale', 'Choose the virtual card', 'Virtuelles Gerät wählen'), t: T('Scegli la sorgente', 'Choose the source', 'Quelle wählen'), p: T('Alla voce «Sorgente» scegli la scheda virtuale, per esempio CABLE Input. Poi l\'audio parte da solo.', 'Under “Source” choose the virtual card, for example CABLE Input. The audio then starts by itself.', 'Wähle unter „Quelle“ das virtuelle Gerät, zum Beispiel CABLE Input. Danach startet der Ton von selbst.') };
      case 'ingone': return { s: T('La scheda virtuale non c\'è', 'The virtual card is not there', 'Virtuelles Gerät nicht gefunden'), t: T('La scheda virtuale scelta non c\'è', 'The chosen virtual card is not there', 'Das gewählte virtuelle Gerät ist nicht da') + n, p: T('Scegline un\'altra alla voce «Sorgente»; se torna quella di prima, l\'audio parte da solo.', 'Choose another one under “Source”; if the previous one comes back, the audio starts by itself.', 'Wähle unter „Quelle“ ein anderes; kommt das vorherige zurück, startet der Ton von selbst.') };
      case 'ch': return { s: T(`La scheda virtuale è a ${s.ch} canali`, `The virtual card has ${s.ch} channels`, `Virtuelles Gerät: nur ${s.ch} Kanäle`), t: T(`La scheda virtuale è a ${s.ch} canali: per il tuo impianto ne servono ${s.need}`, `The virtual card has ${s.ch} channels: your system needs ${s.need}`, `Das virtuelle Gerät hat ${s.ch} Kanäle: Deine Anlage braucht ${s.need}`), p: T(`In Windows, scheda Riproduzione: scegli CABLE Input, premi Configura e scegli ${sur}. Se il tuo impianto è più piccolo, sceglilo in Collega › Impianto.`, `In Windows, Playback tab: choose CABLE Input, press Configure and choose ${sur}. If your system is smaller, choose it in Connect › System.`, `In Windows, Reiter Wiedergabe: CABLE Input wählen, Konfigurieren drücken und ${sur} wählen. Ist deine Anlage kleiner, wähle sie unter Verbinden › Anlage.`), cpl: 1, go: T('Avvia lo stesso', 'Start anyway', 'Trotzdem starten') };
      case 'out0': return { s: T('Scegli la scheda delle casse', 'Choose the speakers\' card', 'Gerät der Lautsprecher wählen'), t: T('Scegli l\'uscita: la scheda collegata alle casse', 'Choose the output: the card connected to the speakers', 'Wähle den Ausgang: das Gerät mit den Lautsprechern'), p: T('Appena la scegli alla voce «Uscita», l\'audio parte da solo.', 'As soon as you choose it under “Output”, the audio starts by itself.', 'Sobald du es unter „Ausgang“ wählst, startet der Ton von selbst.') };
      case 'guess': return { s: T('Conferma la scheda delle casse', 'Confirm the speakers\' card', 'Gerät der Lautsprecher bestätigen'), t: T('È questa la scheda collegata alle casse?', 'Is this the card connected to the speakers?', 'Ist dies das Gerät mit den Lautsprechern?'), p: T(`Ci sono più schede e RoomCurve ha proposto «${s.name}». Se è giusta avvia l'audio, se no scegline un'altra alla voce «Uscita».`, `There are several cards and RoomCurve suggested “${s.name}”. If it is right, start the audio; if not, choose another one under “Output”.`, `Es gibt mehrere Geräte und RoomCurve hat „${s.name}“ vorgeschlagen. Wenn das stimmt, starte den Ton, sonst wähle unter „Ausgang“ ein anderes.`), go: T('È giusta: avvia l\'audio', 'It is right: start the audio', 'Stimmt: Audio starten') };
      case 'outgone': return { s: T('La scheda delle casse non è collegata', 'The speakers\' card is not connected', 'Gerät der Lautsprecher nicht verbunden'), t: T('La scheda delle casse non è collegata', 'The speakers\' card is not connected', 'Das Gerät der Lautsprecher ist nicht verbunden') + n, p: T('Collegala o accendi l\'amplificatore: appena torna, l\'audio parte da solo. Oppure scegli un\'altra uscita.', 'Connect it or switch the amplifier on: as soon as it is back, the audio starts by itself. Or choose another output.', 'Schließe es an oder schalte den Verstärker ein: Sobald es wieder da ist, startet der Ton von selbst. Oder wähle einen anderen Ausgang.') };
      case 'outvirt': return { s: T('L\'uscita è una scheda virtuale', 'The output is a virtual card', 'Der Ausgang ist virtuell'), t: T('L\'uscita scelta è una scheda virtuale', 'The chosen output is a virtual card', 'Der gewählte Ausgang ist ein virtuelles Gerät') + n, p: T('Alla voce «Uscita» scegli la scheda vera, quella collegata alle casse.', 'Under “Output” choose the real card, the one connected to the speakers.', 'Wähle unter „Ausgang“ das echte Gerät mit den Lautsprechern.') };
      case 'same': return { s: T('Sorgente e uscita sono uguali', 'Source and output are the same', 'Quelle und Ausgang sind gleich'), t: T('Sorgente e uscita sono la stessa scheda', 'Source and output are the same card', 'Quelle und Ausgang sind dasselbe Gerät'), p: T('La sorgente è la scheda virtuale, l\'uscita è quella collegata alle casse: scegline due diverse.', 'The source is the virtual card, the output is the one connected to the speakers: choose two different ones.', 'Die Quelle ist das virtuelle Gerät, der Ausgang das mit den Lautsprechern: Wähle zwei verschiedene.') };
      case 'sys': return { s: T('Manca qualcosa in Collega', 'Something is missing in Connect', 'Im Schritt Verbinden fehlt etwas'), t: T('Il sistema audio non risponde', 'The audio system is not responding', 'Das Audiosystem antwortet nicht'), p: String(s.msg || '') };
    }
    return null;
  }
  const btn = (a, t, big) => `<button${big ? ' class="big"' : ''} data-a="${a}">${esc(t)}</button>`;
  // riquadro al passo Collega, dello stesso tipo di quello di VB-CABLE
  function html(s, lang) {
    const x = text(s, lang); if (!x) return '';
    const T = (it, en, de) => lang === 'en' ? en : lang === 'de' ? de : it;
    const again = /^(outgone|ingone|sys)$/.test(s.k) ? btn('dev-ref', T('Cerca di nuovo la scheda', 'Look for the card again', 'Gerät noch einmal suchen'), 1) + btn('cpl', T('Apri le impostazioni audio di Windows', 'Open the Windows sound settings', 'Windows-Soundeinstellungen öffnen')) : /^(out0|in0|outvirt|same)$/.test(s.k) ? btn('dev-pick', T('Scegli la scheda', 'Choose the card', 'Gerät wählen'), 1) : '';
    const b = again + (x.cpl ? btn('cpl', T('Apri le impostazioni audio di Windows', 'Open the Windows sound settings', 'Windows-Soundeinstellungen öffnen'), 1) : '') + (x.go ? btn('eng-start', x.go, !x.cpl) : '');
    return `<div class="vbbox"><b class="vbt">${esc(x.t)}</b><p>${esc(x.p)}</p>${b ? `<div class="row">${b}</div>` : ''}</div>`;
  }
  // riquadro nei passi Livelli e Misura quando l'audio è fermo: lì serve, e prima non si capiva
  function calHtml(s, lang) {
    const T = (it, en, de) => lang === 'en' ? en : lang === 'de' ? de : it, x = s.k === 'ok' || s.k === 'wait' ? null : text(s, lang);
    // il pulsante sta in un posto solo: se quello grande in basso fa già la cosa che serve, qui lo si indica; se no è qui
    let foot = false; try { const n = root.__strada && root.__strada().next; foot = !!(n && n.at && (n.at.c === 'wstart' || n.at.c === 'vai' && n.at.s === 'out')); } catch (e) {}
    return `<div class="vbbox calaud"><b class="vbt">${(/^(fil|esp)$/.test(((root.__app || {}).D || {}).calib && root.__app.D.calib.step) ? T('L\'audio è fermo: per ascoltare serve avviarlo', 'The audio is stopped: start it to listen', 'Der Ton ist aus: Zum Anhören muss er laufen') : T('L\'audio è fermo: per misurare serve avviarlo', 'The audio is stopped: it has to run for the measurement', 'Der Ton ist aus: Für die Messung muss er laufen'))}</b>${x ? `<p><b>${esc(x.t)}.</b> ${esc(x.p)}</p>` : ''}${foot ? `<p class="caldo">${x && !x.go ? T('Premi il pulsante grande in basso: ti porta dove si sistema.', 'Press the big button below: it takes you where to fix it.', 'Drücke die große Schaltfläche unten: Sie führt dich zur Lösung.') : T('Premi il pulsante grande in basso.', 'Press the big button below.', 'Drücke die große Schaltfläche unten.')}</p>` : `<div class="row">${x && !x.go ? `<button class="big" data-c="vai" data-s="out">${T('Vai a Collega', 'Go to Connect', 'Zu Verbinden')}</button>` : `<button class="big" data-c="wstart">${esc(x ? x.go : T('Avvia l\'audio', 'Start the audio', 'Audio starten'))}</button>`}</div>`}</div>`;
  }
  return { direct, check, waits, text, html, calHtml };
});
