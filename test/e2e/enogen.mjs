// «Én og én» på mobil (erstatter sveipingen; /swipe sender hit), hele sekvensen: første gjenstand → «Vil ha» →
// «Si hvorfor» → «Hopp over» → andre gjenstand → «Nei takk» → tredje gjenstand → «← Forrige» viser svaret.
// På mobil fyller «Én og én» skjermen (a-enfull), med «Forrige» og «Neste» fast nederst. Kjøres av test/e2e/run.sh.
//
// Krav:
//  - På vanlige mobiler (fra 390 px bredde og 664 px synlig høyde, eller fra 800 px høyde; vanlig tekststørrelse) får
//    alt plass på én skjerm uten scrolling: bildet, tittelen, beskrivelsen (kuttet ved en hel linje, med «Vis mer»),
//    «Nei takk», «Vil ha», «Forrige» og «Neste».
//  - Ingenting ligger noen gang over beskrivelsen: linjene som vises, kan leses, og med «Vis mer» (eller et trykk på
//    teksten) kan hele beskrivelsen leses, eventuelt etter scrolling.
//  - Knappene kan alltid nås, og når de rulles fram (også med tastaturet), ligger de over «Forrige/Neste»-linjen,
//    ikke bak den. På små skjermer og med «Ekstra stor» kan det kreve scrolling.
//  - Bildet er minst 96 px høyt på mobil.
//
// Chromium etterligner ikke adresselinjen i Safari. Derfor testes også den synlige høyden med adresselinjen (VISIBLE);
// på en ekte telefon må det likevel sjekkes for hånd.
import { BASE, EST, UID, ITEM, now, category, launch, checker, assert, DEMO, demoBanner } from './fixtures.mjs'

const browser = await launch()
const results = []
const check = checker(browser, results)

const OTHER = '11111111-0000-0000-0000-0000000000aa'
const ITEM2 = '33333333-0000-0000-0000-000000000002'
const ITEM3 = '33333333-0000-0000-0000-000000000003'
// Beskrivelser på rundt 100 tegn og titler på én og to linjer, som i demoen
const CARDS = [
  { id: ITEM, title: 'Julemiddagsservise fra Porsgrund, 24 deler', description: 'Middagsservise i hvitt porselen med blå kant. Brukt hver jul siden 1970. Noen tallerkener er litt slitt.' },
  { id: ITEM2, title: 'Bokhylle i mørkt tre', description: 'Stor bokhylle i mørkbeiset bjørk med fem hyller. Sto i stua i Bærum. Bøkene er tatt ut og pakket i esker.' },
  { id: ITEM3, title: 'Kinesisk porselensvase, Qing-dynastiet', description: 'Blå og hvit porselensvase, antagelig fra Qing-dynastiet (1800-tall). Trolig kopi, men av høy kvalitet.' },
]
const item = c => ({ ...c, estate_id: EST, status: 'active', condition: 'good', image_url: null, extra_images: [], estimated_value: '6500',
  added_by: UID, added_by_name: 'Test', created_at: now, category_id: 'c1', categories: category, interests: [], comments: [] })
const fixtures = { items: CARDS.map(item) }

// Ønsker og «nei takk» lagres i minnet. Gjenstandene ønskes også av en annen, så «Ønskes også av» er med i høyden.
async function decisionsTables(page) {
  const rows = CARDS.map((c, i) => ({ id: `other-${i}`, item_id: c.id, user_id: OTHER, reason: null, created_at: now }))
  const passes = []
  await page.route('https://test.supabase.co/rest/v1/interests**', async route => {
    const req = route.request(), url = new URL(req.url())
    const eq = k => url.searchParams.get(k)?.replace(/^eq\./, '')
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (req.method() === 'POST') { const row = { id: `int-${rows.length + 1}`, created_at: now, ...JSON.parse(req.postData() || '{}') }; rows.push(row); return json(row, 201) }
    if (req.method() === 'DELETE') { rows.splice(0, rows.length, ...rows.filter(r => !(r.item_id === eq('item_id') && r.user_id === eq('user_id')))); return route.fulfill({ status: 204, body: '' }) }
    if (req.method() === 'PATCH') return json(rows.filter(r => r.user_id === UID).map(r => ({ id: r.id })))
    return json(rows)
  })
  await page.route('https://test.supabase.co/rest/v1/item_passes**', async route => {
    const req = route.request()
    if (req.method() === 'POST') { passes.push(JSON.parse(req.postData() || '{}')); return route.fulfill({ status: 201, contentType: 'application/json', body: '[]' }) }
    if (req.method() === 'DELETE') return route.fulfill({ status: 204, body: '' })
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(passes) })
  })
}

const full = page => page.locator('.a-enfull')
const scrollToTop = page => page.evaluate(() => { window.scrollTo(0, 0); document.querySelectorAll('*').forEach(el => { if (el.scrollTop) el.scrollTop = 0 }) })
const scrolled = page => page.evaluate(() => window.scrollY > 0 || [...document.querySelectorAll('*')].some(el => el.scrollTop > 0))

