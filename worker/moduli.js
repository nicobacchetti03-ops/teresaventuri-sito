// Worker "teresaventuri-moduli": moduli del sito, archivio richieste e registro gift card.
// Route: teresaventuri.it/api/*  (pubblica, con Turnstile)  ·  teresaventuri.it/riservato/api/*  (Area riservata, dietro Cloudflare Access)
// Bindings: EMAIL (send_email, destinazione fissa), TURNSTILE_SECRET (secret), DB (D1 "teresaventuri-moduli"),
//           ACCESS_TEAM (es. restless-shape-0d6d.cloudflareaccess.com), ACCESS_AUD (tag "aud" dell'applicazione Access).
// Invio a indirizzo verificato con Cloudflare Email Service: gratuito e senza quote.

const FROM = { email: 'sito@teresaventuri.it', name: 'Sito Teresa Venturi' };
const TO = 'venturiteresa@gmail.com';
const ORIGIN_OK = o => /^https:\/\/((www\.)?teresaventuri\.it|([a-z0-9-]+\.)?teresaventuri\.pages\.dev)$/.test(o || '');
const LABELS = {
  nome: 'Nome', email: 'Email', interesse: 'Ti interessa', sede: 'Dove preferisce', messaggio: 'Messaggio', privacy: 'Privacy',
  richiedente: 'Richiesta da', contatto: 'Contatto di chi regala', regalo: 'Regalo', tema: 'Tema', destinatario: 'Per',
  da_parte_di: 'Da parte di', email_gift_card: 'Email a cui inviare la gift card',
  codice: 'Codice', valida_per: 'Valida per', acquistata_da: 'Acquistata da', emessa_il: 'Emessa il', valida_fino_al: 'Valida fino al',
};
const STATI_RICHIESTA = ['nuova', 'gestita', 'archiviata'];
const STATI_GIFT = ['valida', 'usata', 'annullata'];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = s => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(String(s || '').trim());
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const itDate = s => isDate(s) ? s.split('-').reverse().join('/') : String(s || '');
const clip = (s, n) => String(s ?? '').trim().slice(0, n);

function cors(origin) {
  return ORIGIN_OK(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept', 'Vary': 'Origin' } : {};
}
const json = (body, status = 200, origin = '') => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors(origin) } });

async function sendMail(env, subject, rows, replyTo) {
  const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n') + '\n\n— Inviato dal sito teresaventuri.it';
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#2b1d17">
<p style="font-size:18px;margin:0 0 16px"><b>${esc(subject)}</b></p>
<table cellpadding="8" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="vertical-align:top;color:#6e6157;border-bottom:1px solid #eee;white-space:nowrap">${esc(k)}</td><td style="border-bottom:1px solid #eee">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
<p style="color:#6e6157;font-size:13px;margin-top:20px">Inviato dal sito teresaventuri.it · Archivio completo nell'Area riservata: https://teresaventuri.it/riservato/${replyTo ? ' · Premi «Rispondi» per scrivere direttamente a ' + esc(replyTo) : ''}</p></div>`;
  try { await env.EMAIL.send({ from: FROM, to: TO, ...(replyTo ? { replyTo: replyTo.trim() } : {}), subject, text, html }); return true; }
  catch (e) { console.log('send failed', e && (e.code || e.message)); return false; }
}

/* ---------- Cloudflare Access: verifica del token (RS256) ---------- */
let jwks = null, jwksAt = 0;
const b64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function accessUser(request, env) {
  let token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) { const m = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)CF_Authorization=([^;]+)/); token = m && m[1]; }
  if (!token) return null;
  const [h, p, s] = token.split('.'); if (!s) return null;
  try {
    const head = JSON.parse(new TextDecoder().decode(b64u(h)));
    const body = JSON.parse(new TextDecoder().decode(b64u(p)));
    if (!jwks || Date.now() - jwksAt > 3600e3) { jwks = (await fetch(`https://${env.ACCESS_TEAM}/cdn-cgi/access/certs`).then(r => r.json())).keys; jwksAt = Date.now(); }
    const jwk = jwks.find(k => k.kid === head.kid); if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(s), new TextEncoder().encode(h + '.' + p));
    const aud = Array.isArray(body.aud) ? body.aud : [body.aud];
    if (!ok || !aud.includes(env.ACCESS_AUD) || body.exp * 1000 < Date.now() || body.iss !== `https://${env.ACCESS_TEAM}`) return null;
    return body.email || 'utente';
  } catch { return null; }
}

