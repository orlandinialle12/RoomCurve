// Indice dell'Aiuto: dal testo del manuale (it.html, en.html e, quando è stato riletto, de.html; finché è una bozza resta in bozza-de/ e nel programma non entra) e dalle domande comuni (domande.txt) ad app/aiuto-manuale.js.
// Uso: node manuale/indice.js [--controlla]. La versione è quella di package.json: a ogni versione si rifà e la prova in test/aiuto.js lo controlla.
'use strict';
const fs = require('fs'), path = require('path'), Q = __dirname, OUT = path.join(Q, '../app/aiuto-manuale.js'), LL = ['it', 'en', 'de'];
const V = require('../package.json').version;
const pulisci = t => t.replace(/<br ?\/?>/g, ' ').replace(/<b>/g, '\x01').replace(/<\/b>/g, '\x02').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&(?!amp;|lt;|gt;)/g, '&amp;').replace(/\s+/g, ' ').trim().replace(/\x01/g, '<b>').replace(/\x02/g, '</b>');
const file = (l, bozze) => [l + '.html', ...(bozze ? ['bozza-' + l + '/' + l + '.html'] : [])].map(f => path.join(Q, f)).find(f => fs.existsSync(f));
function blocchi(l, bozze) {   // [tipo, testo]: 0 paragrafo, 1 punto di elenco, 2 capitolo, 3 parte, 4 titoletto
  const h = fs.readFileSync(file(l, bozze), 'utf8').replace(/<figure.*?<\/figure>/gs, ''), o = [];
  for (const m of h.matchAll(/<(h2|h3|h4|p|li|tr)\b([^>]*)>(.*?)<\/\1>/gs)) {
    if (/class="(sub|foot)"/.test(m[2]) || m[1] === 'tr' && /<th/.test(m[3])) continue;
    const t = m[1] === 'tr' ? [...m[3].matchAll(/<td[^>]*>(.*?)<\/td>/gs)].map(x => pulisci(x[1])).join(' · ') : pulisci(m[3]);
    if (t) o.push([{ h2: 2, h3: 3, h4: 4, p: 0, li: 1, tr: 1 }[m[1]], t]);
  }
  return o;
}
function crea(bozze) {
  const D = { v: V }, CI = LL.filter(l => file(l, bozze)); for (const l of CI) D[l] = blocchi(l, bozze);
  const forma = l => D[l].map(b => b[0]).join('');
  for (const l of CI) if (forma(l) !== forma('it')) { let i = 0; while (forma(l)[i] === forma('it')[i]) i++; throw new Error(`manuale ${l}: diverso dall'italiano al pezzo ${i}: «${(D[l][i] || [])[1]}» / «${(D.it[i] || [])[1]}»`); }
  // domande.txt: righe «> inizio del pezzo italiano», poi it:, en:, de: con le domande separate da ;  (la prima è quella mostrata). ★ = in apertura
  const nudi = D.it.map(b => b[1].replace(/<\/?b>/g, '')); D.q = []; let c = null;
  for (const r of fs.readFileSync(path.join(Q, 'domande.txt'), 'utf8').split('\n')) {
    if (/^>/.test(r)) { const s = r.replace(/^>\s*/, '').replace(/★\s*$/, '').trim(), k = nudi.map((t, i) => t.startsWith(s) ? i : -1).filter(i => i >= 0); if (k.length !== 1) throw new Error(`domande: «${s}» si trova ${k.length} volte`); D.q.push(c = { i: k[0], ...( /★/.test(r) ? { p: 1 } : {}) }); }
    else { const m = r.match(/^(it|en|de):\s*(.+)$/); if (m) c[m[1]] = m[2].split(';').map(x => x.trim()).filter(Boolean); }
  }
  for (const q of D.q) for (const l of LL) if (!q[l] || !q[l].length) throw new Error('domande: manca ' + l + ' per ' + nudi[q.i].slice(0, 40));
  return '// Fatto da manuale/indice.js: non modificare a mano\nwindow.RC_MANUALE=' + JSON.stringify(D) + ';\n';
}
if (require.main === module) { const t = crea(); fs.writeFileSync(OUT, t); console.log(OUT, Math.round(Buffer.byteLength(t) / 1024) + ' KB', V); }
module.exports = { crea, blocchi, OUT };
