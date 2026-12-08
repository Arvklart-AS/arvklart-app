// Sikkerhetskopien (scripts/backup/): ren logikk, og hele veien kopi → forsegling → kontroll → gjenoppretting
// med ekte age-kryptering, et lokalt lager og et simulert Supabase Storage. Hoppes over hvis age ikke er installert.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, writeFile, readFile, mkdir, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  snapshotId, snapshotDate, objectKey, planFiles, selectRetention, pruneBlobs, compareFingerprints, freshness, storagePath,
} from '../../../scripts/backup/lib.mjs'
import { recipientsFromEnv } from '../../../scripts/backup/age.mjs'
import { localStore } from '../../../scripts/backup/store.mjs'
import { backupFiles, seal, prune, verifyStore, restore, uploadFiles, checkFiles, listSnapshots } from '../../../scripts/backup/cli.mjs'

const SECRET = 'x'.repeat(40)
const sha = b => createHash('sha256').update(b).digest('hex')
const hasAge = (() => { try { execFileSync('age', ['--version']); return true } catch { return false } })()
// I CI skal testen aldri hoppes over i det stille (test.yml installerer age)
if (process.env.CI && !hasAge) throw new Error('age mangler i CI: testen av sikkerhetskopien kan ikke kjøres')

test('snapshot-id er UTC, sorterbar og kan leses tilbake', () => {
  const d = new Date('2026-12-01T02:15:03.456Z')
  assert.equal(snapshotId(d), '2026-12-01T021503Z')
  assert.equal(snapshotDate('2026-12-01T021503Z').toISOString(), '2026-12-01T02:15:03.000Z')
  assert.throws(() => snapshotDate('../etc'))
})

test('indeksnøkkelen avslører ikke navnet og endres når fila endres', () => {
  const o = { bucket: 'estate-docs', name: 'documents/b1/testament.pdf', etag: '"a"', size: 10 }
  const k = objectKey(SECRET, o)
  assert.match(k, /^[0-9a-f]{64}$/)
  assert.ok(!k.includes('testament'))
  assert.notEqual(objectKey(SECRET, { ...o, etag: '"b"' }), k)
  assert.notEqual(objectKey(SECRET, { ...o, size: 11 }), k)
  assert.notEqual(objectKey('y'.repeat(40), o), k)
  assert.throws(() => objectKey('kort', o), /BACKUP_INDEX_KEY/)
})

test('bare nye filer, og filer der innholdet mangler i lageret, hentes', () => {
  const a = { bucket: 'b', name: 'a', etag: '1', size: 1 }, b = { bucket: 'b', name: 'b', etag: '1', size: 1 }, c = { bucket: 'b', name: 'c', etag: '1', size: 1 }
  const index = { [objectKey(SECRET, a)]: { sha256: 'h1' }, [objectKey(SECRET, b)]: { sha256: 'h2' } }
  const { reuse, fetch } = planFiles([a, b, c], index, SECRET, new Set(['h1']))
  assert.deepEqual(reuse.map(o => o.name), ['a'])
  assert.deepEqual(fetch.map(o => o.name), ['b', 'c'])
})

test('lagringstid: 30 dager, alltid de tre nyeste, ufullstendige kopier ryddes etter et døgn', () => {
  const now = new Date('2026-12-31T01:00:00Z')
  const sealed = ['2026-11-01T020000Z', '2026-11-30T020000Z', '2026-12-01T020000Z', '2026-12-30T020000Z']
  const r = selectRetention({ sealed, unsealed: ['2026-12-29T020000Z', '2026-12-31T020000Z'], now, keepDays: 30, minKeep: 1 })
  assert.deepEqual(r.keep, ['2026-12-01T020000Z', '2026-12-30T020000Z'])
  assert.deepEqual(r.drop, ['2026-11-01T020000Z', '2026-11-30T020000Z'])
  assert.deepEqual(r.stale, ['2026-12-29T020000Z'])
  // Har jobben stått stille i lang tid, beholdes likevel de tre nyeste
  const late = selectRetention({ sealed, now: new Date('2027-06-01T00:00:00Z'), keepDays: 30, minKeep: 3 })
  assert.deepEqual(late.keep, sealed.slice(1))
})

test('innhold ingen beholdt kopi viser til, slettes – også fra indeksen', () => {
  const { remove, nextIndex } = pruneBlobs({
    blobs: ['h1', 'h2', 'h3'], keptRefs: [['h1'], ['h1', 'h3']],
    index: { k1: { sha256: 'h1' }, k2: { sha256: 'h2' }, k3: { sha256: 'h3' } },
  })
  assert.deepEqual(remove, ['h2'])
  assert.deepEqual(Object.keys(nextIndex), ['k1', 'k3'])
})

