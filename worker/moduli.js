// Worker "teresaventuri-moduli": riceve i moduli del sito e li manda per email a Teresa.
// Route: teresaventuri.it/api/*  ·  Bindings: EMAIL (send_email, destinazione fissa), TURNSTILE_SECRET (secret)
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
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = s => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(String(s || '').trim());

function cors(origin) {
  return ORIGIN_OK(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Accept', 'Vary': 'Origin' } : {};
}
const json = (body, status, origin) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(origin) } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin') || '';
    if (url.pathname !== '/api/modulo') return json({ ok: false, error: 'not_found' }, 404, origin);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (request.method !== 'POST') return json({ ok: false, error: 'method' }, 405, origin);
    if (!ORIGIN_OK(origin)) return json({ ok: false, error: 'origin' }, 403, origin);

    let data = {};
    try {
      const type = request.headers.get('Content-Type') || '';
      if (type.includes('application/json')) data = await request.json();
      else data = Object.fromEntries((await request.formData()).entries());
    } catch { return json({ ok: false, error: 'formato' }, 400, origin); }

    if (String(data._gotcha || '').trim()) return json({ ok: true }, 200, origin); // trappola per i bot

    // Turnstile: controllo antispam di Cloudflare
    const token = String(data['cf-turnstile-response'] || '');
    const form = new FormData();
    form.append('secret', env.TURNSTILE_SECRET); form.append('response', token);
    const ip = request.headers.get('CF-Connecting-IP'); if (ip) form.append('remoteip', ip);
    const check = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form }).then(r => r.json()).catch(() => ({ success: false }));
    if (!check.success) return json({ ok: false, error: 'verifica' }, 403, origin);

    const subject = String(data._subject || 'Richiesta dal sito').slice(0, 120);
    const rows = Object.entries(data)
      .filter(([k, v]) => !k.startsWith('_') && k !== 'cf-turnstile-response' && String(v).trim() !== '')
      .slice(0, 30)
      .map(([k, v]) => [LABELS[k] || k, String(v).slice(0, 3000)]);
    if (!rows.length) return json({ ok: false, error: 'vuoto' }, 400, origin);

    const replyCandidate = [data.email, data.contatto].find(isEmail);
    const text = rows.map(([k, v]) => `${k}: ${v}`).join('\n') + '\n\n— Inviato dal sito teresaventuri.it';
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#2b1d17">
<p style="font-size:18px;margin:0 0 16px"><b>${esc(subject)}</b></p>
<table cellpadding="8" style="border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="vertical-align:top;color:#6e6157;border-bottom:1px solid #eee;white-space:nowrap">${esc(k)}</td><td style="border-bottom:1px solid #eee">${esc(v).replace(/\n/g, '<br>')}</td></tr>`).join('')}</table>
<p style="color:#6e6157;font-size:13px;margin-top:20px">Inviato dal sito teresaventuri.it${replyCandidate ? ' · Premi «Rispondi» per scrivere direttamente a ' + esc(replyCandidate) : ''}</p></div>`;

    try {
      await env.EMAIL.send({ from: FROM, to: TO, ...(replyCandidate ? { replyTo: replyCandidate.trim() } : {}), subject, text, html });
    } catch (e) {
      console.log('send failed', e && (e.code || e.message));
      return json({ ok: false, error: 'invio' }, 502, origin);
    }
    return json({ ok: true }, 200, origin);
  },
};
