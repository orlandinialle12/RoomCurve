/* RoomCurve - preset trasportabile tra PC (.roomcurve)
   Contiene: preset DSP (filtri salvati), slot, curve obiettivo e impostazioni di calibrazione, profili d'ascolto
   e, se si vuole, le misure. Non contiene MAI la scheda audio, il motore o il microfono del PC che lo crea:
   chi lo importa tiene i suoi. */
(function (root) {
  'use strict';
  const TYPE = 'roomcurve-preset';
  // impostazioni legate al PC o allo stato della procedura, da non portare altrove
  const CAL_SKIP = ['mics', 'mic', 'step', 'timer', 'volRead', 'seen', 'classic', 'check', 'artStats', 'artMsg', 'express', 'level', 'cur', 'pre', 'mb', 'mb2', 'mb3'];
  const TOP = ['profile', 'autoProf', 'tone', 'loud', 'loudRef', 'abMatch', 'vol', 'balance', 'mute'];
  const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));

  function build(D, M, opts) {
    opts = opts || {};
    const calib = {};
    for (const k of Object.keys(D.calib || {})) if (!CAL_SKIP.includes(k)) calib[k] = clone(D.calib[k]);
    const top = {};
    for (const k of TOP) if (D[k] !== undefined) top[k] = clone(D[k]);
    const o = {
      type: TYPE, v: 1, app: opts.version || '', date: opts.date || new Date().toISOString(), name: opts.name || '',
      dsp: { layout: D.dsp.layout, cur: D.dsp.cur, presets: clone(D.dsp.presets || []) },
      calib, top
    };
    if (opts.withMeasures && M) o.misure = clone(M);
    return o;
  }

  function parse(text) {
    let o;
    try { o = JSON.parse(text); } catch (e) { throw new Error('json'); }
    if (!o || o.type !== TYPE || !o.dsp || !Array.isArray(o.dsp.presets)) throw new Error('type');
    // filtri senza nome proprio o rovinati: si lasciano fuori, gli altri si importano
    o.dsp.presets = o.dsp.presets.filter(p => p && typeof p === 'object' && !Array.isArray(p) && typeof p.id === 'string' && p.id);
    if (!o.dsp.presets.length) throw new Error('empty');
    if (!o.calib || typeof o.calib !== 'object' || Array.isArray(o.calib)) o.calib = {};
    if (!o.top || typeof o.top !== 'object') o.top = {};
    return o;
  }

  // cosa cambierebbe: per l'anteprima prima di importare
  function summary(D, P) {
    const mine = new Set((D.dsp.presets || []).map(p => p.id));
    const same = P.dsp.presets.filter(p => mine.has(p.id)).length;
    return {
      presets: P.dsp.presets.length, replaced: same, added: P.dsp.presets.length - same,
      names: P.dsp.presets.map(p => p.name || p.id),
      slots: (P.calib.slots || []).filter(Boolean).length,
      target: P.calib.target || '', layout: P.dsp.layout, layoutDiffers: P.dsp.layout !== D.dsp.layout,
      measures: !!P.misure, app: P.app || '', date: P.date || '', name: P.name || ''
    };
  }

  // applica: i preset con lo stesso id vengono sostituiti, gli altri si aggiungono; scheda audio, motore e microfono restano quelli del PC
  function apply(D, P, opts) {
    opts = opts || {};
    const out = clone(D);
    const byId = new Map(out.dsp.presets.map((p, i) => [p.id, i]));
    for (const p of P.dsp.presets) { if (byId.has(p.id)) out.dsp.presets[byId.get(p.id)] = clone(p); else out.dsp.presets.push(clone(p)); }
    if (['2.0', '2.1', '5.1', '7.1'].includes(P.dsp.layout)) out.dsp.layout = P.dsp.layout;
    if (P.dsp.cur && out.dsp.presets.some(p => p.id === P.dsp.cur)) out.dsp.cur = P.dsp.cur;
    const miei = (D.calib && Array.isArray(D.calib.slots) ? D.calib.slots : []).filter(s => s && (D.dsp.presets || []).some(p => p.id === s.id));
    for (const k of Object.keys(P.calib || {})) if (!CAL_SKIP.includes(k)) out.calib[k] = clone(P.calib[k]);
    // i banchi di chi importa non spariscono: quelli del file prendono il loro posto solo se è libero o è lo stesso banco
    if (miei.length) { const S = Array.from({ length: 4 }, (_, i) => clone(D.calib.slots[i]) || null).map(s => s && miei.some(m => m.id === s.id) ? s : null);
      (Array.isArray(P.calib.slots) ? P.calib.slots : []).forEach((s, i) => { if (!s || !out.dsp.presets.some(p => p.id === s.id)) return; let j = S.findIndex(x => x && x.id === s.id); if (j < 0) j = i < 4 && !S[i] ? i : S.findIndex(x => !x); if (j >= 0) S[j] = clone(s); });
      out.calib.slots = S; }
    for (const k of TOP) if (P.top && P.top[k] !== undefined) out[k] = clone(P.top[k]);
    out.eng = clone(D.eng); out.cam = clone(D.cam);
    for (const k of CAL_SKIP) { if (D.calib && k in D.calib) out.calib[k] = clone(D.calib[k]); else delete out.calib[k]; }
    return { D: out, M: opts.withMeasures && P.misure ? clone(P.misure) : undefined };
  }

  const api = { TYPE, CAL_SKIP, build, parse, summary, apply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RCPreset = api;
})(typeof window !== 'undefined' ? window : globalThis);