/* ---------- Modulo pubblico ---------- */
async function modulo(request, env, origin) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, origin);
  if (!ORIGIN_OK(origin)) return json({ ok: false, error: 'origin' }, 403, origin);
  let data = {};
  try {
    const type = request.headers.get('Content-Type') || '';
    data = type.includes('application/json') ? await request.json() : Object.fromEntries((await request.formData()).entries());
  } catch { return json({ ok: false, error: 'formato' }, 400, origin); }
  if (String(data._gotcha || '').trim()) return json({ ok: true }, 200, origin); // trappola per i bot

  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET); form.append('response', String(data['cf-turnstile-response'] || ''));
  const ip = request.headers.get('CF-Connecting-IP'); if (ip) form.append('remoteip', ip);
  const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then(r => r.json()).catch(() => ({ success: false }));
  if (!check.success) return json({ ok: false, error: 'verifica' }, 403, origin);

  const subject = clip(data._subject || 'Richiesta dal sito', 120);
  const clean = Object.fromEntries(Object.entries(data).filter(([k, v]) => !k.startsWith('_') && k !== 'cf-turnstile-response' && String(v).trim() !== '').slice(0, 30).map(([k, v]) => [k, clip(v, 3000)]));
  const rows = Object.entries(clean).map(([k, v]) => [LABELS[k] || k, v]);
  if (!rows.length) return json({ ok: false, error: 'vuoto' }, 400, origin);
  const replyTo = [clean.email, clean.contatto].find(isEmail);
  const tipo = clean.regalo || clean.email_gift_card ? 'gift card' : 'contatto';

  let id = null;
  try {
    const r = await env.DB.prepare('INSERT INTO richieste (tipo, oggetto, nome, contatto, dati) VALUES (?,?,?,?,?) RETURNING id')
      .bind(tipo, subject, clean.nome || clean.richiedente || '', clean.email || clean.contatto || '', JSON.stringify(rows)).first();
    id = r && r.id;
  } catch (e) { console.log('db insert failed', e && e.message); }
  const sent = await sendMail(env, subject, rows, replyTo);
  if (id) await env.DB.prepare('UPDATE richieste SET email_ok=? WHERE id=?').bind(sent ? 1 : 0, id).run().catch(() => {});
  if (!sent && !id) return json({ ok: false, error: 'invio' }, 502, origin);
  return json({ ok: true }, 200, origin);
}

/* ---------- Area riservata ---------- */
const giftOut = g => {
  const oggi = new Date().toISOString().slice(0, 10);
  return { ...g, stato_attuale: g.stato === 'valida' && g.scadenza < oggi ? 'scaduta' : g.stato };
};

