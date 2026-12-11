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
  ok(pol.length === 1 && pol[0].k === 4, 'polarità: trovata la cassa collegata al contrario ' + JSON.stringify(pol));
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
  ok(at(CAL.designFIR(peak, o), 78) < -5, 'FIR: il picco stretto a 78 Hz si taglia ancora');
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

(async () => {
  console.log('Export SigmaStudio / ADAU');
  const saved = [];
  global.window = { CinemaDSP: DSP, CinemaCal: {}, cabina: { saveBundle: async bundle => { saved.push(bundle); return 'SigmaStudio test'; } } };
  require('../app/rew.js');
  const REW = global.window.RCRew;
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

  console.log(`\n${n - fail}/${n} controlli superati`);
  process.exit(fail ? 1 : 0);
})().catch(err => { console.error(err); process.exit(1); });
