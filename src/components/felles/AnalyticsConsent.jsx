// Spørsmålet om samtykke til statistikk på offentlige sider, og valget på /personvern (ConsentSettings).
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { L } from '../../lib/oversettelse/lang'
import { CONSENT_EVENT, canLoadAnalytics, clearAnalyticsCookies, getConsent, hasAuthInUrl, isGtmLoaded, loadGtm, setConsent } from '../../lib/personvern/analytics'
// Registeret over offentlige sider: markedssidene og alle publiserte guider (aldri utkast eller app-sider)
import { pageFor } from '../../seo/registry'

// Samtykke til statistikk (Google Analytics 4 via Google Tag Manager), se src/lib/personvern/analytics.js.
//  - Spørsmålet vises bare på offentlige sider (src/seo/registry.js, også publiserte guider) for besøkende som ikke er innlogget, og først etter at siden er
//    vist (ikke i den forhåndsrendrede HTML-en, så søkemotorer og hydreringen ser samme innhold som før).
//  - «Godta» og «Avslå» er like enkle. Valget kan endres på /personvern#informasjonskapsler.
//  - Er GTM lastet og siden går over i appen (innlogging, demo) eller til en side som ikke er offentlig, lastes
//    siden på nytt uten GTM, så appens adresser aldri sendes til Google.
export default function AnalyticsConsent({ loggedIn }) {
  const { pathname } = useLocation()
  const [consent, setConsentState] = useState(undefined) // undefined = ikke lest ennå (som på serveren)

  useEffect(() => {
    const read = () => setConsentState(getConsent())
    read()
    window.addEventListener(CONSENT_EVENT, read)
    return () => window.removeEventListener(CONSENT_EVENT, read)
  }, [])

  useEffect(() => {
    if (consent === undefined) return
    const allowed = canLoadAnalytics({ consent, page: pageFor(pathname), loggedIn, authInUrl: hasAuthInUrl() })
    if (allowed) { loadGtm(); return }
    // Avslått: fei bort informasjonskapsler som kan ha rukket å bli skrevet rett før GTM fikk
    // beskjed, eller av en måling som allerede var på vei. Da er tilbaketrekkingen uavhengig av
    // timing, i stedet for å virke «som regel».
    if (consent === 'denied') clearAnalyticsCookies()
    if (isGtmLoaded()) window.location.reload()
  }, [consent, pathname, loggedIn])

  if (consent !== null || loggedIn || !pageFor(pathname)) return null
  return (
    // Plasseringen (fixed, side og bunn) ligger i index.html under «.consent-ask», så den kan
    // tilpasses skjermbredden og de faste knappene på de offentlige sidene. Kompakt med vilje (kort
    // tekst, lave knapper), så det dekker lite av siden på mobil. «Godta» og «Avslå» er like store og
    // like utformet; «Avslå» står til venstre og «Godta» til høyre.
    <section className="consent-ask" aria-label={L('Informasjonskapsler', 'Cookies')} style={{
      background: '#F7F6EF', color: '#2A1D14', border: '1px solid rgba(42, 29, 20, 0.16)', borderRadius: '0',
      boxShadow: '0 6px 24px rgba(0,0,0,0.16)', padding: '12px 14px', fontFamily: 'Karla, sans-serif',
    }}>
      <p style={{ fontSize: '0.8125rem', lineHeight: 1.45, color: '#4F463A', marginBottom: '10px' }}>
        <strong style={{ color: '#2A1D14', fontWeight: 600 }}>{L('Tillater du statistikk?', 'Do you allow statistics?')}</strong>{' '}
        {L(
          'Vi bruker Google Analytics på de offentlige sidene. Det lagrer informasjonskapsler og sender opplysninger om besøket til Google. Appen måles aldri.',
          'We use Google Analytics on the public pages. This stores cookies and sends information about the visit to Google. The app is never measured.',
        )}{' '}
        <a href="/personvern#informasjonskapsler" style={{ color: '#2F573E' }}>{L('Les mer', 'Read more')}</a>
      </p>
      <div style={{ display: 'flex', gap: '8px' }}>
        {[['denied', L('Avslå', 'Decline')], ['granted', L('Godta', 'Accept')]].map(([choice, label]) => (
          <button key={choice} onClick={() => setConsent(choice)} style={{
            flex: '1 1 0', minHeight: '36px', padding: '6px 14px', borderRadius: '999px', cursor: 'pointer',
            background: '#24392A', color: '#F4F2EB', border: 'none', fontFamily: 'Karla, sans-serif', fontSize: '0.875rem', fontWeight: 500,
          }}>{label}</button>
        ))}
      </div>
    </section>
  )
}

// Valget på personvernsiden: status og knapp for å endre det (like enkelt å trekke tilbake som å gi)
export function ConsentSettings() {
  const [consent, setConsentState] = useState(undefined)
  useEffect(() => {
    const read = () => setConsentState(getConsent())
    read()
    window.addEventListener(CONSENT_EVENT, read)
    return () => window.removeEventListener(CONSENT_EVENT, read)
  }, [])
  if (consent === undefined) return null
  const status = consent === 'granted' ? L('Du har godtatt statistikk i denne nettleseren.', 'You have accepted statistics in this browser.')
    : consent === 'denied' ? L('Du har avslått statistikk i denne nettleseren.', 'You have declined statistics in this browser.')
      : L('Du har ikke valgt ennå. Ingen statistikk samles inn før du godtar.', 'You have not chosen yet. No statistics are collected until you accept.')
  const btn = { minHeight: '44px', padding: '10px 18px', borderRadius: '999px', cursor: 'pointer', background: '#24392A', color: '#F4F2EB', border: 'none', fontFamily: 'Karla, sans-serif', fontSize: '0.9375rem', marginRight: '10px', marginTop: '6px' }
  return (
    <div style={{ background: '#E2EACD', borderRadius: '0', padding: '14px 16px', marginBottom: '12px' }}>
      <p role="status" style={{ fontSize: '0.9375rem', color: '#2A1D14', marginBottom: '6px' }}>{status}</p>
      {consent !== 'granted' && <button style={btn} onClick={() => setConsent('granted')}>{L('Godta statistikk', 'Accept statistics')}</button>}
      {consent !== 'denied' && <button style={btn} onClick={() => setConsent('denied')}>{consent === 'granted' ? L('Trekk tilbake samtykket', 'Withdraw consent') : L('Avslå statistikk', 'Decline statistics')}</button>}
    </div>
  )
}
