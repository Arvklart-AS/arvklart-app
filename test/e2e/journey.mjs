// Akseptansetester for kundereisen (bølge 1B), i Chromium med simulert Supabase. Kjøres av test/e2e/run.sh.
import { BASE, EST, UID, ITEM, FIXTURES, now, category, launch, checker, assert, DEMO, demoBanner } from './fixtures.mjs'

const browser = await launch()
const results = []
const check = checker(browser, results)

// Betaling for nye bo (Stripe Checkout): «Stripe» simuleres ved at estate-checkout sender nettleseren rett tilbake
const ORDER = '0f0f0f0f-0000-4000-8000-000000000001'
const checkoutRoute = (page, bodies, { back = `${BASE}/app?betaling=fullfort&ordre=${ORDER}`, confirm = { status: 'completed', estate_id: EST, source: 'app' } } = {}) =>
  page.route('https://test.supabase.co/functions/v1/estate-checkout', route => {
    const body = JSON.parse(route.request().postData() || '{}')
    bodies.push(body)
    const res = body.action === 'create' ? { url: back, order_id: ORDER } : confirm
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res) })
  })

await check('Nytt bo: pris og vilkår, betaling med Stripe, og boet åpnes når betalingen er bekreftet', async (page, calls) => {
  const bodies = []
  await checkoutRoute(page, bodies)
  await page.goto(`${BASE}/`)
  await page.getByText('Testbo').first().waitFor()
  await page.getByRole('button', { name: '+ Nytt bo' }).click()
  await page.getByLabel('Navn på boet *').fill('Boet etter mormor')
  await page.getByText(/Et nytt bo koster 1\s990\skr \(engangsbeløp per bo\)/).waitFor()
  const pay = page.getByRole('button', { name: /^Gå til betaling/ })
  assert(await pay.isDisabled(), 'kan gå til betaling uten å godta vilkårene')
  await page.getByRole('checkbox', { name: /Jeg godtar vilkårene/ }).check()
  await pay.click()
  await page.waitForURL(`**/estate/${EST}`)
  const create = bodies.find(b => b.action === 'create')
  assert(create?.name === 'Boet etter mormor' && create.source === 'app', `feil bestilling: ${JSON.stringify(create)}`)
  assert(bodies.some(b => b.action === 'confirm' && b.order_id === ORDER), 'appen spurte ikke etter boet')
  assert(!calls.some(c => c.method === 'POST' && c.table === 'estates'), 'boet ble opprettet direkte i databasen')
})

await check('«Bestill her», innlogget: /app?nytt=1 åpner «Nytt bo» med fokus i navnefeltet, og adressen ryddes', async (page, calls) => {
  await page.goto(`${BASE}/app?nytt=1`)
  const navn = page.getByLabel('Navn på boet *')
  await navn.waitFor()
  assert(await navn.evaluate(e => e === document.activeElement), 'navnefeltet har ikke fokus')
  assert(new URL(page.url()).search === '', `adressen er ikke ryddet: ${page.url()}`)
  assert(!calls.some(c => c.path.includes('estate-checkout')), 'gikk til betaling uten å bli bedt om det')
})

await check('Nytt bo: avbrutt betaling oppretter ingenting, og adressen ryddes', async (page, calls) => {
  await page.goto(`${BASE}/app?betaling=avbrutt&ordre=${ORDER}`)
  await page.getByText('Betalingen ble avbrutt. Ingen bo er opprettet', { exact: false }).waitFor()
  assert(new URL(page.url()).search === '', `adressen er ikke ryddet: ${page.url()}`)
  assert(!calls.some(c => c.path.includes('estate-checkout')), 'kalte betalingen')
})

await check('Nytt bo: betalingen er ikke bekreftet ennå – sier fra, uten å late som boet finnes', async page => {
  const bodies = []
  await checkoutRoute(page, bodies, { confirm: { status: 'expired', source: 'app' } })
  await page.goto(`${BASE}/app?betaling=fullfort&ordre=${ORDER}`)
  await page.getByText('Betalingen ble ikke fullført, og økten er utløpt.', { exact: false }).waitFor()
  assert(page.url().endsWith('/app'), page.url())
})

