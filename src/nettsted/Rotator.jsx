import { useEffect, useRef } from 'react'
import { L } from '../lib/oversettelse/lang'

// ORDSKIFTET I OVERSKRIFTEN
// Når siden åpnes, går overskriften én gang gjennom uttrykkene og ender på det første. Resten av
// overskriften står helt stille.
//
// Fire ting er bevisst:
//   1. Overskriften har én stabil tilgjengelig tekst. Uttrykkene er aria-hidden, og det første ligger
//      som visuelt skjult tekst ved siden av. Da leses hele setningen én gang, og ordskiftet
//      annonseres ikke på nytt ved hvert bytte.
//   2. Plassen til det lengste uttrykket er reservert (inline-grid i CSS), så ingenting i heroen
//      flytter seg når ordet skifter.
//   3. Uten JavaScript og med «reduser bevegelse» står den komplette setningen statisk. Klassene
//      settes bare her, i en effekt, så den forhåndsrendrede HTML-en er den statiske versjonen.
//   4. WCAG 2.2.2 (nivå A): bevegelse som starter av seg selv og varer i mer enn fem sekunder, må kunne
//      stanses. Ordskiftet er ferdig før det (siste bytte + toningen i site.css), så siden trenger
//      ingen pauseknapp. Blir det lengre, eller går i løkke, må knappen tilbake.

export const ORD = () => [
  L('arvegjenstandene', 'the belongings'),
  L('mormors servise', "grandma's china"),
  L('pappas platesamling', "dad's records"),
]
const BYTTER = [1400, 2850, 4300]   // ms etter åpning: uttrykk 2, uttrykk 3 og tilbake til det første

export default function Rotator() {
  const slot = useRef(null)

  useEffect(() => {
    const ord = [...slot.current.querySelectorAll('.ordslot__i')]
    // Det første uttrykket vises alltid, også ved «reduser bevegelse»: uten «aktiv» skjuler site.css alle tre
    ord[0].classList.add('aktiv')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timere = BYTTER.map((ms, i) => setTimeout(() => {
      ord.forEach(e => e.classList.remove('ut', 'aktiv'))
      ord[i].classList.add('ut')
      ord[(i + 1) % ord.length].classList.add('aktiv')
    }, ms))
    return () => {
      timere.forEach(clearTimeout)
      ord.forEach(e => e.classList.remove('ut', 'aktiv'))
    }
  }, [])

  const ord = ORD()
  return (
    <>
      <span className="ordslot" aria-hidden="true" ref={slot}>
        {ord.map(o => <span className="ordslot__i" key={o}>{o}</span>)}
      </span>
      <span className="visuelt-skjult">{ord[0]}</span>
    </>
  )
}
