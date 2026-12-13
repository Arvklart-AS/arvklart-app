import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { L, isEn, setLang } from '../lib/oversettelse/lang'
import { APP_HOME, HOME, LANDING_STATE } from '../lib/navigasjon/routes'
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
// «Bestill her» og «Prøv demo» står utenfor listen, som knapper. Innloggede har «Mine bo» i stedet for «Logg inn».
const NAV = (loggedIn) => [
  { href: '/slik-fungerer-det', label: L('Slik fungerer det', 'How it works') },
  { href: '/veiviser', label: L('Veiviser', 'Guide') },
  { href: '/om-oss', label: L('Om oss', 'About us') },
  { href: '/kontakt', label: L('Kontakt', 'Contact') },
  loggedIn ? { href: APP_HOME, label: L('Mine bo', 'My estates') } : { href: '/logg-inn', label: L('Logg inn', 'Log in') },
]

const FOOT = (loggedIn) => [
  { href: HOME, label: L('Forsiden', 'Home') },
  { href: '/slik-fungerer-det', label: L('Slik fungerer det', 'How it works') },
  { href: '/om-oss', label: L('Om oss', 'About us') },
  { href: '/veiviser', label: L('Veiviser', 'Guide') },
  { href: '/kontakt', label: L('Kontakt', 'Contact') },
  { href: '/personvern', label: L('Personvern', 'Privacy') },
  { href: '/personvern#vilkar', label: L('Vilkår', 'Terms') },
  loggedIn ? { href: APP_HOME, label: L('Mine bo', 'My estates') } : { href: '/logg-inn', label: L('Logg inn', 'Log in') },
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
export function SiteHeader({ demo, current, onFront = false, fylt = false, loggedIn = false }) {
  const menu = useRef(null)
  const hdr = useRef(null)
  const bestill = useBestill({ loggedIn })
  const [vis, setVis] = useState({ fast: true, tema: fylt ? 'lys' : 'mork' })

  useEffect(() => {
    const onKey = (e) => {
      const el = menu.current
      if (e.key === 'Escape' && el?.open) { el.open = false; el.querySelector('summary')?.focus() }
    }
    // Et trykk utenfor menyen lukker den også
    const onDown = (e) => { if (menu.current?.open && !menu.current.contains(e.target)) menu.current.open = false }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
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
          {NAV(loggedIn).map(l => <a key={l.href} href={l.href} {...mark(l.href)}>{l.label}</a>)}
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
            {NAV(loggedIn).map(l => <a key={l.href} href={l.href} {...mark(l.href)}>{l.label}</a>)}
            <a href={bestill.href} onClick={bestill.onClick}>{L('Bestill her', 'Order here')}</a>
          </div>
        </details>
      </div>
    </header>
  )
}

function Footer({ current, loggedIn }) {
  const links = FOOT(loggedIn).filter(l => !(current === HOME && l.href === HOME))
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

export default function SiteLayout({ current, demo, loggedIn = false, children }) {
  const hydrated = useHydrated()
  const navigate = useNavigate()
  const onFront = current === HOME
  const klasser = ['ak', hydrated && 'ak-js', loggedIn && 'ak--innlogget'].filter(Boolean).join(' ')
  // En innlogget som åpner «/» direkte, sendes til appen. Lenkene til forsiden (logoen, brødsmulen og
  // bunnteksten) må derfor si fra at det er forsiden som er ønsket (LANDING_STATE, se LoggedInRoot i App.jsx).
  const tilForsiden = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !e.target.closest(`a[href="${HOME}"]`)) return
    e.preventDefault()
    navigate(HOME, { state: LANDING_STATE })
    window.scrollTo(0, 0)
  }
  return (
    <div className={klasser} lang={isEn() ? 'en' : 'nb'} onClick={loggedIn ? tilForsiden : undefined}>
      <a className="skip" href="#innhold">{L('Hopp til innholdet', 'Skip to content')}</a>
      <SiteHeader demo={demo} current={current} onFront={onFront} loggedIn={loggedIn} />
      <main id="innhold">{children}</main>
      <Footer current={current} loggedIn={loggedIn} />
    </div>
  )
}
