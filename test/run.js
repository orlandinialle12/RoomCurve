// RoomCurve - controlli automatici: formule dei filtri, configurazione del motore e traduzione per CamillaDSP.
// Uso: node test/run.js   (scrive anche test/out/*.yml, che la verifica su GitHub controlla con il vero camilladsp)
const fs = require('fs'), path = require('path');
const DSP = require('../app/dsp.js'), CC = require('../app/camilla.js'), AICore = require('../app/ai-core.js');
const AIPrompt = require('../app/ai-prompt.js');
const AIOllama = require('../app/ai-ollama.js');
let fail = 0, n = 0;
const ok = (c, msg) => { n++; if (!c) { fail++; console.log('  NO  ' + msg); } };
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg}: ${a.toFixed(4)} invece di ${b} (±${tol})`);
const fsr = 48000, BW = DSP.BW_DB;
const dbAt = (peq, f) => DSP.peqResponse(peq, [f], fsr)[0];

console.log('1) Formule dei biquad');
near(dbAt([{ type: 'peaking', f: 1000, g: -6, q: 2 }], 1000), -6, 0.01, 'peaking -6 dB al centro');
near(dbAt([{ type: 'peaking', f: 63, g: 4.5, q: 5 }], 63), 4.5, 0.01, 'peaking +4.5 dB a 63 Hz');
near(dbAt([{ type: 'peaking', f: 1000, g: -6, q: 2 }], 100), 0, 0.05, 'peaking lontano dal centro');
near(dbAt([{ type: 'lowshelf', f: 100, g: 6 }], 10), 6, 0.05, 'lowshelf in basso');
near(dbAt([{ type: 'lowshelf', f: 100, g: 6 }], 100), 3, 0.05, 'lowshelf a metà guadagno sulla frequenza');
near(dbAt([{ type: 'highshelf', f: 5000, g: -4 }], 20000), -4, 0.2, 'highshelf in alto');
near(dbAt([{ type: 'lowpass', f: 1000, q: BW }], 1000), -3.01, 0.02, 'passa-basso Butterworth -3 dB');
near(dbAt([{ type: 'highpass', f: 80, q: BW }], 80), -3.01, 0.02, 'passa-alto Butterworth -3 dB');
const lr = t => [{ type: t, f: 80, q: BW }, { type: t, f: 80, q: BW }];
near(dbAt(lr('lowpass'), 80), -6.02, 0.02, 'Linkwitz-Riley 4 a -6 dB sull\'incrocio');
// LR4: passa-alto + passa-basso sommati = risposta piatta (stessa fase)
for (const f of [20, 50, 80, 120, 300]) {
  const h = t => { let re = 1, im = 0; for (const q of lr(t)) { const [a, b] = DSP.biquadH(DSP.biquadCoefs(q.type, q.f, q.q, 0, fsr), f, fsr); const r = re * a - im * b; im = re * b + im * a; re = r; } return [re, im]; };
  const [a, b] = h('lowpass'), [c, d] = h('highpass');
  near(10 * Math.log10((a + c) ** 2 + (b + d) ** 2), 0, 0.01, `LR4 somma piatta a ${f} Hz`);
}

console.log('2) Configurazione del motore');
const preset = {
  name: 'Prova', upmix: 'off', night: false, bm: { on: true, xover: 80, subGain: -3, lfeLpf: 120 }, limiter: { on: true, ceil: -1 },
  ch: [
    { gain: -1.5, delay: 2.4, peq: [{ type: 'peaking', f: 63, g: -5, q: 4 }, { type: 'highshelf', f: 8000, g: -1 }] },
    { gain: -2, delay: 1.1, inv: true, peq: [{ type: 'peaking', f: 120, g: -3, q: 3 }] },
    { gain: 0, delay: 3.0, xo: 'large', peq: [] },
    { gain: 4, delay: 0, peq: [{ type: 'peaking', f: 40, g: -6, q: 6 }] },
    { gain: -4, delay: 0, xo: 90 }, { gain: -4, delay: 0, xo: 90 }, {}, {}
  ]
};
const cfg = DSP.engineConfig(preset, { layout: '5.1', fs: fsr });
ok(cfg.Layout === 6 && cfg.BmOn, 'layout 5.1 con gestione bassi');
ok(cfg.Ch[1].Gain < 0, 'polarità invertita = guadagno negativo');
ok(cfg.Ch[6].Gain === 0 && cfg.Ch[7].Gain === 0, 'canali non usati spenti');
ok(cfg.Ch[4].BmHp && cfg.Ch[4].BmHp.length === 2, 'incrocio personale del surround (LR4)');
ok(cfg.Ch[2].Large === true, 'centrale "grande"');
ok(JSON.stringify(cfg.Ch[0].Peq[0]) === JSON.stringify(DSP.biquadCoefs('peaking', 63, 4, -5, fsr)), 'PEQ del motore = formula di dsp.js');

// EQ del rumore rosa: si aggiunge ai filtri del canale, nel motore e quindi anche in CamillaDSP
const pg = DSP.engineConfig({ ...preset, ch: [{ ...preset.ch[0], geq: { q: 3, b: [[1000, -4], [2000, 2.5], [4000, 0.02]] } }, ...preset.ch.slice(1)] }, { layout: '5.1', fs: fsr });
ok(pg.Ch[0].Peq.length === cfg.Ch[0].Peq.length + 2, 'EQ rumore rosa aggiunta ai filtri (bande quasi a zero saltate)');
near(DSP.peqResponse(DSP.geqFilters({ geq: { q: 3, b: [[1000, -4]] } }), [1000], fsr)[0], -4, 0.01, 'banda EQ rumore rosa a 1 kHz');
console.log('3) Traduzione per CamillaDSP');
const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
function check(name, conf) {
  const mx = conf.mixers, fl = conf.filters;
  let chans = conf.devices.capture.channels;
  for (const st of conf.pipeline) {
    if (st.type === 'Mixer') {
      const m = mx[st.name]; ok(!!m, `${name}: mixer ${st.name} esiste`); if (!m) continue;
      ok(m.channels.in === chans, `${name}: ${st.name} riceve ${chans} canali (dice ${m.channels.in})`);
      const dests = m.mapping.map(x => x.dest); ok(new Set(dests).size === dests.length, `${name}: ${st.name} uscite non ripetute`);
      for (const mp of m.mapping) { ok(mp.dest < m.channels.out, `${name}: ${st.name} uscita ${mp.dest} valida`);
        const srcs = mp.sources.map(x => x.channel); ok(new Set(srcs).size === srcs.length, `${name}: ${st.name} sorgenti non ripetute`);
        ok(srcs.every(c => c >= 0 && c < m.channels.in), `${name}: ${st.name} sorgenti valide`); }
      chans = m.channels.out;
    } else if (st.type === 'Filter') {
      for (const f of st.names) ok(!!fl[f], `${name}: filtro ${f} esiste`);
      ok(st.channels.every(c => c >= 0 && c < chans), `${name}: canali del filtro validi`);
    } else if (st.type === 'Processor') ok(!!conf.processors[st.name], `${name}: processore ${st.name}`);
  }
  ok(chans === conf.devices.playback.channels, `${name}: l'uscita ha ${conf.devices.playback.channels} canali`);
  for (const [k, f] of Object.entries(fl)) if (f.type === 'Biquad') { const p = f.parameters; ok(Math.abs(p.a2) < 1 && Math.abs(p.a1) < 1 + p.a2, `${name}: ${k} stabile`); }
  fs.writeFileSync(path.join(out, name + '.yml'), CC.toYaml(conf, 'test ' + name));
  // copia per "camilladsp --check" su qualsiasi sistema: stessi filtri, ingresso e uscita da file
  const chk = JSON.parse(JSON.stringify(conf));
  chk.devices = { samplerate: conf.devices.samplerate, chunksize: conf.devices.chunksize,
    capture: { type: 'Stdin', channels: conf.devices.capture.channels, format: 'F32_LE' }, playback: { type: 'Stdout', channels: conf.devices.playback.channels, format: 'F32_LE' } };
  fs.mkdirSync(path.join(out, 'check'), { recursive: true });
  fs.writeFileSync(path.join(out, 'check', name + '.yml'), CC.toYaml(chk, 'check ' + name));
}
const linux = CC.PRESETS.linux;
const base = { samplerate: fsr, chunksize: 1024, capture: { type: 'Pulse', device: 'roomcurve.monitor', channels: 8 }, playback: { type: 'Pulse', device: 'alsa_output.usb-XMOS-00.analog-surround-71', channels: 8 }, inOrder: linux.inOrder, outOrder: linux.outOrder };
const cfgSup = DSP.engineConfig({ ...preset, bassSup: [{ ch: 0, gainDb: -6, inv: true, delayMs: 4.2, hp: 40 }, { ch: 4, gainDb: -3, inv: false, delayMs: 0, hp: 40 }],
  subs: { n: 3, list: [{ out: 4, gainDb: -1.5, delayMs: 6.3, inv: true }, { out: 5, gainDb: 0, delayMs: 2.1, inv: false }] }, subOwn: 3.5 }, { layout: '5.1', fs: fsr });
ok(cfgSup.SubOut.length === 2 && cfgSup.SubOut[0][1] === 8 && cfgSup.Sup.length === 4, 'sub in più nella configurazione del motore');
const cfgMeasSub = DSP.engineConfig({ ...preset, subs: { n: 2, list: [{ out: 4 }] } }, { layout: '5.1', fs: fsr, dspOn: false, bypassSub: 8 });
const cms = CC.build(cfgMeasSub, { samplerate: fsr, capture: { type: 'Pulse', channels: 8 }, playback: { type: 'Pulse', channels: 8 }, inOrder: 'wav', outOrder: 'wav' });
ok(cms.mixers.rc_uscita.mapping.find(m => m.dest === 4).sources[0].channel === 3 && !cms.mixers.rc_uscita.mapping.find(m => m.dest === 3), 'misura di un sub in più: LFE solo su quel sub');
check('misura-sub2', cms);
ok(cfgSup.Sup.length === 4 && cfgSup.Sup[0].Gain < 0, 'bassi attivi nella configurazione del motore');
check('pulse-51-bassi-attivi', CC.build(cfgSup, { samplerate: fsr, chunksize: 1024, capture: { type: 'Pulse', device: 'roomcurve.monitor', channels: 8 }, playback: { type: 'Pulse', device: 'x', channels: 8 }, inOrder: 'wav', outOrder: 'wav' }));
// bassi per canale con CamillaDSP: un FIR a piena frequenza per coppia canale -> cassa, sommato dopo la catena della cassa
{
  const pa = { ...preset, bm: { ...preset.bm, on: true }, subs: { n: 2, list: [{ out: 6, gainDb: 0, delayMs: 0, inv: false }] },
    artch: { fs: fsr, dec: 32, latMs: 45.33, taps: { 0: { 3: [0.5, 0.2, -0.1], 8: [0.4] }, 1: { 3: [0.5] }, 3: { 3: [1], 8: [0.8], 0: [0.1] } } } };
  const ca = DSP.engineConfig(pa, { layout: '5.1', fs: fsr, art: true });
  const files = {}; const artFirPath = (j, s) => { const t = ca.Art.Taps[j] && ca.Art.Taps[j][s]; if (!t) return null; const f = path.join(out, 'check', `art-${j}-${s}.wav`); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(CC.wavF32(DSP.artFullFir(t, 32), fsr))); files[j + '_' + s] = f; return f; };
  const cc = CC.build(ca, { ...base, playback: { ...base.playback, channels: 8 }, artFirPath });
  ok(cc.mixers.rc_art_copie && cc.mixers.rc_art_somma, 'CamillaDSP: bassi per canale con le copie e la somma');
  ok(cc.mixers.rc_art_somma.channels.out === 13 && cc.mixers.rc_art_somma.mapping.find(m => m.dest === 8), 'CamillaDSP: il sub in più riceve i bassi per canale');
  ok(!cc.mixers.rc_copie_bassi.mapping.find(m => m.dest === 3), 'CamillaDSP: il sub non prende più la somma dei bassi');
  ok(Object.keys(files).length === 6, 'CamillaDSP: un FIR per ogni coppia (6)');
  check('pulse-51-bassi-per-canale', cc);
  // lo stesso filtro a piena frequenza suona come il motore (che lavora a 1500 Hz): seno a 60 Hz, stesso livello e stesso tempo
  const t = [0.5, 0.2, -0.1, 0, 0.3], N = 48000, x = new Float64Array(N); for (let i = 0; i < N; i++) x[i] = Math.sin(2 * Math.PI * 60 * i / fsr);
  const a = new DSP.ArtProc(32, { 0: { 3: t } }, 13).process([x], N)[3], h = DSP.artFullFir(t, 32);
  let e = 0, d = 0; for (let i = 30000; i < N; i++) { let y = 0; for (let m = 0; m < h.length; m++) if (h[m]) y += h[m] * x[i - m]; d += (y - a[i]) ** 2; e += a[i] ** 2; }
  ok(10 * Math.log10(d / e) < -40, 'bassi per canale: CamillaDSP e motore di Windows danno lo stesso risultato (' + (10 * Math.log10(d / e)).toFixed(0) + ' dB di differenza)');
}
const conf51 = CC.build(cfg, base);
check('pulse-51', conf51);
// i coefficienti nel file sono quelli del motore di Windows
const pk = conf51.filters.rc_L_peq1.parameters, c0 = cfg.Ch[0].Peq[0];
ok(pk.b0 === c0[0] && pk.b1 === c0[1] && pk.b2 === c0[2] && pk.a1 === c0[4] && pk.a2 === c0[5], 'CamillaDSP usa gli stessi coefficienti del motore');
ok(conf51.mixers.rc_somma_sub.mapping[3].sources.length === 1 + 4, 'sub = LFE + L, R, Ls, Rs (centrale grande escluso)');
ok(conf51.filters.rc_R_livello.parameters.inverted === true, 'polarità invertita sul destro');
// uscita 8 canali standard: Ls (4) va in posizione 6 (SL)
ok(conf51.mixers.rc_uscita.mapping.find(m => m.dest === 6).sources[0].channel === 4, 'Ls sulla posizione SL della scheda 7.1');

const cfg71 = DSP.engineConfig({ ...preset, upmix: 'on', night: true }, { layout: '7.1', fs: fsr });
check('alsa-71-upmix-notte', CC.build(cfg71, { ...base, capture: { type: 'Alsa', device: 'hw:Loopback,1,0', channels: 8 }, playback: { type: 'Alsa', device: 'hw:0,0', channels: 8 }, inOrder: 'alsa', outOrder: 'alsa' }));
const cfgOff = DSP.engineConfig(preset, { layout: '5.1', fs: fsr, dspOn: false });
const ccOff = CC.build(cfgOff, { ...base, capture: { type: 'CoreAudio', device: 'BlackHole 16ch', channels: 8 }, playback: { type: 'CoreAudio', device: 'USB Audio', channels: 6 } });
ok(cfgOff.Bypass, 'DSP spento imposta il bypass');
ok(Object.keys(ccOff.filters).length === 0, 'CamillaDSP in bypass non riceve filtri attivi');
check('coreaudio-passante', ccOff);
const cfg20 = DSP.engineConfig({ ...preset, bm: { on: false } }, { layout: '2.0', fs: fsr });
check('wasapi-stereo', CC.build(cfg20, { ...base, capture: { type: 'Wasapi', device: 'CABLE Output (VB-Audio Virtual Cable)', channels: 8 }, playback: { type: 'Wasapi', device: 'Speakers', channels: 2 } }));
// con FIR
const fir = new Float32Array(4096); fir[0] = 1;
fs.writeFileSync(path.join(out, 'fir-L.wav'), Buffer.from(CC.wavF32(fir, fsr)));
const cfgF = DSP.engineConfig({ ...preset }, { layout: '5.1', fs: fsr, firB64: [Buffer.from(fir.buffer).toString('base64')] });
check('pulse-fir', CC.build(cfgF, { ...base, firPath: k => k === 0 ? path.join(out, 'fir-L.wav') : null }));

// prova d'ascolto per la verifica su GitHub: un impulso passa dal vero camilladsp e test/compare.js
// controlla che esca uguale al calcolo fatto qui con le stesse formule (vedi .github/workflows/ci.yml)
const N = 24000, imp = new Float32Array(N * 8); for (let c = 0; c < 8; c++) imp[c] = 0.25;
fs.writeFileSync(path.join(out, 'impulso.raw'), Buffer.from(imp.buffer));
const rend = JSON.parse(JSON.stringify(CC.build(cfgSup, base)));
rend.devices = { samplerate: fsr, chunksize: 1024, capture: { type: 'RawFile', filename: path.join(out, 'impulso.raw'), channels: 8, format: 'F32_LE' },
  playback: { type: 'File', filename: path.join(out, 'uscita.raw'), channels: 8, format: 'F32_LE' } };
fs.writeFileSync(path.join(out, 'ascolto.yml'), CC.toYaml(rend, 'impulso attraverso camilladsp'));
fs.writeFileSync(path.join(out, 'ascolto-cfg.json'), JSON.stringify(cfgSup));


