import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { getItemsWithResponses } from '../../../lib/bo/heirResponsesApi'
import { loadStatusExtras } from '../../../lib/bo/decisions'
import { decidingMembers } from '../../../lib/bo/estateProgress'
import { estateFacts } from '../../../lib/bo/estateSteps'
import { L } from '../../../lib/oversettelse/lang'
import { formatNOK } from '../../../lib/oversettelse/format'
import { itemValue } from '../../../lib/fordeling/distribution'
import { recipientsWithoutAccount } from '../../../lib/fordeling/recipients'
import { outsideFor } from '../../../lib/bo/heirResponses'
import { DISPOSITIONS, dispositionAction, dispositionLabel, setDispositions, unwantedItems } from '../../../lib/fordeling/disposition'
import ItemThumb from '../../../components/felles/ItemThumb'
import { StepTop, PageHead } from '../../../components/felles/Steps'
import FordelTabs, { FORDEL_INTRO } from '../../../components/fordeling/FordelTabs'

// «Ingen vil ha» (fanen på steg 3 «Fordel»): hva familien vil gjøre med gjenstandene ingen ønsker – selge, gi bort
// eller kaste. Administrator velger (set_dispositions, logges); alle ser valgene. Valgene er foreløpige til alle har
// godkjent fordelingen. Et gammelt kastemerke er ikke et vedtak og vises bare som en merknad.
// Valget kan bare gjøres når alle har sagt nei takk; står noen på listen uten å være med i boet, må administrator
// bekrefte at de er spurt. Databasen håndhever det samme (20261220120000_fordeling_sperrer.sql).
export default function UnwantedPage({ session, onToast, isDemo }) {
  const { id } = useParams()
  const [items, setItems] = useState([])
  const [passes, setPasses] = useState([])
  const [deciders, setDeciders] = useState([])
  const [outside, setOutside] = useState([])
  const [talked, setTalked] = useState(false)
  const [facts, setFacts] = useState(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [closed, setClosed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    const [{ data: its }, extras, { data: mem }, { data: est }] = await Promise.all([
      getItemsWithResponses(id), loadStatusExtras(id),
      supabase.from('estate_members').select('role').eq('estate_id', id).eq('user_id', session.user.id).maybeSingle(),
      supabase.from('estates').select('status').eq('id', id).maybeSingle(),
    ])
    const unwanted = unwantedItems(its || [])
    setItems(unwanted)
    setFacts(estateFacts({ userId: session.user.id, items: its || [], extras }))
    setPasses(extras.passes)
    setDeciders(decidingMembers(extras.members, extras.heirs))
    // Bare dem som mangler et registrert svar på noen av gjenstandene (heirResponses.js)
    setOutside(outsideFor(recipientsWithoutAccount(extras.members, extras.heirs), unwanted, extras.passes))
    setIsAdmin(mem?.role === 'admin')
    setClosed(est?.status === 'closed')
    setLoading(false)
  }
  useEffect(() => { load() }, [id])

  const choose = async (values, okText) => {
    setBusy(true)
    const { error } = await setDispositions(id, values.map(v => (v.disposition && outside.length ? { ...v, confirmed: true } : v)))
    setBusy(false)
    if (error) { onToast(L('Kunne ikke lagre valget. Svarene kan være endret – se over på nytt.', 'Could not save the choice. The answers may have changed – please review again.'), 'error'); load(); return }
    onToast(okText)
    load()
  }

  if (loading) return <div className="a-side"><p className="a-empty" role="status">{L('Laster…', 'Loading…')}</p></div>

  const canChoose = isAdmin && !closed
  const everyonePassed = item => deciders.length > 0 && deciders.every(m => passes.some(p => p.item_id === item.id && p.user_id === m.user_id))
  // Bare det alle har sagt nei takk til, kan få et valg (manglende svar er ikke nei takk)
  const undecided = items.filter(i => !i.disposition && everyonePassed(i))
  const outsideNames = outside.map(h => h.name).join(', ')
  const outsideBlocks = outside.length > 0 && !talked
  const valueText = i => itemValue(i) === null ? L('Uten fordelingsverdi', 'No distribution value') : formatNOK(itemValue(i))

  return (
    <div className="a-side">
      <StepTop estateId={id} userId={session.user.id} isDemo={isDemo} step={3} />
      <PageHead eye={L('Steg 3', 'Step 3')} title={L('Fordel', 'Distribute')} intro={FORDEL_INTRO()} />
      <div><FordelTabs estateId={id} current="ingen" contested={facts?.contested || 0} unwanted={facts?.unwanted || 0} /></div>

      <section className="a-sec" aria-labelledby="ingen-vil-ha">
        <h2 id="ingen-vil-ha" className="a-vh">{L('Ingen vil ha', 'No one wants')}</h2>
        <p className="a-itxt" style={{ margin: 0 }}>
          {L('Bestem sammen hva som skal skje med det ingen av dere ønsker. Valgene er foreløpige til alle har godkjent fordelingen.',
            'Decide together what happens to what none of you want. The choices are provisional until everyone has approved the distribution.')}
          {!canChoose && ' ' + L('Administratoren registrerer valgene.', 'The administrator records the choices.')}
        </p>

        {items.length === 0 ? (
          <p className="a-empty">{L('Alle gjenstandene er ønsket av minst én.', 'Every item is wanted by at least one person.')}</p>
        ) : (
          <>
            {canChoose && outside.length > 0 && (
              <div className="a-note" role="status">
                <p>{L(`${outsideNames} står på listen, men er ikke med i boet og har ikke kunnet si «vil ha» eller «nei takk».`, `${outsideNames} ${outside.length === 1 ? 'is' : 'are'} on the list, but ${outside.length === 1 ? 'has' : 'have'} not joined the estate and could not say «want» or «no thanks».`)}</p>
                <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', marginTop: '8px' }}>
                  <input type="checkbox" checked={talked} onChange={e => setTalked(e.target.checked)} disabled={busy} />
                  <span>{L(`Vi har snakket med ${outsideNames}, og de ønsker ikke disse gjenstandene`, `We have talked to ${outsideNames}, and they do not want these items`)}</span>
                </label>
              </div>
            )}
            {canChoose && undecided.length > 1 && (
              <div className="a-rowb">
                <span className="a-itxt">{L(`Samme for alle ${undecided.length} som ikke er bestemt:`, `Same for all ${undecided.length} not decided:`)}</span>
                <div className="a-seg" role="group" aria-label={L('Samme valg for alle som ikke er bestemt', 'Same choice for all that are not decided')}>
                  {DISPOSITIONS.map(d => (
                    <button key={d} type="button" disabled={busy || outsideBlocks} aria-pressed="false"
                      onClick={() => choose(undecided.map(i => ({ item_id: i.id, disposition: d })), L('Valget er registrert for alle', 'The choice has been recorded for all'))}>{dispositionAction(d)}</button>
                  ))}
                </div>
              </div>
            )}
            <div className="a-ctds">
              {items.map(item => (
                <article key={item.id} className="a-ctd" aria-labelledby={`uv-${item.id}`}>
                  <ItemThumb item={item} size={72} square />
                  <div>
                    <h3 id={`uv-${item.id}`}><Link to={`/estate/${id}/item/${item.id}`}>{item.title}</Link></h3>
                    <p className="a-ctdm">{valueText(item)} · <span className={item.disposition ? 'a-ok' : ''}>{dispositionLabel(item.disposition)}{item.disposition ? ` (${L('foreløpig', 'provisional')})` : ''}</span></p>
                    {!everyonePassed(item) && <p className="a-note">{L('Ikke alle har tatt stilling ennå – noen kan fortsatt ønske den. Dere kan velge når alle har svart.', 'Not everyone has decided yet – someone may still want it. You can choose once everyone has answered.')}</p>}
                    {item.marked_for_disposal && !item.disposition && <p className="a-note">{L('Tidligere merket for kast. Det er ikke et vedtak; velg sammen.', 'Previously marked for discarding. That is not a decision; choose together.')}</p>}
                  </div>
                  <div className="a-res">
                    {canChoose && (everyonePassed(item) || item.disposition) && (
                      <>
                        <div className="a-seg" role="group" aria-label={L(`Hva skal skje med ${item.title}?`, `What happens to ${item.title}?`)}>
                          {DISPOSITIONS.map(d => (
                            <button key={d} type="button" disabled={busy || outsideBlocks || !everyonePassed(item)} aria-pressed={item.disposition === d}
                              onClick={() => choose([{ item_id: item.id, disposition: d }], L('Valget er registrert', 'The choice has been recorded'))}>{dispositionAction(d)}</button>
                          ))}
                        </div>
                        {item.disposition && (
                          <button type="button" className="a-linkbtn" disabled={busy} aria-label={L(`Bestem senere: ${item.title}`, `Decide later: ${item.title}`)}
                            onClick={() => choose([{ item_id: item.id, disposition: null }], L('Valget er fjernet', 'The choice has been removed'))}>{dispositionAction(null)}</button>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
