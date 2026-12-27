// RoomCurve - prova dell'Aiuto: indice uguale al manuale della versione, solo pezzi veri, domande comuni e domande libere nelle tre lingue. Uso: node test/aiuto.js
'use strict';
const fs = require('fs'), path = require('path'), A = require('../app/aiuto.js'), I = require('../manuale/indice.js');
let n = 0, fail = 0; const ok = (c, m) => { n++; if (!c) { fail++; console.log('  NO  ' + m); } };
ok(fs.readFileSync(I.OUT, 'utf8') === I.crea(), 'indice vecchio: lancia «node manuale/indice.js»');
const w = {}; new Function('window', fs.readFileSync(I.OUT, 'utf8'))(w); ok(!!w.RC_MANUALE.de === fs.existsSync(path.join(__dirname, '../manuale/de.html')), 'il tedesco entra solo quando è stato riletto');
const wb = {}; new Function('window', I.crea(true))(wb); const M = wb.RC_MANUALE;   // con le bozze: così anche il tedesco si prova ok(M.v === require('../package.json').version, 'indice della stessa versione del programma');
const src = fs.readFileSync(path.join(__dirname, '../app/aiuto.js'), 'utf8'); ok(!/fetch\(|XMLHttpRequest|WebSocket|https?:\/\/(?!discord\.gg\/nB8nzaXsCv|github\.com\/orlandinialle12\/RoomCurve\/issues\/new')/.test(src), 'niente internet');
const nudo = t => t.replace(/<\/?b>/g, '').replace(/^… | …$/g, '');
const giro = (file, l, ix) => { let g = 0, p = 0; const S = JSON.parse(fs.readFileSync(path.join(__dirname, file), 'utf8'))[l]; for (const [q, att] of S) { const o = A.cerca(ix, q); if (att ? o.ok && att.includes(o.r[0].p.i) : !o.ok) g++; else if (att && !o.ok && o.v.some(t => (M.q.find(x => x[l][0] === t) || {}).i != null && att.includes(M.q.find(x => x[l][0] === t).i))) p++; } return [g, p, S.length]; };
for (const l of ['it', 'en', 'de'].filter(l => M[l])) {
  const D = A.domande(M, l), ix = A.prepara(M[l], D), testi = M[l].map(b => nudo(b[1])); let c = 0, tot = 0;
  ok(ix.P.every(p => testi[p.i].includes(nudo(p.t))), l + ': ogni pezzo è testo del manuale, parola per parola');
  ok(ix.P.every(p => (p.t.match(/<b>/g) || []).length === (p.t.match(/<\/b>/g) || []).length), l + ': grassetti chiusi');
  for (const d of D) for (const t of d.t) { tot++; const o = A.cerca(ix, t); if (o.ok && o.r[0].p.i === d.i) c++; else console.log('      ', l, t); }
  ok(c === tot, `${l}: domande comuni al punto giusto ${c}/${tot}`);
  for (const [f, min] of [['aiuto-domande.json', .94], ['aiuto-domande-nuove.json', .75], ['aiuto-domande-finali.json', .7]]) { const [g, p, t] = giro(f, l, ix); console.log(`  ${l} ${f}: ${g}/${t} giuste subito, altre ${p} fra le proposte`); ok(g / t >= min, `${l} ${f}: ${g}/${t}`); }
  // scritte in fretta, senza accenti o con errori: al primo colpo, e se non è sicuro tre domande vere fra cui scegliere
  { const S = JSON.parse(fs.readFileSync(path.join(__dirname, 'aiuto-scritte-male.json'), 'utf8'))[l], nudi = M.it.map(b => nudo(b[1])); let g = 0, t = 0;
    for (const k in S) for (const [q, att] of S[k]) { t++; const o = A.cerca(ix, q); if (o.ok && att.some(x => nudi[o.r[0].p.i].startsWith(x))) g++; ok(o.v.length === 3 && new Set(o.v).size === 3 && o.v.every(v => D.some(d => d.t[0] === v)), l + ': tre domande vicine per «' + q + '»'); }
    console.log(`  ${l} scritte male: ${g}/${t} giuste subito`); ok(g / t >= .92, l + ': domande scritte male ' + g + '/' + t); }
  ok(!A.cerca(ix, '').ok && !A.cerca(ix, '???').ok && !A.cerca(ix, 'zzz qqq').ok && !A.cerca(ix, '<img src=x onerror=alert(1)>').ok, l + ': domande vuote o senza senso');
}
console.log(`Aiuto: ${n - fail}/${n} controlli superati`); process.exitCode = fail ? 1 : 0;
