import SiteLayout, { DemoError } from '../../nettsted/SiteLayout'
import PageHero from '../../nettsted/PageHero'
import useDemo from '../../nettsted/useDemo'
import { L } from '../../lib/oversettelse/lang'

// /om-oss — teamet bak Arvklart (designdemo v4): mørk sidetopp med hvordan det begynte, og de fire
// med portrett, navn og arbeidsområde. Titlene beskriver arbeidsområder, ikke formelle
// ansvarsområder.
const FOLK = () => [
  { bilde: '/nettsted/t-bard.webp', navn: 'Bård Jakobsen Rinnan', rolle: L('CEO | Produkt og marked', 'CEO | Product and Marketing') },
  { bilde: '/nettsted/t-andrea.webp', navn: 'Andrea Hufthammer Vik', rolle: L('COO | Drift og fremdrift', 'COO | Operations and Delivery') },
  { bilde: '/nettsted/t-orjan.webp', navn: 'Ørjan Westre', rolle: L('Teknologi og økonomi', 'Technology and Finance') },
  { bilde: '/nettsted/t-julie.webp', navn: 'Julie Tvedt', rolle: L('Brukeropplevelse og piloter', 'User Experience and Pilots') },
]

export default function AboutPage({ loggedIn = false }) {
  const demo = useDemo({ loggedIn })

  return (
    <SiteLayout current="/om-oss" demo={demo} loggedIn={loggedIn}>
      <PageHero crumb={L('Om oss', 'About us')} overline={L('Om oss', 'About us')}
        h1={L('Teamet bak Arvklart', 'The team behind Arvklart')}
        lead={L(
          'Ideen til Arvklart kom fra et behov i egen familie. Gjennom Venture Creation ved NHH ble vi et team som ville utvikle løsningen sammen. Nå tar vi Arvklart videre for å gjøre fordelingen av innbo enklere for flere familier.',
          'The idea for Arvklart came from a need in our own family. Through Venture Creation at NHH we became a team that wanted to build it together. Now we are taking Arvklart further, to make sharing out a home’s contents easier for more families.',
        )} />

      <section className="lys-del om-team" data-tema="lys" aria-labelledby="h2-team">
        <div className="wrap">
          <h2 id="h2-team" className="visuelt-skjult">{L('De fire bak Arvklart', 'The four behind Arvklart')}</h2>
          <ul className="team">
            {FOLK().map(p => (
              <li className="kort" key={p.navn}>
                <div className="kort__bilde">
                  <img src={p.bilde} width="460" height="575" loading="lazy" decoding="async"
                    alt={L(`Portrett av ${p.navn}, en av de fire bak Arvklart.`, `Portrait of ${p.navn}, one of the four behind Arvklart.`)} />
                </div>
                <h3>{p.navn}</h3>
                <p>{p.rolle}</p>
              </li>
            ))}
          </ul>
          <div className="rad-lenker">
            <a className="lenke" href="/kontakt">{L('Kontakt oss', 'Contact us')}</a>
            <a className="lenke" href="/slik-fungerer-det">{L('Slik fungerer det', 'How it works')}</a>
            <a className="lenke" href={demo.href} onClick={demo.onClick}>
              {demo.busy ? L('Åpner demo …', 'Opening the demo …') : L('Prøv demoen', 'Try the demo')}
            </a>
          </div>
          <DemoError demo={demo} />
        </div>
      </section>
    </SiteLayout>
  )
}
