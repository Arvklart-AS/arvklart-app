// Arveveiviseren på /veiviser mot det bygde nettstedet (test/e2e/staticServer.mjs, reglene fra vercel.json).
// Veiviseren står direkte i siden (src/seo/veiviserHost.js) i stedet for i en iframe, så søkemotorer leser
// innholdet uten JavaScript. Testene viser at
//  - all tekst, alle lenker og alle forklaringer (title/aria-label) er som i fasiten test/testdata/veiviser-tekst.json
//    (sist laget på nytt 13.12.2026, se «kilde» i fila), i siden og i rammen, både uten og med JavaScript;
//  - metadata, overskrifter, /veiviser.html (308) og rammen (noindex) er riktige;
//  - veiviseren virker som før: spørsmål, fram og tilbake, faser, ordliste, gravferdssjekken, lenker, «Tilbake»,
//    lagring (innlogging, ny bruker, eksisterende bo), demo, innlogget, engelsk og fra et bo (iframen).
// Kjøres av test/e2e/run.sh med det ekte innholdet i veiviseren (public/arveveiviser).
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { BASE, EST, UID, launch, checker, assert, session, DEMO } from './fixtures.mjs'
import { SITE_URL } from '../../src/seo/pages.js'

const FASIT = JSON.parse(readFileSync(new URL('../testdata/veiviser-tekst.json', import.meta.url), 'utf8'))
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const browser = await launch()
const results = []
const check = checker(browser, results)
const STORE = 'arvklart-arveveiviser-v2:anonym:veiviser'
// Et komplett sett svar (som test/arveveiviser/helpers.js), så resultatet og «Ta vare på resultatet» vises
const ANSWERS = { role: 'relative', deathDate: '2026-06-01', residence: 'yes', testament: 'no', debtOverview: 'yes', circumstances: ['none'], maritalStatus: 'none', previousUskifte: 'no', advancements: 'no', children: [{ id: 'c1', alive: 'yes', name: 'Kari' }] }
const withResult = (page, key = STORE) => page.addInitScript(([k, a]) => {
  if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ answers: a, view: 'result', current: null, acks: {} }))
}, [key, ANSWERS])

