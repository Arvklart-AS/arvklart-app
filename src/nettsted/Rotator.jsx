import { useEffect, useState } from 'react'
import { L } from '../lib/oversettelse/lang'
import { PauseEllerSpill } from './icons'

// ORDSKIFTET I OVERSKRIFTEN
// Når siden åpnes, går overskriften én rolig runde gjennom uttrykkene og ender på det første. Resten av
// overskriften står helt stille.
//
// Fire ting er bevisst:
//   1. Overskriften har én stabil tilgjengelig tekst. Uttrykkene er aria-hidden, og det første ligger
//      som visuelt skjult tekst ved siden av. Da leses hele setningen én gang, og ordskiftet
//      annonseres ikke på nytt ved hvert bytte.
//   2. Plassen til det lengste uttrykket er reservert (inline-grid i CSS), så ingenting i heroen
//      flytter seg når ordet skifter.
//   3. Uten JavaScript og med «reduser bevegelse» står den komplette setningen statisk: den
//      forhåndsrendrede HTML-en viser det første uttrykket, og runden startes bare i en effekt.
//   4. WCAG 2.2.2 (nivå A): bevegelse som starter av seg selv og varer i mer enn fem sekunder, må kunne
//      stanses. Runden varer lenger, så knappen OrdskiftKnapp må stå i heroen. Når runden er ferdig,
//      starter den samme knappen en ny.

// Uttrykkene må passe i «Fordel … med én felles oversikt» (altså noe det er flere av), og være smalere
// enn «pappas platesamling», som skriftstørrelsen på mobil er regnet ut fra (.hero h1 i site.css)
const ORD = () => [
  L('arvegjenstandene', 'the belongings'),
  L('mormors servise', "grandma's china"),
  L('pappas platesamling', "dad's records"),
  L('møblene', 'the furniture'),
  L('mammas smykker', "mum's jewellery"),
  L('familiebildene', 'the family photos'),
  L('bestefars bøker', "grandpa's books"),
  L('arvesølvet', 'the family silver'),
]
const ANTALL = ORD().length
const TEMPO = 3000   // ms hvert uttrykk står, medregnet toningen i site.css

// Hvilket uttrykk som står, og om runden går. Deles av ordet i overskriften og knappen lenger ned.
export function useOrdskifte() {
  const [naa, setNaa] = useState(0)
  const [gaar, setGaar] = useState(false)

  useEffect(() => {
    const rolig = window.matchMedia('(prefers-reduced-motion: reduce)')
    const start = () => { setNaa(0); setGaar(!rolig.matches) }
    start()
    rolig.addEventListener('change', start)
    return () => rolig.removeEventListener('change', start)
  }, [])

  useEffect(() => {
    if (!gaar) return
    const timer = setTimeout(() => {
      const neste = (naa + 1) % ANTALL
      setNaa(neste)
      if (neste === 0) setGaar(false)   // runden er ferdig
    }, TEMPO)
    return () => clearTimeout(timer)
  }, [gaar, naa])

  return { naa, gaar, veksle: () => setGaar(g => !g) }
}

export default function Rotator({ naa }) {
  const ord = ORD()
  const forrige = (naa - 1 + ANTALL) % ANTALL
  return (
    <>
      <span className="ordslot" aria-hidden="true">
        {ord.map((o, i) => (
          <span className={`ordslot__i${i === naa ? ' aktiv' : i === forrige ? ' ut' : ''}`} key={o}>{o}</span>
        ))}
      </span>
      <span className="visuelt-skjult">{ord[0]}</span>
    </>
  )
}

export function OrdskiftKnapp({ gaar, veksle }) {
  const navn = gaar
    ? L('Stans ordene som skifter i overskriften', 'Pause the changing words in the heading')
    : L('Vis ordene som skifter i overskriften', 'Play the changing words in the heading')
  return (
    <button type="button" className="ordknapp" onClick={veksle} aria-label={navn} title={navn}>
      <PauseEllerSpill gaar={gaar} />
    </button>
  )
}
