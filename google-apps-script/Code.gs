/**
 * Riceve i lead della landing polacca (bravodoradztwo.com) dal Cloudflare Worker
 * e li scrive nel foglio "LeadPolonia" (lo crea da solo se non esiste).
 *
 * È uno script SEPARATO da quello delle landing italiane: crealo da https://script.google.com
 * → Nuovo progetto, incolla questo file, poi:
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
 *   {"ok":true,"foglio":"LeadPolonia","trovato":true}
 */
const SPREADSHEET_ID = '1QB-j2WEGeeB3ZOBF8MKdJ1zUhIHv1g0gR4s3JkJsuVo'
const SHEET_NAME = 'LeadPolonia'
const FORM_NAME = 'interactive_4Q'
const TOKEN = 'CAMBIA-QUESTA-PASSWORD'
const HEADERS = [
  'Data', 'Form_ID', 'Form_name', 'Imie', 'Nazwisko', 'Email', 'Telefon',
  'Zadluzenie', 'Wierzyciele', 'Opoznienia', 'Zgoda_kontakt', 'Zgoda_marketing',
  'UTM_source', 'UTM_campaign',
]

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents)
    if (String(d.token).trim() !== TOKEN.trim()) return reply({ ok: false, error: 'unauthorized' })

    const data = Utilities.formatDate(new Date(), 'Europe/Warsaw', 'dd/MM/yyyy HH:mm:ss')
    const lock = LockService.getScriptLock()
    lock.waitLock(10000)
    try {
      const sh = getSheet(true)
      if (!sh) return reply({ ok: false, error: 'sheet_not_found' })
      if (sh.getRange('A1').getValue() === '') sh.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
      sh.appendRow([
        data,                              // A Data (ora di Varsavia)
        d.formId || 'pl landing_1',        // B Form_ID
        FORM_NAME,                         // C Form_name
        d.firstName || '',                 // D Imie
        d.lastName || '',                  // E Nazwisko
        d.email || '',                     // F Email
        "'" + (d.phone || ''),             // G Telefon (l'apostrofo tiene il +48)
        d.debt || '',                      // H Zadluzenie
        d.creditors || '',                 // I Wierzyciele
        d.delays || '',                    // J Opoznienia
        d.consentContact ? 'TAK' : 'NIE',  // K Zgoda_kontakt
        d.consentMarketing ? 'TAK' : 'NIE', // L Zgoda_marketing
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
