import { Link, useParams } from 'react-router-dom'
import { useEstateStatus } from '../../hooks/useEstateStatus'
import { L, locale } from '../../lib/oversettelse/lang'
import { APP_HOME } from '../../lib/navigasjon/routes'

// Oversikten i et bo (app-designet fra 11.12.2026): de fire stegene (Bo og familie, Gjenstander, Fordel, Godkjenning
// og avslutting) som store rader, der steget dere er på er mørkt («Her er dere nå»), og «Ditt neste steg» med én
// knapp. Stegene og statusen kommer fra src/lib/bo/estateSteps.js og estateOverview.js (useEstateStatus), de samme
// som fremdriftslinjen øverst på stegsidene og statuspanelet bak navneknappen viser.
// «Praktisk» (sjekkliste, oppgaver, dokumenter, veiviser) ligger i toppfeltet, og «Administrer boet» her øverst.
export default function EstatePage({ session, isDemo }) {
  const { id } = useParams()
  const status = useEstateStatus(id, session.user.id, { isDemo })
  const { loading, estate, steps, current, next, isAdmin } = status

  if (loading) return <Message>{L('Laster…', 'Loading…')}</Message>
  if (!estate) return <Message>{L('Fant ikke boet. Det kan være slettet, eller du er ikke medlem.', 'Estate not found. It may have been deleted, or you are not a member.')}</Message>

  return (
    <div className="a-side a-smal">
      {/* Demoen har bare ett bo, og kan ikke administreres (notForDemo i App.jsx) */}
      {!isDemo && (
        <div className="a-lnk">
          <Link to={APP_HOME}>{L('← Alle bo', '← All estates')}</Link>
          {isAdmin && <Link to={`/estate/${id}/admin`}>{L('Administrer boet', 'Manage the estate')}</Link>}
        </div>
      )}

      <div>
        <p className="a-eye">{L('Ditt bo', 'Your estate')}</p>
        <h1 className="a-h1">{estate.name}</h1>
        {estate.description && <p className="a-intro">{estate.description}</p>}
      </div>

      {estate.status === 'closed' && (
        <p className="a-box">
          {L('Boet er avsluttet', 'This estate is closed')}
          {estate.closed_at && ` (${new Date(estate.closed_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })})`}.{' '}
          {L('Det oppbevares med bilder og dokumenter til det slettes. Det finnes ingen automatisk sletting; administratoren kan be Arvklart slette boet.', 'It is kept with its photos and documents until it is deleted. There is no automatic deletion; the administrator can ask Arvklart to delete the estate.')}
        </p>
      )}

      <nav className="a-steps" aria-label={L('Stegene i boet', 'The steps in the estate')}>
        {steps.map((s, i) => {
          const cur = i + 1 === current, done = i + 1 < current
          return (
            <Link key={s.key} to={s.path} className={cur ? 'a-grp cur' : 'a-grp'} aria-current={cur ? 'step' : undefined}>
              <span className="a-n">{s.n}</span>
              <span>
                <span className="a-gt">{s.title}</span>
                <span className="a-gd">{s.desc}</span>
                <span className="a-vh">{s.status.text}</span>
              </span>
              {cur ? <span className="a-st here">{L('HER ER DERE NÅ', 'YOU ARE HERE')}</span>
                : done ? <span className="a-st">{L('✓ Ferdig', '✓ Done')}</span>
                : <span className="a-st">{L('Venter', 'Waiting')}</span>}
              <span className="a-ar" aria-hidden="true">→</span>
            </Link>
          )
        })}
      </nav>

      {next && (
        <section className="a-next" aria-labelledby="neste-tittel">
          <div>
            <p className="a-lab">{L('Ditt neste steg', 'Your next step')}</p>
            <h2 id="neste-tittel">{next.title}</h2>
          </div>
          <Link to={next.path} className="a-btn">{next.action} →</Link>
        </section>
      )}
      <p className="a-note"><Link to={`/estate/${id}/status`}>{L('Se alt som gjenstår før boet er fordelt', 'See everything that remains before the estate is distributed')}</Link></p>
    </div>
  )
}

function Message({ children }) {
  return <div className="a-side a-smal"><p role="status" className="a-empty" style={{ padding: '80px 0', textAlign: 'center' }}>{children}</p></div>
}
