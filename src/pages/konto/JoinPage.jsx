// Invitasjonslenken (/join/:code): blir med i boet hvis e-posten står på en arving i boet. Uten innlogging huskes
// koden til etter innlogging (pendingJoinCode, se App.jsx).
import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { signOut } from '../../lib/supabase'
import { L } from '../../lib/oversettelse/lang'
import { APP_HOME } from '../../lib/navigasjon/routes'

const btn = { minHeight:'44px', padding:'10px 20px', background:'#24392A', color:'#F4F2EB', border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }
const h2 = { fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.375rem', fontWeight:'400', color:'#2A1D14' }

export default function JoinPage({ session, onToast }) {
  const { code } = useParams()
  const navigate = useNavigate()
  const [status, setStatus] = useState('joining')
  const [errorMsg, setErrorMsg] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [copied, setCopied] = useState(false)
  const email = session?.user?.email || ''

  // Feil konto: logg ut og inn med riktig e-post; koden huskes til etter innlogging
  const switchAccount = async () => {
    try { localStorage.setItem('pendingJoinCode', code) } catch { /* privat modus */ }
    await signOut()
    navigate('/logg-inn', { replace: true })
  }
  const copyEmail = () => { navigator.clipboard?.writeText(email); setCopied(true) }

  useEffect(() => {
    if (!session) {
      // Huskes til brukeren har logget inn eller opprettet konto (se App)
      try { localStorage.setItem('pendingJoinCode', code) } catch { /* privat modus */ }
      navigate('/logg-inn', { replace: true })
      return
    }
    // Lastes først her (etter innlogging), så teksten ikke er med i JavaScript-budsjettet for offentlige sider
    import('../../lib/bo/joinEstate').then(m => m.joinEstateByCode(code, session.user.email)).then(({ estate, reason, error }) => {
      if (error) { setStatus(reason === 'not_invited' ? 'denied' : reason); setErrorMsg(error); return }
      onToast(L(`Ble med i "${estate.name}" ✓`, `Joined "${estate.name}" ✓`))
      navigate(`/estate/${estate.id}`, { replace: true })
    }, () => setStatus('error')) // filen kunne ikke lastes (f.eks. rett etter en ny utrulling)
  }, [session?.user?.id, code, attempt])

  const titles = { denied: L('Du er ikke lagt til i dette boet ennå', 'You have not been added to this estate yet'), invalid: L('Ugyldig invitasjonslenke', 'Invalid invite link'), removed: L('Tilgangen din er fjernet', 'Your access has been removed'), error: L('Noe gikk galt', 'Something went wrong') }
  const texts = { invalid: L('Lenken kan ha blitt fornyet. Be den som administrerer boet om en ny.', 'The link may have been renewed. Ask the estate administrator for a new one.') }

  return (
    <div style={{ minHeight:'70vh', display:'flex', alignItems:'center', justifyContent:'center', background:'#F7F6EF', fontFamily:'Karla, sans-serif' }}>
      <div style={{ textAlign:'center', padding:'40px 20px', maxWidth:'460px' }}>
        {status === 'joining' ? (
          <h2 style={h2}>{L('Blir med i boet…', 'Joining the estate…')}</h2>
        ) : (
          <>
            <h2 style={h2}>{titles[status]}</h2>
            {status === 'denied' ? (
              <div style={{ textAlign:'left', marginTop:'12px', color:'#2A1D14', lineHeight:1.6 }}>
                <p>{L('Du er logget inn som', 'You are logged in as')} <strong style={{ overflowWrap:'anywhere' }}>{email}</strong>.</p>
                <p style={{ marginTop:'8px' }}>{L('Den som administrerer boet, må legge til akkurat denne e-postadressen under «Arvinger». Send den gjerne til dem, og trykk «Prøv igjen» etterpå.', 'The estate administrator must add exactly this email address under «Heirs». You can send it to them, then tap «Try again».')}</p>
                <div style={{ display:'flex', flexDirection:'column', gap:'8px', marginTop:'16px' }}>
                  <button onClick={copyEmail} style={{ ...btn, background:'#fff', color:'#2A1D14', border:'1px solid #4F463A' }}>{copied ? L('E-postadressen er kopiert ✓', 'Email address copied ✓') : L('Kopier e-postadressen min', 'Copy my email address')}</button>
                  <button onClick={() => { setStatus('joining'); setAttempt(a => a + 1) }} style={btn}>{L('Prøv igjen', 'Try again')}</button>
                  <button onClick={switchAccount} style={{ ...btn, background:'none', color:'#654527', textDecoration:'underline' }}>{L('Logg inn med en annen e-post', 'Log in with another email')}</button>
                </div>
              </div>
            ) : (
              <p style={{ color:'#4F463A', marginTop:'8px', lineHeight:'1.5' }}>{texts[status] || errorMsg}</p>
            )}
            <button onClick={() => navigate(APP_HOME)} style={{ ...btn, marginTop:'20px', background:'none', color:'#2A1D14', border:'1px solid #4F463A' }}>{L('Til mine bo', 'To my estates')}</button>
          </>
        )}
      </div>
    </div>
  )
}
