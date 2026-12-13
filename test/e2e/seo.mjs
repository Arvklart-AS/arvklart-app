// Akseptansetester for teknisk SEO mot det bygde nettstedet med hodene og omskrivingene fra vercel.json
// (test/e2e/staticServer.mjs): forhåndsrendret HTML uten JavaScript, robots.txt og sitemap.xml som filer,
// noindex på alt som ikke er offentlige sider, én canonical, og at hydreringen ikke endrer noe for brukerne
// (norsk/engelsk, innlogget/ikke innlogget, demo, innlogging og direkte lenker). Kjøres av test/e2e/run.sh.
import { BASE, EST, launch, checker, assert, sessionFor, DEMO, demoBanner } from './fixtures.mjs'
import { PUBLIC_PAGES, SITE_URL } from '../../src/seo/pages.js'
import { runHttpChecks, H1_NAME } from '../seo/httpChecks.mjs'

const browser = await launch()
const results = []
const check = checker(browser, results)
// Forsidens overskrift. Uttrykket i båndet skifter, så teksten kontrolleres som det tilgjengelige
// navnet, som alltid er den samme hele setningen (src/nettsted/Rotator.jsx).
const H1_NO = H1_NAME
const H1_EN = 'Divide the belongings with one shared overview'
// De fire offentlige sidene finnes bare på norsk (src/seo/pages.js). Et engelsk språkvalg gjelder
// appen, veiviseren og innloggingen; disse sidene vises på norsk uansett.
const h1Name = async page => (await page.locator('h1').ariaSnapshot()).match(/heading "([^"]+)"/)?.[1]
// «Bestill her» står ved siden av som konturknapp (btn--linje); demoknappen er den fylte
const demoKnapp = page => page.locator('.hdr a.btn:not(.btn--linje)')
// På smale skjermer (testenes standard er 390 px) ligger menylenkene i <details class="menu">
const loggInn = async page => {
  const nav = page.locator('.hdr .nav a[href="/logg-inn"]')
  if (await nav.isVisible()) return nav
  await page.locator('.menu > summary').click()
  return page.locator('.menu__panel a[href="/logg-inn"]')
}

// ── HTTP: det søkemotorene får før JavaScript (samme sjekker som scripts/check-seo.mjs kjører mot Vercel) ─────
for (const line of await runHttpChecks(BASE)) results.push(line)

// ── Nettleseren ────────────────────────────────────────────────────────────────────────────────────────
// Følger siden fra første byte: synligheten av den forhåndsrendrede teksten før appens skript kjører, om noe i
// #root fjernes (hydreringen skal ikke bytte ut DOM-en), layoutskift, konsollfeil og brudd på innholdsreglene.
async function observe(page, { lang } = {}) {
  const errors = []
  // Unntatt: nettverksfeil fra den simulerte Supabase (ingen sanntid på wss://test.supabase.co) og stengte skrifttyper
  page.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/Failed to load resource|WebSocket connection to 'wss:\/\/test\.supabase\.co/.test(m.text())) errors.push(m.text().slice(0, 200)) })
  page.on('pageerror', e => errors.push(e.message.slice(0, 200)))
  // Skrifttypene stenges, så bytte av skrift ikke gir layoutskift i målingen
  await page.route(/fonts\.(googleapis|gstatic)\.com/, route => route.abort())
  // Bare første lasting: skriptet kjører på hver navigering og ville ellers overskrevet et
  // språkbytte brukeren gjør i testen (toggleLang laster siden på nytt). Språket ligger
  // i localStorage og følger likevel med til neste side.
  if (lang) await page.addInitScript(l => { if (localStorage.getItem('hs_lang') === null) localStorage.setItem('hs_lang', l) }, lang)
  await page.addInitScript(() => {
    window.__seo = { removed: 0, visibility: null, h1: null, shift: 0, csp: [] }
    document.addEventListener('securitypolicyviolation', e => window.__seo.csp.push(`${e.violatedDirective} ${e.blockedURI}`))
    new PerformanceObserver(list => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__seo.shift += e.value }).observe({ type: 'layout-shift', buffered: true })
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return // HTML-en er lest, appens skript har ikke kjørt
      const root = document.getElementById('root')
      window.__seo.visibility = getComputedStyle(root).visibility
      window.__seo.h1 = root.querySelector('h1')
      window.__seo.prerendered = root.hasAttribute('data-prerendered')
      new MutationObserver(ms => { for (const m of ms) window.__seo.removed += m.removedNodes.length }).observe(root, { childList: true, subtree: true })
    })
  })
  return async () => page.evaluate(() => ({ ...window.__seo, sameH1: window.__seo.h1 === document.querySelector('#root h1'), h1: undefined }))
    .then(s => ({ ...s, errors }))
}
const settle = page => page.waitForTimeout(800)
const noErrors = s => assert(s.errors.length === 0 && s.csp.length === 0, `feil: ${[...s.errors, ...s.csp].join(' | ')}`)
const canonicals = page => page.evaluate(() => [...document.querySelectorAll('link[rel=canonical]')].map(l => l.href))

