// «Tildel det bare én ønsker» på «Fordel» (administrator): avklarte gjenstander der nøyaktig én ønsker
// gjenstanden og er koblet til én mottaker på listen (singleInterestAssignments i src/lib/fordeling/distribution.js).
// Rett før tildelingen hentes alt på nytt; har noe endret seg, tildeles ingenting. Databasen sjekker det samme
// (assign_items med metoden 'single') og hopper over det som ikke lenger stemmer.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { L } from '../../lib/oversettelse/lang'
import { singleInterestAssignments } from '../../lib/fordeling/distribution'
import { recipientsWithoutAccount } from '../../lib/fordeling/recipients'
import { outsideFor } from '../../lib/bo/heirResponses'
import { assignItems } from '../../lib/fordeling/assignments'
import { Modal } from '../felles/UI'
import { ItemHead } from '../felles/ItemThumb'
import { StatusIcon } from '../felles/Steps'

const count = n => L(`${n} ${n === 1 ? 'gjenstand' : 'gjenstander'}`, `${n} ${n === 1 ? 'item' : 'items'}`)

// data: { items, members, passes, heirs }. refetch() henter det samme på nytt.
export default function SingleAssign({ estateId, data, refetch, onDone, onToast }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [talked, setTalked] = useState(false)
  const single = singleInterestAssignments(data.items, data.members, data.passes, data.heirs)
  // Personer på listen som ikke er med i boet, har ikke kunnet svare (med mindre et svar er registrert for dem på
  // gjenstandene, heirResponses.js). «Avklart» gjelder bare medlemmene, så administrator må bekrefte at dere har
  // snakket med dem før tildelingen.
  const outside = outsideFor(recipientsWithoutAccount(data.members, data.heirs), single.ready.map(r => r.item), data.passes || [])
  const outsideNames = outside.map(h => h.name).join(', ')
  if (!single.ready.length && !single.unlinked.length) return null

  const assign = async (shown) => {
    setBusy(true)
    const fresh = await refetch()
    const now = singleInterestAssignments(fresh.items, fresh.members, fresh.passes, fresh.heirs).ready
    const same = shown.every(r => now.some(n => n.item.id === r.item.id && n.heir.id === r.heir.id))
    if (!same) {
      setBusy(false); setOpen(false); onDone()
      onToast(L('Ønskene er endret – ingenting ble tildelt. Se over listen på nytt.', 'The wishes have changed – nothing was assigned. Please review the list again.'), 'error')
      return
    }
    const { data: res, error } = await assignItems(estateId, shown.map(r => ({ item_id: r.item.id, heir_id: r.heir.id, ...(outside.length ? { confirmed: true } : {}) })), 'single')
    setBusy(false); setOpen(false)
    onDone()
    if (error) { onToast(L('Ingenting ble tildelt. Prøv igjen.', 'Nothing was assigned. Please try again.'), 'error'); return }
    const n = res?.assigned || 0
    const skipped = res?.skipped?.length || 0
    if (skipped) onToast(L(`${n} tildelt. ${skipped} ble hoppet over fordi ønskene eller tildelingen var endret.`, `${n} assigned. ${skipped} skipped because the wishes or the assignment had changed.`), 'error')
    else onToast(L(`${count(n)} tildelt`, `${count(n)} assigned`))
  }

  return (
    <div className="a-sec" style={{ marginBottom: '24px' }}>
      {single.ready.length > 0 && (
        <div className="a-cline" role="status" style={{ marginTop: 0 }}>
          <span className="a-cl">
            <span className="a-vlab todo"><StatusIcon kind="todo" /><span>{L('Klar', 'Ready')}</span></span>
            <span className="a-cw">{L(`${count(single.ready.length)} ønskes av bare én`, `${count(single.ready.length)} wanted by only one person`)}</span>
          </span>
          <button type="button" className="a-btn a-sm" onClick={() => setOpen(true)}>
            {L(`Tildel ${count(single.ready.length)} som bare én ønsker`, `Assign ${count(single.ready.length)} only one person wants`)}
          </button>
        </div>
      )}
      {single.unlinked.length > 0 && (
        <div className="a-box">
          <p className="a-itxt" style={{ margin: '0 0 10px' }}>{L('Kan ikke tildeles automatisk, fordi den som ønsker gjenstanden, ikke står på listen som en person som kan få gjenstander:', 'Cannot be assigned automatically, because the person who wants the item is not on the list as someone who can receive items:')}</p>
          <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 8px', display: 'grid', gap: '10px' }}>
            {single.unlinked.map(({ item }) => <li key={item.id} style={{ display: 'flex' }}><ItemHead item={item} size={72} /></li>)}
          </ul>
          <Link className="a-linkbtn" to={`/estate/${estateId}/heirs`}>{L('Gå til «Bo og familie»', 'Go to «Estate and family»')}</Link>
        </div>
      )}
      {open && (
        <Modal onClose={() => !busy && setOpen(false)} labelledBy="single-title" maxWidth={460}>
          <h2 id="single-title" style={{ fontSize: '1.375rem', margin: '0 0 8px' }}>{L('Tildel det bare én ønsker', 'Assign what only one person wants')}</h2>
          <p className="a-itxt" style={{ marginBottom: '10px' }}>{outside.length
            ? L('Alle som er med i boet, har svart på disse gjenstandene, og bare én av dem ønsker hver av dem. Hver tildeling logges.', 'Everyone who has joined the estate has answered on these items, and only one of them wants each of them. Each assignment is logged.')
            : L('Alle som skal ta stilling, har svart på disse gjenstandene, og bare én ønsker hver av dem. Hver tildeling logges.', 'Everyone who should decide has answered on these items, and only one person wants each of them. Each assignment is logged.')}</p>
          {outside.length > 0 && <>
            <p className="a-note" style={{ marginBottom: '8px' }}>{L(`${outsideNames} står på listen, men er ikke med i boet og har ikke kunnet svare.`, `${outsideNames} ${outside.length === 1 ? 'is' : 'are'} on the list, but ${outside.length === 1 ? 'has' : 'have'} not joined the estate and could not answer.`)}</p>
            <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', marginBottom: '12px', fontSize: '0.875rem' }}>
              <input type="checkbox" checked={talked} onChange={e => setTalked(e.target.checked)} disabled={busy} />
              <span>{L(`Vi har snakket med ${outsideNames}, og ingen av dem ønsker disse gjenstandene`, `We have talked to ${outsideNames}, and none of them wants these items`)}</span>
            </label>
          </>}
          <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '10px', maxHeight: '50vh', overflowY: 'auto', margin: '0 0 16px' }}>
            {single.ready.map(r => <li key={r.item.id} style={{ display: 'flex' }}><ItemHead item={r.item} size={72} still><span style={{ fontSize: '0.875rem' }}>{L('Til', 'To')} <strong>{r.heir.name}</strong></span></ItemHead></li>)}
          </ul>
          <div className="a-rowb">
            <button type="button" className="a-ghost" onClick={() => setOpen(false)} disabled={busy}>{L('Avbryt', 'Cancel')}</button>
            <button type="button" className="a-btn" onClick={() => assign(single.ready)} disabled={busy || (outside.length > 0 && !talked)}>
              {busy ? L('Tildeler…', 'Assigning…') : L(`Tildel ${single.ready.length}`, `Assign ${single.ready.length}`)}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