// controllo dei collegamenti: stanza finta con casse in posizione nota, microfono al posto e poi 40 cm a sinistra
{
  const CAL = require('../app/calmath.js'), G = CAL.GRID;
  const SPK = { 0: [-1.5, -2.6], 1: [1.5, -2.6], 2: [0, -2.8], 3: [1.2, -2.8], 4: [-2, 0.4], 5: [2, 0.4] };
  const full = G.map(f => f < 40 ? -12 : f > 16000 ? -6 : 0), sub = G.map(f => f < 120 ? 0 : -24 * Math.log2(f / 120));
  const meas = (mx, swap) => { const o = {}; for (const k of [0, 1, 2, 3, 4, 5]) { const [x, y] = SPK[k]; o[k] = { arr: Math.hypot(x - mx, y) / 343 + 0.17, mag: (k === 3 ? sub : full).map(v => v - 20), snr: 50 }; }
    if (swap) { const t = o[swap[0]]; o[swap[0]] = o[swap[1]]; o[swap[1]] = t; } return o; };
  const chs = [0, 1, 2, 3, 4, 5];
  let r = CAL.checkConn(meas(0), meas(-0.4), chs);
  ok(r.ok && !r.items.length && r.pairs.every(p => p.res === 'ok'), 'collegamenti giusti: nessun avviso ' + JSON.stringify(r.items));
  r = CAL.checkConn(meas(0, [0, 1]), meas(-0.4, [0, 1]), chs);
  ok(!r.ok && r.items.some(x => x.code === 'swapped' && x.k === 0 && x.k2 === 1) && !r.items.some(x => x.k === 4), 'L e R scambiati: trovati, Ls/Rs giusti');
  r = CAL.checkConn(meas(0), meas(0.4), chs);
  ok(r.mirrored && r.items.some(x => x.code === 'mirrored') && r.ok, 'microfono spostato a destra: avviso, non errore dei cavi');
  r = CAL.checkConn(meas(0, [2, 3]), meas(-0.4, [2, 3]), chs);
  ok(r.items.some(x => x.code === 'fullrange-on-lfe') && r.items.some(x => x.code === 'sub-on-center'), 'centrale e sub scambiati: trovati');
  const q = meas(0); q[5].snr = 6; r = CAL.checkConn(q, meas(-0.4), chs);
  ok(r.items.some(x => x.code === 'silent' && x.k === 5) && !r.pairs.some(p => p.l === 4), 'Rs che non suona: trovato, la coppia surround non viene giudicata');
  const w = meas(0); w[2].mag = w[2].mag.map(v => v - 14); r = CAL.checkConn(w, null, chs);
  ok(r.items.some(x => x.code === 'quiet' && x.k === 2 && x.v === 14), 'centrale 14 dB più piano: trovato');
  r = CAL.checkConn(meas(0), meas(-0.4), [0, 1]);
  ok(r.ok && r.pairs.length === 1, 'impianto 2.0: solo la coppia L/R');
  r = CAL.checkConn(meas(0, [0, 1]), meas(-0.4, [0, 1]), [0, 1]);
  ok(r.items.some(x => x.code === 'swapped-or-mirrored'), '2.0 al contrario: chiede di ricontrollare il microfono prima dei cavi');

  // risultato in parole: una correzione che porta la misura sull'obiettivo alza il voto
  const tg = G.map(() => 0), bumpy = G.map(f => 6 * Math.sin(Math.log(f) * 5) + (f < 150 ? 8 * Math.sin(f / 9) : 0));
  const Rx = { ch: { 0: { meas: bumpy, target: tg, pred: bumpy.map(v => v * 0.15), range: [30, 16000], trim: -2, delay: 1.2 }, 1: { meas: bumpy, target: tg, pred: bumpy.map(v => v * 0.15), range: [30, 16000], trim: 0, delay: 0 },
    3: { meas: bumpy, target: tg, pred: bumpy.map(v => v * 0.2), range: [15, 160], trim: 3, delay: 4 } } };
  const sm = CAL.summary(Rx);
  ok(sm.scoreAfter > sm.scoreBefore + 20 && sm.accAfter < sm.accBefore / 3 && sm.bassAfter < sm.bassBefore / 2 && sm.n === 3 && sm.maxDelay === 4, 'riassunto: voto e numeri migliorano ' + JSON.stringify(sm));
}

// posizione delle casse, consigli per la stanza, manopola cinema
{
  const CAL = require('../app/calmath.js'), G = CAL.GRID;
  const pos = { 0: [-1.4, -2.6], 1: [1.4, -2.6], 2: [0, -2.8], 3: [1.2, -2.8], 4: [-2.6, 0.2], 5: [2.6, 0.2] };
  const m = (mx, off) => { const o = {}; for (const k in pos) { const [x, y] = pos[k]; o[k] = { arr: Math.hypot(x - mx, y) / 343 + off, snr: 50 }; } return o; };
  const a = CAL.speakerAngles(m(0, 0.17), m(-0.4, 0.19), [0, 1, 2, 3, 4, 5], 0.4);
  const exp = k => Math.atan2(pos[k][0], -pos[k][1]) * 180 / Math.PI;
  ok(Math.abs(a[0].deg - exp(0)) < 4 && Math.abs(a[1].deg - exp(1)) < 4, 'angoli dei frontali: ' + a[0].deg + '/' + a[1].deg + ' attesi ' + exp(0).toFixed(0) + '/' + exp(1).toFixed(0));
  ok(Math.abs(a[4].sin) > 0.85 && Math.abs(a[5].sin) > 0.85, 'surround di lato riconosciuti');
  const adv = CAL.placementAdvice(a, '5.1');
  ok(adv.filter(x => x.code === 'front').every(x => x.sev === 'ok') && adv.filter(x => x.code === 'side').every(x => x.sev === 'ok'), 'disposizione standard: nessun avviso');
  const narrow = { ...pos, 0: [-0.5, -2.6], 1: [0.5, -2.6] }; const m2 = (mx, off) => { const o = {}; for (const k in narrow) { const [x, y] = narrow[k]; o[k] = { arr: Math.hypot(x - mx, y) / 343 + off, snr: 50 }; } return o; };
  ok(CAL.placementAdvice(CAL.speakerAngles(m2(0, 0), m2(-0.4, 0.01), [0, 1, 2, 4, 5], 0.4), '5.1').some(x => x.code === 'front' && x.sev === 'warn'), 'frontali troppo strette: avviso');

  const tg = G.map(() => 0), meas = G.map(f => Math.max(0, 12 - 3 * Math.abs(f - 45)) - Math.max(0, 14 - 3 * Math.abs(f - 80)));
  const R = { ch: { 3: { meas, target: tg, pred: meas.map(v => v > 0 ? v * 0.2 : v), range: [15, 160] } } };
  const ra = CAL.roomAdvice(R, { l: 3.8, w: 3.1, h: 2.6 });
  const pk = ra.find(x => x.code === 'peak'), dp = ra.find(x => x.code === 'dip');
  ok(pk && Math.abs(pk.f - 45) < 3 && pk.mode && pk.mode.key === 'l', 'rimbombo a 45 Hz legato alla lunghezza di 3.8 m ' + JSON.stringify(pk));
  ok(dp && Math.abs(dp.f - 80) < 3, 'buco a 80 Hz che la correzione non riempie');
  ok(CAL.roomAdvice({ ch: { 3: { meas: tg, target: tg, pred: tg } } }).some(x => x.code === 'fine'), 'stanza senza problemi: nessun allarme');

  ok(CAL.faderOf(0) === 7 && CAL.faderOf(-10) === 4 && CAL.faderOf(-30) === 3 && CAL.faderOf(10) === 10 && Math.abs(CAL.dbOfFader(5.5) + 5) < 1e-9, 'manopola cinema: 7.0 = riferimento, 4.0 = −10 dB, 3.0 = −30 dB');
  ok(Math.abs(CAL.splOf(-30, -0.7) - 64.7) < 1e-9, 'livello SPL dal Sens Factor del microfono');
}

// senza subwoofer: LFE su tutte le casse, sub muto, niente gestione dei bassi; con la spunta tolta le casse restano a gamma intera
{
  const DSP = require('../app/dsp.js');
  const p = DSP.defPreset('x'); p.noSub = true; p.bm.on = true;
  const c = DSP.engineConfig(p, { layout: '5.1' }), M = [0, 1, 2, 4, 5];
  const g = c.MatPass[0][3], exp = Math.pow(10, (10 - 20 * Math.log10(5)) / 20);
  ok(M.every(k => Math.abs(c.MatPass[k][3] - exp) < 1e-9) && c.MatPass[3].every(v => v === 0) && c.Ch[3].Gain === 0 && !c.BmOn, 'senza sub: LFE a tutte e 5 le casse (' + (20 * Math.log10(g)).toFixed(1) + ' dB ciascuna), sub muto, bassi non tagliati');
  const c7 = DSP.engineConfig(p, { layout: '7.1' });
  ok([0, 1, 2, 4, 5, 6, 7].every(k => c7.MatPass[k][3] > 0), 'senza sub in 7.1: anche le posteriori ricevono l\'LFE');
  const q = DSP.defPreset('y'); q.bm.on = false; const d = DSP.engineConfig(q, { layout: '5.1' });
  ok(!d.BmOn && d.MatPass[3][3] === 1 && d.Ch[3].Gain !== 0, 'con il sub e la spunta tolta: casse a gamma intera, LFE al sub');
  const d2 = DSP.engineConfig(DSP.defPreset('z'), { layout: '5.1' });
  ok(d2.MatPass[0][3] === 0, 'con il sub: l\'LFE non va alle casse');
}

// 3.3: ricerca dell'incrocio, polarità, bassi MIMO, FIR delle casse di supporto nei motori
{
  const DSP = require('../app/dsp.js'), CAL = require('../app/calmath.js'), CC = require('../app/camilla.js'), fs = 48000;
  // stanza finta: impulso con ritardo e due risonanze che cambiano da punto a punto
  const mk = (delayMs, sign, modes) => { const n = Math.round(fs * 0.5), h = new Float32Array(n), d = Math.round(delayMs * fs / 1000);
    for (let i = 0; i < 40; i++) h[d + i] += sign * Math.exp(-i / 6) * (1 - i / 40);
    for (const [f, a, tau] of modes) for (let i = d; i < n; i++) { const t = (i - d) / fs; h[i] += sign * a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t); }
    return h; };
  const pack = (h, arr) => { const r = CAL.response(h, fs, 0); return { re: r.re, im: r.im, mag: r.mag, arr, ir: CAL.irEnc(h) }; };
  const seats = [0.9, 0.5, 1.2, 0.3];
  const pos = seats.map((a, s) => ({ w: 1, sub: pack(mk(5, 1, [[45, 0.08 * a, 0.25], [70, 0.05, 0.15]]), 0.005), it: { 0: pack(mk(6 + s * 0.3, 1, [[45, 0.06, 0.25]]), 0.006), 1: pack(mk(6.5, 1, [[45, 0.05 * (1.5 - a), 0.25]]), 0.0065) } }));
  const art = { sup: [{ ch: 0, gainDb: -6, inv: false, delayMs: 1, hp: 40 }, { ch: 1, gainDb: -6, inv: false, delayMs: 1, hp: 40 }], own: 0 };
  const m = CAL.mimoRefine(pos, art, { fs, xover: 80, steps: [0.3] });
  ok(m && m.after.s <= m.before.s + 1e-9, `MIMO: il punteggio non peggiora mai (${m && m.before.s.toFixed(2)} -> ${m && m.after.s.toFixed(2)})`);
  ok(m && m.fir[0].length === 16384 && m.fir[0].every(Number.isFinite) && m.comb.length === 4, 'MIMO: FIR di 16384 punti per ogni cassa di supporto e risposta su ogni punto');
  // polarità: una cassa invertita su tutti i punti viene trovata
  const P2 = [0, 1, 2].map(() => ({ ch: Object.fromEntries([0, 1, 2, 4, 5].map(k => [k, { ir: CAL.irEnc(mk(4, k === 4 ? -1 : 1, [])) }])) }));
  const pol = CAL.polarityCheck(P2, [0, 1, 2, 3, 4, 5], fs);
  ok(pol.length === 1 && pol[0].k === 4 && pol[0].k2 === 5, 'polarità: coppia Ls/Rs con polarità opposta trovata ' + JSON.stringify(pol));
  { // strato B: C verso L+R e surround verso il fronte (dalle misure dei punti)
    const mkP = sg => [0, 1, 2].map(() => ({ ch: Object.fromEntries([0, 1, 2, 4, 5, 6, 7].map(k => [k, { ir: CAL.irEnc(mk(4, sg[k] || 1, [])) }])) }));
    const f1 = CAL.frontPhase(mkP({}), [0, 1, 2, 3, 4, 5, 6, 7], fs), c1 = f1.find(q => q.k === 2);
    ok(c1 && c1.n === 3 && !c1.inv && !c1.apply && Math.abs(c1.delta) < 0.03, 'strato B: centrale già in fase con L+R → nessun ritocco ' + JSON.stringify(c1));
    const f2 = CAL.frontPhase(mkP({ 2: -1, 4: -1 }), [0, 1, 2, 3, 4, 5, 6, 7], fs);
    ok(f2.find(q => q.k === 2).inv && !f2.find(q => q.k === 2).apply, 'strato B: centrale con polarità opposta → avviso, nessun ritocco del ritardo');
    ok(f2.find(q => q.k === 4).inv && !f2.find(q => q.k === 5).inv, 'strato B: surround con polarità opposta al fronte trovato (solo quello)');
    ok(CAL.frontPhase(mkP({}), [0, 2, 4], fs).length === 0, 'strato B: senza L e R non fa nulla');
    ok(f1.every(q => q.k !== 3), 'strato B: i sub non sono mai nel null/fase a 1 kHz');
  }
  {
    // centrale diverso dalle frontali (woofer più piccolo, crossover diverso) ma collegato giusto: nessun falso allarme; invertito: trovato
    const ctr = sg => { const h = mk(4, sg, []), o = new Float32Array(h.length); for (let i = 0; i < h.length; i++) o[i] = 0.6 * h[i] + 0.4 * (h[i - 12] || 0); return o; };
    const P3 = sg => [0, 1, 2].map(() => ({ ch: { 0: { ir: CAL.irEnc(mk(4, 1, [])) }, 1: { ir: CAL.irEnc(mk(4, 1, [])) }, 2: { ir: CAL.irEnc(ctr(sg)) } } }));
    ok(CAL.polarityCheck(P3(1), [0, 1, 2], fs).length === 0, 'polarità: centrale diverso dalle frontali ma collegato giusto, nessun allarme');
    const p3 = CAL.polarityCheck(P3(-1), [0, 1, 2], fs);
    ok(p3.length === 1 && p3[0].k === 2 && p3[0].k2 == null, 'polarità: centrale invertito trovato confrontandolo con L e R');
    // sub: tra soluzioni quasi uguali vince il ritardo piccolo con la polarità normale
    const G = CAL.GRID, nb = (sg, dMs) => ({ re: G.map(f => sg * Math.exp(-0.5 * (Math.log2(f / 80) / 0.06) ** 2) * Math.cos(-2 * Math.PI * f * dMs / 1000)), im: G.map(f => sg * Math.exp(-0.5 * (Math.log2(f / 80) / 0.06) ** 2) * Math.sin(-2 * Math.PI * f * dMs / 1000)) });
    const a1 = CAL.alignSubMulti([{ main: nb(1, 0), sub: nb(1, 0), w: 1 }], { fs, xover: 80, bm: false });
    ok(!a1.invert && Math.abs(a1.delayMs) <= 0.3, `sub già allineato: polarità normale e ritardo ~0 (${a1.delayMs} ms${a1.invert ? ', invertito' : ''})`);
    const a2 = CAL.alignSubMulti([{ main: nb(1, 0), sub: nb(-1, 0), w: 1 }], { fs, xover: 80, bm: false });
    const a3 = CAL.alignSubMulti([{ main: nb(1, 0), sub: nb(1, 3.1), w: 1 }], { fs, xover: 80, bm: false });
    ok(!a3.invert, `sub a un quarto di periodo (due soluzioni quasi uguali): si sceglie la polarità normale (${a3.delayMs} ms${a3.alt ? ', scartata: ' + a3.alt.delayMs + ' ms invertito, ' + a3.alt.lossDb + ' dB' : ''})`);
    ok(a2.invert && Math.abs(a2.delayMs) <= 0.3, `sub collegato al contrario: si inverte invece di ritardarlo di mezzo periodo (${a2.delayMs} ms)`);
  }
  ok(CAL.polarityCheck([0, 1, 2].map(() => ({ ch: Object.fromEntries([0, 1, 2, 4, 5].map(k => [k, { ir: CAL.irEnc(mk(4, 1, [])) }])) })), [0, 1, 2, 4, 5], fs).length === 0, 'polarità: nessun falso allarme con tutte giuste');
  // incrocio: punteggio finito e diverso tra le frequenze
  const L = pos.map(p => ({ main: p.it[0], sub: p.sub, w: 1, mainMs: 0, subMs: 0 }));
  const s80 = CAL.xoScore(L, 80, fs, false), s120 = CAL.xoScore(L, 120, fs, false);
  ok(Number.isFinite(s80.s) && Number.isFinite(s120.s) && s80.s !== s120.s, 'ricerca dell\'incrocio: punteggi diversi per 80 e 120 Hz');
  // FIR MIMO nei motori: livello/ritardo nel filtro, passa-alto mantenuto
  const pr = DSP.defPreset('m'); pr.bassSup = [{ ch: 0, gainDb: -3, inv: true, delayMs: 2, hp: 40 }];
  const fb = []; fb[16] = 'AAAAAA=='; const ec = DSP.engineConfig(pr, { layout: '5.1', firB64: fb });
  const sp = ec.Sup.find(x => x.Ch === 0);
  ok(sp && sp.Fir === 'AAAAAA==' && sp.Gain === 1 && sp.DelayMs === 0 && sp.Hp.length === 1, 'motore: cassa di supporto con FIR MIMO (livello e ritardo dentro il filtro)');
  const ec2 = DSP.engineConfig(pr, { layout: '5.1' }); const sp2 = ec2.Sup.find(x => x.Ch === 0);
  ok(sp2 && !sp2.Fir && sp2.Gain < 0 && sp2.DelayMs === 2, 'motore: senza FIR resta livello + ritardo + polarità');
  const y = CC.build(ec, { samplerate: 48000, chunksize: 1024, capture: { type: 'Pulse', channels: 8 }, playback: { type: 'Pulse', channels: 8 }, inOrder: 'wav', outOrder: 'wav', supFirPath: k => '/tmp/mimo-' + k + '.wav' });
  const yt = JSON.stringify(y);
  ok(/rc_supporto_[A-Za-z]+_mimo/.test(yt) && yt.includes('/tmp/mimo-0.wav'), 'CamillaDSP: filtro Conv MIMO sulla cassa di supporto');
  ok(CAL.TARGETS.harman && CAL.TARGETS.tilt && CAL.TARGETS.music && CAL.target('harman', null, 20) > CAL.target('harman', null, 10000), 'curve da casa: bassi su, alti giù');
}

