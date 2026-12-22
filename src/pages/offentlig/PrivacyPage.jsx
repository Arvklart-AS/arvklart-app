// Personvernerklæringen og vilkårene for bruk (/personvern, offentlig). «Sist oppdatert» kommer fra
// PRIVACY_UPDATED i src/lib/personvern/privacy.js, og prisen fra src/lib/betaling/checkoutFlow.js.
import { useEffect, useState } from 'react'
import { L, isEn, getLang } from '../../lib/oversettelse/lang'
import { PRIVACY_UPDATED } from '../../lib/personvern/privacy'
import { estatePrice } from '../../lib/betaling/checkoutFlow'
import { ConsentSettings } from '../../components/felles/AnalyticsConsent'
import { DemoError, SiteHeader } from '../../nettsted/SiteLayout'
import useDemo from '../../nettsted/useDemo'

const updatedText = () => new Date(`${PRIVACY_UPDATED}T12:00:00`).toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })

// Behandlingsansvarlig, vist med navn og org.nr. i personvernerklæringen.
// Verifisert 19.11.2026 mot Enhetsregisteret (data.brreg.no/enhetsregisteret/api/enheter/938816085):
// ARVKLART AS, aksjeselskap, registrert i Enhets- og Foretaksregisteret 05.11.2026, stiftet 02.11.2026,
// Tertnesgrenden 13, 5113 Tertnes (Bergen). Ikke konkurs, ikke under avvikling.
// Samme opplysninger står i bunnteksten på de offentlige sidene (src/nettsted/SiteLayout.jsx).
const COMPANY = { name: 'Arvklart AS', orgnr: '938 816 085' }

// Utloggede får den samme menyen øverst som på de andre offentlige sidene (som på /veiviser). Innloggede har TopBar.
function PublicHeader() {
  const demo = useDemo()
  return (
    <div className="ak ak-js" lang={isEn() ? 'en' : 'nb'}>
      <SiteHeader demo={demo} current="/personvern" fylt />
      <div className="wrap" data-tema="lys"><DemoError demo={demo} center /></div>
    </div>
  )
}

