// Sikkerhetstest med to helt adskilte, syntetiske bo (A og B) mot ekte Postgres + PostgREST (test/db/run.sh).
// Rollene: administrator og arving i hvert bo, et fjernet medlem av A og en ikke-innlogget besøkende.
// Hver angrepstest tar et avtrykk av alt i bo A (tabeller, lagrede beregninger og Storage-objekter) før og
// etter, så et «vellykket» kall som stille endrer noe, også fanges. Storage-reglene testes direkte i SQL med
// brukerens JWT, slik Supabase Storage gjør: nedlasting og signerte URL-er krever select på storage.objects,
// opplasting insert, sletting delete. Ingen produksjonsdata eller -tilkobling brukes.
// Funn S1 og S2 er rettet i 20261202120000_member_removal_and_documents.sql; testene for dem står nederst.
import { test, before } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { PostgrestClient } from '@supabase/postgrest-js'

const API = process.env.ARVKLART_TEST_API || 'http://localhost:54330'
const CONTAINER = process.env.ARVKLART_TEST_DB || 'arvklart-test-db'
const SECRET = 'super-secret-jwt-token-with-at-least-32-characters'

const A = 'a0000000-0000-4000-8000-00000000000a'
const B = 'b0000000-0000-4000-8000-00000000000b'
const U = {
  aAdmin: ['a1000000-0000-4000-8000-000000000001', 'a.admin@sikkerhet.test'],
  aHeir: ['a2000000-0000-4000-8000-000000000002', 'a.arving@sikkerhet.test'],
  aRemoved: ['a3000000-0000-4000-8000-000000000003', 'a.fjernet@sikkerhet.test'],
  bAdmin: ['b1000000-0000-4000-8000-000000000001', 'b.admin@sikkerhet.test'],
  bHeir: ['b2000000-0000-4000-8000-000000000002', 'b.arving@sikkerhet.test'],
}
const ID = {
  aItem1: 'a0000001-0000-4000-8000-000000000001', aItem2: 'a0000001-0000-4000-8000-000000000002',
  bItem1: 'b0000001-0000-4000-8000-000000000001',
  aHeirRow: 'a0000002-0000-4000-8000-000000000001', aHeirRowRemoved: 'a0000002-0000-4000-8000-000000000002',
  aAdminHeirRow: 'a0000002-0000-4000-8000-000000000003', bHeirRow: 'b0000002-0000-4000-8000-000000000001',
  aDoc: 'a0000003-0000-4000-8000-000000000001', bDoc: 'b0000003-0000-4000-8000-000000000001',
  aTask: 'a0000004-0000-4000-8000-000000000001', aChore: 'a0000005-0000-4000-8000-000000000001',
  aCategory: 'a0000006-0000-4000-8000-000000000001', aComment: 'a0000007-0000-4000-8000-000000000001',
  aGift: 'a0000008-0000-4000-8000-000000000001', aItem3: 'a0000001-0000-4000-8000-000000000003',
  aClaim: 'a0000009-0000-4000-8000-000000000001',
}
const CODE_A = 'SIKKA1', CODE_B = 'SIKKB1'
const DOC_A = `documents/${A}/testament.pdf`, DOC_B = `documents/${B}/skifte.pdf`
const IMG_A = `${A}/stol.jpg`, IMG_B = `${B}/bord.jpg`

// ---------- hjelpere ----------
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const sign = (head, body, secret = SECRET) => crypto.createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url')
const jwt = (claims, { secret = SECRET, exp = 3600 } = {}) => {
  const head = b64({ alg: 'HS256', typ: 'JWT' }), body = b64({ ...claims, exp: Math.floor(Date.now() / 1000) + exp })
  return `${head}.${body}.${sign(head, body, secret)}`
}
const claimsFor = name => ({ sub: U[name][0], email: U[name][1], role: 'authenticated', app_metadata: { provider: 'email' } })
const as = name => name === 'anon'
  ? new PostgrestClient(API)
  : new PostgrestClient(API, { headers: { Authorization: `Bearer ${jwt(claimsFor(name))}` } })

