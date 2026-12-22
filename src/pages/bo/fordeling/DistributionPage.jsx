import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase, fetchAll } from '../../../lib/supabase'
import { getItemsWithResponses } from '../../../lib/bo/heirResponsesApi'
import { loadStatusExtras } from '../../../lib/bo/decisions'
import { decidingMembers, getUndecided } from '../../../lib/bo/estateProgress'
import { estateFacts } from '../../../lib/bo/estateSteps'
import { L } from '../../../lib/oversettelse/lang'
import { summarizeDistribution, snapshotInput, assignmentNotes } from '../../../lib/fordeling/distributionSummary'
import { makeNameOf } from '../../../lib/fordeling/eventText'
import { heirStatusText } from '../../../lib/fordeling/approval'
import { dispositionLabel } from '../../../lib/fordeling/dispositionLabels'
import { bequestDisclaimer } from '../../../lib/fordeling/bequest'
import { giftDetails, priorGiftDisclaimer } from '../../../lib/fordeling/priorGifts'
import { loadPriorGifts } from '../../../lib/fordeling/priorGiftsApi'
import { loadClaims } from '../../../lib/fordeling/ownershipApi'
import { ownershipDisclaimer, spouseDisclaimer, spouseRole, spouseKindOf } from '../../../lib/fordeling/ownership'
import ApprovalPanel from '../../../components/fordeling/ApprovalPanel'
import OverviewTable from '../../../components/fordeling/OverviewTable'
import { StepTop, PageHead, StatusIcon } from '../../../components/felles/Steps'

const count = n => L(`${n} ${n === 1 ? 'gjenstand' : 'gjenstander'}`, `${n} ${n === 1 ? 'item' : 'items'}`)
const firstName = n => (n || '').trim().split(/\s+/)[0] || n
const listNames = list => list.slice(0, 4).map(i => i.title).join(', ') + (list.length > 4 ? L(` og ${list.length - 4} til`, ` and ${list.length - 4} more`) : '')

