// Akseptansetester for fordelingsfasen (F1–F6) i Chromium med simulert Supabase. Databasen håndhever
// reglene (test/db/rls.sql); her sjekkes at appen bruker de sikre databasefunksjonene og viser det riktige.
// Kjøres av test/e2e/run.sh.
import { createRequire } from 'node:module'
import { BASE, EST, UID, ITEM, FIXTURES, now, category, launch, checker, assert, DEMO, demoBanner } from './fixtures.mjs'
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js')
const axe = async page => {
  await page.addScriptTag({ path: AXE })
  return page.evaluate(async () => {
    // Øverst på siden: det som er rullet inn under det faste toppfeltet, regner axe som dekket
    window.scrollTo(0, 0)
    await Promise.all(document.getAnimations().filter(a => Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a => a.finished.catch(() => {}))) // mål fargene etter inn-animasjonen (de langsomme bakgrunnene går i det uendelige)
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })
    return r.violations.filter(v => ['serious', 'critical'].includes(v.impact)).map(v => `${v.id}: ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' | ')}`)
  })
}

const browser = await launch()
const results = []
const check = checker(browser, results)

const U2 = '11111111-0000-0000-0000-000000000002'
const kari = { user_id: U2, display_name: 'Kari', avatar_color: '#A97C3F', email: 'kari@test.no' }
const me = FIXTURES.profiles[0]
const bothWant = [{ user_id: UID }, { user_id: U2 }]
const members = [
  { estate_id: EST, user_id: UID, role: 'admin', joined_at: now, estates: FIXTURES.estates[0], profiles: me },
  { estate_id: EST, user_id: U2, role: 'member', joined_at: now, profiles: kari },
]
const item = (id, title, extra = {}) => ({ id, estate_id: EST, title, status: 'active', estimated_value: '1500', added_by: UID, added_by_name: 'Test',
  created_at: now, category_id: 'c1', categories: category, interests: bothWant, comments: [], image_url: null, extra_images: [], ...extra })
// Personene på listen (mottakere); begge er koblet til kontoene sine
const H1 = 'heir-me', H2 = 'heir-kari'
const heirsF6 = [
  { id: H1, estate_id: EST, name: 'Test', email: 'test@test.no', relationship: 'Barn', percentage: 50, user_id: UID, must_approve: true, created_at: now },
  { id: H2, estate_id: EST, name: 'Kari', email: 'kari@test.no', relationship: 'Barn', percentage: 50, user_id: U2, must_approve: true, created_at: now },
]
const contested = {
  estate_members: members, profiles: [me, kari], heirs: heirsF6,
  items: [item(ITEM, 'Gyngestol'), item('it-2', 'Maleri')],
  interests: [ITEM, 'it-2'].flatMap(item_id => [UID, U2].map(user_id => ({ id: `${item_id}-${user_id}`, item_id, user_id, created_at: now }))),
}
// Fanger kall til databasefunksjoner og direkte oppdateringer av gjenstander
const watch = page => {
  const rpc = [], patches = []
  page.on('request', r => {
    const u = r.url()
    if (u.includes('/rest/v1/rpc/')) rpc.push({ name: u.split('/rpc/')[1].split('?')[0], body: JSON.parse(r.postData() || '{}') })
    if (r.method() === 'PATCH' && u.includes('/rest/v1/items')) patches.push(JSON.parse(r.postData() || '{}'))
  })
  return { rpc, patches }
}

// ── F1: tildeling og loddtrekning via databasen, med historikk ─────────────────
await check('F1 Loddtrekning: databasen trekker (draw_lot), og «Bekreft og tildel» sender trekningen til assign_items', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Trekk vinner' }).first().waitFor()
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await page.getByRole('button', { name: 'Trekk vinner' }).first().click()
  await page.getByText('Kari får den').first().waitFor({ timeout: 10000 })
  await page.getByRole('button', { name: /Bekreft og tildel \(1\)/ }).click()
  await page.waitForURL(`**/estate/${EST}`)
  const draw = rpc.find(c => c.name === 'draw_lot'), assign = rpc.find(c => c.name === 'assign_items')
  assert(draw?.body.p_item === ITEM, 'loddet ble ikke trukket av databasen')
  assert(assign?.body.p_method === 'lottery' && assign.body.p_assignments[0].heir_id === H2 && assign.body.p_estate === EST, `feil tildeling: ${JSON.stringify(assign?.body)}`)
  assert(!patches.some(b => 'assigned_to' in b || 'status' in b), 'tildelingen ble skrevet direkte på gjenstanden')
}, { fixtures: contested, rpc: { draw_lot: { body: { winner: U2, winner_heir: H2, candidates: [UID, U2], candidate_heirs: [H1, H2], draw_no: 1 } }, assign_items: { body: { assigned: 1, skipped: [] } } } })

await check('F1 Tildeling fra gjenstandssiden går via assign_items (manuelt), angring via unassign_item', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/${ITEM}`)
  await page.getByRole('button', { name: /^Tildel/ }).first().click()
  await page.getByRole('button', { name: /Kari/ }).first().click()
  // Begge ønsker gjenstanden: tildelingen krever et ekstra trykk med navnene
  await page.getByText(/Flere ønsker den: .*Kari/).waitFor()
  assert(!rpc.some(c => c.name === 'assign_items'), 'tildelt uten bekreftelse, selv om flere ønsker gjenstanden')
  await page.getByRole('button', { name: 'Tildel til Kari' }).click()
  await page.getByText('Gjenstand tildelt').waitFor()
  const assign = rpc.find(c => c.name === 'assign_items')
  assert(assign?.body.p_method === 'manual' && assign.body.p_assignments[0].item_id === ITEM && assign.body.p_assignments[0].heir_id === H2, `feil kall: ${JSON.stringify(assign?.body)}`)
  assert(assign.body.p_assignments[0].confirmed === true, 'bekreftelsen ble ikke sendt til databasen (20261220120000)')
  assert(!patches.some(b => 'assigned_to' in b), 'tildelingen ble skrevet direkte')
}, { fixtures: contested, rpc: { assign_items: { body: { assigned: 1, skipped: [] } } } })

await check('F1 Historikk på gjenstandssiden viser loggen med navn og metode', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/${ITEM}`)
  await page.getByText(/^Historikk · 3$/).click()
  await page.getByText('Test tildelte gjenstanden til Kari (etter loddtrekning)').waitFor()
  await page.getByText('Loddtrekning nr. 1 blant Test, Kari: Kari ble trukket').waitFor()
  await page.getByText('Kari ønsker denne').waitFor()
}, { fixtures: { ...contested, estate_events: [
  { id: 3, estate_id: EST, item_id: ITEM, actor: UID, kind: 'assigned', data: { to: U2, method: 'lottery' }, created_at: now },
  { id: 2, estate_id: EST, item_id: ITEM, actor: UID, kind: 'lottery_draw', data: { candidates: [UID, U2], winner: U2, draw_no: 1 }, created_at: now },
  { id: 1, estate_id: EST, item_id: ITEM, actor: U2, kind: 'wish_added', data: { user_id: U2 }, created_at: now },
] } })

// ── F2: «Snakk sammen først» og «Trekk ønsket mitt» ───────────────────────────
const asMember = fx => ({ ...fx, estate_members: [{ ...members[0], role: 'member' }, { ...members[1], role: 'admin' }] })
const withReasons = {
  ...contested,
  interests: contested.interests.map(x => ({ ...x, reason: x.user_id === UID ? 'Husker den fra hytta' : 'Mamma satt alltid i den' })),
}
const requests = page => {
  const seen = []
  page.on('request', r => { if (r.url().includes('/rest/v1/interests')) seen.push({ method: r.method(), url: r.url(), body: r.postData() }) })
  return seen
}

await check('F2 Gjenstandssiden: «Flere ønsker denne» med begrunnelser, «Trekk ønsket mitt» og angre', async page => {
  const seen = requests(page)
  await page.goto(`${BASE}/estate/${EST}/item/${ITEM}`)
  await page.getByText(/^Flere ønsker denne \(2\)$/).waitFor()
  await page.getByText(/Snakk sammen først: se hvorfor hver enkelt ønsker den/).waitFor()
  await page.getByText('«Mamma satt alltid i den»').waitFor()
  await page.getByRole('button', { name: 'Trekk ønsket mitt' }).click()
  await page.getByText('Du har trukket ønsket ditt, så de andre kan få den.').waitFor()
  assert(seen.some(r => r.method === 'DELETE' && r.url.includes(`item_id=eq.${ITEM}`) && r.url.includes(`user_id=eq.${UID}`)), 'eget ønske ble ikke slettet')
  await page.getByRole('button', { name: 'Angre', exact: true }).click()
  await page.getByText('Ønsket ditt er lagt inn igjen').waitFor()
  const re = seen.find(r => r.method === 'POST')
  assert(re && JSON.parse(re.body).reason === 'Husker den fra hytta', `angringen la ikke inn begrunnelsen igjen: ${re?.body}`)
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: asMember(withReasons) })

