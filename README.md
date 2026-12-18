# Landing Bravo Polska – bravodoradztwo.com

Sito statico (HTML/CSS/JS in `public/`) servito da un Cloudflare Worker (`src/worker.js`) che gestisce anche `POST /api/lead`.
Nessuna build: ogni push su `main` fa ripartire il deploy automatico su Cloudflare.

## Flusso
Link annuncio (`?utm_source=...&utm_campaign=...`) → landing → form 4 passi → Worker `/api/lead`
→ Google Apps Script → Sheet "API Polonia", tab `LeadPoloniaLanding`. Con il consenso cookie: Microsoft Clarity + Pixel Meta
(evento `Lead` dal browser e dal server con lo stesso event_id).

## Dove si configura
| Cosa | Dove |
|---|---|
| Clarity Project ID | `public/app.js` → `CLARITY_ID` |
| Pixel Meta ID | `public/app.js` → `META_PIXEL_ID` **e** `src/worker.js` → `META_PIXEL_ID` |
| Link privacy | `public/app.js` → `PRIVACY_URL` e `public/index.html` (footer + banner cookie) |
| Sheet / tab / Form_name | `google-apps-script/Code.gs` |
| Secret Cloudflare | `LEAD_WEBHOOK_URL`, `LEAD_WEBHOOK_TOKEN`, `META_CAPI_TOKEN` |
| Variabili opzionali | `META_TEST_EVENT_CODE` (solo durante il test), `FORM_ID` (default `pl landing_1`) |

## Colonne Sheet (tab LeadPoloniaLanding, in italiano)
Data · Form_ID · Form_name · Nome · Cognome · Email · Telefono · Debito · Numero_creditori · Ritardi_pagamento ·
Consenso_contatto · Consenso_marketing · UTM_source · UTM_campaign
(le risposte del form arrivano in polacco e Code.gs le traduce in italiano)

## Sviluppo locale
VS Code → Live Server (root già impostata su `/public`). Sulla porta 5500 l'invio del form è simulato
(vedi console del browser).

## Link campagne Meta
Campo **Parametri URL** dell'inserzione: `utm_source=meta&utm_campaign={{campaign.name}}`