await check('Uten JavaScript: forsiden viser overskrift, tekst og lenker', async () => {
  const ctx = await browser.newContext({ javaScriptEnabled: false })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/`)
  assert(await h1Name(page) === H1_NO, `overskriften vises ikke: ${await h1Name(page)}`)
  assert(await page.getByText('Fra første bilde til dokumentert fordeling').isVisible(), 'teksten vises ikke')
  // «Kontakt» står både i hovedmenyen og i bunnmenyen
  assert(await page.getByRole('link', { name: 'Kontakt', exact: true }).count() === 2, 'lenken til Kontakt mangler i hovedmenyen eller bunnmenyen')
  for (const [path, h1] of [['/kontakt', 'Hva kan vi hjelpe deg med?'], ['/slik-fungerer-det', 'Slik fordeler dere innbo med Arvklart'], ['/om-oss', 'Teamet bak Arvklart']]) {
    await page.goto(BASE + path)
    assert(await h1Name(page) === h1, `${path} er ikke forhåndsrendret: ${await h1Name(page)}`)
  }
  await ctx.close()
}, { loggedIn: false })

await check('Norsk, ikke innlogget: hydrering uten at noe byttes ut, uten layoutskift og uten feil', async page => {
  const state = await observe(page)
  await page.goto(`${BASE}/`)
  await demoKnapp(page).waitFor()
  await settle(page)
  const s = await state()
  assert(s.prerendered && s.visibility === 'visible', `forhåndsrendret ${s.prerendered}, synlighet ${s.visibility}`)
  assert(s.sameH1, 'overskriften ble byttet ut')
  assert(s.removed === 0, `${s.removed} noder ble fjernet fra #root`)
  assert(s.shift < 0.01, `layoutskift ${s.shift}`)
  noErrors(s)
  assert(JSON.stringify(await canonicals(page)) === JSON.stringify([`${SITE_URL}/`]), `canonical: ${await canonicals(page)}`)
  // Siden er interaktiv: menyen på mobil åpnes (<details>, lukkes med Escape)
  await page.locator('.menu > summary').click()
  assert(await page.locator('.menu').evaluate(e => e.open), 'menyen reagerer ikke')
  await page.keyboard.press('Escape')
  assert(!(await page.locator('.menu').evaluate(e => e.open)), 'menyen lukkes ikke med Escape')
}, { loggedIn: false })

await check('Norsk, ikke innlogget: kontaktsiden hydreres uten feil', async page => {
  const state = await observe(page)
  await page.goto(`${BASE}/kontakt`)
  await settle(page)
  const s = await state()
  assert(s.prerendered && s.sameH1 && s.removed === 0, `byttet ut: ${s.removed}`)
  noErrors(s)
  assert(await page.title() === 'Kontakt | Arvklart', `tittel: ${await page.title()}`)
}, { loggedIn: false })