await check('«+ Legg til gjenstander» gir valget «Et helt rom» («Legg til flere») eller «Én gjenstand»', async page => {
  // Oversikten: steg 2 «Gjenstander» fører til gjenstandslisten
  await page.goto(`${BASE}/estate/${EST}`)
  await page.getByRole('navigation', { name: 'Stegene i boet' }).getByRole('link', { name: /^02 Gjenstander/ }).click()
  await page.waitForURL(`**/estate/${EST}/gjenstander`)
  await page.getByRole('link', { name: '+ Legg til gjenstander' }).click()
  await page.waitForURL(`**/estate/${EST}/legg-til`)
  await page.getByRole('link', { name: /^Et helt rom/ }).click()
  await page.waitForURL(`**/estate/${EST}/add-many`)
  await page.goBack()
  await page.getByRole('link', { name: /^Én gjenstand/ }).click()
  await page.waitForURL(`**/estate/${EST}/add`)
})

await check('Søk i boet finner gjenstanden, og sier fra når ingenting passer', async page => {
  await page.goto(`${BASE}/estate/${EST}/gjenstander`)
  const card = page.getByRole('link', { name: /^Gyngestol/ })
  const search = page.getByRole('searchbox', { name: 'Søk i boet' })
  // På mobil ligger søket og filtrene bak én knapp, så gjenstandene kommer tidligere
  await card.waitFor()
  assert(!await search.isVisible(), 'søket er åpent fra start på mobil')
  await page.getByRole('button', { name: 'Søk og filtrer' }).click()
  await search.fill('gyng')
  await card.waitFor()
  await search.fill('eik')
  await card.waitFor()
  await search.fill('piano')
  await page.getByText('Ingen gjenstander passer «piano».').waitFor()
  assert(page.url().includes('sok=piano'), 'søket står ikke i adressen')
  await page.getByRole('button', { name: 'Søk og filtrer (1)' }).waitFor()
  // Et utvalg fanene ikke viser, åpner filtrene ved ny lasting, så det synes hvorfor listen er kortere
  await page.reload()
  assert(await search.inputValue() === 'piano', 'søket er skjult etter ny lasting')
  await page.getByRole('button', { name: 'Tøm søket' }).click()
  await card.waitFor()
})

await check('Gjenstandslisten på PC: søket og filtrene står alltid synlig, uten egen knapp', async page => {
  await page.goto(`${BASE}/estate/${EST}/gjenstander`)
  await page.getByRole('searchbox', { name: 'Søk i boet' }).waitFor()
  assert(!await page.getByRole('button', { name: /^Søk og filtrer/ }).isVisible(), 'knappen for mobil vises på PC')
}, { viewport: { width: 1280, height: 900 } })

await check('Gjenstandslisten: kortet åpner gjenstanden, og «Tilbake» går til samme utvalg', async page => {
  await page.goto(`${BASE}/estate/${EST}/gjenstander?vis=ingen-vil-ha`)
  await page.getByRole('heading', { name: 'Gjenstander', level: 1 }).waitFor()
  assert(await page.getByRole('combobox', { name: 'Vis' }).inputValue() === 'ingen-vil-ha', '«Vis» er ikke «Ingen ønsker ennå» før gjenstanden åpnes')
  await page.getByRole('link', { name: /^Gyngestol/ }).click()
  await page.waitForURL(`**/estate/${EST}/item/${ITEM}`)
  await page.getByRole('link', { name: '← Gjenstander' }).first().click()
  await page.waitForURL(`**/estate/${EST}/gjenstander?vis=ingen-vil-ha`)
  assert(await page.getByRole('combobox', { name: 'Vis' }).inputValue() === 'ingen-vil-ha', '«Vis» er ikke «Ingen ønsker ennå»')
})

