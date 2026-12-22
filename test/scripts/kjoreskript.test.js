// scripts/kjoreskript.mjs: kjøreskriptene i supabase/kjoring/2026-12/ skal være laget fra migreringsfilene
// slik de står nå, i riktig rekkefølge, og hver skal kjøre fila uendret i én transaksjon med kontroller.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { all, STEPS, OUT } from '../../scripts/kjoreskript.mjs'

test('kjøreskriptene stemmer med migreringsfilene (kjør node scripts/kjoreskript.mjs ved endring)', () => {
  for (const [name, body] of all()) assert.equal(readFileSync(join(OUT, name), 'utf8'), body, `${name} er utdatert`)
  const files = readdirSync(OUT).filter(f => f.endsWith('.sql'))
  assert.deepEqual(files, all().map(([n]) => n), 'mappen har skript som generatoren ikke lager')
})

test('rekkefølge, én transaksjon, migreringen uendret og registrering til slutt', () => {
  const versions = STEPS.map(s => s.file.slice(0, 14))
  assert.deepEqual([...versions].sort(), versions, 'skriptene står ikke i versjonsrekkefølge')
  all().forEach(([, body], i) => {
    const sql = readFileSync(join('supabase', 'migrations', `${STEPS[i].file}.sql`), 'utf8').trimEnd()
    assert.ok(body.includes(sql), `${STEPS[i].file}: migreringen er ikke med uendret`)
    const at = s => body.indexOf(s)
    assert.ok(at('\nbegin;') < at('-- Rekkefølgen') && at('-- Rekkefølgen') < at(sql) && at(sql) < at('-- Kontroller (fra')
      && at('-- Kontroller (fra') < at('insert into supabase_migrations') && at('insert into supabase_migrations') < at('commit;'),
    `${STEPS[i].file}: feil rekkefølge i skriptet`)
    assert.ok(STEPS[i].checks.length > 0, `${STEPS[i].file}: ingen kontroller`)
    if (i > 0) assert.ok(body.includes(`version = '${versions[i - 1]}'`), `${STEPS[i].file}: sjekker ikke forrige migrering`)
  })
})