// Alle tekstnoder, lenker og forklaringer i veiviseren, slik fasiten ble laget
const snapshot = (page, selector) => page.evaluate(sel => {
  const root = document.querySelector(sel)
  const texts = []
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n; (n = walker.nextNode());) { const t = n.textContent.replace(/\s+/g, ' ').trim(); if (t) texts.push(t) }
  const links = [...root.querySelectorAll('a[href]')].map(a => ({ text: a.textContent.replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') }))
  const attrs = [...root.querySelectorAll('[title], [aria-label]')].map(e => e.getAttribute('title') || e.getAttribute('aria-label'))
  return { texts, links, attrs }
}, selector)
const same = (a, b, what) => {
  const i = a.findIndex((x, k) => JSON.stringify(x) !== JSON.stringify(b[k]))
  assert(a.length === b.length && i === -1, `${what}: ${a.length} mot ${b.length} i fasiten; første forskjell (${i}): «${JSON.stringify(a[i])}» / fasit «${JSON.stringify(b[i])}»`)
}
const errorsOf = page => {
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|WebSocket connection/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  return errors
}
const ready = page => page.locator('#arvWizard:not([data-prerendered]) .aw-card').first().waitFor()
// Veiviseren overser trykk på svar de første 350 ms etter at et spørsmål er vist (SETTLE_MS i
// public/arveveiviser/ui.js, mot dobbeltklikk). Tidspunktet settes før spørsmålet tegnes, så venter vi
// litt lenger enn det etter at spørsmålet er synlig, er sperren alltid over, uansett belastning. Uten
// ventetiden kom trykket under last etter under 300 ms og ble oversett (22.12.2026, «svaret ble ikke lagret»).
const SETTLE_MS = 350
const settle = page => page.waitForTimeout(SETTLE_MS + 150)
const choose = async (page, question, value) => {
  await page.getByText(question).waitFor()
  await settle(page)
  await page.locator(`#arvWizard button.aw-option[data-value="${value}"]`).click()
}

await check('Uten JavaScript: all tekst, alle lenker og forklaringer står i HTML-en for /veiviser, i samme rekkefølge', async () => {
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  const res = await page.goto(`${BASE}/veiviser`)
  assert(res.status() === 200, `status ${res.status()}`)
  const s = await snapshot(page, '#veiviser .page')
  // Uten JavaScript vises i tillegg <noscript>-teksten i veiviseren (som før i rammen)
  const noscript = 'Arveveiviseren krever JavaScript. / The inheritance guide requires JavaScript.'
  same(s.texts.filter(t => t !== noscript), FASIT.texts, 'tekstene')
  same(s.links, FASIT.links, 'lenkene')
  same(s.attrs, FASIT.attrs, 'forklaringene (title/aria-label)')
  assert(await page.locator('iframe').count() === 0, 'iframe i siden')
  await ctx.close()
}, { loggedIn: false })

await check('Med JavaScript: siden og rammen har nøyaktig samme tekst, lenker og forklaringer som fasiten', async page => {
  const errors = errorsOf(page)
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  const s = await snapshot(page, '#veiviser .page')
  same(s.texts, FASIT.texts, '/veiviser: tekstene')
  same(s.links, FASIT.links, '/veiviser: lenkene')
  same(s.attrs, FASIT.attrs, '/veiviser: forklaringene')
  await page.goto(`${BASE}/arveveiviser/ramme.html?back=home`)
  await page.locator('#arvWizard .aw-intro').waitFor()
  const f = await snapshot(page, '.page')
  same(f.texts, FASIT.texts, 'rammen: tekstene')
  same(f.links, FASIT.links, 'rammen: lenkene')
  same(f.attrs, FASIT.attrs, 'rammen: forklaringene')
  assert(errors.length === 0, `feil: ${errors.join(' | ')}`)
}, { loggedIn: false })

await check('Metadata, overskrifter og indeksering: tittel, beskrivelse, canonical, én H1, H2/H3, ingen noindex', async () => {
  const res = await fetch(`${BASE}/veiviser`)
  const html = await res.text()
  assert(!res.headers.get('x-robots-tag'), `X-Robots-Tag på /veiviser: ${res.headers.get('x-robots-tag')}`)
  assert(!/name="robots"/.test(html), 'robots-meta i HTML-en')
  assert(html.includes('<title>Arveveiviser: fra dødsfall til fordelt bo — Arvklart</title>'), 'tittelen')
  assert(html.includes('<meta name="description" content="Arveveiviser: se hva som skjer i hver fase av arveoppgjøret, fra dødsfall til fordelt bo, hva sentrale begreper betyr og hvor du finner offentlige ressurser." />'), 'beskrivelsen')
  assert(/<h1[^>]*>Arveveiviser: fra dødsfall til fordelt bo, steg for steg<\/h1>/.test(html), 'H1 begynner med «Arveveiviser»')
  assert((html.match(/<link rel="canonical"/g) || []).length === 1 && html.includes(`<link rel="canonical" href="${SITE_URL}/veiviser" />`), 'canonical')
  assert((html.match(/<h1[\s>]/g) || []).length === 1, 'skal ha én H1')
  const h2 = [...html.matchAll(/<h2[^>]*>([^<]+)/g)].map(m => m[1])
  assert(JSON.stringify(h2) === JSON.stringify(['Hvem arver – og hvor mye?', 'Prosessen i fem faser', 'Ordliste', 'Ressurser', 'Klar for å fordele eiendelene?']), `H2: ${h2}`)
  assert(/Skrevet av Arvklart · Sist oppdatert <time datetime="\d{4}-\d{2}-\d{2}">/.test(html), 'avsender og dato')
  assert(!/faglig gjennomgått|juridisk kontrollert/i.test(html), 'påstand om faglig gjennomgang')
  assert([1, 2, 3, 4, 5].every(n => html.includes(`id="fase-${n}"`)), 'fasene har adresser (#fase-1 til #fase-5)')
  assert((html.match(/<h3 class="phase-h">/g) || []).length === 5 && (html.match(/<h3 class="resource-cat-title">/g) || []).length === 3, 'H3 for fasene og ressursgruppene')
  assert(/<main id="veiviser" data-veiviser-host>/.test(html) && !/<iframe/.test(html), 'veiviseren skal stå i <main>, uten iframe')
  const old = await fetch(`${BASE}/veiviser.html`, { redirect: 'manual' })
  assert(old.status === 308 && new URL(old.headers.get('location'), BASE).pathname === '/veiviser', `/veiviser.html: ${old.status} ${old.headers.get('location')}`)
  const frame = await fetch(`${BASE}/arveveiviser/ramme.html`)
  assert(frame.status === 200 && frame.headers.get('x-robots-tag') === 'noindex', `rammen: ${frame.status} ${frame.headers.get('x-robots-tag')}`)
  assert((await (await fetch(`${BASE}/sitemap.xml`)).text()).includes(`<loc>${SITE_URL}/veiviser</loc>`), '/veiviser mangler i sitemap')
  assert((await fetch(`${BASE}/veiviser/noe`)).status === 404, '/veiviser/noe skal gi 404')
}, { loggedIn: false })

await check('Norsk, ikke innlogget: hydrering uten feil, startkortet blinker ikke («Laster …»), og ingen iframe', async page => {
  const errors = errorsOf(page)
  await page.addInitScript(() => {
    window.__loading = false
    new MutationObserver(() => { if (document.getElementById('arvWizard')?.textContent.includes('Laster veiviseren')) window.__loading = true })
      .observe(document, { childList: true, subtree: true, characterData: true })
  })
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  assert(await page.evaluate(() => window.__loading) === false, '«Laster veiviseren …» ble vist')
  assert(await page.locator('iframe').count() === 0, 'iframe')
  assert(await page.locator('#root .hdr').isVisible(), 'den offentlige headeren øverst')
  assert(await page.title() === 'Arveveiviser: fra dødsfall til fordelt bo — Arvklart', `tittel: ${await page.title()}`)
  assert(errors.length === 0, `feil: ${errors.join(' | ')}`)
}, { loggedIn: false })

await check('Spørsmålene: start, svar, neste og tilbake, varsel uten svar, og tilbake til start', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('heading', { name: 'Hvem er du i dette arveoppgjøret?' }).waitFor()
  // Veiviseren ruller fram til spørsmålet: det skal stå under linjen øverst, ikke bak den
  await page.waitForTimeout(800)
  const below = await page.evaluate(() => document.getElementById('arvWizard').getBoundingClientRect().top >= document.getElementById('root').getBoundingClientRect().bottom - 1)
  assert(below, 'spørsmålet havnet bak linjen øverst')
  await page.getByRole('button', { name: 'Neste' }).click()
  await page.locator('#arvWizard [role="alert"], #arvWizard .aw-error').first().waitFor()
  await page.getByRole('button', { name: /Gjenlevende ektefelle eller samboer/ }).click()
  await page.getByRole('heading', { name: 'Når døde avdøde?' }).waitFor()
  await page.getByRole('button', { name: 'Tilbake', exact: true }).click()
  await page.getByRole('heading', { name: 'Hvem er du i dette arveoppgjøret?' }).waitFor()
  await page.getByRole('button', { name: 'Tilbake', exact: true }).click()
  await page.getByRole('heading', { name: 'Hvem arver – og hvor mye?' }).waitFor()
  assert(await page.getByRole('button', { name: /Fortsett der du slapp/ }).isVisible(), 'svarene ble ikke tatt vare på')
  // Svarene lagres i nettleseren som før (ikke innlogget: veiviserens egen nøkkel)
  assert(await page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null')?.answers?.role, STORE) === 'survivor', 'svaret ble ikke lagret')
}, { loggedIn: false })

await check('Fasene, ordlisten, gravferdssjekken, lenkene og logoen til forsiden; tilbake i nettleseren viser veiviseren igjen', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  const head = page.locator('#veiviser .phase-head').first()
  await head.click()
  assert(await head.getAttribute('aria-expanded') === 'true', 'fasen åpnes ikke')
  await page.locator('#veiviser .item-row').first().click()
  assert(await page.locator('#veiviser li.info-open').count() === 1, 'forklaringen åpnes ikke')
  await head.click()
  assert(await head.getAttribute('aria-expanded') === 'false', 'fasen lukkes ikke')
  await page.locator('#veiviser .term-btn').first().click()
  assert(await page.locator('#veiviser .term.open').count() === 1, 'ordet åpnes ikke')
  await page.locator('#veiviser h1').click()
  assert(await page.locator('#veiviser .term.open').count() === 0, 'ordet lukkes ikke ved klikk utenfor')
  await head.click()
  await page.getByRole('button', { name: 'Start sjekk' }).click()
  await page.getByRole('button', { name: 'Nei', exact: true }).click() // under 18 år
  await page.getByRole('button', { name: 'Ja', exact: true }).click() // gift eller samboer: grensen for par
  await page.getByText('til sammen 61 796 kr eller mer').waitFor()
  await page.getByRole('button', { name: 'Ja', exact: true }).click() // formue over grensen: sjekken slutter
  await page.getByText('Trolig ingen gravferdsstønad').waitFor()
  for (const a of await page.locator('#veiviser .resource-card').all()) assert(await a.getAttribute('target') === '_blank' && (await a.getAttribute('rel')).includes('noopener'), 'ressurslenke')
  assert(await page.locator('a#ctaBtn').getAttribute('href') === '/slik-fungerer-det', 'lenken nederst')
  // Navigering i appen uten ny lasting (som i dialogene): veiviseren skjules, og svarene står når man går tilbake
  await page.evaluate(() => window.postMessage({ type: 'veiviser-back' }, window.location.origin))
  await page.waitForURL(`${BASE}/`)
  await page.locator('#root h1').waitFor()
  assert(await page.evaluate(() => document.getElementById('veiviser').hidden), 'veiviseren vises under forsiden')
  await page.goBack()
  await page.waitForURL(`${BASE}/veiviser`)
  assert(await page.evaluate(() => !document.getElementById('veiviser').hidden), 'veiviseren vises ikke igjen')
  await page.getByText('Trolig ingen gravferdsstønad').waitFor()
  // Logoen i den felles headeren fører til forsiden, der «Tilbake til hjemmesiden» gjorde det før
  await page.locator('#root .hdr .brand').click()
  await page.waitForURL(`${BASE}/`)
}, { loggedIn: false })

await check('Adresse til en fase (#fase-4): fasen er åpen og står under linjen øverst', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.evaluate(() => { window.location.hash = '#fase-4' })
  await page.waitForTimeout(600)
  assert(await page.locator('#fase-4 .phase-head').getAttribute('aria-expanded') === 'true', 'fasen åpnes ikke')
  const pos = await page.evaluate(() => ({ phase: document.getElementById('fase-4').getBoundingClientRect().top, bar: document.getElementById('root').getBoundingClientRect().bottom }))
  assert(pos.phase >= pos.bar - 1 && pos.phase < 300, `fasen står ikke synlig under linjen: ${JSON.stringify(pos)}`)
}, { loggedIn: false })

