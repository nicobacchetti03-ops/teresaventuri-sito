/* Area riservata: archivio richieste e registro gift card (API /riservato/api/*, protette da Cloudflare Access). */
(() => {
  const API = '/riservato/api/';
  const $ = (sel, el = document) => el.querySelector(sel);
  const h = (tag, attrs = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
    return el;
  };
  const itDate = s => { const m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const itDateTime = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }); };
  const isEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim());
  const telOf = s => { const d = String(s || '').replace(/[^\d+]/g, ''); return d.length >= 6 ? d : ''; };

  async function call(path, opts = {}) {
    let r;
    try {
      r = await fetch(API + path, { credentials: 'same-origin', redirect: 'manual', ...opts, headers: { Accept: 'application/json', ...(opts.body ? { 'Content-Type': 'application/json' } : {}) } });
    } catch { throw new Error('rete'); }
    if (r.type === 'opaqueredirect' || r.status === 401) throw new Error('sessione');
    let data = null; try { data = await r.json(); } catch {}
    if (!data) throw new Error('rete');
    if (!data.ok) { const e = new Error(data.error || 'errore'); e.status = r.status; throw e; }
    return data;
  }
  const errText = e => e.message === 'sessione' ? 'La sessione è scaduta: ricarica la pagina e accedi di nuovo.'
    : e.message === 'rete' ? 'Non riesco a raggiungere l\'archivio. Controlla la connessione e riprova.' : 'Qualcosa non ha funzionato. Riprova tra poco.';

  /* ---------- Hub: contatori ---------- */
  const hub = $('[data-rv-hub]');
  if (hub) call('riepilogo').then(d => {
    const set = (k, n, word) => { const el = $(`[data-count="${k}"]`); if (el && n > 0) { el.textContent = `${n} ${word}`; el.hidden = false; } };
    set('richieste', d.nuove, d.nuove === 1 ? 'nuova' : 'nuove');
    set('registro', d.valide, d.valide === 1 ? 'valida' : 'valide');
  }).catch(() => {});

  /* ---------- Richieste ---------- */
  const rq = $('[data-rv-richieste]');
  if (rq) {
    const list = $('[data-list]', rq), status = $('[data-status]', rq);
    let filtro = 'nuova';
    const STATO = { nuova: 'Da gestire', gestita: 'Gestita', archiviata: 'Archiviata' };

    function card(r) {
      const contatto = r.contatto || '';
      const mail = isEmail(contatto) ? contatto.trim() : ((r.dati || []).find(([k, v]) => isEmail(v)) || [])[1];
      const tel = !isEmail(contatto) && telOf(contatto);
      const actions = h('div', { class: 'rv-actions' });
      if (mail) actions.append(h('a', { class: 'btn btn--primary btn--sm', href: `mailto:${mail}?subject=${encodeURIComponent('Re: ' + (r.oggetto || 'la tua richiesta'))}` }, 'Rispondi via email'));
      if (tel) actions.append(h('a', { class: 'btn btn--secondary btn--sm', href: `https://wa.me/${tel.replace(/^\+/, '').replace(/^(?!39)(3\d{8,9})$/, '39$1')}`, target: '_blank', rel: 'noopener' }, 'Scrivi su WhatsApp'));
      const move = (stato, label) => h('button', { class: 'btn btn--secondary btn--sm', type: 'button', onclick: async ev => {
        ev.target.disabled = true;
        try { await call(`richieste/${r.id}`, { method: 'POST', body: JSON.stringify({ stato }) }); load(); }
        catch (e) { ev.target.disabled = false; status.textContent = errText(e); }
      } }, label);
      if (r.stato === 'nuova') actions.append(move('gestita', 'Segna come gestita'));
      else actions.append(move('nuova', 'Riporta tra quelle da gestire'));
      if (r.stato !== 'archiviata') actions.append(move('archiviata', 'Archivia'));
      const del = h('button', { class: 'btn btn--ghost btn--sm rv-del', type: 'button', onclick: async ev => {
        const b = ev.target;
        if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Conferma: elimina per sempre'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Elimina'; } }, 5000); return; }
        b.disabled = true;
        try { await call(`richieste/${r.id}`, { method: 'DELETE' }); load(); } catch (e) { b.disabled = false; status.textContent = errText(e); }
      } }, 'Elimina');
      actions.append(del);

      return h('article', { class: 'rv-item' + (r.stato === 'nuova' ? ' is-new' : '') },
        h('div', { class: 'rv-item__head' },
          h('span', { class: 'rv-badge rv-badge--' + (r.tipo === 'gift card' ? 'gift' : 'msg') }, r.tipo === 'gift card' ? 'Gift card' : 'Contatto'),
          h('span', { class: 'rv-badge rv-badge--' + r.stato }, STATO[r.stato] || r.stato),
          h('time', { datetime: r.creata }, itDateTime(r.creata)),
          !r.email_ok && h('span', { class: 'rv-warn' }, 'email non partita: c\'è solo qui')),
        h('h2', { class: 'rv-item__t' }, r.nome || 'Senza nome'),
        h('dl', { class: 'rv-dl' }, (r.dati || []).filter(([k]) => k !== 'Privacy').map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
        actions);
    }

    async function load() {
      status.textContent = 'Carico le richieste…';
      try {
        const d = await call('richieste' + (filtro ? `?stato=${filtro}` : ''));
        list.replaceChildren(...d.richieste.map(card));
        status.textContent = d.richieste.length ? '' : (filtro === 'nuova' ? 'Nessuna richiesta da gestire. Tutto in ordine.' : 'Nessuna richiesta qui.');
      } catch (e) { status.textContent = errText(e); }
    }
    rq.querySelectorAll('[data-filter]').forEach(b => b.addEventListener('click', () => {
      filtro = b.dataset.filter;
      rq.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      load();
    }));
    load();
  }

  /* ---------- Registro gift card ---------- */
  const rg = $('[data-rv-registro]');
  if (rg) {
    const list = $('[data-list]', rg), status = $('[data-status]', rg), out = $('[data-verify-out]', rg);
    const STATO = { valida: 'Valida', usata: 'Usata', annullata: 'Annullata', scaduta: 'Scaduta' };
    const badge = g => h('span', { class: 'rv-badge rv-badge--' + g.stato_attuale }, STATO[g.stato_attuale] + (g.stato_attuale === 'usata' && g.usata_il ? ' il ' + itDate(g.usata_il) : ''));

    function actions(g, after) {
      const wrap = h('div', { class: 'rv-actions' });
      const set = (stato, label, primary) => h('button', { class: `btn btn--${primary ? 'primary' : 'secondary'} btn--sm`, type: 'button', onclick: async ev => {
        ev.target.disabled = true;
        try { await call(`giftcard/${g.codice}`, { method: 'POST', body: JSON.stringify({ stato }) }); after(); }
        catch (e) { ev.target.disabled = false; status.textContent = errText(e); }
      } }, label);
      if (g.stato === 'valida') { wrap.append(set('usata', 'Segna come usata oggi', g.stato_attuale === 'valida')); wrap.append(set('annullata', 'Annulla')); }
      else wrap.append(set('valida', g.stato === 'usata' ? 'Annulla l\'utilizzo' : 'Riattiva'));
      return wrap;
    }
    const facts = g => h('dl', { class: 'rv-dl' },
      [['Per', g.destinatario], ['Valida per', g.regalo], ['Da parte di', g.da_parte_di], ['Acquistata da', g.acquistata_da],
       ['Emessa il', itDate(g.emessa_il)], ['Valida fino al', itDate(g.scadenza)], ['Note', g.note]].filter(([, v]) => v).map(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));

    async function verify(code) {
      code = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
      if (/^[A-Z0-9]{6}$/.test(code)) code = 'TV-' + code.slice(0, 3) + '-' + code.slice(3);
      else if (/^TV[A-Z0-9]{6}$/.test(code)) code = 'TV-' + code.slice(2, 5) + '-' + code.slice(5);
      if (!/^TV-[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(code)) { out.replaceChildren(h('p', { class: 'rv-msg rv-msg--bad' }, 'Il codice ha questa forma: TV-ABC-123.')); return; }
      out.replaceChildren(h('p', { class: 'rv-msg' }, 'Controllo…'));
      try {
        const { giftcard: g } = await call(`giftcard/${code}`);
        const verdict = { valida: ['ok', 'Valida: si può usare.'], usata: ['bad', 'Già usata.'], annullata: ['bad', 'Annullata: non è valida.'], scaduta: ['bad', `Scaduta il ${itDate(g.scadenza)}.`] }[g.stato_attuale];
        out.replaceChildren(h('div', { class: 'rv-item rv-verify-card' },
          h('div', { class: 'rv-item__head' }, h('strong', { class: 'rv-code' }, g.codice), badge(g)),
          h('p', { class: `rv-msg rv-msg--${verdict[0]}` }, verdict[1]), facts(g), actions(g, () => { verify(g.codice); load(); })));
      } catch (e) {
        out.replaceChildren(h('p', { class: 'rv-msg rv-msg--bad' }, e.status === 404 ? `Il codice ${code} non è nel registro: non è una gift card emessa da te.` : errText(e)));
      }
    }
    $('[data-verify]', rg).addEventListener('submit', e => { e.preventDefault(); verify(new FormData(e.target).get('codice')); });

    let q = '', timer;
    async function load() {
      status.textContent = 'Carico il registro…';
      try {
        const d = await call('giftcard' + (q ? '?q=' + encodeURIComponent(q) : ''));
        list.replaceChildren(...d.giftcard.map(g => h('article', { class: 'rv-item' },
          h('div', { class: 'rv-item__head' }, h('strong', { class: 'rv-code' }, g.codice), badge(g)),
          facts(g), actions(g, load))));
        status.textContent = d.giftcard.length ? `${d.giftcard.length} gift card` + (q ? ' trovate' : ' nel registro') : (q ? 'Nessuna gift card trovata.' : 'Il registro è vuoto: le gift card compaiono qui quando le emetti.');
      } catch (e) { status.textContent = errText(e); }
    }
    $('[data-search]', rg).addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(() => { q = e.target.value.trim(); load(); }, 300); });
    const pre = new URLSearchParams(location.search).get('codice'); if (pre) { $('[name=codice]', rg).value = pre; verify(pre); }
    load();
  }
})();