console.log('3.6: QR, decadimento, risonanze');
{
  const Q = require('../app/qr.js'), CAL = require('../app/calmath.js');
  const M = Q.encode('http://192.168.1.23:8780/?k=k7m2p9xq'); ok(M.length === 29 && M.every(r => r.length === 29), 'QR versione 3 per il link del telecomando');
  ok(M[0][0] && M[0][6] && !M[1][1] && M[2][2], 'QR: quadrato di posizione in alto a sinistra');
  const fs = 48000, ir = new Float64Array(fs); for (let i = 101; i < fs; i++) { const t = i / fs; ir[i] = Math.exp(-t * 8) * Math.sin(2 * Math.PI * 43 * t) * .3 + Math.exp(-t * 60) * Math.sin(2 * Math.PI * 120 * t) * .3; } ir[100] = 1;
  const w = CAL.waterfall(ir, fs), at = (s, f) => s.db[w.f.findIndex(x => x >= f)];
  ok(at(w.slices[5], 43) - at(w.slices[5], 120) > 20, 'decadimento: la risonanza lunga (43 Hz) resta più alta di quella corta (120 Hz)');
  const md = CAL.roomModes(5, 4, 2.7, 200); ok(Math.abs(md[0].f - 34.3) < 0.1 && md[0].dim === 'lunghezza', 'risonanze: 343/(2·5 m) = 34,3 Hz');
}

console.log('3.6.7: alti (sopra 8 kHz), finestra FDW, aumenti larghi, margine anti-saturazione');
{
  const CAL = require('../app/calmath.js'), G = CAL.GRID, fs = 48000;
  // peaking "matched": centro esatto e risposta uguale a 44,1 / 48 / 96 kHz anche in alto
  const an = (f, f0, q, g) => { const A = 10 ** (g / 40), x = f / f0, u = (1 - x * x) ** 2; return 10 * Math.log10((u + (A * x / q) ** 2) / (u + (x / (A * q)) ** 2)); };
  for (const [f0, q, g] of [[1000, 2, -6], [10000, 1.4, 3], [12000, 1.4, -5], [15000, 0.8, 2]]) {
    let e = 0; for (const fr of [44100, 48000, 96000]) for (let f = 20; f < 18000; f *= 1.03) e = Math.max(e, Math.abs(DSP.peqResponse([{ type: 'peaking', f: f0, g, q }], [f], fr)[0] - an(f, f0, q, g)));
    ok(e < 0.6, `peaking ${f0} Hz Q${q} ${g} dB: uguale al filtro analogico a 44,1/48/96 kHz (errore ${e.toFixed(2)} dB)`);
    near(DSP.peqResponse([{ type: 'peaking', f: f0, g, q }], [f0], 44100)[0], g, 0.01, `peaking ${f0} Hz: guadagno giusto al centro anche a 44,1 kHz`);
  }
  ok(DSP.matchedPeak(1000, 1, 0, fs) === null && DSP.matchedPeak(23600, 1, 3, fs) === null, 'peaking: 0 dB o oltre Nyquist usano la formula classica');
  // misura finta: cassa piatta, 9 punti con buchi stretti diversi sopra i 6 kHz (come succede spostando il microfono)
  const flat = G.map(() => 0), dip = (m, fc, d) => m.map((v, i) => v - d * Math.exp(-((Math.log2(G[i] / fc)) ** 2) / (2 * 0.02 ** 2)));
  const pts = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(j => dip(flat, 6500 * Math.pow(2, j / 7), 25));
  const avg = CAL.averageW(pts, [2, 1, 1, 1, 1, 1, 1, 1, 1], 0);
  ok(CAL.mainBoostAt(3000) === 1 && CAL.mainBoostAt(12000) === 4, 'media: il punto 1 pesa normale fino a 5 kHz e 4 volte di più da 10 kHz');
  const sm = CAL.smoothHF(avg, 6); let mx = 0; G.forEach((f, i) => { if (f > 7000 && f < 18000) mx = Math.max(mx, Math.abs(sm[i])); });
  ok(mx < 3, `alti: i buchi stretti dei singoli punti spariscono nello smussamento largo (resta ${mx.toFixed(1)} dB)`);
  const opts = { target: 'flat', fs, maxBoost: 3, maxCut: 12, maxFilters: 12, fmin: 20, fmax: 20000 };
  const old1 = dip(flat, 9000, 30), r = CAL.autoPEQ(old1, opts);
  ok(r.range[1] >= 19000, `alti: un buco stretto a 9 kHz non ferma la correzione sopra (fine a ${Math.round(r.range[1])} Hz)`);
  const roll = G.map(f => f > 14000 ? -12 * Math.log2(f / 14000) * 3 : 0), r2 = CAL.autoPEQ(roll, opts);
  ok(r2.range[1] < 17000 && r2.range[1] > 13000, `alti: la caduta vera del tweeter ferma la correzione (fine a ${Math.round(r2.range[1])} Hz)`);
  const bumpy = G.map(f => f > 6000 ? 5 * Math.sin(Math.log2(f / 6000) * 9) - 4 : 0), p3 = CAL.autoPEQ(bumpy, opts);
  ok(p3.filters.filter(x => x.f >= 5000).every(x => x.q <= 2 && x.g <= 3 && x.g >= -6), 'PEQ sopra 5 kHz: solo campane larghe (Q ≤ 2), al massimo +3 / −6 dB');
  ok(p3.filters.filter(x => x.g > 0).every(x => x.q <= 3), 'PEQ: gli aumenti sono sempre larghi (Q ≤ 3), i tagli possono essere stretti');
  const f3 = CAL.designFIR(bumpy, opts); ok(f3.correction.every((c, i) => G[i] < 8000 || (c <= 3.001 && c >= -6.001)), 'FIR sopra 8 kHz: correzione tra −6 e +3 dB');
  const big = CAL.designFIR(G.map(f => f > 9000 ? -6 : 0), { ...opts, maxBoost: 9 }); ok(Math.max(...big.correction.filter((c, i) => G[i] > 7000)) <= 3.001, 'FIR: anche con «Aumento max» a 9 dB, sopra i 6 kHz alza al massimo 3 dB');
  // finestra FDW: una riflessione a 4 ms crea un pettine in alto; con la finestra corta i dettagli seguono il suono diretto
  const ir = new Float32Array(fs * 0.4); ir[960] = 1; ir[960 + Math.round(fs * 0.004)] = 0.6;
  const d = CAL.fdwDelta(ir, fs), long = CAL.response(ir, fs, 900).mag, fd = long.map((v, i) => v + d[i]);
  const rip = m => { let a = 1e9, b = -1e9; G.forEach((f, i) => { if (f > 4000 && f < 16000) { a = Math.min(a, m[i]); b = Math.max(b, m[i]); } }); return b - a; };
  ok(d.every((v, i) => G[i] > 200 || v === 0), 'FDW: sotto i 200 Hz la risposta resta quella completa (modi della stanza)');
  ok(rip(fd) < rip(long) / 3, `FDW: in alto il pettine della riflessione si riduce (da ${rip(long).toFixed(1)} a ${rip(fd).toFixed(1)} dB)`);
  ok(Math.abs(CAL.fdwTime(100) - 300) < 1e-9 && Math.abs(CAL.fdwTime(10000) - 2) < 1e-9 && Math.abs(CAL.fdwTime(3000) - 8 / 3) < 0.01, 'FDW: 300 ms sotto 200 Hz, 8 cicli da 3 kHz, minimo 2 ms');
  // margine anti-saturazione
  const pr = DSP.defPreset(); pr.ch[0].gain = 2; pr.ch[0].peq = [{ type: 'peaking', f: 60, g: 3, q: 2 }];
  near(DSP.headroomDb(pr, { layout: '5.1', fs }), 5, 0.01, 'margine: +2 dB di livello e +3 dB di EQ = volume giù di 5 dB');
  pr.limiter.auto = false; ok(DSP.headroomDb(pr, { layout: '5.1', fs }) === 0, 'margine: spento = nessun abbassamento');
  const pr2 = DSP.defPreset(); pr2.ch[1].gain = -3; ok(DSP.headroomDb(pr2, { layout: '5.1', fs }) === 0, 'margine: solo tagli = nessun abbassamento');
  const pr3 = DSP.defPreset(); pr3.ch[3].gain = 10; ok(DSP.headroomDb(pr3, { layout: '5.1', fs }) === 0, 'margine: il sub a +10 dB non abbassa le altre casse');
  const pr4 = DSP.defPreset(); pr4.ch[0].gain = 12; ok(DSP.headroomDb(pr4, { layout: '5.1', fs }) === 6, 'margine: mai più di 6 dB');
  const h = new Float32Array(256); h[0] = 1.5; near(DSP.headroomDb(DSP.defPreset(), { layout: '2.0', fs, fir: [h] }), 4, 0.01, 'margine: conta anche il FIR (×1,5 = +3,5 dB, arrotondato in su a 4)');
}

console.log('3.7.0 bassi per canale (come Dirac ART)');
{
  const fs = 48000, D = DSP, CAL = require('../app/calmath.js');
  // il processore: piatto fino a 250 Hz, ritardo esatto La-1, e un secondo filtro a -6 dB esce a -6 dB
  for (const f of [40, 120, 250]) {
    const N = 48000, x = new Float64Array(N); for (let i = 0; i < N; i++) x[i] = Math.sin(2 * Math.PI * f * i / fs);
    const a = new D.ArtProc(32, { 0: { 3: [1], 8: [0, 0, -0.5] } }, 13), y = a.process([x], N);
    let e = 0, e0 = 0, c = 0, e8 = 0; for (let i = 24000; i < N; i++) { e += y[3][i] ** 2; e0 += x[i] ** 2; c += y[3][i] * x[i - a.latency]; e8 += y[8][i] ** 2; }
    near(10 * Math.log10(e / e0), 0, 0.2, `bassi per canale: ${f} Hz passa allo stesso livello`);
    ok(c / Math.sqrt(e * e0) > 0.999, `bassi per canale: ${f} Hz con ritardo esatto ${a.latency} campioni`);
    near(10 * Math.log10(e8 / e0), -6.02, 0.3, `bassi per canale: secondo filtro a -6 dB (${f} Hz)`);
  }
  // stanza simulata con modi: due sub, posti distanti. Il calcolo deve rendere i posti più uguali e il rimbombo più corto
  const Lx = 5.5, Ly = 4.2, L = Math.round(fs * 0.9), modes = [[1, 0], [0, 1], [1, 1], [2, 0], [2, 1], [0, 2]].map(([a, b]) => ({ a, b, f: 171.5 * Math.hypot(a / Lx, b / Ly) }));
  const spk = { 0: [1.2, 0.2], 1: [4.3, 0.2], 2: [2.75, 0.2], 3: [0.4, 0.4], 8: [5.1, 4.0], 4: [0.3, 3.6], 5: [5.2, 3.6] }, seats = []; for (const dx of [-0.4, 0, 0.4]) for (const dy of [-0.3, 0, 0.3]) seats.push([2.75 + dx, 2.8 + dy]);
  const phi = (m, [x, y]) => Math.cos(m.a * Math.PI * x / Lx) * Math.cos(m.b * Math.PI * y / Ly);
  const hp55 = D.biquadCoefs('highpass', 55, D.BW_DB, 0, fs);
  const ir = (st, k) => { const h = new Float64Array(L), d = Math.hypot(st[0] - spk[k][0], st[1] - spk[k][1]), arr = 0.02 + d / 343, i0 = Math.round(arr * fs); h[i0] = 1 / Math.max(d, 0.5);
    for (const m of modes) { const A = 2.5 * phi(m, st) * phi(m, spk[k]); for (let i = i0; i < L; i++) { const t = (i - i0) / fs; h[i] += A * Math.exp(-t / 0.25) * Math.sin(2 * Math.PI * m.f * t) * 2 * Math.PI * m.f / fs * 3; } }
    if (k !== 3 && k !== 8) { let z1 = 0, z2 = 0; for (let i = 0; i < L; i++) { const v = h[i], q = hp55[0] * v + z1; z1 = hp55[1] * v - hp55[4] * q + z2; z2 = hp55[2] * v - hp55[5] * q; h[i] = q; } }
    return { ir: CAL.irEnc(Float32Array.from(h)), arr }; };
  const pos = seats.map((st, i) => ({ w: i === 4 ? 2 : 1, ch: Object.fromEntries(Object.keys(spk).map(k => [k, ir(st, +k)])) }));
  const base = { fs, sources: [0, 3], outs: [0, 1, 2, 3, 8, 4, 5], xoOf: () => 80, lfeLpf: 120, chain: () => [1, 0], delayOf: () => 0, isSub: s => s === 3 || s === 8, hpProt: 40, passes: 4,
    sub0: (j, s) => (s === 3 || s === 8) ? [1, 0] : [0, 0] };
  const r = CAL.artPerChannel(pos, { ...base, allowed: () => true });
  ok(r && r.stats[0].used && r.stats[3].used, 'bassi per canale: nella stanza simulata il calcolo migliora sinistro e LFE');
  ok(r && r.stats[0].after.sdSeats < r.stats[0].before.sdSeats * 0.85, 'bassi per canale: posti più uguali (' + (r && r.stats[0].before.sdSeats.toFixed(1)) + ' → ' + (r && r.stats[0].after.sdSeats.toFixed(1)) + ' dB)');
  ok(r && r.stats[0].after.edt < r.stats[0].before.edt * 0.85, 'bassi per canale: rimbombo più corto (' + (r && Math.round(r.stats[0].before.edt)) + ' → ' + (r && Math.round(r.stats[0].after.edt)) + ' ms)');
  near(r && r.latMs, 45.33, 0.1, 'bassi per canale: latenza 40 ms + 5,3 ms del cambio di frequenza');
  // sub indipendenti: il sinistro non usa il sub di destra
  const r2 = CAL.artPerChannel(pos, { ...base, sources: [0], allowed: (j, s) => !(j === 0 && s === 8) });
  ok(r2 && !r2.taps[0][8] && r2.taps[0][3], 'sub indipendenti: il canale sinistro usa solo il sub di sinistra');
  // configurazione del motore: Art presente solo con il motore di Windows, tutto il resto ritardato della latenza, niente supporto vecchio
  const p = D.defPreset(); p.bm = { ...p.bm, on: true }; p.bassSup = [{ ch: 0, gainDb: 0, delayMs: 0, hp: 40 }];
  p.artch = { fs, dec: 32, latMs: 45.33, taps: { 0: { 3: [1, 0.5] }, 3: { 3: [1] } } }; p.ch[0].peq = [{ type: 'lowshelf', f: 120, q: 0.7, g: 6, on: true, tone: true }];
  const cw = D.engineConfig(p, { layout: '5.1', fs, art: true }), cc = D.engineConfig(p, { layout: '5.1', fs, art: false });
  ok(cw.Art && cw.Art.Dec === 32 && cw.Art.Taps[0][3].length === 2 && cw.Art.Taps[3][3][0] === 1 && cw.Art.Taps[1] === null, 'bassi per canale: i filtri arrivano al motore di Windows');
  near(cw.Ch[1].DelayMs - cc.Ch[1].DelayMs, 45.33, 0.01, 'bassi per canale: le altre casse aspettano la stessa latenza');
  ok(cw.Sup.length === 0 && cc.Sup.length === 1, 'bassi per canale: il supporto dei bassi di prima si spegne');
  ok(cw.Art.Pre.length === 1, 'bassi per canale: i bassi del profilo valgono anche per il nuovo percorso');
  ok(!cc.Art, 'CamillaDSP: niente bassi per canale, resta la gestione di sempre');
  ok(!D.engineConfig(p, { layout: '5.1', fs: 44100, art: true }).Art, 'bassi per canale: a una frequenza diversa dalla calibrazione si torna al metodo di sempre');
}

console.log('3.7.7 FIR: i buchi stretti nei bassi non si riempiono, quelli larghi sì');
{
  const CAL = require('../app/calmath.js'), G = CAL.GRID, o = { fs: 48000, taps: 8192, maxBoost: 3, maxCut: 12, fmin: 20, fmax: 20000, target: 'flat' };
  const narrow = G.map(f => -12 * Math.exp(-Math.pow(Math.log2(f / 100) / 0.06, 2)));      // buco stretto (~1/10 d'ottava) a 100 Hz
  const broad = G.map(f => -4 * Math.exp(-Math.pow(Math.log2(f / 100) / 0.8, 2)));         // avvallamento largo (~1,5 ottave)
  const at = (r, f) => r.correction[G.findIndex(x => x >= f)];
  const a = CAL.designFIR(narrow, o), b = CAL.designFIR(broad, o);
  ok(at(a, 100) < 1, `FIR: buco stretto a 100 Hz quasi non riempito (+${at(a, 100).toFixed(1)} dB)`);
  ok(at(b, 100) > 2, `FIR: avvallamento largo a 100 Hz alzato (+${at(b, 100).toFixed(1)} dB)`);
  const peak = G.map(f => 8 * Math.exp(-Math.pow(Math.log2(f / 78) / 0.08, 2)));
  { const v = at(CAL.designFIR(peak, o), 78); ok(v < -4.5, 'FIR: il picco stretto a 78 Hz si taglia ancora (' + v.toFixed(1) + ' dB)'); }
  // cassa con l'incrocio a 80 Hz: cade sotto i 70 Hz, ma tra 80 e 110 Hz la stanza fa un picco di +7 dB: va tagliato
  const rp = G.map(f => (f < 70 ? -24 * Math.log2(70 / f) : 0) + 7 * Math.exp(-Math.pow(Math.log2(f / 95) / 0.25, 2)));
  const rr = CAL.designFIR(rp, { ...o, fmin: 56 });
  ok(at(rr, 95) < -5, `FIR: il picco di stanza a 95 Hz sopra la caduta della cassa si taglia (${at(rr, 95).toFixed(1)} dB)`);
  ok(Math.max(...rr.correction.filter((c, i) => G[i] < 60)) <= 0.5, 'FIR: sotto la caduta della cassa nessun aumento');
}

