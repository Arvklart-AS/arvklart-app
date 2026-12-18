// Arveveiviseren: på /veiviser direkte i siden (forhåndsrendret), fra et bo (/estate/:id/guide) i iframen.
// Snakker med veiviseren (public/arveveiviser/) og lagrer resultatet i et bo (src/lib/bo/wizardEstate.js).
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { signIn, signUp } from '../../lib/supabase'
import { isDemoSession } from '../../lib/demo/demo'
import {
  getPendingSave, setPendingSave, clearPendingSave,
  listAdminEstates, loadWizardContext, saveWizardToEstate,
} from '../../lib/bo/wizardEstate'
import { checkoutReturn, estatePrice } from '../../lib/betaling/checkoutFlow'
import { L, isEn } from '../../lib/oversettelse/lang'
import { HOME, LANDING_STATE } from '../../lib/navigasjon/routes'
import { usePageData } from '../../seo/pageData'
// Samme header som de andre offentlige sidene — komponenten deles, den kopieres ikke
import { DemoError, SiteHeader } from '../../nettsted/SiteLayout'
import { useHydrated } from '../../nettsted/useHydrated'
import useDemo from '../../nettsted/useDemo'

// Hindrer at en ventende lagring kjøres to ganger hvis siden monteres på nytt underveis
let processingPending = false

// Betalingen hentes først når den trengs: /veiviser er en offentlig side med budsjett for JavaScript
const loadCheckout = () => import('../../lib/betaling/estateCheckout')

// Veiviseren kan vises på to måter:
//  - Direkte i siden (/veiviser lastet fra serveren): byggesteget legger hele veiviseren i <main id="veiviser"
//    data-veiviser-host> etter appen (src/seo/veiviserHost.js), så søkemotorer leser innholdet uten JavaScript.
//    GuidePage viser «Tilbake»-linjen og dialogene og snakker med veiviseren i samme vindu (postMessage til window).
//  - I en iframe (/arveveiviser/ramme.html): fra et bo (/estate/:id/guide), når /veiviser åpnes ved navigering inne
//    i appen, og for engelsk når den engelske veiviseren er slått på. Som før.
// Meldingene (veiviser-ready, -context, -save, -saved, -back, -navigate) er de samme i begge tilfeller.
const hostEl = () => (typeof document === 'undefined' ? null : document.querySelector('[data-veiviser-host]'))
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect
// Veiviseren i siden vises bare mens /veiviser er åpen; navigerer man videre i appen, skjules den
function setHostActive(on) {
  const el = hostEl()
  if (!el) return
  el.hidden = !on
  document.documentElement.classList.toggle('vv-off', !on)
}
// Ligger i begge trærne i App: skjuler veiviseren i siden på alle andre ruter enn /veiviser
export function VeiviserHostGuard() {
  const { pathname } = useLocation()
  useIsoLayoutEffect(() => {
    const el = hostEl()
    if (el && !el.hasAttribute('data-vv-active')) setHostActive(false)
  }, [pathname])
  return null
}

// Engelsk arveveiviser vises bare når den er slått på (VITE_GUIDE_EN=true) etter juridisk gjennomgang av de
// engelske tekstene. Til da får engelske brukere den norske veiviseren med en forklaring.
const GUIDE_EN = import.meta.env.VITE_GUIDE_EN === 'true'
// Veiviseren som egen side, til iframen (noindex; /veiviser.html sendes permanent til /veiviser)
const FRAME = '/arveveiviser/ramme.html'