await check('Gjenstandslisten: «Analyse» viser fordelingen per kategori og status', async page => {
  await page.goto(`${BASE}/estate/${EST}/gjenstander`)
  await page.getByRole('button', { name: 'Søk og filtrer' }).click()
  await page.getByRole('button', { name: 'Analyse' }).click()
  await page.getByRole('heading', { name: 'Gjenstander per kategori' }).waitFor()
  await page.getByText('Ingen ønsker ennå 1').waitFor()
  assert(page.url().includes('visning=analyse'), 'visningen står ikke i adressen')
})

await check('Én og én: «Nei takk» kan angres uten tidsfrist (gjenstanden blir stående, med «← Forrige» og «Endre svar»)', async page => {
  // Den gamle sveipeadressen åpner «Én og én» med det som venter på deg
  await page.goto(`${BASE}/estate/${EST}/swipe`)
  await page.waitForURL(`**/estate/${EST}/gjenstander?vis=venter&visning=en`)
  await page.getByRole('heading', { name: 'Gyngestol', level: 2 }).waitFor()
  const saved = page.waitForRequest(r => r.method() === 'POST' && r.url().includes('/rest/v1/item_passes'), { timeout: 5000 }).catch(() => null)
  await page.getByRole('button', { name: 'Nei takk', exact: true }).click()
  assert(await saved, '«nei takk» ble ikke lagret')
  // Den eneste gjenstanden er besvart: ferdig, med vei tilbake
  await page.getByText('Du har tatt stilling til alt').waitFor()
  await page.waitForTimeout(3000)
  await page.getByRole('button', { name: '← Forrige gjenstand' }).click()
  await page.getByText('Du har sagt nei takk').waitFor()
  const removed = page.waitForRequest(r => r.method() === 'DELETE' && r.url().includes('/rest/v1/item_passes'), { timeout: 5000 }).catch(() => null)
  await page.getByRole('button', { name: 'Endre svar' }).click()
  assert(await removed, '«nei takk» ble ikke fjernet')
  await page.getByRole('button', { name: 'Nei takk', exact: true }).waitFor({ timeout: 5000 }).catch(() => { throw new Error('knappene vises ikke igjen') })
})