// Fasene hadde en fast høyde som kuttet de nederste punktene på mobil, og ordforklaringene havnet utenfor skjermen
await check('Mobil: alt i fasene vises når de åpnes, og ordforklaringene får plass på skjermen', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  assert(await page.locator('#fase-1 .item-row').first().isVisible() === false, 'innholdet i en lukket fase er synlig')
  for (const head of await page.locator('#veiviser .phase-head').all()) await head.click()
  for (const row of await page.locator('#veiviser .item-row').all()) await row.click()
  const cut = await page.evaluate(() => [...document.querySelectorAll('#veiviser .phase, #veiviser .phase-body, #veiviser .item-detail')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.id || e.className))
  assert(cut.length === 0, `kuttet innhold: ${cut.join(', ')}`)
  for (const term of await page.locator('#veiviser .term-btn').all()) {
    await term.click()
    const box = await page.locator('#veiviser .term.open .term-def').boundingBox()
    const width = page.viewportSize().width
    assert(box && box.x >= 0 && box.x + box.width <= width, `«${await term.innerText()}»: forklaringen går utenfor skjermen (${JSON.stringify(box)}, ${width}px)`)
    assert(await term.getAttribute('aria-expanded') === 'true', 'ordet sier ikke at det er åpnet')
  }
}, { loggedIn: false })