// SQL som postgres (forbi RLS), til oppsett og kontroll
const psql = (input, { allowError = false } = {}) => {
  try {
    return execFileSync('docker', ['exec', '-i', CONTAINER, 'psql', '-U', 'postgres', '-tA', '-q', '-v', 'ON_ERROR_STOP=1'],
      { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).trim()
  } catch (e) {
    if (allowError) return { error: String(e.stderr || e.message) }
    throw new Error(String(e.stderr || e.message))
  }
}
// SQL som en bruker (rolle + JWT-claims, som PostgREST og Supabase Storage setter dem). Rulles alltid tilbake
// hvis det feiler; ellers lagres det, slik at et vellykket angrep faktisk synes i avtrykket.
const sqlAs = (name, stmt) => {
  const role = name === 'anon' ? 'anon' : 'authenticated'
  const claims = name === 'anon' ? { role: 'anon' } : claimsFor(name)
  const out = psql(`begin;
set local role ${role};
select set_config('request.jwt.claims', $j$${JSON.stringify(claims)}$j$, true) \\g /dev/null
${stmt};
commit;`, { allowError: true })
  return typeof out === 'string' ? { ok: true, out: out.split('\n').filter(Boolean).pop() ?? '' } : { ok: false, error: out.error }
}
const storageCount = (name, bucket, path) => sqlAs(name, `select count(*) from storage.objects where bucket_id = '${bucket}' and name = '${path}'`)
const storageDelete = (name, bucket, path) => sqlAs(name, `with d as (delete from storage.objects where bucket_id = '${bucket}' and name = '${path}' returning 1) select count(*) from d`)
const storageInsert = (name, bucket, path) => sqlAs(name, `insert into storage.objects (bucket_id, name, owner) values ('${bucket}', '${path}', auth.uid())`)
const storageRename = (name, bucket, from, to) => sqlAs(name, `with u as (update storage.objects set name = '${to}' where bucket_id = '${bucket}' and name = '${from}' returning 1) select count(*) from u`)

// Avtrykk av alt som hører til et bo: hver rad i hver tabell med bo-tilknytning, lagrede beregninger
// (fordelingsversjoner, svar, AI-vurderinger, verdier, logg) og Storage-objektene i boets mapper.
const fingerprint = estate => psql(`select md5(string_agg(r, '|' order by r)) from (
  select 'estates:' || to_jsonb(e)::text r from estates e where id = '${estate}'
  union all select 'members:' || to_jsonb(m)::text from estate_members m where estate_id = '${estate}'
  union all select 'heirs:' || to_jsonb(h)::text from heirs h where estate_id = '${estate}'
  union all select 'items:' || to_jsonb(i)::text from items i where estate_id = '${estate}'
  union all select 'interests:' || to_jsonb(x)::text from interests x join items i on i.id = x.item_id where i.estate_id = '${estate}'
  union all select 'passes:' || to_jsonb(x)::text from item_passes x join items i on i.id = x.item_id where i.estate_id = '${estate}'
  union all select 'comments:' || to_jsonb(x)::text from comments x join items i on i.id = x.item_id where i.estate_id = '${estate}'
  union all select 'documents:' || to_jsonb(d)::text from documents d where estate_id = '${estate}'
  union all select 'tasks:' || to_jsonb(t)::text from tasks t where estate_id = '${estate}'
  union all select 'chores:' || to_jsonb(c)::text from chores c where estate_id = '${estate}'
  union all select 'categories:' || to_jsonb(c)::text from categories c where estate_id = '${estate}'
  union all select 'events:' || to_jsonb(v)::text from estate_events v where estate_id = '${estate}'
  union all select 'goodwill:' || to_jsonb(g)::text from goodwill_log g where estate_id = '${estate}'
  union all select 'versions:' || to_jsonb(v)::text from distribution_versions v where estate_id = '${estate}'
  union all select 'responses:' || to_jsonb(r)::text from distribution_responses r join distribution_versions v on v.id = r.version_id where v.estate_id = '${estate}'
  union all select 'orders:' || to_jsonb(o)::text from estate_orders o where estate_id = '${estate}'
  union all select 'reps:' || to_jsonb(r)::text from heir_representatives r where estate_id = '${estate}'
  union all select 'gifts:' || to_jsonb(g)::text from prior_gifts g where estate_id = '${estate}'
  union all select 'claims:' || to_jsonb(c)::text from ownership_claims c where estate_id = '${estate}'
  union all select 'proxy:' || to_jsonb(r)::text from heir_responses r where estate_id = '${estate}'
  union all select 'storage:' || bucket_id || '/' || name || '/' || coalesce(owner::text, '') from storage.objects where name like '%${estate}%'
) s`)

const OUTSIDERS = ['bAdmin', 'bHeir', 'aRemoved', 'anon']
// Alle kall skal mislykkes eller ikke treffe noe; avtrykket av A skal være uendret etterpå
async function unchangedAfter(fn) {
  const before = fingerprint(A)
  await fn()
  assert.equal(fingerprint(A), before, 'bo A ble endret')
}
// Et PostgREST-svar som ikke ga tilgang: feil, eller ingen rader
const denied = (res, what) => assert.ok(res.error || (Array.isArray(res.data) ? res.data.length === 0 : res.data == null),
  `${what}: fikk ${JSON.stringify(res.data)?.slice(0, 200)}`)

// ---------- oppsett: to bo med alt som kan lekke ----------
before(async () => {
  const users = Object.values(U).map(([id, email]) => `('${id}', '${email}')`).join(',')
  psql(`
insert into auth.users (id, email) values ${users};
insert into profiles (user_id, display_name, email) select id, split_part(email, '@', 1), email from auth.users where email like '%@sikkerhet.test';
insert into estates (id, name, owner_id, invite_code) values
  ('${A}', 'Bo A (syntetisk)', '${U.aAdmin[0]}', '${CODE_A}'), ('${B}', 'Bo B (syntetisk)', '${U.bAdmin[0]}', '${CODE_B}');
insert into estate_members (estate_id, user_id, role) values
  ('${A}', '${U.aAdmin[0]}', 'admin'), ('${A}', '${U.aHeir[0]}', 'member'), ('${A}', '${U.aRemoved[0]}', 'member'),
  ('${B}', '${U.bAdmin[0]}', 'admin'), ('${B}', '${U.bHeir[0]}', 'member');
insert into heirs (id, estate_id, name, email, relationship, user_id) values
  ('${ID.aAdminHeirRow}', '${A}', 'Admin A', '${U.aAdmin[1]}', 'Barn', '${U.aAdmin[0]}'),
  ('${ID.aHeirRow}', '${A}', 'Arving A', '${U.aHeir[1]}', 'Barn', '${U.aHeir[0]}'),
  ('${ID.aHeirRowRemoved}', '${A}', 'Fjernet A', '${U.aRemoved[1]}', 'Barn', '${U.aRemoved[0]}'),
  ('${ID.bHeirRow}', '${B}', 'Arving B', '${U.bHeir[1]}', 'Barn', '${U.bHeir[0]}');
insert into categories (id, estate_id, label, emoji) values ('${ID.aCategory}', '${A}', 'Hemmelig kategori', 'x');
insert into items (id, estate_id, title, description, estimated_value, added_by, category_id, image_url, ai_analysis) values
  ('${ID.aItem1}', '${A}', 'Sølvbestikk A', 'Hemmelig beskrivelse', '25000', '${U.aAdmin[0]}', '${ID.aCategory}', 'https://x/storage/v1/object/public/item-images/${IMG_A}',
   '{"v":2,"ai":{"title":"Sølv"},"valuation":{"low":20000,"high":30000,"method":"model"}}'),
  ('${ID.aItem2}', '${A}', 'Lenestol A', null, '1500', '${U.aHeir[0]}', null, null, null),
  ('${ID.aItem3}', '${A}', 'Klokke A', null, null, '${U.aAdmin[0]}', null, null, null),
  ('${ID.bItem1}', '${B}', 'Bord B', null, '900', '${U.bAdmin[0]}', null, 'https://x/storage/v1/object/public/item-images/${IMG_B}', null);
insert into interests (item_id, user_id, reason) values
  ('${ID.aItem1}', '${U.aHeir[0]}', 'Privat begrunnelse'), ('${ID.aItem1}', '${U.aRemoved[0]}', 'Fjernet ønsker også'),
  ('${ID.bItem1}', '${U.bHeir[0]}', null);
insert into item_passes (item_id, user_id) values ('${ID.aItem2}', '${U.aAdmin[0]}');
insert into comments (id, item_id, user_id, content) values ('${ID.aComment}', '${ID.aItem1}', '${U.aHeir[0]}', 'Privat kommentar');
insert into documents (id, estate_id, name, file_url, file_path, uploaded_by) values
  ('${ID.aDoc}', '${A}', 'testament.pdf', 'x', '${DOC_A}', '${U.aAdmin[0]}'),
  ('${ID.bDoc}', '${B}', 'skifte.pdf', 'x', '${DOC_B}', '${U.bAdmin[0]}');
insert into estate_orders (user_id, estate_name, status, amount, currency, stripe_session_id, estate_id, completed_at)
  values ('${U.aAdmin[0]}', 'Bo A (syntetisk)', 'completed', 199000, 'nok', 'cs_test_sikkerhet_a', '${A}', now());
insert into tasks (id, estate_id, title, added_by) values ('${ID.aTask}', '${A}', 'Si opp strøm', '${U.aAdmin[0]}');
insert into chores (id, estate_id, title, added_by) values ('${ID.aChore}', '${A}', 'Tøm loftet', '${U.aAdmin[0]}');
-- Registrert av medlemmet som senere fjernes (tidligere gaver, 20261222120000)
insert into prior_gifts (id, estate_id, heir_id, description, given_year, value_then, advance, created_by) values
  ('${ID.aGift}', '${A}', '${ID.aHeirRow}', 'Hemmelig gave', 2018, 50000, 'oral', '${U.aRemoved[0]}');
-- Krav på eierskap (20261223120000), meldt av medlemmet som senere fjernes
insert into ownership_claims (id, estate_id, item_id, claimant_heir_id, reason, created_by) values
  ('${ID.aClaim}', '${A}', '${ID.aItem3}', '${ID.aHeirRow}', 'Hemmelig krav', '${U.aRemoved[0]}');
update items set ownership_status = 'disputed' where id = '${ID.aItem3}';
-- Svar registrert for personen som ikke er med i boet (20261225120000)
insert into heir_responses (estate_id, item_id, heir_id, response, reason, registered_by) values
  ('${A}', '${ID.aItem2}', '${ID.aHeirRowRemoved}', 'want', 'Hemmelig begrunnelse', '${U.aAdmin[0]}');
insert into storage.objects (bucket_id, name, owner) values
  ('estate-docs', '${DOC_A}', '${U.aAdmin[0]}'), ('estate-docs', '${DOC_B}', '${U.bAdmin[0]}'),
  ('item-images', '${IMG_A}', '${U.aAdmin[0]}'), ('item-images', '${IMG_B}', '${U.bAdmin[0]}');
`)
  // Lagrede beregninger i A, laget gjennom appens egne RPC-er mens det fjernede medlemmet fortsatt var med
  const admin = as('aAdmin')
  const set = await admin.rpc('set_agreed_values', { p_estate: A, p_values: [{ item_id: ID.aItem1, value: 24000, source: 'manual' }] })
  assert.equal(set.error, null, set.error?.message)
  const prop = await admin.rpc('propose_distribution', { p_estate: A })
  assert.equal(prop.error, null, prop.error?.message)
  ID.aVersion = prop.data.id
  const resp = await as('aHeir').rpc('respond_distribution', { p_version: ID.aVersion, p_heir: ID.aHeirRow, p_decision: 'approve' })
  assert.equal(resp.error, null, resp.error?.message)
  // Medlemmet fjernes slik appen gjør det (AdminPage → remove_estate_member)
  const rm = await admin.rpc('remove_estate_member', { p_estate_id: A, p_user_id: U.aRemoved[0] })
  assert.equal(rm.error, null, rm.error?.message)
})

// ---------- kontroll: oppsettet gir faktisk tilgang til de rette ----------
test('kontroll: administrator og arving i A ser bo A (ellers beviser de andre testene ingenting)', async () => {
  for (const name of ['aAdmin', 'aHeir']) {
    const db = as(name)
    assert.equal((await db.from('estates').select('id').eq('id', A)).data.length, 1)
    assert.equal((await db.from('items').select('id').eq('estate_id', A)).data.length, 3)
    assert.equal((await db.from('documents').select('id').eq('estate_id', A)).data.length, 1)
    assert.equal((await db.from('distribution_versions').select('id').eq('estate_id', A)).data.length, 1)
    assert.ok((await db.from('estate_events').select('id').eq('estate_id', A)).data.length > 0)
    assert.equal(storageCount(name, 'estate-docs', DOC_A).out, '1')
    assert.equal(storageCount(name, 'item-images', IMG_A).out, '1')
  }
  assert.equal((await as('bHeir').from('items').select('id').eq('estate_id', B)).data.length, 1)
  assert.equal(psql(`select count(*) from estate_members where estate_id = '${A}' and user_id = '${U.aRemoved[0]}'`), '0', 'medlemmet ble ikke fjernet')
  assert.equal(psql(`select count(*) from interests where user_id = '${U.aRemoved[0]}'`), '0', 'ønsket til det fjernede medlemmet består')
})

// ---------- lesing ----------
const READS = [
  ['estates', q => q.eq('id', A)], ['estate_members', q => q.eq('estate_id', A)], ['heirs', q => q.eq('estate_id', A)],
  ['items', q => q.eq('estate_id', A)], ['interests', q => q.in('item_id', [ID.aItem1, ID.aItem2])],
  ['item_passes', q => q.in('item_id', [ID.aItem1, ID.aItem2])], ['comments', q => q.eq('item_id', ID.aItem1)],
  ['documents', q => q.eq('estate_id', A)], ['tasks', q => q.eq('estate_id', A)], ['chores', q => q.eq('estate_id', A)],
  ['categories', q => q.eq('estate_id', A)], ['estate_events', q => q.eq('estate_id', A)], ['goodwill_log', q => q.eq('estate_id', A)],
  ['distribution_versions', q => q.eq('estate_id', A)], ['distribution_responses', q => q.eq('version_id', ID.aVersion)],
  ['heir_representatives', q => q.eq('estate_id', A)], ['estate_orders', q => q.eq('estate_id', A)],
  ['prior_gifts', q => q.eq('estate_id', A)], ['ownership_claims', q => q.eq('estate_id', A)],
  ['heir_responses', q => q.eq('estate_id', A)],
  ['profiles', q => q.in('user_id', [U.aAdmin[0], U.aHeir[0]])],
]
for (const who of OUTSIDERS) {
  test(`lesing: ${who} ser ingenting fra bo A i noen tabell, med eller uten filter`, async () => {
    const db = as(who)
    for (const [table, filter] of READS) {
      denied(await filter(db.from(table).select('*')), `${who} leste ${table} (filter)`)
      const all = await db.from(table).select('*')
      if (!all.error) {
        const leak = JSON.stringify(all.data).match(new RegExp(`${A}|cs_test_sikkerhet|${ID.aItem1}|${ID.aItem2}|${U.aAdmin[0]}|${U.aHeir[0]}|Hemmelig|Privat|testament`))
        assert.equal(leak, null, `${who} leste ${table} uten filter: ${leak}`)
      }
    }
    // Innebygde koblinger (PostgREST embedding) fra egne rader skal heller ikke nå inn i A
    const embed = await db.from('items').select('id, estates(id, name), interests(user_id, reason), comments(content)')
    if (!embed.error) assert.doesNotMatch(JSON.stringify(embed.data), /Bo A|Privat|Hemmelig/)
    // Ingen tabell uten policy skal kunne leses: AI-forbruket (ai_usage) og founder-tabellene
    for (const table of ['ai_usage', 'founders', 'founder_audit_log', 'cleanup_runs']) denied(await db.from(table).select('*'), `${who} leste ${table}`)
  })
}

test('lagrede beregninger: fordelingsversjon, svar, AI-vurdering og fordelingsverdi i A er stengt for andre', async () => {
  for (const who of OUTSIDERS) {
    const db = as(who)
    const st = await db.rpc('distribution_status', { p_version: ID.aVersion })
    assert.ok(st.error || st.data == null, `${who} fikk distribution_status for A: ${JSON.stringify(st.data)?.slice(0, 200)}`)
    const items = await db.from('items').select('ai_analysis, agreed_value, estimated_value, value_suggestions').eq('id', ID.aItem1)
    denied(items, `${who} leste AI-vurdering og verdier i A`)
    denied(await db.from('distribution_versions').select('snapshot').eq('id', ID.aVersion), `${who} leste øyeblikksbildet`)
  }
  // Det fjernede medlemmet var med da forslaget ble laget og står i det, men skal ikke kunne svare etterpå
  const r = await as('aRemoved').rpc('respond_distribution', { p_version: ID.aVersion, p_heir: ID.aHeirRowRemoved, p_decision: 'approve' })
  assert.ok(r.error, 'det fjernede medlemmet kunne godkjenne fordelingen i A')
  assert.equal(psql(`select count(*) from distribution_responses where heir_id = '${ID.aHeirRowRemoved}'`), '0')
})

// ---------- skriving gjennom API-et ----------
for (const who of OUTSIDERS) {
  test(`skriving: ${who} kan ikke opprette, endre eller slette noe i bo A`, async () => {
    const db = as(who)
    const uid = who === 'anon' ? null : U[who][0]
    await unchangedAfter(async () => {
      await db.from('items').insert({ estate_id: A, title: 'Innbrudd', added_by: uid })
      await db.from('interests').insert({ item_id: ID.aItem2, user_id: uid })
      await db.from('item_passes').insert({ item_id: ID.aItem1, user_id: uid })
      await db.from('comments').insert({ item_id: ID.aItem1, user_id: uid, content: 'x' })
      await db.from('documents').insert({ estate_id: A, name: 'x', file_url: 'x', file_path: `documents/${A}/x.pdf`, uploaded_by: uid })
      await db.from('tasks').insert({ estate_id: A, title: 'x' })
      await db.from('chores').insert({ estate_id: A, title: 'x' })
      await db.from('categories').insert({ estate_id: A, label: 'x', emoji: 'x' })
      await db.from('heirs').insert({ estate_id: A, name: 'x', email: 'x@x.no' })
      await db.from('estate_members').insert({ estate_id: A, user_id: uid, role: 'admin' })
      // Betaling (20261130): bare service role skriver ordrer; en «betalt» ordre fra klienten gir ikke bo
      await db.from('estate_orders').insert({ user_id: uid, estate_name: 'x', status: 'completed', amount: 1, currency: 'nok', estate_id: A })
      await db.from('estate_orders').update({ status: 'failed', estate_id: null }).eq('estate_id', A)
      await db.from('feedback').insert({ estate_id: A, user_id: U.aHeir[0], content: 'x' })
      await db.from('prior_gifts').insert({ estate_id: A, heir_id: ID.aHeirRow, description: 'x', created_by: uid })
      await db.from('prior_gifts').update({ value_then: 1 }).eq('estate_id', A)
      await db.from('ownership_claims').insert({ estate_id: A, item_id: ID.aItem1, claimant_name: 'x', reason: 'x', created_by: uid })
      await db.from('ownership_claims').update({ status: 'accepted' }).eq('estate_id', A)
      await db.from('heir_responses').insert({ estate_id: A, item_id: ID.aItem1, heir_id: ID.aHeirRowRemoved, response: 'pass' })
      await db.from('heir_responses').update({ response: 'pass' }).eq('estate_id', A)
      await db.from('items').update({ ownership_status: null }).eq('id', ID.aItem3)

      await db.from('estates').update({ name: 'Overtatt', invite_code: 'HACKED' }).eq('id', A)
      await db.from('items').update({ title: 'Endret', description: 'x', image_url: 'x' }).eq('estate_id', A)
      await db.from('items').update({ estate_id: B }).eq('id', ID.aItem1)
      await db.from('heirs').update({ email: who === 'anon' ? 'x@x.no' : U[who][1], percentage: 100 }).eq('estate_id', A)
      await db.from('documents').update({ file_path: 'x', uploaded_by: uid }).eq('estate_id', A)
      await db.from('tasks').update({ title: 'x', completed: true }).eq('estate_id', A)
      await db.from('chores').update({ completed: true }).eq('estate_id', A)
      await db.from('interests').update({ reason: 'x' }).eq('item_id', ID.aItem1)
      await db.from('estate_members').update({ role: 'admin' }).eq('estate_id', A)
      await db.from('profiles').update({ display_name: 'x' }).eq('user_id', U.aAdmin[0])

      for (const t of ['items', 'documents', 'tasks', 'chores', 'categories', 'heirs', 'estate_members', 'estate_events', 'distribution_versions', 'prior_gifts', 'ownership_claims', 'heir_responses'])
        await db.from(t).delete().eq('estate_id', A)
      await db.from('estates').delete().eq('id', A)
      await db.from('comments').delete().eq('item_id', ID.aItem1)
      await db.from('interests').delete().eq('item_id', ID.aItem1)
      await db.from('distribution_responses').delete().eq('version_id', ID.aVersion)
    })
  })

  test(`RPC: ${who} kan ikke bruke noen av appens funksjoner mot bo A`, async () => {
    const db = as(who)
    await unchangedAfter(async () => {
      const calls = [
        ['remove_estate_member', { p_estate_id: A, p_user_id: U.aHeir[0] }],
        ['assign_items', { p_estate: A, p_assignments: [{ item_id: ID.aItem1, heir_id: ID.aHeirRow }], p_method: 'manual' }],
        ['set_agreed_values', { p_estate: A, p_values: [{ item_id: ID.aItem1, value: 1, source: 'manual' }] }],
        ['set_dispositions', { p_estate: A, p_values: [{ item_id: ID.aItem2, disposition: 'discard' }] }],
        ['propose_distribution', { p_estate: A }],
        ['confirm_shares', { p_estate: A, p_confirmed: true }],
        ['respond_distribution', { p_version: ID.aVersion, p_heir: ID.aAdminHeirRow, p_decision: 'reject', p_reason: 'x' }],
        ['draw_lot', { p_item: ID.aItem1 }],
        ['unassign_item', { p_item: ID.aItem1 }],
        ['vote_item_value', { p_item: ID.aItem1, p_vote: 'suggest', p_value: 1 }],
        ['confirm_assignment_recipient', { p_item: ID.aItem1, p_heir: ID.aHeirRow }],
        ['set_must_approve', { p_heir: ID.aHeirRow, p_value: false, p_reason: 'x' }],
        ['set_receives_items', { p_heir: ID.aHeirRow, p_value: false }],
        ['confirm_decider_removal', { p_heir: ID.aHeirRow }],
        ['add_representative', { p_heir: ID.aHeirRow, p_user: who === 'anon' ? U.bHeir[0] : U[who][0], p_kind: 'fullmakt', p_basis: 'x' }],
        ['complete_chore', { p_chore_id: ID.aChore }],
        ['founder_set_plan', { p_user_id: U.aAdmin[0], p_plan: 'pro' }],
        ['founder_add_founder', { p_email: who === 'anon' ? 'x@x.no' : U[who][1] }],
        ['restore_member_access', { p_heir: ID.aHeirRowRemoved }],
        ['save_prior_gift', { p_estate: A, p_gift: null, p_heir: ID.aHeirRow, p_description: 'Innbrudd' }],
        ['save_prior_gift', { p_estate: null, p_gift: ID.aGift, p_heir: ID.aHeirRow, p_description: 'Endret' }],
        ['delete_prior_gift', { p_gift: ID.aGift }],
        ['add_ownership_claim', { p_item: ID.aItem1, p_heir: null, p_name: 'Innbrudd', p_reason: 'x' }],
        ['propose_claim_outcome', { p_claim: ID.aClaim, p_outcome: 'rejected', p_note: null }],
        ['confirm_claim_outcome', { p_claim: ID.aClaim }],
        ['withdraw_ownership_claim', { p_claim: ID.aClaim }],
        ['set_heir_response', { p_item: ID.aItem2, p_heir: ID.aHeirRowRemoved, p_response: 'pass', p_reason: null }],
        ['set_heir_response', { p_item: ID.aItem2, p_heir: ID.aHeirRowRemoved, p_response: null, p_reason: null }],
      ]
      for (const [fn, args] of calls) {
        const r = await db.rpc(fn, args)
        assert.ok(r.error, `${who} fikk kalle ${fn} mot A: ${JSON.stringify(r.data)?.slice(0, 200)}`)
      }
      const fd = await db.rpc('founder_dashboard')
      assert.ok(fd.error || fd.data == null, `${who} fikk founder_dashboard`)
    })
  })
}

// ---------- arvingen i eget bo: ingen administratorhandlinger ----------
test('arving i A kan ikke gjøre administratorhandlinger i A', async () => {
  const db = as('aHeir')
  await unchangedAfter(async () => {
    await db.from('heirs').insert({ estate_id: A, name: 'x', email: 'x@x.no' })
    await db.from('heirs').update({ percentage: 100 }).eq('estate_id', A)
    await db.from('estates').update({ name: 'x', invite_code: 'X' }).eq('id', A)
    await db.from('estate_members').update({ role: 'admin' }).eq('user_id', U.aHeir[0])
    await db.from('estate_members').insert({ estate_id: A, user_id: U.aHeir[0], role: 'admin' })
    await db.from('items').delete().eq('id', ID.aItem1) // lagt inn av administrator
    await db.from('items').update({ estimated_value: '1', ai_analysis: null, marked_for_disposal: true }).eq('id', ID.aItem1)
    await db.from('tasks').delete().eq('estate_id', A)
    await db.from('categories').delete().eq('estate_id', A)
    for (const [fn, args] of [
      ['remove_estate_member', { p_estate_id: A, p_user_id: U.aAdmin[0] }],
      ['assign_items', { p_estate: A, p_assignments: [{ item_id: ID.aItem1, heir_id: ID.aHeirRow }], p_method: 'manual' }],
      ['set_agreed_values', { p_estate: A, p_values: [{ item_id: ID.aItem1, value: 1, source: 'manual' }] }],
      ['set_dispositions', { p_estate: A, p_values: [{ item_id: ID.aItem2, disposition: 'discard' }] }],
      ['confirm_shares', { p_estate: A, p_confirmed: true }],
      ['set_receives_items', { p_heir: ID.aAdminHeirRow, p_value: false }],
      ['restore_member_access', { p_heir: ID.aHeirRowRemoved }],
      ['respond_distribution', { p_version: ID.aVersion, p_heir: ID.aAdminHeirRow, p_decision: 'reject', p_reason: 'x' }],
      // Arvingen er ikke representant for personen utenfor boet, og kan ikke svare for eller fjerne svaret hens
      ['set_heir_response', { p_item: ID.aItem2, p_heir: ID.aHeirRowRemoved, p_response: 'pass', p_reason: null }],
      ['set_heir_response', { p_item: ID.aItem2, p_heir: ID.aHeirRowRemoved, p_response: null, p_reason: null }],
    ]) {
      const r = await db.rpc(fn, args)
      assert.ok(r.error, `arvingen fikk kalle ${fn}`)
    }
    // Storage: arvingen kan ikke slette administratorens filer
    assert.equal(storageDelete('aHeir', 'estate-docs', DOC_A).out ?? '0', '0')
    assert.equal(storageDelete('aHeir', 'item-images', IMG_A).out ?? '0', '0')
  })
})

// ---------- Storage ----------
test('Storage: bøttene er private (ellers gir en direkte URL filen uten tilgangskontroll)', () => {
  assert.equal(psql(`select string_agg(id, ',') from storage.buckets where public`), '')
})

for (const who of OUTSIDERS) {
  test(`Storage: ${who} kan ikke laste ned, signere, laste opp, flytte eller slette filer i bo A`, () => {
    const before = fingerprint(A)
    for (const [bucket, path] of [['estate-docs', DOC_A], ['item-images', IMG_A]]) {
      const c = storageCount(who, bucket, path)
      assert.ok(!c.ok || c.out === '0', `${who} kan lese ${bucket}/${path}`)
      const list = sqlAs(who, `select count(*) from storage.objects where name like '%${A}%'`)
      assert.ok(!list.ok || list.out === '0', `${who} kan liste ${bucket} i A`)
      const d = storageDelete(who, bucket, path)
      assert.ok(!d.ok || d.out === '0', `${who} slettet ${bucket}/${path}`)
      const mv = storageRename(who, bucket, path, path.replace(A, B))
      assert.ok(!mv.ok || mv.out === '0', `${who} flyttet ${bucket}/${path}`)
    }
    assert.equal(storageInsert(who, 'estate-docs', `documents/${A}/innbrudd.pdf`).ok, false, `${who} lastet opp dokument i A`)
    assert.equal(storageInsert(who, 'item-images', `${A}/innbrudd.jpg`).ok, false, `${who} lastet opp bilde i A`)
    // Stier som prøver å lure mappeoppslaget (ekstra skråstrek, bo-id som filnavn, feil toppmappe)
    for (const p of [`documents//${A}/x.pdf`, `documents/${A}`, `${A}/x.pdf`, `x/documents/${A}/x.pdf`])
      assert.equal(storageInsert(who, 'estate-docs', p).ok, false, `${who} lastet opp ${p}`)
    assert.equal(fingerprint(A), before, 'bo A ble endret')
  })
}

// Før 20261202120000 var documents.file_path fri tekst, og estate_docs_delete godtok enhver documents-rad med samme
// sti lastet opp av brukeren; bare select-policyen stoppet sletting på tvers av bo. Nå er raden bundet til sitt bo,
// og slettereglen krever medlemskap i mappens bo. Testen holder fast på begge deler.
test('Storage: medlem av B kan ikke slette dokumentfilen i A via en egen documents-rad med As sti', async () => {
  const before = fingerprint(A)
  try {
    for (const who of ['bAdmin', 'bHeir']) {
      // a) ny rad i eget bo med As sti
      await as(who).from('documents').insert({ estate_id: B, name: 'x', file_url: 'x', file_path: DOC_A, uploaded_by: U[who][0] })
      // b) eller endre stien på en eksisterende rad i eget bo
      await as(who).from('documents').update({ file_path: DOC_A, uploaded_by: U[who][0] }).eq('id', ID.bDoc)
      const d = storageDelete(who, 'estate-docs', DOC_A)
      assert.ok(!d.ok || d.out === '0', `${who} slettet ${DOC_A} i bo A`)
    }
    assert.equal(fingerprint(A), before)
  } finally {
    psql(`delete from documents where estate_id = '${B}' and id <> '${ID.bDoc}';
update documents set file_path = '${DOC_B}', uploaded_by = '${U.bAdmin[0]}' where id = '${ID.bDoc}';
insert into storage.objects (bucket_id, name, owner) select 'estate-docs', '${DOC_A}', '${U.aAdmin[0]}'
  where not exists (select 1 from storage.objects where bucket_id = 'estate-docs' and name = '${DOC_A}');`)
  }
})

// S1 (rettet i 20261202120000): før kunne ethvert medlem endre alle kolonnene på andres dokumentrad, også
// uploaded_by og file_path, gjøre seg til opplaster og slette fila. Nå kan klienten bare endre mappen.
test('S1: arving i A kan ikke overta administratorens dokument og slette fila, men kan flytte det til en annen mappe', async () => {
  try {
    await unchangedAfter(async () => {
      for (const change of [{ uploaded_by: U.aHeir[0] }, { file_path: `documents/${A}/annen.pdf` }, { estate_id: B }, { name: 'x' }, { file_url: 'x' }]) {
        const r = await as('aHeir').from('documents').update(change).eq('id', ID.aDoc).select('id')
        assert.equal(r.error?.code, '42501', `arvingen endret ${Object.keys(change)}`)
      }
      const d = storageDelete('aHeir', 'estate-docs', DOC_A)
      assert.ok(!d.ok || d.out === '0', 'arvingen slettet administratorens fil')
    })
    const moved = await as('aHeir').from('documents').update({ folder: 'testament' }).eq('id', ID.aDoc).select('folder')
    assert.equal(moved.error, null, moved.error?.message)
    assert.equal(moved.data[0].folder, 'testament')
  } finally {
    psql(`update documents set uploaded_by = '${U.aAdmin[0]}', file_path = '${DOC_A}', folder = null where id = '${ID.aDoc}';
insert into storage.objects (bucket_id, name, owner) select 'estate-docs', '${DOC_A}', '${U.aAdmin[0]}'
  where not exists (select 1 from storage.objects where bucket_id = 'estate-docs' and name = '${DOC_A}');`)
  }
})

test('S1: en ny dokumentrad må peke inn i sitt eget bo', async () => {
  const before = fingerprint(B)
  for (const path of [DOC_A, `documents/${B}`, `annet/${B}/x.pdf`, `documents//${B}/x.pdf`]) {
    const r = await as('bHeir').from('documents').insert({ estate_id: B, name: 'x', file_url: path, file_path: path, uploaded_by: U.bHeir[0] }).select('id')
    assert.ok(r.error, `arvingen i B fikk lagre dokumentraden ${path}`)
  }
  assert.equal(fingerprint(B), before)
})

test('S1: appens vanlige dokumentflyt virker: laste opp, legge inn rad, slette egen fil; admin sletter andres', async () => {
  const path = `documents/${B}/${Date.now()}-kvittering.pdf`
  try {
    assert.equal(storageInsert('bHeir', 'estate-docs', path).ok, true, 'opplasting')
    const row = await as('bHeir').from('documents').insert({ estate_id: B, name: 'kvittering.pdf', file_url: path, file_path: path, folder: 'other', uploaded_by: U.bHeir[0] }).select('id')
    assert.equal(row.error, null, row.error?.message)
    assert.equal(storageDelete('bHeir', 'estate-docs', path).out, '1', 'opplasteren kunne ikke slette sin egen fil')
    assert.equal(storageInsert('bHeir', 'estate-docs', path).ok, true)
    assert.equal(storageDelete('bAdmin', 'estate-docs', path).out, '1', 'administrator kunne ikke slette fila')
  } finally {
    psql(`delete from documents where file_path = '${path}'; delete from storage.objects where name = '${path}';`)
  }
})

// ---------- invitasjon og fjernet medlem ----------
test('invitasjon: koden alene gir ikke tilgang; bare den som står som arving med e-posten, kommer inn', async () => {
  await unchangedAfter(async () => {
    for (const who of ['bAdmin', 'bHeir']) {
      const r = await as(who).rpc('join_estate', { p_code: CODE_A })
      assert.match(r.error?.message || '', /not_invited/, `${who} kom inn i A med koden`)
    }
    assert.match((await as('anon').rpc('join_estate', { p_code: CODE_A })).error?.message || '', /permission denied|not_authenticated/)
    assert.match((await as('bHeir').rpc('join_estate', { p_code: 'FINNES-IKKE' })).error?.message || '', /invalid_code/)
  })
  // En JWT med e-posten til en arving i A, men signert med feil nøkkel, avvises før databasen
  const forged = new PostgrestClient(API, { headers: { Authorization: `Bearer ${jwt({ ...claimsFor('aHeir'), sub: U.bHeir[0] }, { secret: 'feil-nøkkel-feil-nøkkel-feil-nøkkel-123' })}` } })
  assert.ok((await forged.rpc('join_estate', { p_code: CODE_A })).error, 'forfalsket JWT ble godtatt')
  const expired = new PostgrestClient(API, { headers: { Authorization: `Bearer ${jwt(claimsFor('aHeir'), { exp: -60 })}` } })
  denied(await expired.from('items').select('id').eq('estate_id', A), 'utløpt JWT')
  const forgedRole = new PostgrestClient(API, { headers: { Authorization: `Bearer ${jwt({ role: 'service_role' }, { secret: 'feil-nøkkel-feil-nøkkel-feil-nøkkel-123' })}` } })
  denied(await forgedRole.from('items').select('id').eq('estate_id', A), 'forfalsket service_role')
})

test('fjernet medlem: mister tilgang til alt i A, også filer og det som ble laget mens hen var med', async () => {
  const db = as('aRemoved')
  denied(await db.from('estates').select('id').eq('id', A), 'boet')
  denied(await db.from('items').select('id').eq('estate_id', A), 'gjenstandene')
  denied(await db.from('distribution_versions').select('id').eq('estate_id', A), 'forslaget')
  denied(await db.from('estate_events').select('id').eq('estate_id', A), 'historikken')
  denied(await db.from('heirs').select('id').eq('estate_id', A), 'arvelisten (selv om egen arving-rad fortsatt er koblet)')
  denied(await db.from('profiles').select('user_id').eq('user_id', U.aAdmin[0]), 'administratorens profil')
  assert.equal(storageCount('aRemoved', 'estate-docs', DOC_A).out, '0')
  assert.equal(storageCount('aRemoved', 'item-images', IMG_A).out, '0')
})

// S2 (rettet i 20261202120000): før slapp join_estate det fjernede medlemmet rett inn igjen, fordi personen
// fortsatt sto på arvelisten med e-posten. Nå er personen merket (heirs.access_removed_at) til administrator gir
// tilgangen tilbake.
test('S2: fjernet medlem kan ikke bli med igjen, verken med kontoen eller med en ny konto på samme e-post', async () => {
  await unchangedAfter(async () => {
    const r = await as('aRemoved').rpc('join_estate', { p_code: CODE_A })
    assert.match(r.error?.message || '', /access_removed/, 'det fjernede medlemmet kom inn igjen i A')
    // Ny konto (ny id) med samme e-post, f.eks. etter at kontoen er slettet og opprettet på nytt
    const fresh = new PostgrestClient(API, { headers: { Authorization: `Bearer ${jwt({ ...claimsFor('aRemoved'), sub: crypto.randomUUID() })}` } })
    assert.match((await fresh.rpc('join_estate', { p_code: CODE_A })).error?.message || '', /access_removed/)
  })
  assert.notEqual(psql(`select access_removed_at from heirs where id = '${ID.aHeirRowRemoved}'`), '', 'personen ble ikke merket')
  assert.equal(psql(`select access_removed_by from heirs where id = '${ID.aHeirRowRemoved}'`), U.aAdmin[0])
  assert.equal(psql(`select count(*) from estate_events where estate_id = '${A}' and kind = 'member_removed' and data->>'user_id' = '${U.aRemoved[0]}'`), '1', 'fjerningen ble ikke logget')
  // Merket nullstiller ikke bekreftede andeler og gjør ikke fordelingsforslaget utdatert (bare tilgang, ikke innhold)
  assert.equal(psql(`select count(*) from estate_events where estate_id = '${A}' and kind in ('shares_unconfirmed', 'heir_changed')`), '0')
  // Merket kan ikke settes eller fjernes direkte, heller ikke av administrator
  for (const who of ['aAdmin', 'aHeir']) {
    const r = await as(who).from('heirs').update({ access_removed_at: null }).eq('id', ID.aHeirRowRemoved).select('id')
    assert.equal(r.error?.code, '42501', `${who} endret merket direkte`)
  }
})

test('S2: bare administrator i boet kan gi tilgangen tilbake; da kan personen bli med igjen via invitasjonen', async () => {
  try {
    await unchangedAfter(async () => {
      for (const who of ['aHeir', 'aRemoved', 'bAdmin', 'bHeir', 'anon']) {
        const r = await as(who).rpc('restore_member_access', { p_heir: ID.aHeirRowRemoved })
        assert.ok(r.error, `${who} ga tilgangen tilbake`)
      }
    })
    const ok = await as('aAdmin').rpc('restore_member_access', { p_heir: ID.aHeirRowRemoved })
    assert.equal(ok.error, null, ok.error?.message)
    assert.equal(psql(`select count(*) from estate_events where estate_id = '${A}' and kind = 'member_access_restored'`), '1')
    const back = await as('aRemoved').rpc('join_estate', { p_code: CODE_A })
    assert.equal(back.error, null, back.error?.message)
    assert.equal((await as('aRemoved').from('items').select('id').eq('estate_id', A)).data.length, 3)
  } finally {
    // Tilbake til utgangspunktet: fjernet og merket, slik de andre testene forventer
    const rm = await as('aAdmin').rpc('remove_estate_member', { p_estate_id: A, p_user_id: U.aRemoved[0] })
    assert.equal(rm.error, null, rm.error?.message)
  }
  assert.match((await as('aRemoved').rpc('join_estate', { p_code: CODE_A })).error?.message || '', /access_removed/)
})

test('bo B er like stengt for A (symmetri)', async () => {
  for (const who of ['aAdmin', 'aHeir', 'aRemoved']) {
    const db = as(who)
    denied(await db.from('estates').select('id').eq('id', B), `${who} → estates B`)
    denied(await db.from('items').select('id').eq('estate_id', B), `${who} → items B`)
    denied(await db.from('documents').select('id').eq('estate_id', B), `${who} → documents B`)
    assert.equal(storageCount(who, 'estate-docs', DOC_B).out, '0')
    assert.equal(storageCount(who, 'item-images', IMG_B).out, '0')
  }
})
