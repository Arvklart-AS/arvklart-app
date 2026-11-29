import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { L } from '../lib/lang'
import { APP_HOME } from '../lib/routes'
import { overviewGroups } from '../lib/estateOverview'
import { useWide } from '../lib/useWide'

// SIDEMENYEN I ET BO (bare på brede skjermer, se .app-ramme i estateTheme.js)
//
// Samme lenker som nedtrekksgruppene på oversikten: de bygges av overviewGroups(), så det administrator, arving og
// demo ser, er det samme begge steder (demoen får ikke sidene som er sperret for den). Uten tall her: tallene står
// på oversikten, og menyen skal være rolig og forutsigbar.
//
// Henter bare boets navn og egen rolle. Svaret huskes per bo i denne fanen, så menyen ikke blinker ved navigering.
const cache = new Map()

function useEstateHead(estateId, userId) {
  const key = `${estateId}:${userId}`
  const [head, setHead] = useState(() => cache.get(key) || null)
  useEffect(() => {
    let alive = true
    Promise.all([
      supabase.from('estates').select('id, name').eq('id', estateId).maybeSingle(),
      supabase.from('estate_members').select('role').eq('estate_id', estateId).eq('user_id', userId).maybeSingle(),
    ]).then(([{ data: e }, { data: m }]) => {
      if (!alive || !e) return
      const h = { name: e.name, isAdmin: m?.role === 'admin' }
      cache.set(key, h)
      setHead(h)
    }).catch(() => {})
    return () => { alive = false }
  }, [key, estateId, userId])
  return head
}

// Rendres bare på brede skjermer: på mobil finnes menyen ikke i det hele tatt, og ingenting hentes
export default function EstateNav(props) {
  return useWide() ? <Sidemeny {...props} /> : null
}

function Sidemeny({ estateId, userId, isDemo }) {
  const { pathname, search } = useLocation()
  const head = useEstateHead(estateId, userId)
  const groups = overviewGroups({ estateId, counts: {}, steps: null, isAdmin: !!head?.isAdmin, isDemo })
  const here = pathname + search
  // Lenken som står her, er markert. «Alle gjenstander» skal ikke lyse når et filter (?vis=mine) står i adressen.
  const isHere = path => (path.includes('?') ? here === path : pathname === path && !(path.endsWith('/gjenstander') && search.includes('vis=')))
  const base = `/estate/${estateId}`

  return (
    <nav className="app-sidemeny" aria-label={L('Meny for boet', 'Estate menu')}>
      <Link to={APP_HOME} className="sm-tilbake">{L('← Mine bo', '← My estates')}</Link>
      <p className="sm-bo">{head?.name || ' '}</p>
      <ul>
        <li><Link to={base} className="sm-lenke" aria-current={pathname === base ? 'page' : undefined}>{L('Oversikt', 'Overview')}</Link></li>
      </ul>
      {groups.map(g => (
        <div key={g.key} className="sm-gruppe">
          <p className="sm-tittel">{g.title}</p>
          <ul>
            {g.links.map(l => (
              <li key={l.key}>
                <Link to={l.path} className="sm-lenke" aria-current={isHere(l.path) ? 'page' : undefined}>{l.title}</Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}
