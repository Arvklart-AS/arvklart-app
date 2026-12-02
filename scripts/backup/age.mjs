// Kryptering med age (https://age-encryption.org): alt som legges i lageret, krypteres til de offentlige nøklene
// i BACKUP_AGE_RECIPIENTS. De private nøklene finnes bare hos founderne (offline), aldri i GitHub eller i lageret,
// så en lekket lagernøkkel eller CI-hemmelighet gir ingen tilgang til innholdet.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'

const run = promisify(execFile)

export function recipientsFromEnv(env = process.env) {
  const list = (env.BACKUP_AGE_RECIPIENTS || '').split(/[\s,]+/).filter(Boolean)
  if (!list.length) throw new Error('BACKUP_AGE_RECIPIENTS mangler (offentlige age-nøkler, age1…)')
  for (const r of list) if (!/^age1[0-9a-z]{58}$/.test(r)) throw new Error(`Ugyldig age-mottaker: ${r.slice(0, 12)}…`)
  return list
}

export async function encrypt(input, output, recipients) {
  await run('age', [...recipients.flatMap(r => ['-r', r]), '-o', output, input])
}

// age skriver ikke ut noe før autentiseringen av hver blokk er i orden, og avslutter med feil ved endret innhold.
export async function decrypt(input, output, identityFile) {
  await run('age', ['-d', '-i', identityFile, '-o', output, input])
}

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = createHash('sha256')
    createReadStream(file).on('error', reject).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex')))
  })
}