await check('Dobbeltklikk på et svar svarer ikke på det neste spørsmålet, og begrunnelsen ligger sammenslått', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('heading', { name: 'Hvem er du i dette arveoppgjøret?' }).waitFor()
  await settle(page)
  await page.getByRole('button', { name: /Barn av avdøde/ }).click()
  await page.locator('.aw-date').fill('2026-06-01')
  await page.getByRole('button', { name: 'Neste' }).click()
  await page.getByRole('heading', { name: /Bodde avdøde fast i Norge/ }).waitFor()
  await page.waitForTimeout(700) // siden ruller fram til spørsmålet
  const why = page.locator('#arvWizard details', { hasText: 'Hvorfor spør vi om dette?' })
  assert(await why.getAttribute('open') === null, 'begrunnelsen står åpen')
  const box = await page.locator('.aw-option').first().boundingBox()
  await page.mouse.move(box.x + 40, box.y + 20)
  // Et langsomt dobbeltklikk: det neste spørsmålet er vist når det andre trykket kommer
  await page.mouse.down(); await page.mouse.up()
  await page.locator('.aw-question[data-q="maritalStatus"]').waitFor()
  await page.mouse.down(); await page.mouse.up()
  await page.waitForTimeout(500)
  const a = await page.evaluate(k => JSON.parse(localStorage.getItem(k)).answers, STORE)
  assert(a.residence === 'yes' && a.maritalStatus === undefined, `svarene: ${JSON.stringify(a)}`)
  assert(await page.locator('.aw-question[data-q="maritalStatus"]').count() === 1, 'veiviseren gikk videre av seg selv')
}, { loggedIn: false })

