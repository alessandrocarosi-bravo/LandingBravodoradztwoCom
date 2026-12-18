// Cloudflare Worker: serve la landing statica (cartella public/) e gestisce /api/lead.
//
// Variabili da impostare su Cloudflare (Settings → Variables and Secrets):
//   LEAD_WEBHOOK_URL     (Secret) URL /exec della Web App Apps Script (vedi google-apps-script/Code.gs)
//   LEAD_WEBHOOK_TOKEN   (Secret) password condivisa: uguale a TOKEN in Code.gs
//   META_CAPI_TOKEN      (Secret) token Conversions API del Pixel Meta polacco
//   META_TEST_EVENT_CODE (Variable, opzionale) codice "Eventi di prova": toglilo dopo il test
//   FORM_ID              (Variable, opzionale) colonna Form_ID nello Sheet (default "pl landing_1")

// ID del Pixel/dataset Meta polacco: lo stesso valore va in META_PIXEL_ID dentro public/app.js
const META_PIXEL_ID = '1920654299278657'
const META_API_VERSION = 'v24.0'

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })

const clean = (v, max) => String(v ?? '').trim().slice(0, max)

async function sha256(value) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// Invia l'evento Lead a Meta dal server (Conversions API). Dati personali solo in hash SHA-256.
async function sendMetaLead(lead, meta, request, env) {
  const body = {
    data: [{
      event_name: 'Lead',
      event_time: Math.floor(Date.now() / 1000),
      event_id: meta.eventId || undefined,
      action_source: 'website',
      event_source_url: lead.page || undefined,
      user_data: {
        em: [await sha256(lead.email)],
        ph: [await sha256(lead.phone.replace(/\D/g, ''))],
        fn: [await sha256(lead.firstName.toLowerCase())],
        ln: [await sha256(lead.lastName.toLowerCase())],
        country: [await sha256('pl')],
        client_ip_address: request.headers.get('CF-Connecting-IP') || undefined,
        client_user_agent: request.headers.get('User-Agent') || undefined,
        fbp: meta.fbp || undefined,
        fbc: meta.fbc || undefined,
      },
      custom_data: { content_name: lead.site, form_id: lead.formId },
    }],
  }
  if (env.META_TEST_EVENT_CODE) body.test_event_code = env.META_TEST_EVENT_CODE
  try {
    const res = await fetch(
      `https://graph.facebook.com/${META_API_VERSION}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) },
    )
    const text = await res.text()
    if (!res.ok) console.error('Meta CAPI error', res.status, text.slice(0, 500))
    else console.log('Meta CAPI ok', text.slice(0, 200))
  } catch (err) {
    console.error('Meta CAPI fetch failed', String(err))
  }
}

async function handleLead(request, env, ctx) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  // Accetta solo richieste dalla stessa origine (blocca invii da altri siti)
  const origin = request.headers.get('Origin')
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return json({ ok: false, error: 'forbidden' }, 403)
  }
  if (Number(request.headers.get('Content-Length') || 0) > 10_000) {
    return json({ ok: false, error: 'too_large' }, 413)
  }

  let data
  try {
    data = await request.json()
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400)
  }

  // Honeypot compilato = bot: rispondiamo OK senza inoltrare
  if (data.company) return json({ ok: true })

  const lead = {
    site: new URL(request.url).hostname,
    timestamp: new Date().toISOString(),
    debt: clean(data.debt, 60),
    creditors: clean(data.creditors, 60),
    delays: clean(data.delays, 60),
    firstName: clean(data.firstName, 60),
    lastName: clean(data.lastName, 60),
    phone: clean(data.phone, 20).replace(/[^\d+]/g, ''),
    email: clean(data.email, 120).toLowerCase(),
    consentContact: data.consentContact === true,
    consentMarketing: data.consentMarketing === true,
    formId: env.FORM_ID || 'pl landing_1',
    utmSource: clean(data.utmSource, 100),
    utmCampaign: clean(data.utmCampaign, 100),
    page: clean(data.page, 500),
    country: request.cf?.country || '',
  }

  if (
    !lead.debt || !lead.creditors || !lead.delays ||
    lead.firstName.length < 2 ||
    lead.lastName.length < 2 ||
    !/^\+48\d{9}$/.test(lead.phone) ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(lead.email) ||
    !lead.consentContact
  ) {
    return json({ ok: false, error: 'invalid_data' }, 422)
  }

  if (!env.LEAD_WEBHOOK_URL) {
    console.warn('LEAD_WEBHOOK_URL non configurato: lead non inoltrato')
    return json({ ok: true, forwarded: false })
  }

  // Apps Script non legge gli header: il token viaggia nel corpo della richiesta
  const res = await fetch(env.LEAD_WEBHOOK_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...lead, token: env.LEAD_WEBHOOK_TOKEN || '' }),
  })
  const text = await res.text()
  let reply = null
  try { reply = JSON.parse(text) } catch {}
  if (!res.ok || reply?.ok !== true) {
    // Codici leggibili per capire subito il problema (F12 → Network → lead → Response)
    const reason = !reply
      ? 'script_not_reachable' // risposta non JSON: URL sbagliato o accesso non "Chiunque"
      : reply.error === 'unauthorized'
        ? 'token_mismatch' // LEAD_WEBHOOK_TOKEN diverso da TOKEN in Code.gs
        : reply.error === 'sheet_not_found'
          ? 'sheet_not_found'
          : 'script_error'
    console.error('Webhook error', reason, res.status, text.slice(0, 500))
    return json({ ok: false, error: 'upstream_error', reason }, 502)
  }

  // Lead salvato: lo segnaliamo anche a Meta (solo con consenso cookie). Non rallenta la risposta.
  if (data.metaConsent === true && env.META_CAPI_TOKEN && META_PIXEL_ID) {
    const meta = { eventId: clean(data.metaEventId, 64), fbp: clean(data.fbp, 200), fbc: clean(data.fbc, 500) }
    ctx.waitUntil(sendMetaLead(lead, meta, request, env))
  }
  return json({ ok: true })
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname === '/api/lead') return handleLead(request, env, ctx)
    return env.ASSETS.fetch(request)
  },
}
