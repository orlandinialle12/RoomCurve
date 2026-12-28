/* RoomCurve - Esperto: ogni pagina raggruppata per compito, e «? Spiegazioni» che accende e spegne i testi di aiuto in tutte le pagine.
   I riquadri sono quelli di sempre: qui si decide solo l'ordine. In Semplice non c'è niente di tutto questo. */
(function () {
  'use strict';
  // pagina -> dove si mette la fila delle schede (prima di questo elemento) e nomi; ogni riquadro dice la sua scheda con data-s="1", "2"…
  const P = {
    'sinottico': { at: '#v-sinottico .syntabs', n: ['Volume', 'Toni', 'Suono', 'Livelli', 'Stato e prove'] },
    'calibrazione:imp': { at: '#calView > .ovg2', n: ['Casse e subwoofer', 'La tua stanza · facoltativo', 'Come funziona'] },
    'calibrazione:esp': { at: '#calView > .ovg2', n: ['I quattro banchi', 'Esporta', 'Progetto e storico'] },
    'dsp': { at: '#dspView .dspg', n: ['Canali', 'Equalizzatore', 'Bassi e ascolto in casa'] },
    'calibrazione:geo': { at: '#calView .geot', n: ['Distanze', 'Casse e risonanze', 'Salva'] },
    'rta': { at: '#rtaView > .ovg', n: ['Rumore rosa', 'Lettura', 'Microfono'] },
    'cassa': { at: '#spkView .spkg', n: ['1 · Microfono e distanze', '2 · Misura', '3 · Risultato e salva'] },
    'impostazioni': { at: '#v-impostazioni > .ovg2', n: ['Aspetto', 'Ascolto e avvio', 'Dati e aggiornamenti', 'Aiuto', 'Browser e informazioni'] }
  };
  const app = () => window.__app, D = () => app() && app().D, exp = () => !!D() && D().ui === 'expert';
  const page = () => { const h = location.hash.slice(1) || 'motore'; return h === 'calibrazione' ? 'calibrazione:' + ((D() || {}).calib || {}).step : h; };
  // Le parti di una pagina stanno una sotto l'altra, a grandezza piena: la fila in alto porta a ognuna e segue lo scorrere.
  // Solo il cruscotto (Volume, Toni, Suono, Livelli, Stato) cambia riquadro, perché ogni sua parte è una voce del menu a sinistra.
  const pila = k => k !== 'sinottico';
  let busy = false;
  const why = () => !!(D() && D().why);
  const pulisci = v => { for (const e of (v || document).querySelectorAll('.psez')) e.remove(); for (const e of (v || document).querySelectorAll('.pila')) e.classList.remove('pila'); };
  function apply() {
    if (busy || !D()) return; busy = true;
    try {
      document.body.classList.toggle('nowhy', exp() && !why());
      const k = page(), g = P[k], at = g && document.querySelector(g.at), old = document.querySelectorAll('.xtabs');
      if (!exp() || !at || window.__noTabs) { old.forEach(x => x.remove()); document.querySelectorAll('.xoff,.xdup').forEach(x => x.classList.remove('xoff', 'xdup')); pulisci(); return; }
      const ps = [...at.querySelectorAll('[data-s]')], di = i => ps.filter(p => +p.dataset.s === i + 1 && !p.hidden && p.childElementCount), has = i => di(i).length > 0, giu = pila(k);
      D().tabs = D().tabs || {}; let cur = giu ? qui(ps) : D().tabs[k] || 1; if (!has(cur - 1)) cur = g.n.findIndex((_, i) => has(i)) + 1 || 1;
      let bar = at.previousElementSibling; if (!bar || !bar.classList.contains('xtabs')) { old.forEach(x => x.remove()); bar = document.createElement('div'); bar.className = 'tabbar xtabs'; bar.setAttribute('role', giu ? 'navigation' : 'tablist'); at.before(bar); } else old.forEach(x => { if (x !== bar) x.remove(); });
      const h = g.n.map((n, i) => has(i) ? `<button ${giu ? '' : 'role="tab" '}data-xt="${i + 1}">${n}</button>` : '').join('');
      if (bar.__h !== h) { bar.__h = h; bar.innerHTML = h; } segna(bar, cur, giu);
      if (giu) {
        ps.forEach(p => p.classList.remove('xoff', 'xdup')); at.classList.remove('xone'); at.classList.add('pila');
        // in ordine; il nome della parte si scrive solo se il suo primo riquadro non lo dice già
        g.n.forEach((n, i) => { const L = di(i); let t = at.querySelector(`:scope > .psez[data-ps="${i + 1}"]`); const h3 = L[0] && L[0].querySelector(':scope > h3'), serve = i > 0 && L.length && !(L.length === 1 && h3 && h3.textContent.trim().startsWith(n.replace(/ · .*/, '')));
          if (serve && !t) { t = document.createElement('h2'); t.className = 'psez'; t.dataset.ps = i + 1; t.textContent = n; at.append(t); } else if (!serve && t) t.remove(); if (t) t.style.order = i * 10; L.forEach(p => { p.classList.toggle('lungo', L.length === 1); if (p.parentElement === at) p.style.order = i * 10 + 1; }); });
        return;
      }
      for (const p of ps) { p.classList.toggle('xoff', +p.dataset.s !== cur); const t = p.querySelector(':scope > h3'); if (t) t.classList.toggle('xdup', t.textContent.trim() === g.n[p.dataset.s - 1]); }   // il titolo uguale alla scheda non si ripete
      // colonne o contenitori rimasti senza niente da mostrare
      for (const c of at.querySelectorAll(':scope > div:not([data-s])')) if (c.querySelector('[data-s]')) c.classList.toggle('xoff', ![...c.querySelectorAll('[data-s]')].some(p => +p.dataset.s === cur));
      at.classList.toggle('xone', [...at.querySelectorAll('[data-s]:not(.xoff)')].filter(p => !p.hidden).length === 1);
    } finally { busy = false; }
  }
  const segna = (bar, cur, giu) => bar.querySelectorAll('button').forEach(b => { const o = +b.dataset.xt === cur; b.classList.toggle('act', o); b.setAttribute(giu ? 'aria-current' : 'aria-selected', o); });
  // sotto a cosa si comincia a leggere: la fascia e il percorso, che stanno fermi
  const fermi = () => { const a = document.getElementById('strada'), f = document.getElementById('fascia'); return Math.max(a && !a.hidden && getComputedStyle(a).position === 'sticky' ? (parseFloat(getComputedStyle(a).top) || 0) + a.offsetHeight : 0, f && getComputedStyle(f).position === 'fixed' ? f.offsetHeight : 0); };
  const primo = (at, i) => at.querySelector(`.psez[data-ps="${i}"]`) || [...at.querySelectorAll(`[data-s="${i}"]`)].find(p => p.offsetParent !== null);
  // la parte che si sta leggendo; in fondo alla pagina è l'ultima
  function qui(ps) {
    const y = fermi() + 90, V = ps.filter(p => p.offsetParent !== null); if (!V.length || scrollY < 40) return 1;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4 && scelta) return scelta;
    const su = V.filter(p => p.getBoundingClientRect().top <= y).map(p => +p.dataset.s); return su.length ? Math.max(...su) : 1;
  }
  let scelta = 0, giro = 0;
  function vaiA(k, i) { const g = P[k], at = g && page() === k && document.querySelector(g.at); if (!at || !exp() || window.__noTabs) return; const e = primo(at, i); if (!e) return; scelta = i;
    scrollTo({ top: i === 1 ? 0 : Math.max(0, e.getBoundingClientRect().top + scrollY - fermi() - 14), behavior: 'instant' }); const b = document.querySelector('.xtabs'); if (b) segna(b, i, true); }
  window.addEventListener('scroll', () => { if (giro) return; giro = requestAnimationFrame(() => { giro = 0; const k = page(), g = P[k]; if (!g || !pila(k)) return; const at = document.querySelector(g.at), b = document.querySelector('.xtabs'); if (at && b) segna(b, qui([...at.querySelectorAll('[data-s]')]), true); }); }, { passive: true });
  window.addEventListener('wheel', () => { scelta = 0; }, { passive: true });
  const go = (k, i) => { D().tabs = D().tabs || {}; D().tabs[k] = i; app().save(); apply(); if (k === 'sinottico' && window.RCStrada) window.RCStrada.render(); window.dispatchEvent(new Event('resize')); if (pila(k)) { vaiA(k, i); setTimeout(() => vaiA(k, i), 140); } };
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-xt]'); if (b) { go(page(), +b.dataset.xt); return; }
    if (e.target.closest && e.target.closest('[data-why]')) { D().why = !D().why; app().save(); apply(); app().renderStatus && app().renderStatus(); window.dispatchEvent(new Event('resize')); }
  });
  window.addEventListener('hashchange', () => setTimeout(apply, 0));
  document.addEventListener('DOMContentLoaded', () => { const mo = new MutationObserver(() => { if (!busy) apply(); }); for (const id of ['calView', 'dspView', 'rtaView', 'spkView']) { const e = document.getElementById(id); if (e) mo.observe(e, { childList: true }); } });
  window.RCSchede = { apply, why, go };
})();
