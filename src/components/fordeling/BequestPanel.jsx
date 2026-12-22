// Testamentert gjenstand på gjenstandssiden (20261221120000_testamenterte_gjenstander.sql, src/lib/fordeling/bequest.js).
// Alle ser hvem gjenstanden er testamentert til og merknaden. Administrator registrerer, endrer og fjerner det
// (set_bequest, logges). En testamentert gjenstand fordeles ikke, og verdien regnes ikke med i summen per person.
import { useState } from 'react'
import { L } from '../../lib/oversettelse/lang'
import { setBequest } from '../../lib/fordeling/assignments'
import { bequestRecipient, bequestDisclaimer, isBequeathed } from '../../lib/fordeling/bequest'

// heirs: personene på listen; canEdit: administrator og ikke demo
export default function BequestPanel({ item, heirs, canEdit, onChanged, onToast }) {
  const bequeathed = isBequeathed(item)
  const r = bequestRecipient(item, heirs)
  const [open, setOpen] = useState(false)
  const [kind, setKind] = useState('heir') // 'heir' | 'outside'
  const [heirId, setHeirId] = useState('')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  // Uten testament og uten rett til å registrere det er det ingenting å vise
  if (!bequeathed && !canEdit) return null

  const blocked = item.status === 'assigned'
    ? L('Gjenstanden er tildelt. Angre tildelingen først hvis den er testamentert.', 'The item is assigned. Undo the assignment first if it was left by will.')
    : item.disposition
      ? L('Gjenstanden har et valg under «Ingen vil ha». Fjern valget først hvis den er testamentert.', 'The item has a choice under «No one wants». Remove the choice first if it was left by will.')
      : null

  const start = () => {
    setKind(item.bequest_name ? 'outside' : 'heir')
    setHeirId(item.bequest_heir_id || '')
    setName(item.bequest_name || '')
    setNote(item.bequest_note || '')
    setOpen(true)
  }

  const run = async (args, done) => {
    setBusy(true)
    const { error } = await setBequest(item.id, args)
    setBusy(false)
    if (error) {
      onToast(L('Kunne ikke lagre. Last siden på nytt og prøv igjen.', 'Could not save. Reload the page and try again.'), 'error')
      return
    }
    setOpen(false)
    onToast(done)
    onChanged()
  }

  const save = e => {
    e.preventDefault()
    const args = kind === 'heir' ? { heirId: heirId || null } : { name: name.trim() || null }
    if (!args.heirId && !args.name) return
    run({ ...args, note: note.trim() || null }, L('Registrert som testamentert', 'Registered as left by will'))
  }
  const remove = () => run({}, L('Merket er fjernet', 'The mark was removed'))

  const valid = kind === 'heir' ? !!heirId : !!name.trim()

  return (
    <section className="a-isec" aria-labelledby="testamentert">
      <div className="a-eyerow">
        <h2 id="testamentert" className="a-eye a-nol">{L('Testament', 'Will')}</h2>
        {canEdit && !open && !blocked && (
          <button type="button" className="a-ghost a-sm" onClick={start}>
            {bequeathed ? L('Endre', 'Change') : L('Registrer testament', 'Register will')}
          </button>
        )}
      </div>
      {bequeathed ? (
        <div role="status">
          <p><b>{L(`Testamentert til ${r.name}`, `Left by will to ${r.name}`)}</b>{r.outside && <span className="a-muted"> {L('(står ikke på listen i boet)', '(not on the list in the estate)')}</span>}</p>
          {item.bequest_note && <p>{item.bequest_note}</p>}
          <p className="a-note">{bequestDisclaimer()}</p>
        </div>
      ) : !open && (
        <p className="a-note">
          {blocked || L('Er gjenstanden gitt til noen i et testament, kan du registrere det her. Da fordeles den ikke, og ingen kan melde ønske om den.',
            'If the item has been left to someone in a will, you can register it here. It is then not distributed, and no one can register a wish for it.')}
        </p>
      )}
      {open && (
        <form className="a-assign" onSubmit={save}>
          <fieldset style={{ border: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <legend style={{ marginBottom: '6px' }}>{L('Hvem er gjenstanden testamentert til?', 'Who was the item left to?')}</legend>
            <label><input type="radio" name="bq-kind" value="heir" checked={kind === 'heir'} onChange={() => setKind('heir')} /> {L('En person på listen', 'A person on the list')}</label>
            {kind === 'heir' && (
              <select className="a-inp" aria-label={L('Person på listen', 'Person on the list')} value={heirId} onChange={e => setHeirId(e.target.value)}>
                <option value="">{L('Velg person', 'Choose person')}</option>
                {heirs.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
              </select>
            )}
            <label><input type="radio" name="bq-kind" value="outside" checked={kind === 'outside'} onChange={() => setKind('outside')} /> {L('Noen som ikke står på listen', 'Someone who is not on the list')}</label>
            {kind === 'outside' && (
              <input className="a-inp" aria-label={L('Navn', 'Name')} placeholder={L('F.eks. et barnebarn, en venn eller en organisasjon', 'E.g. a grandchild, a friend or an organisation')}
                value={name} maxLength={200} onChange={e => setName(e.target.value)} />
            )}
          </fieldset>
          <label htmlFor="bq-note">{L('Merknad (valgfritt)', 'Note (optional)')}</label>
          <textarea id="bq-note" className="a-inp" rows={2} maxLength={1000} style={{ padding: '10px' }} value={note}
            placeholder={L('F.eks. «Testament datert 3.4.2019, punkt 2»', 'E.g. «Will dated 3 April 2019, item 2»')} onChange={e => setNote(e.target.value)} />
          <p className="a-note">{L('Alle i boet ser dette. Ønsker som er meldt, blir stående, men gjelder ikke så lenge gjenstanden er registrert som testamentert.',
            'Everyone in the estate sees this. Wishes already registered remain, but do not apply while the item is registered as left by will.')}</p>
          <div className="a-rowb">
            <button type="submit" className="a-btn" disabled={busy || !valid}>{L('Lagre', 'Save')}</button>
            {bequeathed && <button type="button" className="a-ghost a-rust" onClick={remove} disabled={busy}>{L('Fjern merket', 'Remove the mark')}</button>}
            <button type="button" className="a-linkbtn" onClick={() => setOpen(false)}>{L('Avbryt', 'Cancel')}</button>
          </div>
        </form>
      )}
    </section>
  )
}
