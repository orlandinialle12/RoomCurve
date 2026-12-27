/* RoomCurve - Esperto: accanto a ogni parola difficile una riga in parole semplici che dice a cosa serve. Le righe si aggiungono qui, in un posto solo:
   [dove (selettore), testo, posizione]. In Semplice queste parole non compaiono. Solo testi: nessun calcolo.
   RoomCurve - Expert mode: next to every technical word, one plain line saying what it is for. */
(function (root) {
  'use strict';
  const W = [
    ['#calView select[data-v="mode"]', 'FIR ed EQ sono due modi di fare i filtri che correggono il suono. Se non sai quale, lascia «fase minima»: è quella consigliata.'],
    ['#calView input[data-v="mb"]', 'Quanto la correzione può alzare il suono dove manca. Di serie 6: le protezioni lo riducono dove serve. Più alto affatica casse e amplificatore.', 1],
    ['#calView input[data-v="fmix"]', 'La fase dice se bassi e medi partono insieme. Si corregge solo in basso, dove la stanza la rovina di più.', 1],
    ['#calView input[data-v="bmon"]', 'Le casse piccole fanno fatica con i bassi: qui li suona il subwoofer al posto loro.', 2],
    ['#dspView #bmX', 'Incrocio: sotto questo numero suona il subwoofer, sopra le casse. 80 va bene quasi sempre.', 1],
    ['#dspView #bmT', 'LFE è il canale dei bassi dei film. 10 è il valore giusto per i film: di solito non si tocca.', 1],
    ['#dspView #hmU', 'All Channels fa suonare la musica stereo su tutte le casse.', 1],
    ['#dspView #lmC', 'Il limitatore ferma i picchi troppo forti prima che distorcano. −1 va bene.', 1],
    ['#dspView .d-ch > .scroll', 'Livello: più forte o più piano. Ritardo: quanto la cassa aspetta le altre. Incrocio: sotto quale nota i bassi vanno al subwoofer. Fase: gira + e −. Muto: la cassa tace. Solo: suona solo lei. Se non sai cosa toccare, lascia com\'è.', 0],
    ['#dspView .d-head > .row', 'DSP: qui il suono si regola a mano. Un banco è un posto dove è salvata una calibrazione.', 0],
    ['#rtaView [data-r="cycle"], #rtaView [data-r="cyclestop"]', 'Il rumore rosa è un fruscio con tutte le note alla stessa forza: serve a controllare le casse una per una.', 2],
    ['#calView [data-v="exptaps"]', 'I taps dicono quanto è lungo un filtro FIR: più sono, più precisi sono i bassi.', 2]
  ];
  const app = () => root.__app, exp = () => { const a = app(); return !!(a && a.D && a.D.ui === 'expert'); };
  function apply() {
    if (!exp()) return;
    for (const [q, t, up] of W) for (const e of document.querySelectorAll(q)) {
      let x = e; if (up === 1) x = e.closest('.f2c,.f3') || e.parentNode; else if (up === 2) x = e.closest('label,.row') || e;
      if (x.parentNode.querySelector(`:scope > .diz[data-p="${CSS.escape(q)}"]`)) continue;
      const p = document.createElement('p'); p.className = 'diz'; p.dataset.p = q; p.textContent = (root.RC_tr || (s => s))(t); let k = x; while (k.nextElementSibling && k.nextElementSibling.matches('.diz,.selfull')) k = k.nextElementSibling; k.after(p);
    }
  }
  root.RCParole = { apply, W };
  if (typeof document !== 'undefined') document.addEventListener('DOMContentLoaded', () => { const mo = new MutationObserver(apply); for (const id of ['calView', 'dspView', 'rtaView']) { const e = document.getElementById(id); if (e) mo.observe(e, { childList: true }); } });
})(typeof window !== 'undefined' ? window : globalThis);
