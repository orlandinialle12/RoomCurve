/* RoomCurve - controllo e prova di calcolo di un file, in un lavoro separato: la finestra resta viva e si può annullare.
   Qui non c'è audio, non si salva niente e non si tocca la calibrazione in uso.
   RoomCurve - file check and trial calculation in a separate worker. */
importScripts('dsp.js', 'calmath.js', 'leggi-misure.js');
RCMisure.conIr(CinemaCal.irDec);
self.onmessage = ({ data }) => {
  const n = CinemaCal.GRID.length;
  try {
    if (data.fai === 'leggi') {
      postMessage({ fase: 'leggo' }); let last = 0;
      const r = RCMisure.esamina(data.testo, { ...data.info, n }, (i, tot) => { const t = Date.now(); if (t - last > 60) { last = t; postMessage({ fase: 'controllo', i, n: tot }); } });
      return postMessage({ fatto: r });
    }
    if (data.fai === 'calcola') {
      postMessage({ fase: 'provo' });
      self.__app = { LAYOUTS: CinemaDSP.LAYOUTS, clamp: (x, lo, hi) => Math.max(lo, Math.min(hi, x)), LBL: ['L', 'R', 'C', 'LFE', 'Ls', 'Rs', 'Lb', 'Rb'], chList: () => CinemaDSP.LAYOUTS[self.__app.D.dsp.layout] };
      self.__app.D = { dsp: { layout: data.m.layout } };
      if (!self.provaCalcolo) importScripts('calui.js');
      const R = self.provaCalcolo(data.m, data.c); return postMessage({ fatto: { ok: true, casse: R ? Object.keys(R.ch).length : 0, R } });
    }
  } catch (e) { postMessage({ rotto: String(e && e.message || e), fai: data.fai }); }
};