export default function GuidePage({ standalone = false, session = null, onToast = () => {} }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const { pathname, search } = useLocation()
  const pageData = usePageData()
  const hydrated = useHydrated()
  // Demoinngangen i headeren er den samme som på de andre offentlige sidene (src/nettsted/useDemo.js)
  const demo = useDemo({ loggedIn: Boolean(session) })
  // Veiviseren ligger i siden (se over): bare /veiviser lastet fra serveren, og ikke engelsk veiviser (den er i rammen)
  const inline = !id && pageData?.kind === 'veiviser' && pageData.path === pathname && !(isEn() && GUIDE_EN)
    && (typeof document === 'undefined' || Boolean(hostEl()))
  const frameRef = useRef(null)
  const contextRef = useRef(null)
  const contextSeq = useRef(0)
  // Brukeren logget inn for å lagre svar fra veiviseren: veiviseren kan ta med svarene fra før innlogging
  const adoptRef = useRef(false)
  const [modal, setModal] = useState(null) // { kind: 'auth' | 'choose', login, request, newName }
  const [busy, setBusy] = useState(false)
  const userId = session?.user?.id
  const userEmail = session?.user?.email || ''
  const isDemo = isDemoSession(session)
  // Opened from the landing page (no estate) — go back to the home page instead
  // Tilbake til boet, eller til forsiden (også for innloggede, som /home før)
  const backPath = id ? `/estate/${id}` : HOME
  const goBack = useCallback(() => navigate(backPath, id ? undefined : { state: LANDING_STATE }), [navigate, backPath, id])

  // onToast kan være en ny funksjon ved hver rendring; effektene under skal ikke kjøres på nytt av det
  const toastRef = useRef(onToast)
  useEffect(() => { toastRef.current = onToast }, [onToast])
  const toast = useCallback((...args) => toastRef.current?.(...args), [])

  const toFrame = useCallback(msg => {
    const target = inline ? window : frameRef.current?.contentWindow
    target?.postMessage(msg, window.location.origin)
  }, [inline])

  useIsoLayoutEffect(() => {
    if (!inline) return
    const el = hostEl()
    el.setAttribute('data-vv-active', '')
    setHostActive(true)
    // Linjen øverst (#root) blir stående når man blar: det veiviseren ruller fram (neste spørsmål) og
    // tastaturfokus skal havne under den, ikke bak den
    const html = document.documentElement
    const bar = document.getElementById('root')
    const pad = () => { html.style.scrollPaddingTop = `${bar.offsetHeight}px` }
    pad()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(pad) : null
    ro?.observe(bar)
    return () => { ro?.disconnect(); html.style.scrollPaddingTop = ''; el.removeAttribute('data-vv-active'); setHostActive(false) }
  }, [inline])

  // Forteller veiviseren hvem som er innlogget, hvilket bo den er åpnet fra og hva som er lagret der.
  // Veiviseren lagrer svarene i nettleseren per bruker og bo ut fra dette.
  const sendContext = useCallback(async () => {
    const seq = ++contextSeq.current
    let ctx = { type: 'veiviser-context', loggedIn: Boolean(userId), userId: userId || null, estateId: id || null, estate: null, saved: null, adoptAnonymous: adoptRef.current }
    if (userId && id) {
      try {
        const { estate, saved } = await loadWizardContext(id, userId)
        ctx = { ...ctx, estate, saved }
      } catch { /* veiviseren virker også uten boets navn og lagrede svar */ }
    }
    if (seq !== contextSeq.current) return // en nyere kontekst er allerede på vei
    contextRef.current = ctx
    toFrame(ctx)
  }, [id, userId, toFrame])

  const doSave = useCallback(async (estateId, request) => {
    const result = await saveWizardToEstate(estateId, userId, request)
    if (result.error) {
      toFrame({ type: 'veiviser-saved', ok: false, error: L('Lagringen feilet: ', 'Saving failed: ') + result.error.message })
      return null
    }
    return result
  }, [userId, toFrame])

  // Lagring som venter (samme e-post som startet den, ett forsøk):
  //  - Startet før innlogging: brukeren velger bo når hen er logget inn. Et nytt bo betales, så det opprettes
  //    aldri av seg selv.
  //  - Startet før betalingen (orderId): tilbake fra Stripe venter vi på boet serveren oppretter, og lagrer der.
  //    Feiler lagringen, står boet i listen, og brukeren kan lagre på nytt i det.
  useEffect(() => {
    if (!userId) return
    if (isDemo) { clearPendingSave(); return }
    if (processingPending) return
    const pending = getPendingSave(userEmail)
    if (!pending) return
    processingPending = true
    clearPendingSave()
    adoptRef.current = true
    if (contextRef.current) sendContext()
    if (!pending.orderId) {
      processingPending = false
      setModal({ kind: 'choose', request: pending.request, newName: pending.estateName })
      return
    }
    const ret = checkoutReturn(search)
    if (ret) navigate(pathname, { replace: true })
    ;(async () => {
      setBusy(true)
      try {
        const { finishWizardCheckout } = await loadCheckout()
        await finishWizardCheckout({ pending, ret, doSave, toast, navigate })
      } catch (err) {
        toast(L('Kunne ikke lagre resultatet: ', 'Could not save the result: ') + (err?.message || L('ukjent feil', 'unknown error')), 'error')
      } finally {
        processingPending = false
        setBusy(false)
      }
    })()
  }, [userId, userEmail, isDemo, doSave, navigate, toast, sendContext])

  useEffect(() => {
    const onMessage = async (e) => {
      if (e.origin !== window.location.origin || e.source !== (inline ? window : frameRef.current?.contentWindow)) return
      const m = e.data || {}
      if (m.type === 'veiviser-back') goBack()
      if (m.type === 'veiviser-ready') sendContext()
      if (m.type === 'veiviser-navigate' && typeof m.path === 'string' && /^\/estate\/[\w-]+(\/[\w-]+)?$/.test(m.path)) navigate(m.path)
      if (m.type === 'veiviser-save') {
        const request = { answers: m.answers, payload: m.payload }
        if (isDemo) {
          toFrame({ type: 'veiviser-saved', ok: false, error: L('Demo-kontoen kan ikke lagre. Opprett din egen bruker for å lagre resultatet.', 'The demo account cannot save. Create your own account to save the result.') })
        } else if (!userId) {
          setModal({ kind: 'auth', login: Boolean(m.login), request })
        } else if (id) {
          // Boet og rollen må være kjent før vi lagrer – hent dem hvis konteksten ikke er lastet ennå
          let estate = contextRef.current?.estateId === id ? contextRef.current.estate : null
          if (!estate) {
            try { estate = (await loadWizardContext(id, userId)).estate } catch { estate = null }
          }
          if (!estate) {
            toFrame({ type: 'veiviser-saved', ok: false, error: L('Vi fant ikke boet. Last inn siden på nytt og prøv igjen.', 'We could not find the estate. Reload the page and try again.') })
            return
          }
          if (estate.role !== 'admin') {
            toFrame({ type: 'veiviser-saved', ok: false, error: L('Bare administratorer av boet kan lagre resultatet her.', 'Only administrators of the estate can save the result here.') })
            return
          }
          const saved = await doSave(id, request)
          if (saved) {
            const text = saved.heirsKept
              ? L('Lagret! Stegene dere bør gjøre er oppdatert i boet. Arvingene er ikke endret, fordi veiviseren ikke kan beregne fordelingen ennå. Har dere lagret andeler fra veiviseren tidligere, kan de være feil: sjekk dem under «Bo og familie».', 'Saved! The steps you should take have been updated in the estate. The heirs were not changed, because the guide cannot calculate the distribution yet. If you saved shares from the guide earlier, they may be wrong: check them under «Estate and family».')
              : L(`Lagret! ${saved.heirs} arvinger og stegene dere bør gjøre er oppdatert i boet.`, `Saved! ${saved.heirs} heirs and the steps you should take have been updated in the estate.`)
            toFrame({ type: 'veiviser-saved', ok: true, estate, savedAt: saved.savedAt, text })
          }
        } else {
          setModal({ kind: 'choose', request })
        }
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [goBack, navigate, sendContext, doSave, toFrame, userId, id, isDemo, inline])

  // Ny kontekst når innlogging eller bo endres mens veiviseren er åpen. I siden sendes den også straks: veiviseren
  // kan ha sagt «ready» før appen begynte å lytte (og svarer appen før veiviseren lytter, kommer «ready» etterpå).
  useEffect(() => { if (inline || contextRef.current) sendContext() }, [sendContext, inline])

  const closeModal = useCallback(() => {
    setModal(null)
    toFrame({ type: 'veiviser-saved', ok: false, cancelled: true })
  }, [toFrame])

  const saveInto = async (estateId, estateName) => {
    setBusy(true)
    const saved = await doSave(estateId, modal.request)
    setBusy(false)
    if (!saved) return
    setModal(null)
    toast(L(`Resultatet er lagret i «${estateName}» ✓`, `The result has been saved in «${estateName}» ✓`))
    navigate(`/estate/${estateId}/guide`)
  }

  // Nytt bo: betales med Stripe. Svarene tas vare på til brukeren er tilbake (se lagringen som venter over).
  const createAndSave = async (name) => {
    const request = modal.request
    setBusy(true)
    let checkout = null
    try {
      checkout = await loadCheckout()
      await checkout.startEstateCheckout({ name, source: 'veiviser' }, (url, data) => {
        setPendingSave({ request, estateName: name, email: userEmail, orderId: data.order_id })
        window.location.assign(url)
      }, () => setBusy(false))
    } catch (err) {
      setBusy(false)
      // Uten modulen (nettfeil) vises nettleserens feilmelding
      toast(checkout ? checkout.checkoutErrorMessage(err?.code) : String(err?.message), 'error')
    }
  }

  // «Tilbake» utelått der den offentlige headeren står over: den har både logoen og menyen,
  // og to navigasjoner over hverandre tok en tredel av første skjermbilde på mobil.
  const visTilbake = !(inline && !session)
  const enMerknad = isEn() && !GUIDE_EN
  const bar = (visTilbake || busy || enMerknad) ? (
      <div style={{ padding: '12px 20px', background: '#F7F6EF', borderBottom: '1px solid rgba(42, 29, 20, 0.16)', display: 'flex', alignItems: 'center', gap: '12px' }}>
        {visTilbake && (
          <button onClick={goBack} style={{ background: 'none', border: 'none', color: '#4F463A', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif' }}>
            {id ? L('← Tilbake til boet', '← Back to the estate') : L('← Tilbake til hjemmesiden', '← Back to the home page')}
          </button>
        )}
        {busy && <span style={{ fontSize: '0.8125rem', color: '#2F573E', fontFamily: 'Karla, sans-serif' }}>{L('Lagrer i boet …', 'Saving to the estate …')}</span>}
        {enMerknad && <span style={{ fontSize: '0.8125rem', color: '#4F463A', fontFamily: 'Karla, sans-serif', marginLeft: visTilbake ? 'auto' : 0 }}>The inheritance guide follows Norwegian law and is only available in Norwegian.</span>}
      </div>
  ) : null
  const modals = (
    <>
      {modal?.kind === 'auth' && (
        <AuthModal startInLogin={modal.login} request={modal.request} onClose={closeModal} />
      )}
      {modal?.kind === 'choose' && (
        <ChooseEstateModal userId={userId} busy={busy} initialName={modal.newName} onClose={closeModal} onChoose={saveInto} onCreate={createAndSave} />
      )}
    </>
  )

  // Veiviseren står i siden under appen: headeren, linjen og dialogene her (de blir stående øverst,
  // se veiviserHost.js, som gjør #root klebrig). Veiviserens eget innhold og adressene er urørt.
  //
  // Headeren er den delte komponenten fra src/nettsted/SiteLayout.jsx. CSS-en i site.css er avgrenset til
  // rotklassen «ak», så headeren må ligge inne i en «ak»-rot. Den dekker bare headeren, ikke veiviseren.
  //
  // Språkvalget er ærlig: menyen følger brukerens språk, men veiviserens innhold er norsk, og
  // linjen under sier det på engelsk (se «bar» over). Ingen oversettelse er lovet.
  //
  // Innlogget ligger menyen i TopBar, som på de andre offentlige sidene, og headeren er skjult.
  if (inline) return (
    <>
      {!session && (
        <div className={`ak${hydrated ? ' ak-js' : ''}`} lang={isEn() ? 'en' : 'nb'}>
          <a className="skip" href="#veiviser">{L('Hopp til veiviseren', 'Skip to the guide')}</a>
          <SiteHeader demo={demo} current="/veiviser" fylt />
          <div className="wrap" data-tema="lys"><DemoError demo={demo} center /></div>
        </div>
      )}
      {bar}
      {modals}
    </>
  )

  return (
    <div className={standalone ? 'guide-shell standalone' : 'guide-shell'} style={{ height: standalone ? '100vh' : 'calc(100vh - 56px)', display: 'flex', flexDirection: 'column' }}>
      {/* Mobilnettlesere regner adresselinjen med i vh; dvh er den synlige høyden (lik vh på PC) */}
      <style>{`@supports (height: 100dvh) { .guide-shell { height: calc(100dvh - 56px) !important; } .guide-shell.standalone { height: 100dvh !important; } }`}</style>
      {bar}
      <iframe
        ref={frameRef}
        src={(id ? `${FRAME}?bo=${encodeURIComponent(id)}` : `${FRAME}?back=home`) + (isEn() && GUIDE_EN ? '&lang=en' : '')}
        style={{ flex: 1, border: 'none', width: '100%' }}
        title={L('Arveprosess-veiviser', 'Inheritance process guide')}
      />
      {modals}
    </div>
  )
}

// ── Dialoger ─────────────────────────────────────────────────
const font = 'Karla, sans-serif'
const inputStyle = { width: '100%', padding: '11px 14px', border: '1px solid #4F463A', borderRadius: '0', fontSize: '0.9375rem', background: '#F7F6EF', color: '#2A1D14', fontFamily: font, boxSizing: 'border-box' }
const labelStyle = { display: 'block', fontSize: '0.8125rem', color: '#2A1D14', marginBottom: '6px' }

function Overlay({ title, intro, onClose, children }) {
  const boxRef = useRef(null)
  // Flytt fokus inn i dialogen (det ligger ellers i veiviseren), så tastatur og Escape virker
  useEffect(() => {
    const first = boxRef.current?.querySelector('input') || boxRef.current?.querySelector('button:not([data-close])')
    ;(first || boxRef.current)?.focus()
  }, [])
  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={e => { if (e.target === e.currentTarget) onClose() }}
      style={{ position: 'fixed', inset: 0, background: 'rgba(58,47,38,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px', zIndex: 1000, fontFamily: font }}>
      <div ref={boxRef} tabIndex={-1} style={{ background: '#fff', borderRadius: '0', padding: '28px', width: '100%', maxWidth: '440px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 12px 48px rgba(0,0,0,0.18)', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '8px' }}>
          <h2 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.375rem', fontWeight: '400', color: '#2A1D14', margin: 0 }}>{title}</h2>
          <button onClick={onClose} data-close aria-label={L('Lukk', 'Close')} style={{ background: 'none', border: 'none', fontSize: '1.375rem', lineHeight: 1, color: '#4F463A', cursor: 'pointer' }}>×</button>
        </div>
        {intro && <p style={{ fontSize: '0.875rem', color: '#4F463A', lineHeight: 1.6, margin: '0 0 20px' }}>{intro}</p>}
        {children}
      </div>
    </div>
  )
}

function PrimaryButton({ children, disabled, onClick }) {
  return (
    <button onClick={onClick} disabled={disabled} style={{ width: '100%', padding: '13px', background: disabled ? '#D9DCCB' : '#24392A', color: '#F4F2EB', border: 'none', borderRadius: '0', cursor: disabled ? 'not-allowed' : 'pointer', fontSize: '0.9375rem', fontFamily: font }}>
      {children}
    </button>
  )
}

function AuthModal({ startInLogin, request, onClose }) {
  const [mode, setMode] = useState(startInLogin ? 'login' : 'signup')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [estateName, setEstateName] = useState(() => L('Arveoppgjør', 'Estate settlement'))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [info, setInfo] = useState(null)

  const message = msg => {
    if (msg.includes('Invalid login')) return L('Feil e-post eller passord.', 'Wrong email or password.')
    if (msg.includes('already registered')) return L('E-posten er allerede registrert. Logg inn i stedet.', 'This email is already registered. Log in instead.')
    if (msg.includes('known to be weak') || msg.includes('pwned')) return L('Passordet finnes i kjente datalekkasjer. Velg et annet.', 'This password appears in known data breaches. Choose another one.')
    if (msg.includes('Password should')) return L('Passordet må ha minst 6 tegn.', 'The password must have at least 6 characters.')
    if (msg.includes('Email not confirmed')) return null
    return msg
  }

  const canSubmit = email.trim() && password.length >= (mode === 'signup' ? 6 : 1) && estateName.trim() && (mode === 'login' || name.trim())

  const submit = async () => {
    if (!canSubmit || loading) return
    setLoading(true); setError(null)
    // Svarene tas vare på til brukeren er logget inn – også hvis e-posten må bekreftes først.
    // Lagringen er bundet til denne e-posten, så den ikke fullføres for noen andre som logger inn.
    setPendingSave({ request, estateName: estateName.trim(), email: email.trim() })
    if (mode === 'signup') {
      // Profilen opprettes fra navnet i App når brukeren er logget inn (også etter e-postbekreftelse)
      const { data, error: err } = await signUp(email.trim(), password, name.trim())
      if (err) { setError(message(err.message)); setLoading(false); clearPendingSave(); return }
      if (!data?.session) {
        setLoading(false)
        // Tom identities betyr at e-posten allerede er registrert
        if (data?.user && !data.user.identities?.length) { setError(message('already registered')); clearPendingSave() }
        else setInfo(L('Vi har sendt deg en e-post. Bekreft adressen og logg inn – svarene dine er tatt vare på, og du kan lagre dem i et bo når du logger inn.', 'We have sent you an email. Confirm your address and log in – your answers are kept, and you can save them in an estate when you log in.'))
        return
      }
    } else {
      const { error: err } = await signIn(email.trim(), password)
      if (err) {
        setLoading(false)
        if (err.message.includes('Email not confirmed')) setInfo(L('E-posten din er ikke bekreftet ennå. Sjekk innboksen din, og logg inn igjen etterpå.', 'Your email has not been confirmed yet. Check your inbox and log in again afterwards.'))
        else { setError(message(err.message)); clearPendingSave() }
        return
      }
    }
    // Innloggingen fører til at appen åpner veiviseren på nytt, der brukeren velger bo (se lagringen som venter).
  }

  const onKey = e => { if (e.key === 'Enter') submit() }

  // Lukkes dialogen, er lagringen avbrutt – med mindre vi venter på at e-posten blir bekreftet
  const close = () => {
    if (!info) clearPendingSave()
    onClose()
  }

  return (
    <Overlay
      title={mode === 'signup' ? L('Opprett bruker og lagre', 'Create account and save') : L('Logg inn og lagre', 'Log in and save')}
      intro={L(
        `Når du er logget inn, lagrer du resultatet i et bo: arvingene, fordelingen og stegene dere bør gjøre. Et nytt bo koster ${estatePrice()} (engangsbeløp). Du kan endre svarene når som helst.`,
        `Once logged in, you save the result in an estate: the heirs, the distribution and the steps you should take. A new estate costs ${estatePrice()} (one-off payment). You can change the answers at any time.`,
      )}
      onClose={close}>
      {info ? (
        <p style={{ background: '#E2EACD', color: '#2F573E', padding: '14px', borderRadius: '0', fontSize: '0.875rem', lineHeight: 1.6 }}>{info}</p>
      ) : (
        <>
          <div style={{ display: 'flex', background: '#E2EACD', borderRadius: '0', padding: '4px', marginBottom: '20px' }}>
            {[['signup', L('Ny bruker', 'New user')], ['login', L('Har bruker', 'Have an account')]].map(([m, l]) => (
              <button key={m} onClick={() => { setMode(m); setError(null) }} style={{
                flex: 1, padding: '9px', border: 'none', borderRadius: '0', cursor: 'pointer', fontSize: '0.875rem', fontFamily: font,
                background: mode === m ? '#fff' : 'transparent', color: mode === m ? '#2A1D14' : '#4F463A',
                boxShadow: mode === m ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
              }}>{l}</button>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginBottom: '18px' }}>
            {mode === 'signup' && (
              <div><label style={labelStyle} htmlFor="wz-name">{L('Ditt navn', 'Your name')}</label>
                <input id="wz-name" value={name} onChange={e => setName(e.target.value)} onKeyDown={onKey} maxLength={100} autoComplete="name" style={inputStyle} /></div>
            )}
            <div><label style={labelStyle} htmlFor="wz-email">{L('E-post', 'Email')}</label>
              <input id="wz-email" type="email" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={onKey} maxLength={254} autoComplete="email" style={inputStyle} /></div>
            <div><label style={labelStyle} htmlFor="wz-password">{L('Passord', 'Password')}</label>
              <input id="wz-password" type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={onKey} maxLength={128}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} placeholder={mode === 'signup' ? L('Minst 6 tegn', 'At least 6 characters') : ''} style={inputStyle} /></div>
            <div><label style={labelStyle} htmlFor="wz-estate">{L('Navn på boet', 'Estate name')}</label>
              <input id="wz-estate" value={estateName} onChange={e => setEstateName(e.target.value)} onKeyDown={onKey} maxLength={200} placeholder={L('f.eks. Boet etter Kari Hansen', 'e.g. The estate of Jane Smith')} style={inputStyle} />
              <p style={{ fontSize: '0.75rem', color: '#4F463A', margin: '6px 0 0' }}>{L('Du kan endre navnet senere.', 'You can change the name later.')}</p></div>
          </div>
          {error && <p role="alert" style={{ color: '#9A3B2E', fontSize: '0.875rem', margin: '0 0 14px' }}>{error}</p>}
          <PrimaryButton onClick={submit} disabled={!canSubmit || loading}>
            {loading ? L('Vent litt …', 'Please wait …') : mode === 'signup' ? L('Opprett bruker og lagre', 'Create account and save') : L('Logg inn og lagre', 'Log in and save')}
          </PrimaryButton>
          {mode === 'signup' && (
            <p style={{ textAlign: 'center', marginTop: '12px', fontSize: '0.75rem', color: '#4F463A', lineHeight: 1.6 }}>
              {L('Ved å opprette bruker godtar du våre', 'By creating an account you accept our')} <a href="/personvern" target="_blank" rel="noopener noreferrer" style={{ color: '#2F573E' }}>{L('vilkår og personvernerklæring', 'terms and privacy policy')}</a>.
            </p>
          )}
        </>
      )}
    </Overlay>
  )
}

function ChooseEstateModal({ userId, busy, initialName, onClose, onChoose, onCreate }) {
  const [estates, setEstates] = useState(null)
  const [name, setName] = useState(() => initialName || L('Arveoppgjør', 'Estate settlement'))
  const [accepted, setAccepted] = useState(false)
  useEffect(() => { listAdminEstates(userId).then(setEstates) }, [userId])

  return (
    <Overlay
      title={L('Lagre i et bo', 'Save to an estate')}
      intro={L(
        'Velg hvilket bo resultatet skal lagres i, eller opprett et nytt. Arvinger og steg fra veiviseren legges inn – det du har lagt inn selv, blir ikke endret.',
        'Choose which estate to save the result in, or create a new one. Heirs and steps from the guide are added – what you entered yourself is not changed.',
      )}
      onClose={onClose}>
      {estates === null ? <p style={{ color: '#4F463A', fontSize: '0.875rem' }}>{L('Laster …', 'Loading …')}</p> : (
        <>
          {estates.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '20px' }}>
              {estates.map(e => (
                <button key={e.id} disabled={busy} onClick={() => onChoose(e.id, e.name)} style={{ textAlign: 'left', padding: '13px 14px', background: '#F7F6EF', border: '1px solid rgba(42, 29, 20, 0.16)', borderRadius: '0', cursor: 'pointer', fontSize: '0.9375rem', color: '#2A1D14', fontFamily: font }}>
                  {e.name}
                </button>
              ))}
            </div>
          )}
          <label style={labelStyle} htmlFor="wz-new-estate">{estates.length ? L('Eller opprett et nytt bo', 'Or create a new estate') : L('Navn på det nye boet', 'Name of the new estate')}</label>
          <input id="wz-new-estate" value={name} onChange={e => setName(e.target.value)} maxLength={200} style={{ ...inputStyle, marginBottom: '10px' }} />
          <p style={{ fontSize: '0.8125rem', color: '#4F463A', lineHeight: 1.6, margin: '0 0 12px' }}>
            {L(`Et nytt bo koster ${estatePrice()} (engangsbeløp), betalt hos Stripe.`, `A new estate costs ${estatePrice()} (one-off payment), paid with Stripe.`)}
          </p>
          <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '0.8125rem', color: '#2A1D14', lineHeight: 1.5, margin: '0 0 14px', cursor: 'pointer' }}>
            <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} style={{ marginTop: '3px', accentColor: '#24392A', width: '16px', height: '16px', flexShrink: 0 }} />
            <span>{L('Jeg godtar', 'I accept the')} <a href="/personvern#vilkar" target="_blank" rel="noopener noreferrer" style={{ color: '#2F573E' }}>{L('vilkårene', 'terms')}</a>{L(', og ber om at boet opprettes straks etter betalingen.', ', and ask for the estate to be created right after the payment.')}</span>
          </label>
          <PrimaryButton disabled={!name.trim() || !accepted || busy} onClick={() => onCreate(name.trim())}>{busy ? L('Går til betaling …', 'Going to payment …') : L(`Gå til betaling (${estatePrice()})`, `Go to payment (${estatePrice()})`)}</PrimaryButton>
        </>
      )}
    </Overlay>
  )
}
