import { Link, useParams } from 'react-router-dom'
import { useEstateStatus } from '../../hooks/useEstateStatus'
import { overviewGroups } from '../../lib/bo/estateOverview'
import { L, locale } from '../../lib/oversettelse/lang'
import { Back } from '../../components/felles/Steps'

// «Praktisk» (lenken i toppfeltet inne i et bo): det som ligger ved siden av de fire stegene, når det passer.
// Lenkene er de samme som i gruppen «Praktisk» i estateOverview.js, så demoen ikke ser sidene den er sperret
// fra (oppgaver og bidrag, dokumenter). Nederst: hvor Arvklart hører hjemme i arveoppgjøret.
const ICON = {
  tasks: <><rect x="2.5" y="2" width="11" height="12.5" /><path d="M5 6l1.3 1.3L9 4.8M5 11l1.3 1.3L9 9.8M10.5 6h1M10.5 11h1" /></>,
  goodwill: <><circle cx="5.5" cy="5" r="2.3" /><circle cx="11" cy="5.5" r="1.9" /><path d="M1.5 13.5c.4-2.6 2-3.9 4-3.9s3.6 1.3 4 3.9M10 9.8c1.9-.3 3.6.8 4.3 3.4" /></>,
  documents: <><path d="M3.5 1.5h6l3 3v10h-9z" /><path d="M9.5 1.5v3h3M5.5 8h5M5.5 10.5h5" /></>,
  guide: <><circle cx="8" cy="8" r="6.5" /><path d="M10.6 5.4 9 9 5.4 10.6 7 7z" /></>,
}

export default function PracticalPage({ session, isDemo }) {
  const { id } = useParams()
  const status = useEstateStatus(id, session.user.id, { isDemo })
  const counts = status.counts || {}
  const links = overviewGroups({ estateId: id, counts, steps: status.remaining, isAdmin: status.isAdmin, isDemo })
    .find(g => g.key === 'praktisk').links

  return (
    <div className="a-side a-smal">
      <Back to={`/estate/${id}`}>{status.estate?.name || L('Oversikten i boet', 'The estate overview')}</Back>
      <div>
        <p className="a-eye">{L('Ved siden av stegene', 'Alongside the steps')}</p>
        <h1 className="a-h1">{L('Praktisk', 'Practical')}</h1>
        <p className="a-intro">{L('Ved siden av fordelingen, når det passer. Ikke et steg dere må gjennom.', 'Alongside the distribution, whenever it suits you. Not a step you have to go through.')}</p>
      </div>

      <nav className="a-steps" aria-label={L('Praktisk', 'Practical')}>
        {links.map(l => (
          // Lenken heter det som står som tittel. Teksten under og tallet står utenfor navnet og leses som beskrivelse
          <Link key={l.key} className="a-grp" to={l.path} aria-describedby={`pr-${l.key}-d pr-${l.key}-r`}>
            <span className="a-n"><svg className="a-pi2" viewBox="0 0 16 16" aria-hidden="true">{ICON[l.key]}</svg></span>
            <span><span className="a-gt">{l.title}</span><span className="a-gs2" id={`pr-${l.key}-d`} aria-hidden="true">{l.desc}</span></span>
            <span className={l.countLabel ? 'a-st here' : 'a-st'} id={`pr-${l.key}-r`} aria-hidden="true">{l.countLabel ? l.countLabel.toLocaleUpperCase(locale()) : ''}</span>
            <span className="a-ar" aria-hidden="true">→</span>
          </Link>
        ))}
      </nav>

      <section className="a-sec" aria-labelledby="faser-tittel">
        <h2 id="faser-tittel">{L('Arveoppgjøret i tre faser', 'The estate settlement in three phases')}</h2>
        <p className="a-muted">{L('Arvklart hjelper med fordelingen av innbo og løsøre. Veiviseren gir oversikt over det som kommer før og etter.', 'Arvklart helps with dividing the household contents and personal belongings. The guide gives an overview of what comes before and after.')}</p>
        <div className="a-faser">
          <div><p className="a-lab">{L('Før', 'Before')}</p><h3>{L('Før fordelingen', 'Before the distribution')}</h3></div>
          <div className="on"><p className="a-lab">{L('Her hjelper Arvklart', 'Where Arvklart helps')}</p><h3>{L('Fordeling av innbo og løsøre', 'Dividing household contents and belongings')}</h3></div>
          <div><p className="a-lab">{L('Etter', 'After')}</p><h3>{L('Etter fordelingen', 'After the distribution')}</h3></div>
        </div>
        <p className="a-note">{L('Arvklart avgjør ikke arverett og erstatter ikke juridisk rådgivning.', 'Arvklart does not decide inheritance rights and does not replace legal advice.')}</p>
      </section>
    </div>
  )
}
