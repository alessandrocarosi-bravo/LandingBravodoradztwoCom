// Landing Bravo Polska (bravodoradztwo.com) – formularz w 4 krokach (vanilla JS, bez zależności)
(() => {
  const API_URL = '/api/lead'
  // Microsoft Clarity: Project ID nuovo progetto Clarity (Settings → Overview). Vuoto = disattivato.
  const CLARITY_ID = 'zv0qzyddrw'
  // Meta Pixel (dataset) ID polacco. Vuoto = disattivato. Lo stesso valore va in src/worker.js.
  const META_PIXEL_ID = '1920654299278657'
  const PRIVACY_URL = 'https://bravofinance.it/politica-di-privacy/'
  const CONSENT_KEY = 'bravo_cookie_consent' // salvato in localStorage (tecnico, consentito)
  const CONSENT_DAYS = 180
  // Con Live Server di VS Code (porta 5500) non c'è il Worker: l'invio viene simulato. Dai
  const IS_LIVE_SERVER = location.port === '5500'

  const $ = (id) => document.getElementById(id)
  const QUESTIONS = [
    { key: 'debt', title: 'Ile wynosi Twoje zadłużenie?', hint: 'Wybierz jedną odpowiedź, aby przejść dalej.',
      opts: ['Poniżej 10 000 zł', '10 000 – 29 999 zł', '30 000 – 49 999 zł', '50 000 zł lub więcej'] },
    { key: 'creditors', title: 'Ilu masz wierzycieli?', hint: 'Wybierz jedną odpowiedź.',
      opts: ['1 wierzyciel', '2–3 wierzycieli', '4–6 wierzycieli', '7 lub więcej'] },
    { key: 'delays', title: 'Czy masz opóźnienia w spłacie?', hint: 'Każdą sytuację oceniamy indywidualnie.',
      opts: ['Tak', 'Nie', 'Nie mam pewności'] },
  ]
  const TOTAL = 4
  const STEP_LABELS = ['Step1_Zadluzenie', 'Step2_Wierzyciele', 'Step3_Opoznienia', 'Step4_Kontakt']
  const cleanPhone = (v) => v.replace(/[\s.\-/()]/g, '').replace(/^(\+48|0048)/, '')
  const RULES = {
    first: [(v) => v.trim().length >= 2, 'Podaj swoje imię.'],
    last: [(v) => v.trim().length >= 2, 'Podaj swoje nazwisko.'],
    phone: [(v) => /^\d{9}$/.test(cleanPhone(v)), 'Podaj poprawny 9-cyfrowy numer telefonu.'],
    email: [(v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()), 'Podaj poprawny adres e-mail.'],
  }

  let n = 0
  let answers = [null, null, null]
  const contact = { first: '', last: '', phone: '', email: '', consentContact: false, consentMarketing: false }
  let sending = false

  // ===== Pochodzenie: tylko z parametrów linku (?utm_source=...&utm_campaign=...) =====
  const params = new URLSearchParams(location.search)
  const UTM_SOURCE = (params.get('utm_source') || '').slice(0, 100)
  const UTM_CAMPAIGN = (params.get('utm_campaign') || '').slice(0, 100)

  // ===== Microsoft Clarity (dopo zgodzie) =====
  const clarityTags = { utm_source: UTM_SOURCE || '(brak)', utm_campaign: UTM_CAMPAIGN || '(brak)', ultimo_step: STEP_LABELS[0] }
  let clarityLoaded = false
  function loadClarity() {
    if (clarityLoaded || !CLARITY_ID) return
    clarityLoaded = true
    ;(function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments) }
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y)
    })(window, document, 'clarity', 'script', CLARITY_ID)
    window.clarity('consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' })
    Object.entries(clarityTags).forEach(([k, v]) => window.clarity('set', k, v))
  }
  function tagClarity(key, val) {
    clarityTags[key] = String(val)
    if (clarityLoaded) window.clarity('set', key, String(val))
  }
  const eventClarity = (name) => { if (clarityLoaded) window.clarity('event', name) }

  // ===== Meta Pixel (dopo zgodzie) =====
  let metaLoaded = false
  function loadMeta() {
    if (metaLoaded || !META_PIXEL_ID) return
    metaLoaded = true
    ;(function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []
      t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s)
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js')
    window.fbq('init', META_PIXEL_ID)
    window.fbq('track', 'PageView')
  }
  const getCookie = (name) => (document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`)) || [])[1] || ''
  function getFbc() {
    const c = getCookie('_fbc')
    if (c) return decodeURIComponent(c)
    const fbclid = params.get('fbclid')
    return fbclid ? `fb.1.${Date.now()}.${fbclid}` : ''
  }
  const newEventId = () =>
    (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`)

  // ===== Zgoda na cookies =====
  const banner = $('cookie-banner')
  function readConsent() {
    try {
      const c = JSON.parse(localStorage.getItem(CONSENT_KEY))
      if (c && Date.now() - c.ts < CONSENT_DAYS * 864e5) return c.value
    } catch {}
    return null
  }
  function saveConsent(value) {
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ value, ts: Date.now() })) } catch {}
  }
  function applyConsent(value) {
    banner.hidden = true
    if (value === 'accept') { loadClarity(); loadMeta() }
    else if (clarityLoaded || metaLoaded) location.reload() // wycofanie zgody: przeładuj bez skryptów
  }
  banner.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cookie]')
    if (!btn) return
    saveConsent(btn.dataset.cookie)
    applyConsent(btn.dataset.cookie)
  })
  document.querySelectorAll('[data-cookie-settings]').forEach((b) =>
    b.addEventListener('click', () => { banner.hidden = false }),
  )
  const savedConsent = readConsent()
  if (savedConsent) applyConsent(savedConsent)
  else banner.hidden = false

  // ===== Formularz =====
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
  function setError(msg) {
    $('error').textContent = msg || ''
    if (msg) tagClarity('errore_form', `${STEP_LABELS[n] || n}: ${msg}`)
  }

  function render() {
    setError('')
    $('count').textContent = n === TOTAL ? 'Wysłano' : `Krok ${n + 1} z ${TOTAL}`
    $('progress').innerHTML = Array.from({ length: TOTAL }, (_, i) => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')
    const s = $('step')
    s.classList.remove('step'); void s.offsetWidth; s.classList.add('step')

    if (n < 3) {
      const q = QUESTIONS[n]
      s.innerHTML = `<h2>${q.title}</h2><p class="hint">${q.hint}</p><div class="options" role="group" aria-label="${q.title}">${q.opts
        .map((v, i) => `<button type="button" class="opt ${answers[n] === i ? 'selected' : ''}" aria-pressed="${answers[n] === i}" data-i="${i}"><span class="dot"></span>${v}<span class="arrow">›</span></button>`)
        .join('')}</div>`
      s.querySelectorAll('.opt').forEach((b) => (b.onclick = () => { answers[n] = Number(b.dataset.i); go(n + 1) }))
    } else if (n === 3) {
      s.innerHTML = `<h2>Porozmawiajmy o Twojej sytuacji</h2><p class="hint">Zostaw dane, a konsultant Bravo skontaktuje się z Tobą.</p>
<div class="fields">
  <div class="twocol">
    <div class="field"><label for="first">Imię *</label><input id="first" name="first" autocomplete="given-name" placeholder="Imię" required></div>
    <div class="field"><label for="last">Nazwisko *</label><input id="last" name="last" autocomplete="family-name" placeholder="Nazwisko" required></div>
  </div>
  <div class="field"><label for="phone">Numer telefonu *</label><div class="phone"><span>🇵🇱 +48</span><input id="phone" name="phone" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="123 456 789" required></div></div>
  <div class="field"><label for="email">E-mail *</label><input id="email" name="email" type="email" autocomplete="email" placeholder="adres@email.pl" required></div>
  <div class="notice">
    <label><input type="checkbox" id="consentContact"> <span>Wyrażam zgodę na kontakt telefoniczny i e-mailowy ze strony Bravo w celu omówienia mojej sytuacji i przedstawienia usługi. <span aria-hidden="true">*</span></span></label>
    <label><input type="checkbox" id="consentMarketing"> <span>Wyrażam zgodę na otrzymywanie informacji marketingowych od Bravo (opcjonalnie).</span></label>
    <span>Informacje o przetwarzaniu danych osobowych znajdziesz w <a href="${PRIVACY_URL}" target="_blank" rel="noopener">Polityce prywatności</a>.</span>
  </div>
</div>`
      ;['first', 'last', 'phone', 'email'].forEach((k) => {
        const el = $(k)
        el.value = contact[k]
        el.oninput = () => {
          contact[k] = el.value
          if (el.getAttribute('aria-invalid') === 'true' && RULES[k][0](el.value)) { el.setAttribute('aria-invalid', 'false'); setError('') }
        }
        el.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); submit() } }
      })
      ;['consentContact', 'consentMarketing'].forEach((k) => {
        $(k).checked = contact[k]
        $(k).onchange = () => { contact[k] = $(k).checked; updateButtons() }
      })
    } else {
      s.innerHTML = `<div class="done"><h2>Dziękujemy, ${esc(contact.first.trim())}!</h2><p>Otrzymaliśmy Twoje zgłoszenie. Konsultant Bravo skontaktuje się z Tobą wkrótce, aby omówić Twoją sytuację.</p></div>`
    }

    $('buttons').innerHTML = n === TOTAL
      ? ''
      : `${n > 0 ? '<button type="button" class="back" id="back" aria-label="Wstecz">← Wstecz</button>' : ''}<button type="button" id="next" class="primary${n === 3 ? ' is-submit' : ''}">${n === 3 ? 'Poproś o kontakt' : 'Dalej'} <span>→</span></button>`
    if ($('next')) $('next').onclick = () => (n < 3 ? go(n + 1) : submit())
    if ($('back')) $('back').onclick = () => go(n - 1)
    updateButtons()
  }

  function updateButtons() {
    const next = $('next')
    if (!next) return
    next.disabled = sending || (n < 3 ? answers[n] === null : !contact.consentContact)
  }

  function go(to) {
    if (to > n && n < 3 && answers[n] === null) return
    n = to
    if (n < TOTAL) { tagClarity('ultimo_step', STEP_LABELS[n]); eventClarity(`step_${n + 1}`) }
    render()
    const h = $('step').querySelector('h2')
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }) }
    const card = $('formularz')
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  async function submit() {
    if (sending) return
    for (const k of ['first', 'last', 'phone', 'email']) {
      const ok = RULES[k][0](contact[k])
      $(k).setAttribute('aria-invalid', String(!ok))
      if (!ok) { setError(RULES[k][1]); $(k).focus(); return }
    }
    if (!contact.consentContact) return setError('Zgoda na kontakt jest wymagana.')

    const metaEventId = newEventId()
    const metaConsent = readConsent() === 'accept'
    const data = {
      debt: QUESTIONS[0].opts[answers[0]],
      creditors: QUESTIONS[1].opts[answers[1]],
      delays: QUESTIONS[2].opts[answers[2]],
      firstName: contact.first.trim(),
      lastName: contact.last.trim(),
      phone: `+48${cleanPhone(contact.phone)}`,
      email: contact.email.trim().toLowerCase(),
      consentContact: true,
      consentMarketing: contact.consentMarketing,
      company: document.querySelector('#lead [name=company]').value || '', // honeypot
      utmSource: UTM_SOURCE,
      utmCampaign: UTM_CAMPAIGN,
      page: location.href,
      metaConsent,
      metaEventId: metaConsent ? metaEventId : '',
      fbp: metaConsent ? decodeURIComponent(getCookie('_fbp')) : '',
      fbc: metaConsent ? getFbc() : '',
    }

    sending = true
    const next = $('next')
    next.innerHTML = 'Wysyłanie…'
    updateButtons()
    try {
      if (IS_LIVE_SERVER) {
        console.info('[Live Server] wysyłka symulowana:', data)
      } else {
        const res = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
      }
      window.dataLayer = window.dataLayer || []
      window.dataLayer.push({ event: 'generate_lead', utm_source: UTM_SOURCE, utm_campaign: UTM_CAMPAIGN })
      tagClarity('ultimo_step', 'Lead_Inviato')
      eventClarity('lead_inviato')
      if (metaLoaded) window.fbq('track', 'Lead', { content_name: location.hostname }, { eventID: metaEventId })
      sending = false
      n = TOTAL
      render()
      $('step').focus()
    } catch (err) {
      console.error(err)
      sending = false
      next.innerHTML = 'Poproś o kontakt <span>→</span>'
      updateButtons()
      setError('Wystąpił problem z połączeniem. Spróbuj ponownie za kilka sekund.')
    }
  }

  $('lead').addEventListener('submit', (e) => { e.preventDefault(); if (n === 3) submit() })
  $('year').textContent = new Date().getFullYear()
  render()
})()