await check('Engelsk språkvalg, ikke innlogget: forsiden vises på engelsk, uten feil', async page => {
  // Den forhåndsrendrede HTML-en er norsk (det søkemotorene leser). Med engelsk språkvalg hydreres
  // den ikke; appen rendrer siden på engelsk, og den norske teksten er skjult til den er byttet ut.
  const state = await observe(page, { lang: 'en' })
  await page.goto(`${BASE}/`)
  await page.getByRole('heading', { level: 1, name: H1_EN }).waitFor()
  await settle(page)
  const s = await state()
  assert(s.prerendered && s.visibility === 'hidden', `synlighet før appen: ${s.visibility}`)
  assert(await page.locator('#root').evaluate(r => getComputedStyle(r).visibility) === 'visible', 'siden er fortsatt skjult')
  assert(await page.getByText('Fordel arvegjenstandene').count() === 0, 'norsk tekst står igjen')
  noErrors(s)
  assert(await page.title() === 'Sharing out household contents in an inheritance | Arvklart', `tittel: ${await page.title()}`)
  assert(await page.locator('.ak').getAttribute('lang') === 'en', 'innholdet er ikke merket som engelsk')
  // Begge språk ligger på samme adresse: én canonical, ingen hreflang (det finnes ingen språkadresser)
  assert(JSON.stringify(await canonicals(page)) === JSON.stringify([`${SITE_URL}/`]), 'én canonical')
  assert(await page.locator('link[rel=alternate][hreflang]').count() === 0, 'hreflang peker på språkadresser som ikke finnes')
}, { loggedIn: false })

await check('Engelsk: de tre undersidene, språkbytte fra bunnteksten og overgangen til demoen', async page => {
  const state = await observe(page, { lang: 'en' })
  for (const [path, h1, tittel] of [
    ['/slik-fungerer-det', 'How you share out a home with Arvklart', 'How you share out household contents with Arvklart'],
    ['/om-oss', 'The team behind Arvklart', 'About us | Arvklart'],
    ['/kontakt', 'What can we help you with?', 'Contact | Arvklart'],
  ]) {
    await page.goto(BASE + path)
    await page.getByRole('heading', { level: 1, name: h1 }).waitFor()
    assert(await page.title() === tittel, `${path}: tittel ${await page.title()}`)
    assert(await page.locator('.ak').getAttribute('lang') === 'en', `${path}: feil språkmerking`)
    assert(JSON.stringify(await canonicals(page)) === JSON.stringify([SITE_URL + path]), `${path}: ${await canonicals(page)}`)
  }
  // Språkbytte fra bunnteksten: samme side, nå på norsk
  await page.getByRole('link', { name: 'Norsk', exact: true }).click()
  await page.waitForFunction(() => localStorage.getItem('hs_lang') === 'no')
  await page.waitForFunction(() => document.querySelector('.ak')?.lang === 'nb')
  await page.getByRole('heading', { level: 1, name: 'Hva kan vi hjelpe deg med?' }).waitFor()
  assert(new URL(page.url()).pathname === '/kontakt', `språkbytte flyttet siden til ${page.url()}`)
  noErrors(await state())
  // resetLang: false — ellers fjerner oppsettet språkvalget igjen når toggleLang laster siden på nytt,
  // og testen måler bare den forhåndsrendrede norske HTML-en i stedet for selve byttet.
}, { loggedIn: false, resetLang: false })

for (const lang of ['no', 'en']) {
  await check(`Innlogget (${lang}) åpner «/» (bokmerke): forhåndsrendret tekst skjult, rett til appen på /app`, async page => {
    const state = await observe(page, { lang })
    await page.goto(`${BASE}/`)
    await page.waitForURL(`${BASE}/app`)
    await page.getByText('Testbo').first().waitFor()
    await settle(page)
    const s = await state()
    assert(s.prerendered && s.visibility === 'hidden', `synlighet før appen: ${s.visibility}`)
    assert(await page.locator('.ak').count() === 0, 'forsiden vises for en innlogget som åpnet «/» direkte')
    noErrors(s)
    assert((await canonicals(page)).length === 0, 'appen har canonical')
  })
}