await check('F2 Løsningsmetoder for arving: begrunnelsene side om side, bare eget ønske kan trekkes', async page => {
  const seen = requests(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByText('Snakk sammen først', { exact: true }).waitFor()
  await page.getByText('«Mamma satt alltid i den»').first().waitFor()
  assert(await page.getByRole('button', { name: 'Trekk ønsket mitt' }).count() === 2, 'forventet én knapp per gjenstand jeg ønsker')
  await page.getByRole('button', { name: 'Trekk ønsket mitt' }).first().click()
  await page.getByText('Du har trukket ønsket ditt').waitFor()
  assert(seen.filter(r => r.method === 'DELETE').every(r => r.url.includes(`user_id=eq.${UID}`)), 'et annet ønske enn mitt ble forsøkt slettet')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: asMember(withReasons) })

await check('F2 «Anbefalt nå» viser hvor mange av mine ønsker andre også har, og leder til dem', async page => {
  await page.goto(`${BASE}/estate/${EST}`)
  await page.getByRole('heading', { name: '2 av ønskene dine ønskes også av andre' }).waitFor()
  await page.getByRole('link', { name: 'Se gjenstandene →' }).click()
  await page.waitForURL(`**/estate/${EST}/gjenstander?vis=ettertraktede`)
  assert(await page.getByRole('combobox', { name: 'Vis' }).inputValue() === 'ettertraktede', '«Ettertraktede» er ikke valgt')
  await page.getByRole('link', { name: /^Gyngestol/ }).waitFor()
  await page.getByRole('link', { name: /^Maleri/ }).waitFor()
}, { fixtures: asMember(withReasons) })

// ── F3: fordelingsverdi adskilt fra AI-anslaget, og bekreftede arveandeler ─────
await check('F3 Gjenstandssiden: fordelingsverdi adskilt fra anslaget; «Bruk AI-anslaget» går til set_agreed_values', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/${ITEM}`)
  const val = page.getByRole('region', { name: 'Fordelingsverdi' })
  await val.getByText('Ikke satt').waitFor()
  await val.getByText('Regnes ikke som 0 kr.').waitFor()
  await page.getByRole('heading', { name: 'Verdiestimat (veiledende)' }).waitFor()
  await val.getByRole('button', { name: 'Endre fordelingsverdien' }).click()
  await val.getByRole('button', { name: /^Bruk AI-anslaget/ }).click()
  await page.getByText('Fordelingsverdien er lagret').waitFor()
  const c = rpc.find(x => x.name === 'set_agreed_values')
  assert(c?.body.p_estate === EST && c.body.p_values[0].value === 1500 && c.body.p_values[0].source === 'ai', `feil kall: ${JSON.stringify(c?.body)}`)
  assert(!patches.some(b => 'agreed_value' in b), 'fordelingsverdien ble skrevet direkte')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: contested, rpc: { set_agreed_values: { body: { updated: 1 } } } })

await check('F3 Arving ser fordelingsverdien, men kan ikke sette den', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/${ITEM}`)
  const val = page.getByRole('region', { name: 'Fordelingsverdi' })
  await val.getByText(/1.200.kr/).waitFor()
  await val.getByText(/^Foreslått/).waitFor()
  assert(await page.getByRole('button', { name: /Bruk AI-anslaget|Sett fordelingsverdi|Endre fordelingsverdien/ }).count() === 0, 'arving fikk knapper for å sette verdien')
}, { fixtures: asMember({ ...contested, items: contested.items.map(i => (i.id === ITEM ? { ...i, agreed_value: 1200, agreed_value_source: 'manual' } : i)) }) })

await check('F3 Jevn fordeling: «Bruk AI-anslaget som fordelingsverdi» for gjenstandene som mangler', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Bruk jevn verdifordeling' }).click()
  await page.getByRole('button', { name: 'Bruk AI-anslaget som fordelingsverdi (2)' }).click()
  await page.getByText('AI-anslagene er brukt som foreslått fordelingsverdi').waitFor()
  const c = rpc.find(x => x.name === 'set_agreed_values')
  assert(c?.body.p_values.length === 2 && c.body.p_values.every(v => v.source === 'ai' && v.value === 1500), `feil kall: ${JSON.stringify(c?.body)}`)
  await page.getByText(/beslutningsstøtte, ikke en fasit/).waitFor()
}, { fixtures: contested, rpc: { set_agreed_values: { body: { updated: 2 } } } })

await check('F3 Arvinger: administrator bekrefter at andelene gjelder innbo og løsøre (confirm_shares)', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Bekreft at andelene gjelder innbo og løsøre' }).click()
  await page.getByText('Andelene brukes når innbo og løsøre fordeles').waitFor()
  const c = rpc.find(x => x.name === 'confirm_shares')
  assert(c?.body.p_estate === EST && c.body.p_confirmed === true, `feil kall: ${JSON.stringify(c?.body)}`)
}, { fixtures: { ...contested, estates: [{ ...FIXTURES.estates[0], split_mode: 'custom', shares_confirmed: false }],
  heirs: [{ id: 'h1', estate_id: EST, name: 'Test', email: 'test@test.no', relationship: 'Barn', percentage: 60, user_id: UID, created_at: now },
    { id: 'h2', estate_id: EST, name: 'Kari', email: 'kari@test.no', relationship: 'Barn', percentage: 40, user_id: U2, created_at: now }] },
  rpc: { confirm_shares: { body: { ok: true } } } })

