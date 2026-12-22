// Omstridt eierskap på gjenstandssiden (20261223120000_omstridt_eierskap.sql, src/lib/fordeling/ownership.js).
// Alle i boet kan melde at gjenstanden ikke hører til boet, også på vegne av andre. Gjenstanden står da på vent.
// Den som meldte kravet, eller administrator, foreslår en avklaring; en annen beslutningstaker bekrefter den (ikke
// den som foreslo, og ikke den som gjør krav). Den som meldte kravet, eller den det gjelder, kan trekke det.
import { useEffect, useState } from 'react'
import { L, locale } from '../../lib/oversettelse/lang'
import { loadItemClaims, addClaim, proposeClaimOutcome, confirmClaimOutcome, withdrawClaim } from '../../lib/fordeling/ownershipApi'
import { claimant, claimRights, canBeConfirmed, outcomeLabel, ownershipDisclaimer, hasClaim } from '../../lib/fordeling/ownership'
import { isBequeathed } from '../../lib/fordeling/bequest'

const date = iso => iso ? new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) : ''

// heirs: personene på listen (id, name, user_id, must_approve); members: medlemmene (user_id, profiles.display_name)
export default function OwnershipPanel({ item, heirs, members, userId, isAdmin, isDemo, onChanged, onToast }) {
  const [claims, setClaims] = useState([])
  const [mode, setMode] = useState(null) // null | 'add' | 'propose'
  const [kind, setKind] = useState('heir')
  const [heirId, setHeirId] = useState('')
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')
  const [outcome, setOutcome] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const reload = async () => {
    const { data } = await loadItemClaims(item.id)
    setClaims(data || [])
  }
  useEffect(() => { reload() }, [item.id, item.ownership_status])

  const active = claims.find(c => c.status === 'open' || c.status === 'accepted') || null
  const earlier = claims.filter(c => c !== active)
  const nameOf = uid => uid === userId ? L('deg', 'you') : (members.find(m => m.user_id === uid)?.profiles?.display_name || L('et tidligere medlem', 'a former member'))

  const blocked = item.status === 'assigned'
    ? L('Gjenstanden er tildelt. Mener noen at den ikke hører til boet, må tildelingen angres først.', 'The item is assigned. If someone thinks it is not part of the estate, the assignment must be undone first.')
    : isBequeathed(item)
      ? L('Gjenstanden er registrert som testamentert.', 'The item is registered as left by will.')
      : item.disposition
        ? L('Gjenstanden har et valg under «Ingen vil ha». Fjern valget først hvis noen gjør krav på den.', 'The item has a choice under «No one wants». Remove the choice first if someone claims it.')
        : null

  // Uten krav og uten mulighet til å melde et, er det ingenting å vise
  if (!active && !earlier.length && (isDemo || blocked) && !hasClaim(item)) return null

  const run = async (call, done) => {
    setBusy(true)
    const { error } = await call()
    setBusy(false)
    if (error) {
      onToast(L('Kunne ikke lagre. Last siden på nytt og prøv igjen.', 'Could not save. Reload the page and try again.'), 'error')
      return
    }
    setMode(null)
    onToast(done)
    await reload()
    onChanged()
  }

  const submitAdd = e => {
    e.preventDefault()
    const args = kind === 'heir' ? { heirId: heirId || null } : { name: name.trim() || null }
    if ((!args.heirId && !args.name) || !reason.trim()) return
    run(() => addClaim(item.id, { ...args, reason: reason.trim() }), L('Kravet er registrert. Gjenstanden står på vent.', 'The claim is registered. The item is on hold.'))
  }
  const submitPropose = e => {
    e.preventDefault()
    if (!outcome) return
    run(() => proposeClaimOutcome(active.id, outcome, note.trim() || null), L('Avklaringen er foreslått. En annen beslutningstaker må bekrefte den.', 'The outcome is proposed. Another decision-maker must confirm it.'))
  }

  const rights = claimRights(active, { userId, isAdmin, isDemo, heirs })
  const who = active ? claimant(active, heirs) : null
  const startAdd = () => { setKind('heir'); setHeirId(''); setName(''); setReason(''); setMode('add') }
  const startPropose = () => { setOutcome(active.proposed_outcome || ''); setNote(active.proposed_note || ''); setMode('propose') }

  return (
    <section className="a-isec" aria-labelledby="eierskap" id="eierskap">
      <div className="a-eyerow">
        <h2 id="eierskap" className="a-eye a-nol">{L('Eierskap', 'Ownership')}</h2>
        {!active && !isDemo && !blocked && mode !== 'add' && (
          <button type="button" className="a-ghost a-sm" onClick={startAdd}>{L('Hører ikke til boet?', 'Not part of the estate?')}</button>
        )}
      </div>

      {active && (
        <div role="status">
          <p>
            <b>{active.status === 'accepted'
              ? L(`Tilhører ${who.name}, ikke boet`, `Belongs to ${who.name}, not the estate`)
              : L(`På vent: ${who.name} gjør krav på den`, `On hold: ${who.name} claims it`)}</b>
            {who.outside && <span className="a-muted"> {L('(står ikke på listen i boet)', '(not on the list in the estate)')}</span>}
          </p>
          <p>«{active.reason}»</p>
          <p className="a-muted">{L(`Meldt av ${nameOf(active.created_by)} ${date(active.created_at)}.`, `Reported by ${nameOf(active.created_by)} on ${date(active.created_at)}.`)}</p>
          {active.status === 'accepted' && (
            <p className="a-muted">{L(`Avklart: ${outcomeLabel('accepted')}. Foreslått av ${nameOf(active.proposed_by)}, bekreftet av ${nameOf(active.decided_by)} ${date(active.decided_at)}.`,
              `Settled: ${outcomeLabel('accepted')}. Proposed by ${nameOf(active.proposed_by)}, confirmed by ${nameOf(active.decided_by)} on ${date(active.decided_at)}.`)}</p>
          )}
          {active.status === 'open' && (active.proposed_outcome ? (
            <p className="a-box">
              <strong>{L(`Foreslått av ${nameOf(active.proposed_by)}: ${outcomeLabel(active.proposed_outcome)}.`, `Proposed by ${nameOf(active.proposed_by)}: ${outcomeLabel(active.proposed_outcome)}.`)}</strong>
              {active.proposed_note && <> «{active.proposed_note}»</>}{' '}
              {canBeConfirmed(active, heirs)
                ? L('Det gjelder først når en annen beslutningstaker bekrefter det – ikke den som foreslo det, og ikke den som gjør krav på gjenstanden.', 'It only applies once another decision-maker confirms it – not the person who proposed it, and not the person claiming the item.')
                : L('Ingen andre beslutningstakere med konto kan bekrefte det, så det kan ikke avklares digitalt. Gjenstanden står på vent.', 'No other decision-maker with an account can confirm it, so it cannot be settled digitally. The item stays on hold.')}
            </p>
          ) : (
            <p className="a-note">{L('Gjenstanden fordeles ikke, og ingen kan melde ønske om den, før kravet er avklart. Den som meldte kravet, eller administrator, foreslår en avklaring, og en annen beslutningstaker bekrefter den.',
              'The item is not distributed, and no one can register a wish for it, until the claim is settled. The person who reported it, or the administrator, proposes an outcome, and another decision-maker confirms it.')}</p>
          ))}
          {active.status === 'open' && mode !== 'propose' && (rights.propose || rights.confirm || rights.withdraw) && (
            <div className="a-rowb" style={{ marginTop: '8px' }}>
              {rights.confirm && (
                <button type="button" className="a-btn a-sm" disabled={busy} onClick={() => run(() => confirmClaimOutcome(active.id), L('Avklaringen er bekreftet', 'The outcome is confirmed'))}>
                  {active.proposed_outcome === 'accepted' ? L('Bekreft: hører ikke til boet', 'Confirm: not part of the estate') : L('Bekreft: fordeles som før', 'Confirm: distributed as before')}
                </button>
              )}
              {rights.propose && (
                <button type="button" className="a-ghost a-sm" disabled={busy} onClick={startPropose}>
                  {active.proposed_outcome ? L('Endre forslaget', 'Change the proposal') : L('Foreslå avklaring', 'Propose an outcome')}
                </button>
              )}
              {rights.withdraw && (
                <button type="button" className="a-ghost a-sm a-rust" disabled={busy} onClick={() => run(() => withdrawClaim(active.id), L('Kravet er trukket', 'The claim was withdrawn'))}>
                  {L('Trekk kravet', 'Withdraw the claim')}
                </button>
              )}
            </div>
          )}
          {active.status === 'open' && active.proposed_outcome && !rights.confirm && rights.confirmBlocked === 'proposer' && (
            <p className="a-muted">{L('Du foreslo avklaringen, så en annen beslutningstaker må bekrefte den.', 'You proposed the outcome, so another decision-maker must confirm it.')}</p>
          )}
          {active.status === 'open' && active.proposed_outcome && rights.confirmBlocked === 'claimant' && (
            <p className="a-muted">{L('Kravet gjelder deg, så en annen beslutningstaker må bekrefte avklaringen.', 'The claim concerns you, so another decision-maker must confirm the outcome.')}</p>
          )}
          <p className="a-note">{ownershipDisclaimer()}</p>
        </div>
      )}

      {!active && mode !== 'add' && (
        <p className="a-note">{blocked || L('Mener noen at gjenstanden ikke hører til boet – for eksempel at den ble gitt bort før dødsfallet eller er lånt – kan det registreres her. Da står den på vent til familien har avklart det.',
          'If someone thinks the item is not part of the estate – for example that it was given away before the death or is borrowed – it can be registered here. It is then on hold until the family has settled it.')}</p>
      )}

      {mode === 'add' && (
        <form className="a-assign" onSubmit={submitAdd}>
          <fieldset style={{ border: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <legend style={{ marginBottom: '6px' }}>{L('Hvem mener gjenstanden er deres?', 'Who says the item is theirs?')}</legend>
            <label><input type="radio" name="own-kind" value="heir" checked={kind === 'heir'} onChange={() => setKind('heir')} /> {L('En person på listen', 'A person on the list')}</label>
            {kind === 'heir' && (
              <select className="a-inp" aria-label={L('Person på listen', 'Person on the list')} value={heirId} onChange={e => setHeirId(e.target.value)}>
                <option value="">{L('Velg person', 'Choose person')}</option>
                {heirs.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            )}
            <label><input type="radio" name="own-kind" value="outside" checked={kind === 'outside'} onChange={() => setKind('outside')} /> {L('Noen som ikke står på listen', 'Someone who is not on the list')}</label>
            {kind === 'outside' && (
              <input className="a-inp" aria-label={L('Navn', 'Name')} placeholder={L('F.eks. en nabo eller et museum', 'E.g. a neighbour or a museum')}
                value={name} maxLength={200} onChange={e => setName(e.target.value)} />
            )}
          </fieldset>
          <label htmlFor="own-reason">{L('Hvorfor hører den ikke til boet?', 'Why is it not part of the estate?')}</label>
          <textarea id="own-reason" className="a-inp" rows={3} maxLength={1000} style={{ padding: '10px' }} value={reason} required
            placeholder={L('F.eks. «Mor ga meg den da jeg flyttet i 2018» eller «Den er lånt fra naboen»', 'E.g. «Mum gave it to me when I moved in 2018» or «It is borrowed from the neighbour»')} onChange={e => setReason(e.target.value)} />
          <p className="a-note">{L('Alle i boet ser dette og hvem som registrerte det. Ønsker som er meldt, blir stående, men gjelder ikke mens gjenstanden står på vent.',
            'Everyone in the estate sees this and who registered it. Wishes already registered remain, but do not apply while the item is on hold.')}</p>
          <div className="a-rowb">
            <button type="submit" className="a-btn" disabled={busy || !reason.trim() || (kind === 'heir' ? !heirId : !name.trim())}>{L('Sett på vent', 'Put on hold')}</button>
            <button type="button" className="a-linkbtn" onClick={() => setMode(null)}>{L('Avbryt', 'Cancel')}</button>
          </div>
        </form>
      )}

      {mode === 'propose' && active && (
        <form className="a-assign" onSubmit={submitPropose}>
          <fieldset style={{ border: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <legend style={{ marginBottom: '6px' }}>{L('Hva er familien enige om?', 'What has the family agreed?')}</legend>
            <label><input type="radio" name="own-outcome" value="accepted" checked={outcome === 'accepted'} onChange={() => setOutcome('accepted')} /> {L(`Den tilhører ${who.name} og hører ikke til boet`, `It belongs to ${who.name} and is not part of the estate`)}</label>
            <label><input type="radio" name="own-outcome" value="rejected" checked={outcome === 'rejected'} onChange={() => setOutcome('rejected')} /> {L('Den hører til boet og fordeles som andre gjenstander', 'It is part of the estate and is distributed like other items')}</label>
          </fieldset>
          <label htmlFor="own-note">{L('Merknad (valgfritt)', 'Note (optional)')}</label>
          <textarea id="own-note" className="a-inp" rows={2} maxLength={1000} style={{ padding: '10px' }} value={note}
            placeholder={L('F.eks. «Brev fra mor datert 2018» eller «Avtalt i familiemøtet 3. mars»', 'E.g. «Letter from mum dated 2018» or «Agreed at the family meeting on 3 March»')} onChange={e => setNote(e.target.value)} />
          <div className="a-rowb">
            <button type="submit" className="a-btn" disabled={busy || !outcome}>{L('Foreslå', 'Propose')}</button>
            <button type="button" className="a-linkbtn" onClick={() => setMode(null)}>{L('Avbryt', 'Cancel')}</button>
          </div>
        </form>
      )}

      {earlier.length > 0 && (
        <ul className="a-muted" style={{ paddingLeft: '18px', margin: '8px 0 0' }}>
          {earlier.map(c => (
            <li key={c.id}>
              {c.status === 'rejected'
                ? L(`Krav fra ${claimant(c, heirs).name} ble avvist ${date(c.decided_at)}.`, `Claim from ${claimant(c, heirs).name} was rejected on ${date(c.decided_at)}.`)
                : L(`Krav fra ${claimant(c, heirs).name} ble trukket ${date(c.decided_at)}.`, `Claim from ${claimant(c, heirs).name} was withdrawn on ${date(c.decided_at)}.`)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