await check('Filmene følger språket og skjermbredden, og lastes først ved trykk', async page => {
  const lastet = []
  page.on('request', r => { if (r.url().endsWith('.mp4')) lastet.push(new URL(r.url()).pathname) })
  const sider = [
    { path: '/', navn: 'forsidefilm', apne: () => page.locator('.film__knapp') },
    { path: '/slik-fungerer-det', navn: 'slik-fungerer-det', apne: () => page.locator('.side-lenker a[href$=".mp4"]') },
  ]
  const kontroller = async sp => {
    for (const { path, navn, apne } of sider) {
      await page.goto(BASE + path)
      await page.locator(`.ak[lang="${sp === 'no' ? 'nb' : 'en'}"]`).waitFor()
      await settle(page)
      assert(lastet.length === 0, `${path}: ${lastet} ble lastet før noen trykket`)
      for (const [bredde, mobil] of [[1280, ''], [390, '-mobil']]) {
        await page.setViewportSize({ width: bredde, height: 844 })
        if (path === '/') {
          const bilde = page.locator('.film__plakat')
          await bilde.scrollIntoViewIfNeeded()
          await page.waitForFunction(fil => document.querySelector('.film__plakat').currentSrc.endsWith(fil), `/nettsted/${navn}-${sp}${mobil}-plakat.webp`)
        }
        await apne().click()
        const video = page.locator('.filmdialog[open] video')
        await video.waitFor()
        assert(await video.getAttribute('src') === `/nettsted/${navn}-${sp}${mobil}.mp4`, `${path} (${sp}, ${bredde} px): ${await video.getAttribute('src')}`)
        assert(await video.getAttribute('poster') === `/nettsted/${navn}-${sp}${mobil}-plakat.webp`, `${path} (${sp}, ${bredde} px): ${await video.getAttribute('poster')}`)
        assert(await video.evaluate(v => v.controls && !v.loop && !v.autoplay && !v.muted), 'filmen mangler kontroller, eller går av seg selv')
        const r = await page.locator('.filmdialog').boundingBox()
        assert(Math.abs(r.x - (bredde - r.x - r.width)) < 20 && r.y > 10, `${path} (${bredde} px): filmvinduet står ikke midt på skjermen (${r.x}, ${r.y})`)
        await page.locator('.filmdialog__lukk').click()
        await video.waitFor({ state: 'detached' })
      }
      lastet.length = 0
    }
  }
  await kontroller('no')
  // Byttet gjøres av brukeren i bunnteksten, ikke ved å sette lagret språk
  await page.getByRole('link', { name: 'English', exact: true }).click()
  await page.waitForFunction(() => localStorage.getItem('hs_lang') === 'en')
  await page.locator('.ak[lang="en"]').waitFor()
  await kontroller('en')
}, { loggedIn: false, resetLang: false })

await check('Innlogget: «Tilbake til hjemmesiden» viser forsiden med menyen øverst, og «Mine bo» går til /app', async page => {
  const state = await observe(page)
  await page.goto(`${BASE}/estate/${EST}`)
  await page.getByText('Testbo').first().waitFor()
  await page.locator('.tb-logo').click()
  await page.getByRole('menuitem', { name: /Tilbake til hjemmesiden/ }).click()
  await page.waitForURL(`${BASE}/`)
  await page.locator('.ak.ak--innlogget').waitFor()
  // Menyen er den samme som for utloggede, med «Mine bo» i stedet for «Logg inn»
  assert(await page.locator('.tb-logo').count() === 0, 'appens toppfelt står over forsiden')
  const meny = async () => page.locator('.hdr .menu__panel a').evaluateAll(a => a.map(e => e.getAttribute('href')))
  assert(JSON.stringify(await meny()) === JSON.stringify(['/slik-fungerer-det', '/veiviser', '/om-oss', '/kontakt', '/app', '/app?nytt=1']), `menyen: ${await meny()}`)
  // «Prøv demo» finnes, og spør før kontoen logges ut; «Avbryt» lar alt stå
  let sporsmal = ''
  page.once('dialog', d => { sporsmal = d.message(); d.dismiss() })
  await page.locator('.hdr').getByRole('link', { name: 'Prøv demo' }).click()
  await page.waitForTimeout(300)
  assert(/logget ut av kontoen din/.test(sporsmal), `spørsmålet før demoen: «${sporsmal}»`)
  assert(new URL(page.url()).pathname === '/', 'avbrutt demo navigerte bort')
  // Fra en underside fører logoen til forsiden, ikke til appen
  await page.goto(`${BASE}/om-oss`)
  await page.locator('.ak.ak--innlogget .hdr .brand').click()
  await page.waitForURL(`${BASE}/`)
  await page.getByRole('heading', { level: 1, name: /Fordel arvegjenstandene/ }).waitFor()
  await page.locator('.hdr .menu > summary').click()
  await page.locator('.hdr .menu__panel').getByRole('link', { name: 'Mine bo' }).click()
  await page.waitForURL(`${BASE}/app`)
  await page.getByText('Testbo').first().waitFor()
  await page.locator('.tb-logo').click()
  await page.getByRole('menuitem', { name: 'Mine bo' }).click()
  await page.waitForURL(`${BASE}/app`)
  noErrors(await state())
})