// ── F4: gjenstander ingen vil ha ────────────────────────────────────────────────
// Alle har sagt nei takk til u-1–u-3; ingen har svart på u-4 (manglende svar er ikke nei takk, 20261220120000)
const unwanted = {
  ...contested, interests: [],
  items: [item('u-1', 'Symaskin', { interests: [], marked_for_disposal: true }), item('u-2', 'Kristallglass', { interests: [] }), item('u-3', 'Lampe', { interests: [], disposition: 'sell' }),
    item('u-4', 'Bilde', { interests: [] })],
  item_passes: ['u-1', 'u-2', 'u-3'].flatMap(item_id => [UID, U2].map(user_id => ({ id: `p-${item_id}-${user_id}`, item_id, user_id, created_at: now }))),
}
await check('F4 Ingen vil ha: administrator velger per gjenstand og for alle; gammelt kastemerke er uavklart', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/ingen-vil-ha`)
  await page.getByRole('heading', { name: 'Ingen vil ha' }).waitFor()
  await page.getByText('Tidligere merket for kast. Det er ikke et vedtak; velg sammen.').waitFor()
  await page.getByText('Selges (foreløpig)').waitFor()
  await page.getByRole('group', { name: 'Hva skal skje med Symaskin?' }).getByRole('button', { name: 'Gi bort' }).click()
  await page.getByText('Valget er registrert', { exact: true }).waitFor()
  const one = rpc.find(c => c.name === 'set_dispositions')
  assert(one?.body.p_values.length === 1 && one.body.p_values[0].item_id === 'u-1' && one.body.p_values[0].disposition === 'donate', `feil kall: ${JSON.stringify(one?.body)}`)
  await page.getByRole('group', { name: /Samme valg for alle/ }).getByRole('button', { name: 'Selg' }).click()
  await page.getByText('Valget er registrert for alle').waitFor()
  const all = rpc.filter(c => c.name === 'set_dispositions')[1]
  assert(all?.body.p_values.map(v => v.item_id).join() === 'u-1,u-2' && all.body.p_values.every(v => v.disposition === 'sell'), `feil bulk: ${JSON.stringify(all?.body)}`)
  // u-4: ingen har svart, så valget kan ikke gjøres ennå
  const bilde = page.getByRole('group', { name: 'Hva skal skje med Bilde?' })
  assert(!(await bilde.count()), 'valg vist for en gjenstand der ingen har svart')
  await page.getByText(/Dere kan velge når alle har svart/).waitFor()
  assert(!patches.some(b => 'disposition' in b || 'marked_for_disposal' in b), 'disponeringen ble skrevet direkte')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: unwanted, rpc: { set_dispositions: { body: { updated: 1 } } } })

await check('F4 Arving ser valgene, men kan ikke endre dem', async page => {
  await page.goto(`${BASE}/estate/${EST}/ingen-vil-ha`)
  await page.getByText('Selges (foreløpig)').waitFor()
  await page.getByText(/Administratoren registrerer valgene/).waitFor()
  assert(await page.getByRole('button', { name: /^(Selg|Gi bort|Kast)$/ }).count() === 0, 'arving fikk valgknapper')
}, { fixtures: asMember(unwanted) })

// ── F5: oversikten over fordelingen og utkast som PDF ──────────────────────────
const overview = {
  ...contested, interests: contested.interests.filter(x => x.item_id === 'it-2'),
  items: [
    item(ITEM, 'Gyngestol', { status: 'assigned', assigned_to: UID, assigned_heir_id: H1, agreed_value: 3000, interests: [] }),
    item('it-3', 'Klokke', { status: 'assigned', assigned_to: U2, assigned_heir_id: H2, agreed_value: 1000, interests: [] }),
    item('it-2', 'Maleri', { interests: bothWant }),
    item('u-2', 'Kristallglass', { interests: [], disposition: 'donate' }),
  ],
}
await check('F5 Fordelingen: per arving med sum (uten avvik når andelene ikke er bekreftet), det som ikke er avklart, og utkast som PDF', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('heading', { name: 'Godkjenning og avslutting', level: 1 }).waitFor()
  // «Venter»: hver knapp åpner en forklaring med status og veien videre
  const svar = page.getByRole('button', { name: 'Alle må svare på gjenstandene' })
  await svar.click()
  const info = page.locator('#p-info')
  await info.getByRole('heading', { name: 'Alle må svare på gjenstandene' }).waitFor()
  await info.getByText('1 av 2 besvart').first().waitFor()
  await info.getByRole('link', { name: 'Svar på gjenstandene →' }).waitFor()
  assert(await svar.getAttribute('aria-expanded') === 'true', '«Venter»-knappen sier ikke at forklaringen er åpen')
  await info.getByRole('button', { name: 'Lukk' }).click()
  await info.waitFor({ state: 'detached' })
  // Hvem får hva (liste per arving på mobil): summen, men ingen forskjell mot «lik andel» – like andeler antas ikke
  await page.locator('.a-ovr').filter({ hasText: 'Kari' }).getByText(/1\s000\skr/).first().waitFor()
  await page.locator('.a-ovr').filter({ hasText: 'Test' }).getByText(/3\s000\skr/).first().waitFor()
  await page.getByText(/Arveandelene er ikke bekreftet, så avvik fra andelene vises ikke/).waitFor()
  assert(!(await page.getByText(/[−+]\s1\s000\skr/).count()), 'avvik vist uten bekreftede andeler')
  await page.getByText(/Kristallglass \(gis bort\)/).waitFor()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Last ned utkast (PDF)' }).click()])
  assert(/^fordeling-utkast-\d{4}-\d{2}-\d{2}\.pdf$/.test(download.suggestedFilename()), `filnavn: ${download.suggestedFilename()}`)
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: overview })

await check('F5 Med bekreftede andeler (50/50) vises avviket fra andelen', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('heading', { name: 'Godkjenning og avslutting', level: 1 }).waitFor()
  await page.locator('.a-ovr').filter({ hasText: 'Kari' }).getByText(/−\s1\s000\skr/).waitFor()
  await page.locator('.a-ovr').filter({ hasText: 'Test' }).getByText(/\+\s1\s000\skr/).waitFor()
  assert(!(await page.getByText(/Arveandelene er ikke bekreftet/).count()), 'merknaden om ubekreftede andeler vises selv om de er bekreftet')
}, { fixtures: { ...overview, estates: [{ ...FIXTURES.estates[0], shares_confirmed: true, split_mode: 'custom' }], estate_members: overview.estate_members.map(m => ({ ...m, estates: { ...m.estates, shares_confirmed: true, split_mode: 'custom' } })) } })

// ── Testamenterte gjenstander (20261221120000) ─────────────────────────────────
const withBequest = { ...overview, items: [...overview.items, item('b-1', 'Lommeur', { interests: [], bequest_heir_id: H2, bequest_note: 'Testament 2019, punkt 2', agreed_value: 8000 })] }
await check('Testament: står for seg på «Godkjenning og avslutting», utenfor summene, og gjenstandssiden har ingen «Vil ha»', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('heading', { name: 'Godkjenning og avslutting', level: 1 }).waitFor()
  await page.getByText('Testamentert:').waitFor()
  await page.getByRole('link', { name: 'Lommeur' }).waitFor()
  await page.getByText(/Arvklart vurderer ikke testamentet/).waitFor()
  // Kari har fortsatt bare Klokka (1 000 kr); Lommeuret (8 000 kr) regnes ikke med
  await page.locator('.a-ovr').filter({ hasText: 'Kari' }).getByText(/1\s000\skr/).first().waitFor()
  assert(!(await page.getByText(/9\s000\skr/).count()), 'den testamenterte gjenstanden ble regnet med i summen')
  await page.goto(`${BASE}/estate/${EST}/item/b-1`)
  await page.locator('.a-aband').getByText('Testamentert til Kari').waitFor()
  await page.getByText('Testament 2019, punkt 2').waitFor()
  assert(!(await page.getByRole('button', { name: 'Vil ha' }).count()), '«Vil ha» vises på en testamentert gjenstand')
  assert(!(await page.getByRole('button', { name: 'Tildel' }).count()), '«Tildel» vises på en testamentert gjenstand')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: withBequest })

await check('Testament: administrator registrerer en mottaker utenfor listen med set_bequest', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByRole('button', { name: 'Registrer testament' }).click()
  await page.getByRole('radio', { name: 'Noen som ikke står på listen' }).check()
  await page.getByRole('textbox', { name: 'Navn' }).fill('Kirkens Bymisjon')
  await page.getByRole('textbox', { name: 'Merknad (valgfritt)' }).fill('Testament punkt 3')
  await page.getByRole('button', { name: 'Lagre' }).click()
  await page.getByText('Registrert som testamentert').waitFor()
  const call = rpc.find(c => c.name === 'set_bequest')
  assert(call, 'set_bequest ble ikke kalt')
  assert(call.body.p_item === 'it-2' && call.body.p_name === 'Kirkens Bymisjon' && call.body.p_heir === null && call.body.p_note === 'Testament punkt 3', JSON.stringify(call.body))
  assert(!patches.length, 'gjenstanden ble oppdatert direkte')
}, { fixtures: overview, rpc: { set_bequest: { body: { changed: true } } } })

// ── Tidligere gaver (20261222120000) ───────────────────────────────────────────
const gift = { id: 'g-1', estate_id: EST, heir_id: H2, description: 'Penger til bolig', given_year: 2015, value_then: 250000, advance: 'oral', note: 'Brev fra mor', created_by: U2, created_at: now, updated_by: null, updated_at: null }
await check('Tidligere gaver: står for seg på «Godkjenning og avslutting», utenfor summene, og på «Bo og familie» med hvem som registrerte', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('heading', { name: 'Godkjenning og avslutting', level: 1 }).waitFor()
  await page.getByText('Tidligere gaver:').waitFor()
  await page.getByText(/Kari: Penger til bolig \(2015 · 250\s000\skr da · arvelateren sa muntlig/).waitFor()
  await page.getByText(/Arvklart trekker ingenting fra/).waitFor()
  // Kari har fortsatt bare Klokka (1 000 kr); gaven endrer ikke summen
  await page.locator('.a-ovr').filter({ hasText: 'Kari' }).getByText(/1\s000\skr/).first().waitFor()
  assert(!(await page.getByText(/251\s000\skr/).count()), 'gaven ble regnet med i summen')
  await page.getByRole('link', { name: 'Se gavene under «Bo og familie»' }).click()
  await page.getByRole('heading', { name: 'Tidligere gaver', level: 2 }).waitFor()
  await page.getByText('Registrert av Kari').waitFor()
  await page.getByText('Brev fra mor').waitFor()
  // Administrator kan endre og fjerne gaver andre har registrert
  await page.getByRole('button', { name: 'Endre gaven «Penger til bolig»' }).waitFor()
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: { ...overview, prior_gifts: [gift] } })

await check('Tidligere gaver: registrering går til save_prior_gift; ugyldig år og ukjent verdi', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Registrer en gave' }).click()
  await page.getByRole('combobox', { name: 'Hvem fikk gaven?' }).selectOption({ label: 'Kari' })
  await page.getByRole('textbox', { name: 'Hva var gaven?' }).fill('Bilen')
  await page.getByRole('textbox', { name: 'År (valgfritt)' }).fill('19')
  await page.getByRole('radio', { name: 'Ja, skriftlig' }).check()
  await page.getByRole('button', { name: 'Lagre gaven' }).click()
  await page.getByRole('alert').getByText(/Skriv året med fire sifre/).waitFor()
  assert(!rpc.some(c => c.name === 'save_prior_gift'), 'ugyldig år ble sendt')
  await page.getByRole('textbox', { name: 'År (valgfritt)' }).fill('2019')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await page.getByRole('button', { name: 'Lagre gaven' }).click()
  await page.getByText('Gaven er registrert').waitFor()
  const call = rpc.find(c => c.name === 'save_prior_gift')
  assert(call, 'save_prior_gift ble ikke kalt')
  const b = call.body
  assert(b.p_estate === EST && b.p_gift === null && b.p_heir === H2 && b.p_description === 'Bilen' && b.p_year === 2019 && b.p_value === null && b.p_advance === 'written' && b.p_note === null, JSON.stringify(b))
}, { fixtures: overview, rpc: { save_prior_gift: { body: { changed: true, id: 'g-2' } } } })

// ── Omstridt eierskap (20261223120000) ─────────────────────────────────────────
// Kari gjør krav på lommeuret og har selv foreslått at kravet godtas; jeg (administrator, beslutningstaker) kan bekrefte
const claim = { id: 'c-1', estate_id: EST, item_id: 'k-1', claimant_heir_id: H2, claimant_name: null, reason: 'Mor ga meg det i 2018', status: 'open',
  proposed_outcome: 'accepted', proposed_note: null, proposed_by: U2, proposed_at: now, decided_by: null, decided_at: null, created_by: U2, created_at: now }
const withClaim = { ...overview, items: [...overview.items, item('k-1', 'Lommeur', { interests: [], ownership_status: 'disputed', agreed_value: 8000 })], ownership_claims: [claim] }
await check('Eierskap: en gjenstand på vent står for seg, utenfor summene, uten «Vil ha», og en annen beslutningstaker bekrefter avklaringen', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('heading', { name: 'Godkjenning og avslutting', level: 1 }).waitFor()
  await page.getByText('På vent, noen gjør krav på dem:').waitFor()
  await page.getByRole('link', { name: 'Lommeur' }).waitFor()
  await page.getByText(/Arvklart vurderer ikke hvem som eier/).waitFor()
  await page.locator('.a-ovr').filter({ hasText: 'Kari' }).getByText(/1\s000\skr/).first().waitFor()
  assert(!(await page.getByText(/9\s000\skr/).count()), 'gjenstanden på vent ble regnet med i summen')
  await page.goto(`${BASE}/estate/${EST}/item/k-1`)
  await page.locator('.a-aband').getByText('På vent: noen gjør krav på den').waitFor()
  await page.getByText('På vent: Kari gjør krav på den').waitFor()
  await page.getByText('«Mor ga meg det i 2018»').waitFor()
  await page.getByText(/Foreslått av Kari: kravet godtas/).waitFor()
  assert(!(await page.getByRole('button', { name: 'Vil ha' }).count()), '«Vil ha» vises på en gjenstand på vent')
  assert(!(await page.getByRole('button', { name: 'Tildel' }).count()), '«Tildel» vises på en gjenstand på vent')
  assert(!(await page.getByRole('button', { name: 'Registrer testament' }).count()), 'testament kan registreres på en gjenstand på vent')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await page.getByRole('button', { name: 'Bekreft: hører ikke til boet' }).click()
  await page.getByText('Avklaringen er bekreftet').waitFor()
  const call = rpc.find(c => c.name === 'confirm_claim_outcome')
  assert(call && call.body.p_claim === 'c-1', JSON.stringify(call?.body))
  assert(!patches.length, 'gjenstanden ble oppdatert direkte')
}, { fixtures: withClaim, rpc: { confirm_claim_outcome: { body: { changed: true, status: 'accepted' } } } })

await check('Eierskap: et medlem melder at gjenstanden er lånt fra naboen med add_ownership_claim', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByRole('button', { name: 'Hører ikke til boet?' }).click()
  await page.getByRole('radio', { name: 'Noen som ikke står på listen' }).check()
  await page.getByRole('textbox', { name: 'Navn' }).fill('Naboen Per')
  await page.getByRole('textbox', { name: 'Hvorfor hører den ikke til boet?' }).fill('Han lånte den bort i 2019')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await page.getByRole('button', { name: 'Sett på vent' }).click()
  await page.getByText('Kravet er registrert. Gjenstanden står på vent.').waitFor()
  const call = rpc.find(c => c.name === 'add_ownership_claim')
  assert(call, 'add_ownership_claim ble ikke kalt')
  const b = call.body
  assert(b.p_item === 'it-2' && b.p_heir === null && b.p_name === 'Naboen Per' && b.p_reason === 'Han lånte den bort i 2019', JSON.stringify(b))
  assert(!patches.length, 'gjenstanden ble oppdatert direkte')
}, { fixtures: overview, rpc: { add_ownership_claim: { body: { changed: true, id: 'c-2' } } } })

// ── Ektefellens rett (20261224120000) ──────────────────────────────────────────
const siv = { id: 'heir-siv', estate_id: EST, name: 'Siv', email: null, relationship: 'Ektefelle / registrert partner', percentage: null, user_id: null, must_approve: true, receives_items: true, created_at: now }
const withSpouse = { ...overview, heirs: [...heirsF6, siv] }
await check('Ektefellens rett: registreres på gjenstandssiden med add_spouse_claim og forklaringen om §§ 113–114', async page => {
  const { rpc, patches } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByRole('button', { name: 'Ektefellen vil overta?' }).click()
  await page.getByText('Siv vil overta gjenstanden').waitFor()
  // Ektefelle: forklaringen nevner §§ 113–114, ikke husstandsfellesskapsloven
  await page.getByText(/åpenbart urimelig/).first().waitFor()
  assert(!(await page.getByText(/husstandsfellesskapsloven/).count()), 'forklaringen for en ektefelle nevner husstandsfellesskapsloven')
  await page.getByRole('textbox', { name: 'Hva bygger det på?' }).fill('Innbo i den felles boligen')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await page.getByRole('button', { name: 'Sett på vent' }).click()
  await page.getByText(/Registrert. Gjenstanden står på vent/).waitFor()
  const call = rpc.find(c => c.name === 'add_spouse_claim')
  assert(call, 'add_spouse_claim ble ikke kalt')
  assert(call.body.p_item === 'it-2' && call.body.p_heir === 'heir-siv' && call.body.p_reason === 'Innbo i den felles boligen', JSON.stringify(call.body))
  assert(!patches.length, 'gjenstanden ble oppdatert direkte')
}, { fixtures: withSpouse, rpc: { add_spouse_claim: { body: { changed: true, id: 's-1' } } } })

await check('Ektefellens rett: uten ektefelle på listen vises ikke valget', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByRole('button', { name: 'Hører ikke til boet?' }).waitFor()
  assert(!(await page.getByRole('button', { name: /vil overta\?$/ }).count()), '«… vil overta?» vises uten ektefelle eller samboer på listen')
}, { fixtures: overview })

// ── Ektefelle og samboer (20261226120000) ──────────────────────────────────────
await check('Samboer: valget heter «Samboeren vil overta?», og forklaringen nevner husstandsfellesskapsloven § 2, ikke §§ 113–114', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByRole('button', { name: 'Samboeren vil overta?' }).click()
  await page.getByText(/husstandsfellesskapsloven § 2/).first().waitFor()
  await page.getByText(/minst to år/).first().waitFor()
  assert(!(await page.getByText(/åpenbart urimelig/).count()), 'forklaringen for en samboer nevner § 113')
}, { fixtures: { ...overview, heirs: [...heirsF6, { ...siv, relationship: 'Samboer' }] } })

await check('Ektefelle eller samboer – ikke avklart: «Bo og familie» viser det, og administrator velger samboer (lagres på personen)', async page => {
  const updates = []
  page.on('request', r => { if (r.method() === 'PATCH' && r.url().includes('/rest/v1/heirs')) updates.push({ url: r.url(), body: JSON.parse(r.postData() || '{}') }) })
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText('Ektefelle eller samboer – ikke avklart').waitFor()
  const group = page.getByRole('group', { name: 'Avklar relasjonen for Siv' })
  await group.getByRole('button', { name: 'Ektefelle / registrert partner' }).waitFor()
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await group.getByRole('button', { name: 'Samboer' }).click()
  await page.getByText('Siv er registrert som samboer').waitFor()
  assert(updates.length === 1 && updates[0].body.relationship === 'Samboer' && updates[0].url.includes('heir-siv'), JSON.stringify(updates))
}, { fixtures: { estate_members: members, profiles: [me, kari], heirs: [...heirsF6, { ...siv, relationship: 'Ektefelle / Partner' }] } })

await check('Ikke avklart: på gjenstandssiden heter valget «Ektefellen eller samboeren vil overta?», og forklaringen nevner begge lovene', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByRole('button', { name: 'Ektefellen eller samboeren vil overta?' }).click()
  await page.getByText(/sier ikke om personen er ektefelle eller samboer/).first().waitFor()
}, { fixtures: { ...overview, heirs: [...heirsF6, { ...siv, relationship: 'Ektefelle / Partner' }] } })

// ── Svar for personer uten konto (20261225120000) ──────────────────────────────
const cleo = { id: 'heir-cleo', estate_id: EST, name: 'Cleo', email: 'cleo@test.no', relationship: 'Barn', percentage: null, user_id: null, must_approve: true, receives_items: true, created_at: now }
await check('Svar for dem som ikke er med: administrator registrerer at Cleo vil ha gjenstanden, via set_heir_response', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  const panel = page.getByRole('region', { name: 'Svar for dem som ikke er med' })
  await panel.getByText('har ikke svart').waitFor()
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await panel.getByRole('button', { name: 'Vil ha' }).click()
  await panel.getByRole('textbox', { name: 'Hvorfor vil Cleo ha den? (valgfritt)' }).fill('Hun lekte med den som barn')
  await panel.getByRole('button', { name: 'Lagre: Cleo vil ha den' }).click()
  await page.getByText('Registrert at Cleo vil ha denne').waitFor()
  const call = rpc.find(c => c.name === 'set_heir_response')
  assert(call && call.body.p_item === 'it-2' && call.body.p_heir === 'heir-cleo' && call.body.p_response === 'want' && call.body.p_reason === 'Hun lekte med den som barn', JSON.stringify(call?.body))
}, { fixtures: { ...overview, heirs: [...heirsF6, cleo] }, rpc: { set_heir_response: { body: { changed: true } } } })

await check('Svar for dem som ikke er med: et registrert ønske står med «registrert av», og et medlem uten fullmakt ser ikke panelet', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/it-2`)
  await page.getByText('Cleo', { exact: true }).first().waitFor()
  await page.getByText('registrert av Kari').first().waitFor()
  assert(!(await page.getByRole('region', { name: 'Svar for dem som ikke er med' }).count()), 'et vanlig medlem ser panelet for å svare for andre')
}, { fixtures: { ...overview, estate_members: members.map(m => (m.user_id === UID ? { ...m, role: 'member' } : m)), heirs: [...heirsF6, cleo],
  heir_responses: [{ id: 'r-1', estate_id: EST, item_id: 'it-2', heir_id: 'heir-cleo', response: 'want', reason: 'Hun lekte med den', registered_by: U2, created_at: now }] } })

