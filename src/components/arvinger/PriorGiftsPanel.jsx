// Tidligere gaver på «Bo og familie» (20261222120000_tidligere_gaver.sql, src/lib/fordeling/priorGifts.js).
// Alle i boet ser gavene og hvem som registrerte dem. Alle medlemmer kan registrere en gave, også til andre; den som
// registrerte, og administrator, kan endre og fjerne den (logges). Arvklart trekker ingenting fra.
import { useEffect, useState } from 'react'
import { L } from '../../lib/oversettelse/lang'
import { makeNameOf } from '../../lib/fordeling/eventText'
import { loadPriorGifts, savePriorGift, deletePriorGift } from '../../lib/fordeling/priorGiftsApi'
import { ADVANCE, advanceLabel, giftDetails, giftsByHeir, priorGiftDisclaimer, readGiftForm, giftForm, canEditGift } from '../../lib/fordeling/priorGifts'

export default function PriorGiftsPanel({ estateId, heirs, members, userId, isAdmin, isDemo, onToast, onChanged }) {
  const [gifts, setGifts] = useState([])
  const [editing, setEditing] = useState(null) // null | 'new' | gave-id
  const [form, setForm] = useState(giftForm())
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)
  const nameOf = makeNameOf(members)

  const load = async () => {
    const { data } = await loadPriorGifts(estateId)
    setGifts(data || [])
  }
  useEffect(() => { load() }, [estateId])

  const start = g => {
    setForm(giftForm(g))
    setError('')
    setRemoving(null)
    setEditing(g ? g.id : 'new')
  }
  const done = async (msg) => {
    setEditing(null)
    setRemoving(null)
    onToast?.(msg)
    await load()
    onChanged?.()
  }

  const save = async e => {
    e.preventDefault()
    const r = readGiftForm(form)
    if (!r.ok) { setError(r.error); return }
    setBusy(true)
    const { error: err } = await savePriorGift(estateId, editing === 'new' ? null : editing, r.value)
    setBusy(false)
    if (err) { setError(L('Kunne ikke lagre. Last siden på nytt og prøv igjen.', 'Could not save. Reload the page and try again.')); return }
    done(editing === 'new' ? L('Gaven er registrert', 'The gift has been registered') : L('Gaven er endret', 'The gift has been changed'))
  }
  const remove = async id => {
    setBusy(true)
    const { error: err } = await deletePriorGift(id)
    setBusy(false)
    if (err) { onToast?.(L('Kunne ikke fjerne gaven. Last siden på nytt og prøv igjen.', 'Could not remove the gift. Reload the page and try again.'), 'error'); return }
    done(L('Gaven er fjernet', 'The gift has been removed'))
  }

  const set = key => e => setForm(f => ({ ...f, [key]: e.target.value }))
  const groups = giftsByHeir(gifts, heirs)
  const by = g => g.created_by ? nameOf(g.created_by) : L('konto som er slettet', 'deleted account')

  const formEl = (
    <form className="a-dform" onSubmit={save} aria-labelledby="gave-skjema">
      <h3 id="gave-skjema" className="a-eye a-nol">{editing === 'new' ? L('Registrer en tidligere gave', 'Register an earlier gift') : L('Endre gaven', 'Change the gift')}</h3>
      <div className="a-f">
        <label htmlFor="gave-person">{L('Hvem fikk gaven?', 'Who received the gift?')}</label>
        <select id="gave-person" className="a-inp" value={form.heirId} onChange={set('heirId')}>
          <option value="">{L('Velg person', 'Choose person')}</option>
          {heirs.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
      </div>
      <div className="a-f">
        <label htmlFor="gave-hva">{L('Hva var gaven?', 'What was the gift?')}</label>
        <input id="gave-hva" className="a-inp" maxLength={300} value={form.description} onChange={set('description')}
          placeholder={L('F.eks. «Penger til egenkapital» eller «Bilen»', 'E.g. «Money towards a home» or «The car»')} />
      </div>
      <div className="a-f">
        <label htmlFor="gave-ar">{L('År (valgfritt)', 'Year (optional)')}</label>
        <input id="gave-ar" className="a-inp a-kort" inputMode="numeric" maxLength={4} autoComplete="off" value={form.year} onChange={set('year')} />
      </div>
      <div className="a-f">
        <label htmlFor="gave-verdi">{L('Verdi da gaven ble gitt (valgfritt)', 'Value when the gift was given (optional)')}</label>
        <input id="gave-verdi" className="a-inp a-kort" inputMode="numeric" autoComplete="off" value={form.value} onChange={set('value')}
          placeholder={L('f.eks. 50 000', 'e.g. 50,000')} aria-describedby="gave-verdi-hjelp" />
        <p id="gave-verdi-hjelp" className="a-note">{L('La feltet stå tomt hvis dere ikke vet. Ukjent verdi regnes aldri som 0 kr.', 'Leave the field empty if you do not know. An unknown value is never counted as 0 kr.')}</p>
      </div>
      <fieldset style={{ border: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
        <legend style={{ marginBottom: '6px' }}>{L('Sa arvelateren at gaven skulle trekkes fra arven?', 'Did the deceased say the gift should be deducted from the inheritance?')}</legend>
        {ADVANCE.map(a => (
          <label key={a}><input type="radio" name="gave-fradrag" value={a} checked={form.advance === a} onChange={set('advance')} /> {advanceLabel(a)}</label>
        ))}
      </fieldset>
      <div className="a-f">
        <label htmlFor="gave-merknad">{L('Merknad (valgfritt)', 'Note (optional)')}</label>
        <textarea id="gave-merknad" className="a-inp" rows={2} maxLength={1000} style={{ padding: '10px' }} value={form.note} onChange={set('note')}
          placeholder={L('F.eks. «Brev fra mor, datert 2.5.2015»', 'E.g. «Letter from mother, dated 2 May 2015»')} />
      </div>
      <p className="a-note">{L('Alle i boet ser dette, og at det er du som har registrert det. Arvklart trekker ingenting fra.', 'Everyone in the estate sees this, and that you registered it. Arvklart deducts nothing.')}</p>
      {error && <p className="a-dwarn" role="alert">{error}</p>}
      <div className="a-rowb">
        <button type="submit" className="a-btn a-sm" disabled={busy}>{L('Lagre gaven', 'Save the gift')}</button>
        <button type="button" className="a-ghost a-sm" onClick={() => setEditing(null)}>{L('Avbryt', 'Cancel')}</button>
      </div>
    </form>
  )

  return (
    <section className="a-sec" aria-labelledby="tidligere-gaver" id="gaver">
      <div className="a-eyerow" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
        <h2 id="tidligere-gaver">{L('Tidligere gaver', 'Earlier gifts')}</h2>
        {!isDemo && heirs.length > 0 && editing === null && (
          <button type="button" className="a-ghost a-sm" onClick={() => start(null)}>{L('Registrer en gave', 'Register a gift')}</button>
        )}
      </div>
      <p className="a-itxt">{L('Fikk noen penger, en bil eller en gjenstand av arvelateren mens hen levde, kan det ha betydning for arveoppgjøret. Alle i boet kan registrere det her, så det er kjent for alle.',
        'If someone received money, a car or an item from the deceased while they were alive, it may matter for the settlement. Everyone in the estate can register it here, so that everyone knows about it.')}</p>
      {isDemo && <p className="a-note">{L('I demoen kan du ikke registrere gaver.', 'You cannot register gifts in the demo.')}</p>}
      {editing === 'new' && formEl}
      {groups.length > 0 ? (
        <ul className="a-dlist">
          {groups.map(gr => (
            <li key={gr.heir_id || 'fjernet'}>
              <div className="a-dtop"><b>{gr.name}</b></div>
              {gr.gifts.map(g => (
                <div key={g.id} className="a-dblk">
                  {editing === g.id ? formEl : <>
                    <p className="a-itxt" style={{ margin: 0 }}><strong>{g.description}</strong></p>
                    <p className="a-itxt" style={{ margin: 0 }}>{giftDetails(g)}</p>
                    {g.note && <p className="a-itxt" style={{ margin: 0 }}>{g.note}</p>}
                    <p className="a-note">{L(`Registrert av ${by(g)}`, `Registered by ${by(g)}`)}{g.updated_by && g.updated_by !== g.created_by ? L(`, endret av ${nameOf(g.updated_by)}`, `, changed by ${nameOf(g.updated_by)}`) : ''}</p>
                    {canEditGift(g, { userId, isAdmin, isDemo }) && editing === null && (
                      removing === g.id ? (
                        <div className="a-rowb" role="group" aria-label={L('Bekreft fjerning', 'Confirm removal')}>
                          <span className="a-itxt">{L('Fjerne gaven? Det står i loggen at den var registrert.', 'Remove the gift? The log keeps that it was registered.')}</span>
                          <button type="button" className="a-btn a-sm a-slett" onClick={() => remove(g.id)} disabled={busy}>{L('Fjern', 'Remove')}</button>
                          <button type="button" className="a-ghost a-sm" onClick={() => setRemoving(null)}>{L('Avbryt', 'Cancel')}</button>
                        </div>
                      ) : (
                        <div className="a-rowb">
                          <button type="button" className="a-linkbtn" aria-label={L(`Endre gaven «${g.description}»`, `Change the gift «${g.description}»`)} onClick={() => start(g)}>{L('Endre', 'Change')}</button>
                          <button type="button" className="a-linkbtn" aria-label={L(`Fjern gaven «${g.description}»`, `Remove the gift «${g.description}»`)} onClick={() => setRemoving(g.id)}>{L('Fjern', 'Remove')}</button>
                        </div>
                      )
                    )}
                  </>}
                </div>
              ))}
            </li>
          ))}
        </ul>
      ) : editing === null && <p className="a-muted a-itxt">{L('Ingen gaver er registrert.', 'No gifts have been registered.')}</p>}
      {groups.length > 0 && <p className="a-note">{priorGiftDisclaimer()}</p>}
    </section>
  )
}
