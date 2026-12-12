// Fanene på steg 3 «Fordel» (app-designet fra 11.12.2026): det flere ønsker («Løsningsmetoder»), det ingen vil ha,
// og hvem får hva. Fanene er lenker mellom sidene, så hver fane har sin egen adresse.
import { Link } from 'react-router-dom'
import { L } from '../../lib/oversettelse/lang'

// Innledningen på «Fordel», felles for fanene
export const FORDEL_INTRO = () => L(
  'Her fordeles gjenstandene. Det bare én ønsker seg, går til den personen. Ønsker flere det samme, leser dere begrunnelsene og snakker sammen først. Kanskje noen lar en annen få det. Det som fortsatt ønskes av flere, fordeles med en metode alle kan godta. Til slutt bestemmer dere hva som skjer med det ingen vil ha.',
  'This is where the items are distributed. What only one person wants goes to that person. If several want the same thing, you read the reasons and talk first. Perhaps someone lets another have it. What several still want is distributed with a method everyone can accept. Finally you decide what happens to what no one wants.')

// current: 'flere' | 'ingen' | 'oversikt'. contested og unwanted er antallene som ikke er avklart.
export default function FordelTabs({ estateId, current, contested, unwanted, children }) {
  const tabs = [
    ['flere', `/estate/${estateId}/conflicts`, L(`Ønskes av flere (${contested})`, `Wanted by several (${contested})`)],
    ['ingen', `/estate/${estateId}/ingen-vil-ha`, L(`Ingen vil ha (${unwanted})`, `No one wants (${unwanted})`)],
    ['oversikt', `/estate/${estateId}/conflicts?vis=oversikt`, L('Hvem får hva', 'Who gets what')],
  ]
  return (
    <div className="a-tools" style={{ marginBottom: '22px' }}>
      <nav className="a-tabs" aria-label={L('Fordel', 'Distribute')}>
        {tabs.map(([key, to, label]) => (
          <Link key={key} className="a-tab" to={to} aria-current={current === key ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      {children}
    </div>
  )
}