await check('Arvinger: fjerning krever bekreftelse', async (page, calls) => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Fjern Kari' }).click()
  await page.getByRole('dialog', { name: 'Fjerne Kari?' }).waitFor()
  await page.getByRole('button', { name: 'Avbryt' }).click()
  assert(!calls.some(c => c.method === 'DELETE' && c.table === 'heirs'), 'arvingen ble slettet uten bekreftelse')
  await page.getByRole('button', { name: 'Fjern Kari' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Fjern' }).click()
  await page.waitForTimeout(300)
  assert(calls.some(c => c.method === 'DELETE' && c.table === 'heirs'), 'arvingen ble ikke slettet etter bekreftelse')
})

await check('Verdi på kortet er merket som anslag («ca.»)', async page => {
  await page.goto(`${BASE}/estate/${EST}/gjenstander`)
  await page.getByText(/^ca\. kr\s?1\s?500$|^ca\. 1\s?500\s?kr$/).first().waitFor()
})

// ── Bølge 2A ──────────────────────────────────────────────────────────────────
const U2 = '11111111-0000-0000-0000-000000000002'
const kari = { user_id: U2, display_name: 'Kari', avatar_color: '#A97C3F', email: 'kari@test.no' }
const bothWant = [{ user_id: UID }, { user_id: U2 }]
const contested = {
  estate_members: [
    { estate_id: EST, user_id: UID, role: 'admin', joined_at: now, profiles: FIXTURES.profiles[0] },
    { estate_id: EST, user_id: U2, role: 'member', joined_at: now, profiles: kari },
  ],
  profiles: [FIXTURES.profiles[0], kari],
  items: [
    { id: ITEM, estate_id: EST, title: 'Gyngestol', status: 'active', estimated_value: '1500', added_by: UID, created_at: now, category_id: 'c1', categories: category, interests: bothWant },
    { id: 'it-2', estate_id: EST, title: 'Maleri', status: 'active', estimated_value: null, added_by: UID, created_at: now, category_id: 'c1', categories: category, interests: bothWant },
  ],
  // Personene på listen som kan få gjenstander (koblet til kontoene)
  heirs: [{ id: 'heir-me', estate_id: EST, name: 'Test', email: 'test@test.no', relationship: 'Barn', percentage: 0, user_id: UID, created_at: now },
    { id: 'heir-kari', estate_id: EST, name: 'Kari', email: 'kari@test.no', relationship: 'Barn', percentage: 0, user_id: U2, created_at: now }],
  // getItems henter interessene fra egen tabell
  interests: [ITEM, 'it-2'].flatMap(item_id => [UID, U2].map(user_id => ({ id: `${item_id}-${user_id}`, item_id, user_id, created_at: now }))),
}

await check('Jevn verdifordeling: ukjent fordelingsverdi teller ikke som 0 og sperrer ikke de andre (F3)', async page => {
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Bruk jevn verdifordeling' }).click()
  await page.getByText('1 gjenstand mangler fordelingsverdi og er ikke med i den jevne fordelingen').waitFor()
  await page.getByRole('link', { name: 'Sett fordelingsverdi på Maleri' }).waitFor()
  await page.getByRole('button', { name: /Bekreft og tildel \(1\)/ }).waitFor()
}, { fixtures: { ...contested, items: contested.items.map(i => (i.id === ITEM ? { ...i, agreed_value: 1500, agreed_value_source: 'ai' } : i)) } })

await check('Invitasjon i ett skjermbilde: kortet vises etter «Legg til arving», med melding, SMS og e-post', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: '+ Legg til arving' }).click()
  await page.getByLabel('Fullt navn *').fill('Lars')
  await page.getByLabel('E-post (den arvingen logger inn med)').fill('lars@test.no')
  await page.getByRole('button', { name: 'Legg til arving', exact: true }).click()
  await page.getByRole('heading', { name: 'Send invitasjonen til Lars' }).waitFor()
  await page.getByText(/Hei Lars! Jeg har invitert deg til «Testbo».*lars@test\.no.*\/join\/ABC123/).waitFor()
  const mail = await page.getByRole('link', { name: 'Send e-post' }).getAttribute('href')
  assert(mail.startsWith('mailto:lars@test.no?subject='), mail)
  assert((await page.getByRole('link', { name: 'Send SMS' }).getAttribute('href')).startsWith('sms:'), 'SMS-lenke mangler')
  await page.getByRole('button', { name: 'English' }).click()
  await page.getByText(/^Hi Lars! I have invited you/).waitFor()
  await page.getByRole('button', { name: 'Ferdig' }).click()
  assert(await page.getByRole('heading', { name: 'Send invitasjonen til Lars' }).count() === 0, 'kortet ble ikke lukket')
  // Fra «Inviter arvingene»: én tydelig knapp per arving som ikke har blitt med; kode og lenke er lagt bort
  assert(!(await page.getByRole('button', { name: 'Kopier kode' }).isVisible()), 'koden er fortsatt hovedvalget')
  await page.getByRole('button', { name: 'Send invitasjon til Kari' }).click()
  await page.getByRole('heading', { name: 'Send invitasjonen til Kari' }).waitFor()
})

// Med flere arvinger er siden lang; skjemaet må åpnes der brukeren ser det (feil funnet i manuell test på mobil)
const manyHeirs = ['Kari', 'Lars', 'Mona', 'Per', 'Eva', 'Ola'].map((name, i) => ({ id: `h${i}`, estate_id: EST, name, email: `${name.toLowerCase()}@test.no`,
  relationship: 'Barn', percentage: 0, created_at: now }))
await check('Legg til arving: skjemaet åpnes synlig med fokus i navnefeltet, også når siden er lang', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Send invitasjon til Ola' }).waitFor()
  await page.getByRole('button', { name: '+ Legg til arving' }).click()
  await page.waitForFunction(() => document.activeElement?.id === 'heirs-f2', null, { timeout: 3000 })
  await page.waitForTimeout(600) // myk rulling
  const inView = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight })
  assert(inView, 'navnefeltet er utenfor skjermen')
  assert(await page.getByRole('button', { name: '+ Legg til arving' }).getAttribute('aria-expanded') === 'true', 'knappen sier ikke at skjemaet er åpent')
}, { fixtures: { heirs: manyHeirs } })

