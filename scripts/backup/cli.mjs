#!/usr/bin/env node
// Sikkerhetskopi av Arvklart: filene i Supabase Storage, forsegling av databasedumpen, lagringstid, kontroll og
// gjenoppretting. Databasedumpen og gjenopprettingstesten av den lages av scripts/backup/run-backup.sh.
// Hele rutinen, oppsettet og gjenopprettingen står i docs/sikkerhetskopi.md.
//
//   node scripts/backup/cli.mjs files   --objects objects.json --dir <arbeidsmappe>
//   node scripts/backup/cli.mjs seal    --id <snapshot> --dir <arbeidsmappe>
//   node scripts/backup/cli.mjs prune   [--keep-days 30] [--min-keep 3] [--dry-run]
//   node scripts/backup/cli.mjs verify  [--sample 25]
//   node scripts/backup/cli.mjs status  [--max-hours 26]
//   node scripts/backup/cli.mjs compare <gjenopprettet.json> <før.json> [<etter.json>]
//   node scripts/backup/cli.mjs restore --id <snapshot|latest> --identity <age-nøkkel> --dir <ut>
//   node scripts/backup/cli.mjs upload  --dir <ut> --target <https://<ref>.supabase.co> --confirm <ref>
//   node scripts/backup/cli.mjs check-files --dir <ut> --target <url>     (TARGET_SERVICE_ROLE_KEY for begge)
import { mkdir, mkdtemp, readFile, rm, writeFile, readdir, stat } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { createHash, randomInt } from 'node:crypto'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { planFiles, selectRetention, pruneBlobs, compareFingerprints, freshness, storagePath, mapLimit, SNAPSHOT_RE } from './lib.mjs'
import { encrypt, decrypt, sha256File, recipientsFromEnv } from './age.mjs'
import { storeFromEnv, getJson, putJson } from './store.mjs'

const log = (...a) => console.log(...a)
const blobKey = sha => `blobs/${sha}.age`
const DB_FILES = ['roles.sql', 'schema.sql', 'storage.sql', 'data.sql']

async function downloadObject({ url, key, fetchImpl }, o, file) {
  const res = await fetchImpl(`${url}/storage/v1/object/${encodeURIComponent(o.bucket)}/${storagePath(o.name)}`, {
    headers: { Authorization: `Bearer ${key}`, apikey: key },
  })
  if (res.status === 404 || res.status === 400) { await res.body?.cancel?.(); return null }
  if (!res.ok) throw new Error(`Storage svarte ${res.status} for ${o.bucket}/…`)
  const hash = createHash('sha256')
  let size = 0
  const counted = Readable.fromWeb(res.body).on('data', d => { hash.update(d); size += d.length })
  await pipeline(counted, createWriteStream(file))
  return { sha256: hash.digest('hex'), size }
}

