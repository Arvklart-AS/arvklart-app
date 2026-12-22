// Lager kjøreskript for migreringer som skal kjøres for hånd i produksjonen (SQL Editor).
// Hvert skript er én transaksjon: det sjekker at forrige migrering er registrert, kjører migreringsfila
// uendret, kontrollerer «Etter»-punktene fra supabase/APPLIED.md og registrerer migreringen i
// supabase_migrations.schema_migrations. Feiler en kontroll, rulles alt tilbake og ingenting er endret.
//
//   node scripts/kjoreskript.mjs            skriver supabase/kjoring/2026-12/
//   node scripts/kjoreskript.mjs --sjekk    feiler hvis filene ikke stemmer med migreringene (npm test)
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
export const OUT = join(ROOT, 'supabase', 'kjoring', '2026-12')

// Siste migrering i produksjonen før denne kjøringen (lest 22.12.2026)
const BASE = '20261130120100'

// Rekkefølgen og kontrollene etter hver migrering. Hver kontroll er et SQL-uttrykk som skal være true.
export const STEPS = [
  { file: '20261202120000_member_removal_and_documents', checks: [
    ["klienten kan ikke endre uploaded_by på dokumenter", "not has_column_privilege('authenticated', 'public.documents', 'uploaded_by', 'UPDATE')"],
    ['restore_member_access kan kalles av innloggede', "has_function_privilege('authenticated', 'public.restore_member_access(uuid)', 'EXECUTE')"],
    ['restore_member_access kan ikke kalles av anon', "not has_function_privilege('anon', 'public.restore_member_access(uuid)', 'EXECUTE')"],
  ] },
  { file: '20261220120000_fordeling_sperrer', checks: [
    ['estate_heirs_without_account virker', "(select count(*) from (select public.estate_heirs_without_account(id) from public.estates limit 1) s) >= 0"],
    ['estate_heirs_without_account er intern', "not has_function_privilege('authenticated', 'public.estate_heirs_without_account(uuid)', 'EXECUTE')"],
  ] },
  { file: '20261221120000_testamenterte_gjenstander', checks: [
    ['set_bequest kan kalles av innloggede', "has_function_privilege('authenticated', 'public.set_bequest(uuid, uuid, text, text)', 'EXECUTE')"],
    ['bequest_name er beskyttet', "not has_column_privilege('authenticated', 'public.items', 'bequest_name', 'UPDATE')"],
  ] },
  { file: '20261222120000_tidligere_gaver', checks: [
    ['save_prior_gift kan kalles av innloggede', "has_function_privilege('authenticated', 'public.save_prior_gift(uuid, uuid, uuid, text, integer, numeric, text, text)', 'EXECUTE')"],
    ['prior_gifts kan ikke skrives direkte', "not has_table_privilege('authenticated', 'public.prior_gifts', 'INSERT')"],
  ] },
  { file: '20261223120000_omstridt_eierskap', checks: [
    ['add_ownership_claim kan kalles av innloggede', "has_function_privilege('authenticated', 'public.add_ownership_claim(uuid, uuid, text, text)', 'EXECUTE')"],
    ['ownership_claims kan ikke skrives direkte', "not has_table_privilege('authenticated', 'public.ownership_claims', 'INSERT')"],
    ['ownership_status er beskyttet', "(select count(*) from public.protected_columns where table_name = 'items' and column_name = 'ownership_status') = 1"],
  ] },
  { file: '20261224120000_ektefellens_rett', checks: [
    ['add_spouse_claim kan kalles av innloggede', "has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE')"],
  ] },
  { file: '20261225120000_svar_for_andre', checks: [
    ['set_heir_response kan kalles av innloggede', "has_function_privilege('authenticated', 'public.set_heir_response(uuid, uuid, text, text)', 'EXECUTE')"],
    ['heir_responses kan ikke skrives direkte', "not has_table_privilege('authenticated', 'public.heir_responses', 'INSERT')"],
    ['item_wanting_heirs er intern', "not has_function_privilege('authenticated', 'public.item_wanting_heirs(uuid)', 'EXECUTE')"],
  ] },
  { file: '20261226120000_ektefelle_samboer', checks: [
    ['add_spouse_claim kan fortsatt kalles av innloggede', "has_function_privilege('authenticated', 'public.add_spouse_claim(uuid, uuid, text)', 'EXECUTE')"],
    ['claim_party er intern', "not has_function_privilege('authenticated', 'public.claim_party(public.ownership_claims)', 'EXECUTE')"],
  ] },
]