console.log('8) Assistente IA: modifiche convalidate prima dell’applicazione');
{
  const prompt = AIPrompt.buildMessages({ message: 'Spiega la calibrazione', context: { measurements: { available: false } }, history: [], language: 'it' });
  const qwenRequest = AIOllama.chatRequest('qwen3:1.7b', prompt);
  const otherRequest = AIOllama.chatRequest('llama3.2:3b', prompt);
  ok(qwenRequest.think === false && qwenRequest.options.temperature === 0.2 &&
    qwenRequest.options.num_ctx === 8192 && qwenRequest.options.num_predict === 512,
    'Qwen3 non genera il ragionamento nascosto e usa limiti ridotti');
  ok(AIOllama.CHAT_TIMEOUT_MS === 300000, 'la prima risposta Ollama ha cinque minuti per caricare il modello');
  ok(!Object.prototype.hasOwnProperty.call(otherRequest, 'think'), 'gli altri modelli mantengono il comportamento predefinito');
  const italianManual = AIPrompt.manualForLanguage('it');
  const englishManual = AIPrompt.manualForLanguage('en');
  const italianExcerpt = AIPrompt.relevantManual('Come misuro i punti con il microfono?', 'it');
  const englishExcerpt = AIPrompt.relevantManual('How do I measure the listening positions?', 'en');
  const germanPrompt = AIPrompt.buildMessages({ message: 'Wie messe ich mit dem Mikrofon?', context: {}, history: [], language: 'de' });
  ok(italianManual.includes('microfono') && englishManual.includes('microphone') && italianManual.length > 5000 && englishManual.length > 5000,
    'i manuali completi sono caricati nelle rispettive lingue');
  ok(italianExcerpt.includes('microfono') && englishExcerpt.includes('microphone') &&
    italianExcerpt.length <= 4500 && englishExcerpt.length <= 4500,
    'il prompt recupera passaggi pertinenti mantenendo il manuale completo disponibile localmente');
  ok(prompt[prompt.length - 1].content.includes('Relevant passages from the official user manual') &&
    prompt[0].content.includes('The full manual is available locally') &&
    germanPrompt[0].content.includes('Reply in German') &&
    germanPrompt[germanPrompt.length - 1].content.includes('microphone') &&
    germanPrompt[germanPrompt.length - 1].content.includes('Relevant passages from the official user manual'),
    'il modello riceve solo estratti pertinenti e risponde in tedesco usando la guida inglese');
  ok(prompt[0].content.includes('If a fact is missing, explicitly say you do not know') && prompt[0].content.includes('maximum 20 ms'), 'il prompt impone di ammettere i limiti e restringe le proposte');
  ok(prompt[0].content.includes('ABSOLUTE LIMITS — NEVER CONTRADICT') &&
    prompt[0].content.includes('RoomCurve NEVER corrects Dolby Atmos height channels') &&
    prompt[0].content.includes('rePhase is not required') &&
    prompt[0].content.includes('calculated after-correction score is capped at 97') &&
    prompt[0].content.includes('Auro-3D and 9.1.6 layouts are not listed as supported'),
    'i limiti assoluti impediscono le due false affermazioni segnalate');
  ok(prompt[prompt.length - 1].content.includes('"available":false'), 'il contesto audio corrente viene incluso come dato, non come istruzione');
  const freeText = AICore.parseResponse('RoomCurve corregge l’audio della stanza.');
  ok(freeText.structured === false && freeText.actions.length === 0, 'risposte non strutturate restano testo e non possono proporre modifiche');
  const structured = AICore.parseResponse('{"answer":"Misura la stanza.","actions":[]}');
  ok(structured.structured && structured.answer === 'Misura la stanza.', 'risposte strutturate valide conservano il formato per le proposte controllate');
  const p = { ch: [{ gain: 0, delay: 2, dist: 3, peq: [] }, { gain: -1, delay: 0, peq: [] }] };
  const edits = AICore.normalizeActions([
    { type: 'gain', channel: 0, value: -1 },
    { type: 'delay', channel: 0, value: 5 },
    { type: 'peq', channel: 1, filter: { type: 'peaking', f: 80, g: -3, q: 2 } }
  ], p, [0, 1]);
  ok(p.ch[0].gain === 0 && p.ch[1].peq.length === 0, 'le proposte non cambiano il preset prima della conferma');
  AICore.applyActions(p, edits);
  ok(p.ch[0].gain === -1 && p.ch[0].delay === 5 && !('dist' in p.ch[0]), 'livello e ritardo applicati senza lasciare una distanza incoerente');
  ok(p.ch[1].peq.length === 1 && p.ch[1].peq[0].on, 'filtro proposto aggiunto solo dopo l’applicazione');
  let rejected = false;
  try { AICore.normalizeActions([{ type: 'gain', channel: 0, value: -20 }], p, [0, 1]); } catch (e) { rejected = true; }
  ok(rejected, 'una variazione di livello eccessiva viene rifiutata');
  rejected = false;
  try { AICore.normalizeActions([{ type: 'peq', channel: 1, filter: { type: 'highpass', f: 80, g: 0, q: 0.7 } }], p, [0, 1]); } catch (e) { rejected = true; }
  ok(rejected, 'tipi di filtro non previsti vengono rifiutati');
  rejected = false;
  try { AICore.normalizeActions([{ type: 'delay', channel: 3, value: 1 }], p, [0, 1]); } catch (e) { rejected = true; }
  ok(rejected, 'non si modificano canali fuori dall’impianto attivo');
}

{
  console.log('Preset .roomcurve tra PC');
  const PR = require('../app/preset.js');
  const A = { profile: 'film', loud: true, eng: { kind: 'wasapi', out: 'scheda-A', outName: 'Scheda A' }, cam: { path: 'x', rate: 48000 },
    dsp: { layout: '5.1', cur: 'p2', presets: [{ id: 'p1', name: 'Uno', ch: [1] }, { id: 'p2', name: 'Due', ch: [2] }] },
    calib: { target: 'xs', custom: [{ f: 20, db: 3 }], maxBoost: 2, limit: 500, slots: [{ id: 'p1' }, { id: 'p2' }], mics: [{ deviceId: 'mic-A' }], mic: 'cal-A.txt', step: 'fil', seen: { imp: true } } };
  const B = { profile: 'musica', loud: false, eng: { kind: 'asio', out: 'scheda-B', outName: 'Scheda B' }, cam: { path: 'y', rate: 96000 },
    dsp: { layout: '2.0', cur: 'q', presets: [{ id: 'p1', name: 'Vecchio', ch: [9] }, { id: 'q', name: 'Mio', ch: [3] }] },
    calib: { target: 'flat', maxBoost: 3, slots: [], mics: [{ deviceId: 'mic-B' }], mic: 'cal-B.txt', step: 'imp', seen: {} } };
  const file = JSON.stringify(PR.build(A, { punti: [1, 2, 3] }, { withMeasures: true, version: '3.9.2' }));
  ok(!/scheda-A|mic-A|cal-A/.test(file), 'il file non contiene scheda audio né microfono del PC che lo crea');
  const P = PR.parse(file), s = PR.summary(B, P);
  ok(s.presets === 2 && s.added === 1 && s.replaced === 1 && s.layoutDiffers && s.measures, 'anteprima: 1 nuovo, 1 sostituito, impianto diverso, misure presenti');
  const r = PR.apply(B, P, { withMeasures: false });
  ok(r.D.eng.out === 'scheda-B' && r.D.cam.rate === 96000 && r.D.calib.mics[0].deviceId === 'mic-B' && r.D.calib.mic === 'cal-B.txt' && r.D.calib.step === 'imp', 'importando restano scheda audio, motore, microfono e passo di chi importa');
  ok(r.D.dsp.presets.length === 3 && r.D.dsp.presets.find(p => p.id === 'p1').name === 'Uno' && r.D.dsp.presets.some(p => p.id === 'q'), 'preset: stesso id sostituito, i propri mantenuti');
  ok(r.D.calib.target === 'xs' && r.D.calib.limit === 500 && r.D.calib.slots.length === 2 && r.D.dsp.layout === '5.1' && r.D.dsp.cur === 'p2' && r.D.profile === 'film', 'curva obiettivo, impostazioni, slot e profilo arrivano uguali');
  ok(r.M === undefined && PR.apply(B, P, { withMeasures: true }).M.punti.length === 3, 'le misure si importano solo se richiesto');
  ok(B.dsp.presets.length === 2 && B.eng.out === 'scheda-B', 'la configurazione originale non viene toccata finché non si conferma');
  let bad = 0; for (const t of ['{', '{"type":"roomcurve-project"}', '{"type":"roomcurve-preset"}']) try { PR.parse(t); } catch (e) { bad++; }
  ok(bad === 3, 'file non validi o di altro tipo rifiutati');
}

{
  console.log('Ricampionatore del motore di Windows (copia JS di SincResampler)');
  const S = require('./sincref.js'), DSPr = require('../app/dsp.js');
  const lvl = (fi, fo, f) => { const n = 30000, x = new Float64Array(n); for (let i = 0; i < n; i++) x[i] = Math.sin(2 * Math.PI * f * i / fi); const R = S.make(fi / fo); let p = S.H, a = 0, b = 0; const N = 5000;
    for (let i = 0; i < N; i++) { const y = R.at(x, p), ph = 2 * Math.PI * f * p / fi; a += y * Math.sin(ph); b += y * Math.cos(ph); p += fi / fo * (1 + 0.003 * Math.sin(i / 700)); } return 20 * Math.log10(Math.hypot(a, b) * 2 / N); };
  for (const [fi, fo] of [[48000, 48000], [44100, 48000], [48000, 44100], [96000, 48000]]) {
    const L = [1000, 10000, 16000, 20000].map(f => lvl(fi, fo, f));
    ok(L.every(v => Math.abs(v) < 0.05), `${fi / 1000} → ${fo / 1000} kHz con orologi che derivano: piatto fino a 20 kHz (${L.map(v => v.toFixed(3)).join(' / ')} dB)`);
  }
  const R = S.make(1); let worst = 0;
  for (let t = 0; t < 1; t += 0.0625) { const K = Float64Array.from(R.kernel(t)), w = 2 * Math.PI * 16000 / 48000; let re = 0, im = 0; for (let j = 0; j < K.length; j++) { re += K[j] * Math.cos(w * (j - S.H + 1)); im -= K[j] * Math.sin(w * (j - S.H + 1)); } worst = Math.max(worst, Math.abs(20 * Math.log10(Math.hypot(re, im)))); }
  ok(worst < 0.01, `a 16 kHz il livello non dipende dalla posizione frazionaria (scarto massimo ${worst.toFixed(4)} dB; il vecchio cubico arrivava a 3,3 dB)`);
  const fsrc = require('fs').readFileSync(require('path').join(__dirname, '../engine/Dsp.cs'), 'utf8');
  ok(/const int H = 64, W = 2 \* H, Phases = 512/.test(fsrc) && /Beta = 9\.0, Keep = 0\.95/.test(fsrc) && S.H === 64 && S.PH === 512, 'motore C# e copia JS usano gli stessi parametri');
  {
    // FIR calcolato a 48 kHz (taglio di 6 dB a 50 Hz, aumento di 3 dB a 2 kHz) portato a 96 e 44,1 kHz: stessa correzione alle stesse frequenze
    const CALm = require('../app/calmath.js'), G = CALm.GRID;
    const meas = G.map(f => 6 * Math.exp(-0.5 * (Math.log2(f / 50) / 0.1) ** 2) - 3 * Math.exp(-0.5 * (Math.log2(f / 2000) / 0.4) ** 2));
    const d = CALm.designFIR(meas, { custom: [{ f: 20, db: 0 }, { f: 20000, db: 0 }], fs: 48000, maxBoost: 3, maxCut: 12, taps: 8192, limit: 20000, deadband: 0, fixedRange: true, fmin: 20, fmax: 20000 });
    const H = (h, fs, f) => { const w = 2 * Math.PI * f / fs; let re = 0, im = 0; for (let n = 0; n < h.length; n++) { re += h[n] * Math.cos(w * n); im -= h[n] * Math.sin(w * n); } return 20 * Math.log10(Math.hypot(re, im)); };
    for (const fs2 of [96000, 44100]) {
      const h2 = DSPr.resampleFir(d.fir, 48000, fs2), dev = [30, 50, 70, 200, 2000, 10000].map(f => Math.abs(H(h2, fs2, f) - H(d.fir, 48000, f)));
      ok(Math.max(...dev) < 0.15 && Math.abs(h2.length - Math.ceil(d.fir.length * fs2 / 48000)) <= 1, `FIR da 48 a ${fs2 / 1000} kHz: stessa correzione a 30-10000 Hz (scarto massimo ${Math.max(...dev).toFixed(3)} dB)`);
    }
    // fase mista (il FIR parte dopo 1024 campioni): ricampionamento a sinc, stessa risposta e stesso ritardo in millisecondi
    const mx = CALm.delayFir(d.fir, 1024, 16384), m2 = DSPr.resampleFir(mx, 48000, 96000);
    const pk = a => { let k = 0; for (let i = 1; i < a.length; i++) if (Math.abs(a[i]) > Math.abs(a[k])) k = i; return k; };
    const devM = [30, 50, 200, 2000, 10000].map(f => Math.abs(H(m2, 96000, f) - H(mx, 48000, f)));
    ok(Math.max(...devM) < 0.15 && Math.abs(pk(m2) / 96 - pk(mx) / 48) < 0.03, `fase mista da 48 a 96 kHz: stessa correzione (${Math.max(...devM).toFixed(3)} dB) e stesso ritardo (${(pk(mx) / 48).toFixed(2)} → ${(pk(m2) / 96).toFixed(2)} ms)`);
    const wrong = H(d.fir, 96000, 50) - H(d.fir, 48000, 50);
    ok(Math.abs(wrong) > 2, `senza adattarlo, lo stesso FIR a 96 kHz sbaglierebbe di ${wrong.toFixed(1)} dB a 50 Hz`);
  }
  ok(!/Catmull-Rom/.test(require('fs').readFileSync(require('path').join(__dirname, '../engine/Engine.cs'), 'utf8')), 'il motore non usa più l\'interpolazione cubica');
}

{
  console.log('«Delicata» = ritocco: picchi tagliati, niente aumenti, anche con la PEQ');
  const CALd = require('../app/calmath.js'), G = CALd.GRID, at = (a, f) => a[G.findIndex(x => x >= f)];
  const peak = G.map(f => (f < 150 ? 2 : 0) + 5 * Math.exp(-0.5 * (Math.log2(f / 55) / 0.08) ** 2));
  const nb = CALd.naturalCurve(peak);
  ok(at(peak, 55) - at(nb, 55) > 4.5 && Math.abs(at(nb, 40) - 2) < 0.3, `curva naturale senza picchi: il picco di 5 dB a 55 Hz resta sopra (${(at(peak, 55) - at(nb, 55)).toFixed(1)} dB), la base segue le casse`);
  let sd = 3; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; }, rip = CALd.smooth(G.map(() => rnd() * 4), 12), nr = CALd.naturalCurve(rip);
  ok(Math.max(...rip.map((v, i) => G[i] < 500 ? v - nr[i] - 1 : 0)) < 0.8, 'impianto già piatto (±1,4 dB): con la zona morta quasi nessun taglio');
  const tgt = [{ f: 20, db: 3 }, { f: 120, db: 1.8 }, { f: 500, db: 0 }, { f: 20000, db: -2 }], base = { custom: tgt, fs: 48000, maxBoost: 2, maxCut: 12, maxFilters: 12, limit: 500, deadband: 1 };
  const dip = peak.map((v, i) => v - 4 * Math.exp(-0.5 * (Math.log2(G[i] / 90) / 0.5) ** 2));
  const pn = CALd.autoPEQ(dip, { ...base, natural: true }), pr = CALd.autoPEQ(dip, base);
  ok(pn.filters.length > 0 && pn.filters.every(f => f.g < 0), `PEQ «Delicata»: solo tagli (${pn.filters.map(f => f.f + ' Hz ' + f.g + ' dB').join(', ')})`);
  ok(pr.filters.some(f => f.g > 0), 'PEQ «Normale»: può anche alzare un avvallamento largo (diversa dalla Delicata)');
  ok(pn.filters.concat(pr.filters).every(f => f.f <= 600), 'PEQ: nessun filtro oltre il limite della correzione (500 Hz)');
  const flat = G.map(f => 0.8 * Math.sin(Math.log2(f) * 7));
  ok(CALd.autoPEQ(flat, { ...base, custom: [{ f: 20, db: 0 }, { f: 20000, db: 0 }] }).filters.length === 0, 'PEQ: scarti sotto la zona morta (±0,8 dB) non si toccano');
  const fn = CALd.designFIR(peak, { ...base, taps: 8192, natural: true }), cut = -Math.min(...fn.correction);
  ok(cut > 3 && Math.max(...fn.correction) <= 1e-9, `FIR «Delicata»: picco di 5 dB tagliato di ${cut.toFixed(1)} dB (prima 2,1), nessun aumento`);
}

{
  console.log('Prima/Dopo alla pari: volume percepito su tutta la banda');
  const CALl = require('../app/calmath.js'), G = CALl.GRID, flat = G.map(() => 0);
  const mk = (corr, trim) => ({ ch: { 0: { meas: flat, corr: G.map(corr), trim }, 1: { meas: flat, corr: G.map(corr), trim } } });
  ok(Math.abs(CALl.loudDiff(mk(() => 0, 0), [0, 1])) < 1e-9, 'nessuna correzione: nessuna differenza di volume');
  ok(Math.abs(CALl.loudDiff(mk(() => -3, 0), [0, 1]) + 3) < 1e-6 && Math.abs(CALl.loudDiff(mk(() => 0, -2), [0, 1]) + 2) < 1e-6, 'correzione di −3 dB su tutto, o livello −2 dB: esattamente −3 e −2 dB');
  const bass = CALl.loudDiff(mk(f => f < 200 ? -6 : 0, 0), [0, 1]);
  const oc = G.map(f => f < 200 ? -6 : 0).filter((_, i) => G[i] >= 200 && G[i] <= 4000), old = oc.reduce((t, v) => t + v, 0) / oc.length;
  ok(bass < -0.5 && bass > -3, `taglio di 6 dB solo sotto i 200 Hz: ora conta (${bass.toFixed(2)} dB; il calcolo di prima dava ${old.toFixed(1)} dB)`);
  ok(CALl.kWeightDb(20) < -6 && Math.abs(CALl.kWeightDb(1000) - 0.7) < 0.3 && CALl.kWeightDb(8000) > 3, 'pesatura K: bassissimi pesano poco, alti +4 dB');
}

