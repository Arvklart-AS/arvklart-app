import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { isDemoSession, signOutDemo } from '../lib/demo/demo'
import { BESTILL_APP, BESTILL_LOGIN } from '../lib/betaling/checkoutFlow'

// «Bestill her» på de offentlige sidene: et nytt bo, betalt med Stripe Checkout.
//
// Kjøpet krever en konto, så knappen går til innloggingen (/logg-inn?bestill=1), som husker ønsket.
// Etter innlogging eller registrering åpner «Mine bo» skjemaet «Nytt bo» (/app?nytt=1), og derfra går
// det videre til betalingen som før. Er brukeren allerede innlogget, går knappen rett dit.
// Demoen kan ikke kjøpe: den som er i demoen, logges ut av den (bare lokalt, demokontoen er delt)
// og sendes til innloggingen.
//
// Lenken virker også uten JavaScript (en vanlig adresse); med JavaScript navigerer vi i appen.
// Supabase brukes bare i hendelsen, aldri under rendering (forhåndsrenderingen har en tom klient).
export default function useBestill({ loggedIn = false } = {}) {
  const navigate = useNavigate()
  const href = loggedIn ? BESTILL_APP : BESTILL_LOGIN
  const onClick = async (e) => {
    e.preventDefault()
    const { data } = await supabase.auth.getSession()
    const session = data?.session
    if (session && isDemoSession(session)) {
      await signOutDemo()
      navigate(BESTILL_LOGIN)
      return
    }
    navigate(session ? BESTILL_APP : BESTILL_LOGIN)
  }
  return { href, onClick }
}
