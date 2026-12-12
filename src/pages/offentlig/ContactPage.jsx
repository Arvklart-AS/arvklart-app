import SiteLayout, { DemoError } from '../../nettsted/SiteLayout'
import PageHero from '../../nettsted/PageHero'
import useDemo from '../../nettsted/useDemo'
import { CONTACT_EMAIL } from '../../seo/pages'
import { L, isEn } from '../../lib/oversettelse/lang'

// /kontakt — én oppgave: å gjøre det enkelt å sende oss en melding. Derfor bare overskriften, én knapp som
// åpner en ny e-post, og adressen som tekst for den som vil kopiere den. Ingen skjema: vi har ikke mottaker
// eller behandlingsgrunnlag for et, se docs/ny-offentlig-nettside.md.
//
// Emnet i mailto-lenken står på samme språk som siden, så svaret kommer med gjenkjennelig emne.
export default function ContactPage({ loggedIn = false }) {
  const demo = useDemo({ loggedIn })
  const emne = encodeURIComponent(L('Melding til Arvklart', 'Message to Arvklart'))

  return (
    <SiteLayout current="/kontakt" demo={demo} loggedIn={loggedIn}>
      <PageHero alene crumb={L('Kontakt', 'Contact')} overline={L('Kontakt', 'Contact')}
        h1={L('Hva kan vi hjelpe deg med?', 'What can we help you with?')}
        lead={L('Send oss en melding, så svarer vi deg.', 'Send us a message and we will get back to you.')}>
        <div className="adr">
          <a className="btn btn--stor" href={`mailto:${CONTACT_EMAIL}?subject=${emne}`}>{L('Send oss en melding', 'Send us a message')}</a>
          <a className="adr__e" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
        </div>
        <p className="adr__m">
          {L('Ikke send fødselsnumre eller sensitive opplysninger.', 'Please do not send national identity numbers or sensitive information.')}
          {/* Vi svarer på norsk eller engelsk, men løsningens eget innhold er norsk */}
          {isEn() && ' We answer in English or Norwegian.'}
        </p>
        <DemoError demo={demo} />
      </PageHero>
    </SiteLayout>
  )
}