await check('Gammel adresse /home: permanent til «/» (ikke innlogget: forsiden; innlogget: appen)', async page => {
  const r = await fetch(`${BASE}/home`, { redirect: 'manual' })
  assert(r.status === 308 && r.headers.get('location') === '/', `/home: ${r.status} ${r.headers.get('location')}`)
  await page.goto(`${BASE}/home`)
  await page.waitForURL(`${BASE}/app`)
  await page.getByText('Testbo').first().waitFor()
})

await check('Gammel adresse /home uten innlogging: forsiden på «/»', async page => {
  await page.goto(`${BASE}/home`)
  await page.waitForURL(`${BASE}/`)
  await demoKnapp(page).waitFor()
}, { loggedIn: false })

await check('E-postbekreftelse (#access_token på «/»): forsiden hydreres ikke, brukeren havner i appen', async page => {
  const { session } = await import('./fixtures.mjs')
  await page.route('https://test.supabase.co/auth/v1/user', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user) }))
  const state = await observe(page)
  await page.goto(`${BASE}/#access_token=${session.access_token}&refresh_token=r&expires_in=3600&token_type=bearer&type=signup`)
  await page.waitForURL(`${BASE}/app`)
  await page.getByText('Testbo').first().waitFor()
  const s = await state()
  assert(s.prerendered && s.visibility === 'hidden', `forsiden ble vist før appen: ${s.visibility}`)
  assert(!page.url().includes('access_token'), 'økten står igjen i adressen')
  assert(await page.evaluate(() => Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k))), 'økten ble ikke lagret')
  noErrors(s)
}, { loggedIn: false })

await check('Lenke for nytt passord (#type=recovery på /nytt-passord): skjemaet vises som før', async page => {
  const { session } = await import('./fixtures.mjs')
  await page.route('https://test.supabase.co/auth/v1/user', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session.user) }))
  await page.goto(`${BASE}/nytt-passord#access_token=${session.access_token}&refresh_token=r&expires_in=3600&token_type=bearer&type=recovery`)
  await page.getByRole('heading', { name: 'Velg nytt passord' }).waitFor()
  assert(new URL(page.url()).pathname === '/nytt-passord', `sendt videre til ${page.url()}`)
}, { loggedIn: false })

await check('Invitasjon uten innlogging: til innlogging, og koden huskes til etter innlogging', async page => {
  await page.goto(`${BASE}/join/ABC123`)
  await page.waitForURL(`${BASE}/logg-inn`)
  await page.getByText(/Du er invitert til et bo/).waitFor()
  assert(await page.evaluate(() => localStorage.getItem('pendingJoinCode')) === 'ABC123', 'invitasjonskoden ble ikke husket')
}, { loggedIn: false })

await check('Innlogging fra forsiden: etter innlogging til appen på /app', async page => {
  const { session } = await import('./fixtures.mjs')
  await page.route('https://test.supabase.co/auth/v1/token**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }))
  await page.goto(`${BASE}/`)
  await (await loggInn(page)).click()
  await page.waitForURL(`${BASE}/logg-inn`)
  await page.locator('input[type=email]').fill('test@test.no')
  await page.locator('input[type=password]').fill('hemmelig')
  await page.locator('input[type=password]').press('Enter')
  await page.waitForURL(`${BASE}/app`)
  await page.getByText('Testbo').first().waitFor()
}, { loggedIn: false })

// «Bestill her» (src/nettsted/useBestill.js): innloggingen husker bestillingen, og «Mine bo» åpner «Nytt bo» etterpå
await check('«Bestill her» fra forsiden: innloggingen sier hva som bestilles, og etter innlogging åpnes «Nytt bo» på /app', async page => {
  const { session } = await import('./fixtures.mjs')
  await page.route('https://test.supabase.co/auth/v1/token**', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }))
  await page.goto(`${BASE}/`)
  await page.locator('.hero a.btn--linje', { hasText: 'Bestill her' }).click()
  await page.waitForURL(`${BASE}/logg-inn?bestill=1`)
  await page.getByText(/Du bestiller et nytt bo til 1\s990\skr/).waitFor()
  assert(await page.getByText('Ditt navn *').isVisible(), 'registreringen står ikke først')
  await page.getByRole('button', { name: 'Logg inn', exact: true }).first().click()
  await page.locator('input[type=email]').fill('test@test.no')
  await page.locator('input[type=password]').fill('hemmelig')
  await page.locator('input[type=password]').press('Enter')
  await page.waitForURL(`${BASE}/app`)
  await page.getByLabel('Navn på boet *').waitFor()
  assert(await page.evaluate(() => localStorage.getItem('arvklart_bestill')) === null, 'bestillingen ble ikke brukt opp')
}, { loggedIn: false })

