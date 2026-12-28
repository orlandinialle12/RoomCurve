/* RoomCurve - disegni originali (SVG) per la calibrazione: seduta in 3D con persona e punti, diffusori, microfono */
(function (root) {
  const A = 28 * Math.PI / 180, CA = Math.cos(A), SA = Math.sin(A);
  // mondo: x a destra, y indietro (lontano dallo schermo), z in alto (0 = altezza orecchie), metri
  const P = (x, y, z, S) => [(x * CA + y * SA) * S, (-(y * CA - x * SA) * 0.42 - z) * S];
  const pts2 = (a, S) => a.map(p => P(p[0], p[1], p[2], S).map(v => v.toFixed(1)).join(',')).join(' ');
  // parallelepipedo visto dal davanti-sinistra: facce superiore, frontale, laterale sinistra
  function box(x0, x1, y0, y1, z0, z1, S, tone = 0, r = '') {
    const c = ((typeof document !== 'undefined' && document.documentElement.classList.contains('light')) ? ['#dbe1e8', '#c9d1da', '#b9c3ce'] : ['#3a424d', '#2d343d', '#252b33']).map(h => shade(h, tone));
    const top = [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const front = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]];
    const left = [[x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1]];
    return `<g class="bx"${r}><polygon points="${pts2(left, S)}" fill="${c[2]}"/><polygon points="${pts2(front, S)}" fill="${c[1]}"/><polygon points="${pts2(top, S)}" fill="${c[0]}"/></g>`;
  }
  function shade(hex, t) { const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v * (1 + t)))); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => f(v).toString(16).padStart(2, '0')).join(''); }
  function floor(S, w, d) {
    let g = ''; for (let i = -w; i <= w + 1e-6; i += 0.5) g += `<line x1="${P(i, -d, -1.15, S)[0]}" y1="${P(i, -d, -1.15, S)[1]}" x2="${P(i, d, -1.15, S)[0]}" y2="${P(i, d, -1.15, S)[1]}"/>`;
    for (let j = -d; j <= d + 1e-6; j += 0.5) g += `<line x1="${P(-w, j, -1.15, S)[0]}" y1="${P(-w, j, -1.15, S)[1]}" x2="${P(w, j, -1.15, S)[0]}" y2="${P(w, j, -1.15, S)[1]}"/>`;
    return `<g class="flr">${g}</g>`;
  }
  // persona seduta: busto, spalle, testa (vista di tre quarti, guarda verso lo schermo = verso chi guarda il disegno)
  function person(x, y, S, zSeat) {
    const h = P(x, y, 0.02, S), sh = P(x, y + 0.02, -0.22, S), hip = P(x, y + 0.05, zSeat + 0.05, S), kn = P(x, y - 0.42, zSeat + 0.08, S), ft = P(x, y - 0.5, -1.15, S);
    const w = 0.21 * S;
    return `<g class="psn"><path d="M${hip[0] - w * 0.8} ${hip[1]} L${kn[0] - w * 0.75} ${kn[1]} L${ft[0] - w * 0.55} ${ft[1]} L${ft[0] - w * 0.15} ${ft[1]} L${kn[0] - w * 0.05} ${kn[1] + 0.05 * S} L${kn[0] + w * 0.05} ${kn[1] + 0.05 * S} L${ft[0] + w * 0.2} ${ft[1]} L${ft[0] + w * 0.6} ${ft[1]} L${kn[0] + w * 0.8} ${kn[1]} L${hip[0] + w * 0.8} ${hip[1]}Z"/>
      <path d="M${sh[0] - w} ${sh[1] + 0.04 * S} Q${sh[0] - w * 1.05} ${sh[1] - 0.05 * S} ${sh[0] - w * 0.45} ${sh[1] - 0.06 * S} L${sh[0] + w * 0.45} ${sh[1] - 0.06 * S} Q${sh[0] + w * 1.05} ${sh[1] - 0.05 * S} ${sh[0] + w} ${sh[1] + 0.04 * S} L${hip[0] + w * 0.8} ${hip[1]} L${hip[0] - w * 0.8} ${hip[1]}Z"/>
      <rect x="${sh[0] - w * 0.2}" y="${sh[1] - 0.12 * S}" width="${w * 0.4}" height="${0.08 * S}"/>
      <ellipse cx="${h[0]}" cy="${h[1]}" rx="${0.095 * S}" ry="${0.12 * S}"/></g>`;
  }
  const SEAT_Z = -0.62;
  const FURN = {
    chair: S => box(-0.42, 0.42, -0.35, 0.45, -1.15, SEAT_Z, S, 0) + box(-0.42, 0.42, 0.3, 0.48, SEAT_Z, 0.05, S, 0.08) + box(-0.5, -0.36, -0.35, 0.45, -1.15, SEAT_Z + 0.2, S, 0.12) + box(0.36, 0.5, -0.35, 0.45, -1.15, SEAT_Z + 0.2, S, 0.12),
    sofa: S => box(-1.35, 1.35, -0.4, 0.45, -1.15, SEAT_Z, S, 0) + box(-1.35, 1.35, 0.3, 0.5, SEAT_Z, 0.02, S, 0.08) + box(-1.5, -1.32, -0.4, 0.5, -1.15, SEAT_Z + 0.22, S, 0.12) + box(1.32, 1.5, -0.4, 0.5, -1.15, SEAT_Z + 0.22, S, 0.12),
    bed: S => box(-1.0, 1.0, -1.45, 0.44, -1.15, -0.65, S, 0) + box(-1.0, 1.0, 0.44, 0.58, -1.15, 0.15, S, 0.1) + box(-0.76, -0.04, 0.25, 0.44, -0.65, -0.2, S, 0.25) + box(0.04, 0.76, 0.25, 0.44, -0.65, -0.2, S, 0.25),
    rows: S => [-0.9, 0, 0.9].map(y => box(-1.3, 1.3, y - 0.3, y + 0.3, -1.15, SEAT_Z, S, y > 0 ? 0.08 : 0) + box(-1.3, 1.3, y + 0.22, y + 0.34, SEAT_Z, -0.05, S, 0.1)).reverse().join('')
  };
  const PERSONS = { chair: [[0, 0.12]], sofa: [[0, 0.12]], bed: [[-0.4, 0.3], [0.4, 0.3]], rows: [[0, 0.12]] };

  // vista frontale con un po' di prospettiva: i punti dietro sono più in alto e più stretti
  // vista dallo schermo verso chi è seduto: la destra di chi è seduto (x > 0) sta a sinistra nel disegno
  // vista da dietro la seduta, come la vede chi è seduto: la sinistra resta a sinistra (prima era vista dallo schermo, a specchio, e confondeva)
  const F = (x, y, z, S) => [(x * (1 - y * 0.15) + y * 0.38) * S, (-z - y * 0.42) * S];
  function frontPerson(cx, S, base) {
    // sagoma seduta vista di fronte: testa all'altezza z=0, spalle, braccia, gambe piegate (disegno originale)
    const z = v => v * S, X = v => cx + v * S, seat = base; // base = y dello schermo della seduta
    const sh = z(0.22), hip = seat - z(0.02), kn = seat + z(0.06), ft = z(1.13);
    return `<g class="psn">
      <path d="M${X(-0.2)} ${sh + z(0.05)} Q${X(-0.21)} ${sh} ${X(-0.14)} ${sh - z(0.01)} L${X(-0.05)} ${sh - z(0.03)} L${X(-0.045)} ${z(0.12)} L${X(0.045)} ${z(0.12)} L${X(0.05)} ${sh - z(0.03)} L${X(0.14)} ${sh - z(0.01)} Q${X(0.21)} ${sh} ${X(0.2)} ${sh + z(0.05)} L${X(0.17)} ${hip} L${X(-0.17)} ${hip}Z"/>
      <path d="M${X(-0.2)} ${sh + z(0.05)} L${X(-0.25)} ${hip - z(0.02)} L${X(-0.12)} ${kn - z(0.02)} L${X(-0.08)} ${kn - z(0.08)} L${X(-0.15)} ${hip - z(0.08)}Z"/>
      <path d="M${X(0.2)} ${sh + z(0.05)} L${X(0.25)} ${hip - z(0.02)} L${X(0.12)} ${kn - z(0.02)} L${X(0.08)} ${kn - z(0.08)} L${X(0.15)} ${hip - z(0.08)}Z"/>
      <rect x="${X(-0.21)}" y="${hip}" width="${z(0.42)}" height="${kn - hip + z(0.06)}" rx="${z(0.06)}"/>
      <path d="M${X(-0.19)} ${kn} L${X(-0.05)} ${kn} L${X(-0.06)} ${ft - z(0.04)} L${X(-0.02)} ${ft} L${X(-0.2)} ${ft} L${X(-0.17)} ${ft - z(0.04)}Z"/>
      <path d="M${X(0.19)} ${kn} L${X(0.05)} ${kn} L${X(0.06)} ${ft - z(0.04)} L${X(0.02)} ${ft} L${X(0.2)} ${ft} L${X(0.17)} ${ft - z(0.04)}Z"/>
      <ellipse cx="${cx}" cy="0" rx="${z(0.085)}" ry="${z(0.11)}"/></g>`;
  }
  function frontFurn(kind, S) {
    // misure reali in metri sotto l'altezza delle orecchie (y dello schermo = metri * S)
    const r = (x0, x1, y0, y1, c, rx = 0.05) => `<rect x="${x0 * S}" y="${y0 * S}" width="${(x1 - x0) * S}" height="${(y1 - y0) * S}" rx="${rx * S}" class="${c}"/>`;
    const lg = (x, y0, y1) => `<line x1="${x * S}" y1="${y0 * S}" x2="${x * S * 1.02}" y2="${y1 * S}" class="leg"/>`;
    if (kind === 'chair') return r(-0.36, 0.36, 0.16, 0.74, 'fb', 0.08) + r(-0.4, 0.4, 0.66, 0.92, 'fs', 0.06) + r(-0.5, -0.36, 0.48, 0.98, 'fa', 0.06) + r(0.36, 0.5, 0.48, 0.98, 'fa', 0.06) + lg(-0.42, 0.98, 1.13) + lg(0.42, 0.98, 1.13);
    if (kind === 'sofa') return r(-1.3, 1.3, 0.18, 0.74, 'fb', 0.08) + r(-1.32, 1.32, 0.66, 0.94, 'fs', 0.06) + `<line x1="${-0.44 * S}" y1="${0.2 * S}" x2="${-0.44 * S}" y2="${0.66 * S}" class="seam"/><line x1="${0.44 * S}" y1="${0.2 * S}" x2="${0.44 * S}" y2="${0.66 * S}" class="seam"/>` + r(-1.5, -1.3, 0.46, 0.98, 'fa', 0.07) + r(1.3, 1.5, 0.46, 0.98, 'fa', 0.07) + lg(-1.36, 0.98, 1.13) + lg(1.36, 0.98, 1.13);
    if (kind === 'bed1') return r(-0.5, 0.5, 0.05, 0.72, 'fb', 0.03) + r(-0.38, 0.38, 0.4, 0.62, 'fa', 0.08) + r(-0.55, 0.55, 0.66, 0.9, 'fs', 0.03) + r(-0.55, 0.55, 0.9, 1.08, 'fa', 0.02) + lg(-0.5, 1.08, 1.13) + lg(0.5, 1.08, 1.13);
    if (kind === 'bed') return r(-1.0, 1.0, 0.05, 0.72, 'fb', 0.03) + r(-0.85, -0.12, 0.4, 0.62, 'fa', 0.08) + r(0.12, 0.85, 0.4, 0.62, 'fa', 0.08) + r(-1.05, 1.05, 0.66, 0.9, 'fs', 0.03) + r(-1.05, 1.05, 0.9, 1.08, 'fa', 0.02) + lg(-1.0, 1.08, 1.13) + lg(1.0, 1.08, 1.13);
    return [0.9, 0, -0.9].map(y => { const k = 1 - y * 0.15, o = -y * 0.42, dx = y * 0.38, op = y < 0 ? ' style="opacity:.45"' : ''; return `<g${op}>` + r(-1.25 * k + dx, 1.25 * k + dx, 0.2 + o, 0.6 + o, 'fb', 0.06) + r(-1.25 * k + dx, 1.25 * k + dx, 0.6 + o, 0.78 + o, 'fs', 0.05) + '</g>' }).join('');
  }
  function ptName(p) {
    if (!p) return '';
    const [x, y, z, meta] = p, a = [];
    if (meta) return window.RC_LANG === 'en' ? `Row ${meta.r} · seat ${meta.s}` : window.RC_LANG === 'de' ? `Reihe ${meta.r} · Platz ${meta.s}` : `Fila ${meta.r} · posto ${meta.s}`;
    if (window.RC_LANG === 'en') { if (!x && !y && !z) return 'Centre (main seat)'; const b = [y < 0 ? 'Front' : y > 0 ? 'Back' : 'Centre']; if (z) b.push(z > 0 ? 'high' : 'low'); if (x) b.push((Math.abs(x) >= 0.75 ? 'far ' : '') + (x < 0 ? 'left' : 'right')); return b.join(' '); }
    if (window.RC_LANG === 'de') { if (!x && !y && !z) return 'Mitte (Hauptplatz)'; const b = [y < 0 ? 'Vorne' : y > 0 ? 'Hinten' : 'Mitte']; if (z) b.push(z > 0 ? 'oben' : 'unten'); if (x) b.push((Math.abs(x) >= 0.75 ? 'weit ' : '') + (x < 0 ? 'links' : 'rechts')); return b.join(' '); }
    if (!x && !y && !z) return 'Centro (posto principale)';
    a.push(y < 0 ? 'Davanti' : y > 0 ? 'Dietro' : 'Al centro');
    if (z) a.push(z > 0 ? 'in alto' : 'in basso');
    if (x) a.push((Math.abs(x) >= 0.75 ? 'molto a ' : 'a ') + (x < 0 ? 'sinistra' : 'destra'));
    return a.join(' ');
  }
  // disegno completo della seduta con i punti di misura e la "gabbia" che li unisce
  // cinema: pianta vista dall'alto (lo schermo in alto), file e posti veri, i punti sui posti da misurare
  function cinemaPlan(pts, o) {
    const g = o.geo, q = g.q, S = Math.min(60, 900 / Math.max(q.len, q.wid)), X = x => x * S, Y = y => y * S;
    const xm = g.seatX(g.jc), ym = g.rowY(g.m), sw = q.seatW * S * 0.82, sd = Math.min(0.5, q.pitch * 0.55) * S;
    let seats = '';
    for (let r = 0; r < q.rows; r++) for (let j = 0; j < q.seats; j++) { const cx = X(g.seatX(j)), cy = Y(g.rowY(r)); seats += `<rect x="${(cx - sw / 2).toFixed(1)}" y="${(cy - sd * 0.35).toFixed(1)}" width="${sw.toFixed(1)}" height="${sd.toFixed(1)}" rx="${(sw * 0.2).toFixed(1)}" class="cs${r === g.m && j === g.jc ? ' ref' : ''}"/>`; }
    let rowsLab = ''; for (let r = 0; r < q.rows; r++) rowsLab += `<text class="rl" x="${X(-q.wid / 2) + 8}" y="${Y(g.rowY(r)) + 4}">${r + 1}</text>`;
    const P2 = pts.map(p => [X(p[0] + xm), Y(p[1] + ym)]), r = Math.max(9, Math.min(15, S * 0.32));
    const dots = pts.map((p, i) => { const [cx, cy] = P2[i], cur = o.cur != null && i >= o.cur && i < o.cur + (o.nm || 1), ok = (o.done || []).includes(i), sel = o.sel === i;
      return `<g class="pt${ok ? ' ok' : ''}${cur ? ' cur' : ''}${sel ? ' sel' : ''}${i === 0 ? ' ref' : ''}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(p)}</title><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + r * 0.3}" style="font-size:${(r * 0.95).toFixed(0)}px">${ok ? (sel || cur ? `${i + 1}✓` : '✓') : i + 1}</text></g>`; }).join('');
    const sw2 = q.wid * 0.8, scr = `<rect x="${X(-sw2 / 2)}" y="${Y(0.15)}" width="${X(sw2)}" height="${Math.max(4, S * 0.12)}" class="scr"/><text class="sl" x="0" y="${Y(0.15) + Math.max(4, S * 0.12) + 16}">${window.RC_LANG === 'en' ? 'SCREEN' : window.RC_LANG === 'de' ? 'LEINWAND' : 'SCHERMO'}</text>`;
    const x0 = X(-q.wid / 2) - 10, w = X(q.wid) + 20, h = Y(q.len) + 20;
    return `<svg viewBox="${x0} -10 ${w} ${h}" class="seat3d cplan" role="img" aria-label="Pianta della sala vista dall'alto con i punti di misura">
      <rect x="${X(-q.wid / 2)}" y="0" width="${X(q.wid)}" height="${Y(q.len)}" class="room"/>${scr}<line x1="0" y1="${Y(0.6)}" x2="0" y2="${Y(q.len)}" class="cl"/><rect x="${X(-g.xMax)}" y="${Y(g.yMin - 0.3)}" width="${X(2 * g.xMax)}" height="${Y(g.yMax - g.yMin + 0.6)}" class="zone"/>${seats}${rowsLab}${dots}</svg>`;
  }
  function seat(kind, pts, o = {}) {
    if (kind === 'cinema' && o.geo) return cinemaPlan(pts, o);
    const W = { chair: 1.45, sofa: 3.4, bed: 2.6, bed1: 1.6, rows: 3.0 }[kind] || 3;
    const S = kind === 'chair' ? 300 : 190, sb = 0.68 * S, persons = kind === 'bed1' ? frontPerson(0, S, sb) : kind === 'bed' ? frontPerson(-0.4 * S, S, sb) + frontPerson(0.4 * S, S, sb) : kind === 'sofa' ? frontPerson(-0.45 * S, S, sb) + frontPerson(0.45 * S, S, sb) : frontPerson(0, S, sb);
    const P2 = pts.map(([x, y, z]) => F(x, y, z, S));
    // linee della gabbia: punti vicini che differiscono in una sola coordinata
    let cage = '';
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      const a = pts[i], b = pts[j], diff = [0, 1, 2].filter(k => Math.abs(a[k] - b[k]) > 1e-6);
      if (diff.length !== 1) continue; const k = diff[0], lo = Math.min(a[k], b[k]), hi = Math.max(a[k], b[k]);
      if (hi - lo > 0.95) continue;
      if (pts.some((c, m) => m !== i && m !== j && [0, 1, 2].every(q => q === k ? c[q] > lo + 1e-6 && c[q] < hi - 1e-6 : Math.abs(c[q] - a[q]) < 1e-6))) continue;
      cage += `<line x1="${P2[i][0]}" y1="${P2[i][1]}" x2="${P2[j][0]}" y2="${P2[j][1]}"/>`;
    }
    const order = pts.map((p, i) => ({ p, i })).sort((a, b) => b.p[1] - a.p[1]);
    const items = order.map(({ p, i }) => {
      const [cx, cy] = P2[i], cur = o.cur != null && i >= o.cur && i < o.cur + (o.nm || 1), ok = (o.done || []).includes(i), sel = o.sel === i, r = 15 * (1 - p[1] * 0.25);
      return `<g class="pt${ok ? ' ok' : ''}${cur ? ' cur' : ''}${sel ? ' sel' : ''}${p[1] > 0 ? ' back' : ''}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(p)}</title><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + 4}">${ok ? (sel || cur ? `${i + 1}✓` : '✓') : i + 1}</text>${cur ? `<text class="nx" x="${cx}" y="${cy - r - 6}">${o.nm > 1 ? 'mic ' + (i - o.cur + 1) : 'PROSSIMO'}</text>` : ''}</g>`;
    }).join('');
    const top = Math.min(...P2.map(p => p[1]), -0.2 * S) - 40, bot = 1.2 * S;
    const x0 = Math.min(-W / 2 * S, ...P2.map(p => p[0] - 30)), x1 = Math.max(W / 2 * S, ...P2.map(p => p[0] + 30));
    return `<svg viewBox="${x0} ${top} ${x1 - x0} ${bot - top}" class="seat3d" role="img" aria-label="Seduta vista da dietro, come la vedi seduto, con i punti di misura">
      <line x1="${x0}" y1="${bot - 8}" x2="${x1}" y2="${bot - 8}" class="flr"/>
      ${frontFurn(kind, S)}${persons}<g class="cage">${cage}</g>${items}</svg>`;
  }
  root.RCPtName = ptName;


  /* ---------- vista 3D ruotabile (trascina per girare): scatole semplici, ordinate per profondità ---------- */
  function boxesFor(kind, g) {
    const B = [], b = (x0, x1, y0, y1, z0, z1, c, base) => B.push({ x0, x1, y0, y1, z0, z1, c, base });
    if (kind === 'cinema' && g) {
      // coordinate rispetto alla testa del posto di riferimento; il pavimento di ogni fila sale di q.rise
      const q = g.q, xm = g.seatX(g.jc), ym = g.rowY(g.m), fz = r => -1.15 + (r - g.m) * q.rise, bot = fz(0) - 0.05, hw = q.wid / 2;
      const many = q.rows * q.seats > 260;
      for (let r = 0; r < q.rows; r++) {
        const y = g.rowY(r) - ym, y0 = r ? y - q.pitch * 0.55 : y - 0.9, y1 = r === q.rows - 1 ? q.len - ym : y + q.pitch * 0.45;
        if (q.rise > 0) b(-hw, hw, y0, y1, bot, fz(r), 'h', true);
        const sx0 = g.seatX(0) - xm - q.seatW / 2, sx1 = g.seatX(q.seats - 1) - xm + q.seatW / 2;
        if (many) { b(sx0, sx1, y - 0.25, y + 0.25, fz(r), fz(r) + 0.45, 'f'); b(sx0, sx1, y + 0.22, y + 0.34, fz(r) + 0.45, fz(r) + 0.95, 'g'); }
        else for (let j = 0; j < q.seats; j++) { const x = g.seatX(j) - xm, w = q.seatW * 0.42; b(x - w, x + w, y - 0.25, y + 0.22, fz(r), fz(r) + 0.45, 'f'); b(x - w, x + w, y + 0.22, y + 0.34, fz(r) + 0.45, fz(r) + 0.95, 'g'); }
      }
      // schermo
      const sw = q.wid * 0.4; b(-sw, sw, -ym - 0.05, -ym + 0.02, fz(0) + 0.6, fz(0) + 0.6 + q.wid * 0.8 * 0.42, 's');
      return B;
    }
    const person = (px, onBed) => {
      b(px - 0.17, px + 0.17, 0.04, 0.24, onBed ? -0.62 : -0.66, -0.2, 'p');
      if (onBed) { b(px - 0.17, px + 0.17, -0.95, 0.06, -0.64, -0.5, 'p'); }
      else { b(px - 0.17, px + 0.17, -0.38, 0.06, -0.7, -0.55, 'p'); b(px - 0.16, px - 0.04, -0.42, -0.3, -1.15, -0.7, 'p'); b(px + 0.04, px + 0.16, -0.42, -0.3, -1.15, -0.7, 'p'); }
      b(px - 0.25, px - 0.17, -0.1, 0.2, -0.62, -0.22, 'p'); b(px + 0.17, px + 0.25, -0.1, 0.2, -0.62, -0.22, 'p');
      B.push({ head: true, x: px, y: 0.02, z: 0, r: 0.1 });
    };
    if (kind === 'chair') { b(-0.42, 0.42, -0.32, 0.42, -1.12, -0.7, 'f'); b(-0.42, 0.42, 0.28, 0.46, -0.7, -0.2, 'g'); b(-0.52, -0.38, -0.32, 0.46, -1.12, -0.5, 'h'); b(0.38, 0.52, -0.32, 0.46, -1.12, -0.5, 'h'); person(0); }
    else if (kind === 'sofa') { b(-1.32, 1.32, -0.34, 0.44, -1.12, -0.7, 'f'); b(-1.32, 1.32, 0.3, 0.5, -0.7, -0.18, 'g'); b(-1.52, -1.32, -0.34, 0.5, -1.12, -0.48, 'h'); b(1.32, 1.52, -0.34, 0.5, -1.12, -0.48, 'h'); person(-0.45); person(0.45); }
    else if (kind === 'bed1') { b(-0.5, 0.5, -1.55, 0.44, -1.15, -0.66, 'f'); b(-0.5, 0.5, 0.44, 0.58, -1.15, 0.1, 'g'); b(-0.36, 0.36, 0.25, 0.44, -0.66, -0.2, 'h'); person(0, true); }
    else if (kind === 'bed') { b(-1.0, 1.0, -1.55, 0.44, -1.15, -0.66, 'f'); b(-1.0, 1.0, 0.44, 0.58, -1.15, 0.1, 'g'); b(-0.76, -0.04, 0.25, 0.44, -0.66, -0.2, 'h'); b(0.04, 0.76, 0.25, 0.44, -0.66, -0.2, 'h'); person(-0.4, true); person(0.4, true); }
    else { for (const y of [-0.9, 0, 0.9]) { b(-1.25, 1.25, y - 0.3, y + 0.25, -1.12, -0.7, 'f'); b(-1.25, 1.25, y + 0.22, y + 0.34, -0.7, -0.16, 'g'); } person(0); }
    return B;
  }
  const LT = () => typeof document !== 'undefined' && document.documentElement.classList.contains('light');
  const SHD = { f: [74, 83, 95], g: [59, 67, 78], h: [67, 76, 88], p: [109, 119, 131], s: [196, 204, 214] };
  const SHL = { f: [206, 214, 224], g: [188, 198, 210], h: [196, 205, 216], p: [150, 162, 176], s: [120, 132, 148] };
  let SH = SHD;
  function seat3dCinema(kind, pts, o = {}) {
    SH = LT() ? SHL : SHD; const STK = LT() ? '#8794a3' : '#1d2228', HSTK = LT() ? '#7d8a99' : '#2b323b';
    const g = kind === 'cinema' ? o.geo : null, S = g ? Math.min(150, 1100 / Math.max(g.q.len, g.q.wid)) : 150, FZ = g ? -1.15 - g.m * g.q.rise - 0.05 : -1.15;
    const yaw = (o.yaw ?? -35) * Math.PI / 180, pit = (o.pitch ?? 24) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    // x dello schermo invertita: il mondo è destrorso (x a destra di chi guarda lo schermo), quindi da dietro la destra resta a destra
    const pr = (x, y, z) => { const xr = x * cy - y * sy, yr = x * sy + y * cy; return [-xr * S, -(z * cp + yr * sp) * S, yr * cp - z * sp]; };
    const items = [];
    const ground = [];
    for (const bx of boxesFor(kind, g)) {
      if (bx.head) { const [X, Y, d] = pr(bx.x, bx.y, bx.z); items.push({ d, svg: `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(bx.r * S).toFixed(1)}" fill="rgb(${SH.p})" stroke="${HSTK}" stroke-width="1.5" opacity=".9"/>` }); continue; }
      const { x0, x1, y0, y1, z0, z1, c } = bx, V = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const F = [[[0, 1, 5, 4], [0, -1, 0]], [[1, 2, 6, 5], [1, 0, 0]], [[2, 3, 7, 6], [0, 1, 0]], [[3, 0, 4, 7], [-1, 0, 0]], [[4, 5, 6, 7], [0, 0, 1]], [[3, 2, 1, 0], [0, 0, -1]]];
      for (const [idx, n] of F) {
        // normale nello spazio della camera: visibile se guarda verso chi osserva
        const nyr = n[0] * sy + n[1] * cy, nd = nyr * cp - n[2] * sp; if (nd >= 0) continue;
        const P2 = idx.map(i => pr(...V[i])), d = P2.reduce((a, p) => a + p[2], 0) / 4;
        const lit = 0.62 + 0.38 * Math.max(0, n[2] * cp + (-nyr) * sp * 0.5 + n[0] * 0.15), col = SH[c].map(v => Math.round(v * lit));
        (bx.base ? ground : items).push({ d: d + 0.001, svg: `<polygon points="${P2.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="rgb(${col})" stroke="${STK}" stroke-width="1"/>` });
      }
    }
    // pavimento intorno alla seduta e freccia verso lo schermo
    const bxs = boxesFor(kind, g).filter(q => !q.head), ex = g ? [-g.q.wid / 2, g.q.wid / 2] : [Math.min(...bxs.map(q => q.x0)) - 0.4, Math.max(...bxs.map(q => q.x1)) + 0.4], ey = g ? [-g.rowY(g.m), g.q.len - g.rowY(g.m)] : [Math.min(...bxs.map(q => q.y0)) - 1.2, Math.max(...bxs.map(q => q.y1)) + 0.3];
    const fl = [[ex[0], ey[0]], [ex[1], ey[0]], [ex[1], ey[1]], [ex[0], ey[1]]].map(([x, y]) => pr(x, y, FZ));
    const gs = g ? 1 : 0.5, grid = []; for (let x = Math.ceil(ex[0] / gs) * gs; x <= ex[1]; x += gs) { const a = pr(x, ey[0], FZ), b2 = pr(x, ey[1], FZ); grid.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b2[0]}" y2="${b2[1]}"/>`); } for (let y = Math.ceil(ey[0] / gs) * gs; y <= ey[1]; y += gs) { const a = pr(ex[0], y, FZ), b2 = pr(ex[1], y, FZ); grid.push(`<line x1="${a[0]}" y1="${a[1]}" x2="${b2[0]}" y2="${b2[1]}"/>`); }
    const fy = ey[0], a1 = pr(0, fy + 0.45, -1.15), a2 = pr(0, fy + 0.05, -1.15), al = pr(-0.12, fy + 0.2, -1.15), ar = pr(0.12, fy + 0.2, -1.15), lab = pr(0, fy - 0.12, -1.15);
    const sb = g && bxs.find(q => q.c === 's'), sc = sb && pr(0, sb.y0, (sb.z0 + sb.z1) / 2);
    const scr = g ? (sc ? `<text class="scrl" x="${sc[0].toFixed(1)}" y="${(sc[1] + 8).toFixed(1)}">${window.RC_LANG === 'en' ? 'SCREEN' : window.RC_LANG === 'de' ? 'LEINWAND' : 'SCHERMO'}</text>` : '') : `<g class="toscr"><line x1="${a1[0]}" y1="${a1[1]}" x2="${a2[0]}" y2="${a2[1]}"/><polyline points="${al[0]},${al[1]} ${a2[0]},${a2[1]} ${ar[0]},${ar[1]}"/><text x="${lab[0]}" y="${lab[1] + 4}">${(window.RC_tr||(s=>s))('schermo')}</text></g>`;
    // gabbia e punti
    const P2 = pts.map(p => pr(...p));
    let cage = ''; if (!g) for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { const a = pts[i], bb = pts[j], df = [0, 1, 2].filter(k => Math.abs(a[k] - bb[k]) > 1e-6); if (df.length !== 1) continue; const k = df[0], lo = Math.min(a[k], bb[k]), hi = Math.max(a[k], bb[k]); if (hi - lo > 0.95) continue; if (pts.some((c2, m) => m !== i && m !== j && [0, 1, 2].every(q => q === k ? c2[q] > lo + 1e-6 && c2[q] < hi - 1e-6 : Math.abs(c2[q] - a[q]) < 1e-6))) continue; cage += `<line x1="${P2[i][0]}" y1="${P2[i][1]}" x2="${P2[j][0]}" y2="${P2[j][1]}"/>`; }
    const dots = pts.map((p, i) => ({ i, d: P2[i][2] })).sort((a, b) => b.d - a.d).map(({ i }) => {
      const [X, Y] = P2[i], cur = o.cur != null && i >= o.cur && i < o.cur + (o.nm || 1), ok = (o.done || []).includes(i), sel = o.sel === i, [fx, fy] = pr(pts[i][0], pts[i][1], g ? pts[i][2] - 1.15 : -1.15);
      return `<g class="pt${ok ? ' ok' : ''}${cur ? ' cur' : ''}${sel ? ' sel' : ''}${g && i === 0 ? ' ref' : ''}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(pts[i])}</title>${cur || sel ? `<line x1="${X}" y1="${Y}" x2="${fx}" y2="${fy}" class="stand"/>` : ''}<circle cx="${X}" cy="${Y}" r="${g ? 19 : 13}"/><text x="${X}" y="${Y + (g ? 6 : 4.5)}"${g ? ' style="font-size:18px"' : ''}>${ok ? (sel || cur ? `${i + 1}✓` : '✓') : i + 1}</text></g>`;
    }).join('');
    items.sort((a, b) => b.d - a.d);
    const all = [...fl, ...P2, lab, ...bxs.filter(q => q.c === 's').flatMap(q => [pr(q.x0, q.y0, q.z1), pr(q.x1, q.y0, q.z1), pr(q.x0, q.y0, q.z0), pr(q.x1, q.y0, q.z0)])];
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]), x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, y0 = Math.min(...ys) - 30, y1 = Math.max(...ys) + 30;
    return `<svg viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" class="seat3d rot" role="img" aria-label="Vista 3D della seduta: trascina per ruotare">
      <polygon points="${fl.map(p => p[0] + ',' + p[1]).join(' ')}" class="fl3"/><g class="gr3">${grid.join('')}</g>
      ${ground.sort((a, b) => b.d - a.d).map(it => it.svg).join('')}${items.map(it => it.svg).join('')}${scr}<g class="cage">${cage}</g>${dots}</svg>`;
  }

  /* ---------- sedute in 3D (girevoli) ----------
     Un solo disegno per tutte e sei le sedute. Misure reali in metri: x a destra di chi è seduto, y indietro (lo schermo sta davanti, y < 0),
     z in alto; 0,0,0 = centro della testa all'altezza delle orecchie, cioè il punto 1. I punti sono nelle coordinate esatte usate dalla misura.
     Corpi e cuscini sono involucri convessi di sfere: in proiezione parallela il bordo è esatto da qualunque lato.
     Ordine di disegno: per ogni coppia di pezzi il piano che li separa dice quale può coprire l'altro (niente pezzi che «bucano» gli altri). */
  const SCENES = {
    chair: { fz: -1.12, persons: [[0, 'sofa']], screen: { y: -1.5, w: 1.22, h: 0.69, z: -0.12 }, build: b => seatUnit(b, 0.28, 0.45, 1) },
    sofa: { fz: -1.12, persons: [[0, 'sofa']], screen: { y: -1.6, w: 1.45, h: 0.82, z: -0.12 }, build: b => seatUnit(b, 0.96, 1.14, 3) },
    desk: { fz: -1.2, persons: [[0, 'desk']], screen: { y: -1.02, w: 0.62, h: 0.36, z: -0.14, stand: -0.46 }, build: b => {
      b.box(-0.25, 0.25, -0.36, 0.14, -0.81, -0.72, 'a', 0.03); b.box(-0.22, 0.22, 0.15, 0.22, -0.64, -0.2, 'a', 0.03); b.box(-0.03, 0.03, 0.12, 0.17, -0.82, -0.6, 'm', 0.01);
      b.box(-0.03, 0.03, -0.14, -0.08, -1.12, -0.81, 'm', 0.01); b.box(-0.3, 0.3, -0.14, -0.08, -1.17, -1.12, 'm', 0.02); b.box(-0.03, 0.03, -0.42, -0.14, -1.17, -1.12, 'm', 0.02); b.box(-0.03, 0.03, -0.08, 0.2, -1.17, -1.12, 'm', 0.02);
      b.box(-0.8, 0.8, -1.25, -0.52, -0.5, -0.46, 'w', 0.01); b.box(-0.78, -0.74, -1.22, -0.55, -1.2, -0.5, 'w', 0.01); b.box(0.74, 0.78, -1.22, -0.55, -1.2, -0.5, 'w', 0.01);
      for (const s of [-1, 1]) b.box(s * 0.6 - 0.095, s * 0.6 + 0.095, -1.12, -0.9, -0.46, -0.14, 'k', 0.01); b.box(-0.22, 0.22, -0.72, -0.6, -0.46, -0.445, 'm', 0.005); } },
    bed1: { fz: -1.18, persons: [[0, 'bed']], screen: { y: -2.3, w: 1.22, h: 0.69, z: -0.12 }, build: b => bedUnit(b, 0.45, [0]) },
    bed: { fz: -1.18, persons: [[-0.4, 'bed'], [0.4, 'bed']], screen: { y: -2.3, w: 1.45, h: 0.82, z: -0.12 }, build: b => bedUnit(b, 0.8, [-0.4, 0.4]) },
    rows: { fz: -1.12, persons: [[0, 'sofa']], screen: { y: -2.35, w: 2.6, h: 1.1, z: 0.1 }, build: b => {
      for (const y of [-0.9, 0, 0.9]) { for (const x of [-1, -0.5, 0, 0.5, 1]) { b.box(x - 0.2, x + 0.2, y - 0.36, y + 0.12, -0.78, -0.68, 'a', 0.03); b.box(x - 0.2, x + 0.2, y + 0.15, y + 0.25, -0.76, -0.2, 'a', 0.03); }
        for (const x of [-1.25, -0.75, -0.25, 0.25, 0.75, 1.25]) { b.box(x - 0.03, x + 0.03, y - 0.3, y + 0.14, -0.54, -0.49, 'b', 0.012); b.box(x - 0.02, x + 0.02, y - 0.12, y + 0.04, -1.12, -0.55, 'm', 0.01); } } } }
  };
  function seatUnit(b, inn, out, n) {
    const w = 2 * inn / n;
    b.box(-inn, inn, -0.44, 0.15, -1.04, -0.82, 'b', 0.02);
    for (let i = 0; i < n; i++) { const x0 = -inn + i * w + 0.006, x1 = x0 + w - 0.012; b.box(x0, x1, -0.47, 0.15, -0.82, -0.68, 'a', 0.045); b.box(x0, x1, 0.16, 0.34, -0.82, -0.2, 'a', 0.05); }
    for (const s of [-1, 1]) b.box(Math.min(s * inn, s * out), Math.max(s * inn, s * out), -0.47, 0.34, -1.04, -0.5, 'b', 0.035);
    for (const s of [-1, 1]) for (const y of [-0.4, 0.27]) b.box(s * (out - 0.09) - 0.02, s * (out - 0.09) + 0.02, y - 0.02, y + 0.02, -1.12, -1.04, 'm', 0.005);
  }
  function bedUnit(b, hw, px) {
    b.box(-hw - 0.02, hw + 0.02, -1.8, 0.2, -1.1, -0.88, 'w', 0.01); b.box(-hw, hw, -1.78, 0.2, -0.88, -0.64, 'a', 0.05); b.box(-hw - 0.03, hw + 0.03, 0.2, 0.27, -1.18, -0.06, 'w', 0.015);
    for (const x of px) b.box(x - 0.3, x + 0.3, 0.06, 0.2, -0.64, -0.2, 'p', 0.06);
    for (const s of [-1, 1]) b.box(s * hw - 0.03, s * hw + 0.03, -1.74, -1.68, -1.18, -1.1, 'm', 0.005);
  }
  // corpo: sfere [x, y, z, raggio]; ogni pezzo è l'involucro delle sue sfere. Orecchie a z = 0
  function body(b, cx, pose, fz) {
    const both = (f) => { for (const s of [-1, 1]) f(s); }, P = (...sp) => b.hull(sp.map(([x, y, z, r]) => [cx + x, y, z, r]), 'h');
    b.hull([[cx, -0.012, 0.045, 0.088], [cx, -0.025, -0.05, 0.066]], 'f'); P([0, 0.015, -0.12, 0.05], [0, 0.03, -0.2, 0.055]);
    if (pose === 'bed') {
      P([-0.14, 0.0, -0.27, 0.065], [0.14, 0.0, -0.27, 0.065], [-0.1, -0.13, -0.5, 0.09], [0.1, -0.13, -0.5, 0.09]);
      both(s => { P([s * 0.1, -0.2, -0.54, 0.085], [s * 0.1, -0.66, -0.55, 0.06]); P([s * 0.1, -0.67, -0.555, 0.058], [s * 0.09, -1.08, -0.59, 0.042]); P([s * 0.09, -1.12, -0.585, 0.04], [s * 0.1, -1.15, -0.49, 0.03]);
        P([s * 0.205, 0.0, -0.29, 0.045], [s * 0.25, -0.1, -0.54, 0.04]); P([s * 0.25, -0.11, -0.55, 0.038], [s * 0.17, -0.34, -0.47, 0.03]); });
      return;
    }
    const d = pose === 'desk';
    P([-0.14, 0.04, -0.27, 0.065], [0.14, 0.04, -0.27, 0.065], [-0.1, d ? 0.03 : 0.0, -0.58, 0.09], [0.1, d ? 0.03 : 0.0, -0.58, 0.09]);
    both(s => { P([s * 0.1, -0.04, -0.6, 0.082], [s * 0.12, -0.46, -0.62, 0.058]); P([s * 0.12, -0.48, -0.65, 0.055], [s * 0.12, d ? -0.44 : -0.53, fz + 0.09, 0.042]); P([s * 0.12, d ? -0.44 : -0.53, fz + 0.045, 0.042], [s * 0.13, d ? -0.6 : -0.69, fz + 0.035, 0.032]);
      if (d) { P([s * 0.205, 0.04, -0.29, 0.045], [s * 0.24, -0.08, -0.52, 0.038]); P([s * 0.24, -0.1, -0.52, 0.036], [s * 0.15, -0.6, -0.415, 0.026]); }
      else { P([s * 0.205, 0.04, -0.29, 0.045], [s * 0.24, -0.02, -0.5, 0.038]); P([s * 0.24, -0.04, -0.5, 0.036], [s * 0.17, -0.32, -0.52, 0.028]); } });
  }
  function hull2(p) { p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), h = q => { const r = []; for (const x of q) { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], x) <= 0) r.pop(); r.push(x); } r.pop(); return r; }; return h(p).concat(h(p.reverse())); }
  const MATD = { a: [84, 86, 88], b: [66, 68, 70], w: [74, 75, 77], m: [54, 56, 58], k: [60, 62, 64], p: [112, 114, 116], h: [104, 110, 113], f: [134, 139, 142] };
  const MATL = { a: [186, 189, 192], b: [164, 167, 170], w: [172, 174, 176], m: [138, 141, 144], k: [122, 125, 128], p: [226, 228, 230], h: [128, 134, 138], f: [104, 110, 114] };
  // numeri mai sovrapposti: ogni numero parte dal suo punto esatto e si scosta solo se ne tocca un altro (o copre il punto di un altro);
  // chi si scosta resta legato al suo punto con una linea
  function spread(P2, r, dot) {
    const L = P2.map((p, i) => { const a = i * 2.399963; return [p[0] + Math.cos(a) * 0.02 * r, p[1] + Math.sin(a) * 0.02 * r]; }), D = 2 * r + r * 0.22, G = r + dot + r * 0.12;
    for (let it = 0; it < 900; it++) {
      let mv = 0; if (it < 500) L.forEach((l, i) => { const k = it < 300 ? 0.05 : 0.01; l[0] += (P2[i][0] - l[0]) * k; l[1] += (P2[i][1] - l[1]) * k; });
      for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { let dx = L[j][0] - L[i][0], dy = L[j][1] - L[i][1], d = Math.hypot(dx, dy); if (d >= D) continue; if (d < 1e-6) { dx = Math.cos(i + j); dy = Math.sin(i + j); d = 1; } const q = (D - d) / 2 * 1.02 / d; L[i][0] -= dx * q; L[i][1] -= dy * q; L[j][0] += dx * q; L[j][1] += dy * q; mv = Math.max(mv, D - d); }
      for (let i = 0; i < L.length; i++) for (let j = 0; j < P2.length; j++) { if (i === j) continue; const same = Math.hypot(P2[i][0] - P2[j][0], P2[i][1] - P2[j][1]) < dot; if (same) continue; let dx = L[i][0] - P2[j][0], dy = L[i][1] - P2[j][1], d = Math.hypot(dx, dy); if (d >= G) continue; if (d < 1e-6) { dx = Math.cos(i); dy = Math.sin(i); d = 1; } const q = (G - d) / d * (it < 700 ? 0.6 : 0.15); L[i][0] += dx * q; L[i][1] += dy * q; mv = Math.max(mv, 1e-3); }
      if (it >= 500 && mv < 1e-3) break;
    }
    // ultima passata: solo i numeri tra loro, finché nessuno si tocca
    for (let it = 0; it < 400; it++) { let mv = 0; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const dx = L[j][0] - L[i][0], dy = L[j][1] - L[i][1], d = Math.hypot(dx, dy) || 1e-6; if (d >= 2 * r + r * 0.1) continue; const q = (D - d) / 2 / d; L[i][0] -= dx * q; L[i][1] -= dy * q; L[j][0] += dx * q; L[j][1] += dy * q; mv = 1; } if (!mv) break; }
    return L;
  }
  function seat3d(kind, pts, o = {}) {
    if (kind === 'cinema') return seat3dCinema(kind, pts, o);
    const Q = SCENES[kind] || SCENES.chair, S = 100, FZ = Q.fz, light = LT(), MAT = light ? MATL : MATD, tr = window.RC_tr || (s => s);
    const yaw = (o.yaw ?? 145) * Math.PI / 180, pit = (o.pitch ?? 24) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    const pr = (x, y, z) => { const xr = x * cy - y * sy, yr = x * sy + y * cy; return [-xr * S, -(z * cp + yr * sp) * S]; }, cam = [-sy * cp, -cy * cp, sp];   // cam = direzione verso chi guarda
    const col = (m, l) => `rgb(${MAT[m].map(v => Math.round(Math.min(255, v * l))).join(',')})`, pt = p => p.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    const it = [], RING = Array.from({ length: 20 }, (_, i) => [Math.cos(i * Math.PI / 10), Math.sin(i * Math.PI / 10)]);
    const outline = sph => hull2(sph.flatMap(([x, y, z, r]) => { const [X, Y] = pr(x, y, z); return RING.map(([c, s]) => [X + c * r * S, Y + s * r * S]); }));
    const add = (lo, hi, svg) => it.push({ lo, hi, svg }), edge = light ? 'rgba(40,44,48,.45)' : 'rgba(196,202,206,.34)', sw = o.mini ? 1.2 : 0.7;
    const b = {
      box(x0, x1, y0, y1, z0, z1, m, r) {
        const X = [x0 + r, x1 - r], Y = [y0 + r, y1 - r], Z = [z0 + r, z1 - r], c = []; for (const x of X) for (const y of Y) for (const z of Z) c.push([x, y, z, r]);
        let s = `<polygon points="${pt(outline(c))}" fill="${col(m, 0.7)}" stroke="${edge}" stroke-width="${sw}"/>`;
        // facce visibili: sopra più chiara, le due verticali con toni diversi
        const F = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 1]];
        for (const [ax, hi] of F) { const n = [0, 0, 0]; n[ax] = hi ? 1 : -1; const f = n[0] * cam[0] + n[1] * cam[1] + n[2] * cam[2]; if (f <= 0.02) continue; const B = [X, Y, Z], [u, v] = [0, 1, 2].filter(a => a !== ax), q = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const p = [0, 0, 0]; p[ax] = [x0, x1, y0, y1, z0, z1][ax * 2 + hi]; p[u] = B[u][i]; p[v] = B[v][j]; return pr(...p); }), l = ax === 2 ? 1.16 : ax === 1 ? 0.88 : 0.72; s += `<polygon points="${pt(q)}" fill="${col(m, l)}" stroke="${col(m, l)}" stroke-width="${(r * S * 0.7).toFixed(1)}" stroke-linejoin="round"/>`; }
        add([x0, y0, z0], [x1, y1, z1], s);
      },
      hull(sph, m) { const g = k => Math.min(...sph.map(q => q[k] - q[3])), G = k => Math.max(...sph.map(q => q[k] + q[3])); add([g(0), g(1), g(2)], [G(0), G(1), G(2)], `<polygon points="${pt(outline(sph))}" fill="url(#${gid}${m})" stroke="${edge}" stroke-width="${sw}" stroke-linejoin="round"/>`); }
    };
    const gid = 'st' + kind + (o.mini ? 'm' : '');
    Q.build(b); for (const [x, pose] of Q.persons) body(b, x, pose, FZ);
    // schermo: pannello chiaro con la scritta; visto da dietro (dalla parte dello schermo) resta solo il bordo, per non coprire la seduta
    const T = Q.screen, sx = T.w / 2, back = cam[1] < -0.02, sc = [[-sx, T.y, T.z - T.h / 2], [sx, T.y, T.z - T.h / 2], [sx, T.y, T.z + T.h / 2], [-sx, T.y, T.z + T.h / 2]].map(p => pr(...p)), mid = pr(0, T.y, T.z), low = pr(0, T.y, T.z - T.h / 2), foot = T.stand ?? FZ;
    const post = `<line x1="${low[0].toFixed(1)}" y1="${low[1].toFixed(1)}" x2="${pr(0, T.y, foot)[0].toFixed(1)}" y2="${pr(0, T.y, foot)[1].toFixed(1)}" class="scrp"/>`;
    const area = Math.abs(cam[1]), lab = tr('schermo').toUpperCase(), fs = T.w * S * area / (lab.length * 0.95), wide = area > 0.42;
    const panel = `<polygon points="${pt(sc)}" class="scrn${back ? ' bk' : ''}"/>`;
    add([-sx, T.y - 0.03, foot], [sx, T.y + 0.03, T.z + T.h / 2], (back ? '' : post) + panel + (o.mini || back || !wide ? '' : `<text x="${mid[0].toFixed(1)}" y="${(mid[1] + fs * 0.35).toFixed(1)}" class="scrt" style="font-size:${fs.toFixed(1)}px">${lab}</text>`));
    // ordine: chi sta dalla parte di chi guarda rispetto al piano che separa i due pezzi si disegna dopo
    const N = it.length, after = Array.from({ length: N }, () => []), deg = new Array(N).fill(0), mean = it.map(q => [0, 1, 2].reduce((t, k) => t + cam[k] * (q.lo[k] + q.hi[k]) / 2, 0));
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) { let f = 0, no = false; for (let k = 0; k < 3; k++) { if (Math.abs(cam[k]) < 1e-9) continue; let s = 0; if (it[i].hi[k] <= it[j].lo[k] + 0.012) s = cam[k] > 0 ? 1 : -1; else if (it[j].hi[k] <= it[i].lo[k] + 0.012) s = cam[k] > 0 ? -1 : 1; if (!s) continue; if (f && f !== s) no = true; f = s; } if (no) continue; if (!f) f = mean[i] <= mean[j] ? 1 : -1; const [a, c] = f > 0 ? [i, j] : [j, i]; after[a].push(c); deg[c]++; }
    const done = [], left = new Set(it.map((_, i) => i)); while (left.size) { let pick = -1, bm = Infinity; for (const i of left) if (deg[i] <= 0 && mean[i] < bm) { bm = mean[i]; pick = i; } if (pick < 0) for (const i of left) if (mean[i] < bm) { bm = mean[i]; pick = i; } left.delete(pick); done.push(pick); for (const c of after[pick]) deg[c]--; }
    // pavimento con griglia da 50 cm
    const lo = [0, 1].map(k => Math.min(...it.map(q => q.lo[k]))), hi = [0, 1].map(k => Math.max(...it.map(q => q.hi[k]))), ex = [Math.min(lo[0], -0.7) - 0.25, Math.max(hi[0], 0.7) + 0.25], ey = [lo[1] - 0.15, Math.max(hi[1], 0.35) + 0.25];
    const fl = [[ex[0], ey[0]], [ex[1], ey[0]], [ex[1], ey[1]], [ex[0], ey[1]]].map(([x, y]) => pr(x, y, FZ)); let grid = ''; const ln = (a, c) => { grid += `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${c[0].toFixed(1)}" y2="${c[1].toFixed(1)}"/>`; };
    if (!o.mini) { for (let x = Math.ceil(ex[0] * 2) / 2; x <= ex[1]; x += 0.5) ln(pr(x, ey[0], FZ), pr(x, ey[1], FZ)); for (let y = Math.ceil(ey[0] * 2) / 2; y <= ey[1]; y += 0.5) ln(pr(ex[0], y, FZ), pr(ex[1], y, FZ)); }
    // inquadratura con proporzioni fisse: il riquadro non cambia forma tra una seduta e l'altra né mentre si gira
    const P2 = pts.map(p => pr(p[0], p[1], p[2])), cor = it.flatMap(q => [0, 1, 2, 3, 4, 5, 6, 7].map(m => pr(m & 1 ? q.hi[0] : q.lo[0], m & 2 ? q.hi[1] : q.lo[1], m & 4 ? q.hi[2] : q.lo[2])));
    const bnd = a => [Math.min(...a.map(p => p[0])), Math.min(...a.map(p => p[1])), Math.max(...a.map(p => p[0])), Math.max(...a.map(p => p[1]))], AR = o.mini ? 1.5 : 1.5;
    const frame = (B, pad) => { let w = B[2] - B[0] + 2 * pad, h = B[3] - B[1] + 2 * pad; if (w / h < AR) w = h * AR; else h = w / AR; return [(B[0] + B[2]) / 2 - w / 2, (B[1] + B[3]) / 2 - h / 2, w, h]; };
    let V = frame(bnd([...cor, ...P2]), 8), r = 0, L = P2;
    if (!o.mini) for (let k = 0; k < 3; k++) { r = V[2] * 0.0195; L = spread(P2, r, r * 0.3); V = frame(bnd([...cor, ...L.flatMap(p => [[p[0] - r * 1.5, p[1] - r * 1.5], [p[0] + r * 1.5, p[1] + r * 1.5]])]), 8); }
    const okSet = o.done || [], nx = o.cur != null && !okSet.includes(o.cur) ? o.cur : -1, cls = i => (okSet.includes(i) ? ' ok' : '') + (i === nx ? ' cur' : '') + (o.sel === i ? ' sel' : '');
    let dots = '';
    if (o.mini) dots = P2.map((p, i) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${(V[2] * 0.017).toFixed(1)}" class="mdot"/>`).join('');
    else {
      const far = i => Math.hypot(L[i][0] - P2[i][0], L[i][1] - P2[i][1]) > r * 0.35;
      if (nx >= 0) { const f = pr(pts[nx][0], pts[nx][1], FZ), p = P2[nx]; dots += `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${f[0].toFixed(1)}" y2="${f[1].toFixed(1)}" class="stand"/>`; }
      dots += pts.map((_, i) => far(i) ? `<line x1="${P2[i][0].toFixed(1)}" y1="${P2[i][1].toFixed(1)}" x2="${L[i][0].toFixed(1)}" y2="${L[i][1].toFixed(1)}" class="lead"/>` : '').join('');
      dots += pts.map((_, i) => far(i) ? `<circle cx="${P2[i][0].toFixed(1)}" cy="${P2[i][1].toFixed(1)}" r="${(r * 0.3).toFixed(1)}" class="xpt${cls(i)}"/>` : '').join('');
      dots += pts.map((_, i) => i).sort((a, c) => (a === nx) - (c === nx)).map(i => `<g class="pt${cls(i)}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(pts[i])}</title>${i === nx ? `<circle cx="${L[i][0].toFixed(1)}" cy="${L[i][1].toFixed(1)}" r="${r.toFixed(1)}" class="halo"/>` : ''}<circle cx="${L[i][0].toFixed(1)}" cy="${L[i][1].toFixed(1)}" r="${r.toFixed(1)}" class="num"/><text x="${L[i][0].toFixed(1)}" y="${(L[i][1] + r * 0.37).toFixed(1)}" style="font-size:${(r * 1.05).toFixed(1)}px">${i + 1}</text></g>`).join('');
    }
    // schermo di taglio o visto da dietro: la scritta sta accanto, sempre leggibile
    let tag = ''; if (!o.mini && (back || !wide)) { const f2 = V[2] * 0.021, tw = lab.length * f2 * 0.72, B = bnd(sc); let X = (B[0] + B[2]) / 2, Y = area < 0.3 && sp > 0.9 ? B[1] - f2 * 0.6 : back ? B[3] + f2 * 1.3 : B[1] - f2 * 0.6; X = Math.max(V[0] + tw / 2 + 4, Math.min(V[0] + V[2] - tw / 2 - 4, X)); Y = Math.max(V[1] + f2 * 1.2, Math.min(V[1] + V[3] - 5, Y)); tag = `<text x="${X.toFixed(1)}" y="${Y.toFixed(1)}" class="scrt out" style="font-size:${f2.toFixed(1)}px">${lab}</text>`; }
    const gr = m => `<linearGradient id="${gid}${m}" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="${col(m, 1.14)}"/><stop offset="1" stop-color="${col(m, 0.8)}"/></linearGradient>`;
    return `<svg viewBox="${V.map(v => v.toFixed(1)).join(' ')}" class="seat3d ${o.mini ? 'mini' : 'rot'}"${o.mini ? ' aria-hidden="true"' : ` role="img" aria-label="${tr('Vista 3D della seduta: trascina per ruotare')}"`}><defs>${gr('h')}${gr('f')}</defs>
      <polygon points="${pt(fl)}" class="fl3"/><g class="gr3">${grid}</g>${done.map(i => it[i].svg).join('')}${tag}${dots}</svg>`;
  }

  // icone dei diffusori (vista frontale) per il mixer dei volumi
  function speaker(k) {
    const d = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" class="dr"/><circle cx="${x}" cy="${y}" r="${r * 0.35}" class="dc"/>`;
    if (k === 3) return `<svg viewBox="0 0 60 70" class="spk"><rect x="4" y="12" width="52" height="54" rx="4" class="cab"/>${d(30, 39, 19)}</svg>`;
    if (k === 2) return `<svg viewBox="0 0 60 70" class="spk"><rect x="2" y="24" width="56" height="30" rx="4" class="cab"/>${d(15, 39, 10)}${d(45, 39, 10)}<circle cx="30" cy="39" r="4.5" class="tw"/></svg>`;
    if (k >= 4) return `<svg viewBox="0 0 60 70" class="spk"><rect x="16" y="14" width="28" height="46" rx="4" class="cab"/><circle cx="30" cy="24" r="4" class="tw"/>${d(30, 44, 10)}</svg>`;
    return `<svg viewBox="0 0 60 70" class="spk"><rect x="15" y="2" width="30" height="66" rx="4" class="cab"/><circle cx="30" cy="12" r="4" class="tw"/>${d(30, 30, 10)}${d(30, 54, 10)}</svg>`;
  }
  // microfono di misura con il suo orientamento
  function mic(orient) {
    const up = orient !== '0';
    return `<svg viewBox="0 0 120 120" class="micart" role="img" aria-label="Microfono ${up ? 'verso il soffitto' : 'verso lo schermo'}">
      <g transform="${up ? '' : 'rotate(90 60 60)'}"><rect x="53" y="18" width="14" height="62" rx="5" class="mb"/><rect x="51" y="14" width="18" height="10" rx="4" class="mh"/><rect x="56" y="80" width="8" height="30" class="ms"/></g>
      <path d="${up ? 'M60 2 L54 12 M60 2 L66 12' : 'M118 60 L108 54 M118 60 L108 66'}" class="ma"/><text x="${up ? 80 : 8}" y="${up ? 14 : 104}" class="ml">${up ? '90°' : '0°'}</text></svg>`;
  }
  root.RCArt = { seat, seat3d, speaker, mic };
})(typeof window !== 'undefined' ? window : globalThis);