// Steg 4 «Godkjenning og avslutting» (/estate/:id/fordeling, app-designet fra 11.12.2026): hva som gjenstår før
// forslaget kan legges frem (hver «Venter»-knapp åpner en forklaring med status og vei videre), utkastet til
// protokoll per arving, forslag og godkjenning (F6), og protokollen som PDF (utkast, endelig fra det godkjente
// forslaget, eller papirversjon når forslaget ikke kan godkjennes digitalt). Verdiutjevningen er beslutningsstøtte.
export default function DistributionPage({ session, onToast, isDemo }) {
  const { id } = useParams()
  const [data, setData] = useState(null)
  const [proposal, setProposal] = useState({ version: null, status: null })
  const [info, setInfo] = useState(null) // 'svar' | 'flere' | 'ingen': forklaringen som er åpen

  const load = async () => {
    const [{ data: items }, extras, { data: estate }, { data: mem }, { data: gifts }, { data: claims }] = await Promise.all([
      getItemsWithResponses(id), loadStatusExtras(id),
      supabase.from('estates').select('name, split_mode, shares_confirmed, status').eq('id', id).maybeSingle(),
      supabase.from('estate_members').select('role').eq('estate_id', id).eq('user_id', session.user.id).maybeSingle(),
      loadPriorGifts(id), loadClaims(id),
    ])
    setData({ items: items || [], members: extras.members, heirs: extras.heirs, passes: extras.passes, estate, isAdmin: mem?.role === 'admin', priorGifts: gifts || [], claims: claims || [] })
  }
  useEffect(() => { load() }, [id])

  if (!data) return <div className="a-side"><p className="a-empty" role="status">{L('Laster…', 'Loading…')}</p></div>
  const s = summarizeDistribution(data)
  const userId = session.user.id
  const f = estateFacts({ userId, items: data.items, extras: data })
  const nameOf = makeNameOf(data.members)
  const { version, status } = proposal

  // Endelig protokoll lages fra det godkjente forslaget; papirversjon fra forslaget når det ikke kan godkjennes digitalt
  const pdfKind = isDemo ? 'demo' : status?.state === 'approved' ? 'final' : status?.state === 'not_digitally_approvable' ? 'paper' : 'draft'
  const pdfLabel = { final: L('Last ned godkjent protokoll (PDF)', 'Download the approved record (PDF)'), paper: L('Last ned protokoll for signering på papir (PDF)', 'Download the record for signing on paper (PDF)'),
    draft: L('Last ned utkast (PDF)', 'Download draft (PDF)'), demo: L('Last ned utkast (PDF)', 'Download draft (PDF)') }[pdfKind]
  const download = async () => {
    try {
      const { buildDistributionPdf } = await import('../../../lib/fordeling/distributionPdf')
      const fromSnapshot = (pdfKind === 'final' || pdfKind === 'paper') && version?.snapshot
      const summary = fromSnapshot ? summarizeDistribution(snapshotInput(version.snapshot)) : s
      const deciders = (status?.heirs || []).map(h => ({ name: h.name, statusText: pdfKind === 'paper' ? null : heirStatusText(h, nameOf),
        representation: h.representative ? L(`${h.representative.kind === 'verge' ? 'Verge' : 'Fullmektig'}: ${nameOf(h.representative.user_id)}. Registrert i Arvklart og bekreftet av en annen beslutningstaker; fullmakten eller vergemålet er ikke kontrollert juridisk av Arvklart.`, `${h.representative.kind === 'verge' ? 'Guardian' : 'Proxy'}: ${nameOf(h.representative.user_id)}. Registered in Arvklart and confirmed by another decision-maker; the power of attorney or guardianship has not been checked legally by Arvklart.`) : null }))
      // Hvordan hver gjenstand ble tildelt (metode, antall loddtrekninger), fra loggen som ingen kan endre.
      // Protokollen fra et forslag tar bare med det som var skjedd da forslaget ble lagt frem.
      const { data: events } = await fetchAll(() => supabase.from('estate_events').select('id, item_id, kind, data, actor, created_at')
        .eq('estate_id', id).in('kind', ['assigned', 'lottery_draw']).order('id'))
      const notes = assignmentNotes(events || [], { before: fromSnapshot ? version.created_at : null })
      const doc = buildDistributionPdf({ estateName: data.estate?.name, summary, kind: pdfKind, version, deciders, notes })
      doc.save(`${pdfKind === 'final' ? L('fordeling-godkjent', 'distribution-approved') : pdfKind === 'paper' ? L('fordeling-til-signering', 'distribution-for-signing') : L('fordeling-utkast', 'distribution-draft')}-${new Date().toISOString().slice(0, 10)}.pdf`)
    } catch {
      onToast(L('Kunne ikke lage PDF-en. Prøv igjen.', 'Could not create the PDF. Please try again.'), 'error')
    }
  }

  // Hva som gjenstår før forslaget kan legges frem. Manglende svar regnes aldri som «nei takk».
  const need = {
    svar: !f.allAnswered,
    flere: !f.allAnswered || s.pending.length > 0,
    ingen: !f.allAnswered || s.unwanted.undecided.length > 0 || s.unanswered.length > 0,
  }
  const todo = [
    ['svar', L('Alle må svare på gjenstandene', 'Everyone must answer on the items')],
    ['flere', L('Det som ønskes må fordeles', 'What is wanted must be distributed')],
    ['ingen', L('Det ingen vil ha må bestemmes', 'What no one wants must be decided')],
  ].filter(([k]) => need[k])
  const open = info && need[info] ? info : null
  const mineMissing = f.mine > 0
  const answerLink = `/estate/${id}/gjenstander?vis=venter&visning=en`
  const deciders = (status?.heirs || [])
  const myTurn = deciders.some(h => (h.user_id === userId || h.representative?.user_id === userId) && h.decision !== 'approve')
    && status && !status.approved_at && !status.outdated && !status.authority_changed && data.estate?.status !== 'closed'

  let line
  if (todo.length) line = { kind: 'wait', label: L('Venter', 'Waiting'), body: todo.map(([k, t]) => (
    <button key={k} type="button" className="a-ghost a-sm a-pib" aria-expanded={open === k} aria-controls="p-info" onClick={() => setInfo(open === k ? null : k)}>
      {t}<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
    </button>
  )) }
  else if (!version) line = { kind: 'todo', label: L('Klar', 'Ready'),
    body: <span className="a-cw">{data.isAdmin ? L('Alt er fordelt. Forslaget kan legges frem.', 'Everything is distributed. The proposal can be made.') : L('Alt er fordelt. Venter på at administratoren legger frem forslaget.', 'Everything is distributed. Waiting for the administrator to make the proposal.')}</span>,
    act: data.isAdmin && data.estate?.status !== 'closed' && <a className="a-btn a-sm" href="#godkjenning">{L('Legg frem forslaget →', 'Make the proposal →')}</a> }
  else if (status?.state === 'approved' && !status?.outdated) line = { kind: 'ok', label: L('Godkjent', 'Approved'), body: <span className="a-cw">{L('Alle har godkjent fordelingen.', 'Everyone has approved the distribution.')}</span> }
  else if (status?.outdated || status?.authority_changed) line = { kind: 'wait', label: L('Venter', 'Waiting'),
    body: <span className="a-cw">{L('Fordelingen er endret. Forslaget må legges frem på nytt.', 'The distribution has changed. The proposal must be made again.')}</span>,
    act: data.isAdmin && <a className="a-btn a-sm" href="#godkjenning">{L('Legg frem på nytt →', 'Propose again →')}</a> }
  else line = { kind: 'wait', label: L('Venter', 'Waiting'),
    body: <>
      <span className="a-cw">{L('Godkjenning:', 'Approval:')}</span>
      {deciders.map((h, i) => (
        <span key={h.heir_id} style={{ display: 'contents' }}>
          {i > 0 && <span className="a-cs" aria-hidden="true">|</span>}
          <span className="a-cw">{h.user_id === userId ? L('Du', 'You') : firstName(h.name)} {h.decision === 'approve' ? <span className="a-ck" aria-label={L('godkjent', 'approved')}>✓</span> : <b>{h.decision === 'object' ? L('ikke enig', 'disagrees') : L('ikke godkjent', 'not approved')}</b>}</span>
        </span>
      ))}
    </>,
    act: myTurn && <a className="a-btn a-sm" href="#godkjenning">{L('Godkjenn →', 'Approve →')}</a> }

  // Forklaringen bak hver «Venter»-knapp: hva som gjenstår, status og veien videre
  let panel = null
  if (open === 'svar') {
    const openItems = f.openCount
    const undecided = getUndecided(data.items, data.members, data.passes, data.heirs)
    const rows = decidingMembers(data.members, data.heirs).map(m => ({
      id: m.user_id, name: m.user_id === userId ? L('Du', 'You') : firstName(m.profiles?.display_name || L('En arving', 'An heir')),
      missing: undecided.find(u => u.member.user_id === m.user_id)?.items.length || 0,
    }))
    panel = {
      h: L('Alle må svare på gjenstandene', 'Everyone must answer on the items'),
      txt: L('Før gjenstandene kan fordeles, må alle arvingene ha svart «Vil ha» eller «Nei takk» på hver gjenstand. Da vet dere hva som ønskes av én, av flere eller av ingen.', 'Before the items can be distributed, every heir must have answered «Want» or «No thanks» on each item. Then you know what is wanted by one, by several or by no one.'),
      stat: rows.map(r => <li key={r.id}><span>{r.name}</span>{r.missing ? <b className="pw">{L(`${openItems - r.missing} av ${openItems} besvart`, `${openItems - r.missing} of ${openItems} answered`)}</b> : <b className="pd">✓ {L('Ferdig', 'Done')}</b>}</li>),
      act: mineMissing ? <Link className="a-btn a-sm" to={answerLink}>{L('Svar på gjenstandene →', 'Answer on the items →')}</Link> : <Link className="a-btn a-sm" to={`/estate/${id}/gjenstander`}>{L('Gå til Gjenstander →', 'Go to Items →')}</Link>,
    }
  } else if (open === 'flere') {
    const assigned = data.items.filter(i => i.status === 'assigned').length
    panel = {
      h: L('Det som ønskes må fordeles', 'What is wanted must be distributed'),
      txt: L('Det bare én ønsker, tildeles den personen. Når flere ønsker seg den samme gjenstanden, leser dere begrunnelsene og snakker sammen. Blir dere ikke enige, fordeles den med en metode alle kan godta, for eksempel loddtrekning.', 'What only one person wants is assigned to that person. When several want the same item, you read the reasons and talk. If you cannot agree, it is distributed with a method everyone can accept, such as a lottery.'),
      stat: f.allAnswered ? <>
        <li><span>{L('Ønsket, men ikke tildelt', 'Wanted, but not assigned')}</span><b className="pw">{count(s.pending.length)}</b></li>
        <li><span>{L('Tildelt', 'Assigned')}</span><b className="pd">{count(assigned)}</b></li>
        {s.pending.length > 0 && <li className="pl">{listNames(s.pending)}</li>}
      </> : <li><span>{L('Status', 'Status')}</span><b className="pw">{L('Kan starte når alle har svart', 'Can start when everyone has answered')}</b></li>,
      act: f.allAnswered || !mineMissing ? <Link className="a-btn a-sm" to={`/estate/${id}/conflicts`}>{L('Gå til Fordel →', 'Go to Distribute →')}</Link> : <Link className="a-btn a-sm" to={answerLink}>{L('Svar på gjenstandene først →', 'Answer on the items first →')}</Link>,
    }
  } else if (open === 'ingen') {
    const u = s.unwanted, all = u.sell.length + u.donate.length + u.discard.length + u.undecided.length
    panel = {
      h: L('Det ingen vil ha må bestemmes', 'What no one wants must be decided'),
      txt: L('Gjenstander som ingen ønsker seg, må også få en plan. Dere velger for eksempel å selge, gi bort eller kaste dem, slik at alt i boet er avklart.', 'Items no one wants also need a plan. You choose for example to sell, give away or discard them, so everything in the estate is settled.'),
      stat: f.allAnswered ? <>
        <li><span>{L('Ingen vil ha', 'No one wants')}</span><b>{count(all)}</b></li>
        <li><span>{L('Bestemt', 'Decided')}</span><b className="pd">{all - u.undecided.length}</b></li>
        <li><span>{L('Gjenstår', 'Remaining')}</span><b className="pw">{u.undecided.length}</b></li>
        {u.undecided.length > 0 && <li className="pl">{listNames(u.undecided)}</li>}
        {/* Ubesvart er aldri «nei takk»: uten ønsker, men noen på listen har ikke kunnet svare */}
        {s.unanswered.length > 0 && <li><span>{L('Ingen ønsker ennå, men ikke alle har svart', 'No wishes yet, but not everyone has answered')}</span><b className="pw">{count(s.unanswered.length)}</b></li>}
        {s.unanswered.length > 0 && <li className="pl">{listNames(s.unanswered)}</li>}
      </> : <li><span>{L('Status', 'Status')}</span><b className="pw">{L('Kan starte når alle har svart', 'Can start when everyone has answered')}</b></li>,
      act: f.allAnswered || !mineMissing ? <Link className="a-btn a-sm" to={`/estate/${id}/ingen-vil-ha`}>{L('Gå til Fordel →', 'Go to Distribute →')}</Link> : <Link className="a-btn a-sm" to={answerLink}>{L('Svar på gjenstandene først →', 'Answer on the items first →')}</Link>,
    }
  }

  const decided = [...s.unwanted.sell, ...s.unwanted.donate, ...s.unwanted.discard]
  const unconfirmedRows = s.perHeir.filter(h => h.unconfirmed)

  return (
    <div className="a-side">
      <StepTop estateId={id} userId={userId} isDemo={isDemo} step={4} />
      <PageHead eye={L('Steg 4', 'Step 4')} title={L('Godkjenning og avslutting', 'Approval and closing')}
        intro={L('Her ser dere hele fordelingen samlet: hvem som får hva, og hva det er verdt. Når alt er avklart, legger administratoren frem forslaget. Fordelingen er ferdig når alle har godkjent den, og protokollen kan lastes ned som PDF.',
          'Here you see the whole distribution together: who gets what, and what it is worth. When everything is settled, the administrator makes the proposal. The distribution is done when everyone has approved it, and the record can be downloaded as a PDF.')} />

      <div className="a-sec" style={{ gap: '16px' }}>
        <div className="a-cline a-stable" role="status">
          <span className="a-cl">
            <span className={`a-vlab ${line.kind}`}><StatusIcon kind={line.kind} /><span>{line.label}</span></span>
            {line.body}
          </span>
          {line.act}
        </div>
        {panel && (
          <div className="a-pinfo" id="p-info">
            <button type="button" className="a-pix" aria-label={L('Lukk', 'Close')} onClick={() => setInfo(null)}>×</button>
            <h3>{panel.h}</h3>
            <p>{panel.txt}</p>
            <ul className="a-pst">{panel.stat}</ul>
            <div>{panel.act}</div>
          </div>
        )}
      </div>

      <section className="a-sec" aria-labelledby="utkast">
        <div className="a-eyerow" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <h2 id="utkast">{L('Utkast til protokoll', 'Draft record')}</h2>
          <button type="button" className="a-ghost a-sm" onClick={download}>{pdfLabel}</button>
        </div>
        {!s.hasRecipients && (
          <div className="a-box">
            <p className="a-itxt" style={{ margin: '0 0 6px' }}>{L('Ingen er registrert som mottakere ennå. Legg inn personene som skal få gjenstander – også dem som ikke har konto i Arvklart.', 'No one is registered as a recipient yet. Add the people who will receive items – including those without an Arvklart account.')}</p>
            <Link className="a-linkbtn" to={`/estate/${id}/heirs`}>{L('Legg inn mottakere', 'Add recipients')}</Link>
          </div>
        )}
        <OverviewTable s={s} pdfNote />
        {s.bequeathed.length > 0 && (
          <div>
            <p className="a-itxt" style={{ margin: 0 }}><strong>{L('Testamentert:', 'Left by will:')}</strong>{' '}
              {s.bequeathed.map((b, n) => <span key={b.item.id}>{n > 0 && ', '}<Link to={`/estate/${id}/item/${b.item.id}`}>{b.item.title}</Link> ({L('til', 'to')} {b.name})</span>)}</p>
            <p className="a-note" style={{ margin: '4px 0 0' }}>{bequestDisclaimer()}</p>
          </div>
        )}
        {/* Krav på eierskap: på vent (ikke avklart) eller hører ikke til boet; utenfor summene */}
        {(s.disputed.length > 0 || s.notEstate.length > 0) && (
          <div>
            {s.disputed.length > 0 && (
              <p className="a-itxt" style={{ margin: 0 }}><strong>{L('På vent, noen gjør krav på dem:', 'On hold, someone claims them:')}</strong>{' '}
                {s.disputed.map((b, n) => <span key={b.item.id}>{n > 0 && ', '}<Link to={`/estate/${id}/item/${b.item.id}#eierskap`}>{b.item.title}</Link> ({b.spouse ? L(`${b.name}, ${spouseRole(b.spouseKind)}, vil overta den`, `${b.name}, ${spouseRole(b.spouseKind)}, wants to take it over`) : b.name})</span>)}</p>
            )}
            {s.notEstate.length > 0 && (
              <p className="a-itxt" style={{ margin: s.disputed.length ? '4px 0 0' : 0 }}><strong>{L('Hører ikke til boet:', 'Not part of the estate:')}</strong>{' '}
                {s.notEstate.map((b, n) => <span key={b.item.id}>{n > 0 && ', '}<Link to={`/estate/${id}/item/${b.item.id}#eierskap`}>{b.item.title}</Link> ({L('tilhører', 'belongs to')} {b.name})</span>)}</p>
            )}
            <p className="a-note" style={{ margin: '4px 0 0' }}>{ownershipDisclaimer()}</p>
            {s.disputed.some(b => b.spouse) && <p className="a-note" style={{ margin: '4px 0 0' }}>{spouseDisclaimer(spouseKindOf(s.disputed))}</p>}
          </div>
        )}
        {/* Tidligere gaver: opplysninger ved siden av summene, aldri trukket fra */}
        {s.priorGifts.length > 0 && (
          <div>
            <p className="a-itxt" style={{ margin: 0 }}><strong>{L('Tidligere gaver:', 'Earlier gifts:')}</strong></p>
            <ul className="a-itxt" style={{ margin: '4px 0 0', paddingLeft: '18px' }}>
              {s.priorGifts.flatMap(gr => gr.gifts.map(g => <li key={g.id}>{gr.name}: {g.description} ({giftDetails(g)})</li>))}
            </ul>
            <p className="a-note" style={{ margin: '4px 0 0' }}>{priorGiftDisclaimer()} <Link to={`/estate/${id}/heirs#gaver`}>{L('Se gavene under «Bo og familie»', 'See the gifts under «Estate and family»')}</Link></p>
          </div>
        )}
        {decided.length > 0 && (
          <p className="a-itxt" style={{ margin: 0 }}><strong>{L('Ingen vil ha:', 'No one wants:')}</strong> {decided.map(i => `${i.title} (${dispositionLabel(i.disposition).toLowerCase()})`).join(', ')}</p>
        )}
        {unconfirmedRows.map(h => (
          <div key={h.user_id || 'slettet'} className="a-box">
            <p className="a-itxt" style={{ margin: '0 0 6px' }}>{h.user_id
              ? L(`Tildelt kontoen til ${h.name}, men ikke bekreftet som en person på listen. Bekreft hvem som skal ha gjenstanden:`, `Assigned to ${h.name}'s account, but not confirmed as a person on the list. Confirm who should have the item:`)
              : L('Kontoen gjenstanden var tildelt, er slettet. Bekreft hvem som skal ha gjenstanden:', 'The account the item was assigned to has been deleted. Confirm who should have the item:')}</p>
            <p className="a-itxt" style={{ margin: 0 }}>{h.items.map((i, n) => <span key={i.id}>{n > 0 && ', '}<Link to={`/estate/${id}/item/${i.id}`}>{i.title}</Link></span>)}</p>
          </div>
        ))}
      </section>

      <ApprovalPanel estateId={id} userId={userId} isAdmin={data.isAdmin} isDemo={isDemo} closed={data.estate?.status === 'closed'}
        items={data.items} nameOf={nameOf} onVersion={(v, st) => setProposal({ version: v, status: st })} onToast={onToast} />
    </div>
  )
}
