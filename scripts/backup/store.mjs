// Lageret for sikkerhetskopien: en S3-kompatibel bøtte utenfor Supabase (via `aws` CLI), eller en lokal mappe
// (testene, og en ekstra kopi hos eieren). Begge har samme fire operasjoner: put, get, list og remove.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, copyFile, readdir, rm, writeFile, readFile, stat } from 'node:fs/promises'
import { dirname, join, relative, sep } from 'node:path'
import { tmpdir } from 'node:os'

const run = promisify(execFile)

export function localStore(root) {
  const full = key => join(root, ...key.split('/'))
  return {
    describe: () => `mappe ${root}`,
    async put(key, file) { await mkdir(dirname(full(key)), { recursive: true }); await copyFile(file, full(key)) },
    async get(key, file) { await mkdir(dirname(file), { recursive: true }); await copyFile(full(key), file) },
    async list(prefix) {
      const out = []
      const walk = async dir => {
        let entries
        try { entries = await readdir(dir, { withFileTypes: true }) } catch (e) { if (e.code === 'ENOENT') return; throw e }
        for (const e of entries) {
          const p = join(dir, e.name)
          if (e.isDirectory()) await walk(p)
          else out.push({ key: relative(root, p).split(sep).join('/'), size: (await stat(p)).size })
        }
      }
      await walk(root)
      return out.filter(o => o.key.startsWith(prefix)).sort((a, b) => a.key.localeCompare(b.key))
    },
    async remove(keys) { for (const k of keys) await rm(full(k), { force: true }) },
  }
}

// S3: BACKUP_S3_BUCKET, valgfritt BACKUP_S3_PREFIX og BACKUP_S3_ENDPOINT (R2, B2, Hetzner, Scaleway …).
// Nøklene leses av `aws` fra AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY / AWS_REGION. Nøkkelen trenger bare
// list, get, put og delete i denne bøtta; versjonering og lagringslås settes på bøtta (se docs/sikkerhetskopi.md).
export function s3Store({ bucket, prefix = '', endpoint = '' }) {
  if (!bucket) throw new Error('BACKUP_S3_BUCKET mangler')
  const base = prefix.replace(/^\/+|\/+$/g, '')
  const k = key => (base ? `${base}/${key}` : key)
  const aws = args => run('aws', [...(endpoint ? ['--endpoint-url', endpoint] : []), ...args], { maxBuffer: 256 * 1024 * 1024 })
  return {
    describe: () => `s3://${bucket}/${base}`,
    async put(key, file) { await aws(['s3api', 'put-object', '--bucket', bucket, '--key', k(key), '--body', file, '--output', 'json']) },
    async get(key, file) { await mkdir(dirname(file), { recursive: true }); await aws(['s3api', 'get-object', '--bucket', bucket, '--key', k(key), file, '--output', 'json']) },
    async list(p) {
      const { stdout } = await aws(['s3api', 'list-objects-v2', '--bucket', bucket, '--prefix', k(p), '--output', 'json'])
      const items = stdout.trim() ? (JSON.parse(stdout).Contents || []) : []
      return items.map(o => ({ key: base ? o.Key.slice(base.length + 1) : o.Key, size: o.Size })).sort((a, b) => a.key.localeCompare(b.key))
    },
    async remove(keys) {
      for (let i = 0; i < keys.length; i += 1000) {
        const f = join(tmpdir(), `arvklart-delete-${process.pid}-${i}.json`)
        await writeFile(f, JSON.stringify({ Objects: keys.slice(i, i + 1000).map(Key => ({ Key: k(Key) })), Quiet: true }))
        try { await aws(['s3api', 'delete-objects', '--bucket', bucket, '--delete', `file://${f}`, '--output', 'json']) } finally { await rm(f, { force: true }) }
      }
    },
  }
}

export function storeFromEnv(env = process.env) {
  if (env.BACKUP_LOCAL_DIR) return localStore(env.BACKUP_LOCAL_DIR)
  return s3Store({ bucket: env.BACKUP_S3_BUCKET, prefix: env.BACKUP_S3_PREFIX, endpoint: env.BACKUP_S3_ENDPOINT })
}

export async function getJson(store, key, tmp, fallback) {
  const f = join(tmp, key.replace(/\//g, '__'))
  try { await store.get(key, f) } catch (e) { if (fallback !== undefined) return fallback; throw e }
  return JSON.parse(await readFile(f, 'utf8'))
}
export async function putJson(store, key, value, tmp) {
  const f = join(tmp, key.replace(/\//g, '__'))
  await writeFile(f, JSON.stringify(value, null, 2) + '\n')
  await store.put(key, f)
}
