import { useState } from 'react'
import { Link } from 'react-router-dom'
import { L } from '../../lib/oversettelse/lang'
import { removeInterest } from '../../lib/supabase'
import { addInterestClearingPass } from '../../lib/bo/decisions'
import { setHeirResponse } from '../../lib/bo/heirResponsesApi'
import ItemThumb from '../felles/ItemThumb'
import { Ini } from '../felles/Steps'

const firstName = n => (n || '').trim().split(/\s+/)[0] || n

// «Snakk sammen først» (K4) på «Fordel»: gjenstandene flere ønsker, med begrunnelsene side om side. Hver arving kan
// trekke sitt eget ønske så de andre kan få den, og angre. Ingen kan trekke andres ønske. Alt logges av databasen.
// allItems: alle gjenstander i boet, så en gjenstand man nettopp har trukket ønsket fra (og som ikke lenger
// er omstridt) fortsatt vises med «Angre».
// withdrawn/setWithdrawn kan styres av siden, så angringen overlever at lista blir tom.
// res(item): det administrator gjør med gjenstanden (trekk vinner, velg i runden …), til høyre i raden.
// meta(item): teksten under tittelen, for eksempel verdien. indexOf(userId): plassen som gir fargen på initialen.
export default function TalkFirstList({ items, allItems = [], nameOf, myUserId, estateId, onChanged, onToast, withdrawn: w0, setWithdrawn: sw0, res, meta, indexOf = () => 0 }) {
  const [busy, setBusy] = useState(false)
  const [own, setOwn] = useState({}) // itemId → begrunnelse, til angring
  const withdrawn = w0 ?? own
  const setWithdrawn = sw0 ?? setOwn

  // Et ønske som ble registrert for meg før jeg ble med (heirResponses.js), fjernes med set_heir_response
  const withdraw = async (item, mine) => {
    const reason = mine?.reason
    setBusy(true)
    const { error } = mine?.proxy ? await setHeirResponse(item.id, mine.heir_id, null) : await removeInterest(item.id, myUserId)
    setBusy(false)
    if (error) { onToast(L('Kunne ikke trekke ønsket. Prøv igjen.', 'Could not withdraw your wish. Please try again.'), 'error'); return }
    setWithdrawn(w => ({ ...w, [item.id]: reason || '' }))
    onToast(L('Du har trukket ønsket ditt', 'You have withdrawn your wish'))
    onChanged()
  }
  const undo = async (itemId) => {
    setBusy(true)
    const { error } = await addInterestClearingPass(itemId, myUserId, withdrawn[itemId] || '')
    setBusy(false)
    if (error) { onToast(L('Kunne ikke angre. Gjenstanden kan allerede være tildelt.', 'Could not undo. The item may already be assigned.'), 'error'); return }
    setWithdrawn(w => { const n = { ...w }; delete n[itemId]; return n })
    onChanged()
  }

  const list = [...items, ...allItems.filter(i => withdrawn[i.id] !== undefined && !items.some(x => x.id === i.id))]
  if (!list.length) return null

  return (
    <section aria-labelledby="talk-first" className="a-sec">
      <p className="a-talk">
        <b id="talk-first">{L('Snakk sammen først', 'Talk first')}</b>
        <span>{L('Se hvorfor hver enkelt ønsker gjenstandene. Kanskje noen vil la en annen få en av dem. Det som fortsatt ønskes av flere, fordeles etterpå med en metode alle kan godta.',
          'See why each of you wants the items. Perhaps someone will let another have one. What several still want is divided afterwards with a method everyone can accept.')}</span>
      </p>
      <div className="a-ctds">
        {list.map(item => {
          const mine = item.interests?.find(x => x.user_id === myUserId)
          const n = item.interests?.length || 0
          return (
            <article key={item.id} className="a-ctd" aria-labelledby={`ctd-${item.id}`}>
              <ItemThumb item={item} size={72} square />
              <div>
                <h3 id={`ctd-${item.id}`}><Link to={`/estate/${estateId}/item/${item.id}`}>{item.title}</Link></h3>
                <p className="a-ctdm">{[meta?.(item), L(`ønskes av ${n}`, `wanted by ${n}`)].filter(Boolean).join(' · ')}</p>
                {(item.interests || []).map(x => {
                  // Registrert for en person uten konto: navnet står på ønsket, og det står hvem som registrerte det
                  const name = x.proxy ? x.profiles?.display_name || '' : nameOf(x.user_id)
                  return (
                    <p key={x.id || x.user_id} className="a-quote">
                      <Ini name={name} index={indexOf(x.user_id)} />
                      <b>{x.user_id === myUserId ? L('Du', 'You') : firstName(name)}</b>{' '}
                      {x.reason ? `«${x.reason}»` : <i>{L('Ingen begrunnelse ennå', 'No reason yet')}</i>}
                      {x.proxy && <span className="a-muted"> ({x.registered_by === myUserId ? L('registrert av deg', 'registered by you') : L(`registrert av ${firstName(nameOf(x.registered_by))}`, `registered by ${firstName(nameOf(x.registered_by))}`)})</span>}
                    </p>
                  )
                })}
              </div>
              <div className="a-res">
                {res?.(item)}
                {mine && <button type="button" className="a-linkbtn" onClick={() => withdraw(item, mine)} disabled={busy}>{L('Trekk ønsket mitt', 'Withdraw my wish')}</button>}
                {withdrawn[item.id] !== undefined && !mine && <button type="button" className="a-linkbtn" onClick={() => undo(item.id)} disabled={busy}>{L('Angre: legg inn ønsket igjen', 'Undo: add my wish again')}</button>}
                <Link className="a-linkbtn" to={`/estate/${estateId}/item/${item.id}#kommentarer`}>{L('Skriv til de andre', 'Write to the others')}</Link>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
