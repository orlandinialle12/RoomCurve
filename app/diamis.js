/* RoomCurve - registro delle misure: per ogni punto dice da dove viene un problema, con i numeri.
   La domanda è una sola: il suono è uscito strappato dalle casse, oppure è uscito intero e si è perso mentre il microfono registrava?
   Risponde chi lo sa: il motore di Windows conta quando resta senza audio, quando la scheda chiede tardi e quando il suono arriva già bucato;
   la finestra conta i ritardi suoi; la registrazione dice di quanti campioni salta il tempo. Niente audio salvato.
   RoomCurve - measurement log: tells real dropouts at the speakers from samples lost while recording. */
(function (root, make) { const m = make(root); if (typeof module === 'object' && module.exports) module.exports = m; else root.RCDiaMis = m; })(typeof window !== 'undefined' ? window : globalThis, function (root) {
  'use strict';
  const MAX = 30, KEY = 'rc-misure-log', r1 = v => Math.round(v * 10) / 10; let cur = null, tim = null, last = null;
  const FR = {
    motore: 'Il suono si è interrotto davvero: il motore audio è rimasto senza audio da mandare alla scheda.',
    sorgente: 'Il suono si è interrotto davvero, prima del motore: è arrivato già bucato alla scheda virtuale.',
    scheda: 'Probabile interruzione vera: la scheda d\'uscita ha saltato un pezzo di audio.',
    microfono: 'Dal motore il suono è uscito intero: i campioni mancano nella registrazione del microfono.',
    nonso: 'Con questo collegamento RoomCurve non può vedere se il suono è uscito intero.',
    regolare: 'Suono e registrazione regolari.'
  };
  // giudizio: chi ha perso il suono. m = contatori del motore (null se non passa dal motore di Windows), r = registrazione, p = uscita della finestra
  function giudizio(x) {
    const m = x.motore, r = x.registrazione || {}, p = x.finestra || {};
    const perso = !!(r.salto || r.gap || r.motivo || (r.vuotoMs >= 1 && !r.riparatiMs));
    if (m && (m.vuote > 0 || m.piene > 0)) return { dove: 'motore', vero: true };
    if ((m && (m.buchiSorgente > 0 || m.saltiCattura > 0)) || p.interruzioni > 0) return { dove: 'sorgente', vero: true };
    if (m && m.tardi > 0 && perso) return { dove: 'scheda', vero: null };
    if (perso) return m ? { dove: 'microfono', vero: false } : { dove: 'nonso', vero: null };
    return { dove: 'regolare', vero: false };
  }
  const leggi = () => { try { const a = JSON.parse(root.localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const scrivi = a => { try { root.localStorage.setItem(KEY, JSON.stringify(a.slice(-MAX))); } catch (e) {} };
  // interruzioni dell'uscita della finestra, se questa versione di Chromium le conta
  const uscita = ac => { try { const s = ac && (ac.playbackStats || ac.playoutStats); if (!s) return null; const n = s.underrunEvents ?? s.fallbackFramesEvents, d = s.underrunDuration ?? s.fallbackFramesDuration; return n == null ? null : { n: +n || 0, ms: r1((+d || 0) * (s.underrunDuration != null ? 1000 : 1)) }; } catch (e) { return null; } };
  /* info: { cosa, segnale, livello, app }  ac: AudioContext  E,D: stato e impostazioni del programma  mic: { nome, traccia } */
  function apri(info, ac, E, D, mic) {
    chiudi({ esito: 'sospesa' }); const e = D && D.eng || {}, st = E && E.st || {}, o = st.output || {}, i = st.input || {}, tr = mic && mic.traccia && mic.traccia.getSettings ? mic.traccia.getSettings() : {};
    cur = { quando: new Date().toISOString(), ...info, scheda: o.name || e.outName || '', modo: o.mode || e.mode || '', formato: o.format || '', frequenza: o.rate || null, canali: o.ch || null, sorgente: i.name || e.inName || '', frequenzaSorgente: i.rate || null,
      finestra: { frequenza: ac && ac.sampleRate || null, bufferMs: ac && ac.baseLatency != null ? r1(ac.baseLatency * 1000) : null, uscitaMs: ac && ac.outputLatency != null ? r1(ac.outputLatency * 1000) : null },
      microfono: { nome: mic && mic.nome || '', frequenza: tr.sampleRate || null, canali: tr.channelCount || null, bufferMs: tr.latency != null ? r1(tr.latency * 1000) : null }, registrazione: {}, motore: null };
    const u0 = uscita(ac); let t = Date.now(), peggio = 0, n = 0, somma = 0; clearInterval(tim);
    tim = setInterval(() => { const q = Date.now(), d = Math.max(0, q - t - 50); t = q; n++; somma += d; if (d > peggio) peggio = d; }, 50); if (tim && tim.unref) tim.unref();
    cur.__fin = () => { clearInterval(tim); tim = null; const u = uscita(ac); Object.assign(cur.finestra, { ritardoMaxMs: peggio, ritardoMedioMs: r1(somma / Math.max(1, n)) }); if (u && u0) Object.assign(cur.finestra, { interruzioni: u.n - u0.n, persiMs: r1(u.ms - u0.ms) }); };
    return cur;
  }
  // i contatori del motore arrivano 10 volte al secondo: resta l'ultimo della misura
  const motore = m => { if (cur && m && m.mis) cur.motore = m.mis; };
  function registra(o) { if (cur) for (const k of Object.keys(o)) if (o[k] != null) cur.registrazione[k] = o[k]; }
  // il buco più lungo di campioni tutti a zero: un microfono vero ha sempre un po' di rumore
  function vuoto(x, a, b) { let n = 0, run = 0; for (let i = Math.max(0, a | 0); i < Math.min(x.length, b | 0); i++) { if (x[i] === 0) { if (++run > n) n = run; } else run = 0; } return n; }
  function chiudi(o) {
    if (!cur) return null; const c = cur; c.__fin(); delete c.__fin; cur = null; Object.assign(c, o || {}); const g = giudizio(c); c.dove = g.dove; c.strappoVero = g.vero; c.causa = FR[g.dove]; last = c;
    const a = leggi(); a.push(c); scrivi(a); return c;
  }
  const riga = c => 'misura ' + JSON.stringify(c);
  // dopo un punto scartato: la causa in una frase, se si sa
  const frase = c => c && c.dove !== 'regolare' ? c.causa : '';
  return { apri, motore, registra, chiudi, giudizio, vuoto, riga, frase, FR, tutte: leggi, get ultima() { return last; }, get aperta() { return !!cur; } };
});
