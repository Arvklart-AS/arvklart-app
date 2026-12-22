// «Svar for dem som ikke er med» på gjenstandssiden (20261225120000_svar_for_andre.sql, src/lib/bo/heirResponses.js).
// Administrator, eller en bekreftet representant (fullmakt/verge), registrerer «vil ha» eller «nei takk» for en person
// på listen som ikke er med i boet. Svaret gjelder som personens eget i alle metodene; alle ser hvem som registrerte
// det, og det logges. Andre ser bare hvem som ikke har svart.
import { useEffect, useState } from 'react'
import { L } from '../../lib/oversettelse/lang'
import { supabase } from '../../lib/supabase'
import { canAnswerFor, responseFor, registeredByText } from '../../lib/bo/heirResponses'
import { setHeirResponse } from '../../lib/bo/heirResponsesApi'

export default function ProxyAnswersPanel({ item, outside, passes, members, userId, isAdmin, estateId, onToast, onChanged }) {
  const [reps, setReps] = useState([])
  const [editing, setEditing] = useState(null) // person-id når «Vil ha» med begrunnelse er åpen
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    supabase.from('heir_representatives').select('heir_id, user_id, verified_at, revoked_at').eq('estate_id', estateId)
      .then(({ data }) => { if (live) setReps(data || []) })
    return () => { live = false }
  }, [estateId])

  const mine = outside.filter(h => canAnswerFor(h, { isAdmin, userId, representatives: reps }))
  if (!mine.length) return null

  const registeredBy = h => (item.interests || []).find(x => x.proxy && x.heir_id === h.id)?.registered_by
    || passes.find(p => p.proxy && p.item_id === item.id && p.heir_id === h.id)?.registered_by

  const save = async (h, response, why = null) => {
    if (busy) return
    setBusy(true)
    const { error } = await setHeirResponse(item.id, h.id, response, why)
    setBusy(false)
    if (error) { onToast?.(L('Kunne ikke lagre svaret. Last siden på nytt og prøv igjen.', 'Could not save the answer. Reload the page and try again.'), 'error'); return }
    setEditing(null)
    setReason('')
    onToast?.(response === 'want' ? L(`Registrert at ${h.name} vil ha denne`, `Registered that ${h.name} wants this`)
      : response === 'pass' ? L(`Registrert at ${h.name} ikke skal ha denne`, `Registered that ${h.name} does not want this`)
        : L(`Svaret for ${h.name} er fjernet`, `The answer for ${h.name} has been removed`))
    onChanged?.()
  }

  return (
    <section className="a-dblk" style={{ marginTop: '18px' }} aria-labelledby="svar-for-andre">
      <h3 id="svar-for-andre" className="a-eye a-nol">{L('Svar for dem som ikke er med', 'Answers for those who have not joined')}</h3>
      <p className="a-itxt">{L('Har du snakket med dem? Registrer svaret deres. Det gjelder som deres eget svar, og alle i boet ser at du registrerte det.',
        'Have you talked to them? Register their answer. It counts as their own answer, and everyone in the estate sees that you registered it.')}</p>
      <ul className="a-dlist">
        {mine.map(h => {
          const r = responseFor(item, h.id, passes)
          const by = r ? registeredByText(registeredBy(h), members, userId) : null
          return (
            <li key={h.id}>
              <div className="a-dtop"><b>{h.name}</b>
                <span className="a-muted"> · {r === 'want' ? L('vil ha', 'wants it') : r === 'pass' ? L('nei takk', 'no thanks') : L('har ikke svart', 'has not answered')}{by ? ` (${by})` : ''}</span>
              </div>
              {editing === h.id ? (
                <form className="a-dform" onSubmit={e => { e.preventDefault(); save(h, 'want', reason) }}>
                  <div className="a-f">
                    <label htmlFor={`svar-hvorfor-${h.id}`}>{L(`Hvorfor vil ${h.name} ha den? (valgfritt)`, `Why does ${h.name} want it? (optional)`)}</label>
                    <textarea id={`svar-hvorfor-${h.id}`} className="a-inp" rows={2} maxLength={1000} style={{ padding: '10px' }} value={reason} onChange={e => setReason(e.target.value)} />
                    <p className="a-note">{L('Begrunnelsen er synlig for alle i boet.', 'The reason is visible to everyone in the estate.')}</p>
                  </div>
                  <div className="a-rowb">
                    <button type="submit" className="a-btn a-sm" disabled={busy}>{L(`Lagre: ${h.name} vil ha den`, `Save: ${h.name} wants it`)}</button>
                    <button type="button" className="a-ghost a-sm" onClick={() => setEditing(null)}>{L('Avbryt', 'Cancel')}</button>
                  </div>
                </form>
              ) : (
                <div className="a-rowb" role="group" aria-label={L(`Svar for ${h.name}`, `Answer for ${h.name}`)}>
                  {r !== 'want' && <button type="button" className="a-ghost a-sm" disabled={busy} onClick={() => { setReason(''); setEditing(h.id) }}>{L('Vil ha', 'Wants it')}</button>}
                  {r !== 'pass' && <button type="button" className="a-ghost a-sm" disabled={busy} onClick={() => save(h, 'pass')}>{L('Nei takk', 'No thanks')}</button>}
                  {r && <button type="button" className="a-linkbtn" disabled={busy} onClick={() => save(h, null)}>{L('Fjern svaret', 'Remove the answer')}</button>}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
