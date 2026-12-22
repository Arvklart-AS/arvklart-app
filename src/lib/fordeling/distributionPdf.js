// Protokoll for fordelingen av innbo og løsøre som PDF (F5/F6).
//
// kind:
//   'draft'  – utkast fra slik det står nå (vannmerke UTKAST)
//   'final'  – fra en godkjent versjon, med de registrerte godkjenningene
//   'paper'  – forslaget kan ikke godkjennes digitalt (f.eks. arving uten konto): signaturfelt på papir
//   'demo'   – demoen (vannmerke DEMO), aldri en ekte fordeling
// Godkjenninger beskrives som registrert i Arvklart av innloggede brukere (e-post og passord), uten
// identitetsverifisering med BankID. Vi sier ikke noe om juridisk gyldighet.
// Det som ikke er avklart, står for seg og omfattes ikke av godkjenningen.
import { jsPDF } from 'jspdf'
import { L, locale } from '../oversettelse/lang.js'
import { formatNOK } from '../oversettelse/format.js'
import { itemValue } from './distribution.js'
import { diffText, noteText } from './distributionSummary.js'
import { dispositionLabel } from './dispositionLabels.js'
import { bequestDisclaimer } from './bequest.js'
import { giftDetails, priorGiftDisclaimer } from './priorGifts.js'
import { ownershipDisclaimer, outcomeLabel, spouseDisclaimer, spouseRole, spouseLaw, spouseKindOf } from './ownership.js'

const BLEKK = '#1F2326' // produktpaletten (lys), som i appen
const SKIFER = '#575B5E'
const STREK = '#CFC8BA'

// Standardfontene i PDF støtter bare Latin-1/WinAnsi
const clean = s => String(s ?? '').replace(/[^\u0000-ÿ–—‘’“”•…€]/g, '')
const fmtDate = v => new Date(v).toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' })

