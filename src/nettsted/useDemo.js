import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { isDemoSession, startDemoSession } from '../lib/demo/demo'
import { L } from '../lib/oversettelse/lang'
import { APP_HOME, HOME } from '../lib/navigasjon/routes'

// Demoinngangen på de offentlige sidene. Det er den samme flyten som før: edge-funksjonen demo-login
// nullstiller demo-boet og gir en økt, og App sender demobrukeren rett inn i demo-boet. Ingen ny demo.
//
// Knappen er en lenke til «/#demo» (demoseksjonen på forsiden), så den virker også uten JavaScript.
// Med JavaScript stopper vi navigeringen og åpner demoen med én gang. Elementtypen er den samme før
// og etter hydrering, så forhåndsrendret HTML og appen har nøyaktig samme DOM.
//
// Er man innlogget med egen konto, tar demoen over for den i nettleseren. Derfor spør vi først. Den som
// allerede er i demoen, går rett tilbake til demo-boet.
//
// Demoen og appen er på engelsk når brukeren har valgt engelsk; demo-boets eget innhold
// (gjenstander og begrunnelser) er norsk, slik det står i databasen.
export default function useDemo({ loggedIn = false } = {}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const onClick = async (e) => {
    e.preventDefault()
    if (busy) return
    if (loggedIn) {
      const { data } = await supabase.auth.getSession()
      if (isDemoSession(data?.session)) { navigate(APP_HOME); return }
      if (!window.confirm(L(
        'Du er innlogget. Åpner du demoen, blir du logget ut av kontoen din i denne nettleseren. Boene dine endres ikke. Vil du åpne demoen?',
        'You are logged in. Opening the demo logs you out of your account in this browser. Your estates are not changed. Open the demo?',
      ))) return
    }
    setBusy(true)
    setError('')
    const { error: err } = await startDemoSession()
    if (err) {
      console.error('Demo login error:', err.message)
      setBusy(false)
      setError(L('Demoen er ikke tilgjengelig akkurat nå. Prøv igjen om litt.', 'The demo is not available right now. Please try again shortly.'))
      return
    }
    navigate(APP_HOME)
  }

  const label = (idle) => {
    if (busy) return L('Åpner demo …', 'Opening the demo …')
    return idle || L('Prøv demo', 'Try the demo')
  }

  return { busy, error, onClick, label, href: `${HOME}#demo` }
}