test('fingeravtrykk: lik før eller etter dumpen er godkjent, ellers avvik', () => {
  const before = { 'public.items': { rows: 2, md5: 'a' }, 'meta:policies': { rows: 9, md5: 'p' } }
  const after = { 'public.items': { rows: 3, md5: 'b' }, 'meta:policies': { rows: 9, md5: 'p' } }
  assert.ok(compareFingerprints({ 'public.items': { rows: 3, md5: 'b' }, 'meta:policies': { rows: 9, md5: 'p' } }, before, after).ok)
  const bad = compareFingerprints({ 'public.items': { rows: 3, md5: 'c' } }, before, after)
  assert.equal(bad.ok, false)
  assert.deepEqual(bad.problems, ['meta:policies: mangler i gjenopprettingen', 'public.items: 3 rader i gjenopprettingen, 2 / 3 i kilden'])
})

test('ferskhet: siste kopi må være yngre enn 26 timer', () => {
  const now = new Date('2026-12-02T03:00:00Z')
  assert.equal(freshness(['2026-12-01T020000Z'], now).ok, true)
  assert.equal(freshness(['2026-12-01T000000Z'], now).ok, false)
  assert.equal(freshness([], now).ok, false)
})

test('Storage-stier kodes per ledd', () => {
  assert.equal(storagePath('b1/Testamente mor.pdf'), 'b1/Testamente%20mor.pdf')
  assert.equal(storagePath('b1/æøå#?.jpg'), 'b1/%C3%A6%C3%B8%C3%A5%23%3F.jpg')
})

test('mottakerne må være gyldige age-nøkler', () => {
  assert.throws(() => recipientsFromEnv({}), /BACKUP_AGE_RECIPIENTS/)
  assert.throws(() => recipientsFromEnv({ BACKUP_AGE_RECIPIENTS: 'ssh-rsa AAAA' }), /Ugyldig/)
})

// Simulert Supabase Storage: GET leser, POST (upsert) skriver. Teller nedlastingene.
function fakeStorage(files) {
  const calls = { get: 0 }
  const fetchImpl = async (url, opts = {}) => {
    const m = url.match(/\/storage\/v1\/object\/([^/]+)\/(.+)$/)
    const key = `${decodeURIComponent(m[1])}/${m[2].split('/').map(decodeURIComponent).join('/')}`
    if (opts.headers?.Authorization !== 'Bearer service') return new Response('nei', { status: 403 })
    if ((opts.method || 'GET') === 'POST') { files.set(key, Buffer.from(opts.body)); return new Response('{}') }
    calls.get++
    return files.has(key) ? new Response(files.get(key)) : new Response('{"error":"not_found"}', { status: 400 })
  }
  return { fetchImpl, calls }
}
const objectsOf = files => [...files].map(([k, v]) => {
  const [bucket, ...rest] = k.split('/')
  return { bucket, name: rest.join('/'), size: v.length, etag: sha(v).slice(0, 8), mimetype: 'image/jpeg' }
})