// notes: assignmentNotes() fra fordelingsloggen (valgfri) – hvordan hver gjenstand ble tildelt
export function buildDistributionPdf({ estateName, summary, kind = 'draft', generatedAt = new Date(), version = null, deciders = [], notes = null }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const M = 20
  const W = doc.internal.pageSize.getWidth() - M * 2
  const BOTTOM = doc.internal.pageSize.getHeight() - M
  let y = M
  const ensure = h => { if (y + h > BOTTOM) { doc.addPage(); y = M } }
  const text = (str, { size = 10, color = BLEKK, bold = false, indent = 0, gap = 1.5 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color)
    const lineH = size * 0.42
    for (const line of doc.splitTextToSize(clean(str), W - indent)) { ensure(lineH); doc.text(line, M + indent, y + lineH * 0.8); y += lineH }
    y += gap
  }
  const rule = () => { ensure(4); doc.setDrawColor(STREK).setLineWidth(0.3).line(M, y, M + W, y); y += 4 }
  const heading = str => { y += 4; ensure(14); text(str, { size: 13, color: BLEKK, bold: true, gap: 1 }); rule() }
  const value = i => (itemValue(i) === null ? L('uten fordelingsverdi', 'no distribution value') : formatNOK(itemValue(i)))

  text(L('Fordeling av innbo og løsøre', 'Division of household contents'), { size: 18, color: BLEKK, bold: true, gap: 1 })
  text(estateName || '', { size: 13, color: BLEKK, gap: 2 })
  const status = {
    draft: L('UTKAST – ikke godkjent. Viser fordelingen slik den står nå.', 'DRAFT – not approved. Shows the distribution as it stands now.'),
    final: L(`Godkjent versjon: alle beslutningstakerne har registrert sin godkjenning i Arvklart${version?.approved_at ? ` (fullført ${fmtDate(version.approved_at)})` : ''}. Protokollen dokumenterer denne versjonen.`,
      `Approved version: all decision-makers have registered their approval in Arvklart${version?.approved_at ? ` (completed ${fmtDate(version.approved_at)})` : ''}. This record documents this version.`),
    paper: L('Ikke godkjent digitalt. Forslaget må godkjennes og signeres på papir av alle beslutningstakerne.', 'Not approved digitally. The proposal must be approved and signed on paper by all decision-makers.'),
    demo: L('DEMO – ikke en ekte fordeling.', 'DEMO – not a real distribution.'),
  }[kind]
  text(status, { bold: true, color: BLEKK, gap: 1 })
  text(`${L('Laget', 'Generated')} ${fmtDate(generatedAt)}${version ? ` · ${L('versjon', 'version')} ${version.version_no} (${L('lagt frem', 'proposed')} ${fmtDate(version.created_at)})` : ''}`, { color: SKIFER, gap: 2 })
  text(L('Verdiene er fordelingsverdier familien har satt, adskilt fra AI-anslag. Verdiutjevningen er beslutningsstøtte, ikke en juridisk fasit. Godkjenningene er registrert i Arvklart av innloggede brukere (e-post og passord). Arvklart verifiserer ikke identitet med BankID. Fullmakter og vergemål er registrert og bekreftet av familien selv; Arvklart har ikke kontrollert dem.',
    'The values are distribution values set by the family, separate from AI estimates. The value balance is decision support, not a legal answer. Approvals are registered in Arvklart by signed-in users (email and password). Arvklart does not verify identity with BankID. Powers of attorney and guardianships are registered and confirmed by the family itself; Arvklart has not checked them.'), { size: 9, color: SKIFER, gap: 2 })

  const unanswered = summary.unanswered || []
  // Personer på listen som ikke er med i boet, har ikke kunnet registrere ønsker (bare kjent fra dagens data)
  const outside = summary.withoutAccount || []
  if (outside.length) {
    const names = outside.map(h => h.name).join(', ')
    text(L(`${names} står på listen, men er ikke med i boet i Arvklart og har ikke registrert ønsker der.`,
      `${names} ${outside.length === 1 ? 'is' : 'are'} on the list, but ${outside.length === 1 ? 'has' : 'have'} not joined the estate in Arvklart and ${outside.length === 1 ? 'has' : 'have'} not registered wishes there.`), { bold: true, color: BLEKK, gap: 2 })
  }
  // Svar som administrator eller en bekreftet representant har registrert for personer uten konto
  for (const p of summary.proxyAnswers || []) {
    const by = p.by.length ? p.by.join(', ') : L('et medlem', 'a member')
    text(L(`For ${p.name} er ${p.count} svar («vil ha» eller «nei takk») registrert av ${by}, ikke av ${p.name} selv.`,
      `For ${p.name}, ${p.count} ${p.count === 1 ? 'answer' : 'answers'} («want» or «no thanks») ${p.count === 1 ? 'was' : 'were'} registered by ${by}, not by ${p.name}.`), { color: BLEKK, gap: 2 })
  }
  const notSettled = summary.pending.length + summary.unwanted.undecided.length + unanswered.length
  if (notSettled) {
    text(L(`Delvis fordeling: ${notSettled} ${notSettled === 1 ? 'gjenstand er' : 'gjenstander er'} ikke avklart og omfattes ikke av denne fordelingen (se siste avsnitt).`,
      `Partial distribution: ${notSettled} ${notSettled === 1 ? 'item is' : 'items are'} not settled and not covered by this distribution (see the last section).`), { bold: true, color: BLEKK, gap: 2 })
  }

  heading(L('Gjenstander per arving', 'Items per heir'))
  if (!summary.weighted) text(L('Arveandelene er ikke bekreftet for innbo og løsøre, så protokollen viser ikke avvik fra noen andel. Verdien av innboet er ikke hele arveoppgjøret.',
    'The inheritance shares have not been confirmed for household contents, so the record shows no deviation from any share. The value of the contents is not the whole estate settlement.'), { size: 9, color: SKIFER, gap: 1.5 })
  for (const h of summary.perHeir) {
    text(`${h.name}: ${h.items.length} ${h.items.length === 1 ? L('gjenstand', 'item') : L('gjenstander', 'items')} · ${formatNOK(h.sum)}${h.unknown ? ` + ${h.unknown} ${L('uten verdi', 'without value')}` : ''}`, { bold: true, color: BLEKK, gap: 0.5 })
    const vs = summary.totalKnown > 0 ? diffText(h, summary) : null
    if (vs) text(vs, { size: 9, color: SKIFER, gap: 0.8 })
    for (const i of h.items) {
      const how = noteText(notes?.get(i.id))
      text(`• ${i.title} – ${value(i)}${how ? ` (${how})` : ''}`, { indent: 4, gap: 0.3 })
    }
    y += 2
  }

  const bequeathed = summary.bequeathed || []
  if (bequeathed.length) {
    heading(L('Testamenterte gjenstander', 'Items left by will'))
    text(bequestDisclaimer(), { size: 9, color: SKIFER, gap: 1.5 })
    for (const b of bequeathed) {
      const v = itemValue(b.item)
      const to = b.outside ? L(`${b.name} (står ikke på listen)`, `${b.name} (not on the list)`) : b.name
      text(`• ${b.item.title} – ${L('til', 'to')} ${to}${v === null ? '' : ` · ${formatNOK(v)}`}`, { indent: 4, gap: 0.3 })
      if (b.note) text(b.note, { indent: 8, size: 9, color: SKIFER, gap: 0.3 })
    }
    y += 2
  }

  // Krav på eierskap: på vent (ikke avklart, fordeles ikke) og gjenstander som ikke hører til boet
  const disputed = summary.disputed || []
  const notEstate = summary.notEstate || []
  if (disputed.length || notEstate.length) {
    heading(L('Krav på eierskap', 'Ownership claims'))
    text(ownershipDisclaimer(), { size: 9, color: SKIFER, gap: 1.5 })
    if (disputed.some(b => b.spouse)) text(spouseDisclaimer(spouseKindOf(disputed)), { size: 9, color: SKIFER, gap: 1.5 })
    const who = b => b.outside ? L(`${b.name} (står ikke på listen)`, `${b.name} (not on the list)`) : b.name
    if (disputed.length) {
      text(L(`På vent, ikke avklart (${disputed.length})`, `On hold, not settled (${disputed.length})`), { bold: true, color: BLEKK, gap: 0.5 })
      for (const b of disputed) {
        text(b.spouse
          ? `• ${b.item.title} – ${L(`${who(b)} (${spouseRole(b.spouseKind)}) vil overta den (${spouseLaw(b.spouseKind)})`, `${who(b)} (${spouseRole(b.spouseKind)}) wants to take it over (${spouseLaw(b.spouseKind)})`)}`
          : `• ${b.item.title} – ${L('krav fra', 'claimed by')} ${who(b)}`, { indent: 4, gap: 0.3 })
        if (b.reason) text(`«${b.reason}»`, { indent: 8, size: 9, color: SKIFER, gap: 0.3 })
        if (b.proposed) text(L(`Foreslått, ikke bekreftet: ${outcomeLabel(b.proposed, b.spouse ? 'spouse_right' : null, b.spouseKind || 'unclear')}`, `Proposed, not confirmed: ${outcomeLabel(b.proposed, b.spouse ? 'spouse_right' : null, b.spouseKind || 'unclear')}`), { indent: 8, size: 9, color: SKIFER, gap: 0.3 })
      }
      y += 2
    }
    if (notEstate.length) {
      text(L(`Hører ikke til boet (${notEstate.length})`, `Not part of the estate (${notEstate.length})`), { bold: true, color: BLEKK, gap: 0.5 })
      for (const b of notEstate) {
        text(`• ${b.item.title} – ${L('tilhører', 'belongs to')} ${who(b)}`, { indent: 4, gap: 0.3 })
        if (b.reason) text(`«${b.reason}»`, { indent: 8, size: 9, color: SKIFER, gap: 0.3 })
      }
      y += 2
    }
  }

  // Tidligere gaver: registrert av familien, står for seg og trekkes aldri fra
  const giftGroups = summary.priorGifts || []
  if (giftGroups.length) {
    heading(L('Tidligere gaver', 'Earlier gifts'))
    text(priorGiftDisclaimer(), { size: 9, color: SKIFER, gap: 1.5 })
    for (const gr of giftGroups) {
      text(gr.name, { bold: true, color: BLEKK, gap: 0.5 })
      for (const g of gr.gifts) {
        text(`• ${g.description} (${giftDetails(g)})`, { indent: 4, gap: 0.3 })
        if (g.note) text(g.note, { indent: 8, size: 9, color: SKIFER, gap: 0.3 })
      }
      y += 2
    }
  }

  heading(L('Gjenstander ingen ønsker', 'Items no one wants'))
  for (const d of ['sell', 'donate', 'discard']) {
    const list = summary.unwanted[d]
    if (!list.length) continue
    text(`${dispositionLabel(d)} (${list.length})`, { bold: true, color: BLEKK, gap: 0.5 })
    for (const i of list) text(`• ${i.title}`, { indent: 4, gap: 0.3 })
    y += 2
  }
  if (!['sell', 'donate', 'discard'].some(d => summary.unwanted[d].length)) text(L('Ingen.', 'None.'), { color: SKIFER })

  if (notSettled) {
    heading(L('Ikke avklart – omfattes ikke av godkjenningen', 'Not settled – not covered by the approval'))
    for (const i of summary.pending) text(`• ${i.title} – ${L('ønskes av', 'wanted by')} ${(i.interests || []).length}`, { indent: 4, gap: 0.3 })
    for (const i of summary.unwanted.undecided) text(`• ${i.title} – ${L('alle har sagt nei takk; ikke bestemt', 'everyone has said no thanks; not decided')}`, { indent: 4, gap: 0.3 })
    // Manglende svar er aldri «nei takk»
    for (const i of unanswered) text(`• ${i.title} – ${L('ingen har meldt ønske ennå; ikke alle har svart', 'no one has registered a wish yet; not everyone has answered')}`, { indent: 4, gap: 0.3 })
  }

  if (deciders.length) {
    heading(kind === 'paper' ? L('Godkjenning og signatur', 'Approval and signature') : L('Beslutningstakere og godkjenninger', 'Decision-makers and approvals'))
    for (const d of deciders) {
      text(d.name, { bold: true, color: BLEKK, gap: 0.3 })
      if (d.statusText) text(d.statusText, { size: 9, gap: 0.3 })
      if (d.representation) text(d.representation, { size: 9, color: SKIFER, gap: 0.3 })
      if (kind === 'paper') { y += 8; ensure(10); doc.setDrawColor(BLEKK).line(M, y, M + 90, y); y += 4; text(L('Signatur og dato', 'Signature and date'), { size: 8, color: SKIFER }) }
      y += 2
    }
  }

  // Vannmerke på hver side for utkast og demo
  if (kind === 'draft' || kind === 'demo') {
    const mark = kind === 'demo' ? 'DEMO' : L('UTKAST', 'DRAFT')
    for (let p = 1; p <= doc.getNumberOfPages(); p++) {
      doc.setPage(p)
      doc.setFont('helvetica', 'bold').setFontSize(70).setTextColor('#EAE5DA')
      doc.text(mark, 50, 200, { angle: 35 })
    }
  }
  return doc
}
