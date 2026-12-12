import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { L } from '../../lib/oversettelse/lang'
import { formatNOK, parseNOK } from '../../lib/oversettelse/format'
import { aiEstimate, itemValue } from '../../lib/fordeling/distribution'
import { AddButton } from '../gjenstand/ItemText'

const SOURCE = { ai: () => L('fra AI-anslaget', 'from the AI estimate'), heir: () => L('fra en arvings forslag', 'from an heir’s suggestion'), manual: () => L('satt av administrator', 'set by the administrator') }
const first = name => String(name || L('Ukjent', 'Unknown')).trim().split(/\s+/)[0]

// Fordelingsverdien på gjenstandssiden: verdien gjenstanden regnes med i fordelingen, adskilt fra AI-anslaget
// og arvingenes forslag. Bare administrator setter den (set_agreed_values, logges), og den er foreslått til
// fordelingen er godkjent av alle. Manglende verdi er aldri 0 kr.
// Andre kan foreslå en verdi (onSuggest → vote_item_value); forslagene står i kursiv under verdien.
export default function AgreedValue({ item, estateId, canEdit, canSuggest, onSuggest, estimateText, onChanged, onToast }) {
  const [mode, setMode] = useState(null) // 'val' | 'sugg'
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const value = itemValue(item)
  const ai = aiEstimate(item)
  const suggestions = (item.value_suggestions || []).filter(s => Number.isFinite(Number(s?.value)))

  const close = () => { setMode(null); setText('') }
  const save = async (v, source) => {
    setBusy(true)
    const { error } = await supabase.rpc('set_agreed_values', { p_estate: estateId, p_values: [{ item_id: item.id, value: v, source }] })
    setBusy(false)
    if (error) { onToast(L('Kunne ikke lagre fordelingsverdien. Prøv igjen.', 'Could not save the distribution value. Please try again.'), 'error'); return }
    close()
    onToast(v === null ? L('Fordelingsverdien er fjernet', 'The distribution value has been removed') : L('Fordelingsverdien er lagret', 'The distribution value has been saved'))
    onChanged()
  }
  const submit = async e => {
    e.preventDefault()
    const v = parseNOK(text)
    if (mode === 'sugg') {
      if (v === null || v < 0) { onToast(L('Skriv forslaget som et beløp, f.eks. 3900', 'Enter the suggestion as an amount, e.g. 3900'), 'error'); return }
      setBusy(true)
      const ok = await onSuggest(Math.round(v))
      setBusy(false)
      if (ok) close()
      return
    }
    if (v === null || v < 0) { onToast(L('Skriv verdien i kroner, f.eks. 1500 eller 0', 'Enter the value in NOK, e.g. 1500 or 0'), 'error'); return }
    save(Math.round(v), 'manual')
  }

  const form = (id, label) => (
    <form className="a-iform" onSubmit={submit}>
      <label className="a-vh" htmlFor={id}>{label}</label>
      <div className="a-ig">
        <input id={id} value={text} onChange={e => setText(e.target.value)} inputMode="numeric" placeholder={L('Kroner', 'NOK')} autoComplete="off" autoFocus />
        <button className="a-btn" type="submit" disabled={busy}>{L('Lagre', 'Save')}</button>
        <button className="a-linkbtn" type="button" onClick={close}>{L('Avbryt', 'Cancel')}</button>
      </div>
    </form>
  )

  return (
    <section className="a-ival" aria-labelledby="agreed-value">
      <div className="a-ddv">
        <h2 id="agreed-value" className="a-vlab">{L('Fordelingsverdi', 'Distribution value')}</h2>
        <span className="a-vrow">
          <span className="a-vbig">{value === null ? L('Ikke satt', 'Not set') : formatNOK(value)}</span>
          {canEdit && mode !== 'val' && (
            <button type="button" className="a-linkbtn" aria-label={L('Endre fordelingsverdien', 'Change the distribution value')} onClick={() => { setMode('val'); setText('') }}>{L('Endre', 'Change')}</button>
          )}
        </span>
        <span className="a-vsrc">
          {value === null
            ? L('Regnes ikke som 0 kr.', 'Not counted as 0 kr.')
            : <>{L('Foreslått', 'Proposed')}{item.agreed_value_source && SOURCE[item.agreed_value_source] ? ` · ${SOURCE[item.agreed_value_source]()}` : ''}</>}
        </span>
        {suggestions.length > 0 && (
          <span className="a-vsug">{L('Forslag', 'Suggestions')}: {suggestions.map(s => `${first(s.name)} ${formatNOK(s.value)}`).join(' · ')}</span>
        )}
        {value === null && estimateText && <span className="a-vsug">{L('Veiledende anslag', 'Indicative estimate')}: {estimateText}</span>}
        {mode === 'val' && (
          <>
            {form('agreed-input', L('Ny fordelingsverdi i kroner', 'New distribution value in NOK'))}
            {(ai !== null && value !== ai) || suggestions.length || value !== null ? (
              <div className="a-vuse">
                {ai !== null && value !== ai && <button type="button" className="a-ghost a-sm" disabled={busy} onClick={() => save(ai, 'ai')}>{L(`Bruk AI-anslaget (${formatNOK(ai)})`, `Use the AI estimate (${formatNOK(ai)})`)}</button>}
                {suggestions.map((s, i) => (
                  <button key={i} type="button" className="a-ghost a-sm" disabled={busy} onClick={() => save(Math.round(Number(s.value)), 'heir')}>
                    {L(`Bruk forslaget fra ${first(s.name)} (${formatNOK(s.value)})`, `Use ${first(s.name)}’s suggestion (${formatNOK(s.value)})`)}
                  </button>
                ))}
                {value !== null && <button type="button" className="a-linkbtn a-rust" disabled={busy} onClick={() => save(null, null)}>{L('Fjern verdien', 'Remove the value')}</button>}
              </div>
            ) : null}
            <span className="a-note">{L('Bare administrator setter fordelingsverdien. Den blir først endelig når alle har godkjent fordelingen.', 'Only the administrator sets the distribution value. It only becomes final when everyone has approved the distribution.')}</span>
          </>
        )}
        {mode === 'sugg' && form('suggest-input', L('Foreslå en verdi i kroner', 'Suggest a value in NOK'))}
      </div>
      {canSuggest && !mode && <AddButton label={L('Foreslå en annen verdi', 'Suggest another value')} onClick={() => { setMode('sugg'); setText('') }} />}
    </section>
  )
}
