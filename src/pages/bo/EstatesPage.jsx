// Mine bo (/app, inngangen til appen): brukerens bo, «Bli med» med kode og «Nytt bo» (betaling med Stripe).
// Utseendet følger app-designet fra 11.12.2026: boene står som rader, slik stegene står på oversikten i et bo.
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getMyEstates } from '../../lib/supabase'
import { usePlan } from '../../hooks/usePlan'
import { joinEstateByCode } from '../../lib/bo/joinEstate'
import { isDemoSession } from '../../lib/demo/demo'
import { APP_HOME } from '../../lib/navigasjon/routes'
import { checkoutErrorMessage, checkoutReturn, estatePrice, orderStatusMessage, startEstateCheckout, waitForEstate } from '../../lib/betaling/estateCheckout'
import { hasOrderParam, takeOrderIntent } from '../../lib/betaling/checkoutFlow'
import { PageHead } from '../../components/felles/Steps'
import { L, locale } from '../../lib/oversettelse/lang'

export default function EstatesPage({ session, profile, onToast }) {
  const [estates, setEstates] = useState([])
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)
  const [accepted, setAccepted] = useState(false)
  // Tilbake fra Stripe: { status: 'waiting' } mens boet opprettes, ellers meldingen om hvorfor det ikke er klart
  const [payment, setPayment] = useState(null)
  const { search } = useLocation()
  const returned = useRef(false)
  const [joinCode, setJoinCode] = useState('')
  const navigate = useNavigate()
  const [joining, setJoining] = useState(false)
  const { limit } = usePlan()

  const load = async () => {
    const { data, error } = await getMyEstates(session.user.id)
    if (error) onToast(L('Kunne ikke hente boene dine. Last siden på nytt.', 'Could not load your estates. Reload the page.'), 'error')
    setEstates(data || [])
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  // «Bestill her» fra nettsiden (/app?nytt=1, eller ønsket som ble husket ved innloggingen): skjemaet
  // «Nytt bo» åpnes, så brukeren kan gi boet et navn, godta vilkårene og gå videre til betalingen.
  const nameRef = useRef(null)
  useEffect(() => {
    const fromLink = hasOrderParam(search, 'nytt')
    const remembered = takeOrderIntent()
    if (fromLink) navigate(APP_HOME, { replace: true })
    if ((fromLink || remembered) && !isDemoSession(session)) setShowNew(true)
  }, [])
  useEffect(() => { if (showNew) nameRef.current?.focus() }, [showNew])

  // Et nytt bo betales med Stripe (engangsbeløp). Boet opprettes av serveren når betalingen er bekreftet, og
  // brukeren kommer tilbake hit (se effekten under). Demoen kan ikke kjøpe.
  const create = async () => {
    if (!newName.trim() || !accepted || creating) return
    if (isDemoSession(session)) { onToast(checkoutErrorMessage('demo'), 'error'); return }
    const myEstates = estates.filter(e => e.role === 'admin').length
    if (myEstates >= limit('estates')) { onToast(L(`Oppgrader for å opprette mer enn ${limit('estates')} bo`, `Upgrade to create more than ${limit('estates')} estates`), 'error'); return }
    setCreating(true)
    try {
      await startEstateCheckout({ name: newName.trim(), description: newDesc.trim(), source: 'app' }, undefined, () => setCreating(false))
      // Nettleseren er på vei til Stripe; knappen står som «Går til betaling …» til siden byttes
    } catch (err) {
      onToast(checkoutErrorMessage(err?.code), 'error')
      setCreating(false)
    }
  }

  // Tilbake fra Stripe (?betaling=fullfort|avbrutt&ordre=…): vent på boet og åpne det, eller si hvorfor ikke
  useEffect(() => {
    const ret = checkoutReturn(search)
    if (!ret || returned.current) return
    returned.current = true
    navigate(APP_HOME, { replace: true })
    if (ret.status === 'avbrutt') {
      onToast(L('Betalingen ble avbrutt. Ingen bo er opprettet, og du er ikke belastet.', 'The payment was cancelled. No estate has been created, and you have not been charged.'))
      return
    }
    setPayment({ status: 'waiting' })
    waitForEstate(ret.order).then(result => {
      if (result?.status === 'completed' && result.estate_id) {
        onToast(L('Betalingen er mottatt, og boet er opprettet ✓', 'Payment received, and the estate has been created ✓'))
        navigate(`/estate/${result.estate_id}`)
        return
      }
      setPayment({ status: result?.status || 'pending', text: orderStatusMessage(result) })
      load()
    })
  }, [search])

  const joinByCode = async () => {
    if (!joinCode.trim() || joining) return
    setJoining(true)
    const { estate, error } = await joinEstateByCode(joinCode, session.user.email)
    setJoining(false)
    if (error) { onToast(error, 'error'); return }
    onToast(L(`Ble med i "${estate.name}" ✓`, `Joined "${estate.name}" ✓`))
    load(); setJoinCode('')
  }

  const firstName = profile?.display_name?.split(' ')[0]
  return (
    <div className="a-side">
      <PageHead eye={L('Mine bo', 'My estates')} title={firstName ? L(`Velkommen tilbake, ${firstName}`, `Welcome back, ${firstName}`) : L('Velkommen tilbake', 'Welcome back')}
        intro={L('Her er boene du er med i. Åpne et bo for å fortsette der dere slapp, bli med i et bo med en invitasjonskode, eller opprett et nytt.', 'Here are the estates you are part of. Open one to continue where you left off, join an estate with an invite code, or create a new one.')}>
        <button type="button" className="a-btn" onClick={() => setShowNew(!showNew)} aria-expanded={showNew} aria-controls="nytt-bo">{L('+ Nytt bo', '+ New estate')}</button>
      </PageHead>

      {payment && (
        <div className="a-box" role="status">
          <p className="a-itxt" style={{ margin: 0 }}>
            {payment.status === 'waiting'
              ? L('Betalingen er mottatt. Vi oppretter boet …', 'Payment received. We are creating the estate …')
              : payment.text}
          </p>
        </div>
      )}

      {showNew && (
        <section id="nytt-bo" className="a-sec a-box" aria-labelledby="nytt-bo-tittel">
          <h2 id="nytt-bo-tittel">{L('Opprett nytt bo', 'Create new estate')}</h2>
          <div className="a-hform a-en">
            <div className="a-f">
              <label htmlFor="estates-f1">{L('Navn på boet *', 'Estate name *')}</label>
              <input id="estates-f1" className="a-inp" ref={nameRef} value={newName} onChange={e => setNewName(e.target.value)} placeholder={L('f.eks. Hansens familiebu', 'e.g. The Hansen family estate')} maxLength={200} />
            </div>
            <div className="a-f">
              <label htmlFor="estates-f2">{L('Beskrivelse (valgfri)', 'Description (optional)')}</label>
              <input id="estates-f2" className="a-inp" value={newDesc} onChange={e => setNewDesc(e.target.value)} placeholder={L('f.eks. Gjenstander fra bestefars hus', 'e.g. Items from grandfather\'s house')} maxLength={500} />
            </div>
          </div>
          <p className="a-itxt" style={{ margin: 0 }}>
            <strong>{L(`Et nytt bo koster ${estatePrice()} (engangsbeløp per bo).`, `A new estate costs ${estatePrice()} (one-off payment per estate).`)}</strong>{' '}
            {L('Du betaler hos Stripe, og boet opprettes så snart betalingen er gjennomført. Hele familien kan bli med uten å betale.', 'You pay with Stripe, and the estate is created as soon as the payment has gone through. The whole family can join without paying.')}
          </p>
          <label className="a-itxt" style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', cursor: 'pointer', margin: 0 }}>
            <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} style={{ marginTop: '4px', accentColor: '#2F573E', width: '18px', height: '18px', flexShrink: 0 }} />
            <span>
              {L('Jeg godtar', 'I accept the')} <a href="/personvern#vilkar" target="_blank" rel="noopener noreferrer">{L('vilkårene', 'terms')}</a>{L(', og ber om at boet opprettes straks etter betalingen.', ', and ask for the estate to be created right after the payment.')}
            </span>
          </label>
          <div className="a-rowb">
            <button type="button" className="a-btn" onClick={create} disabled={!newName.trim() || !accepted || creating}>
              {creating ? L('Går til betaling…', 'Going to payment…') : L(`Gå til betaling (${estatePrice()})`, `Go to payment (${estatePrice()})`)}
            </button>
            <button type="button" className="a-ghost" onClick={() => setShowNew(false)}>{L('Avbryt', 'Cancel')}</button>
          </div>
        </section>
      )}

      <section className="a-sec" aria-labelledby="boene">
        <h2 id="boene">{L('Boene dine', 'Your estates')}</h2>
        {loading ? (
          <p className="a-empty" role="status">{L('Laster…', 'Loading…')}</p>
        ) : estates.length === 0 ? (
          <div className="a-sec" style={{ gap: '12px', alignItems: 'flex-start' }}>
            <p className="a-empty" style={{ paddingBottom: 0 }}>{L('Ingen bo ennå. Opprett et eller bli med via invitasjonskode.', 'No estates yet. Create one or join with an invite code.')}</p>
            <button type="button" className="a-btn" onClick={() => setShowNew(true)}>{L('Opprett første bo', 'Create your first estate')}</button>
          </div>
        ) : (
          <nav className="a-steps" aria-label={L('Boene dine', 'Your estates')}>
            {estates.map((e, i) => {
              const est = e.estates
              const role = e.role === 'admin' ? L('Administrator', 'Administrator') : L('Medlem', 'Member')
              // Lenken heter det boet heter. Dato og rolle står utenfor navnet og leses som beskrivelse
              // (aria-describedby leser også det som er skjult med aria-hidden)
              const ref = `bo-${e.estate_id}`
              return (
                <Link key={e.estate_id} className="a-grp" to={`/estate/${e.estate_id}`} aria-describedby={`${ref}-d ${ref}-r`}>
                  <span className="a-n" aria-hidden="true">
                    {est?.branding_color ? <span className="a-swatch" style={{ background: est.branding_color }} aria-hidden="true" /> : String(i + 1).padStart(2, '0')}
                  </span>
                  <span>
                    <span className="a-gt">{est?.name || L('Uten navn', 'Untitled')}</span>
                    <span className="a-gs2" id={`${ref}-d`} aria-hidden="true">
                      {est?.description ? `${est.description} · ` : ''}{L('Opprettet', 'Created')} {new Date(est?.created_at).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </span>
                  <span className={est?.status === 'closed' ? 'a-st' : 'a-st here'} id={`${ref}-r`} aria-hidden="true">{(est?.status === 'closed' ? `${L('Avsluttet', 'Closed')} · ${role}` : role).toLocaleUpperCase(locale())}</span>
                  <span className="a-ar" aria-hidden="true">→</span>
                </Link>
              )
            })}
          </nav>
        )}
      </section>

      <section className="a-sec a-box" aria-labelledby="bli-med">
        <h2 id="bli-med">{L('Bli med i et bo', 'Join an estate')}</h2>
        <p className="a-itxt" style={{ margin: 0 }}>{L('Har du fått en invitasjonskode? Skriv den inn her.', 'Have you got an invite code? Enter it here.')}</p>
        <div className="a-iform">
          <div className="a-ig">
            <label htmlFor="join-code" className="a-vh">{L('Invitasjonskode', 'Invite code')}</label>
            <input id="join-code" className="a-inp a-kode" value={joinCode} onChange={e => setJoinCode(e.target.value.toUpperCase())} onKeyDown={e => e.key === 'Enter' && joinByCode()} placeholder={L('f.eks. AB3X9K', 'e.g. AB3X9K')} maxLength={10} autoComplete="off" />
            <button type="button" className="a-btn" onClick={joinByCode} disabled={joining}>{joining ? L('Vent…', 'Wait…') : L('Bli med', 'Join')}</button>
          </div>
        </div>
      </section>
    </div>
  )
}
