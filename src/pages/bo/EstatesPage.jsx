// Mine bo (/app, inngangen til appen): brukerens bo, «Bli med» med kode og «Nytt bo» (betaling med Stripe).
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getMyEstates } from '../../lib/supabase'
import { usePlan } from '../../hooks/usePlan'
import { joinEstateByCode } from '../../lib/bo/joinEstate'
import { isDemoSession } from '../../lib/demo/demo'
import { APP_HOME } from '../../lib/navigasjon/routes'
import { checkoutErrorMessage, checkoutReturn, estatePrice, orderStatusMessage, startEstateCheckout, waitForEstate } from '../../lib/betaling/estateCheckout'
import { hasOrderParam, takeOrderIntent } from '../../lib/betaling/checkoutFlow'
import { Card, Overline } from '../../components/felles/UI'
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

  return (
    <div style={{ maxWidth:'860px', margin:'0 auto', padding:'32px 16px', fontFamily:'Karla, sans-serif' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'32px', flexWrap:'wrap', gap:'12px' }}>
        <div>
          <Overline>{L('Mine bo', 'My estates')}</Overline>
          <h1 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'clamp(1.9rem, 1.3rem + 2.6vw, 3rem)', lineHeight:1.08, letterSpacing:'-0.02em', fontWeight:'400', color:'#F2EEE6', marginBottom:'6px' }}>
            {L('Velkommen tilbake', 'Welcome back')}, {profile?.display_name?.split(' ')[0]}
          </h1>
          <p style={{ color:'#B9B4A8', fontSize:'0.9375rem' }}>{L('Administrer dine bo eller bli med via en invitasjonskode', 'Manage your estates or join one with an invite code')}</p>
        </div>
        <button onClick={()=>setShowNew(!showNew)} style={{
          padding:'11px 22px', background:'#F2EEE6', color:'#1F221E',
          border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.875rem', fontFamily:'Karla, sans-serif',
        }}>{L('+ Nytt bo', '+ New estate')}</button>
      </div>

      {payment && (
        <Card style={{ padding:'20px 24px', marginBottom:'24px' }}>
          <p role="status" style={{ fontSize:'0.9375rem', color:'#F2EEE6', lineHeight:1.6 }}>
            {payment.status === 'waiting'
              ? L('Betalingen er mottatt. Vi oppretter boet …', 'Payment received. We are creating the estate …')
              : payment.text}
          </p>
        </Card>
      )}

      {showNew && (
        <Card style={{ padding:'28px', marginBottom:'24px' }}>
          <h3 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#F2EEE6', marginBottom:'20px' }}>{L('Opprett nytt bo', 'Create new estate')}</h3>
          <div style={{ display:'flex', flexDirection:'column', gap:'14px', marginBottom:'20px' }}>
            <div>
              <label htmlFor="estates-f1" style={{ display:'block', fontSize:'0.8125rem', color:'#B9B4A8', marginBottom:'6px' }}>{L('Navn på boet *', 'Estate name *')}</label>
              <input id="estates-f1" ref={nameRef} value={newName} onChange={e=>setNewName(e.target.value)} placeholder={L('f.eks. Hansens familiebu', 'e.g. The Hansen family estate')} maxLength={200}
                style={{ width:'100%', padding:'11px 14px', border:'1px solid rgba(242, 238, 230, 0.4)', borderRadius:'8px', fontSize:'0.9375rem', background:'#1F221E', color:'#F2EEE6', fontFamily:'Karla, sans-serif', boxSizing:'border-box' }} />
            </div>
            <div>
              <label htmlFor="estates-f2" style={{ display:'block', fontSize:'0.8125rem', color:'#B9B4A8', marginBottom:'6px' }}>{L('Beskrivelse (valgfri)', 'Description (optional)')}</label>
              <input id="estates-f2" value={newDesc} onChange={e=>setNewDesc(e.target.value)} placeholder={L('f.eks. Gjenstander fra bestefars hus', 'e.g. Items from grandfather\'s house')} maxLength={500}
                style={{ width:'100%', padding:'11px 14px', border:'1px solid rgba(242, 238, 230, 0.4)', borderRadius:'8px', fontSize:'0.9375rem', background:'#1F221E', color:'#F2EEE6', fontFamily:'Karla, sans-serif', boxSizing:'border-box' }} />
            </div>
          </div>
          <p style={{ fontSize:'0.875rem', color:'#F2EEE6', lineHeight:1.6, marginBottom:'6px' }}>
            {L(`Et nytt bo koster ${estatePrice()} (engangsbeløp per bo).`, `A new estate costs ${estatePrice()} (one-off payment per estate).`)}
          </p>
          <p style={{ fontSize:'0.8125rem', color:'#B9B4A8', lineHeight:1.6, marginBottom:'14px' }}>
            {L('Du betaler hos Stripe, og boet opprettes så snart betalingen er gjennomført. Hele familien kan bli med uten å betale.', 'You pay with Stripe, and the estate is created as soon as the payment has gone through. The whole family can join without paying.')}
          </p>
          <label style={{ display:'flex', gap:'10px', alignItems:'flex-start', fontSize:'0.8125rem', color:'#F2EEE6', lineHeight:1.5, marginBottom:'20px', cursor:'pointer' }}>
            <input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)} style={{ marginTop:'3px', accentColor:'#9DAA8C', width:'16px', height:'16px', flexShrink:0 }} />
            <span>
              {L('Jeg godtar', 'I accept the')} <a href="/personvern#vilkar" target="_blank" rel="noopener noreferrer" style={{ color:'#F2EEE6' }}>{L('vilkårene', 'terms')}</a>{L(', og ber om at boet opprettes straks etter betalingen.', ', and ask for the estate to be created right after the payment.')}
            </span>
          </label>
          <div style={{ display:'flex', gap:'10px' }}>
            <button onClick={()=>setShowNew(false)} style={{ flex:1, padding:'11px', background:'none', border:'1px solid rgba(242, 238, 230, 0.14)', borderRadius: '999px', cursor:'pointer', color:'#F2EEE6', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>{L('Avbryt', 'Cancel')}</button>
            <button onClick={create} disabled={!newName.trim()||!accepted||creating} style={{ flex:2, padding:'11px', background:newName.trim()&&accepted?'#F2EEE6':'rgba(242, 238, 230, 0.14)', color:newName.trim()&&accepted?'#1F221E':'#B9B4A8', border:'none', borderRadius: '999px', cursor:newName.trim()&&accepted?'pointer':'not-allowed', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>
              {creating?L('Går til betaling…','Going to payment…'):L(`Gå til betaling (${estatePrice()})`, `Go to payment (${estatePrice()})`)}
            </button>
          </div>
        </Card>
      )}

      {loading ? (
        <div style={{ textAlign:'center', padding:'60px', color:'#B9B4A8' }}>{L('Laster…', 'Loading…')}</div>
      ) : estates.length === 0 ? (
        <div style={{ textAlign:'center', padding:'80px 20px' }}>
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#B9B4A8" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom:'16px' }}>
            <path d="M12 3v18M7 21h10M5 7h4M15 7h4M5 7L2.5 12a2.5 2.5 0 0 0 5 0L5 7zM19 7l-2.5 5a2.5 2.5 0 0 0 5 0L19 7z"/>
          </svg>
          <p style={{ color:'#B9B4A8', fontSize:'1rem', marginBottom:'24px' }}>{L('Ingen bo ennå. Opprett et eller bli med via invitasjonskode.', 'No estates yet. Create one or join with an invite code.')}</p>
          <button onClick={()=>setShowNew(true)} style={{ padding:'12px 28px', background:'#F2EEE6', color:'#1F221E', border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.9375rem', fontFamily:'Karla, sans-serif' }}>
            {L('Opprett første bo', 'Create your first estate')}
          </button>
        </div>
      ) : (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(260px, 1fr))', gap:'16px', marginBottom:'32px' }}>
          {estates.map(e => {
            const est = e.estates
            return (
              // Hele kortet kan klikkes med mus; for tastatur og skjermleser er bonavnet en vanlig lenke,
              // slik at lenkens navn er den synlige teksten (WCAG 2.5.3)
              <div key={e.estate_id} onClick={()=>navigate(`/estate/${e.estate_id}`)} style={{
                background:'#272A25', border:'1px solid rgba(242, 238, 230, 0.14)', borderRadius:'12px',
                padding:'22px', cursor:'pointer', transition:'transform 0.15s, box-shadow 0.15s',
              }}
              onMouseEnter={ev=>{ ev.currentTarget.style.transform='translateY(-2px)'; ev.currentTarget.style.boxShadow='0 8px 28px rgba(0,0,0,0.09)' }}
              onMouseLeave={ev=>{ ev.currentTarget.style.transform='none'; ev.currentTarget.style.boxShadow='none' }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'10px' }}>
                  <div style={{ width:'42px', height:'42px', borderRadius:'10px', background: est?.branding_color || '#1F221E', display:'flex', alignItems:'center', justifyContent:'center' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#F5F2EB" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 3v18M7 21h10M5 7h4M15 7h4M5 7L2.5 12a2.5 2.5 0 0 0 5 0L5 7zM19 7l-2.5 5a2.5 2.5 0 0 0 5 0L19 7z"/>
                    </svg>
                  </div>
                  <div style={{ display:'flex', gap:'6px' }}>
                    {est?.status === 'closed' && <span style={{ fontSize:'0.6875rem', background:'#30342D', color:'#B9B4A8', padding:'3px 8px', borderRadius:'20px', textTransform:'uppercase', letterSpacing:'0.5px' }}>{L('Avsluttet', 'Closed')}</span>}
                    <span style={{ fontSize:'0.6875rem', background: e.role==='admin'?'#30342D':'#30342D', color: e.role==='admin'?'#F2EEE6':'#9DAA8C', padding:'3px 8px', borderRadius:'20px', textTransform:'uppercase', letterSpacing:'0.5px' }}>{e.role === 'admin' ? L('Admin', 'Admin') : L('Medlem', 'Member')}</span>
                  </div>
                </div>
                <h3 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.0625rem', fontWeight:'400', color:'#F2EEE6', marginBottom:'6px' }}>
                  <Link to={`/estate/${e.estate_id}`} onClick={ev => ev.stopPropagation()} style={{ color:'inherit', textDecoration:'none' }}>
                    {est?.name || L('Uten navn', 'Untitled')}
                  </Link>
                </h3>
                {est?.description && <p style={{ fontSize:'0.8125rem', color:'#B9B4A8', marginBottom:'12px', lineHeight:'1.5' }}>{est.description}</p>}
                <div style={{ fontSize:'0.75rem', color:'#B9B4A8' }}>
                  {L('Opprettet', 'Created')} {new Date(est?.created_at).toLocaleDateString(locale(), { day:'numeric', month:'short', year:'numeric' })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <Card style={{ padding:'24px' }}>
        <style>{`@media (max-width: 600px) { .join-code::placeholder { letter-spacing: 0; } }`}</style>
        <h3 style={{ fontSize:'0.9375rem', color:'#F2EEE6', marginBottom:'6px', fontWeight:'500' }}>{L('Bli med i et bo', 'Join an estate')}</h3>
        <p style={{ fontSize:'0.8125rem', color:'#B9B4A8', marginBottom:'16px' }}>{L('Har du en invitasjonskode? Skriv den inn nedenfor.', 'Have an invite code? Enter it below.')}</p>
        <div style={{ display:'flex', gap:'10px' }}>
          <input value={joinCode} onChange={e=>setJoinCode(e.target.value.toUpperCase())} onKeyDown={e=>e.key==='Enter'&&joinByCode()} placeholder={L('Skriv invitasjonskode (f.eks. AB3X9K)', 'Enter invite code (e.g. AB3X9K)')} maxLength={10}
            className="join-code"
            style={{ flex:1, minWidth:0, padding:'11px 14px', border:'1px solid rgba(242, 238, 230, 0.4)', borderRadius:'8px', fontSize:'0.9375rem', background:'#1F221E', color:'#F2EEE6', fontFamily:'Karla, sans-serif', letterSpacing:'2px' }} />
          <button onClick={joinByCode} disabled={joining} style={{ padding:'11px 20px', background:'#F2EEE6', color:'#1F221E', border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.875rem', fontFamily:'Karla, sans-serif', whiteSpace:'nowrap' }}>{joining ? L('Vent…', 'Wait…') : L('Bli med', 'Join')}</button>
        </div>
      </Card>
    </div>
  )
}