const spouseClaim = { ...claim, id: 's-2', item_id: 'k-2', claimant_heir_id: 'heir-siv', reason: 'Innbo i felles bolig', kind: 'spouse_right' }
await check('Ektefellens rett: på vent på «Godkjenning og avslutting», og en annen beslutningstaker bekrefter at ektefellen overtar', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Siv, ektefelle, vil overta den').waitFor()
  await page.goto(`${BASE}/estate/${EST}/item/k-2`)
  await page.getByText('På vent: Siv (ektefelle) vil overta den').waitFor()
  await page.getByText(/Foreslått av Kari: ektefellen overtar gjenstanden/).waitFor()
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await page.getByRole('button', { name: 'Bekreft: Siv overtar den' }).click()
  await page.getByText('Avklaringen er bekreftet').waitFor()
  assert(rpc.some(c => c.name === 'confirm_claim_outcome' && c.body.p_claim === 's-2'), 'confirm_claim_outcome ble ikke kalt')
}, { fixtures: { ...withSpouse, items: [...overview.items, item('k-2', 'Sofa', { interests: [], ownership_status: 'disputed' })], ownership_claims: [spouseClaim] },
  rpc: { confirm_claim_outcome: { body: { changed: true, status: 'accepted' } } } })

await check('F5 Avslutt boet: påminnelse om å se fordelingen og laste ned protokollen', async page => {
  await page.goto(`${BASE}/estate/${EST}/admin`)
  await page.getByRole('button', { name: 'Avslutt boet…' }).click()
  await page.getByText(/Før dere avslutter: se over fordelingen og last ned protokollen/).waitFor()
  await page.getByRole('button', { name: 'Se fordelingen' }).click()
  await page.waitForURL(`**/estate/${EST}/fordeling`)
}, { fixtures: overview })