test('hele veien: kopi, forsegling, kontroll, ny kopi med bare endringene, gjenoppretting og lagringstid', { skip: !hasAge && 'age er ikke installert' }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'arvklart-backup-test-'))
  try {
    execFileSync('age-keygen', ['-o', join(root, 'key.txt')], { stdio: 'pipe' })
    const recipient = execFileSync('age-keygen', ['-y', join(root, 'key.txt')]).toString().trim()
    const store = localStore(join(root, 'store'))
    const files = new Map([
      ['item-images/b1/stol.jpg', Buffer.from('stol')],
      ['item-images/b1/kopi-av-stol.jpg', Buffer.from('stol')],
      ['estate-docs/documents/b1/Testamente mor.pdf', Buffer.from('%PDF hemmelig testamente')],
    ])
    const storage = fakeStorage(files)
    const supabase = { url: 'https://abc.supabase.co', key: 'service', fetchImpl: storage.fetchImpl }

    const snap = async (id, objects = objectsOf(files)) => {
      const dir = join(root, id); await mkdir(join(dir, 'db'), { recursive: true })
      for (const f of ['roles.sql', 'schema.sql', 'storage.sql', 'data.sql']) await writeFile(join(dir, 'db', f), `-- ${f} ${id}\n`)
      await writeFile(join(dir, 'fingerprint.json'), JSON.stringify({ before: {}, after: {}, restored: { 'public.items': { rows: 3, md5: 'm' } } }))
      await backupFiles({ objects, store, dir, supabase, secret: SECRET, recipients: [recipient] })
      return seal({ id, dir, store, recipients: [recipient] })
    }

    const first = await snap('2026-12-01T020000Z')
    assert.equal(storage.calls.get, 3)
    assert.equal(first.summary.files, 3)
    assert.equal((await store.list('blobs/')).length, 2, 'likt innhold lagres én gang')
    // Ingenting i lageret er lesbart uten nøkkelen: ingen filnavn eller innhold i klartekst
    for (const { key } of await store.list('')) {
      assert.ok(!key.includes('Testamente') && !key.includes('stol'), key)
      const text = (await readFile(join(root, 'store', ...key.split('/')))).toString('latin1')
      assert.ok(!text.includes('hemmelig') && !text.includes('Testamente'), `${key} er ikke kryptert`)
    }
    assert.ok((await verifyStore({ store })).ok)

    // Neste natt: én fil endret, én ny, én slettet. Bare de to hentes.
    files.set('item-images/b1/stol.jpg', Buffer.from('stol, nytt bilde'))
    files.set('item-images/b2/bord.jpg', Buffer.from('bord'))
    files.delete('item-images/b1/kopi-av-stol.jpg')
    storage.calls.get = 0
    await snap('2026-12-02T020000Z')
    assert.equal(storage.calls.get, 2)

    // En fil som slettes mellom listingen og nedlastingen, regnes som borte, ikke som feil
    const ghost = [...objectsOf(files), { bucket: 'item-images', name: 'b9/borte.jpg', size: 1, etag: 'z' }]
    await snap('2026-12-03T020000Z', ghost)

    // Gjenoppretting av første kopi gir de opprinnelige filene og databasefilene
    const out = join(root, 'restore1')
    const r = await restore({ store, id: '2026-12-01T020000Z', identity: join(root, 'key.txt'), dir: out })
    assert.equal(r.files, 3)
    assert.equal((await readFile(join(out, 'files/estate-docs/documents/b1/Testamente mor.pdf'))).toString(), '%PDF hemmelig testamente')
    assert.equal((await readFile(join(out, 'files/item-images/b1/stol.jpg'))).toString(), 'stol')
    assert.equal((await readFile(join(out, 'db/data.sql'))).toString(), '-- data.sql 2026-12-01T020000Z\n')
    const latest = await restore({ store, id: 'latest', identity: join(root, 'key.txt'), dir: join(root, 'restore3') })
    assert.equal(latest.id, '2026-12-03T020000Z')
    assert.deepEqual(JSON.parse(await readFile(join(root, 'restore3', 'files.json'), 'utf8')).missing, ['item-images/b9/borte.jpg'])

    // Opplasting til et nytt prosjekt krever bekreftelse med prosjektets ref, og innholdet kontrolleres etterpå
    const target = new Map()
    const t = fakeStorage(target)
    await assert.rejects(uploadFiles({ dir: out, target: 'https://nytt.supabase.co', serviceKey: 'service', confirm: 'abc', fetchImpl: t.fetchImpl }), /--confirm nytt/)
    assert.equal(await uploadFiles({ dir: out, target: 'https://nytt.supabase.co', serviceKey: 'service', confirm: 'nytt', fetchImpl: t.fetchImpl }), 3)
    assert.ok((await checkFiles({ dir: out, target: 'https://nytt.supabase.co', serviceKey: 'service', fetchImpl: t.fetchImpl })).ok)
    target.set('item-images/b1/stol.jpg', Buffer.from('endret'))
    assert.equal((await checkFiles({ dir: out, target: 'https://nytt.supabase.co', serviceKey: 'service', fetchImpl: t.fetchImpl })).ok, false)

    // Endret innhold i lageret oppdages av kontrollen og stopper gjenopprettingen
    const blob = `blobs/${sha(Buffer.from('%PDF hemmelig testamente'))}.age`
    const blobFile = join(root, 'store', ...blob.split('/'))
    const original = await readFile(blobFile)
    const tampered = Buffer.from(original); tampered[tampered.length - 5] ^= 1
    await writeFile(blobFile, tampered)
    await assert.rejects(restore({ store, id: '2026-12-01T020000Z', identity: join(root, 'key.txt'), dir: join(root, 'restore-bad') }))
    await writeFile(blobFile, original)
    const sealedFile = join(root, 'store', 'snapshots', '2026-12-03T020000Z', 'db', 'data.sql.age')
    await writeFile(sealedFile, Buffer.concat([await readFile(sealedFile), Buffer.from('x')]))
    assert.equal((await verifyStore({ store })).ok, false)
    await assert.rejects(restore({ store, id: 'latest', identity: join(root, 'key.txt'), dir: join(root, 'restore-bad2') }), /sjekksummen/)

    // En kopi uten SEALED.json er ufullstendig: den gjenopprettes ikke og ryddes etter et døgn
    await mkdir(join(root, 'store', 'snapshots', '2026-12-04T020000Z'), { recursive: true })
    await writeFile(join(root, 'store', 'snapshots', '2026-12-04T020000Z', 'refs.json'), '[]')
    assert.deepEqual((await listSnapshots(store)).unsealed, ['2026-12-04T020000Z'])

    // Lagringstid: etter 30 dager er de to eldste borte, og innhold bare de viste til (den gamle stolen) slettes
    const pr = await prune({ store, now: new Date('2027-01-02T12:00:00Z'), keepDays: 30, minKeep: 1 })
    assert.deepEqual(pr.drop, ['2026-12-01T020000Z', '2026-12-02T020000Z'])
    assert.deepEqual(pr.stale, ['2026-12-04T020000Z'])
    assert.deepEqual(pr.remove, [sha(Buffer.from('stol'))])
    const left = await listSnapshots(store)
    assert.deepEqual(left.sealed, ['2026-12-03T020000Z'])
    assert.deepEqual(left.unsealed, [])
    assert.equal((await store.list('blobs/')).length, 3)
    const idx = JSON.parse(await readFile(join(root, 'store', 'index.json'), 'utf8'))
    assert.ok(Object.values(idx).every(v => v.sha256 !== sha(Buffer.from('stol'))))
  } finally { await rm(root, { recursive: true, force: true }) }
})
