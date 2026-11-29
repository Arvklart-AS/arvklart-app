import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useEstateData } from '../hooks/useEstateData'
import { buildRemainingSteps } from '../lib/estateProgress'
import { overviewCounts, recommendation, overviewGroups, progressSteps, progressLabel } from '../lib/estateOverview'
import { boCss } from '../lib/estateThemeCss'
import { L, locale } from '../lib/lang'
import { APP_HOME } from '../lib/routes'
import { useWide } from '../lib/useWide'

// Oversikten i et bo — et rolig dashbord, ikke en landingsside. Det svarer på fem ting på én laptopskjerm:
//  1. Hvilket bo du er i (kompakt hode med nøkkeltall og din rolle).
//  2. Hva neste naturlige handling er («Neste steg»: én linje og én knapp, recommendation()).
//  3. Hvor langt familien har kommet og hva som gjenstår (fem steg, progressSteps(); ingen prosent).
//  4. Hvor funksjonene er: sidemenyen på brede skjermer (EstateNav), nedtrekksgruppene på smale.
// Hva som vises for administrator, arving og demo, bestemmes i src/lib/estateOverview.js.
export default function EstatePage({ session, isDemo }) {
  const { id } = useParams()
  const userId = session.user.id
  const { loading, estate, items, myRole, extras, proposal } = useEstateData(id, userId, { withProgress: true })
  const [openGroups, setOpenGroups] = useOpenGroups(id)
  const wide = useWide() // fra 1100 px står navigasjonen i sidemenyen (EstateNav)

  if (loading) return <Message>{L('Laster…', 'Loading…')}</Message>
  if (!estate) return <Message>{L('Fant ikke boet. Det kan være slettet, eller du er ikke medlem.', 'Estate not found. It may have been deleted, or you are not a member.')}</Message>

  const isAdmin = myRole === 'admin'
  const counts = overviewCounts({ items, userId, extras })
  const steps = extras ? buildRemainingSteps({ estateId: id, userId, items, ...extras, proposal }) : null
  const next = recommendation({ estateId: id, estate, counts, steps, isAdmin, isDemo })
  const groups = overviewGroups({ estateId: id, counts, steps, isAdmin, isDemo })
  const fremdrift = progressSteps({ estateId: id, items, userId, extras, proposal, isAdmin })

  return (
    <div className="bo-flate">
      <style>{boCss}</style>
      <div className="bo-side dash">
        {/* Demoen har bare ett bo, og kan ikke administreres (notForDemo i App.jsx) */}
        {!isDemo && (
          <div className="bo-topplinje">
            {/* Fra 1100 px står «← Mine bo» øverst i sidemenyen */}
            {wide ? <span /> : <Link to={APP_HOME} className="bo-lenke">{L('← Alle bo', '← All estates')}</Link>}
            {isAdmin && <Link to={`/estate/${id}/admin`} className="bo-lenke">{L('Administrer boet', 'Manage the estate')}</Link>}
          </div>
        )}

        <header className="dash-hode">
          <div className="dash-navn">
            <p className="bo-overlinje">{L('Ditt bo', 'Your estate')}</p>
            <h1>{estate.name}</h1>
            {estate.description && <p className="dash-ingress">{estate.description}</p>}
          </div>
          <dl className="dash-tall">
            <div><dt>{L('Gjenstander', 'Items')}</dt><dd>{counts.total}</dd></div>
            <div><dt>{L('Fordelt', 'Distributed')}</dt><dd>{counts.assigned}<span className="av"> {L('av', 'of')} {counts.total}</span></dd></div>
            <div><dt>{L('Medlemmer', 'Members')}</dt><dd>{counts.members ?? '–'}</dd></div>
            <div><dt>{L('Din rolle', 'Your role')}</dt><dd className="rolle">{isAdmin ? L('Administrator', 'Administrator') : L('Deltaker', 'Participant')}</dd></div>
          </dl>
        </header>

        {estate.status === 'closed' && (
          <p className="bo-melding">
            {L('Boet er avsluttet', 'This estate is closed')}
            {estate.closed_at && ` (${new Date(estate.closed_at).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' })})`}.{' '}
            {L('Det oppbevares med bilder og dokumenter til det slettes. Det finnes ingen automatisk sletting; administratoren kan be Arvklart slette boet.', 'It is kept with its photos and documents until it is deleted. There is no automatic deletion; the administrator can ask Arvklart to delete the estate.')}
          </p>
        )}

        {/* Neste steg: tydelig, men en stripe, ikke et kort som tar hele skjermen */}
        {next && (
          <section className="dash-neste" aria-labelledby="anbefalt-tittel">
            <div className="tekst">
              <p className="dash-neste__lab">{L('Neste steg', 'Next step')}</p>
              <h2 id="anbefalt-tittel"><Emphasize text={next.title} /></h2>
              {next.text && <p>{next.text}</p>}
            </div>
            <Link to={next.path} className="bo-knapp fylt">{next.action} →</Link>
          </section>
        )}

        <section className="dash-fremdrift" aria-labelledby="fremdrift-tittel">
          <div className="dash-seksjonshode">
            <h2 id="fremdrift-tittel">{L('Hvor dere står', 'Where you are')}</h2>
            <p>{L('Stegene kan gå parallelt, og fordelingen kan skje i flere runder.', 'The steps can run in parallel, and the distribution can happen in several rounds.')}</p>
          </div>
          <ol className="dash-steg">
            {fremdrift.map((st, i) => (
              <li key={st.key}>
                <Link to={st.path} className="dash-kort">
                  <span className="topp">
                    <span className="nr" aria-hidden="true">{i + 1}</span>
                    <span className="tittel">{st.title}</span>
                  </span>
                  {st.status && <Status status={st.status} />}
                  {st.detail && <span className="detalj">{st.detail}</span>}
                  {st.mine > 0 && <span className="din">{L(`Du mangler ${st.mine}`, `You have ${st.mine} left`)}</span>}
                  {st.mine === 0 && st.status !== 'ferdig' && <span className="din ok">{L('Du har svart på alt', 'You have answered everything')}</span>}
                  {st.note && <span className="detalj">{st.note}</span>}
                </Link>
              </li>
            ))}
          </ol>
        </section>

        {/* Navigasjonen på smale skjermer. Fra 1100 px står de samme lenkene i sidemenyen (EstateNav). */}
        {!wide && <section aria-labelledby="valg-tittel" className="bo-valgseksjon">
          <p className="bo-overlinje">{L('Alt i boet', 'Everything in the estate')}</p>
          <h2 id="valg-tittel" className="bo-stor">{L('Hva vil du gjøre?', 'What do you want to do?')}</h2>
          <div className="bo-grupper">
            {groups.map((group, n) => (
              <details key={group.key} className="bo-gruppe" open={!!openGroups[group.key]}
                onToggle={e => setOpenGroups(group.key, e.currentTarget.open)}>
                <summary>
                  <span className="bo-nr" aria-hidden="true">{String(n + 1).padStart(2, '0')}</span>
                  <span>
                    <span className="tittel">{group.title}</span>
                    <span className="beskrivelse">{group.desc}</span>
                  </span>
                  <span className="bo-hint">{group.hint}</span>
                  <span className="bo-pluss" aria-hidden="true" />
                </summary>
                <ul className="bo-valg">
                  {group.links.map(link => (
                    <li key={link.key}>
                      <Link to={link.path}>
                        <span>
                          <span className="navn">{link.title}</span>
                          <span className="forklaring">{link.desc}</span>
                        </span>
                        <Count link={link} />
                        <span className="til" aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>}
      </div>
    </div>
  )
}

// Status på et fremdriftssteg: symbol og tekst, aldri bare farge
function Status({ status }) {
  const ikon = {
    ferdig: <path d="M3.5 8.4 6.6 11.4 12.5 4.8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />,
    pagar: <><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M8 2a6 6 0 0 1 0 12z" fill="currentColor" /></>,
    lopende: <><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="8" cy="8" r="2.4" fill="currentColor" /></>,
    ikke: <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="2.6 2.2" />,
  }[status]
  return (
    <span className={`dash-status s-${status}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">{ikon}</svg>
      {progressLabel(status)}
    </span>
  )
}

// Tallet til høyre på en lenke: uthevet når noe venter på deg, ellers nøytralt
function Count({ link }) {
  if (link.badge > 0) return <span className="bo-tall venter">{link.badge}</span>
  if (link.countLabel) return <span className="bo-tall noytral">{link.countLabel}</span>
  if (link.count !== undefined && link.count !== null) return <span className="bo-tall noytral">{link.count}</span>
  return <span />
}

// Hvilke grupper som er åpne, husket i fanen per bo. «Gjenstander» er åpen første gang.
function useOpenGroups(estateId) {
  const key = `bo_grupper_${estateId}`
  const [open, setOpen] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(key)) || { gjenstander: true } } catch { return { gjenstander: true } }
  })
  const set = (group, isOpen) => setOpen(prev => {
    if (!!prev[group] === isOpen) return prev
    const next = { ...prev, [group]: isOpen }
    try { sessionStorage.setItem(key, JSON.stringify(next)) } catch { /* privat modus: huskes ikke */ }
    return next
  })
  return [open, set]
}

function Message({ children }) {
  return (
    <div className="bo-flate">
      <style>{boCss}</style>
      <p role="status" className="bo-dempet" style={{ padding: '80px 16px', textAlign: 'center' }}>{children}</p>
    </div>
  )
}

// Tallet i en overskrift («Du har 4 gjenstander …») fremheves i ordfargen, som ordene i store overskrifter på nettsiden
function Emphasize({ text }) {
  const m = /\d+/.exec(text)
  if (!m) return text
  return <>{text.slice(0, m.index)}<span className="bo-ord">{m[0]}</span>{text.slice(m.index + m[0].length)}</>
}