// Hele elementet ligger i vinduet, og punktet midt i det treffer elementet selv (ingenting ligger over)
async function fullyVisible(locator, name) {
  const r = await locator.evaluate(el => {
    const b = el.getBoundingClientRect()
    const hit = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 10))
    return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, vh: innerHeight, vw: innerWidth, hit: !!hit && (el === hit || el.contains(hit)), by: (hit?.innerText || hit?.tagName || '').trim().slice(0, 30) }
  })
  assert(r.top >= -0.5 && r.bottom <= r.vh + 0.5 && r.left >= -0.5 && r.right <= r.vw + 0.5, `${name} er utenfor vinduet (${Math.round(r.top)}–${Math.round(r.bottom)}, vindu ${r.vh})`)
  assert(r.hit, `${name} er dekket av «${r.by}»`)
}

// Hver linje i beskrivelsen som vises (innenfor det kuttede feltet): er den i vinduet, og ligger noe over den?
const descriptionLines = (page, text) => page.getByText(text.slice(0, 40)).evaluate(p => {
  const clip = p.closest('.a-dclip') || p.parentElement
  const c = clip.getBoundingClientRect(), b = p.getBoundingClientRect(), lh = parseFloat(getComputedStyle(p).lineHeight)
  const lines = Math.round(b.height / lh)
  return Array.from({ length: lines }, (_, i) => {
    const y = b.top + lh * (i + 0.5)
    if (y > c.bottom) return 'kuttet'
    if (y < 0 || y > innerHeight) return 'utenfor'
    const hit = document.elementFromPoint(b.left + 12, y)
    if (!hit || !(p === hit || p.contains(hit))) return `dekket av «${(hit?.innerText || hit?.tagName || '').trim().slice(0, 40)}»`
    return 'synlig'
  })
})

// Linjene som vises, ligger ikke under noe; er teksten kuttet, finnes «Vis mer», og da kan hele teksten leses
async function checkDescription(page, card, label) {
  const shown = await descriptionLines(page, card.description)
  const covered = shown.map((s, i) => [i + 1, s]).filter(([, s]) => s.startsWith('dekket'))
  assert(!covered.length, `${label}: beskrivelsen av «${card.title}» er dekket: ${covered.map(([i, s]) => `linje ${i} ${s}`).join(', ')}`)
  assert(shown[0] === 'synlig', `${label}: første linje av beskrivelsen synes ikke (${shown[0]})`)
  const more = page.getByRole('button', { name: 'Vis mer' })
  if (shown.includes('kuttet')) {
    assert(await more.count() === 1, `${label}: beskrivelsen er kuttet uten «Vis mer»`)
    await more.click()
  }
  await page.getByText(card.description.slice(0, 40)).evaluate(p => p.scrollIntoView({ block: 'nearest' }))
  const all = await descriptionLines(page, card.description)
  const bad = all.map((s, i) => [i + 1, s]).filter(([, s]) => s !== 'synlig')
  assert(!bad.length, `${label}: beskrivelsen av «${card.title}» kan ikke leses i sin helhet: ${bad.map(([i, s]) => `linje ${i} ${s}`).join(', ')}`)
  if (await page.getByRole('button', { name: 'Vis mindre' }).count()) await page.getByRole('button', { name: 'Vis mindre' }).click()
  await scrollToTop(page)
}

// visible: synes uten scrolling. Ellers: kan rulles fram (som med tastaturet), og ligger da ikke bak noe
async function checkTargets(page, label, names, { visible }) {
  for (const name of names) {
    const el = page.getByRole('button', { name, exact: true })
    if (!visible) await el.evaluate(e => e.scrollIntoView({ block: 'nearest' }))
    await fullyVisible(el, `${label}: «${name}»${visible ? '' : ' etter scrolling'}`)
  }
  if (!visible) await scrollToTop(page)
}

const FULL = [{ width: 375, height: 667 }, { width: 375, height: 812 }, { width: 390, height: 844 }, { width: 430, height: 932 }]
// Synlig høyde med adresselinjen: iPhone SE, mini/X/11 Pro, 12–16, Plus/Pro Max og en vanlig Android
const VISIBLE = [{ width: 375, height: 548 }, { width: 375, height: 635 }, { width: 390, height: 664 }, { width: 430, height: 746 }, { width: 412, height: 780 }]
const SESSIONS = [{ who: 'vanlig bruker', email: null, meta: null }, { who: 'demo', ...DEMO }]

