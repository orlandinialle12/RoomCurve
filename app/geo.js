/* RoomCurve - impostazione senza microfono, dalla geometria della stanza.
   Pianta dall'alto: dimensioni della stanza, punto d'ascolto e casse trascinabili (o distanze scritte a mano).
   Calcola: ritardi (velocità del suono), stima dei livelli con la distanza (legge dell'inverso del quadrato),
   risonanze assiali della stanza (f = c / 2L), angoli rispetto agli standard ITU / Dolby, incroci consigliati
   per tipo di cassa. Salva uno slot "Geometria (solo ritardi e incroci)": nessuna EQ, perché senza misure non si sa
   come suona la stanza. */
(function () {
  const A = window.__app, CAL = window.CinemaCal, DSP = window.CinemaDSP || window.RCDSP;
  const SOUND = 343;                                   // m/s a circa 20 °C
  const UNITS = { m: { f: 1, s: 'm', step: 0.01, dp: 2 }, cm: { f: 100, s: 'cm', step: 1, dp: 0 }, ft: { f: 3.28084, s: 'ft', step: 0.05, dp: 2 } };
  // angoli consigliati (gradi dal centro dello schermo, positivo = destra): ITU-R BS.775 e Dolby
  const ANG = { 0: [-30, -22], 1: [22, 30], 2: [0, 0], 4: [-110, -90], 5: [90, 110], 6: [-150, -135], 7: [135, 150] };
  const TYPES = { tower: ['Da pavimento (torre)', 60], shelf: ['Da scaffale', 80], small: ['Satelliti piccoli', 120], large: ['Grandi, senza taglio', 'large'] };
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function G() {
    const D = A.D; const g = D.geo = D.geo || {};
    g.unit = UNITS[g.unit] ? g.unit : 'm';
    g.room = g.room && g.room.L > 0 ? g.room : { L: 5, W: 4, H: 2.7 };
    g.seat = g.seat || { x: g.room.W / 2, y: g.room.L * 0.62 };
    g.type = g.type || { fr: 'shelf', c: 'shelf', sur: 'shelf' };
    if (g.levels == null) g.levels = true;
    g.spk = g.spk || {};
    for (const k of A.chList()) if (!g.spk[k]) g.spk[k] = defPos(k, g);
    return g;
  }
  function defPos(k, g) {
    const { W, L } = g.room, s = g.seat;
    return ({ 0: { x: W / 2 - 1.1, y: 0.45 }, 1: { x: W / 2 + 1.1, y: 0.45 }, 2: { x: W / 2, y: 0.35 }, 3: { x: 0.45, y: 0.45 },
      4: { x: 0.3, y: Math.min(L - 0.3, s.y + 0.2) }, 5: { x: W - 0.3, y: Math.min(L - 0.3, s.y + 0.2) },
      6: { x: Math.max(0.3, W / 2 - 1), y: L - 0.3 }, 7: { x: Math.min(W - 0.3, W / 2 + 1), y: L - 0.3 } })[k] || { x: W / 2, y: 0.5 };
  }
  const dist = (p, s) => Math.hypot(p.x - s.x, p.y - s.y);
  const angle = (p, s) => Math.round(Math.atan2(p.x - s.x, s.y - p.y) * 180 / Math.PI);   // 0 = verso lo schermo
  const angOk = (k, a) => { const r = ANG[k]; if (!r) return null; return a >= r[0] - 5 && a <= r[1] + 5; };
  const fmt = (m, g) => { const u = UNITS[g.unit]; return (m * u.f).toFixed(u.dp); };
  const typeOf = (k, g) => k === 2 ? g.type.c : k === 0 || k === 1 ? g.type.fr : g.type.sur;

  function calc() {
    const g = G(), chs = A.chList(), s = g.seat;
    const d = {}; for (const k of chs) d[k] = dist(g.spk[k], s);
    const mains = chs.filter(k => k !== 3), dmax = Math.max(...chs.map(k => d[k]));
    const dmaxMain = Math.max(...mains.map(k => d[k]));
    const rows = chs.map(k => ({ k, d: d[k], delay: Math.round((dmax - d[k]) / SOUND * 1e5) / 100,
      // 3.13: in una stanza il livello cala meno dei 6 dB per raddoppio del campo libero (arriva anche il suono riflesso):
      // circa 3,6 dB per raddoppio a 1–5 m. Con 6 dB le casse vicine venivano abbassate troppo.
      gain: k === 3 || !g.levels ? 0 : Math.round(0.6 * 20 * Math.log10(d[k] / dmaxMain) * 10) / 10,
      ang: k === 3 ? null : angle(g.spk[k], s) }));
    const modes = CAL.roomModes(g.room.L, g.room.W, g.room.H, 200);
    const near = []; for (let i = 1; i < modes.length; i++) if (modes[i].f / modes[i - 1].f < 1.05) near.push([modes[i - 1], modes[i]]);
    const xo = {}; for (const grp of ['fr', 'c', 'sur']) xo[grp] = TYPES[g.type[grp]][1];
    const vol = g.room.L * g.room.W * g.room.H;
    return { rows, modes, near, xo, vol };
  }

  function planSvg() {
    const g = G(), { W, L } = g.room, s = g.seat, sc = Math.min(520 / W, 420 / L), pw = W * sc, ph = L * sc, pad = 28;
    const X = x => pad + x * sc, Y = y => pad + y * sc;
    const arcs = Object.entries(ANG).filter(([k]) => A.chList().includes(+k) && +k !== 2).map(([k, [a1, a2]]) => {
      const R = Math.min(W, L) * 0.42 * sc, p = a => [X(s.x) + R * Math.sin(a * Math.PI / 180), Y(s.y) - R * Math.cos(a * Math.PI / 180)];
      const [x1, y1] = p(a1), [x2, y2] = p(a2);
      return `<path d="M${X(s.x)} ${Y(s.y)} L${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2} Z" class="garc"/>`;
    }).join('');
    const spk = A.chList().map(k => { const p = g.spk[k], ok = angOk(k, angle(p, s));
      return `<g class="gspk${k === 3 ? ' sub' : ''}${ok === false ? ' off' : ''}" data-gk="${k}" tabindex="0" role="button" aria-label="${A.LBL[k]}: trascina per spostare"><line x1="${X(p.x)}" y1="${Y(p.y)}" x2="${X(s.x)}" y2="${Y(s.y)}" class="gray"/><circle cx="${X(p.x)}" cy="${Y(p.y)}" r="${k === 3 ? 15 : 13}"/><text x="${X(p.x)}" y="${Y(p.y) + 4}" text-anchor="middle">${A.LBL[k]}</text></g>`; }).join('');
    return `<svg class="gplan" id="gPlan" viewBox="0 0 ${pw + pad * 2} ${ph + pad * 2}" data-sc="${sc}" data-pad="${pad}" role="img" aria-label="Pianta della stanza vista dall'alto">
      <rect x="${pad}" y="${pad}" width="${pw}" height="${ph}" class="groom"/>
      <rect x="${X(W / 2 - Math.min(1.6, W * 0.35))}" y="${pad - 6}" width="${Math.min(3.2, W * 0.7) * sc}" height="6" class="gscreen"/><text x="${X(W / 2)}" y="${pad - 10}" text-anchor="middle" class="glab">${(window.RC_tr||(s=>s))('schermo')}</text>
      ${arcs}${spk}
      <g class="gseat" data-gk="seat" tabindex="0" role="button" aria-label="Punto d'ascolto: trascina per spostare"><circle cx="${X(s.x)}" cy="${Y(s.y)}" r="11"/><text x="${X(s.x)}" y="${Y(s.y) + 26}" text-anchor="middle" class="glab">tu</text></g>
      <text x="${pad + pw / 2}" y="${ph + pad * 2 - 6}" text-anchor="middle" class="glab">${fmt(W, g)} ${UNITS[g.unit].s}</text>
      <text x="10" y="${pad + ph / 2}" class="glab" transform="rotate(-90 10 ${pad + ph / 2})" text-anchor="middle">${fmt(L, g)} ${UNITS[g.unit].s}</text></svg>`;
  }

  function html() {
    const g = G(), r = calc(), u = UNITS[g.unit], slots = A.D.calib.slots || [];
    const num = (id, v, mn, mx) => `<input type="number" data-g="${id}" value="${fmt(v, g)}" min="${(mn * u.f).toFixed(u.dp)}" max="${(mx * u.f).toFixed(u.dp)}" step="${u.step}">`;
    const tsel = grp => `<select data-g="type-${grp}">${Object.entries(TYPES).map(([k, [n]]) => `<option value="${k}"${g.type[grp] === k ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
    const free = slots.findIndex(s => !s || !A.D.dsp.presets.some(p => p.id === s.id)), def = free >= 0 ? free : 3;
    return `<div class="geohead"><button data-c="step" data-s="imp">← Torna alla calibrazione con il microfono</button><span class="badge">Senza microfono: solo ritardi, livelli stimati e incroci</span></div>
    <div class="geog"><div class="panel"><h3>Pianta della stanza</h3>
      <div class="f3"><div><label class="lbl">Larghezza</label>${num('W', g.room.W, 1.5, 20)}</div><div><label class="lbl">Lunghezza</label>${num('L', g.room.L, 1.5, 30)}</div><div><label class="lbl">Altezza</label>${num('H', g.room.H, 1.8, 8)}</div></div>
      <div class="row" style="margin:8px 0"><span class="note" style="margin:0">Unità</span>${Object.keys(UNITS).map(k => `<button class="sm${g.unit === k ? ' act' : ''}" data-gu="${k}">${UNITS[k].s}</button>`).join('')}</div>
      ${planSvg()}
      <p class="note">Trascina le casse e il punto d'ascolto (tu). Gli spicchi sono gli angoli consigliati (ITU/Dolby): una cassa fuori dallo spicchio diventa gialla.</p></div>
     <div class="panel"><h3>Distanze e ritardi</h3>
      <table class="gtab"><thead><tr><th>Cassa</th><th>Distanza (${u.s})</th><th>Ritardo</th><th>Livello</th><th>Angolo</th></tr></thead><tbody>
      ${r.rows.map(x => { const ok = x.ang == null ? null : angOk(x.k, x.ang); return `<tr><td><b>${A.LBL[x.k]}</b></td><td><input type="number" data-gd="${x.k}" value="${fmt(x.d, g)}" step="${u.step}" min="0" aria-label="Distanza ${A.LBL[x.k]}"></td><td class="tc">${x.delay.toFixed(2)} ms</td><td class="tc">${x.gain > 0 ? '+' : ''}${x.gain.toFixed(1)} dB</td><td class="tc ${ok === false ? 'warn' : ok ? 'ok' : ''}">${x.ang == null ? '—' : x.ang + '°'}${ok === false && ANG[x.k] ? ` <small>(consigliato ${ANG[x.k][0]}…${ANG[x.k][1]}°)</small>` : ''}</td></tr>`; }).join('')}</tbody></table>
      <label class="chk"><input type="checkbox" data-g="levels"${g.levels ? ' checked' : ''}> Stima i livelli con la distanza (−6 dB a ogni raddoppio)</label>
      <p class="note">Ritardi calcolati con la velocità del suono (${SOUND} m/s) rispetto alla cassa più lontana: tutto arriva insieme al tuo posto. I livelli sono solo una stima: rifiniscili a orecchio con «Prova» nella pagina DSP.</p>
      <h4 class="sub">Tipo di casse e incroci consigliati</h4>
      <div class="f3"><div><label class="lbl">Frontali L/R</label>${tsel('fr')}</div><div><label class="lbl">Centrale</label>${tsel('c')}</div><div><label class="lbl">Surround</label>${tsel('sur')}</div></div>
      <p class="note">Incroci: frontali ${r.xo.fr === 'large' ? 'senza taglio' : r.xo.fr + ' Hz'}, centrale ${r.xo.c === 'large' ? 'senza taglio' : r.xo.c + ' Hz'}, surround ${r.xo.sur === 'large' ? 'senza taglio' : r.xo.sur + ' Hz'} (Linkwitz-Riley 24 dB/ott, bassi al sub).</p></div>
     <div class="panel"><h3>Risonanze della stanza</h3>
      <div class="gmodes">${r.modes.map(m => `<span class="cb${r.near.some(([a, b]) => a === m || b === m) ? ' warn' : ''}"><b>${m.f} Hz</b> ${m.dim}${m.n > 1 ? ' ×' + m.n : ''}</span>`).join('')}</div>
      <p class="note">Sono le risonanze teoriche tra le pareti (f = c / 2 × dimensione). ${r.near.length ? 'Quelle gialle cadono quasi insieme: lì i bassi rimbombano di più.' : 'Non ce ne sono due quasi uguali: buona proporzione della stanza.'} Il sub in un angolo dà più bassi ma eccita tutte le risonanze; a un quarto della larghezza dalla parete ne attenua alcune. Con un microfono le corregge la calibrazione completa.</p>
      <p class="note">Volume della stanza: ${(r.vol).toFixed(0)} m³${r.vol < 40 ? ' (piccola: bene un incrocio a 80–100 Hz)' : ''}.</p></div>
     <div class="panel"><h3>Salva</h3>
      <label class="lbl">Slot</label><select data-g="slot">${[0, 1, 2, 3].map(i => { const s = slots[i], ok = s && A.D.dsp.presets.some(p => p.id === s.id); return `<option value="${i}"${i === def ? ' selected' : ''}>Slot ${i + 1}${ok ? ' (sovrascrive: ' + esc(s.name) + ')' : ' · vuoto'}</option>`; }).join('')}</select>
      <div class="row" style="margin-top:10px"><button class="pri big" data-c="geosave">Salva</button></div>
      <p class="note">Lo slot si chiamerà «Geometria (solo ritardi e incroci)»: nessuna correzione della risposta, perché senza microfono non si sa come suona la stanza.</p></div></div>`;
  }

  function save(n) {
    const g = G(), r = calc(), D = A.D, c = D.calib, chs = A.chList();
    const xoFor = k => { const t = TYPES[typeOf(k, g)][1]; return t; };
    const gen = r.xo.fr === 'large' ? 80 : r.xo.fr;
    const p = DSP.normPreset({ suono: 2, id: A.uid(), name: `Slot ${n + 1} · Geometria (solo ritardi e incroci)` });
    for (const x of r.rows) { const ch = p.ch[x.k]; ch.delay = x.delay; ch.gain = x.k === 3 ? 10 : x.gain; ch.peq = []; ch.dist = Math.round(x.d * 100) / 100;
      if (x.k !== 3) { const t = xoFor(x.k); ch.xo = t === 'large' ? 'large' : t === gen ? null : t; } }
    p.bm = { ...p.bm, on: chs.includes(3), xover: gen, lfeTrim: 10, subGain: -10 };
    p.useFir = false; p.geo = true;
    p.calib = { date: new Date().toISOString(), geometry: true, positions: 0, eqLevel: 0 };
    p.calibOrig = JSON.parse(JSON.stringify({ ch: p.ch, bm: p.bm, subs: null, bassSup: null, noSub: false, useFir: false }));
    const old = c.slots[n] && D.dsp.presets.find(q => q.id === c.slots[n].id);
    if (old) { p.id = old.id; Object.assign(old, p); if (!p.subTrim) delete old.subTrim; } else D.dsp.presets.push(p);
    c.slots[n] = { id: p.id, name: p.name, date: p.calib.date, geo: true };
    A.setPreset(p.id, 'geometria'); A.save(); A.applyDSP && A.applyDSP();
    A.toast('Salvato nello slot ' + (n + 1) + ': geometria (solo ritardi e incroci)');
  }

  // durante il trascinamento si spostano solo i disegni (la pianta non viene ricreata, così il puntatore resta agganciato)
  function move(svg, g) {
    const sc = +svg.dataset.sc, pad = +svg.dataset.pad, X = x => pad + x * sc, Y = y => pad + y * sc, s = g.seat;
    svg.querySelectorAll('.gspk').forEach(el => { const p = g.spk[el.dataset.gk]; if (!p) return; const c = el.querySelector('circle'), t = el.querySelector('text'), l = el.querySelector('line');
      c.setAttribute('cx', X(p.x)); c.setAttribute('cy', Y(p.y)); t.setAttribute('x', X(p.x)); t.setAttribute('y', Y(p.y) + 4);
      l.setAttribute('x1', X(p.x)); l.setAttribute('y1', Y(p.y)); l.setAttribute('x2', X(s.x)); l.setAttribute('y2', Y(s.y));
      const k = +el.dataset.gk; el.classList.toggle('off', k !== 3 && angOk(k, angle(p, s)) === false); });
    const se = svg.querySelector('.gseat'); se.querySelector('circle').setAttribute('cx', X(s.x)); se.querySelector('circle').setAttribute('cy', Y(s.y));
    se.querySelector('text').setAttribute('x', X(s.x)); se.querySelector('text').setAttribute('y', Y(s.y) + 26);
  }
  // trascinamento sulla pianta
  function bind(rerender) {
    const svg = document.getElementById('gPlan'); if (!svg) return;
    let drag = null;
    const pt = e => { const b = svg.getBoundingClientRect(), vb = svg.viewBox.baseVal, sc = +svg.dataset.sc, pad = +svg.dataset.pad;
      return { x: ((e.clientX - b.left) * vb.width / b.width - pad) / sc, y: ((e.clientY - b.top) * vb.height / b.height - pad) / sc }; };
    svg.onpointerdown = e => { const t = e.target.closest('[data-gk]'); if (!t) return; drag = t.dataset.gk; try { svg.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); };
    svg.onpointermove = e => { if (!drag) return; const g = G(), q = pt(e), p = { x: clamp(q.x, 0.05, g.room.W - 0.05), y: clamp(q.y, 0.05, g.room.L - 0.05) };
      if (drag === 'seat') g.seat = p; else g.spk[drag] = p; move(svg, g); };
    svg.onpointerup = svg.onpointercancel = () => { if (drag) { drag = null; A.save(); rerender(); } };
    // da tastiera: frecce = 5 cm (Maiusc = 50 cm)
    svg.onkeydown = e => { const t = e.target.closest && e.target.closest('[data-gk]'); const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!t || !d) return;
      e.preventDefault(); const g = G(), k = t.dataset.gk, st = e.shiftKey ? 0.5 : 0.05, p = k === 'seat' ? g.seat : g.spk[k];
      const n = { x: clamp(p.x + d[0] * st, 0.05, g.room.W - 0.05), y: clamp(p.y + d[1] * st, 0.05, g.room.L - 0.05) }; if (k === 'seat') g.seat = n; else g.spk[k] = n;
      A.save(); rerender(); requestAnimationFrame(() => { const el = document.querySelector(`#gPlan [data-gk="${k}"]`); el && el.focus(); }); };
  }

  function onInput(t) {
    const g = G(), u = UNITS[g.unit];
    if (t.dataset.g && 'WLH'.includes(t.dataset.g) && t.dataset.g.length === 1) {
      const v = +t.value / u.f; if (!(v > 0)) return false; const key = t.dataset.g, old = g.room[key];
      g.room[key] = clamp(v, 1.5, 30);
      // stanza ridimensionata: casse e posto restano nella stessa proporzione
      if (key !== 'H') { const ax = key === 'W' ? 'x' : 'y', f = g.room[key] / old; g.seat[ax] *= f; for (const k in g.spk) g.spk[k][ax] *= f; }
      return true;
    }
    if (t.dataset.gd != null) { const k = +t.dataset.gd, d = +t.value / u.f; if (!(d > 0)) return false; const p = g.spk[k], s = g.seat, cur = dist(p, s) || 1;
      // la cassa si sposta lungo la stessa direzione, alla distanza scritta
      g.spk[k] = { x: clamp(s.x + (p.x - s.x) * d / cur, 0.05, g.room.W - 0.05), y: clamp(s.y + (p.y - s.y) * d / cur, 0.05, g.room.L - 0.05) };
      const got = dist(g.spk[k], s); if (Math.abs(got - d) > 0.02) A.toast(A.LBL[k] + ': in quella direzione la parete è a ' + fmt(got, g) + ' ' + u.s + '. Spostala sulla pianta o allarga la stanza.'); return true; }
    if (t.dataset.g === 'levels') { g.levels = t.checked; return true; }
    if (/^type-/.test(t.dataset.g || '')) { g.type[t.dataset.g.slice(5)] = t.value; return true; }
    return false;
  }
  window.RCGeo = { html, bind, save, onInput, calc, G, setUnit: u => { if (UNITS[u]) { G().unit = u; A.save(); } } };
})();