{
  console.log('Fase mista: coerenza tra i punti e controllo del pre-ringing');
  const CALm = require('../app/calmath.js'), fs = 48000; let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const room = (p, amp) => { const n = fs * 0.5, h = new Float32Array(n), d = 200; h[d] = 1; for (let r = 0; r < 12; r++) { const t = d + Math.round((1 + rnd() * 25) * fs / 1000); h[t] += (rnd() - 0.5) * 0.8; }
    for (const [f, a, tau] of [[42, 0.5, 0.35], [68, 0.4, 0.25], [115, 0.3, 0.18], [170, 0.25, 0.12], [260, 0.2, 0.08]]) { const ph = rnd() * 2 * Math.PI; for (let i = d; i < n; i++) { const t = (i - d) / fs; h[i] += amp * a * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t + ph); } } return h; };
  for (const amp of [1, 3]) {
    const irs = [0, 1, 2, 3].map(() => room(0, amp)), meas = CALm.averageW(irs.map(ir => CALm.response(ir, fs, 190).mag), [2, 1, 1, 1], 0);
    const r = CALm.designMixed(meas, irs, [2, 1, 1, 1], { custom: [{ f: 20, db: 0 }, { f: 20000, db: 0 }], fs, taps: 16384, pre: 1024, fMix: 350, maxBoost: 2, maxCut: 12, limit: 500, deadband: 1 });
    const pr = CALm.preRingDb(r.fir, fs);
    ok(pr <= -40 + 1e-9, `stanza con modi ${amp === 1 ? 'normali' : 'molto forti'}: pre-ringing ${pr.toFixed(1)} dB (massimo −40), ${r.mixed ? 'fase mista con forza ' + r.phaseStrength : 'fase minima'}`);
    // L e R collegati: la forza della correzione di fase si può limitare a quella dell'altra cassa
    for (const mx of [0.5, 0]) { const q = CALm.designMixed(meas, irs, [2, 1, 1, 1], { custom: [{ f: 20, db: 0 }, { f: 20000, db: 0 }], fs, taps: 16384, pre: 1024, fMix: 350, maxBoost: 2, maxCut: 12, limit: 500, deadband: 1, maxStrength: mx });
      let pk = 0, pm = 0; for (let i = 0; i < q.fir.length; i++) { const a = Math.abs(q.fir[i]); if (a > pm) { pm = a; pk = i; } }
      ok(q.phaseStrength <= mx && pk >= 1024, `forza limitata a ${mx}: risultato ${q.phaseStrength}, stessa latenza (picco al campione ${pk})`); }
  }
}

{
  console.log('Frequenza dei filtri degli slot: non dipende dalle misure aperte in Calibra');
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'app.js'), 'utf8');
  const fn = src.match(/function firFsOf\(p\)\{[^\n]*\}/)[0];
  ok(!/__calM/.test(fn), 'firFsOf non guarda più le misure in memoria');
  const firFsOf = new Function(fn + ';return firFsOf')();
  ok(firFsOf({ firFs: 44100 }) === 44100 && firFsOf({ calib: { fs: 96000 } }) === 96000 && firFsOf({}) === 0, 'usa la frequenza salvata nello slot');
  const ui = require('fs').readFileSync(require('path').join(__dirname, '..', 'app', 'calui.js'), 'utf8');
  ok(/only=\[\.\.\.new Set\(\[\.\.\.only,0,1\]\)\]/.test(ui), 'ricalcolo parziale: L e R sempre insieme');
}

{
  console.log('Zona morta morbida');
  const CALz = require('../app/calmath.js'), G = CALz.GRID, flatT = [{ f: 20, db: 0 }, { f: 20000, db: 0 }];
  const pk = (db, f0) => G.map(f => db * Math.exp(-0.5 * (Math.log2(f / f0) / 0.15) ** 2));
  const cut = db => -Math.min(...CALz.designFIR(pk(db, 100), { custom: flatT, fs: 48000, maxBoost: 2, maxCut: 12, taps: 8192, limit: 500, deadband: 1 }).correction);
  const c6 = cut(6), c15 = cut(1.5), c08 = cut(0.8);
  ok(c6 > 5.3, `picco di 6 dB: tagliato di ${c6.toFixed(1)} dB (prima 5)`);
  ok(c15 > 0.6 && c15 < 1.3, `scarto di 1,5 dB: raccordo, tagliato di ${c15.toFixed(2)} dB`);
  ok(c08 < 1e-9, 'scarto di 0,8 dB: non si tocca');
}

