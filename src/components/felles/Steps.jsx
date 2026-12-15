// Byggeklosser for sidene i boet (app-designet fra 11.12.2026): det mørke båndet med fremdriften i de fire
// stegene øverst på stegsidene, sidehodet med «Steg N», overskrift og innledning, statusikonene og
// initialene til personene. Klassene står i src/lib/utseende/appCss.js.
import { Link } from 'react-router-dom'
import { L } from '../../lib/oversettelse/lang'
import { useEstateStatus } from '../../hooks/useEstateStatus'

const ICON = {
  ok: <path d="M2.5 8.5l3.5 3.5 7.5-8" />,
  wait: <><circle cx="8" cy="8" r="6.3" /><path d="M8 4.5V8l2.3 1.6" /></>,
  todo: <><circle cx="8" cy="8" r="6.3" /><path d="M5.5 8h5M8.5 5.8 10.7 8l-2.2 2.2" /></>,
}
export const StatusIcon = ({ kind }) => <svg className="a-pi" viewBox="0 0 16 16" aria-hidden="true">{ICON[kind] || ICON.wait}</svg>

// Tilbakelenken øverst på en side
export const Back = ({ to, children, style }) => <Link to={to} className="a-back" style={style}>← {children}</Link>

// Det mørke båndet øverst på stegsidene: tilbake til boet og fremdriften i de fire stegene. Hele ruten
// (navn, linje og status) er én lenke til steget. step: 1–4, steget siden hører til.
export function StepTop({ estateId, userId, isDemo, step }) {
  const status = useEstateStatus(estateId, userId, { isDemo })
  return (
    <div className="a-topband">
      <div><Back to={`/estate/${estateId}`}>{status.estate?.name || L('Oversikten i boet', 'The estate overview')}</Back></div>
      <nav className="a-prog" aria-label={L('Stegene i boet', 'The steps in the estate')}>
        <ol>
          {(status.steps || PLACEHOLDER()).map((s, i) => {
            const cur = i + 1 === step
            return (
              <li key={s.key} className={cur ? 'cur' : s.fill === 0 ? 'later' : ''}>
                <Link to={s.path || `/estate/${estateId}`} aria-current={cur ? 'page' : undefined}>
                  <p className="a-pt">{s.short}</p>
                  <span className="a-bar"><i style={{ width: `${s.fill}%` }} /></span>
                  <span className={`a-ps ${s.status.kind}`}>
                    <StatusIcon kind={s.status.kind} />
                    <span className="a-pl">{s.status.text}</span>
                    <span className="a-psh">{s.status.short}</span>
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      </nav>
    </div>
  )
}

// Mens statusen hentes: de fire stegene uten tall
const PLACEHOLDER = () => [
  [L('Bo og familie', 'Family'), 'heirs'], [L('Gjenstander', 'Items'), 'gjenstander'], [L('Fordel', 'Distribute'), 'conflicts'], [L('Godkjenning og avslutting', 'Approval and closing'), 'fordeling'],
].map(([short], i) => ({ key: String(i), short, fill: 0, status: { kind: 'wait', text: '…', short: '…' } }))

// Sidehodet: overlinje («Steg 2»), overskrift, innledning og knapper til høyre
export function PageHead({ eye, title, intro, children, id = 'sidetittel' }) {
  return (
    <div className="a-head">
      <div>
        {eye && <p className="a-eye">{eye}</p>}
        <h1 id={id} className="a-h1">{title}</h1>
        {intro && <p className="a-intro">{intro}</p>}
      </div>
      {children && <div className="a-acts">{children}</div>}
    </div>
  )
}

// Initialene til en person i en firkant, med fast farge etter plassen på listen
export const Ini = ({ name = '?', index = 0, title }) => (
  <span className={`a-ini k${index % 5}`} title={title || name} aria-hidden="true">{(name.trim()[0] || '?').toUpperCase()}</span>
)

// «Kari og Lars», «Kari, Lars og Ola»
export const names = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} ${L('og', 'and')} ${list[list.length - 1]}` : (list[0] || '')