// ── F6: forslag og godkjenning ──────────────────────────────────────────────────
const version = { id: 'v-1', estate_id: EST, version_no: 1, created_at: now, approved_at: null, required: [{ heir_id: H1 }, { heir_id: H2 }],
  snapshot: { items: [{ id: ITEM, title: 'Gyngestol', status: 'assigned', assigned_heir_id: H1, agreed_value: 3000 }, { id: 'it-2', title: 'Maleri', status: 'active', wanted_by: 2 }],
    heirs: [{ id: H1, name: 'Test', receives_items: true }, { id: H2, name: 'Kari', receives_items: true }] } }
const st = (state, heirs, extra = {}) => ({ body: { id: 'v-1', version_no: 1, state, outdated: false, approved_at: null, created_at: now, required: 2, approved: heirs.filter(h => h.decision === 'approve').length, objections: 0, heirs, ...extra } })
const hMe = (extra = {}) => ({ heir_id: H1, name: 'Test', user_id: UID, representative: null, decision: null, ...extra })
const hKari = (extra = {}) => ({ heir_id: H2, name: 'Kari', user_id: U2, representative: null, decision: 'approve', at: now, responder: U2, responder_email: 'kari@test.no', via_representative: false, ...extra })
// «Hvem godkjenner fordelingen» på «Bo og familie»: valgene per arving ligger sammenslått
const openDeciders = page => page.locator('summary', { hasText: /^(Endre hvem som godkjenner|Vis hver arving)/ }).click()
const f6 = (extra = {}) => ({ ...overview, heirs: heirsF6, ...extra })

await check('F6 Admin legger frem forslag (propose_distribution) når ingen forslag finnes', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('heading', { name: 'Godkjenning', exact: true }).waitFor()
  await page.getByText(/Arvklart verifiserer ikke identitet med BankID/).waitFor()
  // Maleriet er ikke avklart: det sies at det ikke blir med, og knappen er ikke hovedknappen
  await page.getByText('1 gjenstand er ikke avklart. Legger du frem forslaget nå, blir den ikke med i godkjenningen.').waitFor()
  const legg = page.getByRole('button', { name: 'Legg frem forslaget' })
  assert(/a-ghost/.test(await legg.getAttribute('class')), 'hovedknapp selv om noe ikke er avklart')
  await legg.click()
  await page.getByText(/Forslaget er lagt frem/).waitFor()
  assert(rpc.some(c => c.name === 'propose_distribution' && c.body.p_estate === EST), 'propose_distribution ble ikke kalt')
}, { fixtures: f6({ distribution_versions: [] }), rpc: { propose_distribution: { body: { id: 'v-1', version_no: 1 } } } })

await check('F6 Ingenting er fordelt: forslaget kan ikke legges frem ennå, og det sies hvorfor', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Forslaget kan legges frem når dere har fordelt noe.').waitFor()
  assert(await page.getByRole('button', { name: 'Legg frem forslaget' }).count() === 0, 'tomt forslag kunne legges frem')
}, { fixtures: f6({ items: contested.items, distribution_versions: [] }) })

await check('F6 Alt er avklart: «Legg frem forslaget» er hovedknappen', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  const legg = page.getByRole('button', { name: 'Legg frem forslaget' })
  await legg.waitFor()
  assert(/a-btn/.test(await legg.getAttribute('class')), 'ikke hovedknapp når alt er avklart')
  assert(await page.getByText(/ikke avklart\. Legger du frem/).count() === 0, 'sier at noe ikke er avklart')
}, { fixtures: f6({ items: overview.items.filter(i => i.status === 'assigned' || i.disposition), distribution_versions: [] }) })

await check('F6 Beslutningstaker godkjenner for seg selv; delvis fordeling sies tydelig', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Venter på svar').waitFor()
  await page.getByText(/Delvis fordeling: 1 gjenstand er ikke avklart og omfattes ikke av godkjenningen/).waitFor()
  await page.getByText(/Kari.*Godkjent/).first().waitFor()
  await page.getByRole('button', { name: 'Godkjenn fordelingen' }).click()
  await page.getByText('Godkjenningen din er registrert').waitFor()
  const c = rpc.find(x => x.name === 'respond_distribution')
  assert(c?.body.p_version === 'v-1' && c.body.p_heir === H1 && c.body.p_decision === 'approve', `feil svar: ${JSON.stringify(c?.body)}`)
  await page.waitForLoadState('networkidle') // panelet lastes på nytt etter svaret; mål når det står stille
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: f6({ distribution_versions: [version] }), rpc: { distribution_status: st('pending', [hMe(), hKari()]), respond_distribution: st('pending', [hMe({ decision: 'approve' }), hKari()]) } })

await check('F6 «Jeg er ikke enig» krever begrunnelse og kan knyttes til en gjenstand', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByRole('button', { name: 'Jeg er ikke enig' }).click()
  assert(await page.getByRole('button', { name: 'Send innsigelsen' }).isDisabled(), 'kunne sende uten begrunnelse')
  await page.getByLabel('Hva er du ikke enig i?').fill('Maleriet bør vurderes på nytt')
  await page.getByLabel(/Gjelder det en bestemt gjenstand/).selectOption({ label: 'Maleri' })
  await page.getByRole('button', { name: 'Send innsigelsen' }).click()
  await page.getByText('Innsigelsen din er registrert').waitFor()
  const c = rpc.find(x => x.name === 'respond_distribution')
  assert(c?.body.p_decision === 'object' && c.body.p_reason === 'Maleriet bør vurderes på nytt' && c.body.p_item === 'it-2', `feil innsigelse: ${JSON.stringify(c?.body)}`)
}, { fixtures: f6({ distribution_versions: [version] }), rpc: { distribution_status: st('pending', [hMe(), hKari()]), respond_distribution: st('objected', [hMe({ decision: 'object', reason: 'x' }), hKari()]) } })

await check('F6 Godkjent av alle: endelig protokoll fra det godkjente forslaget', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Godkjent av alle').waitFor()
  assert(await page.getByRole('button', { name: 'Godkjenn fordelingen' }).count() === 0, 'kunne svare på et godkjent forslag')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Last ned godkjent protokoll (PDF)' }).click()])
  assert(/^fordeling-godkjent-/.test(download.suggestedFilename()), download.suggestedFilename())
}, { fixtures: f6({ distribution_versions: [{ ...version, approved_at: now }] }), rpc: { distribution_status: st('approved', [hMe({ decision: 'approve', at: now }), hKari()], { approved_at: now }) } })

await check('F6 Arving uten konto: kan ikke godkjennes digitalt, protokoll for signering på papir', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Kan ikke godkjennes digitalt ennå').first().waitFor()
  await page.getByText(/Har ikke konto i Arvklart og ingen bekreftet representant/).waitFor()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Last ned protokoll for signering på papir (PDF)' }).click()])
  assert(/^fordeling-til-signering-/.test(download.suggestedFilename()), download.suggestedFilename())
}, { fixtures: f6({ distribution_versions: [version] }), rpc: { distribution_status: st('not_digitally_approvable', [hMe(), hKari({ user_id: null, decision: null })]) } })

await check('F6 Utdatert forslag: kan ikke svares på, admin kan legge frem ny versjon', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText(/Fordelingen er endret etter at forslaget ble lagt frem. Alle må godkjenne en ny versjon./).waitFor()
  assert(await page.getByRole('button', { name: 'Godkjenn fordelingen' }).count() === 0, 'kunne svare på et utdatert forslag')
  await page.getByRole('button', { name: 'Legg frem ny versjon' }).waitFor()
}, { fixtures: f6({ distribution_versions: [version] }), rpc: { distribution_status: st('outdated', [hMe(), hKari()], { outdated: true }) } })