await check('Feiler demoen fra menyen på veiviseren, får brukeren beskjed', async page => {
  await page.route('https://test.supabase.co/functions/v1/demo-login', route => route.fulfill({ status: 503, contentType: 'application/json', body: '{}' }))
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.locator('#root .hdr').getByRole('link', { name: 'Prøv demo' }).click()
  await page.getByText('Demoen er ikke tilgjengelig akkurat nå', { exact: false }).waitFor()
}, { loggedIn: false })

await check('Mobil: startkortet står i første skjermbilde', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  const start = await page.getByRole('button', { name: 'Start', exact: true }).boundingBox()
  assert(start && start.y + start.height <= 844, `Start-knappen er under første skjermbilde: ${JSON.stringify(start)}`)
}, { loggedIn: false })

// Den offentlige headeren er den samme komponenten som på de andre sidene (src/nettsted/SiteLayout.jsx),
// og erstatter «Tilbake til hjemmesiden» på /veiviser: logoen og menyen fører samme vei.
await check('Felles offentlig header: blir stående øverst når man blar, og har Kontakt i menyen', async page => {
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  assert(await page.locator('#root .hdr').count() === 1, 'den offentlige headeren mangler')
  assert(await page.locator('#root').getByRole('button', { name: '← Tilbake til hjemmesiden' }).count() === 0,
    'b\u00e5de header og «Tilbake»-linje')
  await page.locator('.menu > summary').click()
  for (const navn of ['Slik fungerer det', 'Veiviser', 'Om oss', 'Kontakt', 'Logg inn']) {
    assert(await page.locator('.menu__panel a', { hasText: new RegExp(`^${navn}$`) }).count() === 1, `${navn} mangler i menyen`)
  }
  await page.keyboard.press('Escape')
  await page.evaluate(() => window.scrollTo(0, 2000))
  await page.waitForTimeout(200)
  const hdr = await page.locator('#root .hdr').boundingBox()
  assert(hdr && hdr.y >= 0 && hdr.y < 10, `headeren er ikke synlig \u00f8verst: ${JSON.stringify(hdr)}`)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'vannrett rulling')
}, { loggedIn: false })

