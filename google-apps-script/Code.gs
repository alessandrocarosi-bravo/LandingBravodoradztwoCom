/**
 * Riceve i lead della landing polacca (bravodoradztwo.com) dal Cloudflare Worker
 * e li scrive nello Sheet "API Polonia", scheda "LeadPoloniaLanding".
 * Intestazioni e risposte del form vengono scritte in ITALIANO (le risposte arrivano in polacco e vengono tradotte qui).
 *
 * È uno script SEPARATO da quello delle landing italiane. Dallo Sheet: Estensioni → Apps Script, incolla questo file, poi:
 * 1. Cambia TOKEN qui sotto con una password lunga a caso (la stessa andrà su Cloudflare).
 * 2. Esegui una volta la funzione "test" (▶) e autorizza l'accesso al foglio.
 * 3. Esegui il deployment → Nuovo deployment → tipo "App web":
 *      Esegui come: Me   ·   Chi ha accesso: Chiunque
 *    Copia l'URL che finisce con /exec.
 * 4. Su Cloudflare (Worker landingbravodoradztwocom → Settings → Variables and Secrets) aggiungi i Secret:
 *      LEAD_WEBHOOK_URL   = l'URL /exec
 *      LEAD_WEBHOOK_TOKEN = lo stesso TOKEN di questo file
 * Se modifichi questo codice: Esegui il deployment → Gestisci deployment → Modifica → Nuova versione.
 *
 * VERIFICA: apri l'URL /exec nel browser (finestra in incognito). Deve comparire
 *   {"ok":true,"foglio":"LeadPoloniaLanding","trovato":true}
 */
const SPREADSHEET_ID = '1khgYBqnalFmgta9-jC2uEGm9aC0S2bNgisXstOKurYs'
const SHEET_NAME = 'LeadPoloniaLanding'
const FORM_NAME = 'interactive_4Q'
const TOKEN = 'CAMBIA-QUESTA-PASSWORD'
const HEADERS = [
  'Data', 'Form_ID', 'Form_name', 'Nome', 'Cognome', 'Email', 'Telefono',
  'Debito', 'Numero_creditori', 'Ritardi_pagamento', 'Consenso_contatto', 'Consenso_marketing',
  'UTM_source', 'UTM_campaign',
]
// Risposte del form: polacco (come arriva dalla landing) → italiano (come va nello Sheet)
const TRADUZIONI = {
  'Poniżej 10 000 zł': 'Meno di 10.000 zł',
  '10 000 – 29 999 zł': '10.000 – 29.999 zł',
  '30 000 – 49 999 zł': '30.000 – 49.999 zł',
  '50 000 zł lub więcej': '50.000 zł o più',
  '1 wierzyciel': '1 creditore',
  '2–3 wierzycieli': '2–3 creditori',
  '4–6 wierzycieli': '4–6 creditori',
  '7 lub więcej': '7 o più',
  'Tak': 'Sì',
  'Nie': 'No',
  'Nie mam pewności': 'Non sono sicuro',
}
const it = (v) => TRADUZIONI[v] || v || ''

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents)
    if (String(d.token).trim() !== TOKEN.trim()) return reply({ ok: false, error: 'unauthorized' })

    const data = Utilities.formatDate(new Date(), 'Europe/Rome', 'dd/MM/yyyy HH:mm:ss')
    const lock = LockService.getScriptLock()
    lock.waitLock(10000)
    try {
      const sh = getSheet(true)
      if (!sh) return reply({ ok: false, error: 'sheet_not_found' })
      if (sh.getRange('A1').getValue() === '') sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      sh.appendRow([
        data,                              // A Data (ora italiana)
        d.formId || 'pl landing_1',        // B Form_ID
        FORM_NAME,                         // C Form_name
        d.firstName || '',                 // D Nome
        d.lastName || '',                  // E Cognome
        d.email || '',                     // F Email
        "'" + (d.phone || ''),             // G Telefono (l'apostrofo tiene il +48)
        it(d.debt),                        // H Debito
        it(d.creditors),                   // I Numero_creditori
        it(d.delays),                      // J Ritardi_pagamento
        d.consentContact ? 'SI' : 'NO',    // K Consenso_contatto
        d.consentMarketing ? 'SI' : 'NO',  // L Consenso_marketing
        d.utmSource || '',                 // M UTM_source
        d.utmCampaign || '',               // N UTM_campaign
      ])
    } finally {
      lock.releaseLock()
    }
    return reply({ ok: true })
  } catch (err) {
    return reply({ ok: false, error: String(err) })
  }
}

function getSheet(create) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID)
  return ss.getSheetByName(SHEET_NAME) || (create ? ss.insertSheet(SHEET_NAME) : null)
}

// Controllo rapido dal browser: apri l'URL /exec
function doGet() {
  try {
    return reply({ ok: true, foglio: SHEET_NAME, trovato: !!getSheet(false) })
  } catch (err) {
    return reply({ ok: false, error: String(err) })
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON)
}

// Prova manuale: scrive una riga di test nel foglio
function test() {
  const r = doPost({ postData: { contents: JSON.stringify({
    token: TOKEN, firstName: 'Jan', lastName: 'Test', email: 'test@example.com', phone: '+48123456789',
    debt: '10 000 – 29 999 zł', creditors: '2–3 wierzycieli', delays: 'Nie', consentContact: true,
    utmSource: 'meta', utmCampaign: 'test',
  }) } })
  Logger.log(r.getContent())
}