export default function PrivacyPage({ header = false }) {
  const [tab, setTab] = useState(() => window.location.hash === '#vilkar' ? 'terms' : 'privacy')

  const switchTab = (key) => {
    setTab(key)
    window.history.replaceState(null, '', key === 'terms' ? '#vilkar' : '#')
  }
  // Lenken «Les mer» fra spørsmålet om statistikk går til #informasjonskapsler
  useEffect(() => {
    if (window.location.hash === '#informasjonskapsler') document.getElementById('informasjonskapsler')?.scrollIntoView()
  }, [])
  const s = { fontFamily: 'Karla, sans-serif', maxWidth: '720px', margin: '0 auto', padding: '40px 20px 80px', color: '#2A1D14', lineHeight: '1.8' }
  const h2s = { fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.25rem', fontWeight: '400', marginTop: '32px', marginBottom: '8px', color: '#2A1D14' }
  const ps = { fontSize: '0.9375rem', color: '#2A1D14', marginBottom: '12px' }
  const lis = { fontSize: '0.9375rem', color: '#2A1D14', marginBottom: '6px' }
  return (
    <>
    {header && <PublicHeader />}
    <div style={s}>
      <h1 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.75rem', fontWeight: '400', color: '#2A1D14', marginBottom: '6px' }}>{L('Juridisk', 'Legal')}</h1>
      <p style={{ color: '#4F463A', fontSize: '0.875rem', marginBottom: '28px' }}>{L(`Sist oppdatert: ${updatedText()}`, `Last updated: ${updatedText()}`)}</p>
      <div style={{ display: 'flex', gap: '8px', marginBottom: '32px', borderBottom: '1px solid rgba(42, 29, 20, 0.16)', paddingBottom: '16px' }}>
        {[['privacy', L('Personvernerklæring', 'Privacy policy')], ['terms', L('Vilkår for bruk', 'Terms of use')]].map(([key, label]) => (
          <button key={key} onClick={() => switchTab(key)} style={{ padding: '8px 18px', borderRadius: '0', border: 'none', cursor: 'pointer', fontFamily: 'Karla, sans-serif', fontSize: '0.875rem', background: tab === key ? '#24392A' : '#E2EACD', color: tab === key ? '#F4F2EB' : '#2A1D14' }}>{label}</button>
        ))}
      </div>

      {isEn() && (
        <p style={{ ...ps, fontSize: '0.8125rem', color: '#4F463A' }}>This is an English translation. If the Norwegian and English versions differ, the Norwegian version applies.</p>
      )}

      {tab === 'privacy' && (
        <div>
          <p style={ps}>{L('Denne personvernerklæringen beskriver hvordan ArvKlart («vi», «oss», «tjenesten») behandler personopplysninger om deg som bruker.', 'This privacy policy describes how ArvKlart (“we”, “us”, “the service”) processes personal data about you as a user.')}</p>
          <p style={{ ...ps, background: '#E2EACD', border: '1px solid rgba(42, 29, 20, 0.16)', borderRadius: '0', padding: '12px 16px' }}>
            <strong>{L('Behandlingsansvarlig:', 'Data controller:')}</strong> {COMPANY.name ? `${COMPANY.name}${COMPANY.orgnr ? `, ${L('org.nr.', 'org. no.')} ${COMPANY.orgnr}` : ''}` : 'ArvKlart'} · {L('kontakt', 'contact')}: admin@arvklart.no
          </p>
          <h2 style={h2s}>{L('Hva vi samler inn', 'What we collect')}</h2>
          <ul>
            <li style={lis}><strong>{L('Kontoopplysninger:', 'Account details:')}</strong> {L('navn og e-postadresse ved registrering.', 'name and email address at registration.')}</li>
            <li style={lis}><strong>{L('Bo-innhold:', 'Estate content:')}</strong> {L('bilder, beskrivelser og anslåtte verdier av gjenstander, og AI-vurderingen av bildene (hva AI-en så, og rettelser dere gjør). Bildene er private: de vises bare for medlemmer av boet, via lenker som utløper etter kort tid.', 'photos, descriptions and estimated values of items, and the AI assessment of the photos (what the AI saw, and corrections you make). Photos are private: they are only shown to members of the estate, through links that expire after a short time.')}</li>
            <li style={lis}><strong>{L('Interesser, «nei takk» og kommentarer', 'Interests, «no thanks» and comments')}</strong> {L('du registrerer på gjenstander.', 'you register on items.')}</li>
            <li style={lis}><strong>{L('Fordelingen:', 'The distribution:')}</strong> {L('en logg over tildelinger, loddtrekninger, fordelingsverdier og valg for gjenstander ingen vil ha, og forslag til fordeling med hvem som har godkjent eller sagt fra (navn fra listen over personer i boet, konto-e-post og tidspunkt), samt registrerte fullmakter og verger med grunnlag. Godkjenningene registreres av innloggede brukere (e-post og passord); Arvklart verifiserer ikke identitet med BankID. Loggen og godkjenningene kan ikke endres i appen. Sletter du kontoen, fjernes e-posten din og koblingen til kontoen din fra dem. Navnet ditt slik det står på listen over personer i boet, og det som er registrert om fordelingen, blir stående i boet til boet slettes.', 'a log of assignments, draws, distribution values and choices for items no one wants, and proposed distributions with who approved or objected (name from the list of people in the estate, account email and time), plus registered powers of attorney and guardians with their basis. Approvals are registered by signed-in users (email and password); Arvklart does not verify identity with BankID. The log and approvals cannot be changed in the app. If you delete your account, your email and the link to your account are removed from them. Your name as it appears on the list of people in the estate, and what has been registered about the distribution, remain in the estate until the estate is deleted.')}</li>
            <li style={lis}><strong>{L('Det familien registrerer om arven:', 'What the family registers about the inheritance:')}</strong> {L('gjenstander som er testamentert, og til hvem; tidligere gaver fra den som døde (hvem som fikk hva, år, verdien da og om den som døde sa at gaven skulle trekkes fra); krav på eierskap til en gjenstand og en ektefelles eller samboers ønske om å overta den (hvem kravet gjelder, begrunnelsen, og hvem som foreslo og bekreftet avklaringen); og svar («vil ha» eller «nei takk», med eventuell begrunnelse) som administratoren eller en bekreftet representant registrerer for en person på listen som ikke har konto. Det står hvem som registrerte hver opplysning, og alle medlemmer av boet kan se dem. Opplysningene gjelder ofte personer som ikke selv har konto. Arvklart vurderer ikke om de er riktige.', 'items that have been left in a will, and to whom; earlier gifts from the person who died (who received what, the year, the value at the time and whether the person who died said the gift should be deducted); claims of ownership of an item and a spouse\'s or cohabitant\'s wish to take it over (whom the claim concerns, the reason, and who proposed and confirmed the outcome); and answers («want» or «no thanks», with any reason) that the administrator or a confirmed representative registers for a person on the list who has no account. Who registered each piece of information is shown, and all members of the estate can see it. The information often concerns people who do not have an account themselves. Arvklart does not assess whether it is correct.')}</li>
            <li style={lis}><strong>{L('Dokumenter', 'Documents')}</strong> {L('du laster opp i boets dokumenthvelv, og arvinger med e-post som administratoren legger inn.', 'you upload to the estate\'s document vault, and heirs with email addresses added by the administrator.')}</li>
            <li style={lis}><strong>{L('Betaling:', 'Payment:')}</strong> {L('ordren når du oppretter et bo (boets navn, beløp, tidspunkt og Stripes referanse). Kortopplysninger oppgis hos Stripe og kommer aldri til oss.', 'the order when you create an estate (estate name, amount, time and Stripe\'s reference). Card details are entered with Stripe and never reach us.')}</li>
            <li style={lis}><strong>{L('Tekniske data:', 'Technical data:')}</strong> {L('IP-adresse og innloggingstidspunkt, behandlet av infrastrukturleverandøren.', 'IP address and login time, processed by the infrastructure provider.')}</li>
          </ul>
          <h2 style={h2s}>{L('Grunnlag og formål', 'Legal basis and purpose')}</h2>
          <ul>
            <li style={lis}><strong>{L('Avtaleutførelse', 'Performance of contract')}</strong> {L('(GDPR art. 6 nr. 1 b): levering av tjenesten du har bedt om.', '(GDPR Art. 6(1)(b)): delivering the service you have requested.')}</li>
            <li style={lis}><strong>{L('Rettslig forpliktelse', 'Legal obligation')}</strong> {L('(GDPR art. 6 nr. 1 c): opplysninger om betalinger oppbevares så lenge bokføringsloven krever.', '(GDPR Art. 6(1)(c)): information about payments is kept for as long as the Norwegian Bookkeeping Act requires.')}</li>
            <li style={lis}><strong>{L('Berettiget interesse', 'Legitimate interest')}</strong> {L('(GDPR art. 6 nr. 1 f): sikkerhet og feilsøking.', '(GDPR Art. 6(1)(f)): security and troubleshooting.')}</li>
            <li style={lis}><strong>{L('Berettiget interesse', 'Legitimate interest')}</strong> {L('(GDPR art. 6 nr. 1 f): opplysninger om personer på listen i boet som ikke selv har konto (navn, e-post, relasjon, andel, og det familien registrerer om arven), slik at familien kan gjennomføre og dokumentere fordelingen av innbo og løsøre. Opplysningene er registrert av familien, ikke hentet fra andre kilder.', '(GDPR Art. 6(1)(f)): information about people on the list in the estate who do not have an account themselves (name, email, relationship, share, and what the family registers about the inheritance), so that the family can carry out and document the distribution of household contents and personal property. The information is registered by the family, not collected from other sources.')}</li>
            <li style={lis}><strong>{L('Samtykke', 'Consent')}</strong> {L('(GDPR art. 6 nr. 1 a og ekomloven § 3-15): statistikk med Google Analytics på de offentlige sidene, bare hvis du godtar (se «Informasjonskapsler og statistikk»).', '(GDPR Art. 6(1)(a) and the Norwegian Electronic Communications Act § 3-15): statistics with Google Analytics on the public pages, only if you accept (see «Cookies and statistics»).')}</li>
            <li style={lis}><strong>{L('Samtykke', 'Consent')}</strong> {L('(GDPR art. 6 nr. 1 a): AI-analyse av bilder — du gir samtykke eksplisitt ved bruk av denne funksjonen.', '(GDPR Art. 6(1)(a)): AI analysis of photos — you give explicit consent when using this feature.')}</li>
          </ul>
          <h2 style={h2s}>{L('Tredjeparter som mottar data', 'Third parties that receive data')}</h2>
          <ul>
            <li style={lis}><strong>Supabase Inc. (USA)</strong> — {L('database, fillagring og innlogging. Behandler data på våre vegne etter Supabases databehandleravtale, som er en del av Supabases tjenestevilkår. Databasen og filene lagres i EU (Frankfurt, AWS eu-central-1).', 'database, file storage and login. Processes data on our behalf under Supabase\'s data processing agreement, which is part of Supabase\'s terms of service. The database and files are stored in the EU (Frankfurt, AWS eu-central-1).')}</li>
            <li style={lis}><strong>Vercel Inc. (USA)</strong> — {L('levering av nettsiden (hosting). Vercel mottar tekniske opplysninger som IP-adresse når du åpner appen.', 'delivery of the website (hosting). Vercel receives technical information such as your IP address when you open the app.')}</li>
            <li style={lis}><strong>Stripe Payments Europe, Limited (Irland)</strong> — {L('betaling for nye bo. Stripe får e-posten din, beløpet og betalingsopplysningene du oppgir der, men ikke boets navn eller innhold. Stripe behandler dem også etter egen personvernerklæring, blant annet mot svindel og hvitvasking. Se', 'payment for new estates. Stripe receives your email, the amount and the payment details you enter there, but not the estate\'s name or content. Stripe also processes them under its own privacy policy, e.g. against fraud and money laundering. See')} <a href="https://stripe.com/privacy" target="_blank" rel="noreferrer" style={{ color: '#2F573E' }}>{L('Stripes personvernerklæring', "Stripe's privacy policy")}</a>.</li>
            <li style={lis}><strong>Hetzner Online GmbH (Tyskland)</strong> — {L('sikkerhetskopi av databasen og filene (bilder og dokumenter), lagret i Nürnberg i Tyskland. Kopiene krypteres før de sendes, så Hetzner kan ikke lese innholdet. Hetzner behandler dem på våre vegne etter en databehandleravtale, bare i EU. Kopiene slettes fortløpende etter 30 dager.', 'backups of the database and files (photos and documents), stored in Nuremberg, Germany. The backups are encrypted before they are sent, so Hetzner cannot read the content. Hetzner processes them on our behalf under a data processing agreement, only in the EU. The backups are deleted on a rolling basis after 30 days.')}</li>
            <li style={lis}><strong>Google Ireland Limited</strong> — {L('statistikk med Google Analytics på de offentlige sidene, bare når du har godtatt det. Se «Informasjonskapsler og statistikk».', 'statistics with Google Analytics on the public pages, only when you have accepted it. See «Cookies and statistics».')}</li>
            <li style={lis}><strong>Anthropic PBC (USA)</strong> — {L('AI-analyse av bilder og verdiestimat, bare når du har samtykket. Bildene og beskrivelsen sendes, men ikke navnet eller e-posten din. Anthropic bruker som standard ikke data fra API-et til å trene modeller. Dataene slettes som hovedregel innen 30 dager, men kan oppbevares lenger ved mistanke om brudd på bruksvilkårene eller når loven krever det. Se', 'AI analysis of photos and value estimates, only when you have consented. The photos and description are sent, but not your name or email. By default, Anthropic does not use data from the API to train models. As a rule the data is deleted within 30 days, but it may be kept longer if a breach of the usage policy is suspected or the law requires it. See')} <a href="https://www.anthropic.com/privacy" target="_blank" rel="noreferrer" style={{ color: '#2F573E' }}>{L('Anthropics personvernerklæring', "Anthropic's privacy policy")}</a>.</li>
          </ul>
          <h2 style={h2s} id="informasjonskapsler">{L('Informasjonskapsler og statistikk', 'Cookies and statistics')}</h2>
          <p style={ps}>{L('Arvklart lagrer bare det som trengs for at tjenesten skal virke slik du ber om, i nettleseren din: innloggingen, språk, tekststørrelse, samtykke til AI og påbegynte tekster. Dette krever ikke samtykke.', 'Arvklart only stores what is needed for the service to work as you request, in your browser: your login, language, text size, consent to AI and unfinished texts. This does not require consent.')}</p>
          <p style={ps}>{L('Bare hvis du godtar, bruker vi Google Analytics 4 (via Google Tag Manager) til statistikk på de offentlige sidene: forsiden, «Slik fungerer det», «Om oss», kontakt, personvern, veiviseren og guidene. Appen, boene, innloggingen og demoen måles aldri, og vi sender ikke navn, e-post eller innhold fra boene. Google lagrer informasjonskapslene _ga og _ga_<id> i opptil to år og mottar opplysninger om besøket (sidene du ser, omtrentlig sted, nettleser og enhet). Google Analytics 4 lagrer ikke IP-adressen. Opplysningene kan overføres til USA etter EU–US Data Privacy Framework. Du kan når som helst endre valget her; trekker du samtykket tilbake, slettes informasjonskapslene.', 'Only if you accept, we use Google Analytics 4 (via Google Tag Manager) for statistics on the public pages: the home page, «How it works», «About us», contact, privacy, the guide and the articles. The app, the estates, login and the demo are never measured, and we do not send names, email or estate content. Google stores the cookies _ga and _ga_<id> for up to two years and receives information about the visit (the pages you view, approximate location, browser and device). Google Analytics 4 does not store the IP address. The information may be transferred to the USA under the EU–US Data Privacy Framework. You can change your choice here at any time; if you withdraw your consent, the cookies are deleted.')}</p>
          <ConsentSettings />
          <h2 style={h2s}>{L('Lagringstid', 'Retention period')}</h2>
          <p style={ps}>{L('Opplysninger lagres så lenge kontoen er aktiv. Ved kontosletting slettes personopplysningene dine fra tjenesten med en gang, og fra sikkerhetskopiene når disse utløper (Arvklarts egen kopi slettes etter 30 dager, og eldre versjoner er borte senest sju dager etter det), med unntak av det vi er rettslig forpliktet til å oppbevare. Profilen din, ønskene dine med begrunnelse, «nei takk», kommentarene og tilbakemeldingene dine og medlemskapene dine slettes. Bo der du er eneste medlem, slettes helt med bilder og dokumenter, også om andre personer uten konto står på listen der. Bo du deler med andre, beholdes for dem: gjenstander, bilder og dokumenter du har lagt inn, blir værende som boets innhold. Navnet ditt fjernes fra det du har lagt inn, og verdiforslagene, stemmene og rettelsene dine blir stående uten navnet ditt. Står du på listen over personer i boet, blir det administratoren har registrert om deg der (navn, e-post, relasjon og andel) stående, sammen med det som er registrert om fordelingen (tildelinger, godkjenninger og eventuelle begrunnelser) og om arven (testamenterte gjenstander, tidligere gaver, krav på eierskap og svar registrert for andre), til boet slettes. Har du registrert noe av dette, fjernes koblingen til kontoen din, men opplysningen blir stående i boet. Var du eneste administrator, overtar det medlemmet som har vært lengst med. Bruken av AI registreres bare som antall og kostnad (uten bilder eller tekst) og slettes sammen med kontoen. Et avsluttet bo med bilder og dokumenter oppbevares til det slettes. Det finnes ingen automatisk sletting. Administratoren kan be oss slette boet (admin@arvklart.no); vi kontrollerer at forespørselen kommer fra en administrator av boet før noe slettes. Slettingen gjelder hele boet for alle medlemmer og kan ikke angres.', 'Data is stored for as long as the account is active. When you delete your account, your personal data is deleted from the service immediately, and from the backups when they expire (Arvklart\'s own backup is deleted after 30 days, and older versions are gone at the latest seven days later), except what we are legally obliged to keep. Your profile, your wishes with reasons, «no thanks», your comments and feedback and your memberships are deleted. Estates where you are the only member are deleted completely with photos and documents, even if other people without an account are on the list there. Estates you share with others are kept for them: items, photos and documents you added remain as the estate\'s content. Your name is removed from what you added, and your value suggestions, votes and corrections remain without your name. If you are on the list of people in the estate, what the administrator registered about you there (name, email, relationship and share) remains, together with what has been registered about the distribution (assignments, approvals and any reasons given) and about the inheritance (items left in a will, earlier gifts, ownership claims and answers registered for others), until the estate is deleted. If you registered any of this, the link to your account is removed, but the information remains in the estate. If you were the only administrator, the member who has been in the estate the longest takes over. AI usage is recorded only as counts and cost (without photos or text) and is deleted with the account. A closed estate with its photos and documents is kept until it is deleted. There is no automatic deletion. The administrator can ask us to delete the estate (admin@arvklart.no); we check that the request comes from an administrator of the estate before anything is deleted. The deletion applies to the whole estate for all members and cannot be undone.')}</p>
          <h2 style={h2s}>{L('Dine rettigheter', 'Your rights')}</h2>
          <p style={ps}>{L('Du har rett til innsyn, retting, sletting, dataportabilitet og å protestere mot behandlingen. I «Min konto» kan du laste ned opplysningene dine som PDF og slette kontoen. For annet, også en maskinlesbar kopi, kontakt oss på admin@arvklart.no. Står du på listen i et bo uten å ha konto, kan du be om innsyn i, retting eller sletting av det som er registrert om deg, på samme adresse; vi kontrollerer hvem du er før vi svarer. Du kan klage til', 'You have the right to access, rectification, erasure, data portability and to object to the processing. In «My account» you can download your data as a PDF and delete your account. For anything else, including a machine-readable copy, contact us at admin@arvklart.no. If you are on the list in an estate without having an account, you can ask for access to, rectification or erasure of what has been registered about you at the same address; we check who you are before we reply. You can complain to')} <a href="https://www.datatilsynet.no" target="_blank" rel="noreferrer" style={{ color: '#2F573E' }}>{L('Datatilsynet', 'Datatilsynet (the Norwegian Data Protection Authority)')}</a>.</p>
          <h2 style={h2s}>{L('Sikkerhet', 'Security')}</h2>
          <p style={ps}>{L('All kommunikasjon er TLS-kryptert. Data er kryptert i ro. Tilgang til produksjonsdata er begrenset til autorisert personell.', 'All communication is TLS encrypted. Data is encrypted at rest. Access to production data is limited to authorised personnel.')}</p>
          <h2 style={h2s}>{L('Endringer', 'Changes')}</h2>
          <p style={ps}>{L('Vi informerer om vesentlige endringer før de trer i kraft.', 'We inform you of material changes before they take effect.')}</p>
          <h2 style={h2s}>{L('Kontakt', 'Contact')}</h2>
          <p style={ps}><a href="mailto:admin@arvklart.no" style={{ color: '#2F573E' }}>admin@arvklart.no</a></p>
        </div>
      )}

      {tab === 'terms' && (
        <div>
          <p style={ps}>{L('Ved å opprette konto og bruke ArvKlart godtar du disse vilkårene.', 'By creating an account and using ArvKlart you accept these terms.')}</p>
          <h2 style={h2s}>{L('Tjenestebeskrivelse', 'Description of the service')}</h2>
          <p style={ps}>{L('ArvKlart er en digital plattform for registrering og fordeling av gjenstander i dødsbo. Tjenesten er et hjelpeverktøy og erstatter ikke juridisk rådgivning, testament eller bindende arveavtaler.', "ArvKlart is a digital platform for registering and distributing items in a deceased person's estate. The service is a support tool and does not replace legal advice, a will or binding inheritance agreements.")}</p>
          <h2 style={h2s}>{L('Konto og ansvar', 'Account and responsibility')}</h2>
          <ul>
            <li style={lis}>{L('Du er ansvarlig for å holde innloggingsdetaljene sikre.', 'You are responsible for keeping your login details secure.')}</li>
            <li style={lis}>{L('Du er ansvarlig for innhold du laster opp og bekrefter at du har rett til å dele det.', 'You are responsible for the content you upload and confirm that you have the right to share it.')}</li>
            <li style={lis}>{L('Tjenesten kan ikke brukes til ulovlige formål.', 'The service may not be used for unlawful purposes.')}</li>
          </ul>
          <h2 style={h2s}>{L('Tilgjengelighet og endringer', 'Availability and changes')}</h2>
          <p style={ps}>{L('Vi tilstreber høy oppetid, men garanterer ikke 100 % tilgjengelighet. Vi forbeholder oss retten til å endre eller avslutte tjenesten med rimelig varsel.', 'We aim for high uptime but do not guarantee 100% availability. We reserve the right to change or discontinue the service with reasonable notice.')}</p>
          <h2 style={h2s}>{L('Ansvarsfraskrivelse', 'Disclaimer')}</h2>
          <p style={ps}>{L('Verdiestimat fra AI er veiledende og ikke profesjonell takst. Vi er ikke ansvarlige for beslutninger tatt på bakgrunn av estimater. Tjenesten leveres «som den er» uten garantier utover ufravikelig lovgivning.', 'AI value estimates are indicative and not a professional appraisal. We are not responsible for decisions made on the basis of estimates. The service is provided “as is” without warranties beyond mandatory law.')}</p>
          <h2 style={h2s}>{L('Pris og betaling', 'Price and payment')}</h2>
          <p style={ps}>{L(`Et nytt bo koster ${estatePrice()}, et engangsbeløp per bo (inkl. eventuell mva.), ikke et abonnement. Det betales med Stripe, og boet kan brukes til det avsluttes eller slettes. Å bli med i et bo er gratis, og bo opprettet før betalingen ble innført, er fortsatt gratis.`, `A new estate costs ${estatePrice()}, a one-off payment per estate (incl. any VAT), not a subscription. It is paid with Stripe, and the estate can be used until it is closed or deleted. Joining an estate is free, and estates created before payment was introduced remain free.`)}</p>
          <p style={ps}>{L('Angrerett: Du har 14 dagers angrerett etter angrerettloven. Skriv til admin@arvklart.no innen fristen, så betaler vi tilbake beløpet.', 'Right of withdrawal: You have 14 days to withdraw under the Norwegian Cancellation Act. Write to admin@arvklart.no within that period, and we will refund the amount.')}</p>
          <h2 style={h2s}>{L('Gjeldende lov', 'Governing law')}</h2>
          <p style={ps}>{L('Norsk lov gjelder. Tvister søkes løst i minnelighet; ellers ved Oslo tingrett.', 'Norwegian law applies. Disputes shall be resolved amicably if possible; otherwise by Oslo District Court.')}</p>
          <h2 style={h2s}>{L('Kontakt', 'Contact')}</h2>
          <p style={ps}><a href="mailto:admin@arvklart.no" style={{ color: '#2F573E' }}>admin@arvklart.no</a></p>
        </div>
      )}
    </div>
    </>
  )
}
