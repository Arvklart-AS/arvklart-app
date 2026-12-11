import { useEffect, useRef, useState } from 'react'
import { L, isEn, setLang } from '../lib/oversettelse/lang'
import { HOME } from '../lib/navigasjon/routes'
import { useHydrated } from './useHydrated'
import useBestill from './useBestill'
import './site.css'

// Rammen rundt de fire offentlige sidene (/, /slik-fungerer-det, /om-oss, /kontakt).
// Designfasit: «designdemo v4» (desember 2026).
//
// All CSS ligger i site.css og er avgrenset til rotklassen «ak». Appen, demoen og innloggingen
// bruker ingen av reglene; se docs/ny-offentlig-nettside.md for hva avgrensningen dekker og ikke.
//
// Språk: sidene finnes på norsk og engelsk gjennom prosjektets egen løsning (L() i src/lib/oversettelse/lang.js).
// Begge språk ligger på samme adresse – språket følger kontoen og hs_lang, ikke URL-en – så det
// finnes ingen egne språkadresser å peke hreflang til. Rotelementet merkes med gjeldende språk.
//
// «Prøv demo» er alltid en lenke til /#demo, så den virker uten JavaScript. Med JavaScript starter
// den demoen med én gang (src/nettsted/useDemo.js). Elementtypen endres ikke ved hydrering.
// «Bestill her» går til innloggingen og videre til betalingen for et nytt bo (src/nettsted/useBestill.js).

// Samme liste i hovedmenyen på brede skjermer og i mobilmenyen, så «Kontakt» finnes i begge.
// «Bestill her» og «Prøv demo» står utenfor listen, som knapper.
const NAV = () => [
  { href: '/slik-fungerer-det', label: L('Slik fungerer det', 'How it works') },
  { href: '/veiviser', label: L('Veiviser', 'Guide') },
  { href: '/om-oss', label: L('Om oss', 'About us') },
  { href: '/kontakt', label: L('Kontakt', 'Contact') },
  { href: '/logg-inn', label: L('Logg inn', 'Log in') },
]

const FOOT = () => [
  { href: HOME, label: L('Forsiden', 'Home') },
  { href: '/slik-fungerer-det', label: L('Slik fungerer det', 'How it works') },
  { href: '/om-oss', label: L('Om oss', 'About us') },
  { href: '/veiviser', label: L('Veiviser', 'Guide') },
  { href: '/kontakt', label: L('Kontakt', 'Contact') },
  { href: '/personvern', label: L('Personvern', 'Privacy') },
  { href: '/personvern#vilkar', label: L('Vilkår', 'Terms') },
  { href: '/logg-inn', label: L('Logg inn', 'Log in') },
]

// Språkbytte for besøkende som ikke er innlogget (innloggede bytter i TopBar og under «Min konto»).
// Siden lastes på nytt, så hele siden – inkludert tittel og lang-attributtet – bytter samtidig.
const toggleLang = (e) => {
  e.preventDefault()
  setLang(isEn() ? 'no' : 'en')
  window.location.reload()
}

export function DemoCta({ demo, className = 'btn', idle, tabIndex }) {
  return (
    <a className={className} href={demo.href} onClick={demo.onClick} tabIndex={tabIndex} aria-busy={demo.busy || undefined}>
      {demo.label(idle)}
    </a>
  )
}

// «Bestill her»: et nytt bo, betalt med Stripe Checkout etter innlogging
export function BestillCta({ bestill, className = 'btn btn--linje' }) {
  return <a className={className} href={bestill.href} onClick={bestill.onClick}>{L('Bestill her', 'Order here')}</a>
}

// Feilmelding fra demoinngangen. Står der knappen står, så den ikke kan overses.
export function DemoError({ demo, center = false }) {
  if (!demo.error) return null
  return <p className={`demofeil${center ? ' demofeil--sentrert' : ''}`} role="alert">{demo.error}</p>
}