async function riservato(request, env, path) {
  const user = await accessUser(request, env);
  if (!user) return json({ ok: false, error: 'accesso' }, 401);
  const m = request.method, DB = env.DB;
  let body = {};
  if (m === 'POST' || m === 'DELETE') { try { body = await request.json(); } catch { body = {}; } }

  if (path === 'riepilogo' && m === 'GET') {
    const r = await DB.prepare("SELECT (SELECT COUNT(*) FROM richieste WHERE stato='nuova') nuove, (SELECT COUNT(*) FROM giftcard WHERE stato='valida' AND scadenza >= date('now')) valide").first();
    return json({ ok: true, utente: user, ...r });
  }

  if (path === 'richieste' && m === 'GET') {
    const u = new URL(request.url), stato = u.searchParams.get('stato');
    const q = STATI_RICHIESTA.includes(stato)
      ? DB.prepare('SELECT * FROM richieste WHERE stato=? ORDER BY id DESC LIMIT 300').bind(stato)
      : DB.prepare("SELECT * FROM richieste WHERE stato!='archiviata' ORDER BY id DESC LIMIT 300");
    const { results } = await q.all();
    return json({ ok: true, richieste: results.map(r => ({ ...r, dati: JSON.parse(r.dati || '[]') })) });
  }
  let mm = path.match(/^richieste\/(\d+)$/);
  if (mm) {
    const id = Number(mm[1]);
    if (m === 'POST') {
      if (!STATI_RICHIESTA.includes(body.stato)) return json({ ok: false, error: 'stato' }, 400);
      await DB.prepare('UPDATE richieste SET stato=? WHERE id=?').bind(body.stato, id).run();
      return json({ ok: true });
    }
    if (m === 'DELETE') { await DB.prepare('DELETE FROM richieste WHERE id=?').bind(id).run(); return json({ ok: true }); }
  }

  if (path === 'giftcard' && m === 'GET') {
    const q = clip(new URL(request.url).searchParams.get('q'), 80);
    const like = '%' + q.replace(/[%_]/g, '') + '%';
    const { results } = await (q
      ? DB.prepare('SELECT * FROM giftcard WHERE codice LIKE ? OR destinatario LIKE ? OR acquistata_da LIKE ? OR da_parte_di LIKE ? ORDER BY emessa_il DESC, creata DESC LIMIT 300').bind(like, like, like, like)
      : DB.prepare('SELECT * FROM giftcard ORDER BY emessa_il DESC, creata DESC LIMIT 300')).all();
    return json({ ok: true, giftcard: results.map(giftOut) });
  }
  if (path === 'giftcard' && m === 'POST') {
    const g = {
      codice: clip(body.codice, 20).toUpperCase(), emessa_il: clip(body.emessa_il, 10), scadenza: clip(body.scadenza, 10),
      regalo: clip(body.regalo, 200), destinatario: clip(body.destinatario, 120), da_parte_di: clip(body.da_parte_di, 120),
      acquistata_da: clip(body.acquistata_da, 160), tema: clip(body.tema, 60), note: clip(body.note, 500),
    };
    if (!/^TV-[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(g.codice) || !isDate(g.emessa_il) || !isDate(g.scadenza) || !g.destinatario) return json({ ok: false, error: 'dati' }, 400);
    try {
      await DB.prepare('INSERT INTO giftcard (codice, emessa_il, scadenza, regalo, destinatario, da_parte_di, acquistata_da, tema, note, emessa_da) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .bind(g.codice, g.emessa_il, g.scadenza, g.regalo, g.destinatario, g.da_parte_di, g.acquistata_da, g.tema, g.note, user).run();
    } catch (e) {
      if (/UNIQUE|constraint/i.test(e && e.message)) return json({ ok: false, error: 'duplicato' }, 409);
      throw e;
    }
    const sent = await sendMail(env, `Gift card emessa ${g.codice}`, [
      ['Codice', g.codice], ['Valida per', g.regalo], ['Per', g.destinatario], ['Da parte di', g.da_parte_di], ['Acquistata da', g.acquistata_da],
      ['Emessa il', itDate(g.emessa_il)], ['Valida fino al', itDate(g.scadenza)], ['Tema', g.tema], ['Emessa da', user],
    ].filter(([, v]) => v));
    return json({ ok: true, email: sent });
  }
  mm = path.match(/^giftcard\/(TV-[A-Za-z0-9]{3}-[A-Za-z0-9]{3})$/);
  if (mm) {
    const codice = mm[1].toUpperCase();
    if (m === 'GET') {
      const g = await DB.prepare('SELECT * FROM giftcard WHERE codice=?').bind(codice).first();
      return g ? json({ ok: true, giftcard: giftOut(g) }) : json({ ok: false, error: 'non_trovata' }, 404);
    }
    if (m === 'POST') {
      if (!STATI_GIFT.includes(body.stato)) return json({ ok: false, error: 'stato' }, 400);
      const usata = body.stato === 'usata' ? (isDate(body.usata_il) ? body.usata_il : new Date().toISOString().slice(0, 10)) : null;
      const r = await DB.prepare('UPDATE giftcard SET stato=?, usata_il=?, note=COALESCE(?, note) WHERE codice=?')
        .bind(body.stato, usata, body.note == null ? null : clip(body.note, 500), codice).run();
      return r.meta.changes ? json({ ok: true }) : json({ ok: false, error: 'non_trovata' }, 404);
    }
  }
  return json({ ok: false, error: 'not_found' }, 404);
}

export default {
  // Ogni giorno: cancella le richieste più vecchie di 12 mesi (come promesso nell'informativa privacy).
  async scheduled(event, env) {
    await env.DB.prepare("DELETE FROM richieste WHERE creata < strftime('%Y-%m-%dT%H:%M:%SZ','now','-12 months')").run();
  },
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    try {
      if (url.pathname === '/api/modulo') return await modulo(request, env, origin);
      if (url.pathname.startsWith('/riservato/api/')) return await riservato(request, env, url.pathname.slice('/riservato/api/'.length).replace(/\/$/, ''));
    } catch (e) {
      console.log('errore', e && e.message);
      return json({ ok: false, error: 'server' }, 500, origin);
    }
    return json({ ok: false, error: 'not_found' }, 404, origin);
  },
};