const q = s => `'${s.replace(/'/g, "''")}'`
const split = file => { const i = file.indexOf('_'); return [file.slice(0, i), file.slice(i + 1)] }

export function script(step, i) {
  const [version, name] = split(step.file)
  const prev = i === 0 ? BASE : split(STEPS[i - 1].file)[0]
  const sql = readFileSync(join(ROOT, 'supabase', 'migrations', `${step.file}.sql`), 'utf8').trimEnd()
  const checks = step.checks.map(([what, expr]) =>
    `  if not (${expr}) then raise exception 'Kontroll feilet: %', ${q(what)}; end if;`).join('\n')
  return `-- Kjøreskript ${i + 1} av ${STEPS.length}: ${step.file}
-- Laget av scripts/kjoreskript.mjs fra supabase/migrations/${step.file}.sql. Ikke rediger for hånd.
-- Lim inn HELE fila i SQL Editor og kjør. Alt skjer i én transaksjon: feiler noe, er ingenting endret.
-- Kjøres etter ${prev}. Sier den «Kontroll feilet», stopp og si fra før dere går videre.

begin;
set local lock_timeout = '5s';

-- Rekkefølgen: forrige migrering må være registrert, og denne må ikke være det
do $kjoring$ begin
  if not exists (select 1 from supabase_migrations.schema_migrations where version = ${q(prev)}) then
    raise exception 'Feil rekkefølge: % er ikke registrert. Kjør forrige skript først.', ${q(prev)};
  end if;
  if exists (select 1 from supabase_migrations.schema_migrations where version = ${q(version)}) then
    raise exception 'Allerede kjørt: % er registrert. Ingenting er endret.', ${q(version)};
  end if;
end $kjoring$;

-- Forslag som venter og er utdatert, før migreringen (skal være det samme etterpå)
create temp table kjoring_for on commit drop as
  select count(*) as utdatert from public.distribution_versions v
  where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash;

-- ── Migreringen, uendret ─────────────────────────────────────────────────────────
${sql}
-- ── Slutt på migreringen ─────────────────────────────────────────────────────────

-- Kontroller (fra supabase/APPLIED.md)
do $kjoring$ begin
${checks}
  if (select count(*) from public.distribution_versions v
      where v.approved_at is null and public.distribution_state_hash(v.estate_id) <> v.state_hash)
     <> (select utdatert from kjoring_for) then
    raise exception 'Kontroll feilet: %', 'et forslag som venter, ble utdatert av migreringen';
  end if;
end $kjoring$;

insert into supabase_migrations.schema_migrations (version, name) values (${q(version)}, ${q(name)});

commit;

select ${q(version)} as kjort, ${q(name)} as navn, 'OK' as status;
`
}

export function all() {
  return STEPS.map((s, i) => [`${String(i + 1).padStart(2, '0')}_${s.file}.sql`, script(s, i)])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--sjekk')
  let stale = 0
  if (!check) mkdirSync(OUT, { recursive: true })
  for (const [name, body] of all()) {
    const p = join(OUT, name)
    if (check) { if (!existsSync(p) || readFileSync(p, 'utf8') !== body) { console.error(`Utdatert: ${name}`); stale++ } }
    else writeFileSync(p, body)
  }
  if (check && stale) { console.error('Kjør node scripts/kjoreskript.mjs på nytt.'); process.exit(1) }
  console.log(check ? 'Kjøreskriptene stemmer med migreringene.' : `Skrev ${STEPS.length} skript til ${OUT}`)
}