await check('F6 Arvinger: admin kan bare be om at en beslutningstaker tas ut, og registrere (ubekreftet) representant', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('heading', { name: 'Hvem godkjenner fordelingen' }).waitFor()
  // Arvingene står som kort over; her står navnene i én setning, og valgene er sammenslått
  await page.getByText('Fordelingen er godkjent når Test og Kari har godkjent den.').waitFor()
  assert(!await page.getByRole('button', { name: 'Be om at arvingen ikke skal godkjenne' }).isVisible(), 'valgene er åpne fra start')
  await openDeciders(page)
  const kariRow = page.locator('li', { hasText: 'Kari' }).filter({ hasText: 'Skal godkjenne' })
  await kariRow.getByRole('button', { name: 'Be om at arvingen ikke skal godkjenne' }).click()
  await kariRow.getByLabel('Begrunnelse (vises for alle)').fill('Kari har gitt avkall på arv')
  await kariRow.getByRole('button', { name: 'Lagre' }).click()
  await page.getByText(/En annen beslutningstaker må bekrefte/).waitFor()
  const c = rpc.find(x => x.name === 'set_must_approve')
  assert(c?.body.p_heir === H2 && c.body.p_value === false && c.body.p_reason === 'Kari har gitt avkall på arv', `feil kall: ${JSON.stringify(c?.body)}`)
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: f6(), rpc: { set_must_approve: { body: { ok: true, pending: true } } } })

await check('F6 Arvinger: en annen beslutningstaker kan bekrefte en representasjon admin har registrert', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText(/Ubekreftet – kan ikke svare før en annen beslutningstaker bekrefter/).waitFor()
  await page.getByRole('button', { name: 'Bekreft representasjonen' }).click()
  await page.getByText('Representasjonen er bekreftet').waitFor()
  assert(rpc.some(x => x.name === 'verify_representative' && x.body.p_rep === 'rep-1'), 'verify_representative ble ikke kalt')
}, { fixtures: asMember(f6({ heirs: [...heirsF6, { id: 'heir-gunn', estate_id: EST, name: 'Gunn', email: null, relationship: 'Barn', percentage: 0, user_id: null, must_approve: true, created_at: now }],
  heir_representatives: [{ id: 'rep-1', estate_id: EST, heir_id: 'heir-gunn', user_id: U2, kind: 'fullmakt', basis: 'Skriftlig fullmakt datert 1. oktober', created_by: U2, verified_at: null, revoked_at: null }] })),
  rpc: { verify_representative: { body: { ok: true } } } })

await check('F6 Bekreftet fullmakt vises som registrert og bekreftet av familien, ikke juridisk kontrollert', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await openDeciders(page)
  await page.getByText('Bekreftet av en annen beslutningstaker i Arvklart.').waitFor()
  await page.getByText(/Arvklart har ikke kontrollert fullmakten eller vergemålet juridisk/).waitFor()
  assert(!(await page.getByText(/juridisk (verifisert|godkjent|gyldig)/i).count()), 'fullmakten framstilles som juridisk verifisert')
}, { fixtures: f6({ heirs: [...heirsF6, { id: 'heir-gunn', estate_id: EST, name: 'Gunn', email: null, relationship: 'Barn', percentage: 0, user_id: null, must_approve: true, created_at: now }], heir_representatives: [{ id: 'rep-1', estate_id: EST, heir_id: 'heir-gunn', user_id: UID, kind: 'fullmakt', basis: 'Skriftlig fullmakt datert 1. oktober', created_by: U2, verified_at: now, verified_by: U2, revoked_at: null }] }) })

await check('F6 Representant svarer «som registrert representant»', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Svar for Gunn (som registrert representant)').waitFor()
  assert(!(await page.getByText(/bekreftet representant\)/).count()), 'gammel tekst «som bekreftet representant» vises')
}, { fixtures: f6({ distribution_versions: [version], heirs: [...heirsF6, { id: 'heir-gunn', estate_id: EST, name: 'Gunn', email: null, relationship: 'Barn', percentage: 0, user_id: null, must_approve: true, created_at: now }], heir_representatives: [{ id: 'rep-1', estate_id: EST, heir_id: 'heir-gunn', user_id: UID, kind: 'fullmakt', basis: 'Skriftlig fullmakt datert 1. oktober', created_by: U2, verified_at: now, verified_by: U2, revoked_at: null }] }),
  rpc: { distribution_status: st('pending', [hMe(), hKari(), { heir_id: 'heir-gunn', name: 'Gunn', user_id: null, representative: { id: 'rep-1', user_id: UID, kind: 'fullmakt' }, decision: null }]) } })
// Administratoren får det samme i boksen øverst på siden (testet lenger ned), ikke også i listen
await check('F6 Arvinger: en arving kobler kontoen sin («Dette er meg») via join_estate; listen åpner seg selv', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText(/E-posten din står på denne arvingen/).waitFor()
  await page.getByRole('button', { name: 'Dette er meg – koble kontoen min' }).click()
  await page.getByText('Kontoen din er koblet til arvingen').waitFor()
  assert(rpc.some(x => x.name === 'join_estate' && x.body.p_code === 'ABC123'), 'join_estate ble ikke kalt med boets kode')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: asMember(f6({ heirs: [{ ...heirsF6[0], user_id: null }, heirsF6[1]] })), rpc: { join_estate: { body: [{ estate_id: EST, estate_name: 'Testbo' }] } } })

await check('F6 Arvinger: e-post på flere arvinger kan ikke kobles, og det forklares', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText(/E-posten din står på flere arvinger/).first().waitFor()
  assert(!(await page.getByRole('button', { name: 'Dette er meg – koble kontoen min' }).count()), 'knappen vises selv om e-posten er tvetydig')
}, { fixtures: asMember(f6({ heirs: [{ ...heirsF6[0], user_id: null }, heirsF6[1], { ...heirsF6[0], id: 'h-dup', name: 'Test 2', user_id: null }] })) })

// ── Tildeling til personen (20261021) ────────────────────────────────────────────
const gunn = { id: 'heir-gunn', estate_id: EST, name: 'Gunn', email: null, relationship: 'Barn', percentage: 0, user_id: null, created_at: now }
const adv = { id: 'heir-adv', estate_id: EST, name: 'Advokat Rolf', email: 'rolf@test.no', relationship: 'Advokat', percentage: 0, user_id: null, receives_items: false, must_approve: false, created_at: now }
const cato = { user_id: '11111111-0000-0000-0000-000000000003', display_name: 'Cato', avatar_color: '#9C8267', email: 'cato@test.no' }

