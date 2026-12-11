/* RoomCurve - disegni originali (SVG) per la calibrazione: seduta in 3D con persona e punti, diffusori, microfono */
(function (root) {
  const A = 28 * Math.PI / 180, CA = Math.cos(A), SA = Math.sin(A);
  // mondo: x a destra, y indietro (lontano dallo schermo), z in alto (0 = altezza orecchie), metri
  const P = (x, y, z, S) => [(x * CA + y * SA) * S, (-(y * CA - x * SA) * 0.42 - z) * S];
  const pts2 = (a, S) => a.map(p => P(p[0], p[1], p[2], S).map(v => v.toFixed(1)).join(',')).join(' ');
  // parallelepipedo visto dal davanti-sinistra: facce superiore, frontale, laterale sinistra
  function box(x0, x1, y0, y1, z0, z1, S, tone = 0, r = '') {
    const c = ['#3a424d', '#2d343d', '#252b33'].map(h => shade(h, tone));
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
      return `<g class="pt${ok ? ' ok' : ''}${cur ? ' cur' : ''}${sel ? ' sel' : ''}${i === 0 ? ' ref' : ''}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(p)}</title><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + r * 0.3}" style="font-size:${(r * 0.95).toFixed(0)}px">${ok ? '✓' : i + 1}</text></g>`; }).join('');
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
      return `<g class="pt${ok ? ' ok' : ''}${cur ? ' cur' : ''}${sel ? ' sel' : ''}${p[1] > 0 ? ' back' : ''}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(p)}</title><circle cx="${cx}" cy="${cy}" r="${r}"/><text x="${cx}" y="${cy + 4}">${ok ? '✓' : i + 1}</text>${cur ? `<text class="nx" x="${cx}" y="${cy - r - 6}">${o.nm > 1 ? 'mic ' + (i - o.cur + 1) : 'PROSSIMO'}</text>` : ''}</g>`;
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
  const SH = { f: [74, 83, 95], g: [59, 67, 78], h: [67, 76, 88], p: [109, 119, 131], s: [196, 204, 214] };
  function seat3d(kind, pts, o = {}) {
    const g = kind === 'cinema' ? o.geo : null, S = g ? Math.min(150, 1100 / Math.max(g.q.len, g.q.wid)) : 150, FZ = g ? -1.15 - g.m * g.q.rise - 0.05 : -1.15;
    const yaw = (o.yaw ?? -35) * Math.PI / 180, pit = (o.pitch ?? 24) * Math.PI / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    // x dello schermo invertita: il mondo è destrorso (x a destra di chi guarda lo schermo), quindi da dietro la destra resta a destra
    const pr = (x, y, z) => { const xr = x * cy - y * sy, yr = x * sy + y * cy; return [-xr * S, -(z * cp + yr * sp) * S, yr * cp - z * sp]; };
    const items = [];
    const ground = [];
    for (const bx of boxesFor(kind, g)) {
      if (bx.head) { const [X, Y, d] = pr(bx.x, bx.y, bx.z); items.push({ d, svg: `<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(bx.r * S).toFixed(1)}" fill="rgb(${SH.p})" stroke="#2b323b" stroke-width="1.5" opacity=".9"/>` }); continue; }
      const { x0, x1, y0, y1, z0, z1, c } = bx, V = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const F = [[[0, 1, 5, 4], [0, -1, 0]], [[1, 2, 6, 5], [1, 0, 0]], [[2, 3, 7, 6], [0, 1, 0]], [[3, 0, 4, 7], [-1, 0, 0]], [[4, 5, 6, 7], [0, 0, 1]], [[3, 2, 1, 0], [0, 0, -1]]];
      for (const [idx, n] of F) {
        // normale nello spazio della camera: visibile se guarda verso chi osserva
        const nyr = n[0] * sy + n[1] * cy, nd = nyr * cp - n[2] * sp; if (nd >= 0) continue;
        const P2 = idx.map(i => pr(...V[i])), d = P2.reduce((a, p) => a + p[2], 0) / 4;
        const lit = 0.62 + 0.38 * Math.max(0, n[2] * cp + (-nyr) * sp * 0.5 + n[0] * 0.15), col = SH[c].map(v => Math.round(v * lit));
        (bx.base ? ground : items).push({ d: d + 0.001, svg: `<polygon points="${P2.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ')}" fill="rgb(${col})" stroke="#1d2228" stroke-width="1"/>` });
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
      return `<g class="pt${ok ? ' ok' : ''}${cur ? ' cur' : ''}${sel ? ' sel' : ''}${g && i === 0 ? ' ref' : ''}" data-c="pt" data-i="${i}"><title>${i + 1} · ${ptName(pts[i])}</title>${cur || sel ? `<line x1="${X}" y1="${Y}" x2="${fx}" y2="${fy}" class="stand"/>` : ''}<circle cx="${X}" cy="${Y}" r="${g ? 19 : 13}"/><text x="${X}" y="${Y + (g ? 6 : 4.5)}"${g ? ' style="font-size:18px"' : ''}>${ok ? '✓' : i + 1}</text></g>`;
    }).join('');
    items.sort((a, b) => b.d - a.d);
    const all = [...fl, ...P2, lab, ...bxs.filter(q => q.c === 's').flatMap(q => [pr(q.x0, q.y0, q.z1), pr(q.x1, q.y0, q.z1), pr(q.x0, q.y0, q.z0), pr(q.x1, q.y0, q.z0)])];
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]), x0 = Math.min(...xs) - 30, x1 = Math.max(...xs) + 30, y0 = Math.min(...ys) - 30, y1 = Math.max(...ys) + 30;
    return `<svg viewBox="${x0.toFixed(0)} ${y0.toFixed(0)} ${(x1 - x0).toFixed(0)} ${(y1 - y0).toFixed(0)}" class="seat3d rot" role="img" aria-label="Vista 3D della seduta: trascina per ruotare">
      <polygon points="${fl.map(p => p[0] + ',' + p[1]).join(' ')}" class="fl3"/><g class="gr3">${grid.join('')}</g>
      ${ground.sort((a, b) => b.d - a.d).map(it => it.svg).join('')}${items.map(it => it.svg).join('')}${scr}<g class="cage">${cage}</g>${dots}</svg>`;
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