// Kopierer alle filene i Storage som ikke allerede ligger i lageret, kryptert og adressert etter innholdet.
export async function backupFiles({ objects, store, dir, supabase, secret, recipients, concurrency = 4 }) {
  const tmp = await mkdtemp(join(tmpdir(), 'arvklart-files-'))
  try {
    const index = await getJson(store, 'index.json', tmp, {})
    const blobs = new Set((await store.list('blobs/')).map(o => o.key.slice(6, -4)))
    const bySha = new Map(Object.values(index).map(v => [v.sha256, v]))
    const { reuse, fetch } = planFiles(objects, index, secret, blobs)
    log(`Filer i Storage: ${objects.length}. Allerede kopiert: ${reuse.length}. Hentes nå: ${fetch.length}.`)
    const missing = []
    let fetched = 0, bytes = 0, sizeMismatch = 0
    const uploading = new Map()
    const done = await mapLimit(fetch, concurrency, async (o, i) => {
      const plain = join(tmp, `p${i}`), sealed = join(tmp, `c${i}`)
      const got = await downloadObject(supabase, o, plain)
      if (!got) { missing.push(`${o.bucket}/${o.name}`); return null }
      if (o.size != null && Number(o.size) !== got.size) sizeMismatch++
      // Likt innhold lastes opp én gang, også når to like filer hentes samtidig
      if (!uploading.has(got.sha256)) {
        const known = bySha.get(got.sha256)
        uploading.set(got.sha256, known && blobs.has(got.sha256) ? Promise.resolve(known) : (async () => {
          await encrypt(plain, sealed, recipients)
          const e = { sha256: got.sha256, csha: await sha256File(sealed), size: got.size }
          await store.put(blobKey(got.sha256), sealed)
          blobs.add(got.sha256); bySha.set(got.sha256, e)
          bytes += got.size
          return e
        })())
      }
      const entry = await uploading.get(got.sha256)
      await rm(plain, { force: true }); await rm(sealed, { force: true })
      index[o.key] = entry
      fetched++
      if (fetched % 50 === 0) log(`  … ${fetched}/${fetch.length}`)
      return { ...o, ...entry }
    })
    // Indeksen lagres med en gang, så en feil senere i jobben ikke gjør at alt hentes på nytt
    await putJson(store, 'index.json', index, tmp)
    const files = [...reuse, ...done.filter(Boolean)]
      .map(o => ({ bucket: o.bucket, name: o.name, size: o.size, mimetype: o.mimetype ?? null, sha256: o.sha256 }))
      .sort((a, b) => (a.bucket + a.name).localeCompare(b.bucket + b.name))
    await writeFile(join(dir, 'files.json'), JSON.stringify({ files, missing }, null, 1))
    await writeFile(join(dir, 'refs.json'), JSON.stringify([...new Set(files.map(f => f.sha256))].sort()))
    log(`Kopiert ${fetched} filer (${(bytes / 1e6).toFixed(1)} MB nytt innhold). Forsvant under kopieringen: ${missing.length}.`)
    // Filer kan slettes mellom listingen og nedlastingen; mange som mangler, betyr at noe annet er galt
    if (missing.length > Math.max(5, objects.length * 0.01)) throw new Error(`${missing.length} filer kunne ikke hentes fra Storage`)
    if (sizeMismatch) log(`Advarsel: ${sizeMismatch} filer hadde en annen størrelse enn Storage oppgir`)
    return { files, missing, fetched }
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

// Krypterer databasedumpen, fingeravtrykkene og fillista og laster dem opp. SEALED.json skrives sist:
// en kopi uten den er ufullstendig og regnes ikke med.
export async function seal({ id, dir, store, recipients, extra = {} }) {
  if (!SNAPSHOT_RE.test(id)) throw new Error(`Ugyldig snapshot-id: ${id}`)
  const plainFiles = [...DB_FILES.map(f => `db/${f}`), 'fingerprint.json', 'files.json']
  const objects = {}
  for (const rel of plainFiles) {
    const src = join(dir, rel)
    await stat(src)
    const out = `${src}.age`
    await encrypt(src, out, recipients)
    const key = `snapshots/${id}/${rel}.age`
    await store.put(key, out)
    objects[key] = { sha256: await sha256File(out), size: (await stat(out)).size, plainSha256: await sha256File(src) }
  }
  await store.put(`snapshots/${id}/refs.json`, join(dir, 'refs.json'))
  const files = JSON.parse(await readFile(join(dir, 'files.json'), 'utf8'))
  const fp = JSON.parse(await readFile(join(dir, 'fingerprint.json'), 'utf8'))
  const sealedInfo = {
    id, sealedAt: new Date().toISOString(), objects,
    summary: {
      tables: Object.keys(fp.restored || {}).filter(k => !k.startsWith('meta:')).length,
      rows: Object.entries(fp.restored || {}).filter(([k]) => !k.startsWith('meta:')).reduce((n, [, v]) => n + v.rows, 0),
      files: files.files.length, missingFiles: files.missing.length,
      fileBytes: files.files.reduce((n, f) => n + Number(f.size || 0), 0),
    },
    ...extra,
  }
  const tmp = await mkdtemp(join(tmpdir(), 'arvklart-seal-'))
  try { await putJson(store, `snapshots/${id}/SEALED.json`, sealedInfo, tmp) } finally { await rm(tmp, { recursive: true, force: true }) }
  log(`Forseglet ${id}: ${sealedInfo.summary.tables} tabeller, ${sealedInfo.summary.rows} rader, ${sealedInfo.summary.files} filer.`)
  return sealedInfo
}

export async function listSnapshots(store) {
  const keys = (await store.list('snapshots/')).map(o => o.key)
  const ids = [...new Set(keys.map(k => k.split('/')[1]).filter(id => SNAPSHOT_RE.test(id)))].sort()
  const sealed = ids.filter(id => keys.includes(`snapshots/${id}/SEALED.json`))
  return { keys, sealed, unsealed: ids.filter(id => !sealed.includes(id)) }
}

export async function prune({ store, keepDays = 30, minKeep = 3, now = new Date(), dryRun = false }) {
  const tmp = await mkdtemp(join(tmpdir(), 'arvklart-prune-'))
  try {
    const { keys, sealed, unsealed } = await listSnapshots(store)
    const { keep, drop, stale } = selectRetention({ sealed, unsealed, now, keepDays, minKeep })
    const keptRefs = []
    for (const id of keep) keptRefs.push(await getJson(store, `snapshots/${id}/refs.json`, tmp))
    // Filer fra en kopi som er under arbeid (uforseglet, yngre enn et døgn), slettes ikke
    for (const id of unsealed.filter(id => !stale.includes(id))) keptRefs.push(await getJson(store, `snapshots/${id}/refs.json`, tmp, []))
    const index = await getJson(store, 'index.json', tmp, {})
    const blobs = (await store.list('blobs/')).map(o => o.key.slice(6, -4))
    const { remove, nextIndex } = pruneBlobs({ blobs, keptRefs, index })
    const snapshotKeys = keys.filter(k => [...drop, ...stale].includes(k.split('/')[1]))
    log(`Beholdes: ${keep.length} kopier (${keep[0] ?? '–'} … ${keep.at(-1) ?? '–'}). Slettes: ${drop.length} utløpte, ${stale.length} ufullstendige, ${remove.length} filer ingen kopi viser til.`)
    if (dryRun) return { keep, drop, stale, remove }
    // Kopiene slettes før filene, så en avbrutt kjøring aldri etterlater en kopi som mangler filer
    await store.remove(snapshotKeys)
    await putJson(store, 'index.json', nextIndex, tmp)
    await store.remove(remove.map(blobKey))
    return { keep, drop, stale, remove }
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

// Kontroll uten privatnøkkel: siste kopi og et tilfeldig utvalg filer lastes ned igjen og sammenlignes med
// sjekksummene fra da de ble lagt inn (oppdager tap og endring i lageret). Dekrypteringen øves i restore.
export async function verifyStore({ store, sample = 25 }) {
  const tmp = await mkdtemp(join(tmpdir(), 'arvklart-verify-'))
  try {
    const { sealed } = await listSnapshots(store)
    const id = sealed.at(-1)
    if (!id) throw new Error('Ingen forseglet kopi i lageret')
    const info = await getJson(store, `snapshots/${id}/SEALED.json`, tmp)
    const problems = []
    for (const [key, want] of Object.entries(info.objects)) {
      const f = join(tmp, 'obj'); await store.get(key, f)
      if (await sha256File(f) !== want.sha256) problems.push(`${key}: sjekksummen stemmer ikke`)
    }
    const refs = await getJson(store, `snapshots/${id}/refs.json`, tmp)
    const index = await getJson(store, 'index.json', tmp, {})
    const csha = new Map(Object.values(index).map(v => [v.sha256, v.csha]))
    const present = new Set((await store.list('blobs/')).map(o => o.key.slice(6, -4)))
    const gone = refs.filter(s => !present.has(s))
    if (gone.length) problems.push(`${gone.length} filer i ${id} mangler i lageret`)
    const picks = [...refs].sort(() => randomInt(3) - 1).slice(0, sample)
    for (const sha of picks.filter(s => present.has(s))) {
      const f = join(tmp, 'blob'); await store.get(blobKey(sha), f)
      if (csha.has(sha) && await sha256File(f) !== csha.get(sha)) problems.push(`${blobKey(sha)}: sjekksummen stemmer ikke`)
    }
    log(`Kontrollert ${id}: ${Object.keys(info.objects).length} databasefiler og ${picks.length} av ${refs.length} filer. Avvik: ${problems.length}.`)
    return { id, problems, ok: problems.length === 0 }
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

// Henter og dekrypterer en kopi til en lokal mappe: db/*.sql, fingerprint.json, files.json og files/<bøtte>/<navn>.
// Alt kontrolleres mot sjekksummene (kryptert og ukryptert) før det regnes som gjenopprettet.
export async function restore({ store, id, identity, dir, concurrency = 4, withFiles = true }) {
  const tmp = await mkdtemp(join(tmpdir(), 'arvklart-restore-'))
  try {
    const { sealed } = await listSnapshots(store)
    const snap = id === 'latest' ? sealed.at(-1) : id
    if (!snap || !sealed.includes(snap)) throw new Error(`Fant ingen forseglet kopi ${id}`)
    const info = await getJson(store, `snapshots/${snap}/SEALED.json`, tmp)
    for (const [key, want] of Object.entries(info.objects)) {
      const enc = join(tmp, 'enc'); await store.get(key, enc)
      if (await sha256File(enc) !== want.sha256) throw new Error(`${key}: sjekksummen for den krypterte fila stemmer ikke`)
      const out = join(dir, key.slice(`snapshots/${snap}/`.length, -4))
      await mkdir(dirname(out), { recursive: true })
      await decrypt(enc, out, identity)
      if (want.plainSha256 && await sha256File(out) !== want.plainSha256) throw new Error(`${key}: innholdet stemmer ikke etter dekryptering`)
    }
    await writeFile(join(dir, 'SEALED.json'), JSON.stringify(info, null, 2))
    const { files } = JSON.parse(await readFile(join(dir, 'files.json'), 'utf8'))
    let n = 0
    if (withFiles) {
      await mapLimit(files, concurrency, async (f, i) => {
        const enc = join(tmp, `b${i}`), out = join(dir, 'files', f.bucket, ...f.name.split('/'))
        if (f.name.split('/').some(p => p === '..' || p === '')) throw new Error(`Ugyldig filnavn i kopien: ${f.bucket}/${f.name}`)
        await store.get(blobKey(f.sha256), enc)
        await mkdir(dirname(out), { recursive: true })
        await decrypt(enc, out, identity)
        await rm(enc, { force: true })
        if (await sha256File(out) !== f.sha256) throw new Error(`${f.bucket}/${f.name}: innholdet stemmer ikke med sjekksummen`)
        if (++n % 100 === 0) log(`  … ${n}/${files.length}`)
      })
    }
    log(`Gjenopprettet ${snap} til ${dir}: ${Object.keys(info.objects).length} databasefiler${withFiles ? ` og ${files.length} filer, alle kontrollert mot SHA-256` : ''}.`)
    return { id: snap, info, files: files.length }
  } finally { await rm(tmp, { recursive: true, force: true }) }
}

const targetRef = target => { const h = new URL(target).hostname; return h.endsWith('.supabase.co') ? h.split('.')[0] : h }

// Laster de gjenopprettede filene opp til et Supabase-prosjekt. Krever --confirm med prosjektets ref, så
// produksjonen aldri skrives til ved en feiltakelse.
export async function uploadFiles({ dir, target, serviceKey, confirm, fetchImpl = fetch, concurrency = 4 }) {
  const ref = targetRef(target)
  if (!confirm || confirm !== ref) throw new Error(`Bekreft målet med --confirm ${ref}`)
  const { files } = JSON.parse(await readFile(join(dir, 'files.json'), 'utf8'))
  let n = 0
  await mapLimit(files, concurrency, async f => {
    const body = await readFile(join(dir, 'files', f.bucket, ...f.name.split('/')))
    const res = await fetchImpl(`${target.replace(/\/$/, '')}/storage/v1/object/${encodeURIComponent(f.bucket)}/${storagePath(f.name)}`, {
      method: 'POST', body,
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, 'x-upsert': 'true', 'content-type': f.mimetype || 'application/octet-stream' },
    })
    if (!res.ok) throw new Error(`Opplasting av ${f.bucket}/… feilet: ${res.status} ${await res.text()}`)
    if (++n % 100 === 0) log(`  … ${n}/${files.length}`)
  })
  log(`Lastet opp ${n} filer til ${ref}.`)
  return n
}

// Henter hver fil i kopien fra målprosjektet og sammenligner med SHA-256 i kopien (siste ledd i øvelsen).
export async function checkFiles({ dir, target, serviceKey, fetchImpl = fetch, concurrency = 4 }) {
  const { files } = JSON.parse(await readFile(join(dir, 'files.json'), 'utf8'))
  const tmp = await mkdtemp(join(tmpdir(), 'arvklart-check-'))
  const problems = []
  try {
    await mapLimit(files, concurrency, async (f, i) => {
      const got = await downloadObject({ url: target.replace(/\/$/, ''), key: serviceKey, fetchImpl }, f, join(tmp, `f${i}`))
      if (!got) problems.push(`${f.bucket}/${f.name}: mangler`)
      else if (got.sha256 !== f.sha256) problems.push(`${f.bucket}/${f.name}: annet innhold`)
      await rm(join(tmp, `f${i}`), { force: true })
    })
  } finally { await rm(tmp, { recursive: true, force: true }) }
  log(`Kontrollert ${files.length} filer i ${targetRef(target)}: ${problems.length} avvik.${problems.length ? '\n  ' + problems.slice(0, 20).join('\n  ') : ''}`)
  return { ok: problems.length === 0, problems }
}

async function main(argv) {
  const [cmd, ...rest] = argv
  const { values: o, positionals } = parseArgs({
    args: rest, allowPositionals: true,
    options: {
      objects: { type: 'string' }, dir: { type: 'string' }, id: { type: 'string' }, identity: { type: 'string' },
      'keep-days': { type: 'string' }, 'min-keep': { type: 'string' }, 'dry-run': { type: 'boolean' },
      sample: { type: 'string' }, 'max-hours': { type: 'string' }, target: { type: 'string' }, confirm: { type: 'string' },
      'no-files': { type: 'boolean' }, extra: { type: 'string' },
    },
  })
  const env = process.env
  if (cmd === 'compare') {
    const [restored, ...sources] = await Promise.all(positionals.map(async p => JSON.parse(await readFile(p, 'utf8'))))
    const r = compareFingerprints(restored, ...sources)
    log(r.ok ? `Gjenopprettingen er lik kilden: ${r.tables} tabeller og regelsett.` : `AVVIK:\n  ${r.problems.join('\n  ')}`)
    return r.ok ? 0 : 1
  }
  if (cmd === 'check-files') return (await checkFiles({ dir: o.dir, target: o.target, serviceKey: env.TARGET_SERVICE_ROLE_KEY })).ok ? 0 : 1
  if (cmd === 'upload') {
    await uploadFiles({ dir: o.dir, target: o.target, serviceKey: env.TARGET_SERVICE_ROLE_KEY, confirm: o.confirm })
    return 0
  }
  const store = storeFromEnv(env)
  if (cmd === 'files') {
    const objects = JSON.parse(await readFile(o.objects, 'utf8'))
    await backupFiles({
      objects, store, dir: o.dir, secret: env.BACKUP_INDEX_KEY, recipients: recipientsFromEnv(env),
      supabase: { url: env.SUPABASE_URL.replace(/\/$/, ''), key: env.SUPABASE_SERVICE_ROLE_KEY, fetchImpl: fetch },
    })
    return 0
  }
  if (cmd === 'seal') {
    const extra = o.extra ? JSON.parse(await readFile(o.extra, 'utf8')) : {}
    await seal({ id: o.id, dir: o.dir, store, recipients: recipientsFromEnv(env), extra })
    return 0
  }
  if (cmd === 'prune') {
    await prune({ store, keepDays: Number(o['keep-days'] ?? env.BACKUP_KEEP_DAYS ?? 30), minKeep: Number(o['min-keep'] ?? 3), dryRun: !!o['dry-run'] })
    return 0
  }
  if (cmd === 'verify') return (await verifyStore({ store, sample: Number(o.sample ?? 25) })).ok ? 0 : 1
  if (cmd === 'status') {
    const { sealed } = await listSnapshots(store)
    const f = freshness(sealed, new Date(), Number(o['max-hours'] ?? 26))
    log(f.latest ? `Siste forseglede kopi: ${f.latest} (${f.ageHours.toFixed(1)} timer gammel). Kopier i lageret: ${sealed.length}.` : 'Ingen forseglet kopi i lageret.')
    return f.ok ? 0 : 1
  }
  if (cmd === 'restore') {
    if (!o.identity || !o.dir) throw new Error('restore krever --identity og --dir')
    await mkdir(o.dir, { recursive: true })
    if ((await readdir(o.dir)).length) throw new Error(`${o.dir} er ikke tom`)
    await restore({ store, id: o.id || 'latest', identity: o.identity, dir: o.dir, withFiles: !o['no-files'] })
    return 0
  }
  console.error('Ukjent kommando. Se toppen av scripts/backup/cli.mjs.')
  return 2
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(code => process.exit(code), e => { console.error(`Feil: ${e.message}`); process.exit(1) })
}