// Headeren ligger fast øverst. Over den mørke toppen er den gjennomsiktig; når siden er rullet, er den
// fylt, og fargene følger seksjonen den står over (data-tema på hver seksjon i <main> og bunnteksten).
// Uten JavaScript er den fylt og mørk hele veien, så den er lesbar over alle seksjonene.
//
// fylt: brukes over sider uten mørk topp (veiviseren på /veiviser). Står i flyten, lys og fylt.
//
// Eksportert: /veiviser bruker den samme headeren (src/pages/veiviser/GuidePage.jsx), ikke en kopi.
export function SiteHeader({ demo, current, onFront = false, fylt = false }) {
  const menu = useRef(null)
  const hdr = useRef(null)
  const bestill = useBestill()
  const [vis, setVis] = useState({ fast: true, tema: fylt ? 'lys' : 'mork' })

  useEffect(() => {
    const onKey = (e) => {
      const el = menu.current
      if (e.key === 'Escape' && el?.open) { el.open = false; el.querySelector('summary')?.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (fylt) return
    let raf = 0
    const oppdater = () => {
      raf = 0
      const fast = window.scrollY > 30
      const y = (hdr.current?.offsetHeight || 76) / 2
      let tema = 'mork'
      for (const s of document.querySelectorAll('.ak main > [data-tema], .ak .fot')) {
        const r = s.getBoundingClientRect()
        if (r.top <= y && r.bottom > y) { tema = s.dataset.tema; break }
      }
      setVis(v => (v.fast === fast && v.tema === tema ? v : { fast, tema }))
    }
    const vekk = () => { if (!raf) raf = requestAnimationFrame(oppdater) }
    oppdater()
    window.addEventListener('scroll', vekk, { passive: true })
    window.addEventListener('resize', vekk)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', vekk)
      window.removeEventListener('resize', vekk)
    }
  }, [fylt])

  const closeMenu = (e) => { if (e.target.closest('.menu__panel a') && menu.current) menu.current.open = false }
  const mark = (href) => (href === current ? { 'aria-current': 'page' } : {})

  return (
    <header ref={hdr} className={`hdr${vis.fast ? ' hdr--fast' : ''}${fylt ? ' hdr--fylt' : ''}`} data-tema={vis.tema}>
      <div className="wrap hdr__in">
        <a className="brand" href={onFront ? '#top' : HOME}
          aria-label={onFront ? L('Arvklart, til toppen av siden', 'Arvklart, to the top of the page') : L('Arvklart, til forsiden', 'Arvklart, to the home page')}>
          <span className="brand__mark" aria-hidden="true" />
        </a>

        <nav className="nav" aria-label={L('Hovedmeny', 'Main menu')}>
          {NAV().map(l => <a key={l.href} href={l.href} {...mark(l.href)}>{l.label}</a>)}
        </nav>

        <div className="hdr__knapper">
          <BestillCta bestill={bestill} className="btn btn--sm btn--linje hdr__bestill" />
          <DemoCta demo={demo} className="btn btn--sm" />
        </div>

        {/* <details>, så menyen virker uten JavaScript. Teksten bytter mellom «Meny» og «Lukk» i CSS. */}
        <details className="menu" ref={menu} onClick={closeMenu}>
          <summary>
            <span className="menu__apne">{L('Meny', 'Menu')}</span>
            <span className="menu__lukk">{L('Lukk', 'Close')}</span>
          </summary>
          <div className="menu__panel">
            {NAV().map(l => <a key={l.href} href={l.href} {...mark(l.href)}>{l.label}</a>)}
            <a href={bestill.href} onClick={bestill.onClick}>{L('Bestill her', 'Order here')}</a>
          </div>
        </details>
      </div>
    </header>
  )
}

function Footer({ current }) {
  const links = FOOT().filter(l => !(current === HOME && l.href === HOME))
  return (
    <footer className="fot mork-mat" data-tema="mork">
      <div className="wrap">
        <p className="fot__t">{L(
          'Arvklart er et digitalt verktøy for fordeling av innbo og løsøre. Familien tar beslutningene.',
          'Arvklart is a digital tool for sharing out household contents and personal belongings. The family makes the decisions.',
        )}</p>
        <nav className="fot__lenker" aria-label={L('Bunnmeny', 'Footer menu')}>
          {links.map(l => (
            <a key={l.href} href={l.href} {...(l.href === current ? { 'aria-current': 'page' } : {})}>{l.label}</a>
          ))}
          <a href="#" onClick={toggleLang} lang={isEn() ? 'no' : 'en'}>{isEn() ? 'Norsk' : 'English'}</a>
        </nav>
        <div className="fot__bunn">
          {/* Verifisert mot Enhetsregisteret 19.11.2026; samme opplysninger i personvernerklæringen */}
          <p className="fot__org">Arvklart AS &middot; {L('Org.nr.', 'Company no.')} 938&nbsp;816&nbsp;085</p>
        </div>
      </div>
    </footer>
  )
}

// Pausen for bevegelse (ordskiftet og silkefoldene) huskes mellom besøk, som i designet.
// Den leses først etter hydreringen, så den forhåndsrendrede HTML-en er lik for alle.
const PAUSE_KEY = 'arvklart-bevegelse'
export function usePausedMotion() {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem(PAUSE_KEY) === 'av') setPaused(true) } catch { /* privat modus */ }
  }, [])
  const toggle = () => setPaused(p => {
    try { if (p) localStorage.removeItem(PAUSE_KEY); else localStorage.setItem(PAUSE_KEY, 'av') } catch { /* privat modus */ }
    return !p
  })
  return [paused, toggle]
}

export default function SiteLayout({ current, demo, loggedIn = false, paused = false, children }) {
  const hydrated = useHydrated()
  const onFront = current === HOME
  const klasser = ['ak', hydrated && 'ak-js', loggedIn && 'ak--innlogget', paused && 'ak-pauset'].filter(Boolean).join(' ')
  return (
    <div className={klasser} lang={isEn() ? 'en' : 'nb'}>
      {/* Innlogget ligger menyen i TopBar, og «Hopp til innholdet» hører til den */}
      {!loggedIn && <a className="skip" href="#innhold">{L('Hopp til innholdet', 'Skip to content')}</a>}
      {!loggedIn && <SiteHeader demo={demo} current={current} onFront={onFront} />}
      <main id="innhold">{children}</main>
      <Footer current={current} />
    </div>
  )
}