await check('Administrer: «Send invitasjoner» går til arvingene, lenken er en reserve', async page => {
  await page.goto(`${BASE}/estate/${EST}/admin`)
  assert(!(await page.getByRole('button', { name: 'Kopier lenke' }).isVisible()), 'lenken er fortsatt hovedvalget')
  await page.getByRole('button', { name: 'Send invitasjoner' }).click()
  await page.waitForURL(`**/estate/${EST}/heirs`)
})

await check('Invitasjon som ikke stemmer: viser innlogget e-post, kopier, prøv igjen og bytt konto', async page => {
  await page.goto(`${BASE}/join/ABC123`)
  await page.getByText('Du er ikke lagt til i dette boet ennå').waitFor()
  await page.getByText('test@test.no').waitFor()
  await page.getByRole('button', { name: 'Kopier e-postadressen min' }).waitFor()
  await page.getByRole('button', { name: 'Prøv igjen' }).waitFor()
  await page.getByRole('button', { name: 'Logg inn med en annen e-post' }).waitFor()
}, { rpc: { join_estate: { status: 400, body: { code: 'P0001', message: 'not_invited' } } } })

await check('Arving: ser neste steg og egne ønsker, ikke admin-verktøyene', async page => {
  await page.goto(`${BASE}/estate/${EST}`)
  // Begge ønskene deles med Kari: «Ditt neste steg» ber om å snakke sammen
  await page.getByRole('heading', { name: '2 av ønskene dine ønskes også av andre' }).waitFor()
  assert(await page.getByRole('link', { name: 'Administrer boet' }).count() === 0, 'arvingen ser «Administrer boet»')
  // Navneknappen gir den private statusen, med samme neste oppgave
  await page.getByRole('button', { name: /^Meny for/ }).click()
  await page.locator('#a-hvp').getByText('2 av ønskene dine ønskes også av andre').waitFor()
  await page.keyboard.press('Escape')
  await page.goto(`${BASE}/estate/${EST}/gjenstander?vis=mine`)
  await page.getByRole('button', { name: 'Søk og filtrer' }).click()
  assert(await page.getByRole('combobox', { name: 'Vis' }).inputValue() === 'mine', '«Mine ønsker» er ikke valgt')
  await page.getByRole('option', { name: /^Mine ønsker/ }).first().waitFor({ state: 'attached' })
  assert(/\(2\)/.test(await page.getByRole('option', { name: /^Mine ønsker/ }).first().textContent()), '«Mine ønsker» teller ikke 2')
  // «Bo og familie»: kalkulatoren kan leses, men bare administrator legger til arvinger og lagrer
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('heading', { name: 'Fordelingskalkulator' }).waitFor()
  assert(await page.getByRole('button', { name: '+ Legg til arving' }).count() === 0, 'arvingen kan legge til arvinger')
  assert(await page.getByRole('button', { name: 'Lagre innstillinger' }).count() === 0, 'arvingen kan lagre fordelingsmåten')
}, { fixtures: { ...contested, estate_members: [
  { estate_id: EST, user_id: UID, role: 'member', joined_at: now, profiles: FIXTURES.profiles[0] },
  { estate_id: EST, user_id: U2, role: 'admin', joined_at: now, profiles: kari },
] } })

