// Tidligere gaver (prior_gifts, 20261222120000_tidligere_gaver.sql): det arvelateren ga bort mens hen levde.
// Opplysningene står for seg ved summen per person og i protokollen. Arvklart trekker ingenting fra og vurderer
// ikke om en gave skal regnes med i arven (arveloven § 75; for gaver gitt før 2021 gamle arvelov § 38, jf. § 180).
// Ren logikk uten Supabase (testes med node --test); kallene til databasen står i priorGiftsApi.js.
import { L } from '../oversettelse/lang.js'
import { formatNOK, parseNOK } from '../oversettelse/format.js'

// Arvelaterens beskjed om å trekke gaven fra arven. Lagres på engelsk og oversettes ved visning.
export const ADVANCE = ['written', 'oral', 'no', 'unknown']

// Svarene i skjemaet
export const advanceLabel = a => ({
  written: L('Ja, skriftlig', 'Yes, in writing'),
  oral: L('Ja, muntlig', 'Yes, orally'),
  no: L('Nei', 'No'),
  unknown: L('Vet ikke', 'Don’t know'),
}[a] || L('Vet ikke', 'Don’t know'))

// I oversikten og protokollen
export const advanceText = a => ({
  written: L('arvelateren sa skriftlig at den skal trekkes fra arven', 'the deceased said in writing that it should be deducted from the inheritance'),
  oral: L('arvelateren sa muntlig at den skal trekkes fra arven', 'the deceased said orally that it should be deducted from the inheritance'),
  no: L('arvelateren sa at den ikke skal trekkes fra', 'the deceased said it should not be deducted'),
  unknown: L('ukjent om den skal trekkes fra', 'unknown whether it should be deducted'),
}[a] || L('ukjent om den skal trekkes fra', 'unknown whether it should be deducted'))

// «2015 · 250 000 kr da · arvelateren sa …». Ukjent år og verdi sies med ord; verdien er aldri 0 kr.
export function giftDetails(g) {
  const year = g.given_year ? String(g.given_year) : L('år ukjent', 'year unknown')
  const value = g.value_then !== null && g.value_then !== undefined && Number(g.value_then) > 0
    ? L(`${formatNOK(g.value_then)} da`, `${formatNOK(g.value_then)} at the time`)
    : L('verdi ukjent', 'value unknown')
  return `${year} · ${value} · ${advanceText(g.advance)}`
}

// Gavene gruppert per person, i rekkefølgen personene står på listen. En gave til en person som ikke lenger står
// der (bare mulig i eldre øyeblikksbilder), samles til slutt under en fast tekst.
export function giftsByHeir(gifts = [], heirs = []) {
  const groups = []
  for (const h of heirs) {
    const mine = gifts.filter(g => g.heir_id === h.id)
    if (mine.length) groups.push({ heir_id: h.id, name: h.name, gifts: mine })
  }
  const known = new Set(heirs.map(h => h.id))
  const rest = gifts.filter(g => !known.has(g.heir_id))
  if (rest.length) groups.push({ heir_id: null, name: L('Person som er fjernet fra listen', 'Person removed from the list'), gifts: rest })
  return groups
}

// Gitt før 2021: da gjelder andre regler (arveloven § 180)
export const givenBefore2021 = g => !!g.given_year && g.given_year < 2021

// Forklaringen ved gavene i oversikten, protokollen og på «Bo og familie»
export const priorGiftDisclaimer = () => L(
  'Registrert av familien. Arvklart trekker ingenting fra og vurderer ikke om en gave skal regnes med i arven. Det avhenger blant annet av hva arvelateren bestemte, og av når gaven ble gitt: for gaver gitt før 2021 gjelder eldre regler. Er dere usikre, bør dere få juridisk råd.',
  'Registered by the family. Arvklart deducts nothing and does not assess whether a gift should count towards the inheritance. That depends, among other things, on what the deceased decided and on when the gift was given: older rules apply to gifts given before 2021. If you are unsure, get legal advice.')

// Leser skjemaet: { ok: true, value: { heirId, description, year, value, advance, note } } eller { ok: false, error }.
// Tomt år og tom verdi betyr ukjent; 0 kr godtas ikke som verdi.
export function readGiftForm(form, { thisYear = new Date().getFullYear() } = {}) {
  const description = (form.description || '').trim()
  if (!form.heirId) return { ok: false, error: L('Velg hvem som fikk gaven.', 'Choose who received the gift.') }
  if (!description) return { ok: false, error: L('Skriv hva gaven var.', 'Write what the gift was.') }
  if (description.length > 300) return { ok: false, error: L('Beskrivelsen er for lang (høyst 300 tegn).', 'The description is too long (300 characters at most).') }
  const yearText = String(form.year ?? '').trim()
  let year = null
  if (yearText) {
    if (!/^\d{4}$/.test(yearText) || Number(yearText) < 1900 || Number(yearText) > thisYear) {
      return { ok: false, error: L(`Skriv året med fire sifre, fra 1900 til ${thisYear}.`, `Write the year with four digits, from 1900 to ${thisYear}.`) }
    }
    year = Number(yearText)
  }
  const valueText = String(form.value ?? '').trim()
  let value = null
  if (valueText) {
    value = parseNOK(valueText)
    if (value === null || value <= 0) {
      return { ok: false, error: L('Skriv verdien i kroner, eller la feltet stå tomt hvis den er ukjent.', 'Write the value in kroner, or leave the field empty if it is unknown.') }
    }
  }
  const note = (form.note || '').trim()
  if (note.length > 1000) return { ok: false, error: L('Merknaden er for lang (høyst 1000 tegn).', 'The note is too long (1000 characters at most).') }
  const advance = ADVANCE.includes(form.advance) ? form.advance : 'unknown'
  return { ok: true, value: { heirId: form.heirId, description, year, value, advance, note: note || null } }
}

// Skjemaet fylt ut fra en lagret gave (for «Endre»)
export const giftForm = (g = null) => ({
  heirId: g?.heir_id || '',
  description: g?.description || '',
  year: g?.given_year ? String(g.given_year) : '',
  value: g?.value_then ? String(Math.round(Number(g.value_then))) : '',
  advance: g?.advance || 'unknown',
  note: g?.note || '',
})

// Den som registrerte gaven, og administrator, kan endre og fjerne den (save_prior_gift / delete_prior_gift)
export const canEditGift = (g, { userId, isAdmin, isDemo }) => !isDemo && (isAdmin || (!!userId && g.created_by === userId))
