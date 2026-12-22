import { useEffect, useState } from 'react'
import { L, locale } from '../../lib/oversettelse/lang'
import { latestVersion, versionStatus, proposeDistribution, respondDistribution, stateLabel, heirStatusText } from '../../lib/fordeling/approval'
import { unconfirmedAssignments } from '../../lib/fordeling/recipients'
import { Link } from 'react-router-dom'
import { Ini } from '../felles/Steps'
import { inPlay, isBequeathed } from '../../lib/fordeling/bequest'
import { isDisputed, isNotEstate } from '../../lib/fordeling/ownership'

// Godkjenning av fordelingen (F6). Administrator legger frem et forslag; hver beslutningstaker godkjenner
// eller sier fra selv (eller via en bekreftet representant). Reglene håndheves i databasen. Godkjenningene er
// registrert i Arvklart av innloggede brukere, uten identitetsverifisering med BankID. Uavklarte gjenstander
// omfattes ikke. Utseendet følger app-designet fra 11.12.2026 (klassene i src/lib/utseende/appCss.js).
export default function ApprovalPanel({ estateId, userId, isAdmin, isDemo, closed, items, nameOf, onVersion, onToast }) {
  const [version, setVersion] = useState(null)
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [objecting, setObjecting] = useState(null) // heir_id som skriver innsigelse
  const [reason, setReason] = useState('')
  const [itemId, setItemId] = useState('')
  const [loaded, setLoaded] = useState(false)

  const load = async () => {
    const { data: v } = await latestVersion(estateId)
    setVersion(v || null)
    const { data: st } = v ? await versionStatus(v.id) : { data: null }
    setStatus(st || null)
    onVersion?.(v || null, st || null)
    setLoaded(true)
  }
  useEffect(() => { load() }, [estateId])

  const propose = async () => {
    setBusy(true)
    const { error } = await proposeDistribution(estateId)
    setBusy(false)
    if (error) {
      onToast(/bekreftet person/.test(error.message || '')
        ? L('Noen gjenstander er tildelt uten en bekreftet person på listen. Bekreft mottakeren på gjenstanden først.', 'Some items are assigned without a confirmed person on the list. Confirm the recipient on the item first.')
        : L('Kunne ikke legge frem forslaget. Sjekk at arvelisten har beslutningstakere.', 'Could not propose the distribution. Check that the list of heirs has decision-makers.'), 'error')
      return
    }
    onToast(L('Forslaget er lagt frem. Alle beslutningstakerne kan nå svare.', 'The proposal has been made. All decision-makers can now respond.'))
    load()
  }
  const respond = async (heirId, decision) => {
    setBusy(true)
    const { error } = await respondDistribution(version.id, heirId, decision, decision === 'object' ? reason : null, decision === 'object' && itemId ? itemId : null)
    setBusy(false)
    if (error) {
      const msg = /utdatert/.test(error.message || '') ? L('Forslaget er utdatert. Administrator må legge frem en ny versjon.', 'The proposal is outdated. The administrator must make a new version.')
        : L('Kunne ikke registrere svaret. Prøv igjen.', 'Could not register the response. Please try again.')
      onToast(msg, 'error'); return
    }
    setObjecting(null); setReason(''); setItemId('')
    onToast(decision === 'approve' ? L('Godkjenningen din er registrert', 'Your approval has been registered') : L('Innsigelsen din er registrert', 'Your objection has been registered'))
    load()
  }

  if (!loaded) return null
  const mine = (status?.heirs || []).filter(h => h.user_id === userId || h.representative?.user_id === userId)
  const canRespond = status && !status.approved_at && !status.outdated && !status.authority_changed && !closed
  const unsettled = version ? (version.snapshot?.items || []).filter(i => (inPlay(i) && !i.disposition) || (i.status !== 'assigned' && isDisputed(i))).length : 0
  const link = `${window.location.origin}/estate/${estateId}/fordeling`
  const shareText = L(`Fordelingen av innbo og løsøre er lagt frem i Arvklart. Se over og godkjenn eller si fra her: ${link}`, `The division of household contents has been proposed in Arvklart. Review it and approve or object here: ${link}`)

  // Alle tildelinger må ha en bekreftet person før et forslag kan legges frem (håndheves i databasen)
  const unconfirmed = unconfirmedAssignments(items)
  const confirmFirst = isAdmin && !closed && unconfirmed.length > 0 && (
    <div>
      <p className="a-itxt" style={{ margin: 0 }}>{L(`Før forslaget kan legges frem, må familien bekrefte hvem som skal ha ${unconfirmed.length === 1 ? 'denne gjenstanden' : `disse ${unconfirmed.length} gjenstandene`}. De er tildelt en konto som ikke er bekreftet som en person på listen:`,
        `Before the proposal can be made, the family must confirm who should have ${unconfirmed.length === 1 ? 'this item' : `these ${unconfirmed.length} items`}. They are assigned to an account that is not confirmed as a person on the list:`)}</p>
      <ul className="a-itxt" style={{ paddingLeft: '18px', margin: '4px 0 0' }}>
        {unconfirmed.map(i => <li key={i.id}><Link to={`/estate/${estateId}/item/${i.id}`}>{i.title}</Link></li>)}
      </ul>
    </div>
  )
  // Databasen tillater et forslag når som helst. Er ingenting fordelt, er det ikke noe å godkjenne, så knappen
  // vises ikke. Er noe ikke avklart, er den ikke hovedknappen, og det sies at det ikke blir med.
  // Testamenterte gjenstander og de som ikke hører til boet, er avklart, men fordeles ikke: de alene gir ingenting
  // å godkjenne. Gjenstander noen gjør krav på, står på vent og er ikke avklart.
  const left = items.filter(i => (inPlay(i) && !i.disposition) || (i.status !== 'assigned' && isDisputed(i))).length
  const nothing = left + items.filter(i => i.status !== 'assigned' && (isBequeathed(i) || isNotEstate(i))).length === items.length
  const nothingYet = <p className="a-itxt a-muted" style={{ margin: 0 }}>{L('Forslaget kan legges frem når dere har fordelt noe.', 'The proposal can be made when you have distributed something.')}</p>
  const reproposable = status?.outdated || status?.authority_changed || status?.state === 'objected'

  return (
    <section aria-labelledby="approval-title" id="godkjenning" className="a-sec a-box" style={{ scrollMarginTop: '72px' }}>
      <h2 id="approval-title">{L('Godkjenning', 'Approval')}</h2>
      <p className="a-itxt a-muted" style={{ margin: 0 }}>
        {L('Fordelingen er godkjent når alle beslutningstakerne har godkjent den. Godkjenningen registreres i Arvklart med innloggingen din (e-post og passord). Arvklart verifiserer ikke identitet med BankID.',
          'The distribution is approved when all decision-makers have approved it. The approval is registered in Arvklart with your sign-in (email and password). Arvklart does not verify identity with BankID.')}
      </p>

      {!version ? (
        <>
          <p className="a-itxt" style={{ margin: 0 }}>{L('Ingen forslag er lagt frem ennå.', 'No proposal has been made yet.')}</p>
          {confirmFirst}
          {isAdmin && !closed && (nothing ? nothingYet : <>
            {left > 0 && <p className="a-itxt" style={{ margin: 0 }}>{L(`${left} ${left === 1 ? 'gjenstand' : 'gjenstander'} er ikke avklart. Legger du frem forslaget nå, blir ${left === 1 ? 'den' : 'de'} ikke med i godkjenningen.`, `${left} ${left === 1 ? 'item is' : 'items are'} not settled. If you make the proposal now, ${left === 1 ? 'it' : 'they'} will not be covered by the approval.`)}</p>}
            <div><button type="button" className={left > 0 ? 'a-ghost' : 'a-btn'} onClick={propose} disabled={busy || unconfirmed.length > 0}>{L('Legg frem forslaget', 'Propose the distribution')}</button></div>
          </>)}
        </>
      ) : (
        <div role="status" className="a-sec" style={{ gap: '10px' }}>
          <p className="a-itxt" style={{ margin: 0 }}>
            <strong className={status?.state === 'approved' ? 'a-ok' : ''}>{stateLabel(status?.state)}</strong>{' · '}
            <span className="a-muted">{L(`Versjon ${version.version_no}, lagt frem ${new Date(version.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })}`, `Version ${version.version_no}, proposed ${new Date(version.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })}`)} · {L(`${status?.approved} av ${status?.required} har godkjent`, `${status?.approved} of ${status?.required} have approved`)}</span>
          </p>
          {unsettled > 0 && <p className="a-itxt" style={{ margin: 0, fontWeight: 700 }}>{L(`Delvis fordeling: ${unsettled} ${unsettled === 1 ? 'gjenstand er' : 'gjenstander er'} ikke avklart og omfattes ikke av godkjenningen.`, `Partial distribution: ${unsettled} ${unsettled === 1 ? 'item is' : 'items are'} not settled and not covered by the approval.`)}</p>}
          {status?.outdated && <p className="a-itxt a-dwarn" style={{ margin: 0 }}>{status.approved_at
            ? L('Fordelingen er endret etter at den ble godkjent. Den godkjente versjonen er lagret som dokumentasjon, men endringene krever en ny versjon som alle godkjenner.', 'The distribution has changed since it was approved. The approved version is kept as documentation, but the changes require a new version that everyone approves.')
            : L('Fordelingen er endret etter at forslaget ble lagt frem. Alle må godkjenne en ny versjon.', 'The distribution has changed since the proposal was made. Everyone must approve a new version.')}</p>}
          {status?.authority_changed && !status?.outdated && <p className="a-itxt a-dwarn" style={{ margin: 0 }}>{L('E-post eller representasjon er endret etter at forslaget ble lagt frem. Administrator må legge frem en ny versjon før noen kan svare.', 'An email address or representation has changed since the proposal was made. The administrator must propose a new version before anyone can respond.')}</p>}
          {status?.state === 'not_digitally_approvable' && <p className="a-itxt" style={{ margin: 0 }}>{L('Minst én beslutningstaker har ikke konto og ingen bekreftet representant. Forslaget kan ikke godkjennes digitalt; last ned protokollen for signering på papir, eller inviter arvingen.', 'At least one decision-maker has no account and no confirmed representative. The proposal cannot be approved digitally; download the record for signing on paper, or invite the heir.')}</p>}
          {status?.deleted_accounts > 0 && <p className="a-itxt" style={{ margin: 0 }}>{L(`${status.deleted_accounts === 1 ? 'Ett svar' : `${status.deleted_accounts} svar`} ble registrert av en konto som senere er slettet. Registreringen er bevart.`, `${status.deleted_accounts === 1 ? 'One response was' : `${status.deleted_accounts} responses were`} registered by an account that has since been deleted. The registration is kept.`)}</p>}

          <ul className="a-glist">
            {(status?.heirs || []).map((h, i) => (
              <li key={h.heir_id}>
                <span><Ini name={h.name} index={i} /> <strong>{h.name}</strong></span>
                <span className={h.decision === 'approve' ? 'a-ok' : h.decision === 'object' ? 'a-dwarn' : 'a-muted'}>{h.decision === 'approve' ? '✓ ' : ''}{heirStatusText(h, nameOf)}</span>
              </li>
            ))}
          </ul>

          {canRespond && mine.map(h => (
            <div key={h.heir_id} className="a-sec" style={{ gap: '8px', borderTop: '1px solid var(--rule)', paddingTop: '12px' }}>
              <p className="a-itxt" style={{ margin: 0, fontWeight: 700 }}>
                {h.user_id === userId ? L('Ditt svar', 'Your response') : L(`Svar for ${h.name} (som registrert representant)`, `Respond for ${h.name} (as registered representative)`)}
              </p>
              <p className="a-itxt" style={{ margin: 0 }}>{L('Godkjenningen gjelder fordelingen slik den står i denne versjonen. Det som ikke er avklart, omfattes ikke.', 'The approval applies to the distribution as it stands in this version. What is not settled is not covered.')}</p>
              {objecting === h.heir_id ? (
                <div className="a-dform">
                  <div className="a-f">
                    <label htmlFor={`obj-${h.heir_id}`}>{L('Hva er du ikke enig i?', 'What do you disagree with?')}</label>
                    <textarea id={`obj-${h.heir_id}`} className="a-inp" value={reason} onChange={e => setReason(e.target.value)} maxLength={2000} rows={3} style={{ padding: '10px' }} />
                  </div>
                  <div className="a-f">
                    <label htmlFor={`obj-item-${h.heir_id}`}>{L('Gjelder det en bestemt gjenstand? (valgfritt)', 'Is it about a specific item? (optional)')}</label>
                    <select id={`obj-item-${h.heir_id}`} className="a-inp" value={itemId} onChange={e => setItemId(e.target.value)}>
                      <option value="">{L('Ingen bestemt gjenstand', 'No specific item')}</option>
                      {items.map(i => <option key={i.id} value={i.id}>{i.title}</option>)}
                    </select>
                  </div>
                  <div className="a-rowb">
                    <button type="button" className="a-btn" onClick={() => respond(h.heir_id, 'object')} disabled={busy || reason.trim().length < 3}>{L('Send innsigelsen', 'Send the objection')}</button>
                    <button type="button" className="a-ghost" onClick={() => setObjecting(null)}>{L('Avbryt', 'Cancel')}</button>
                  </div>
                </div>
              ) : (
                <div className="a-rowb">
                  {h.decision !== 'approve' && <button type="button" className="a-btn" onClick={() => respond(h.heir_id, 'approve')} disabled={busy}>{L('Godkjenn fordelingen', 'Approve the distribution')}</button>}
                  <button type="button" className="a-ghost" onClick={() => setObjecting(h.heir_id)} disabled={busy}>{L('Jeg er ikke enig', 'I disagree')}</button>
                </div>
              )}
            </div>
          ))}

          {canRespond && !mine.length && !isDemo && (status?.heirs || []).some(h => !h.user_id) && (
            <p className="a-itxt" style={{ margin: 0 }}>{L('Står du på arvelisten, men kan ikke svare? Koble kontoen din til arvingen under «Bo og familie» («Dette er meg»).', 'Are you on the list of heirs but cannot respond? Link your account to the heir under «Estate and family» («This is me»).')}</p>
          )}

          {isDemo && mine.some(h => h.decision === 'approve') && status?.state !== 'approved' && (
            <p className="a-itxt" style={{ margin: 0, fontStyle: 'italic' }}>{L('I et ekte bo må alle arvingene godkjenne selv. Demoen legger ikke inn svar for de andre.', 'In a real estate every heir must approve themselves. The demo does not add responses for the others.')}</p>
          )}

          {reproposable && confirmFirst}
          {isAdmin && !closed && reproposable && nothing && nothingYet}
          <div className="a-rowb">
            {isAdmin && !closed && reproposable && !nothing && unconfirmed.length === 0 && <button type="button" className="a-btn" onClick={propose} disabled={busy}>{L('Legg frem ny versjon', 'Propose a new version')}</button>}
            {!status?.approved_at && (
              <>
                <a className="a-ghost a-sm" href={`mailto:?subject=${encodeURIComponent(L('Fordelingen i Arvklart', 'The distribution in Arvklart'))}&body=${encodeURIComponent(shareText)}`}>{L('Del lenke på e-post', 'Share link by email')}</a>
                <a className="a-ghost a-sm" href={`sms:?&body=${encodeURIComponent(shareText)}`}>{L('Del lenke på SMS', 'Share link by SMS')}</a>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
