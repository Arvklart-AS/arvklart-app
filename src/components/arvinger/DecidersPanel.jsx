import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { L } from '../../lib/oversettelse/lang'
import { setMustApprove, confirmDeciderRemoval, addRepresentative, verifyRepresentative, revokeRepresentative } from '../../lib/fordeling/approval'
import { receivesItems } from '../../lib/fordeling/recipients'
import { names } from '../felles/Steps'

// «Hvem godkjenner fordelingen»: beslutningstakere på arvelisten og representanter (fullmakt/verge).
// Reglene håndheves i databasen (20261020_distribution_approval.sql):
//  • en arving kan selv ta seg ut; administrator kan bare be om det, og en annen beslutningstaker må bekrefte
//  • en representant registrert av administrator er ubekreftet til en annen beslutningstaker (ikke
//    representanten eller den som registrerte den) bekrefter den; ubekreftet representasjon kan ikke svare
// Koble egen konto: et medlem hvis e-post står på nøyaktig én arving som ikke er koblet, kan koble seg selv.
// Det går via join_estate() med boets kode, samme kontroll som når en arving blir med via invitasjonen
// (e-posten fra innloggingen). Administrator kan ikke koble andre, og kobler seg selv fra boksen øverst på siden (HeirsPage).
//
// Arvingene står allerede som kort øverst på siden (HeirsPage), med hvem som godkjenner. Her vises bare navnene i
// én setning; listen med valgene ligger sammenslått, og åpner seg selv når noe venter på et svar eller må rettes.
export default function DecidersPanel({ estateId, heirs, members, userId, userEmail, inviteCode, isAdmin, isDemo, onChanged, onToast }) {
  const [reps, setReps] = useState([])
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState(null) // { heirId, mode: 'remove' | 'self' }
  const [reason, setReason] = useState('')
  const [adding, setAdding] = useState(null) // heirId
  const [rep, setRep] = useState({ user: '', kind: 'fullmakt', basis: '' })
  const [open, setOpen] = useState(null) // listen: null til brukeren (eller noe som venter) har åpnet eller lukket den

  const loadReps = async () => {
    const { data } = await supabase.from('heir_representatives').select('id, heir_id, user_id, kind, basis, created_by, verified_at, verified_by').eq('estate_id', estateId).is('revoked_at', null)
    setReps(data || [])
  }
  useEffect(() => { loadReps() }, [estateId, heirs])

  const nameOf = id => members.find(m => m.user_id === id)?.profiles?.display_name || L('tidligere medlem', 'former member')
  const iAmDecider = heirs.some(h => h.user_id === userId && h.must_approve)
  const myEmail = (userEmail || '').trim().toLowerCase()
  const isMine = h => !!myEmail && (h.email || '').trim().toLowerCase() === myEmail
  const iAmLinked = heirs.some(h => h.user_id === userId)
  const myRows = heirs.filter(isMine)
  const run = async (fn, ok) => {
    setBusy(true)
    const { error } = await fn()
    setBusy(false)
    if (error) { onToast(error.message && !/^[A-Z_]+$/.test(error.message) ? error.message : L('Kunne ikke lagre. Prøv igjen.', 'Could not save. Please try again.'), 'error'); return false }
    onToast(ok); setAsking(null); setReason(''); setAdding(null); setRep({ user: '', kind: 'fullmakt', basis: '' })
    onChanged(); loadReps()
    return true
  }

  if (!heirs.length) return null

  const deciders = heirs.filter(h => h.must_approve)
  // Uten konto og uten bekreftet representant kan ingen godkjenne digitalt for personen
  const cannot = deciders.filter(h => !h.user_id && !reps.some(x => x.heir_id === h.id && x.user_id && x.verified_at))
  const attention = heirs.some(h => h.exclusion_requested_by) || reps.some(x => !x.user_id || !x.verified_at)
    || (!isAdmin && !isDemo && !iAmLinked && myRows.some(h => !h.user_id))

  return (
    <section className="a-sec" aria-labelledby="deciders-title">
      <h2 id="deciders-title">{L('Hvem godkjenner fordelingen', 'Who approves the distribution')}</h2>
      <p className="a-itxt">
        {deciders.length
          ? L(`Fordelingen er godkjent når ${names(deciders.map(h => h.name))} har godkjent den.`, `The distribution is approved when ${names(deciders.map(h => h.name))} ${deciders.length === 1 ? 'has' : 'have'} approved it.`)
          : L('Ingen på listen skal godkjenne fordelingen.', 'No one on the list is to approve the distribution.')}
      </p>
      {cannot.length > 0 && <p className="a-itxt a-muted">
        {L(`${names(cannot.map(h => h.name))} kan ikke godkjenne i Arvklart ennå. Inviter, registrer en representant, eller signer protokollen på papir.`, `${names(cannot.map(h => h.name))} cannot approve in Arvklart yet. Invite them, register a representative, or sign the record on paper.`)}
      </p>}
      <div className="a-dets">
        <details open={open ?? attention} onToggle={e => setOpen(e.currentTarget.open)}>
          <summary>{isAdmin && !isDemo ? L('Endre hvem som godkjenner og får gjenstander', 'Change who approves and receives items') : L('Vis hver arving', 'Show each heir')}</summary>
          <p className="a-note">{L('En representant (fullmektig eller verge) kan godkjenne for en arving når en annen av dem som godkjenner, har bekreftet det. Familien registrerer og bekrefter dette selv; Arvklart kontrollerer det ikke juridisk.', 'A representative (proxy or guardian) can approve for an heir once another of those who approve has confirmed it. The family registers and confirms this themselves; Arvklart does not check it legally.')}</p>
          <ul className="a-dlist">
            {heirs.map(h => {
              const r = reps.find(x => x.heir_id === h.id)
              const self = h.user_id && h.user_id === userId
              const canVerify = r && r.user_id && !r.verified_at && iAmDecider && r.user_id !== userId && r.created_by !== userId && !isDemo
              const canRevoke = r && (isAdmin || r.user_id === userId || self) && !isDemo
              const canConfirmRemoval = h.exclusion_requested_by && h.exclusion_requested_by !== userId && (iAmDecider || self) && !isDemo
              return (
                <li key={h.id}>
                  <div className="a-dtop">
                    <b>{h.name}</b>
                    <span className={h.must_approve ? 'a-dyes' : 'a-muted'}>{h.must_approve ? L('Skal godkjenne', 'Approves') : L('Godkjenner ikke', 'Does not approve')}</span>
                  </div>
                  {!h.user_id && !iAmLinked && !isAdmin && !isDemo && isMine(h) && myRows.length === 1 && inviteCode && (
                    <div className="a-dblk">
                      <p>{L('E-posten din står på denne arvingen. Koble kontoen din for å kunne godkjenne fordelingen.', 'Your email is on this heir. Link your account to be able to approve the distribution.')}</p>
                      <button type="button" className="a-btn a-sm" onClick={() => run(() => supabase.rpc('join_estate', { p_code: inviteCode }), L('Kontoen din er koblet til arvingen', 'Your account is linked to the heir'))} disabled={busy}>{L('Dette er meg – koble kontoen min', 'This is me – link my account')}</button>
                    </div>
                  )}
                  {!h.user_id && !iAmLinked && !isAdmin && isMine(h) && myRows.length > 1 && (
                    <p className="a-dwarn">{L('E-posten din står på flere arvinger, så Arvklart kan ikke vite hvem av dem du er. Rett e-posten på arvingen som ikke er deg, eller registrer en representant.', 'Your email is on several heirs, so Arvklart cannot tell which of them you are. Correct the email on the heir who is not you, or register a representative.')}</p>
                  )}
                  {h.exclusion_requested_by && <p className="a-dwarn">{L(`Det er bedt om at ${h.name} ikke skal godkjenne: «${h.exclusion_reason}». Gjelder først når en annen beslutningstaker bekrefter.`, `It has been requested that ${h.name} should not approve: «${h.exclusion_reason}». Takes effect only when another decision-maker confirms.`)}</p>}
                  <p>{h.user_id ? L('Har konto', 'Has an account') : L('Ingen konto koblet ennå', 'No account linked yet')}{' · '}
                    {receivesItems(h) ? L('Kan få gjenstander', 'Can receive items') : L('Får ikke gjenstander', 'Does not receive items')}
                    {isAdmin && !isDemo && <>{' · '}<button type="button" className="a-linkbtn" aria-label={receivesItems(h) ? L(`Endre: ${h.name} skal ikke få gjenstander`, `Change: ${h.name} should not receive items`) : L(`Endre: ${h.name} kan få gjenstander`, `Change: ${h.name} can receive items`)}
                      onClick={() => run(() => supabase.rpc('set_receives_items', { p_heir: h.id, p_value: !receivesItems(h) }), receivesItems(h) ? L(`${h.name} får ikke gjenstander`, `${h.name} does not receive items`) : L(`${h.name} kan få gjenstander`, `${h.name} can receive items`))} disabled={busy}>{L('Endre', 'Change')}</button></>}
                  </p>
                  {r && !r.user_id && <p className="a-dwarn">{L('Representantens konto er slettet. Representasjonen er bevart i historikken, men kan ikke brukes.', 'The representative\'s account has been deleted. The representation is kept in the history, but cannot be used.')}</p>}
                  {r && r.user_id && <p>{L(`${nameOf(r.user_id)} er registrert som ${r.kind === 'verge' ? 'verge' : 'fullmektig'} (${r.basis}). `, `${nameOf(r.user_id)} is registered as ${r.kind === 'verge' ? 'guardian' : 'proxy'} (${r.basis}). `)}
                    <strong>{r.verified_at ? L('Bekreftet av en annen beslutningstaker i Arvklart.', 'Confirmed by another decision-maker in Arvklart.') : L('Ubekreftet – kan ikke svare før en annen beslutningstaker bekrefter.', 'Unconfirmed – cannot respond until another decision-maker confirms.')}</strong>
                    {r.verified_at && L(' Bekreftelsen betyr at familien godtar representasjonen. Arvklart har ikke kontrollert fullmakten eller vergemålet juridisk.', ' The confirmation means the family accepts the representation. Arvklart has not checked the power of attorney or guardianship legally.')}</p>}

                  <div className="a-rowb">
                    {canConfirmRemoval && <button type="button" className="a-ghost a-sm" onClick={() => run(() => confirmDeciderRemoval(h.id), L('Bekreftet', 'Confirmed'))} disabled={busy}>{L(`Bekreft at ${h.name} ikke skal godkjenne`, `Confirm that ${h.name} does not approve`)}</button>}
                    {canVerify && <button type="button" className="a-ghost a-sm" onClick={() => run(() => verifyRepresentative(r.id), L('Representasjonen er bekreftet', 'The representation has been confirmed'))} disabled={busy}>{L('Bekreft representasjonen', 'Confirm the representation')}</button>}
                    {canRevoke && <button type="button" className="a-ghost a-sm" onClick={() => run(() => revokeRepresentative(r.id), L('Representasjonen er trukket', 'The representation has been withdrawn'))} disabled={busy}>{L('Trekk representasjonen', 'Withdraw the representation')}</button>}
                    {h.must_approve && self && !isDemo && !h.exclusion_requested_by && <button type="button" className="a-ghost a-sm" onClick={() => setAsking({ heirId: h.id, mode: 'self' })}>{L('Jeg skal ikke godkjenne fordelingen', 'I will not approve the distribution')}</button>}
                    {h.must_approve && isAdmin && !self && !isDemo && !h.exclusion_requested_by && <button type="button" className="a-ghost a-sm" onClick={() => setAsking({ heirId: h.id, mode: 'remove' })}>{L('Be om at arvingen ikke skal godkjenne', 'Request that this heir does not approve')}</button>}
                    {!h.must_approve && (isAdmin || self) && !isDemo && <button type="button" className="a-ghost a-sm" onClick={() => run(() => setMustApprove(h.id, true), L('Arvingen skal godkjenne fordelingen', 'The heir approves the distribution'))} disabled={busy}>{L('Skal godkjenne fordelingen', 'Should approve the distribution')}</button>}
                    {h.must_approve && isAdmin && !isDemo && !r && <button type="button" className="a-ghost a-sm" onClick={() => setAdding(h.id)}>{L('Registrer representant', 'Register representative')}</button>}
                  </div>

                  {asking?.heirId === h.id && (
                    <div className="a-dform">
                      <div className="a-f"><label htmlFor={`ex-${h.id}`}>{L('Begrunnelse (vises for alle)', 'Reason (visible to everyone)')}</label>
                        <input id={`ex-${h.id}`} className="a-inp" value={reason} onChange={e => setReason(e.target.value)} maxLength={500} /></div>
                      <div className="a-rowb">
                        <button type="button" className="a-btn a-sm" disabled={busy || reason.trim().length < 3} onClick={() => run(() => setMustApprove(h.id, false, reason), asking.mode === 'self' ? L('Du godkjenner ikke fordelingen', 'You do not approve the distribution') : L('Forespørselen er registrert. En annen beslutningstaker må bekrefte.', 'The request is registered. Another decision-maker must confirm.'))}>{L('Lagre', 'Save')}</button>
                        <button type="button" className="a-ghost a-sm" onClick={() => setAsking(null)}>{L('Avbryt', 'Cancel')}</button>
                      </div>
                    </div>
                  )}
                  {adding === h.id && (
                    <div className="a-dform">
                      <div className="a-f"><label htmlFor={`rep-user-${h.id}`}>{L('Hvem representerer arvingen?', 'Who represents the heir?')}</label>
                        <select id={`rep-user-${h.id}`} className="a-inp" value={rep.user} onChange={e => setRep(r0 => ({ ...r0, user: e.target.value }))}>
                          <option value="">{L('Velg et medlem', 'Choose a member')}</option>
                          {members.filter(m => m.user_id !== h.user_id).map(m => <option key={m.user_id} value={m.user_id}>{m.profiles?.display_name}</option>)}
                        </select></div>
                      <div className="a-f"><label htmlFor={`rep-kind-${h.id}`}>{L('Type', 'Type')}</label>
                        <select id={`rep-kind-${h.id}`} className="a-inp" value={rep.kind} onChange={e => setRep(r0 => ({ ...r0, kind: e.target.value }))}>
                          <option value="fullmakt">{L('Fullmakt', 'Power of attorney')}</option>
                          <option value="verge">{L('Verge (f.eks. for mindreårig)', 'Guardian (e.g. for a minor)')}</option>
                        </select></div>
                      <div className="a-f"><label htmlFor={`rep-basis-${h.id}`}>{L('Grunnlag (f.eks. skriftlig fullmakt datert …, eller vergemål)', 'Basis (e.g. written power of attorney dated …, or guardianship)')}</label>
                        <input id={`rep-basis-${h.id}`} className="a-inp" value={rep.basis} onChange={e => setRep(r0 => ({ ...r0, basis: e.target.value }))} maxLength={1000} /></div>
                      <p className="a-note">{L('Ved mindreårige, interessekonflikt eller usikker fullmakt kan det være nødvendig med særskilt avklaring, for eksempel verge oppnevnt av statsforvalteren. Familiens bekreftelse i Arvklart er ikke en juridisk kontroll.', 'For minors, conflicts of interest or uncertain authority, a separate clarification may be needed, for example a guardian appointed by the county governor. The family\'s confirmation in Arvklart is not a legal check.')}</p>
                      {rep.user === userId && <p className="a-dwarn">{L('Du registrerer deg selv som representant. Det vises for alle og må bekreftes av en annen beslutningstaker.', 'You are registering yourself as representative. This is visible to everyone and must be confirmed by another decision-maker.')}</p>}
                      <div className="a-rowb">
                        <button type="button" className="a-btn a-sm" disabled={busy || !rep.user || rep.basis.trim().length < 10} onClick={() => run(() => addRepresentative(h.id, rep.user, rep.kind, rep.basis), L('Representanten er registrert. En annen beslutningstaker må bekrefte.', 'The representative is registered. Another decision-maker must confirm.'))}>{L('Registrer', 'Register')}</button>
                        <button type="button" className="a-ghost a-sm" onClick={() => setAdding(null)}>{L('Avbryt', 'Cancel')}</button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </details>
      </div>
    </section>
  )
}