// Arveveiviseren på engelsk (E1): bare med ?lang=en, som appen sender når VITE_GUIDE_EN er slått på
await check('Veiviser: norsk som standard, engelsk grensesnitt med ?lang=en og merknad om at norsk gjelder', async page => {
  await page.goto(`${BASE}/arveveiviser/ramme.html`)
  await page.getByRole('heading', { name: 'Hvem arver – og hvor mye?' }).waitFor()
  assert(await page.evaluate(() => document.documentElement.lang) === 'no', 'html lang er ikke no')
  await page.goto(`${BASE}/arveveiviser/ramme.html?lang=en`)
  await page.getByRole('heading', { name: 'Who inherits – and how much?' }).waitFor()
  await page.getByText('the Norwegian version is the authoritative one', { exact: false }).first().waitFor()
  await page.getByRole('heading', { name: 'Glossary' }).waitFor()
  assert(await page.evaluate(() => document.documentElement.lang) === 'en', 'html lang er ikke en')
  await page.locator('.phase-title', { hasText: 'Right after the death' }).waitFor()
  await page.locator('.phase-head').first().click()
  await page.getByText('Check your chances of a funeral grant').waitFor()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('heading', { name: 'Who are you in this inheritance settlement?' }).waitFor()
  await page.getByRole('button', { name: /Surviving spouse or cohabitant/ }).click()
  await page.getByRole('heading', { name: 'When did the deceased die?' }).waitFor()
  // Ingen norske knapper eller spørsmål i veiviseren på engelsk
  const wizardText = await page.locator('#arvWizard').innerText()
  assert(!/\b(Neste|Tilbake|Hvorfor spør vi|Spørsmål \d)/.test(wizardText), `norsk tekst i engelsk veiviser: ${wizardText.slice(0, 200)}`)
}, { loggedIn: false })

await check('Veiviser i appen: uten VITE_GUIDE_EN får engelske brukere den norske veiviseren med forklaring', async page => {
  await page.addInitScript(() => localStorage.setItem('hs_lang', 'en'))
  await page.goto(`${BASE}/veiviser`)
  await page.getByText('The inheritance guide follows Norwegian law and is only available in Norwegian.').waitFor()
  const src = await page.locator('iframe').getAttribute('src')
  assert(!src.includes('lang=en'), `iframe ber om engelsk uten at det er slått på: ${src}`)
}, { loggedIn: false })

// E-postmalene (supabase/e-postmaler) velger språk ut fra user_metadata.lang, som settes ved registrering
for (const [lang, tab, submit] of [['no', 'Opprett konto', 'Opprett konto'], ['en', 'Create account', 'Create account']]) {
  await check(`Registrering: språket (${lang}) sendes med, så bekreftelses-e-posten kommer på riktig språk`, async page => {
    let body = null
    await page.route('https://test.supabase.co/auth/v1/signup**', route => { body = JSON.parse(route.request().postData() || '{}'); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ id: 'u-new', email: 'ny@test.no', user_metadata: {} }) }) })
    if (lang === 'en') await page.addInitScript(() => localStorage.setItem('hs_lang', 'en'))
    await page.goto(`${BASE}/logg-inn`)
    await page.getByRole('button', { name: tab }).first().click()
    await page.locator('#login-f1').fill('Kari')
    await page.locator('#login-f2').fill('ny@test.no')
    await page.locator('#login-f3').fill('hemmelig123')
    await page.getByRole('button', { name: submit }).last().click()
    for (let i = 0; i < 50 && !body; i++) await page.waitForTimeout(100)
    assert(body, 'ingen registrering ble sendt')
    assert(body.data?.lang === lang, `lang i metadata var ${JSON.stringify(body.data?.lang)}, ventet ${lang}`)
    assert(body.data?.display_name === 'Kari', 'navnet ble ikke sendt')
  }, { loggedIn: false })
}

// Kontosletting: feiler den, får brukeren en fast melding på sitt språk – aldri råtekst fra serveren
await check('Slett konto: feil gir en fast melding, ikke råtekst fra serveren', async page => {
  await page.route('https://test.supabase.co/functions/v1/delete-account', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ success: false, code: 'delete_failed', error: 'violates foreign key constraint xyz on table secret_stuff' }) }))
  await page.goto(`${BASE}/konto`)
  await page.getByRole('button', { name: 'Slett min konto' }).click()
  await page.getByRole('button', { name: 'Ja, slett permanent' }).click()
  await page.getByText('Kontoen kunne ikke slettes helt. Prøv igjen, eller kontakt oss.').waitFor()
  assert(await page.getByText(/foreign key|secret_stuff/).count() === 0, 'råtekst fra serveren vises')
})