await check('Lagre uten innlogging: dialog for ny bruker og innlogging; Escape avbryter uten feilmelding', async page => {
  await withResult(page)
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.getByRole('button', { name: 'Opprett bruker og lagre' }).click()
  const dialog = page.getByRole('dialog', { name: 'Opprett bruker og lagre' })
  await dialog.waitFor()
  assert(await page.evaluate(() => document.activeElement?.id) === 'wz-name', 'fokus er ikke i dialogen')
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert(!(await page.locator('#arvWizard').innerText()).includes('Noe gikk galt'), 'feilmelding etter avbrudd')
  await page.getByRole('button', { name: 'Har du allerede bruker? Logg inn' }).click()
  await page.getByRole('dialog', { name: 'Logg inn og lagre' }).waitFor()
}, { loggedIn: false })

await check('Ny bruker fra veiviseren: velger nytt bo, betaler med Stripe, og svarene lagres i boet (iframen)', async (page, calls) => {
  const ORDER = '0f0f0f0f-0000-4000-8000-000000000002'
  const bodies = []
  await withResult(page)
  await page.route('https://test.supabase.co/auth/v1/signup**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }))
  await page.route('https://test.supabase.co/auth/v1/user', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user) }))
  // «Stripe»: estate-checkout sender nettleseren rett tilbake til veiviseren, og boet er opprettet
  await page.route('https://test.supabase.co/functions/v1/estate-checkout', route => {
    const body = JSON.parse(route.request().postData() || '{}')
    bodies.push(body)
    const res = body.action === 'create' ? { url: `${BASE}/veiviser?betaling=fullfort&ordre=${ORDER}`, order_id: ORDER } : { status: 'completed', estate_id: EST, source: 'veiviser' }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) })
  })
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.getByRole('button', { name: 'Opprett bruker og lagre' }).click()
  await page.getByText(/Et nytt bo koster 1\s990\skr/).waitFor()
  await page.locator('#wz-name').fill('Kari')
  await page.locator('#wz-email').fill('test@test.no')
  await page.locator('#wz-password').fill('hemmelig123')
  await page.locator('#wz-estate').fill('Boet etter mormor')
  await page.getByRole('dialog').getByRole('button', { name: 'Opprett bruker og lagre' }).click()
  // Innlogget: velg bo. Et nytt bo opprettes ikke av seg selv
  const dialog = page.getByRole('dialog', { name: 'Lagre i et bo' })
  await dialog.waitFor()
  assert(await dialog.locator('#wz-new-estate').inputValue() === 'Boet etter mormor', 'navnet fra registreringen følger ikke med')
  assert(!calls.some(c => c.method === 'POST' && c.table === 'estates'), 'boet ble opprettet uten betaling')
  const pay = dialog.getByRole('button', { name: /^Gå til betaling/ })
  assert(await pay.isDisabled(), 'kan gå til betaling uten å godta vilkårene')
  await dialog.getByRole('checkbox', { name: /Jeg godtar vilkårene/ }).check()
  await pay.click()
  await page.waitForURL(`${BASE}/estate/${EST}/guide`, { timeout: 15000 })
  await page.frameLocator('iframe').locator('#arvWizard .aw-card').first().waitFor()
  assert(await page.evaluate(() => document.getElementById('veiviser').hidden), 'veiviseren i siden vises under boet')
  const create = bodies.find(b => b.action === 'create')
  assert(create?.name === 'Boet etter mormor' && create.source === 'veiviser', `feil bestilling: ${JSON.stringify(create)}`)
  assert(bodies.some(b => b.action === 'confirm' && b.order_id === ORDER), 'appen spurte ikke etter boet')
  assert(!calls.some(c => c.method === 'POST' && c.table === 'estates'), 'boet ble opprettet direkte i databasen')
  assert(calls.some(c => c.method === 'PATCH' && c.table === 'estates'), 'svarene ble ikke lagret i boet')
}, { loggedIn: null })