await check('Tildeling: velgeren viser personene som kan få gjenstander – også uten konto, ikke administrator utenfor listen', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/${ITEM}`)
  await page.getByRole('button', { name: /^Tildel/ }).first().click()
  await page.getByText('Hvem skal ha den?').waitFor()
  assert(await page.getByRole('button', { name: 'Gunn', exact: true }).count() === 1, 'personen uten konto mangler')
  assert(await page.getByRole('button', { name: /Cato/ }).count() === 0, 'administrator som ikke står på listen, vises som mottaker')
  assert(await page.getByRole('button', { name: /Advokat Rolf/ }).count() === 0, 'advokat uten mottakerstatus vises som mottaker')
  // Cato er medlem og har ikke svart på gjenstanden: tildelingen må bekreftes, og det sies at det ikke er «nei takk»
  await page.getByText(/Disse har ikke svart på denne gjenstanden:/).waitFor()
  assert(await page.getByText(/Det betyr ikke at de har sagt nei takk/).count() === 1, 'advarselen sier ikke at manglende svar ikke er nei takk')
  await page.getByRole('button', { name: 'Gunn', exact: true }).click()
  assert(!rpc.some(c => c.name === 'assign_items'), 'tildelt uten bekreftelse selv om noen ikke har svart')
  await page.getByRole('button', { name: 'Tildel til Gunn før alle har svart' }).click()
  await page.getByText('Gjenstand tildelt').waitFor()
  const a = rpc.find(c => c.name === 'assign_items')
  assert(a?.body.p_assignments[0].heir_id === 'heir-gunn' && a.body.p_method === 'manual', `feil kall: ${JSON.stringify(a?.body)}`)
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: { ...contested, heirs: [...heirsF6, gunn, adv], estate_members: [...members, { estate_id: EST, user_id: cato.user_id, role: 'admin', joined_at: now, profiles: cato }], profiles: [me, kari, cato] },
  rpc: { assign_items: { body: { assigned: 1, skipped: [] } } } })

await check('Fordelingen: tildelt person uten konto vises med navn; administrator utenfor listen vises ikke', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.locator('.a-ovr').filter({ hasText: 'Gunn' }).getByText('1 gjenstand: Klokke').waitFor()
  assert(await page.locator('.a-ovr').filter({ hasText: 'Cato' }).count() === 0, 'administrator uten plass på listen vises')
}, { fixtures: { ...overview, heirs: [...heirsF6, gunn], estate_members: [...members, { estate_id: EST, user_id: cato.user_id, role: 'admin', joined_at: now, profiles: cato }], profiles: [me, kari, cato],
  items: overview.items.map(i => (i.id === 'it-3' ? { ...i, assigned_to: null, assigned_heir_id: 'heir-gunn' } : i)) } })

await check('Arvinger: mottakerstatus vises per person; administrator kan registrere en rådgiver som mottaker', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await openDeciders(page)
  const row = page.getByRole('listitem').filter({ hasText: 'Advokat Rolf' })
  await row.getByText('Får ikke gjenstander').waitFor()
  await row.getByRole('button', { name: 'Endre' }).click()
  await page.getByText('Advokat Rolf kan få gjenstander').waitFor()
  assert(rpc.some(c => c.name === 'set_receives_items' && c.body.p_heir === 'heir-adv' && c.body.p_value === true), 'set_receives_items ble ikke kalt')
  await page.getByText(/Arvklart avgjør ikke hvem som har arverett/).waitFor()
}, { fixtures: f6({ heirs: [...heirsF6, adv] }), rpc: { set_receives_items: { body: { ok: true } } } })

await check('Godkjenning: svar fra slettet konto står som registrert; ingen påstand om ugyldighet', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText('Godkjent av alle').waitFor()
  await page.getByText(/Ett svar ble registrert av en konto som senere er slettet\. Registreringen er bevart\./).waitFor()
  await page.getByText(/kontoen er senere slettet; registreringen er bevart/).waitFor()
}, { fixtures: f6({ distribution_versions: [{ ...version, approved_at: now }] }),
  rpc: { distribution_status: st('approved', [hMe({ decision: 'approve', at: now }), hKari({ user_id: null, responder: null, responder_email: null, account_deleted: true })], { approved_at: now, deleted_accounts: 1 }) } })

await check('Godkjenning: endret e-post eller representasjon mens forslaget venter – ingen kan svare, admin legger frem ny versjon', async page => {
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.getByText(/E-post eller representasjon er endret etter at forslaget ble lagt frem/).waitFor()
  assert(await page.getByRole('button', { name: 'Godkjenn fordelingen' }).count() === 0, 'kunne svare')
  await page.getByRole('button', { name: 'Legg frem ny versjon' }).waitFor()
}, { fixtures: f6({ distribution_versions: [version] }), rpc: { distribution_status: st('outdated', [hMe(), hKari({ decision: null })], { authority_changed: true }) } })

await check('Arvinger: representant som har slettet kontoen, kan ikke bekreftes eller brukes', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText(/Representantens konto er slettet/).waitFor()
  assert(await page.getByRole('button', { name: 'Bekreft representasjonen' }).count() === 0, 'kunne bekrefte representasjon uten konto')
}, { fixtures: asMember(f6({ heirs: [...heirsF6, gunn],
  heir_representatives: [{ id: 'rep-x', estate_id: EST, heir_id: 'heir-gunn', user_id: null, kind: 'verge', basis: 'Oppnevnt verge, vedtak', created_by: U2, verified_at: null, revoked_at: null }] })) })

await check('Løsningsmetoder: uten personer som kan få gjenstander vises veien til «Arvinger»', async page => {
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByText(/Før gjenstandene kan fordeles, må dere legge inn hvem som kan få gjenstander/).waitFor()
}, { fixtures: { ...contested, heirs: [] } })

// ── Eldre tildelinger uten bekreftet person (før 20261021) ───────────────────────
const legacyItem = item('it-old', 'Kommode', { status: 'assigned', assigned_to: cato.user_id, assigned_heir_id: null, agreed_value: 1200, interests: [] })
const legacyFx = { ...overview, heirs: [...heirsF6, gunn], estate_members: [...members, { estate_id: EST, user_id: cato.user_id, role: 'admin', joined_at: now, profiles: cato }],
  profiles: [me, kari, cato], items: [...overview.items, legacyItem] }

await check('Eldre tildeling: vises tydelig med kontoen, familien bekrefter mottakeren (ingen gjetting)', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/item/it-old`)
  await page.getByText('Tildelt kontoen til Cato').waitFor()
  await page.getByText(/Mottakeren er ikke bekreftet som en person på listen/).waitFor()
  await page.getByRole('button', { name: 'Bekreft mottaker' }).click()
  await page.getByRole('button', { name: 'Gunn', exact: true }).click()
  await page.getByText('Mottakeren er bekreftet').waitFor()
  const c = rpc.find(x => x.name === 'confirm_assignment_recipient')
  assert(c?.body.p_item === 'it-old' && c.body.p_heir === 'heir-gunn', `feil kall: ${JSON.stringify(c?.body)}`)
  assert(!rpc.some(x => x.name === 'assign_items' || x.name === 'unassign_item'), 'tildelingen ble endret på annen måte')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: { ...legacyFx, items: [legacyItem] }, rpc: { confirm_assignment_recipient: { body: { ok: true } } } })

await check('Eldre tildeling der kontoen er slettet: forklares uten teknisk feil', async page => {
  await page.goto(`${BASE}/estate/${EST}/item/it-old`)
  await page.getByText('Tildelt en konto som senere er slettet').waitFor()
  await page.getByRole('button', { name: 'Bekreft mottaker' }).waitFor()
}, { fixtures: { ...legacyFx, items: [{ ...legacyItem, assigned_to: null }] } })

