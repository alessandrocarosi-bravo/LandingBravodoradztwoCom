/**
 * Copia i lead della landing (tab "LeadPoloniaLanding") nel tab "Leads",
 * con lo stesso formato usato da importarLeadsDlugplanPL, così executeProgramPL
 * li manda al CRM come tutti gli altri.
 *
 * DOVE VA: nello script del file "API Polonia" (Estensioni → Apps Script),
 * accanto a importarLeadsDlugplanPL ed executeProgramPL, in un file nuovo.
 * Poi esegui UNA volta creaTriggerLandingPL (▶): da lì gira da solo ogni 5 minuti.
 *
 * Tab LeadPoloniaLanding:  A Data · B Form_ID · C Form_name · D Nome · E Cognome · F Email
 *   G Telefono · H Debito · I Numero_creditori · J Ritardi_pagamento · K Consenso_contatto
 *   L Consenso_marketing · M UTM_source · N UTM_campaign · O Sent
 * Tab Leads:  A nombre · B apellido · C email · D telefono · E deuda · F source · G estado · H ID_origen
 */
const CONFIG_LANDING_PL = {
  SPREADSHEET_ID: '1khgYBqnalFmgta9-jC2uEGm9aC0S2bNgisXstOKurYs',
  ORIGEN: 'LeadPoloniaLanding',
  DESTINO: 'Leads',
  SOURCE: 'meta_bravo_landing',   // utm_source mandato al CRM (cambialo se il CRM usa un altro nome)
  MAXIMO: 50,                     // righe copiate per esecuzione
  COL_SENT: 15,                   // colonna O
  // La landing chiede una fascia: al CRM serve un numero (zł)
  DEUDA: {
    'meno di 10.000 zł': 5000,   'poniżej 10 000 zł': 5000,
    '10.000 – 29.999 zł': 20000, '10 000 – 29 999 zł': 20000,
    '30.000 – 49.999 zł': 40000, '30 000 – 49 999 zł': 40000,
    '50.000 zł o più': 50000,    '50 000 zł lub więcej': 50000,
  },
  DEUDA_DEFAULT: 20000,
}

function importarLeadsLandingPL() {
  const C = CONFIG_LANDING_PL
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(10000)) return

  try {
    const ss = SpreadsheetApp.openById(C.SPREADSHEET_ID)
    const origen = ss.getSheetByName(C.ORIGEN)
    const destino = ss.getSheetByName(C.DESTINO)
    if (!origen || !destino) throw new Error('Manca il tab ' + C.ORIGEN + ' o ' + C.DESTINO)

    origen.getRange(1, C.COL_SENT).setValue('Sent')
    destino.getRange('H1').setValue('ID_origen')

    const ultimaOrigen = origen.getLastRow()
    if (ultimaOrigen < 2) return

    // ID già presenti in Leads: evita di copiare due volte la stessa riga
    const ultimaDestino = destino.getLastRow()
    const ids = new Set(ultimaDestino < 2 ? [] :
      destino.getRange(2, 8, ultimaDestino - 1, 1).getDisplayValues().flat().filter(Boolean))

    const datos = origen.getRange(2, 1, ultimaOrigen - 1, C.COL_SENT).getDisplayValues()
    const nuevas = []
    const marcar = []   // [riga, valore]

    for (let i = 0; i < datos.length; i++) {
      if (nuevas.length >= C.MAXIMO) break
      const fila = i + 2
      const r = datos[i]
      const estado = String(r[C.COL_SENT - 1]).trim().toUpperCase()
      if (estado) continue                       // già gestita (IMPORTADO / NO CONSENSO)

      const id = 'LANDING_PL:' + fila
      if (ids.has(id)) { marcar.push([fila, 'IMPORTADO']); continue }

      const nombre = String(r[3] || '').trim()
      const apellido = String(r[4] || '').trim()
      const email = String(r[5] || '').trim()
      const telefono = String(r[6] || '').replace(/^'/, '').trim()
      if (!nombre && !apellido && !email && !telefono) continue

      if (String(r[10]).trim().toUpperCase() !== 'SI') {   // senza consenso al contatto non va al CRM
        marcar.push([fila, 'NO CONSENSO'])
        continue
      }

      nuevas.push([nombre, apellido, email, telefono, deudaLandingPL_(r[7]), C.SOURCE, '', id])
      marcar.push([fila, 'IMPORTADO'])
    }

    if (nuevas.length) {
      const inicio = destino.getLastRow() + 1
      destino.getRange(inicio, 4, nuevas.length, 1).setNumberFormat('@')   // telefono come testo (+48)
      destino.getRange(inicio, 1, nuevas.length, 8).setValues(nuevas)
      SpreadsheetApp.flush()
    }
    marcar.forEach(([fila, valor]) => origen.getRange(fila, C.COL_SENT).setValue(valor))

    Logger.log('Copiati: ' + nuevas.length + ' | Marcati: ' + marcar.length)
  } finally {
    lock.releaseLock()
  }
}

function deudaLandingPL_(valor) {
  const v = String(valor || '').trim().toLowerCase()
  const mappa = CONFIG_LANDING_PL.DEUDA
  for (const k in mappa) if (k.toLowerCase() === v) return mappa[k]
  return CONFIG_LANDING_PL.DEUDA_DEFAULT
}

// Esegui una sola volta: importarLeadsLandingPL gira da solo ogni 5 minuti
function creaTriggerLandingPL() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'importarLeadsLandingPL')
    .forEach(t => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('importarLeadsLandingPL').timeBased().everyMinutes(5).create()
}