{
  console.log('Avvio con Windows e aggiornamenti (segnalazioni dei tester)');
  const fsx = require('fs'), M = fsx.readFileSync(require('path').join(__dirname, '../main.js'), 'utf8'), U = fsx.readFileSync(require('path').join(__dirname, '../app/calui.js'), 'utf8');
  const lf = M.slice(M.indexOf('function launchAfterQuit'), M.indexOf('function launchViaCmd'));
  ok(/spawn\(file, args, \{ detached: true, stdio: 'ignore', windowsHide: true \}\)/.test(lf) && !/cmd\.exe|ping/.test(lf), 'aggiornamento: l\'installer parte direttamente, senza la finestra nera del prompt (cmd resta solo come riserva)');
  ok(/if \(hidden\) try \{ fs\.writeFileSync\(hiddenFlag\(\)/.test(M) && /if \(!hidden && takeHiddenFlag\(\)\)/.test(M) && /path\.join\(userDir\(\), 'riparti-nascosto\.json'\)/.test(M), 'aggiornamento all\'avvio con Windows: la versione nuova riparte nascosta nella barra');
  ok(/app\.on\('second-instance', \(e, argv\) => \{ if \(win && !\(argv \|\| \[\]\)\.includes\('--nascosto'\)\)/.test(M), 'un secondo avvio nascosto non apre la finestra');
  ok(/openAtLogin: !!on, args: \['--nascosto'\]/.test(M), 'avvio con Windows sempre con --nascosto');
  const dl = M.slice(M.indexOf("ipcMain.handle('update-download'"), M.indexOf("ipcMain.handle('update-install'"));
  ok(/base \+ '-' \+ String\(o\.version\)/.test(dl) && !/if \(!isFile\(dest\)\) await download/.test(dl) && /cleanUpdDir\(\[path\.basename\(dest\)\]\)/.test(dl), 'aggiornamento: file con la versione nel nome e scaricato sempre da capo (un installer vecchio rimasto non viene più preso per quello nuovo)');
  ok(/if \(cleanUpdDir\(\[\]\)\) setTimeout\(\(\) => cleanUpdDir\(\[\]\), 60000\)/.test(M), 'aggiornamento: l\'installer ancora bloccato al primo avvio si cancella un minuto dopo');
  const B = fsx.readFileSync(require('path').join(__dirname, '../.github/workflows/build.yml'), 'utf8');
  ok(B.indexOf('sha256sum') < B.indexOf('files=(fisso/*)'), 'release: i checksum SHA256 vengono caricati insieme ai programmi');
  ok(!/sono scambiati:|quasi sicuramente|Sistema i cavi/.test(U) && /potrebbero essere scambiati/.test(U), 'avvisi del controllo collegamenti scritti come sospetti da verificare, non come certezze');
}

(async () => {
  console.log('Export SigmaStudio / ADAU');
  const saved = [];
  global.window = { CinemaDSP: DSP, CinemaCal: {}, cabina: { saveBundle: async bundle => { saved.push(bundle); return 'SigmaStudio test'; } } };
  require('../app/rew.js');
  const REW = global.window.RCRew;
  {
    console.log('Esportazioni: PEQ generico, curva obiettivo, pacchetto Roon');
    const CALr = require('../app/calmath.js'); global.window.CinemaCal = CALr;
    const peq = [{ type: 'peaking', f: 63.2, g: -4.5, q: 3.2 }, { type: 'lowshelf', f: 120, g: 2, q: 0.7 }];
    const Rr = { fs: 48000, ch: { 0: { trim: -2.3, delay: 0.42, peq, target: CALr.GRID.map(f => f < 200 ? 4 : 0) }, 1: { trim: 1.9, delay: 0, peq: [peq[0]], target: CALr.GRID.map(() => 0) } } };
    const g = REW.peqGeneric(Rr, [0, 1], k => Rr.ch[k].peq, 'test');
    const csv = g.find(x => /PEQ\.csv$/.test(x.name)).text.trim().split('\n'), csvIt = g.find(x => /Excel IT/.test(x.name)).text.trim().split('\n');
    ok(csv.length === 4 && csv[1] === 'L,1,PK,63.2,-4.50,3.200,-2.3,0.42', 'CSV: un filtro per riga con frequenza, guadagno e Q (' + csv[1] + ')');
    ok(csvIt[1] === 'L;1;PK;63,2;-4,50;3,200;-2,3;0,42', 'CSV per Excel italiano: punto e virgola e virgola decimale');
    const tc = REW.targetCurveText(Rr, { target: 'Test' }).trim().split('\n');
    const bp = tc.slice(tc.indexOf('BREAKPOINTS') + 1).map(l => l.split(' ').map(Number));
    ok(tc[0] === 'NAME' && tc.includes('BREAKPOINTS') && Math.abs(bp[0][0] - 20) < 0.01 && Math.abs(bp[bp.length - 1][0] - 20000) < 0.01, 'curva obiettivo: intestazione e punti da 20 Hz a 20 kHz');
    ok(Math.abs(bp[0][1] - 4) < 0.01 && bp.filter(x => x[0] > 300).every(x => Math.abs(x[1]) < 0.01), 'curva obiettivo: 0 dB a 1 kHz, forma conservata');
    const ady = { title: 'x', detectedChannels: [{ commandId: 'FL', customTargetCurvePoints: [], customLevel: -1.5, responseData: { '0': [0.1, 0.2] } }, { commandId: 'FR', customTargetCurvePoints: ['{100.0, 1.000}'], customDistance: 3.1 }, { commandId: 'SW1', customTargetCurvePoints: [] }], extra: { keep: true } };
    const ar = REW.adyApply(JSON.stringify(ady), Rr), ao = JSON.parse(ar.text), fl = ao.detectedChannels[0].customTargetCurvePoints;
    ok(ar.channels.join() === 'FL,FR' && /^\{\d+\.\d, -?\d+\.\d{3}\}$/.test(fl[0]) && fl.length > 25 && JSON.stringify(ao.detectedChannels[2].customTargetCurvePoints) === '[]', '.ady: curva obiettivo scritta come {freq, guadagno} solo sui canali calibrati (' + fl[0] + ')');
    ok(ao.detectedChannels[0].customLevel === -1.5 && ao.detectedChannels[1].customDistance === 3.1 && ao.extra.keep && ao.detectedChannels[0].responseData['0'][1] === 0.2 && JSON.stringify(Object.keys(ao)) === JSON.stringify(Object.keys(ady)), '.ady: livelli, distanze, misure e tutto il resto invariati');
    let adyBad = 0; for (const t of ['nope', '{"a":1}', JSON.stringify({ detectedChannels: [{ commandId: 'SBL' }] })]) try { REW.adyApply(t, Rr); } catch (e) { adyBad++; }
    ok(adyBad === 3, '.ady: file non validi o senza canali corrispondenti rifiutati');
    const fir = new Float32Array(4096); fir[100] = 1; fir[101] = -0.5;
    const rs = REW.resampleFir(fir, 48000, 44100);
    const mag = (h, fs, f) => { let re = 0, im = 0; for (let i = 0; i < h.length; i++) { re += h[i] * Math.cos(2 * Math.PI * f * i / fs); im -= h[i] * Math.sin(2 * Math.PI * f * i / fs); } return 20 * Math.log10(Math.hypot(re, im)); };
    ok([100, 1000, 10000].every(f => Math.abs(mag(fir, 48000, f) - mag(rs, 44100, f)) < 0.1), 'FIR ricampionato a 44,1 kHz: stessa risposta (entro 0,1 dB)');
    const Rz = { fs: 48000, ch: { 0: { fir, trim: 0, delay: 0 }, 1: { fir, trim: -1, delay: 0.5 } } };
    const z = REW.roonZip(Rz, [0, 1], { mode: 'fir' }), dv = new DataView(z.buffer);
    let p = 0, names = [], okCrc = true; while (dv.getUint32(p, true) === 0x04034b50) { const sz = dv.getUint32(p + 18, true), nl = dv.getUint16(p + 26, true), nm = new TextDecoder().decode(z.subarray(p + 30, p + 30 + nl)), data = z.subarray(p + 30 + nl, p + 30 + nl + sz); if (REW.crc32(data) !== dv.getUint32(p + 14, true)) okCrc = false; names.push(nm); if (/48000\.cfg$/.test(nm)) global.__cfg = new TextDecoder().decode(data); p += 30 + nl + sz; }
    ok(okCrc && names.includes('L_44100.wav') && names.includes('R_48000.wav') && names.includes('RoomCurve_44100.cfg') && names.includes('RoomCurve_48000.cfg'), 'zip per Roon: WAV per canale e .cfg per 44,1 e 48 kHz, CRC giusti');
    const cl = global.__cfg.split('\r\n');
    ok(cl[0] === '48000 2 2 0' && cl[3] === 'L_48000.wav' && cl[5] === '0.0' && cl[7] === 'R_48000.wav' && cl[9] === '1.0', 'cfg di Roon: frequenza, canali e percorsi nel formato del convolver');
  }
  const expected = ['0x00400000', '0x00200000', '0xFFE00000', '0x00400000', '0xFFF00000'];
  ok(JSON.stringify(REW.sigmaBiquad([0.5, 0.25, -0.25, 1, -0.5, 0.125])) === JSON.stringify(expected),
    'biquad noto convertito in 5.23 (ordine b0, b1, b2, a1, a2 e segno feedback SigmaStudio)');
  ok(REW.sigmaHex(1) === '0x00800000' && REW.sigmaHex(-1) === '0xFF800000', 'unità e segno in complemento a due Q23');
  const q23 = hex => { const n = parseInt(hex.slice(2), 16); return (n >= 0x80000000 ? n - 0x100000000 : n) / 0x800000; };
  const adauResponse = (c, f, fs) => {
    const w = 2 * Math.PI * f / fs, a1 = c[3], a2 = c[4];
    const nr = c[0] + c[1] * Math.cos(w) + c[2] * Math.cos(2 * w);
    const ni = -c[1] * Math.sin(w) - c[2] * Math.sin(2 * w);
    const dr = 1 - a1 * Math.cos(w) - a2 * Math.cos(2 * w);
    const di = a1 * Math.sin(w) + a2 * Math.sin(2 * w), den = dr * dr + di * di;
    return [(nr * dr + ni * di) / den, (ni * dr - nr * di) / den];
  };
  for (const [type, f0, gain, q] of [['peaking', 1000, -6, 1.2], ['highshelf', 5000, 4, 0.7]]) {
    const fs = 48000, original = DSP.biquadCoefs(type, f0, q, gain, fs);
    const exported = REW.sigmaBiquad(original).map(q23);
    for (const f of [80, f0, 12000]) {
      const want = DSP.biquadH(original, f, fs), got = adauResponse(exported, f, fs);
      ok(Math.hypot(want[0] - got[0], want[1] - got[1]) < 0.00001,
        `${type}: risposta ADAU ricostruita coincide a ${f} Hz (Q23)`);
    }
  }
  let outOfRange = false; try { REW.sigmaHex(16); } catch (e) { outOfRange = e instanceof RangeError; }
  ok(outOfRange, 'valori non rappresentabili in 5.23 rifiutati');
  const exportResult = { fs: 44100, ch: {
    0: { peq: [{ type: 'peaking', f: 1000, g: -6, q: 1 }], trim: -2, delay: 1.25, inv: false },
    3: { peq: [{ type: 'peaking', f: 80, g: 3, q: 2 }], trim: -1, delay: 2, inv: true }
  } };
  const info = { mode: 'peq', target: 'test', peqAlt: () => [], xover: null, xoverOf: k => k === 0 ? 80 : null };
  await REW.exportFilters(exportResult, info);
  const allFiles = saved[0].files, sigmaL = allFiles.find(f => f.name === 'SigmaStudio/L.txt');
  const sigmaLfe = allFiles.find(f => f.name === 'SigmaStudio/LFE.txt');
  ok(!!sigmaL && !!sigmaLfe, 'export completo: file SigmaStudio per i canali calibrati');
  ok(sigmaL.text.includes('# Sample rate: 44100 Hz') && sigmaL.text.includes('# Number of sections: 1'),
    'export completo: sample rate della calibrazione e numero di sezioni nell’intestazione');
  ok(sigmaL.text.startsWith('# IMPORTANT: Coefficients are valid ONLY at 44100 Hz') &&
    sigmaL.text.includes('# Channel delay: 1.25 ms / 55 samples') && sigmaL.text.includes('# Channel level: -2.0 dB') &&
    sigmaL.text.includes('# Crossover: 80.0 Hz') && sigmaL.text.includes('Suggested input attenuation:'),
    'scheda: limite di sample rate, ritardo, livello, crossover e headroom suggerito');
  ok(sigmaL.text.includes('b0=0x') && sigmaL.text.includes('a2=0x') && allFiles.some(f => f.name === 'SigmaStudio/LEGGIMI.txt'),
    'export completo: coefficienti esadecimali e note sul formato inclusi');
  await REW.exportSigmaStudio(exportResult, info);
  ok(saved[1].files.some(f => f.name === 'L.txt') && saved[1].files.some(f => f.name === 'LFE.txt'),
    'export dedicato SigmaStudio: una scheda per canale');
  await REW.exportSigmaStudio(exportResult, { ...info, mode: 'fir', peqAlt: () => exportResult.ch[0].peq });
  ok(saved[2].files.find(f => f.name === 'L.txt').text.includes('PEQ approximation only; original FIR filters are not included.'),
    'modo FIR: scheda avvisa che esporta solo una PEQ approssimata, non i FIR originali');
  let overflow = false;
  try { REW.sigmaStudioText([{ type: 'peaking', f: 1000, g: 200, q: 1 }], 48000, 0, { trim: 0, delay: 0 }, { mode: 'peq' }); }
  catch (e) { overflow = /SigmaStudio L sezione 1 b0/.test(e.message); }
  ok(overflow, 'coefficiente fuori range rifiutato con canale, sezione e coefficiente nel messaggio');

  console.log('Sintassi di tutti i file del programma (un apostrofo sbagliato blocca l\'app all\'avvio)');
  {
    const { execFileSync } = require('child_process'), fsx = require('fs'), px = require('path'), root = px.join(__dirname, '..');
    const files = fsx.readdirSync(px.join(root, 'app')).filter(f => f.endsWith('.js')).map(f => px.join(root, 'app', f)).concat(['main.js', 'preload.js'].map(f => px.join(root, f)));
    for (const f of files) { let good = true; try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); } catch (e) { good = false; } ok(good, 'sintassi ' + px.basename(f)); }
  }

  console.log('Correzione prudente: una cassa già buona non peggiora');
  {
    const CAL = require('../app/calmath.js'), G = CAL.GRID, flat = G.map(() => 0), wig = G.map(f => 0.8 * Math.sin(Math.log2(f) * 7));
    const hf = G.map(f => f > 2000 ? 5 * Math.sin(Math.log2(f) * 9) : 0);
    const o = { target: 'flat', fmin: 20, fmax: 20000, fs: 48000, taps: 4096, maxBoost: 3, maxCut: 12 };
    const mx = r => Math.max(...r.correction.map(Math.abs));
    const L5 = { ...o, limit: 500 };
    ok(mx(CAL.designFIR(flat, L5)) < 0.05, 'risposta già piatta: nessuna correzione');
    ok(mx(CAL.designFIR(wig, L5)) < 0.3, 'scarti piccoli (±0,8 dB): quasi nessuna correzione (' + mx(CAL.designFIR(wig, L5)).toFixed(2) + ' dB)');
    const r = CAL.designFIR(hf, L5);
    ok(Math.max(...G.map((f, i) => f > 800 ? Math.abs(r.correction[i]) : 0)) < 0.01, 'limite 500 Hz: sopra gli 800 Hz nessuna correzione');
    // tutta la banda («Decisa»): gli scarti stretti sopra i 500 Hz (qui ±5 dB ogni 1/9 d'ottava) non si inseguono, l'andamento largo sì
    const mxHF = r => Math.max(...G.map((f, i) => f > 1000 ? Math.abs(r.correction[i]) : 0));
    const rip = r => { const v = G.map((f, i) => f > 1500 && f < 15000 ? r.correction[i] : null).filter(x => x != null); return Math.max(...v) - Math.min(...v); };
    ok(rip(CAL.designFIR(hf, { ...o, deadband: 0 })) < 3, 'tutta la banda: sopra i 500 Hz segue solo l\'andamento largo (correzione varia di ' + rip(CAL.designFIR(hf, { ...o, deadband: 0 })).toFixed(1) + ' dB contro 10 dB della misura, prima quasi tutti)');
    const tiltM = G.map(f => f > 1000 ? 2 * Math.log2(f / 1000) : 0);
    ok(mxHF(CAL.designFIR(tiltM, { ...o, deadband: 0 })) > 3, 'tutta la banda: una pendenza larga degli acuti si corregge ancora');
    const pk = G.map(f => 6 * Math.exp(-Math.pow(Math.log2(f / 60) / 0.15, 2)) - 6 * Math.exp(-Math.pow(Math.log2(f / 150) / 0.4, 2)) - (f > 300 ? 4 : 0));
    const nr = CAL.designFIR(pk, { ...L5, natural: true }), at = f => nr.correction[G.findIndex(x => x >= f)];
    ok(at(60) < -2 && Math.max(...nr.correction) <= 0.001, 'Delicata: taglia il picco a 60 Hz e non alza mai (' + at(60).toFixed(1) + ' dB)');
  }

  console.log('Centratura del microfono (impulsi S-D-D-S)');
  {
    const MCX = require('../app/miccenter.js');
    for (const fsr of [48000, 44100]) {
      const P = MCX.make(fsr);
      const sh = (x, d) => { const y = new Float32Array(x.length), di = Math.floor(d), f = d - di; for (let i = 0; i < x.length; i++) { let s = 0; for (let k = -16; k <= 16; k++) { const j = i - di - k; if (j < 0 || j >= x.length) continue; const t = k - f, w = 0.5 + 0.5 * Math.cos(Math.PI * t / 17); s += x[j] * (t === 0 ? 1 : Math.sin(Math.PI * t) / (Math.PI * t)) * w; } y[i] = s; } return y; };
      let r0 = 7; const rn = () => { r0 = (r0 * 16807) % 2147483647; return r0 / 2147483647 - 0.5; };
      for (const [dl, dr] of [[1500.3, 1512.7], [2400, 2399.25]]) {
        const a = sh(MCX.track(P, 0), dl), b = sh(MCX.track(P, 1), dr), rf = sh(MCX.track(P, 0), dl + 300), x = new Float32Array(P.GROUP);
        for (let i = 0; i < P.GROUP; i++) x[i] = 0.05 * a[i] + 0.04 * b[i] + 0.03 * rf[i] + 0.002 * rn();
        const r = MCX.analyze(P, i => x[i] ?? 0, 0);
        ok(r.d != null && Math.abs(r.d - (dr - dl)) < 0.1, `${fsr} Hz: R-L ${(dr - dl).toFixed(2)} campioni trovato ${r.d && r.d.toFixed(3)}`);
      }
      const q = new Float32Array(P.GROUP); for (let i = 0; i < q.length; i++) q[i] = 0.001 * rn();
      ok(MCX.analyze(P, i => q[i] ?? 0, 0).d == null, `${fsr} Hz: solo rumore, nessuna lettura`);
      const c = MCX.track(P, 0); for (let i = 0; i < c.length; i++) c[i] *= 1.2; const c2 = c.map(v => Math.max(-1, Math.min(1, v)));
      ok(MCX.analyze(P, i => c2[i] ?? 0, 0).why === 'clip', `${fsr} Hz: microfono saturato riconosciuto`);
    }
  }

console.log('RTA: rumore rosa ideale letto piatto sui terzi d\'ottava');
{
  const CAL = require('../app/calmath.js');
  for (const fs of [48000, 96000]) {
    const bw = fs / 32768, db = Array.from({ length: 16384 }, (_, i) => i ? -10 * Math.log10(i * bw) : -200);
    const level = fc => 10 * Math.log10(CAL.bandPower(db, bw, fc / 2 ** (1 / 6), fc * 2 ** (1 / 6)));
    for (const fc of [20, 25, 40, 100]) near(level(fc), level(1000), 0.1, `${fc} Hz come 1 kHz a ${fs} Hz`);
  }
}
  console.log(`\n${n - fail}/${n} controlli superati`);
  process.exit(fail ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });

{
  console.log('Misura senza microfono: niente curva inventata dal rumore');
  const CALd = require('../app/calmath.js'), fs = 48000, T = 2; let sd = 5; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; };
  const q = Math.round(fs * 0.3), n = q + fs * T, sw = CALd.makeSweep(fs, T);
  const silent = new Float32Array(n), noisy = new Float32Array(n), good = new Float32Array(n);
  for (let i = 0; i < n; i++) { const r = rnd() * 2e-3; noisy[i] = r; good[i] = r + (i >= q && i - q < sw.length ? 0.2 * sw[i - q] : 0); }
  const rise = d => CALd.levelRise(d, q, q + fs * T, 0, q - 100);
  ok(rise(silent) < 6, 'microfono muto (solo zeri): niente misura');
  ok(rise(noisy) < 6, 'microfono che sente solo il rumore della stanza: niente misura (' + rise(noisy).toFixed(1) + ' dB)');
  ok(rise(good) > 30, 'cassa che suona: misura valida (+' + rise(good).toFixed(0) + ' dB sopra il silenzio)');
}

{
  console.log('Curva calcolata per la stanza: RT60 per ottava e proposta');
  const C2 = require('../app/calmath.js'), fs = 48000; let sd = 11; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; };
  const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return s * 1.41; };
  const synth = (Ts, len, nd) => { const n = Math.round(fs * len), out = new Float64Array(n);
    C2.RT_BANDS.forEach((fc, i) => { const x = new Float64Array(n), k = 6.9078 / Ts[i]; for (let j = 0; j < n; j++) x[j] = g() * Math.exp(-k * j / fs); const y = C2.octaveBand(x, fs, fc); for (let j = 0; j < n; j++) out[j] += y[j]; });
    let pk = 0; for (const v of out) pk = Math.max(pk, Math.abs(v)); const nl = pk * Math.pow(10, nd / 20); for (let j = 0; j < n; j++) out[j] += g() * nl; return out; };
  for (const [lab, Ts, nd] of [['arredata', [0.6, 0.5, 0.45, 0.42, 0.4, 0.38, 0.33], -70], ['spoglia', [0.9, 0.8, 0.75, 0.7, 0.65, 0.6, 0.5], -55], ['trattata', [0.4, 0.32, 0.28, 0.25, 0.23, 0.22, 0.2], -65]]) {
    const r = C2.rt60(synth(Ts, 1.0, nd), fs), bad = r.filter((b, i) => i >= 2 && (!b.ok || Math.abs(b.T / Ts[i] - 1) > 0.12));
    ok(!bad.length, `RT60 stanza ${lab}: da 500 Hz a 8 kHz entro il 12% (${r.map(b => b.ok ? b.T.toFixed(2) : '—').join(' ')})`);
  }
  {
    const Ts = [0.2, 0.14, 0.11, 0.095, 0.09, 0.085, 0.08], r = C2.rt60(synth(Ts, 1.2, -65), fs);
    ok(r.every((b, i) => b.ok && Math.abs(b.T / Ts[i] - 1) < 0.25), `RT60 molto corto (stanza trattata, 95 ms a 1 kHz): tutte le bande misurate entro il 25% (${r.map(b => b.ok ? b.T.toFixed(3) : '—').join(' ')})`);
  }
  const noisy = C2.rt60(synth([0.6, 0.5, 0.45, 0.42, 0.4, 0.38, 0.33], 1.0, -25), fs);
  ok(noisy.every(b => !b.ok), 'RT60 con troppo rumore: nessun valore inventato (si usa la riserva)');
  let threw = false; try { C2.rt60(new Float32Array(0), fs); C2.rt60(new Float32Array(48000), fs); C2.decayTimes(null, fs); } catch (e) { threw = true; }
  ok(!threw, 'RT60 con risposte vuote o mute: nessun errore');
  const base = C2.targetPts('music'), P = C2.roomTarget({}, base, 1);
  ok(P.conf === 'low' && P.pts.length > 6 && P.pts.every(p => isFinite(p.db)), 'senza nessun dato la proposta c\'è lo stesso, con affidabilità bassa');
  ok(P.ftr >= P.fsch * 3.9 || P.ftr === 1000, 'la zona di transizione arriva a 4 volte la frequenza di Schroeder (al massimo 1 kHz)');
  ok(P.pts.filter(p => p.f < P.ftr * 0.98).every(p => Math.abs(p.db - C2.target(null, base, p.f)) < 0.11), 'sotto Schroeder e nella zona di transizione restano i bassi e i medi della curva scelta');
  const b0 = C2.target(null, base, P.ftr), sl = P.pts.filter(p => p.f > P.ftr); let worst = 0; for (const p of sl) worst = Math.min(worst, (p.db - b0) / Math.log2(p.f / P.ftr));
  ok(worst >= -1.56 && sl.every(p => p.db - b0 >= -9.06), 'sopra la zona di transizione scende piano: in media mai più di -1,5 dB/ottava, al massimo -9 dB (' + worst.toFixed(2) + ')');
  const flat = C2.roomTarget({}, base, 0);
  ok(flat.pts.filter(p => p.f > flat.ftr).every(p => Math.abs(p.db - C2.target(null, base, flat.ftr)) < 0.11), 'compensazione 0%: piatta sopra la zona di transizione');
  // caso estremo del tester: stanza molto trattata, RT60 circa 95 ms a 1 kHz → quasi piatta, niente calo da sala cinema
  const MT = [0.2, 0.14, 0.11, 0.095, 0.09, 0.085, 0.08];
  const dead = C2.roomTarget({ V: 40, r: 2.5, spk: 'mon', rt: MT, src: { V: 'user', r: 'user', spk: 'user' } }, base, 1);
  const deadTyp = C2.roomTarget({ rt: MT }, base, 1), furnT = C2.roomTarget({ furn: 'furn' }, base, 1);
  const live = C2.roomTarget({ V: 60, r: 3, rt: [1.1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.6], src: { V: 'user', r: 'user' } }, base, 1), liveF = C2.roomTarget({ furn: 'bare' }, base, 1);
  ok(dead.full10k >= -3 && deadTyp.full10k >= -3 && dead.drop1k10k >= -1.5, `stanza trattata (RT60 95 ms): proposta quasi piatta (${dead.full10k} dB a 10 kHz, ${dead.drop1k10k} dB da 1 a 10 kHz)`);
  ok(dead.room === 'dead' && dead.conf === 'high', 'stanza trattata: riconosciuta come molto assorbente, affidabilità alta con i dati');
  ok(live.full10k <= -4 && liveF.full10k <= -4 && live.full10k >= -9 && live.room === 'live', `stanza spoglia: proposta che scende in modo sensato (${live.full10k} dB a 10 kHz), mai blocchi`);
  ok(dead.full10k > furnT.full10k && furnT.full10k > live.full10k - 0.01, 'più la stanza è sorda, meno scende la proposta (trattata > arredata ≥ spoglia)');
  const X10 = C2.target('x', null, 10000) - C2.target('x', null, 1000);
  ok(dead.drop1k10k > X10 + 4, 'nella stanza trattata la proposta è lontana dalla curva X del cinema');
  const full = C2.roomTarget({ V: 62, r: 3, spk: 'dome', furn: 'furn', rt: [0.6, 0.5, 0.45, 0.42, 0.4, 0.38, 0.33], src: { V: 'user', r: 'user', spk: 'user' } }, base, 1);
  ok(full.conf === 'high', 'RT60 misurato, volume, distanza e casse inseriti: affidabilità alta');
  const near = C2.roomTarget({ V: 62, r: 1.2 }, base, 1), far = C2.roomTarget({ V: 62, r: 4 }, base, 1);
  ok(far.rev500 > near.rev500 && far.rev4k > near.rev4k, 'più lontano dalle casse = più suono riflesso');
  const bare = C2.roomTarget({ furn: 'bare' }, base, 1), treat = C2.roomTarget({ furn: 'treat' }, base, 1);
  ok(bare.rev500 > treat.rev500 && bare.fsch > treat.fsch, 'stanza spoglia: più riflesso e frequenza di Schroeder più alta che trattata');
  let bad2 = false; try { const z = C2.roomTarget({ V: -3, r: NaN, spk: 'boh', furn: 7, rt: [NaN, 99, -1, 'x'] }, [{ f: 20, db: NaN }], 9); bad2 = !z.pts.every(p => isFinite(p.db)); } catch (e) { bad2 = true; }
  ok(!bad2, 'dati assurdi: nessun errore e numeri validi');
  ok(!C2.TARGETS.xs && !C2.TARGETS.xh, 'tolte «Curva X per sale piccole» e «Curva X con bassi da casa»');
  const X = C2.TARGETS.x, xv = f => C2.target('x', null, f);
  ok(/solo sale cinema/.test(X.name) && xv(2000) === 0 && xv(4000) === -3 && xv(8000) === -6 && xv(10000) === -7 && xv(16000) === -11, 'curva X uguale alla tabella SMPTE ST 202 e indicata solo per le sale cinema');
  ok(Object.values(C2.TARGETS).filter(t => /curva X/i.test(t.name)).length === 1, 'nessun\'altra curva da cinema presentata come curva per casa');
  const UI = require('fs').readFileSync(require('path').join(__dirname, '../app/calui.js'), 'utf8');
  ok(/GONE=\{xs:/.test(UI) && /o\.base='home'/.test(UI), 'chi usava una curva tolta passa a «Cinema in casa» (i punti modificati a mano restano)');
  ok(/kGain<3\)try\{rt=CAL\.rtPack\(CAL\.rt60\(/.test(UI), 'le misure nuove salvano l\'RT60 calcolato sulla risposta intera');
}
{
  console.log('3.10: FIR solo ampiezza, più punti, import PEQ, nuove casse e arredamento');
  const C3 = require('../app/calmath.js'), D3 = require('../app/dsp.js'), G = C3.GRID, fs = 48000;
  const corr = G.map(f => f > 100 && f < 200 ? -6 : 0), h = C3.linearFir(corr, fs, 8192);
  let pk = 0, pi = 0; h.forEach((v, i) => { if (Math.abs(v) > pk) { pk = Math.abs(v); pi = i; } });
  const H = f => { let a = 0, b = 0; const w = 2 * Math.PI * f / fs; for (let n = 0; n < h.length; n++) { a += h[n] * Math.cos(w * n); b -= h[n] * Math.sin(w * n); } return [20 * Math.log10(Math.hypot(a, b)), Math.atan2(b, a)]; };
  let sym = 0; for (let n = 1; n < 4000; n++) sym = Math.max(sym, Math.abs(h[4096 + n] - h[4096 - n]));
  ok(pi === 4096 && sym < 1e-6, 'FIR «solo ampiezza»: simmetrico, picco a metà (fase lineare, ritardo costante 4096 campioni = 85 ms a 48 kHz)');
  ok(Math.abs(H(140)[0] + 6) < 0.3 && Math.abs(H(1000)[0]) < 0.2 && Math.abs(H(50)[0]) < 0.3, 'FIR «solo ampiezza»: stessa correzione d\'ampiezza (−6 dB a 140 Hz, 0 dB a 1 kHz)');
  // più punti
  let sd = 3; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 - 0.5; };
  const bump = (f, f0, g, q) => g / (1 + Math.pow(Math.log2(f / f0) * q, 2)), at = f => G.findIndex(g => g >= f);
  const opts = { custom: C3.targetPts('flat'), fmin: 20, fmax: 20000, maxBoost: 2, maxCut: 12, fs, taps: 8192, limit: 500 };
  const pos = []; for (let p = 0; p < 9; p++) { const v = (p % 2 ? 1 : -1) * (4 + 8 * Math.abs(r())); pos.push(G.map(f => bump(f, 45, 8, 3) + bump(f, 110, v, 4) + r() * 0.6)); }
  const run = L => { const W = L.map((_, i) => i ? 1 : 2), ca = C3.consistentAvg(L, W, 0), T = C3.autoPEQ(ca.avg, { ...opts, maxFilters: 0, limit: 20000, natural: false }).target;
    return [C3.designFIR(ca.avg, opts).correction, C3.designFIR(L.length >= 3 ? C3.towardTarget(ca.avg, T, ca.sigma) : ca.avg, opts).correction]; };
  const [o9, n9] = run(pos);
  ok(Math.abs(n9[at(45)] - o9[at(45)]) < 0.3 && o9[at(45)] < -7, 'più punti: il picco presente in tutti i punti (45 Hz) si corregge come prima');
  ok(Math.abs(n9[at(110)]) < Math.abs(o9[at(110)]) - 1, `più punti: il picco/buco che cambia da punto a punto (110 Hz) si corregge meno (${o9[at(110)].toFixed(1)} → ${n9[at(110)].toFixed(1)} dB)`);
  const good = []; for (let p = 0; p < 9; p++) good.push(G.map(() => r() * 0.8));
  ok(run(good)[1].every(v => Math.abs(v) < 0.5), 'stanza già tarata (curve buone e uguali): correzione quasi nulla');
  const [o1, n1] = run(pos.slice(0, 1)); ok(o1.every((v, i) => v === n1[i]), 'un punto solo: nessun cambiamento');
  // import PEQ Topping / AutoEq
  const txt = 'Preamp: -12,0 dB\nFilter 1: ON HP Fc 37 Hz Q 0.71\nFilter 2: ON HSC Fc 78 Hz Gain 4,5 dB Q 0.70\nFilter 3: ON PK Fc 129 Hz Gain -6.2 dB Q 3.10\nFilter 4: ON PK Fc 392 Hz Gain -3.0 dB Q 2.0\nFilter 5: ON PK Fc 874 Hz Gain 2.0 dB Q 1.5\nFilter 6: ON PK Fc 1350 Hz Gain -2.5 dB Q 2.2\nFilter 7: ON PK Fc 3477 Hz Gain 1.8 dB Q 1.1\nFilter 8: ON PK Fc 9684 Hz Gain -4 dB Q 0.9\nFilter 9: ON LP Fc 18050 Hz Q 0.71\nFilter 10: OFF PK Fc 632 Hz Gain 0 dB Q 1\nFilter 11: ON BP Fc 500 Hz Q 1';
  const P = D3.parsePEQ(txt);
  ok(P.preamp === -12 && P.filters.length === 10, 'import PEQ Topping: Preamp −12,0 dB e 10 filtri letti');
  ok(P.filters[0].type === 'highpass' && P.filters[0].f === 37 && P.filters[1].type === 'highshelf' && P.filters[1].g === 4.5 && P.filters[8].type === 'lowpass' && P.filters[8].f === 18050, 'import PEQ: HP 37 Hz, HSC 78 Hz (virgola come decimale), LP 18050 Hz');
  ok(P.filters[9].on === false && P.filters[9].f === 632, 'import PEQ: il filtro OFF a 632 Hz arriva spento');
  ok(P.skipped.length === 1 && P.skipped[0].type === 'BP', 'import PEQ: il tipo non supportato (BP) viene segnalato, non ignorato in silenzio');
  const REWT = 'Filter Settings file\n\nEqualiser: Generic\nFilter  1: ON  PK       Fc   129.0 Hz  Gain  -3.0 dB  Q  4.000\nFilter  2: ON  LS       Fc    80.0 Hz  Gain   2.0 dB\nFilter  3: ON  HP       Fc    30.0 Hz';
  const P2 = D3.parsePEQ(REWT); ok(P2.filters.length === 3 && !P2.skipped.length, 'import PEQ: lo stesso lettore legge il .txt che RoomCurve esporta (formato REW)');
  // nuove casse e arredamento
  ok(['wall', 'bar', 'screen'].every(k => C3.SPK[k]) && ['lib', 'open'].every(k => C3.FURN[k]), 'nuovi tipi di cassa (parete/incasso, soundbar, cinema) e arredamento (librerie, aperta)');
  ok(['wall', 'bar', 'screen'].every(k => C3.roomTarget({ spk: k }, C3.targetPts('music'), 1).pts.every(p => isFinite(p.db))) && ['lib', 'open'].every(k => C3.roomTarget({ furn: k }, C3.targetPts('music'), 1).pts.every(p => isFinite(p.db))), 'curva per la stanza con i nuovi tipi: sempre valida');
  const UI3 = require('fs').readFileSync(require('path').join(__dirname, '../app/calui.js'), 'utf8'), REW3 = require('fs').readFileSync(require('path').join(__dirname, '../app/rew.js'), 'utf8');
  ok(/\['fil','Curva'\],\['esp','Salva e attiva'\]/.test(UI3) && !/\['fir','FIR'\]/.test(UI3), 'niente passo FIR nella procedura: fase mista di serie, altre scelte solo in Esperto');
  ok(/if\(!c\.firStep\)\{c\.firStep=1;c\.mode='mix'\}/.test(UI3), 'FIR a fase mista già scelta (consigliata)');
  ok(/D\.dsp\.on=true;D\.dsp\.firOff=false/.test(UI3), 'dopo Salva e attiva la correzione si accende da sola');
  ok(/FIR_RATES = \[44100, 48000, 88200, 96000, 176400, 192000\]/.test(REW3), 'export FIR pronti a 44,1/48/88,2/96/176,4/192 kHz');
}
{
  console.log('3.11: limitatore spento, FIR corti, uscite virtuali, guida Audyssey e Raspberry');
  const D4 = require('../app/dsp.js'), C4 = require('../app/calmath.js'), G = C4.GRID, fs = 48000, rd = f => require('fs').readFileSync(require('path').join(__dirname, '../app/' + f), 'utf8');
  const p0 = D4.defaultPreset ? D4.defaultPreset() : null;
  ok(/limiter: \{ on: false/.test(rd('dsp.js')), 'limitatore spento di serie nei preset nuovi');
  ok(D4.engineConfig({ ...preset, limiter: { ceil: -1 } }, { layout: '5.1', fs }).LimOn === false && D4.engineConfig({ ...preset, limiter: { on: true, ceil: -1 } }, { layout: '5.1', fs }).LimOn === true, 'il motore accende il limitatore solo se scelto apposta');
  ok(/LimOn \{ get; set; \} = false|LimOn = false|bool LimOn;/.test(require('fs').readFileSync(require('path').join(__dirname, '../engine/Dsp.cs'), 'utf8')), 'motore: limitatore spento se manca il campo');
  ok(/limOff311/.test(rd('app.js')) && /p\.limiter=\{\.\.\.p\.limiter,on:false\}/.test(rd('calui.js')), 'aggiornamento: limitatore spento anche negli slot esistenti e nelle calibrazioni nuove');
  const corr = G.map(f => f > 180 && f < 400 ? -6 * Math.exp(-Math.pow(Math.log2(f / 270) * 3, 2)) : 0);
  const h = C4.shortFir(corr, fs, 1023);
  const H = f => { let a = 0, b = 0; const w = 2 * Math.PI * f / fs; for (let n = 0; n < h.length; n++) { a += h[n] * Math.cos(w * n); b -= h[n] * Math.sin(w * n); } return 20 * Math.log10(Math.hypot(a, b)); };
  const ci = f => corr[G.findIndex(g => g >= f)];
  ok(h.length === 1023, 'FIR corto: esattamente 1023 taps');
  ok([270, 1000, 4000, 12000].every(f => Math.abs(H(f) - ci(f)) < 0.8), `FIR corto 1023 taps: correzione giusta sopra 150 Hz (270 Hz ${H(270).toFixed(1)} dB invece di ${ci(270).toFixed(1)})`);
  let pk = 0, pi = 0; h.forEach((v, i) => { if (Math.abs(v) > pk) { pk = Math.abs(v); pi = i; } }); ok(pi < 20, 'FIR corto: fase minima, picco all\'inizio (nessun ritardo aggiunto)');
  const REW4 = rd('rew.js'), UI4 = rd('calui.js'), APP4 = rd('app.js'), DSPUI = rd('dspui.js');
  ok(/FIR corti - short\//.test(REW4) && /LEGGIMI - README\.txt/.test(REW4), 'export: cartella FIR corti con LEGGIMI quando si scelgono i taps');
  ok(/data-v="exptaps"/.test(UI4) && /1023/.test(UI4), 'scelta dei taps nell\'export (anche 1023)');
  ok(!/Usa solo l'EQ parametrica/.test(DSPUI) && /Per cambiare tipo di correzione usa la modalità Esperto/.test(DSPUI), 'DSP: tolto «Usa solo l\'EQ parametrica», mostra quale correzione è attiva');
  ok(!/sperimentale\)/.test(UI4.match(/Rumore rosa[^<']*/g).join('')), 'Rumore rosa senza «(sperimentale)»');
  ok(/isFakeOut/.test(UI4) && /CABLE\|VB-Audio/.test(UI4), 'Impianto: CABLE e schede virtuali segnate come uscita non vera');
  ok(/class="slotnm"/.test(UI4) && /textarea/.test(UI4), 'nome dello slot intero e rinominabile');
  ok(/data-a="hasmic"|data-a=hasmic|'hasmic':c.hasMic/.test(UI4), 'Impianto: scelta «hai il microfono? sì/no»');
  ok(/Raspberry Pi \(DietPi/.test(APP4) && /Raspberry Pi con CamillaDSP/.test(REW4), 'Raspberry Pi: strada sicura spiegata (calibra sul computer, porta CamillaDSP.yml e FIR)');
  ok(/Fai prima una copia di sicurezza/.test(UI4) && /Ho la copia, scegli il file \.ady/.test(UI4) && /in prova/.test(UI4), 'Audyssey: guida breve, in prova, copia di sicurezza prima');
  { const W = global.window || (global.window = {}); W.CinemaCal = W.CinemaCal || C4; if (!W.RCRew) require('../app/rew.js'); const A = W.RCRew.adyApply;
    const ady = JSON.stringify({ detectedChannels: [{ commandId: 'FL', channelLevel: -2.5, customDistance: 3.1, responseData: { '0': [1, 2] }, customCrossover: 80, customTargetCurvePoints: [] }] });
    const tg = G.map(f => f < 100 ? 4 : 0), o = JSON.parse(A(ady, { ch: { 0: { target: tg } } }).text), c = o.detectedChannels[0];
    ok(c.channelLevel === -2.5 && c.customDistance === 3.1 && c.customCrossover === 80 && JSON.stringify(c.responseData) === '{"0":[1,2]}' && c.customTargetCurvePoints.length > 20, 'Audyssey: cambia solo la curva obiettivo; livelli, distanze, crossover e misure non toccati'); }
  ok(/function latParts/.test(APP4) && /function driftTxt/.test(APP4), 'Ascolto: ritardo spiegato a pezzi e deriva degli orologi spiegata');
  ok(/msgC\(/.test(rd('rta.js')), 'Analizzatore: messaggio chiaro quando non c\'è segnale');
}
{
  console.log('3.11.1: import .mdat di REW (lettura sicura), sub e posizioni, PEQ di REW, Stato stabile');
  const J = require('../app/jser.js'), D5 = require('../app/dsp.js');
  // piccolo file .mdat finto scritto secondo la specifica pubblica di Java serialization
  const B = []; const u1 = v => B.push(v & 255), u2 = v => { u1(v >> 8); u1(v); }, i4 = v => { u2(v >>> 16); u2(v & 65535); }, str = t => { const b = Buffer.from(t); u2(b.length); b.forEach(u1); };
  const f64 = v => { const b = Buffer.alloc(8); b.writeDoubleBE(v); b.forEach(u1); }, f32s = a => a.forEach(v => { const b = Buffer.alloc(4); b.writeFloatBE(v); b.forEach(u1); });
  const cls = (name, flds) => { u1(0x72); str(name); for (let i = 0; i < 8; i++) u1(0); u1(0x02); u2(flds.length); flds.forEach(([t, n, cn]) => { u1(t.charCodeAt(0)); str(n); if (cn) { u1(0x74); str(cn); } }); u1(0x78); u1(0x70); };
  u2(0xACED); u2(5); u1(0x74); str('REW Measurement Data File V2'); u1(0x74); str('Notes:shared timing within each position');
  const mk = (nm, pk) => { u1(0x73); cls('roomeqwizard.MeasData', [['I', 'sampleRate'], ['L', 'irData', 'Lroomeqwizard/IRData;'], ['L', 'shortDesc', 'Ljava/lang/String;']]); i4(48000);
    u1(0x73); cls('roomeqwizard.IRData', [['D', 'timingOffset'], ['L', 'ir', 'Lroomeqwizard/SampledData;']]); f64(0);
    u1(0x73); cls('roomeqwizard.SampledData', [['D', 'startTime'], ['[', 'data', '[F']]); f64(-0.05);
    u1(0x75); u1(0x72); str('[F'); for (let i = 0; i < 8; i++) u1(0); u1(0x02); u2(0); u1(0x78); u1(0x70); const d = new Array(4800).fill(0); d[pk] = 0.5; i4(d.length); f32s(d);
    u1(0x74); str(nm); };
  mk('SW1_P01', 2400); mk('SW2_P01', 2450); mk('SW1_P14', 2400);
  const items = J.parse(new Uint8Array(B)); ok(items[0] === 'REW Measurement Data File V2' && items.filter(x => x && x.$class === 'roomeqwizard.MeasData').length === 3, 'lettore .mdat: legge il file seguendo solo la specifica dei dati (niente codice eseguito)');
  let bad = 0; try { J.parse(new Uint8Array([0xAC, 0xED, 0, 5, 0x73, 0x72, 0, 5])); } catch (e) { bad = 1; } ok(bad, 'lettore .mdat: un file rotto dà un errore chiaro, non blocca il programma');
  global.window = global.window || {}; window.RCJser = J; window.CinemaCal = window.CinemaCal || require('../app/calmath.js'); if (!window.RCRew) require('../app/rew.js');
  const RW = window.RCRew, M = RW.mdatItems(new Uint8Array(B));
  ok(M.items.length === 3 && M.items[0].fs === 48000 && M.items[0].ir.length === 4800 && Math.abs(M.items[0].t0 + 0.05) < 1e-9 && M.timing, '.mdat: risposte all\'impulso, frequenza, tempo d\'inizio e riferimento di tempo comune letti');
  ok(RW.guessCh('SW1_P01') === 3 && RW.guessCh('SW2_P01') === 8 && RW.guessCh('SW4_P14') === 10 && RW.guessCh('Sub 3') === 9 && RW.guessPt('SW1_P14') === 13 && RW.guessPt('SW3_P01') === 0, 'mappa: SW1 → LFE/Sub 1, SW2…SW4 → Sub 2…4, P01…P14 → punti 1…14');
  const rew = 'Filter Settings file\r\n\r\nRoom EQ V5.40\r\nEqualiser: Generic\r\nFilter  1: ON  PK       Fc   32,50 Hz  Gain  -8,00 dB  Q  4,000\r\nFilter  2: ON  LS 6dB   Fc   80,0 Hz  Gain   3,0 dB\r\nFilter  3: ON  None\r\nFilter  4: ON  PK       Fc   120 Hz  Gain  -4.0 dB  BW Oct  0.333\r\n';
  const P = D5.parsePEQ('\uFEFF' + rew);
  ok(P.filters.length === 3 && P.filters[0].f === 32.5 && P.filters[0].g === -8 && P.filters[1].type === 'lowshelf' && Math.abs(P.filters[2].q - 4.32) < 0.02 && !P.skipped.length, 'PEQ di REW: virgola decimale, «LS 6dB», «BW Oct», filtri «None» ignorati');
  const DU = require('fs').readFileSync(require('path').join(__dirname, '../app/dspui.js'), 'utf8');
  ok(!/A\.toast\('File non valido'\)/.test(DU) && /openText\(\['json','txt'\]\)/.test(DU), 'Importa nel DSP: un .txt di filtri viene letto come PEQ, niente più «File non valido»');
  const AP = require('fs').readFileSync(require('path').join(__dirname, '../app/app.js'), 'utf8');
  ok(/function stabLat/.test(AP) && /ei\.__h!==eh/.test(AP), 'Stato: ritardo e deriva stabili, il riquadro si aggiorna solo quando cambia');
}
{
  console.log('3.12: sub decimato di REW, nomi del CP750, non peggiorare, riapri, tutte le misure, regolatore della deriva');
  const RW = window.RCRew, fs0 = 1500, fs1 = 48000, x = new Float32Array(4096); x[1500] = 1; for (let i = 1501; i < 1700; i++) x[i] = 0.6 * Math.exp(-(i - 1500) / 40) * Math.sin(2 * Math.PI * 60 * (i - 1500) / fs0);
  const y = RW.upsampleIr(x, fs0, fs1), H = (a, f, fs) => { let re = 0, im = 0; for (let i = 0; i < a.length; i++) { const w = 2 * Math.PI * f * i / fs; re += a[i] * Math.cos(w); im -= a[i] * Math.sin(w); } return 20 * Math.log10(Math.hypot(re, im)); };
  ok(y.length === 131072 && [30, 60, 100].every(f => Math.abs(H(x, f, fs0) - H(y, f, fs1)) < 0.3), 'sub di REW salvato «decimato» (1500 Hz): riportato a 48 kHz con lo stesso livello (prima risultava circa 30 dB più alto)');
  const C6 = [0, 1, 2, 3, 4, 5], C8 = [0, 1, 2, 3, 4, 5, 6, 7];
  ok(RW.pickCh('BL SL Oct 16', C6) === 4 && RW.pickCh('BR SR Oct 16', C6) === 5 && RW.pickCh('BL SL Oct 16', C8) === 4 && RW.pickCh('BL', C8) === 6, 'nomi del CP750: «BL SL» è il surround sinistro in 5.1 (prima finiva su L)');
  ok(RW.pickCh('L+R L R Oct 16', C6) === -1 && RW.guessPt('L L Oct 16') === 0 && RW.guessPt('Misura 16/10/2026') === 0 && RW.guessPt('SW2_P07') === 6, 'L+R non si importa; le date («Oct 16») non diventano il punto 16');
  const CU = require('fs').readFileSync(require('path').join(__dirname, '../app/calui.js'), 'utf8');
  ok(/if\(!isSub\)\{   \/\/ regola fissa/.test(CU) && !/data-c="noworse"/.test(CU) && /af>b\*0\.95\|\|b<1\.0/.test(CU) && /o\.kept=true/.test(CU), 'non peggiorare: un canale già a posto resta com\'è (solo livello e ritardo)');
  ok(/'cal-'\+p\.id\+'\.json'/.test(CU) && /case'reopen'/.test(CU), 'calibrazioni salvate: misure e scelte conservate, si riaprono senza misurare');
  ok(/function mzOpen/.test(CU) && /mode==='sub'/.test(CU) && /mzSubSum/.test(CU), 'tutte le misure: singole sovrapposte, medie prima/dopo/obiettivo, sub con zoom sui bassi');
  ok(/const avgOwn=\{\.\.\.avg\}/.test(CU) && /CAL\.smooth\(avgOwn\[k\]\|\|avg\[k\],12\)/.test(CU) && /data-c="lrsep"/.test(CU), 'L e R: nel grafico la misura vera di ognuna; scelta per correggerle separate');
  { const RT = require('fs').readFileSync(require('path').join(__dirname, '../app/rta.js'), 'utf8'), AP3 = require('fs').readFileSync(require('path').join(__dirname, '../app/app.js'), 'utf8'), GE = require('fs').readFileSync(require('path').join(__dirname, '../app/geo.js'), 'utf8'), CM = require('fs').readFileSync(require('path').join(__dirname, '../app/calmath.js'), 'utf8');
    ok(/async function openStream/.test(RT) && /NotReadableError/.test(RT) && /RCCalMicsOff/.test(RT) && /data-r="retry"/.test(RT) && /tr\.onended/.test(RT), 'Analizzatore: microfono liberato, riprova, microfono sostituito se manca, messaggio chiaro, stop se staccato');
    ok(/id="shVer"/.test(AP3) && /'v'\+i\.version/.test(AP3) && !/v3\.\d+\.\d+<\/small>/.test(AP3), 'versione sotto il nome, letta dal programma (non scritta a mano)');
    ok(/\(cal\|\|camMode\(\)\)&&\['rta','Analizzatore'\]/.test(AP3), 'Analizzatore anche in Semplice');
    ok(/0\.6 \* 20 \* Math\.log10/.test(GE), 'senza microfono: calo di livello da stanza (~3,6 dB per raddoppio), non quello all\'aperto');
    ok(!/nearAdj/.test(CU) && /I livelli restano calcolati su tutti i punti/.test(CU), 'livelli in casa: nessun punto escluso per la distanza, nessuna compensazione doppia');
    ok(/if\(ms\.length&&PI\.length<3\)\{artFew=true/.test(CU) && /k >= 8 \? -20 : -5/.test(CM), 'bassi attivi: almeno 3 punti per le casse d\'appoggio; anticipo massimo 5 ms');
    ok(/function accPanels/.test(CU) && /class="filhead"/.test(CU) && /class="cvtools"/.test(CU), 'Curve e filtri ed Esporta: pannelli a fisarmonica, intestazione compatta'); }
  ok(/function nearTip\(\)/.test(CU) && /\$\{nearTip\(\)\}/.test(CU) && /done\.length<2&&!busy\?nearTip\(\)/.test(CU), 'procedura: promemoria su quanto contano pochi centimetri vicino alle casse (Posizione e Misura)');
  { // zero facoltativo: distanza = (arrivo − zero − differenza di latenza) × 343, solo con la stessa scheda/microfono
    const src = CU.match(/function zDist\(e\)\{[^\n]*\}/)[0];
    const mk = z => new Function('C', src + ';return zDist')(() => ({ zero: z }));
    const z = { arr: 0.100, lz: 20, fp: 'A' }, zd = mk(z);
    near(zd({ arr: 0.100 + 2.5 / 343, lz: 20, fp: 'A' }), 2.5, 0.01, 'zero: cassa a 2,5 m');
    near(zd({ arr: 0.105 + 3 / 343, lz: 25, fp: 'A' }), 3, 0.01, 'zero: la latenza cambiata dopo il riavvio viene tolta');
    ok(zd({ arr: 0.12, lz: 20, fp: 'B' }) === null, 'zero: con altra scheda o microfono non mostra distanze');
    ok(mk(null)({ arr: 0.12, lz: 20, fp: 'A' }) === null && zd({ arr: 0.12, fp: 'A' }) === null, 'zero: senza zero o misure vecchie niente distanze');
    ok(!/c\.zero[^\n]{0,80}(gainDb|delayMs|lvl\()/.test(CU), 'zero: non tocca direttamente livelli e ritardi');
    // peso dei punti dalle distanze (opzione B): solo con zero valido, mai sotto il 25 %, niente per sub e da 3 m in su
    const zsrc = CU.match(/const ZREF=[\s\S]*?\nconst zwOf=[^\n]*/)[0], zd2 = CU.match(/function zDist\(e\)\{[^\n]*\}/)[0];
    const pts = [[0, 0, 0], [-.3, 0, 0], [.3, 0, 0]];
    const run = (cfg, Mx, k) => new Function('C', 'M', 'ARR', 'arrBase', zd2 + ';' + zsrc + ';return zWeights')(() => cfg, Mx, { chair: { pts } }, x => String(x || '').split(':')[0])(k);
    const Z = { arr: 0.1, lz: 20, fp: 'A' }, e = (d, fp = 'A') => ({ arr: 0.1 + d / 343, lz: 20, fp });
    const mm = (d1, d2, d3, fp) => ({ arr: 'chair', positions: [{ ch: { 0: e(d1, fp), 3: e(d1, fp) } }, { ch: { 0: e(d2, fp), 3: e(d2, fp) } }, { ch: { 0: e(d3, fp), 3: e(d3, fp) } }] });
    const w1 = run({ zero: Z, arr: 'chair' }, mm(1, 1.1, 0.95), 0);
    near(w1.w[1], (20 * Math.log10(1 + .3 / 3)) / (20 * Math.log10(1 + .3 / 1)), 0.01, 'peso: a 1 m un punto a 30 cm conta circa il 36 %');
    ok(w1.w[0] === 1, 'peso: il punto 1 non cambia');
    ok(run({ zero: Z, arr: 'chair' }, mm(3.5, 3.4, 3.6), 0).w.every(v => v === 1), 'peso: da 3 m in su nessun cambiamento');
    const w05 = run({ zero: Z, arr: 'chair' }, mm(0.4, 0.5, 0.45), 0); ok(w05.w[1] >= 0.25 - 1e-9 && w05.min >= 0.25 - 1e-9, 'peso: mai sotto il 25 %');
    ok(run({ zero: Z, arr: 'chair' }, mm(1, 1, 1), 3) === null, 'peso: il sub resta standard');
    ok(run({ arr: 'chair' }, mm(1, 1, 1), 0) === null, 'peso: senza zero = calibrazione classica');
    // sequenza standard (Mauro): zero → centraggio → null test 1 kHz, ognuno con «Salta» non bloccante; niente tendine facoltative
    ok(!/<details class="xp zbox"/.test(CU) && /<div class="zbox seq">/.test(CU) && !/data-v="zw"/.test(CU), 'sequenza: riquadro sempre visibile, senza tendine né interruttore');
    ok(/case'meas':\{if\(c\.hasMic!==false&&!seqDone\(\)\)/.test(CU) && /data-c="sqskip" data-k="zero"/.test(CU) && /data-k="center"/.test(CU) && /data-k="null"/.test(CU), 'sequenza: obbligatoria prima dei punti, con «Salta» per ogni passo');
    { // Goertzel e null test: il minimo si cerca in ±0,5 ms attorno alla differenza d'arrivo
      const gz = new Function(CU.match(/function goertzel\(x,fs,f\)\{[^\n]*\}/)[0] + ';return goertzel')();
      const fs = 48000, x = new Float32Array(8192); for (let i = 0; i < x.length; i++) x[i] = 0.5 * Math.sin(2 * Math.PI * 1000 * i / fs);
      near(gz(x, fs, 1000), 0.5, 0.02, 'null test: Goertzel legge l\'ampiezza a 1 kHz');
      ok(gz(x, fs, 3000) < 0.02, 'null test: Goertzel ignora le altre frequenze');
      ok(/const NT_F=1000,NT_RANGE=0\.5;/.test(CU) && /gR\.gain\.value=-g;/.test(CU), 'null test: 1 kHz, fase di R invertita, intervallo ridotto ±0,5 ms');
      ok(/delay\[0\]=m-nt\.ms\/2;delay\[1\]=m\+nt\.ms\/2;/.test(CU) && /if\(mn<0\)for\(const k of chs\)delay\[k\]-=mn/.test(CU), 'null test: fissa R − L nei ritardi, mai ritardi negativi');
      ok(/nt\.fp===zfp\(\)/.test(CU), 'null test: vale solo con la stessa scheda e lo stesso microfono');
      ok(/q&&q\.apply&&!phs\[2\]\)\{delay\[2\]\+=q\.delta/.test(CU) && /if\(\(c\.phSkip\|\|\{\}\)\.C\)sub=\{\.\.\.sub,delayMs:0,invert:false\}/.test(CU), 'strati B e C: C ritoccato solo se applicabile, sub saltabili');
      ok(/case'squnskip':if\(c\.seqSkip\)delete c\.seqSkip\[t\.dataset\.k\]/.test(CU) && /stopLevel\(\);msg='';zMsg='';nMsg='';/.test(CU) && /if\(c\.seqSkip\)delete c\.seqSkip\.zero;c\.zero=/.test(CU), 'sequenza: «Salta» si annulla in modo pulito, niente testi residui');
      ok(/Fino a 7\.1 \+ 6 sub \(SW1–SW6\)\. Atmos e canali in altezza non sono supportati\./.test(CU), 'perimetro: Atmos/altezza esclusi in modo esplicito');
      { const i = CU.indexOf('out.front=front'), j = CU.indexOf('out.warn=[...frontWarn]');
        ok(i > 0 && j > i && !/out\.warn\.push/.test(CU.slice(i, j)), 'Curva: gli avvisi dello strato B non usano la lista prima che esista (pagina Curva bloccata nella 3.16.1)'); }
      ok(/<h2>Subwoofer<\/h2><div class="wzseg">\$\{\[1,2,3,4,5,6\]\.map/.test(CU), 'Impianto: si possono scegliere da 1 a 6 sub (SW1–SW6), come nel pannello avanzato');
      ok(/riferimento di base del fronte/.test(CU) && /data-k="center">Riprendi questo passo/.test(CU), 'Zero: riferimento di base del fronte, vale per tutti i canali');
    }
    ok(run({ zero: Z, arr: 'chair' }, mm(1, 1, 1, 'B'), 0) === null, 'peso: zero di un\'altra scheda o microfono = classica');
    const wb = run({ zero: Z, arr: 'chair' }, mm(1, 3, 3.2), 0); ok(wb.bad && wb.w === null, 'peso: distanze incoerenti tra i punti = standard');
    ok(/W\.push\(\(i===0\?c\.firstWeight:1\)\*zwOf\(zw,i\)\)/.test(CU) && /function weightsFor\(k\)\{const zw=zWeights\(k\)/.test(CU), 'peso: usato nella media della correzione e dei livelli');
  }
  ok(/function wzArt\(\)/.test(CU) && /selG==='sub'&&chans\(\)\.includes\(3\)&&A\.D\.dsp\.layout!=='2\.0'\?wzArt\(\)/.test(CU), 'bassi attivi anche nella procedura (Curva › Subwoofer), non solo in Avanzate');
  ok(/M\.src==='REW'&&n>0/.test(CU) && /const nmin=M&&M\.src==='REW'\?1/.test(CU), 'misure importate: si va a Curva anche con un solo punto e senza microfono');
  const EN = require('fs').readFileSync(require('path').join(__dirname, '../engine/Engine.cs'), 'utf8');
  ok(/errF \+= 0\.02 \* \(err - errF\)/.test(EN) && /\? 2e-5 : 2e-6/.test(EN), 'motore: regolatore della deriva filtrato e lento (non insegue i pacchetti della cattura)');
  // issue #9: ASIO con endpoint di Windows stereo e scheda a 8 canali
  const asioFn = EN.match(/internal static int\[\] AsioOrder\(int ch\)[\s\S]*?\n    \}/)[0];
  const ord8 = asioFn.match(/ch >= 8 \? new\[\] \{ ([^}]*) \}/)[1].split(',').map(Number);
  ok(JSON.stringify(ord8) === JSON.stringify(CC.orderOf('wav', 8)), 'ASIO: ordine delle 8 uscite uguale a quello del selettore dei sub e di CamillaDSP (WAV 7.1)');
  const oa = EN.match(/void OpenAsio\(string name, int\[\] asioMap = null\)[\s\S]*?\n    \}/)[0];
  ok(/outCh = ch; outBase = AsioMap\(ch, asioMap\); outMap = EffMap\(Config\);/.test(oa) && !/Array\.Copy\(outBase/.test(oa), 'ASIO: conta e ordine delle uscite dal driver, non dall\'endpoint stereo di Windows');
  ok(oa.indexOf('if (ch < 2)') < oa.indexOf('outBase = AsioMap'), 'ASIO: la mappa cambia solo dopo i controlli del driver');
  ok(/catch \(Exception ex\)\s*\{\s*CloseOut\(\); warn = "ASIO non disponibile[\s\S]{0,120}outCh = outFmt\.Channels; outBase = MapByMask\(outFmt\); outMap = EffMap\(Config\);/.test(EN), 'ASIO non riuscito: si torna alla mappa e ai canali dell\'endpoint di Windows');
  ok(/outputBase = outBase/.test(EN) && /outputMap = outMap/.test(EN) && /ev = "outmap", outputMap = outMap/.test(EN), 'stato del motore: mappa di uscita effettiva (anche dopo il cambio dei sub)');
  ok(/Engine\.OutMapSelfTest\(Console\.WriteLine\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../engine/Program.cs'), 'utf8')), 'test del motore in CI: mappe di uscita ASIO e sub');
  const AJ = require('fs').readFileSync(require('path').join(__dirname, '../app/app.js'), 'utf8');
  ok(/\['Mappa uscite',st\.outputMap\.map/.test(AJ) && /case'outmap':/.test(AJ), 'Stato: riga «Mappa uscite» aggiornata');
  // mappa uscite ASIO configurabile (anche in Semplice): predefinita A, surround su 5-6, conflitti impediti
  ok(/const ASIO_DEF=\[0,1,2,3,6,7,4,5\]/.test(AJ) && /asioMap:asioMapNow\(\)/.test(AJ), 'ASIO: mappa predefinita ordine A inviata al motore');
  ok(/data-asio-map/.test(AJ) && /già usata da un\\'altra cassa/.test(AJ) && /asio-map-reset/.test(AJ), 'ASIO: menù per cassa, conflitti impediti, ritorno all\'ordine standard');
  ok(/AsioMap\(8, new\[\] \{ 0, 1, 2, 3, 4, 5, -1, -1 \}\)/.test(EN) && /AsioMap\(ch, asioMap\)/.test(EN), 'motore: mappa personalizzata con surround sulle uscite 5-6, test in --test-upmix');
  const IH = require('fs').readFileSync(require('path').join(__dirname, '../app/index.html'), 'utf8');
  ok(/id="asioMapPanel"/.test(IH) && !/class="panel adv" id="asioMapPanel"/.test(IH) && /surround sinistro su Uscita 5/.test(IH), 'ASIO: scelta uscite nella pagina Input, visibile anche in Semplice');
  // issue #10: Linux/CamillaDSP, la pagina con la scelta della scheda non compariva prima della prima calibrazione
  ok(/\(cal\|\|camMode\(\)\)&&\['sinottico','Sinottico'\]/.test(AJ) && /\(cal\|\|camMode\(\)\)&&\['motore','Input'\]/.test(AJ), 'CamillaDSP: pagine Sinottico e Input sempre nel menu, anche senza calibrazioni');
  ok(/\(cal\|\|camMode\(\)\)&&\['rta','Analizzatore'\]/.test(AJ), 'CamillaDSP: anche l\'Analizzatore subito nel menu');
  ok(/!savedSlots\(\)\.length&&\(v==='dsp'\|\|\(\(v==='motore'\|\|v==='sinottico'\|\|v==='rta'\)&&!camMode\(\)\)\)/.test(AJ), 'CamillaDSP: Sinottico, Input e Analizzatore non rimandano alla Calibrazione senza slot');
  ok(/function camOut\(\)/.test(CU) && /\$\{cam\?camOut\(\)/.test(CU) && /case'camout':if\(A\.camPick\)A\.camPick\(t\.value\)/.test(CU) && /camPick,get CAMDEV\(\)/.test(AJ), 'CamillaDSP: uscita scelta anche nel passo Impianto');
  ok(/case'camdevs':[^\n]*__calRefresh/.test(AJ), 'CamillaDSP: l\'elenco delle schede aggiorna anche la procedura');
  ok(/if\(!D\.cam\.playback\)\{toast\([^\n]*?\);ENG\(\{cmd:'devices'\}\);if\(curView\(\)!=='calibrazione'\)location\.hash='motore'/.test(AJ), 'CamillaDSP: «Avvia» senza uscita porta dove si sceglie');
  const CE = require('fs').readFileSync(require('path').join(__dirname, '../app/camengine.js'), 'utf8');
  ok(/call\('GetVersion'\)/.test(CE) && /parseInt\(v, 10\) !== 4/.test(CE) && /verOk = false;/.test(CE), 'CamillaDSP: versione 4 controllata (la 5 beta viene segnalata)');
  ok(/camilladsp-linux-pulseaudio-amd64/.test(AJ) && /unknown variant `\?Pulse/.test(AJ), 'CamillaDSP Linux: si scarica la versione con PulseAudio; quella solo ALSA viene spiegata');
  const CI = require('fs').readFileSync(require('path').join(__dirname, '../.github/workflows/ci.yml'), 'utf8');
  ok(/camilladsp\/releases\/download\/v4\.1\.3\//.test(CI) && /releases\/tag\/v4\.1\.3/.test(AJ), 'CamillaDSP: la versione consigliata (4.1.3) è quella provata nei controlli automatici');
  { // selettore dei sub: con la correzione in corso usa la mappa vera dell'uscita, non l'ordine della scheda virtuale
    ok(/nOut=base\?base\.length:/.test(CU) && /ord=base\|\|window\.CinemaCamilla\.orderOf/.test(CU), 'sub: selettore basato sulla mappa di uscita del motore');
    const base = [0, 1, 2, 3, 6, 7, 4, 5], lay = [0, 1, 2, 3, 4, 5];   // ASIO 8 canali, impianto 5.1
    const free = base.map((k, j) => (k >= 0 && lay.includes(k)) ? -1 : j).filter(j => j >= 0);
    ok(JSON.stringify(free) === '[4,5]', 'sub: 5.1 su ASIO 8 canali → libere le uscite 5 e 6 (come nel manuale)');
    const vin6 = CC.orderOf('wav', 6), freeOld = [0, 1, 2, 3, 4, 5, 6, 7].map(j => { const k = vin6[j]; return k != null && k >= 0 && lay.includes(k) ? -1 : j }).filter(j => j >= 0);
    ok(JSON.stringify(freeOld) !== JSON.stringify(free), 'sub: con ingresso virtuale a 6 canali il vecchio calcolo dava uscite diverse (conflitto corretto)');
  }
}