for (const vp of [...FULL, ...VISIBLE]) {
  for (const textSize of [null, 'xlarge']) {
    for (const { who, email, meta } of SESSIONS) {
      // «Vanlig mobil»: alt får plass på én skjerm. Ellers kan det kreve scrolling, men ingenting ligger under noe.
      const normal = !textSize && (vp.height >= 800 || (vp.width >= 390 && vp.height >= 664))
      const label = `${vp.width}×${vp.height}${textSize ? ', Ekstra stor' : ''}, ${who}`
      await check(`Én og én ${label}: første gjenstand, «Vil ha», «Si hvorfor», «Nei takk», tredje gjenstand og «Forrige»`, async page => {
        await decisionsTables(page)
        await page.goto(`${BASE}/estate/${EST}/swipe`)
        await page.getByRole('heading', { name: CARDS[0].title }).waitFor()
        await full(page).waitFor()
        if (email) assert(await demoBanner(page).count() === 1, 'demobanneret mangler')
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(150) // beskrivelsen kuttes etter at oppsettet er målt

        // 1. Første gjenstand: alt på én skjerm på vanlige mobiler
        assert(!(await scrolled(page)), 'siden er scrollet fra start')
        const pic = await full(page).locator('.a-ipic .a-pic, .a-ipic .a-nopic').first().evaluate(e => e.getBoundingClientRect().height)
        assert(pic >= 95.5, `bildet er bare ${Math.round(pic)} px`)
        if (normal) await fullyVisible(page.getByRole('heading', { name: CARDS[0].title }), 'første gjenstand: tittelen')
        await checkTargets(page, 'første gjenstand', ['Nei takk', 'Vil ha', '← Forrige', 'Neste →'], { visible: normal })
        if (!normal) await checkTargets(page, 'første gjenstand', ['Nei takk', 'Vil ha'], { visible: false })
        await checkDescription(page, CARDS[0], 'første gjenstand')

        // 2. «Vil ha» → «Si hvorfor» på samme flate; feltet og knappene kan nås
        await page.getByRole('button', { name: 'Vil ha', exact: true }).click()
        const field = page.getByLabel('Si hvorfor den betyr noe for deg (valgfritt)')
        await field.waitFor()
        await field.evaluate(el => el.scrollIntoView({ block: 'nearest' }))
        await fullyVisible(field, 'begrunnelsesfeltet')
        await checkTargets(page, 'Si hvorfor', ['Hopp over', 'Lagre og gå videre'], { visible: normal })
        await page.getByRole('button', { name: 'Hopp over' }).click()

        // 3. Andre gjenstand
        await page.getByRole('heading', { name: CARDS[1].title }).waitFor()
        await page.waitForTimeout(150)
        if (normal) await fullyVisible(page.getByRole('heading', { name: CARDS[1].title }), 'andre gjenstand: tittelen')
        await checkTargets(page, 'andre gjenstand', ['Nei takk', 'Vil ha'], { visible: normal })
        await checkDescription(page, CARDS[1], 'andre gjenstand')

        // 4. «Nei takk» → tredje gjenstand
        await page.getByRole('button', { name: 'Nei takk', exact: true }).click()
        await page.getByRole('heading', { name: CARDS[2].title }).waitFor()
        await page.waitForTimeout(150)
        if (normal) await fullyVisible(page.getByRole('heading', { name: CARDS[2].title }), 'tredje gjenstand: tittelen')
        await checkTargets(page, 'tredje gjenstand', ['Nei takk', 'Vil ha'], { visible: normal })
        await checkDescription(page, CARDS[2], 'tredje gjenstand')

        // 5. «← Forrige»: svaret står, og kan endres
        await page.getByRole('button', { name: '← Forrige' }).click()
        await page.getByRole('heading', { name: CARDS[1].title }).waitFor()
        await page.getByText('Du har sagt nei takk').waitFor()
        await checkTargets(page, 'svaret', ['Endre svar'], { visible: normal })
      }, { viewport: vp, textSize, email, meta, fixtures })
    }
  }
}

// PC: ikke fullskjerm; bildet og knappene står ved siden av hverandre, og alt synes uten scrolling
await check('Én og én 1280×900: bildet ved siden av teksten, knappene og «Forrige/Neste» synes uten scrolling', async page => {
  await decisionsTables(page)
  await page.goto(`${BASE}/estate/${EST}/swipe`)
  await page.getByRole('heading', { name: CARDS[0].title }).waitFor()
  await page.evaluate(() => document.fonts.ready)
  assert(await page.locator('.a-one').evaluate(e => getComputedStyle(e.parentElement).position) !== 'fixed', '«Én og én» er i fullskjerm på PC')
  await checkTargets(page, 'PC', ['Nei takk', 'Vil ha', '← Forrige', 'Neste →'], { visible: true })
  await checkDescription(page, CARDS[0], 'PC')
}, { viewport: { width: 1280, height: 900 }, fixtures })

await browser.close()
console.log(results.join('\n'))
const failed = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - failed.length}/${results.length} «Én og én»-sjekker OK`)
process.exit(failed.length ? 1 : 0)
