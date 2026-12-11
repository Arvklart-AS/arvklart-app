// Toppfeltet i den innloggede appen (app-designet fra 11.12.2026), demostripen og bunnteksten.
// Logoen åpner en liten meny (Mine bo, hjemmesiden). Inne i et bo står «Praktisk» ved siden av navneknappen.
// Navneknappen viser fornavnet og åpner et panel med din neste oppgave, din status i de fire stegene
// (useEstateStatus) og kontoen: tekststørrelse, språk, profil, konto og utlogging (lokal utlogging i demoen).
//
// Filen lastes ved behov (src/appPages.js), bare for innloggede, og tar med seg CSS-en for appen (appCss.js).
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useLocation, matchPath, Link } from 'react-router-dom'
import { signOut } from '../../lib/supabase'
import { getLang, L } from '../../lib/oversettelse/lang'
import { changeLanguage } from '../../lib/oversettelse/languagePref'
import { isDemoSession, signOutDemo } from '../../lib/demo/demo'
import { useEstateStatus } from '../../hooks/useEstateStatus'
import { appCss } from '../../lib/utseende/appCss'
import TextSizeControl from './TextSizeControl'
import { StatusIcon } from './Steps'
import { APP_HOME, HOME, LANDING_STATE } from '../../lib/navigasjon/routes'

// Det du kan gjøre noe med selv; resten er å vente på andre
const MINE = new Set(['add', 'respond', 'decide', 'talk', 'recipients', 'join', 'confirm_recipient', 'conflicts', 'single', 'unwanted'])
export const isMine = next => !!next && MINE.has(next.key)

const Chevron = () => (
  <svg className="a-chev" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
)