await check('Oversikten: fire nummererte steg, og «Praktisk» i toppfeltet leder til dokumentarkivet og sjekklisten', async page => {
  await page.goto(`${BASE}/estate/${EST}`)
  const steps = page.getByRole('navigation', { name: 'Stegene i boet' })
  await steps.waitFor()
  const nrs = await steps.locator('.a-n').allTextContents()
  assert(JSON.stringify(nrs) === JSON.stringify(['01', '02', '03', '04']), `numrene er ${JSON.stringify(nrs)}`)
  // «Praktisk» er ikke et steg: den står i toppfeltet
  await page.getByRole('link', { name: 'Praktisk', exact: true }).click()
  await page.waitForURL(`**/estate/${EST}/praktisk`)
  await page.getByText('Ikke et steg dere må gjennom', { exact: false }).waitFor()
  await page.getByRole('link', { name: /^Dokumenter/ }).click()
  await page.waitForURL(`**/estate/${EST}/documents`)
  await page.goto(`${BASE}/estate/${EST}/praktisk`)
  await page.getByRole('link', { name: /^Sjekkliste/ }).click()
  await page.waitForURL(`**/estate/${EST}/tasks`)
})

await check('Administrator: «Administrer boet» på oversikten, og arvinger og fordelingskalkulatoren i «Bo og familie»', async page => {
  await page.goto(`${BASE}/estate/${EST}`)
  await page.getByRole('link', { name: 'Administrer boet' }).click()
  await page.waitForURL(`**/estate/${EST}/admin`)
  await page.goto(`${BASE}/estate/${EST}`)
  await page.getByRole('navigation', { name: 'Stegene i boet' }).getByRole('link', { name: /^01 Bo og familie/ }).click()
  await page.waitForURL(`**/estate/${EST}/heirs`)
  await page.getByRole('heading', { name: 'Fordelingskalkulator' }).waitFor()
  await page.getByRole('button', { name: '+ Legg til arving' }).waitFor()
  await page.getByRole('button', { name: 'Lagre innstillinger' }).waitFor()
})

await check('Demoen viser bare det demokontoen kan bruke', async page => {
  await page.goto(`${BASE}/estate/${EST}`)
  await demoBanner(page).waitFor() // demobanneret: økten er en demoøkt
  await page.getByRole('navigation', { name: 'Stegene i boet' }).waitFor()
  for (const name of ['Administrer boet', '← Alle bo']) assert(await page.getByRole('link', { name }).count() === 0, `demoen viser ${name}`)
  await page.getByRole('link', { name: 'Praktisk', exact: true }).click()
  await page.getByRole('link', { name: /^Sjekkliste/ }).waitFor()
  for (const name of [/^Dokumenter/, /^Oppgaver og bidrag/]) assert(await page.getByRole('link', { name }).count() === 0, `demoen viser ${name}`)
  await page.goto(`${BASE}/estate/${EST}/gjenstander`)
  await page.getByRole('link', { name: /^Gyngestol/ }).waitFor()
  assert(await page.getByRole('button', { name: 'Slett «Gyngestol»' }).count() === 0, 'demoen kan slette gjenstander')
  assert(await page.getByRole('link', { name: '+ Legg til gjenstander' }).count() === 0, 'demoen kan legge til gjenstander')
  await page.getByRole('link', { name: 'Prøv AI-verdivurdering' }).waitFor()
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('heading', { name: 'Fordelingskalkulator' }).waitFor()
  assert(await page.getByRole('button', { name: '+ Legg til arving' }).count() === 0, 'demoen kan legge til arvinger')
}, { ...DEMO })

await check('Innloggingen lover ikke kunder eller partnere som ikke finnes', async page => {
  await page.goto(`${BASE}/logg-inn`)
  await page.getByRole('heading', { name: 'Arvklart' }).waitFor()
  assert(await page.getByText(/begravelsesbyrå|profesjonelle plattformen/i).count() === 0, 'udokumentert påstand vises')
}, { loggedIn: false })

await browser.close()
console.log(results.join('\n'))
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0)
