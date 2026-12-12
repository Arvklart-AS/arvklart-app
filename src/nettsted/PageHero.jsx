import { L } from '../lib/oversettelse/lang'
import { HOME } from '../lib/navigasjon/routes'

// SIDETOPPEN PÅ UNDERSIDENE (designdemo v4)
// Mørk smaragdsilke med brødsmule, overlinje, overskrift og ingress, og en myk kurve ned mot den
// lyse delen under. Lavere og venstrestilt, så besøkende ser med én gang at de står et annet sted
// enn på forsiden. `children` kommer under ingressen (knapper, fakta, adressen på /kontakt).
// `alene`: sidetoppen er hele siden (/kontakt). Da fyller den skjermen, uten kurve ned mot bunnteksten.
export default function PageHero({ crumb, overline, h1, lead, alene = false, children }) {
  return (
    <section className={`side-topp silke ${alene ? 'side-topp--alene' : 'kurve-bunn'}`} data-tema="mork" aria-labelledby="h1">
      <div className="wrap">
        <nav className="sti crumb" aria-label={L('Du er her', 'You are here')}>
          <a href={HOME}>{L('Forsiden', 'Home')}</a>{' '}
          <span aria-hidden="true">&nbsp;/&nbsp;</span>{' '}
          <span aria-current="page">{crumb}</span>
        </nav>
        <p className="over">{overline}</p>
        <h1 id="h1" className="side-h1">{h1}</h1>
        {lead && <p className="side-ingress">{lead}</p>}
        {children}
      </div>
    </section>
  )
}