await check('Demo: «Prøv demo» fra forsiden «/» åpner demo-boet', async page => {
  const demo = sessionFor(DEMO.email, DEMO.meta)
  await page.route('https://test.supabase.co/functions/v1/demo-login', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: demo.access_token, refresh_token: 'r' }) }))
  await page.route('https://test.supabase.co/auth/v1/user', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(demo.user) }))
  const state = await observe(page)
  await page.goto(`${BASE}/`)
  await demoKnapp(page).click()
  await page.waitForURL(`${BASE}/estate/${EST}`)
  await demoBanner(page).waitFor()
  noErrors(await state())
}, { loggedIn: false })

// Skriftfilene var utvalget «latin-ext», uten a–z, æøå og tall: bokstavene ble tegnet med Times New Roman
await check('Overskriftene tegnes med Bodoni Moda, ikke med reserveskriften', async page => {
  await page.goto(`${BASE}/`)
  await page.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', `<p id="skriftprove" style="font-family:'Bodoni Moda'">Fordel ÆØÅ æøå 0123456789 «én» – <i>Pappa var glad i det</i></p>`)
    await document.fonts.ready
  })
  await page.waitForTimeout(300)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument', { depth: 1 })
  for (const selector of ['#skriftprove', 'h1']) {
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    assert(fonts.length && fonts.every(f => f.isCustomFont), `${selector}: ${fonts.map(f => `${f.familyName} (${f.glyphCount} tegn)`).join(', ')}`)
  }
}, { loggedIn: false })

await check('Innlogging virker som før fra den forhåndsrendrede forsiden', async page => {
  await page.goto(`${BASE}/`)
  await (await loggInn(page)).click()
  await page.waitForURL(`${BASE}/logg-inn`)
  await page.locator('input[type=email]').waitFor()
  assert((await canonicals(page)).length === 0, 'innloggingssiden har canonical')
}, { loggedIn: false })

await check('Direkte lenke til en app-side med økt virker', async page => {
  await page.goto(`${BASE}/estate/${EST}`)
  await page.getByText('Testbo').first().waitFor()
  assert((await canonicals(page)).length === 0, 'app-siden har canonical')
  assert(await page.title() === 'Arvklart — Arvefordeling gjort enklere', `tittel: ${await page.title()}`)
})

await check('Ukjent adresse: HTTP 404 med 404-siden (uten appen), og «Til forsiden» virker', async page => {
  for (const path of ['/finnes-ikke', '/guider/finnes-ikke', '/a/b']) {
    const res = await page.goto(BASE + path)
    assert(res.status() === 404, `${path}: ${res.status()}`)
    await page.getByRole('heading', { name: 'Fant ikke siden' }).waitFor()
    assert(new URL(page.url()).pathname === path, `${path} sendte videre til ${page.url()}`)
  }
  await page.getByRole('link', { name: 'Til forsiden' }).click()
  await page.waitForURL(`${BASE}/`)
  await demoKnapp(page).waitFor()
}, { loggedIn: false })

await check('Ukjent adresse med innlogging: 404-siden, og «Mine bo» går til appen', async page => {
  const res = await page.goto(`${BASE}/finnes-ikke`)
  assert(res.status() === 404, `status ${res.status()}`)
  await page.getByRole('link', { name: 'Mine bo' }).click()
  await page.waitForURL(`${BASE}/app`)
  await page.getByText('Testbo').first().waitFor()
})

