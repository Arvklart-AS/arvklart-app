import { useState } from 'react'
import { L } from '../../lib/oversettelse/lang'
import { MAX_CORRECTION_LENGTH } from '../../lib/ai/aiCorrections'
import { STAMP_CHOICES, parseMetal } from '../../lib/verdi/metalValue'
import { C } from '../../lib/utseende/estateTheme'

// «Er det ekte sølv?»: vises når gjenstanden kan være sølv eller gull (preciousMetal i src/lib/verdi/valueAdvice.js) og
// familien ikke har svart. AI-en kan ikke se forskjell på ekte sølv og forsølvet på bilder: i kalibreringen ble et
// sølvbestikk kalt «forsølvet» og anslått 12 ganger for lavt. Svaret lagres som familiens rettelse av materialet
// (onAnswer får teksten, f.eks. «Sølv 830S, 166 g»), som går foran AI-forslaget også i verdianslaget.
// Svaret «vet ikke» lagres også, så spørsmålet ikke kommer igjen, men rådet om å sjekke stempelet gjelder fortsatt.
// explain: forklaringen om hvor stempelet sitter. Står den på hvert kort i «Legg til flere», gjentas den
// opptil 20 ganger på én skjerm (tolv sølvskjeer fotografert hver for seg gir tolv like avsnitt). Derfor
// vises den bare på det første ubesvarte kortet der; svarknappene må stå på hvert kort, fordi vekten er
// per gjenstand og aldri kan deles mellom dem.
export default function MetalQuestion({ metal, onAnswer, disabled = false, idPrefix = 'metal', explain = true }) {
  const [stamped, setStamped] = useState(null) // 'silver' | 'gold' når familien har sagt at det har stempel
  const [stamp, setStamp] = useState('')   // valgt blant de vanlige stemplene
  const [other, setOther] = useState('')   // skrevet selv, for stempler som ikke står i listen
  const [grams, setGrams] = useState('')
  const [saving, setSaving] = useState(false)
  if (!metal) return null

  const gold = metal.kind === 'gold'
  const choices = metal.kind === 'precious' ? ['silver', 'gold'] : [gold ? 'gold' : 'silver']
  const metalName = k => (k === 'gold' ? L('Gull', 'Gold') : L('Sølv', 'Silver'))
  const answer = async (text, fields = null) => {
    setSaving(true)
    try { await onAnswer(text.slice(0, MAX_CORRECTION_LENGTH), fields) } finally { setSaving(false) }
  }
  const saveStamped = e => {
    e.preventDefault()
    const g = grams.trim().replace(',', '.')
    const gramsNum = /^\d+(\.\d+)?$/.test(g) && Number(g) > 0 ? Number(g) : null
    const weight = gramsNum ? `, ${grams.trim()} g` : ''
    const written = stamp || other.trim()
    const mark = written ? ` ${written}` : L(' med stempel', ' with hallmark')
    const text = `${metalName(stamped)}${mark}${weight}`
    // Finheten fra knappen familien valgte, ellers lest ut av det de skrev selv (813S, 935 …).
    // Tallene lagres ved siden av teksten, så metallverdien ikke avhenger av å tolke vår egen setning.
    const fineness = STAMP_CHOICES[stamped].find(c => c.stamp === stamp)?.fineness ?? parseMetal(text)?.fineness ?? null
    answer(text, fineness && gramsNum ? { kind: stamped, fineness, grams: gramsNum } : null)
  }

  const title = metal.kind === 'precious' ? L('Er det sølv eller gull?', 'Is it silver or gold?') : gold ? L('Er det ekte gull?', 'Is it real gold?') : L('Er det ekte sølv?', 'Is it real silver?')
  // Det mørke uttrykket i appen (src/lib/utseende/estateTheme.js): pilleknapper, mørke felt, kant i messing som «få det vurdert»
  const btn = { minHeight: '44px', padding: '10px 16px', borderRadius: '999px', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif', cursor: 'pointer', background: 'none', color: C.lin, border: `1px solid ${C.linje}` }
  const input = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', border: `1px solid ${C.linje}`, borderRadius: '8px', background: C.flate, fontSize: '0.9375rem', fontFamily: 'Karla, sans-serif', color: C.lin, minHeight: '44px' }
  const off = disabled || saving

  return (
    <section aria-labelledby={`${idPrefix}-title`} style={{ background: C.flateHoy, border: `2px solid ${C.messing}`, borderRadius: '10px', padding: '12px 14px', margin: '8px 0 0', fontFamily: 'Karla, sans-serif', display: 'grid', gap: '8px' }}>
      <h4 id={`${idPrefix}-title`} style={{ margin: 0, fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontWeight: 400, fontSize: '1.25rem', color: C.lin }}>{title}</h4>
      {explain && (
        <p style={{ margin: 0, fontSize: '0.8125rem', color: C.linDempet, lineHeight: 1.6 }}>
          {L('Se etter et stempel, gjerne på baksiden eller undersiden: 830S, 925S eller «Sterling» for sølv, 14K, 18K, 585 eller 750 for gull. AI-en kan ikke se forskjell på ekte og forsølvet eller forgylt på bilder, og svaret ditt gjør verdianslaget sikrere.',
            'Look for a stamp, often on the back or underside: 830S, 925S or «Sterling» for silver, 14K, 18K, 585 or 750 for gold. The AI cannot tell real from plated in photos, and your answer makes the value estimate more reliable.')}
        </p>
      )}
      {stamped ? (
        <form onSubmit={saveStamped} style={{ display: 'grid', gap: '8px' }}>
          <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: '6px' }}>
            <legend style={{ padding: 0, fontSize: '0.8125rem', fontWeight: 600, color: C.lin }}>{L('Hva står det i stempelet?', 'What does the stamp say?')}</legend>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {STAMP_CHOICES[stamped].map(c => (
                <button key={c.stamp} type="button" disabled={off} aria-pressed={stamp === c.stamp}
                  onClick={() => { setStamp(stamp === c.stamp ? '' : c.stamp); setOther('') }}
                  style={stamp === c.stamp ? { ...btn, background: C.mose, color: C.natt, border: 'none', fontWeight: 600 } : btn}>
                  {c.stamp}
                </button>
              ))}
            </div>
            <label htmlFor={`${idPrefix}-stamp`} style={{ display: 'grid', gap: '4px', fontSize: '0.8125rem', color: C.linDempet }}>
              {L('Står det noe annet? Skriv det her', 'Does it say something else? Write it here')}
              <input id={`${idPrefix}-stamp`} value={other} maxLength={30} autoComplete="off" disabled={off}
                onChange={e => { setOther(e.target.value); if (e.target.value.trim()) setStamp('') }}
                placeholder={stamped === 'gold' ? L('f.eks. 22K', 'e.g. 22K') : L('f.eks. 813S', 'e.g. 813S')} style={input} />
            </label>
          </fieldset>
          <label htmlFor={`${idPrefix}-grams`} style={{ display: 'grid', gap: '4px', fontSize: '0.8125rem', fontWeight: 600, color: C.lin }}>
            {L('Vekt i gram', 'Weight in grams')}
            <input id={`${idPrefix}-grams`} value={grams} inputMode="decimal" maxLength={10} autoComplete="off" disabled={off} onChange={e => setGrams(e.target.value)} style={input} />
            <span style={{ fontSize: '0.75rem', color: C.linDempet, fontWeight: 400, lineHeight: 1.5 }}>
              {L('En kjøkkenvekt holder. Stempel og vekt sammen gir dere hva metallet alene er verdt.', 'A kitchen scale will do. The stamp and the weight together give you what the metal alone is worth.')}
            </span>
          </label>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="submit" disabled={off} style={{ ...btn, background: C.lin, color: C.natt, border: 'none', fontWeight: 600 }}>{saving ? L('Lagrer …', 'Saving …') : L('Lagre', 'Save')}</button>
            <button type="button" disabled={off} onClick={() => setStamped(null)} style={btn}>{L('Tilbake', 'Back')}</button>
          </div>
        </form>
      ) : (
        <div role="group" aria-labelledby={`${idPrefix}-title`} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {choices.map(k => (
            <button key={k} type="button" disabled={off} onClick={() => setStamped(k)} style={btn}>
              {k === 'gold' ? L('Gull, med stempel', 'Gold, with hallmark') : L('Sølv, med stempel', 'Silver, with hallmark')}
            </button>
          ))}
          <button type="button" disabled={off} onClick={() => answer(gold ? L('Forgylt', 'Gold-plated') : L('Forsølvet (plett)', 'Silver-plated'))} style={btn}>
            {gold ? L('Forgylt', 'Gold-plated') : L('Forsølvet eller plett', 'Silver-plated')}
          </button>
          <button type="button" disabled={off} onClick={() => answer(metal.kind === 'precious' ? L('Ukjent om det er sølv eller gull', 'Unknown whether it is silver or gold') : gold ? L('Ukjent om det er ekte gull', 'Unknown whether it is real gold') : L('Ukjent om det er ekte sølv', 'Unknown whether it is real silver'))} style={btn}>
            {L('Vet ikke', 'Don’t know')}
          </button>
        </div>
      )}
    </section>
  )
}