export default function TopBar({ profile, session }) {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(null) // 'logo' | 'meg' | null
  const [lang, setLangState] = useState(getLang())
  const logoRef = useRef(null)
  const megRef = useRef(null)
  const isDemo = isDemoSession(session)
  const userId = session?.user?.id
  const estateId = matchPath('/estate/:id/*', pathname)?.params.id
  const status = useEstateStatus(estateId, userId, { isDemo })
  const name = profile?.display_name || ''
  const first = name.split(/\s+/)[0] || L('Meg', 'Me')

  useEffect(() => { setOpen(null) }, [pathname])
  useEffect(() => { if (open === 'meg' && estateId) status.refresh() }, [open === 'meg']) // eslint-disable-line react-hooks/exhaustive-deps

  // Esc lukker en åpen meny og setter fokus tilbake på knappen som åpnet den
  useEffect(() => {
    if (!open) return
    const onKey = (e) => {
      if (e.key !== 'Escape') return
      const ref = open === 'meg' ? megRef : logoRef
      setOpen(null)
      ref.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  // Språket lagres på kontoen (og i nettleseren), så det følger brukeren til andre enheter
  const toggleLang = () => {
    const next = lang === 'en' ? 'no' : 'en'
    setLangState(next)
    setOpen(null)
    changeLanguage(next, { userId, isDemo })
  }

  const goHome = async () => {
    setOpen(null)
    // Demoen avsluttes når man går til hjemmesiden, så forsiden vises som for en ny besøkende
    if (isDemo) await signOutDemo()
    navigate(HOME, { state: LANDING_STATE })
  }

  const logout = async () => {
    setOpen(null)
    await (isDemo ? signOutDemo() : signOut())
    navigate(HOME)
  }

  const go = path => { setOpen(null); navigate(path) }
  const next = status.next
  const mine = isMine(next)

  return (
    <>
      <style>{appCss}</style>
      <header className="a-top">
        {/* Et trykk utenfor lukker menyen. Laget står inne i toppfeltet (z-index 100 lager en egen stabel), under
            menyene (200): utenfor toppfeltet ville det dekket menyene, så ingen valg kunne trykkes på. */}
        {open && <div onClick={() => setOpen(null)} style={{ position: 'fixed', inset: 0, zIndex: 150 }} />}
        <div style={{ position: 'relative', zIndex: 200 }}>
          <button ref={logoRef} type="button" className="tb-logo" aria-label={L('Arvklart-meny', 'Arvklart menu')} aria-haspopup="menu" aria-expanded={open === 'logo'}
            onClick={() => setOpen(open === 'logo' ? null : 'logo')}>
            <span aria-hidden="true">ARVKLART</span><Chevron />
          </button>
          {open === 'logo' && (
            <div role="menu" className="a-meny a-logomeny">
              {estateId && <button role="menuitem" className="tb-item" onClick={() => go(`/estate/${estateId}`)}>{status.estate?.name || L('Oversikten i boet', 'The estate overview')}</button>}
              <button role="menuitem" className="tb-item" onClick={() => go(APP_HOME)}>{L('Mine bo', 'My estates')}</button>
              <button role="menuitem" className="tb-item" onClick={goHome}>
                {isDemo ? L('Avslutt demo og gå til hjemmesiden', 'End demo and go to the home page') : L('← Tilbake til hjemmesiden', '← Back to the home page')}
              </button>
            </div>
          )}
        </div>

        <div className="a-topr">
          {estateId && <Link className="a-tl" to={`/estate/${estateId}/praktisk`} aria-current={pathname.endsWith('/praktisk') ? 'page' : undefined}>{L('Praktisk', 'Practical')}</Link>}
          <div style={{ position: 'relative', zIndex: 200 }}>
            <button ref={megRef} type="button" className="a-avb" aria-expanded={open === 'meg'} aria-controls="a-hvp"
              aria-label={L(`Meny for ${name || 'kontoen'}: status og konto`, `Menu for ${name || 'the account'}: status and account`)}
              onClick={() => setOpen(open === 'meg' ? null : 'meg')}>
              <span>{first}</span><Chevron />
              {estateId && mine && <span className="a-avdot" aria-hidden="true" />}
            </button>
            {open === 'meg' && (
              <div className="a-meny a-hvp" id="a-hvp">
                <p className="a-who">{name}{estateId && !status.loading ? ` · ${status.isAdmin ? L('administrator', 'administrator') : L('arving', 'heir')}` : ''}</p>
                {estateId && <EstatePanel status={status} mine={mine} onGo={go} />}
                <div className="a-konto">
                  <div className="a-kontohode">{session?.user?.email}</div>
                  <div style={{ borderBottom: '1px solid var(--rule)' }}><TextSizeControl compact /></div>
                  <button className="tb-item" lang={lang === 'en' ? 'no' : 'en'} onClick={toggleLang}>
                    {lang === 'en' ? 'Bytt til norsk' : 'Switch to English'}
                  </button>
                  {[
                    ...(isDemo ? [] : [
                      { label: L('Min profil', 'My profile'), action: () => go('/setup') },
                      { label: L('Min konto', 'My account'), action: () => go('/konto') },
                    ]),
                    ...(profile?.is_founder ? [{ label: 'Founder dashboard', action: () => go('/founder') }] : []),
                    ...(isDemo ? [] : [{ label: L('Tilbake til hjemmesiden', 'Back to the home page'), action: goHome }]),
                    { label: isDemo ? L('Avslutt demo', 'End demo') : L('Logg ut', 'Log out'), action: logout, danger: true },
                  ].map(({ label, action, danger }) => (
                    <button key={label} className={danger ? 'tb-item danger' : 'tb-item'} onClick={action}>{label}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  )
}

// Din neste oppgave og din status i de fire stegene
function EstatePanel({ status, mine, onGo }) {
  if (status.loading) return <p className="a-tx">{L('Henter status …', 'Loading status …')}</p>
  const next = status.next
  return (
    <>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {mine ? (
          <>
            <p className="a-lab">{L('Din neste oppgave', 'Your next task')}</p>
            <p className="a-t">{next.title}</p>
            <button type="button" className="a-btn" onClick={() => onGo(next.path)}>{L('Gå dit →', 'Go there →')}</button>
          </>
        ) : (
          <>
            <p className="a-lab a-okl"><StatusIcon kind="ok" /><span>{L('Du er i rute', 'You are on track')}</span></p>
            <p className="a-t">{L('Du har gjort alt du skal for nå.', 'You have done everything you need to for now.')}</p>
            {next?.text && <p className="a-tx">{next.text}</p>}
            {next?.path && <button type="button" className="a-ghost a-sm" style={{ alignSelf: 'flex-start' }} onClick={() => onGo(next.path)}>{next.action}</button>}
          </>
        )}
      </div>
      <p className="a-sl">{L('DIN STATUS I STEGENE', 'YOUR STATUS IN THE STEPS')}</p>
      <div>
        {status.steps.map(s => (
          <a key={s.key} className="a-sr" href={s.path} onClick={e => { e.preventDefault(); onGo(s.path) }}>
            <span className="a-sn">{s.short}</span>
            <span className={`a-ss ${s.status.kind}`} style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', color: s.status.kind === 'todo' ? 'var(--teak)' : s.status.kind === 'ok' ? 'var(--skog)' : 'var(--muted)', fontWeight: s.status.kind === 'todo' ? 700 : 400 }}>
              <StatusIcon kind={s.status.kind} /><span>{s.status.text}</span>
            </span>
            <span className="a-sa" aria-hidden="true">→</span>
          </a>
        ))}
      </div>
    </>
  )
}

// Demostripen: alle besøkende deler demoen (samme konto og bo), og den nullstilles når noen åpner den.
// På mobil er den kortere, men sier fortsatt hvem den besøkende er, og at det er et offentlig eksempelbo.
export function DemoBanner() {
  return (
    <div className="a-demo">
      <span className="a-dlong">
        {L('Du ser på en', 'You are viewing a')} <strong>demo</strong> {L('av Fam. Hansen sitt bo. Du er Mona, en av tre arvinger og administrator; Kari og Lars har allerede svart. Dette er et offentlig eksempelbo. Ikke skriv personopplysninger. Endringer kan bli nullstilt når andre prøver demoen.', 'of the Hansen family estate. You are Mona, one of three heirs and the administrator; Kari and Lars have already answered. This is a public example estate. Do not enter personal information. Changes may be reset when others try the demo.')}
      </span>
      <span className="a-dshort">
        <span className="a-dmid">{L('Du ser en', 'You are viewing a')} <strong>demo</strong></span><span className="a-dxs"><strong>Demo</strong></span>
        {L(' av Fam. Hansen sitt bo. Du er Mona (admin). Offentlig eksempelbo: ikke skriv personopplysninger.', ' of the Hansen family estate. You are Mona (admin). Public example estate: no personal information.')}
      </span>
    </div>
  )
}

// Bunnteksten med kurven, som på arvklart.no
export function AppFooter() {
  return (
    <footer className="a-fot">
      <div className="a-in">
        <div>
          <span className="a-lg">ARVKLART</span>
          <p>{L('Et digitalt verktøy for fordeling av innbo og løsøre. Familien tar beslutningene.', 'A digital tool for distributing household contents and personal property. The family makes the decisions.')}</p>
        </div>
        <span className="a-sm">
          <Link to="/personvern">{L('Personvern og vilkår', 'Privacy and terms')}</Link> · <Link to="/kontakt">{L('Kontakt', 'Contact')}</Link>
        </span>
      </div>
    </footer>
  )
}