await check('Uten innlogging: «/» er forsiden; /app og app-sider ender der, med én canonical', async page => {
  await page.goto(`${BASE}/`)
  await page.locator('h1').waitFor()
  assert(new URL(page.url()).pathname === '/', `«/» sendte videre til ${page.url()}`)
  for (const path of ['/app', `/estate/${EST}`]) {
    await page.goto(BASE + path)
    await page.waitForURL(`${BASE}/`)
    await page.locator('h1').waitFor()
    assert(JSON.stringify(await canonicals(page)) === JSON.stringify([`${SITE_URL}/`]), `${path}: ${await canonicals(page)}`)
  }
}, { loggedIn: false })

await check('Sider som ikke er forhåndsrendret (personvern) får sin canonical og tittel fra pages.js i nettleseren', async page => {
  for (const p of PUBLIC_PAGES.filter(p => !p.prerender)) {
    await page.goto(BASE + p.path)
    await page.waitForFunction(t => document.title === t, p.title)
    assert(JSON.stringify(await canonicals(page)) === JSON.stringify([SITE_URL + p.path]), `${p.path}: ${await canonicals(page)}`)
  }
}, { loggedIn: false })

await check('Forsiden med «reduser bevegelse»: overskriften har et synlig ord i feltet som ellers skifter', async () => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/`)
  await page.waitForTimeout(800)
  const synlige = await page.locator('.ordslot__i').evaluateAll(els => els.filter(e => getComputedStyle(e).opacity === '1').map(e => e.textContent))
  assert(synlige.length === 1, `synlige ord: ${JSON.stringify(synlige)}`)
  assert(!await page.locator('.ordknapp').isVisible(), 'knappen vises uten at noe beveger seg')
  await ctx.close()
}, { loggedIn: false })

await check('Forsiden: ordskiftet kan stanses og startes igjen, og får plass på smal skjerm', async page => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto(`${BASE}/`)
  const ord = () => page.locator('.ordslot__i.aktiv').textContent()
  const forst = await ord()
  await page.waitForFunction(o => document.querySelector('.ordslot__i.aktiv').textContent !== o, forst)
  await page.getByRole('button', { name: 'Stans ordene som skifter i overskriften' }).click()
  const stanset = await ord()
  await page.waitForTimeout(3600) // lenger enn ett uttrykk står (TEMPO i src/nettsted/Rotator.jsx)
  assert(await ord() === stanset, `ordet skiftet fra «${stanset}» til «${await ord()}» etter at det var stanset`)
  await page.getByRole('button', { name: 'Vis ordene som skifter i overskriften' }).click()
  await page.waitForFunction(o => document.querySelector('.ordslot__i.aktiv').textContent !== o, stanset)
  const utenfor = await page.locator('.ordslot__i').evaluateAll(els => els.filter(e => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth }).map(e => e.textContent))
  assert(utenfor.length === 0, `får ikke plass: ${utenfor}`)
}, { loggedIn: false })

await check('Mobilmenyen lukkes med et trykk utenfor', async page => {
  await page.goto(`${BASE}/om-oss`)
  const menu = page.locator('.hdr .menu')
  await menu.locator('summary').click()
  await menu.locator('.menu__panel').waitFor()
  const { width, height } = page.viewportSize()
  await page.mouse.click(width / 2, height - 20)
  assert(await menu.getAttribute('open') === null, 'menyen står åpen')
}, { loggedIn: false })

await check('Personvern og innlogging har vei tilbake til nettsiden', async page => {
  await page.goto(`${BASE}/personvern`)
  await page.locator('.hdr .brand').click()
  await page.waitForURL(`${BASE}/`)
  await page.goto(`${BASE}/logg-inn`)
  await page.getByRole('link', { name: '← Til forsiden' }).click()
  await page.waitForURL(`${BASE}/`)
}, { loggedIn: false })

await check('Innlogget på /personvern: appens toppfelt, ikke nettsidens meny i tillegg', async page => {
  await page.goto(`${BASE}/personvern`)
  await page.locator('.tb-logo').first().waitFor()
  assert(await page.locator('.hdr').count() === 0, 'to menyer')
})

await browser.close()
console.log(results.join('\n'))
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0)
