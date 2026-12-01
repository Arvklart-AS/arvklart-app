// Ren logikk for sikkerhetskopien (ingen nettverk, ingen filer): nøkler, utvalg, lagringstid og sammenligning.
// Brukes av scripts/backup/cli.mjs og testes i test/scripts/backup/backup.test.js. Oppsettet står i docs/sikkerhetskopi.md.
import { createHmac } from 'node:crypto'

// Snapshot-id: UTC-tid uten kolon, sorterer kronologisk som tekst. Eksempel: 2026-12-01T021503Z
export const SNAPSHOT_RE = /^\d{4}-\d{2}-\d{2}T\d{6}Z$/
export function snapshotId(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, 'Z').replace(/:/g, '')
}
export function snapshotDate(id) {
  if (!SNAPSHOT_RE.test(id)) throw new Error(`Ugyldig snapshot-id: ${id}`)
  return new Date(`${id.slice(0, 13)}:${id.slice(13, 15)}:${id.slice(15, 17)}Z`)
}

// Indeksen (index.json i lageret, i klartekst) sier hvilke filer som allerede er kopiert, uten å avsløre navnene:
// nøkkelen er en HMAC av bøtte, navn, eTag og størrelse med hemmeligheten BACKUP_INDEX_KEY. Endres fila i Storage
// (ny eTag eller størrelse), blir nøkkelen ny, og fila hentes på nytt.
export function objectKey(secret, o) {
  if (!secret || secret.length < 32) throw new Error('BACKUP_INDEX_KEY mangler eller er for kort (minst 32 tegn)')
  return createHmac('sha256', secret).update([o.bucket, o.name, o.etag ?? '', String(o.size ?? '')].join('\n')).digest('hex')
}

// Hvilke filer må hentes fra Storage, og hvilke finnes allerede i lageret (samme innhold)?
export function planFiles(objects, index, secret, existingBlobs) {
  const reuse = [], fetch = []
  for (const o of objects) {
    const key = objectKey(secret, o)
    const hit = index[key]
    if (hit && existingBlobs.has(hit.sha256)) reuse.push({ ...o, key, ...hit })
    else fetch.push({ ...o, key })
  }
  return { reuse, fetch }
}

// Lagringstid: alle forseglede kopier yngre enn keepDays beholdes, og alltid de minKeep nyeste (så en jobb som har
// stoppet, ikke lar alle kopiene utløpe). Ufullstendige kopier (uten SEALED.json) eldre enn ett døgn slettes.
export function selectRetention({ sealed, unsealed = [], now = new Date(), keepDays = 30, minKeep = 3 }) {
  const cutoff = now.getTime() - keepDays * 86400e3
  const sorted = [...sealed].sort().reverse()
  const keep = sorted.filter((id, i) => i < minKeep || snapshotDate(id).getTime() >= cutoff)
  const drop = sorted.filter(id => !keep.includes(id))
  const stale = unsealed.filter(id => now.getTime() - snapshotDate(id).getTime() > 86400e3)
  return { keep: keep.sort(), drop: drop.sort(), stale: stale.sort() }
}

// Filinnhold som ingen beholdt kopi viser til, slettes; indeksen beholder bare oppføringer med innhold som finnes.
export function pruneBlobs({ blobs, keptRefs, index }) {
  const referenced = new Set(keptRefs.flat())
  const remove = blobs.filter(b => !referenced.has(b))
  const left = new Set(blobs.filter(b => referenced.has(b)))
  const nextIndex = Object.fromEntries(Object.entries(index).filter(([, v]) => left.has(v.sha256)))
  return { remove, nextIndex }
}

// Fingeravtrykket (fingerprint.sql) er { "skjema.tabell": { rows, md5 }, "meta:…": { rows, md5 } }.
// Mellom «før» og «etter» kan produksjonen ha endret seg; en tabell er riktig gjenopprettet hvis den er lik én av dem.
export function compareFingerprints(restored, ...sources) {
  const problems = []
  const names = new Set(sources.flatMap(s => Object.keys(s)))
  for (const name of [...names].sort()) {
    const got = restored[name]
    if (!got) { problems.push(`${name}: mangler i gjenopprettingen`); continue }
    const ok = sources.some(s => s[name] && s[name].rows === got.rows && s[name].md5 === got.md5)
    if (!ok) problems.push(`${name}: ${got.rows} rader i gjenopprettingen, ${sources.map(s => s[name]?.rows ?? '–').join(' / ')} i kilden`)
  }
  return { ok: problems.length === 0, problems, tables: names.size }
}

// Hvor gammel er siste forseglede kopi? Brukes av `status` (overvåkingen) og av gjenopprettingsøvelsen.
export function freshness(sealed, now = new Date(), maxHours = 26) {
  const latest = [...sealed].sort().at(-1)
  if (!latest) return { ok: false, latest: null, ageHours: Infinity }
  const ageHours = (now.getTime() - snapshotDate(latest).getTime()) / 3600e3
  return { ok: ageHours <= maxHours, latest, ageHours }
}

// Sti i Storage-API-et: hvert ledd kodes for seg, skråstrekene beholdes.
export const storagePath = name => name.split('/').map(encodeURIComponent).join('/')

export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length)
  let next = 0
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i) } }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return out
}