await check('Innlogget på /veiviser: toppmenyen, veiviseren i siden, og «Lagre i et bo» med boene der man er administrator', async (page, calls) => {
  await withResult(page, `arvklart-arveveiviser-v2:${UID}:veiviser`)
  await page.goto(`${BASE}/veiviser`)
  await page.locator('.tb-logo').first().waitFor()
  await ready(page)
  assert(await page.locator('iframe').count() === 0, 'iframe')
  await page.getByRole('button', { name: /Lagre i et bo|Lagre i boet|Lagre resultatet/ }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Lagre i et bo' })
  await dialog.waitFor()
  await dialog.getByRole('button', { name: 'Testbo' }).click()
  await page.waitForURL(`${BASE}/estate/${EST}/guide`, { timeout: 15000 })
  assert(calls.some(c => c.method === 'PATCH' && c.table === 'estates'), 'svarene ble ikke lagret i boet')
})

await check('Fra et bo (/estate/:id/guide): veiviseren i iframen som før, med boets navn og lagring', async (page, calls) => {
  await page.goto(`${BASE}/estate/${EST}/guide`)
  const frame = page.frameLocator('iframe')
  await frame.locator('#arvWizard .aw-card').first().waitFor()
  assert(await page.locator('iframe').getAttribute('src') === `/arveveiviser/ramme.html?bo=${EST}`, 'rammen')
  assert(await page.evaluate(() => !document.getElementById('veiviser')), 'veiviseren i siden finnes i appen')
  await frame.locator('#ctaBtn').click()
  await page.waitForURL(`${BASE}/estate/${EST}`)
})

await check('Demo: kan ikke lagre, og får forklaringen', async page => {
  await withResult(page, `arvklart-arveveiviser-v2:${UID}:veiviser`)
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  await page.getByRole('button', { name: /Lagre i et bo|Lagre i boet|Lagre resultatet/ }).first().click()
  await page.getByText('Demo-kontoen kan ikke lagre', { exact: false }).waitFor()
}, { ...DEMO })

await check('Engelsk (uten engelsk veiviser): norsk veiviser i siden med forklaring, uten feil', async page => {
  const errors = errorsOf(page)
  await page.addInitScript(() => localStorage.setItem('hs_lang', 'en'))
  await page.goto(`${BASE}/veiviser`)
  await page.getByText('The inheritance guide follows Norwegian law and is only available in Norwegian.').waitFor()
  await ready(page)
  assert(await page.locator('iframe').count() === 0, 'iframe')
  assert(await page.getByRole('heading', { name: 'Hvem arver – og hvor mye?' }).isVisible(), 'veiviseren vises ikke')
  assert(errors.length === 0, `feil: ${errors.join(' | ')}`)
}, { loggedIn: false })

await check('Navigering i appen til /veiviser (uten ny lasting) bruker iframen, som før', async page => {
  await page.goto(`${BASE}/`)
  await page.locator('.tb-logo').first().waitFor()
  await page.evaluate(() => { history.pushState({}, '', '/veiviser'); dispatchEvent(new PopStateEvent('popstate')) })
  await page.frameLocator('iframe').locator('#arvWizard .aw-card').first().waitFor()
  assert(await page.locator('iframe').getAttribute('src') === '/arveveiviser/ramme.html?back=home', 'rammen')
})

// Sikkerhetskontroller (F11, F14): et svar lagret før de nye spørsmålene fantes, gir «Uavklart» – ingen tall
const savedResult = (page, answers) => page.addInitScript(([k, a]) => {
  localStorage.setItem('hs_analytics_consent', JSON.stringify({ v: 1, choice: 'denied' })) // samtykkespørsmålet dekker ellers knappene
  if (!localStorage.getItem(k)) localStorage.setItem(k, JSON.stringify({ answers: a, view: 'result', current: null, acks: {} }))
}, [STORE, answers])
const storedAnswers = page => page.evaluate(k => JSON.parse(localStorage.getItem(k)).answers, STORE)

await check('F11: lagret svar med et barn som er dødt, uten spørsmålet om flere ledd, gir ingen beregning før det er besvart', async page => {
  await savedResult(page, { ...ANSWERS, hasChildren: 'yes', children: [{ id: 'c1', alive: 'no', name: 'Per', grandchildren: '0' }], parents: 'both', assets: { bank: '500000' } })
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  const text = await page.locator('#arvWizard').innerText()
  assert(text.includes('Vi trenger litt mer informasjon'), 'ikke blokkert')
  assert(text.includes('Svar på spørsmålet om flere ledd'), 'blokkeringen om flere ledd mangler')
  assert(!/\d[\d ]* kr(?!, engangsbeløp)/.test(text), 'viser beløp selv om beregningen er blokkert') // prisen for et bo («Ta vare på resultatet») er ikke et arvebeløp
  await page.locator('#arvWizard [data-action="edit"][data-q="deeperDescendants"]').click()
  await choose(page, 'Er noen av barnebarna også døde, og etterlot de seg egne barn?', 'no')
  // Når spørsmålet er besvart, går veiviseren tilbake til resultatet, som nå kan beregnes
  await page.getByText('Slik blir arveoppgjøret – basert på svarene dine').waitFor()
  assert((await storedAnswers(page)).deeperDescendants === 'no', 'svaret ble ikke lagret')
}, { loggedIn: false })

await check('F14: lagret «Ja, forskudd» uten gavetidspunkt gir ingen fordeling mellom barna før tidspunktet er besvart', async page => {
  await savedResult(page, { ...ANSWERS, hasChildren: 'yes', children: [{ id: 'c1', alive: 'yes', name: 'Kari' }, { id: 'c2', alive: 'yes', name: 'Ola' }], advancements: 'yes', advancementAmounts: { c1: '300000' }, assets: { bank: '900000' } })
  await page.goto(`${BASE}/veiviser`)
  await ready(page)
  const text = await page.locator('#arvWizard').innerText()
  assert(text.includes('Vi kan ikke beregne fordelingen mellom barna sikkert'), 'blokkeringen om forskudd mangler')
  assert(!/\d[\d ]* kr(?!, engangsbeløp)/.test(text), 'viser beløp selv om beregningen er blokkert') // prisen for et bo («Ta vare på resultatet») er ikke et arvebeløp
  await page.locator('#arvWizard [data-action="edit"][data-q="advancementTiming"]').click()
  await choose(page, 'Når ble gavene gitt?', 'before2021')
  // Svaret lagres, og veiviseren går selv videre til spørsmålet som gaver før 2021 gjør aktuelt
  await page.getByText('Var gaven betydelig, uten at de andre barna har fått tilsvarende?').waitFor()
  assert((await storedAnswers(page)).advancementTiming === 'before2021', 'svaret ble ikke lagret')
}, { loggedIn: false })

await check('Tilgjengelighet (axe, WCAG 2.2 AA) og tastatur på mobil og PC', async () => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 900 }]) {
    const ctx = await browser.newContext({ viewport, bypassCSP: true })
    const page = await ctx.newPage()
    await page.addInitScript(() => localStorage.setItem('hs_analytics_consent', JSON.stringify({ v: 1, choice: 'denied' })))
    await page.goto(`${BASE}/veiviser`)
    await ready(page)
    await page.locator('#veiviser .phase-head').first().click()
    await page.evaluate(() => window.scrollTo(0, 0)) // axe regner ellers linjen øverst som et hinder over knappene
    await page.addScriptTag({ path: AXE })
    const v = await page.evaluate(async () => (await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }))
      .violations.filter(x => ['serious', 'critical'].includes(x.impact)).map(x => `${x.id}: ${x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`))
    assert(v.length === 0, `${viewport.width}px: ${v.join('; ')}`)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${viewport.width}px: vannrett rulling`)
    // Tastatur: fasen åpnes med Enter, og fokus er synlig
    await page.locator('#veiviser .phase-head').nth(1).focus()
    await page.keyboard.press('Enter')
    assert(await page.locator('#veiviser .phase-head').nth(1).getAttribute('aria-expanded') === 'true', 'Enter åpner ikke fasen')
    assert(await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none'), 'fokus er ikke synlig')
    await ctx.close()
  }
}, { loggedIn: false })

await browser.close()
console.log(results.join('\n'))
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0)