await check('Fordelingen: eldre tildeling vises under kontoen med vei til bekreftelse; forslag venter til den er bekreftet', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/fordeling`)
  await page.locator('.a-ovr').filter({ hasText: 'Cato' }).getByText('(ikke bekreftet)').waitFor()
  const box = page.locator('.a-box').filter({ hasText: 'Tildelt kontoen til Cato, men ikke bekreftet som en person på listen' })
  await box.getByRole('link', { name: 'Kommode', exact: true }).waitFor()
  await page.getByText(/Før forslaget kan legges frem, må familien bekrefte hvem som skal ha denne gjenstanden/).waitFor()
  assert(await page.getByRole('button', { name: 'Legg frem forslaget' }).isDisabled(), 'forslag kunne legges frem')
  assert(!rpc.some(x => x.name === 'propose_distribution'), 'propose ble kalt')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
}, { fixtures: { ...legacyFx, distribution_versions: [] } })

await check('Hva gjenstår: bo uten mottakere får «Legg inn hvem som kan få gjenstander» først', async page => {
  await page.goto(`${BASE}/estate/${EST}/status`)
  await page.getByText('Legg inn hvem som kan få gjenstander').waitFor()
}, { fixtures: { ...contested, heirs: [] } })

// ── Avklart gjenstand (20261023): metodene bare for avklarte, samlet tildeling, ferske data ────────────
const U3 = '11111111-0000-0000-0000-000000000003'
const cia = { user_id: U3, display_name: 'Cia', avatar_color: '#9C8267', email: 'cia@test.no' }
const want3 = (item_id, ...users) => users.map(user_id => ({ id: `${item_id}-${user_id}`, item_id, user_id, created_at: now }))
const pass3 = (item_id, ...users) => users.map(user_id => ({ id: `p-${item_id}-${user_id}`, item_id, user_id }))
// Gyngestol: Test og Kari vil ha, Cia nei (avklart) · Maleri: Test og Kari, Cia har ikke svart
// Klokke: bare Kari, de andre nei (klar for samlet tildeling) · Lampe: bare Test, Cia har ikke svart
const settledFx = () => ({
  estate_members: [...members, { estate_id: EST, user_id: U3, role: 'member', joined_at: now, profiles: cia }],
  profiles: [me, kari, cia], heirs: heirsF6,
  items: [item(ITEM, 'Gyngestol'), item('it-2', 'Maleri'), item('it-3', 'Klokke'), item('it-4', 'Lampe')],
  interests: [...want3(ITEM, UID, U2), ...want3('it-2', UID, U2), ...want3('it-3', U2), ...want3('it-4', UID)],
  item_passes: [...pass3(ITEM, U3), ...pass3('it-3', UID, U3), ...pass3('it-4', U2)],
})

await check('Løsningsmetoder: bare avklarte gjenstander er med; de som venter på svar, vises med navn og regnes ikke som nei takk', async page => {
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByText(/1 gjenstand venter på svar og fordeles ikke ennå/).waitFor()
  await page.locator('article').filter({ hasText: 'Maleri' }).getByText(/Venter på Cia/).waitFor()
  assert(await page.getByText('At noen ikke har svart, regnes ikke som nei takk.').count() === 1, 'mangler forklaringen om at manglende svar ikke er nei takk')
  assert(await page.getByRole('button', { name: 'Trekk vinner' }).count() === 1, 'gjenstanden som venter på svar, kan trekkes lodd om')
}, { fixtures: settledFx() })

await check('Løsningsmetoder: arvingen ser ventesiden som før', async page => {
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByText(/Fordelingen starter når alle har svart «Vil ha» eller «Nei takk» på hver gjenstand/).waitFor()
  await page.getByText(/Cia\s*2 av 4/).waitFor()
  await page.getByRole('heading', { name: 'Fordelingsmetoder' }).waitFor()
  assert(await page.getByRole('button', { name: /Trekk vinner|^Bruk / }).count() === 0, 'arvingen kan bruke metodene')
}, { fixtures: { ...settledFx(), estate_members: [{ ...members[0], role: 'member' }, members[1], { estate_id: EST, user_id: U3, role: 'admin', joined_at: now, profiles: cia }] } })

const fxA = settledFx()
await check('Løsningsmetoder: ønskene endres før tildelingen – ingenting tildeles, og siden lastes på nytt', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Trekk vinner' }).click()
  await page.getByText('Kari får den').first().waitFor({ timeout: 10000 })
  fxA.interests.splice(fxA.interests.findIndex(x => x.item_id === ITEM && x.user_id === U2), 1) // Kari trekker ønsket
  await page.getByRole('button', { name: /Bekreft og tildel \(1\)/ }).click()
  await page.getByText(/Ønskene er endret mens dere fordelte – ingenting ble tildelt/).waitFor()
  assert(!rpc.some(c => c.name === 'assign_items'), 'tildelte selv om ønskene var endret')
}, { fixtures: fxA, rpc: { draw_lot: { body: { winner: U2, winner_heir: H2, candidates: [UID, U2], candidate_heirs: [H1, H2], draw_no: 1 } } } })

await check('Fordel: «Tildel alle som bare én ønsker» viser listen og sender metoden single', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByText('1 gjenstand ønskes av bare én').waitFor()
  await page.getByRole('button', { name: 'Tildel 1 gjenstand som bare én ønsker' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tildel det bare én ønsker' })
  // Hver gjenstand står med bilde og navn, og mottakeren under
  await dialog.getByRole('listitem').filter({ hasText: 'Klokke' }).getByText(/Til\s+Kari/).waitFor()
  assert(await dialog.getByText(/Lampe/).count() === 0, 'gjenstand som venter på svar, er med')
  const v = await axe(page)
  assert(!v.length, v.join('; '))
  await dialog.getByRole('button', { name: 'Tildel 1' }).click()
  await page.getByText('1 gjenstand tildelt').waitFor()
  const a = rpc.find(c => c.name === 'assign_items')
  assert(a?.body.p_method === 'single' && a.body.p_assignments.length === 1 && a.body.p_assignments[0].item_id === 'it-3' && a.body.p_assignments[0].heir_id === H2, `feil kall: ${JSON.stringify(a?.body)}`)
}, { fixtures: settledFx(), rpc: { assign_items: { body: { assigned: 1, skipped: [] } } } })

await check('Demo: administrator kan prøve «Tildel alle som bare én ønsker» (nullstilles ved neste demoinnlogging)', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await demoBanner(page).waitFor()
  await page.getByRole('button', { name: 'Tildel 1 gjenstand som bare én ønsker' }).click()
  const dialog = page.getByRole('dialog', { name: 'Tildel det bare én ønsker' })
  await dialog.getByRole('listitem').filter({ hasText: 'Klokke' }).getByText(/Til\s+Kari/).waitFor()
  await dialog.getByRole('button', { name: 'Tildel 1' }).click()
  await page.getByText('1 gjenstand tildelt').waitFor()
  const a = rpc.find(c => c.name === 'assign_items')
  assert(a?.body.p_method === 'single' && a.body.p_assignments.length === 1, `feil kall: ${JSON.stringify(a?.body)}`)
}, { fixtures: settledFx(), rpc: { assign_items: { body: { assigned: 1, skipped: [] } } }, ...DEMO })

await check('Fordel: samlet tildeling som hoppes over, eller feiler, sies tydelig', async page => {
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Tildel 1 gjenstand som bare én ønsker' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tildel 1' }).click()
  await page.getByText(/0 tildelt\. 1 ble hoppet over fordi ønskene eller tildelingen var endret/).waitFor()
}, { fixtures: settledFx(), rpc: { assign_items: { body: { assigned: 0, skipped: ['it-3'] } } } })

await check('Fordel: feil fra databasen gir «Ingenting ble tildelt»', async page => {
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Tildel 1 gjenstand som bare én ønsker' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tildel 1' }).click()
  await page.getByText('Ingenting ble tildelt. Prøv igjen.').waitFor()
}, { fixtures: settledFx(), rpc: { assign_items: { status: 400, body: { message: 'Ukjent metode' } } } })

const fxB = settledFx()
await check('Fordel: ønskene endres mens dialogen er åpen – ingenting tildeles', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/conflicts`)
  await page.getByRole('button', { name: 'Tildel 1 gjenstand som bare én ønsker' }).click()
  fxB.interests.push(...want3('it-3', UID)) // Test vil også ha Klokke nå
  fxB.item_passes.splice(fxB.item_passes.findIndex(p => p.item_id === 'it-3' && p.user_id === UID), 1)
  await page.getByRole('dialog').getByRole('button', { name: 'Tildel 1' }).click()
  await page.getByText(/Ønskene er endret – ingenting ble tildelt/).waitFor()
  assert(!rpc.some(c => c.name === 'assign_items'), 'tildelte selv om ønskene var endret')
}, { fixtures: fxB })

// ── Administrator på listen ───────────────────────────────────────────────────────
const heirPosts = calls => calls.filter(c => c.method === 'POST' && c.table === 'heirs').length
await check('Arvinger: administrator som ikke står på listen, kan legge seg selv til – med samme regler som andre, og uten duplikat', async (page, calls) => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText(/Du står ikke på listen\. Skal du selv få gjenstander/).waitFor()
  await page.getByRole('button', { name: 'Legg meg til på listen' }).click()
  assert(await page.getByLabel('E-post (den arvingen logger inn med)').inputValue() === 'test@test.no', 'e-posten er ikke din')
  await page.getByText(/du blir en av dem som må godkjenne fordelingen \(som for alle andre på listen\)/).waitFor()
  await page.getByText(/blir det utdatert og må legges frem på nytt/).waitFor()
  const add = page.getByRole('button', { name: 'Legg meg til', exact: true })
  await add.dblclick()
  await page.getByText('Du står nå på listen, og kontoen din er koblet').waitFor()
  assert(heirPosts(calls) === 1, `ventet én ny rad, fikk ${heirPosts(calls)}`)
  assert(rpc.some(c => c.name === 'join_estate' && c.body.p_code === 'ABC123'), 'kontoen ble ikke koblet via join_estate')
}, { fixtures: { estate_members: members, profiles: [me, kari], heirs: [heirsF6[1]] }, rpc: { join_estate: { body: [] } } })

await check('Arvinger: kobling som feiler etter at du er lagt til, sies tydelig og kan prøves igjen', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Legg meg til på listen' }).click()
  await page.getByRole('button', { name: 'Legg meg til', exact: true }).click()
  await page.getByText(/Du er lagt til på listen, men kontoen ble ikke koblet/).waitFor()
}, { fixtures: { estate_members: members, profiles: [me, kari], heirs: [heirsF6[1]] }, rpc: { join_estate: { status: 400, body: { message: 'x' } } } })

const fxC = { estate_members: members, profiles: [me, kari], heirs: [heirsF6[1]] }
await check('Arvinger: står e-posten på listen når du lagrer, lages ingen ny rad', async (page, calls) => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Legg meg til på listen' }).click()
  fxC.heirs.push({ ...heirsF6[0], user_id: null }) // en annen administrator har lagt deg inn i mellomtiden
  await page.getByRole('button', { name: 'Legg meg til', exact: true }).click()
  await page.getByText('Du står allerede på listen. Koble kontoen din til deg selv.').waitFor()
  assert(heirPosts(calls) === 0, 'det ble laget en ny rad')
}, { fixtures: fxC })

await check('Arvinger: e-posten din på én person uten konto gir bare «Dette er meg» (ingen ny rad)', async page => {
  const { rpc } = watch(page)
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByRole('button', { name: 'Dette er meg – koble kontoen', exact: true }).click()
  await page.getByText('Kontoen din er koblet til deg på listen').waitFor()
  assert(rpc.some(c => c.name === 'join_estate'), 'kontoen ble ikke koblet')
  assert(await page.getByRole('button', { name: 'Legg meg til på listen' }).count() === 0, 'tilbyr ny rad selv om e-posten står på listen')
}, { fixtures: { estate_members: members, profiles: [me, kari], heirs: [{ ...heirsF6[0], user_id: null }, heirsF6[1]] }, rpc: { join_estate: { body: [] } } })

await check('Arvinger: e-posten din på flere personer – forklaring uten handling', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText(/E-posten din står på flere personer på listen/).waitFor()
  assert(await page.getByRole('button', { name: /^Legg meg til på listen$|^Dette er meg – koble kontoen$/ }).count() === 0, 'tilbyr handling selv om e-posten er tvetydig')
}, { fixtures: { estate_members: members, profiles: [me, kari], heirs: [{ ...heirsF6[0], user_id: null }, heirsF6[1], { ...heirsF6[0], id: 'h-dup', name: 'Test 2', user_id: null }] } })

await check('Arvinger: allerede koblet – ingen knapp', async page => {
  await page.goto(`${BASE}/estate/${EST}/heirs`)
  await page.getByText('Du står på listen som Test.').waitFor()
  assert(await page.getByRole('button', { name: /Legg meg til på listen|Dette er meg – koble kontoen$/ }).count() === 0, 'tilbyr handling selv om du er koblet')
}, { fixtures: { estate_members: members, profiles: [me, kari], heirs: heirsF6 } })

await browser.close()
console.log(results.join('\n'))
process.exit(results.some(r => r.startsWith('FAIL')) ? 1 : 0)
