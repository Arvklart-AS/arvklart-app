import SiteLayout, { BestillCta, DemoCta, DemoError, usePausedMotion } from '../../nettsted/SiteLayout'
import useDemo from '../../nettsted/useDemo'
import useBestill from '../../nettsted/useBestill'
import Rotator, { RotatorPause } from '../../nettsted/Rotator'
import Signature from '../../nettsted/Signature'
import Faq from '../../nettsted/Faq'
import { Check } from '../../nettsted/icons'
import { L } from '../../lib/oversettelse/lang'
import { HOME } from '../../lib/navigasjon/routes'
import { estatePrice } from '../../lib/betaling/checkoutFlow'

// Den offentlige forsiden (/). Forhåndsrendres av src/seo/vitePlugin.js og hydreres i nettleseren.
// Designfasit: «designdemo v4» (desember 2026). All CSS ligger i src/nettsted/site.css under «.ak».
//
// Rekkefølgen: mørk hero med ordskiftet, filmen (stillbilde, åpnes i en dialog), «Slik fungerer det»
// i kort form, spørsmål og svar, veiviseren (mørk) og «Prøv det selv». Hver seksjon har data-tema,
// som headeren følger når siden rulles.
//
// Innlogget vises forsiden bare når appen ber om den («Tilbake til hjemmesiden», LANDING_STATE).
// Da ligger menyen i TopBar, så sidens egen header er skjult, og demoknappen går til «Mine bo».

export default function LandingPage({ loggedIn = false }) {
  const demo = useDemo({ loggedIn })
  const bestill = useBestill({ loggedIn })
  // WCAG 2.2.2: ordskiftet og silkefoldene kan stanses. Se src/nettsted/Rotator.jsx.
  const [paused, togglePaused] = usePausedMotion()

  return (
    <SiteLayout current={HOME} demo={demo} loggedIn={loggedIn} paused={paused}>

      {/* ====================== FØRSTE SKJERMBILDE ====================== */}
      <section className="hero mork-mat levende kurve-bunn" id="top" data-tema="mork" aria-labelledby="h1">
        <div className="wrap hero__in">
          <p className="over over--sentrert">{L(
            'Digitalt verktøy for fordeling av innbo og arvegjenstander',
            'A digital tool for sharing out household contents and inherited belongings',
          )}</p>
          {/* Mellomrommene er med vilje: uten dem blir ren tekst «Fordelarvegjenstandene…».
              Det tilgjengelige navnet er riktig uansett, men teksten leses også av søkemotorer. */}
          <h1 id="h1">
            <span className="ln">{L('Fordel', 'Divide')}</span>{' '}
            <span className="ln ord"><Rotator paused={paused} /></span>{' '}
            <span className="ln">{L('med én felles oversikt', 'with one shared overview')}</span>
          </h1>
          <p className="hero__p">{L(
            'Legg inn bilder av eiendelene, se hvem som ønsker hva, og dokumenter fordelingen dere blir enige om.',
            'Add photos of the belongings, see who wants what, and document the division you agree on.',
          )}</p>
          <div className="hero__knapper">
            <DemoCta demo={demo} className="btn btn--stor" />
            <BestillCta bestill={bestill} className="btn btn--stor btn--linje" />
            <a className="lenke" href="/kontakt">{L('Kontakt oss', 'Contact us')}</a>
          </div>
          <DemoError demo={demo} center />
          <div className="hero__mikro">
            <span><Check />{L('Ingen registrering. Du utforsker et eksempelbo.', 'No sign-up. You explore an example estate.')}</span>
            <span><Check />{L(`Eget bo: ${estatePrice()}, engangsbeløp`, `Your own estate: ${estatePrice()}, one-off payment`)}</span>
            <RotatorPause paused={paused} onToggle={togglePaused} />
          </div>
        </div>
      </section>

      {/* ============ FILMEN ============ */}
      <Signature />

      {/* ============ SLIK FUNGERER DET, I KORT FORM ============ */}
      <section className="sek slik-kort" data-tema="lys" aria-labelledby="h2-slik">
        <div className="wrap slik-kort__in">
          <div>
            <p className="over">{L('Slik fungerer det', 'How it works')}</p>
            <h2 id="h2-slik">{L('Fra første bilde til dokumentert fordeling', 'From the first photo to a documented division')}</h2>
          </div>
          <div>
            <p>{L(
              'Møbler, servise, smykker og andre eiendeler samles med bilder og beskrivelser. Familien legger inn ønsker, og dere finner en fordeling sammen.',
              'Furniture, china, jewellery and other belongings are gathered with photos and descriptions. The family registers wishes, and you find a division together.',
            )}</p>
            <a className="lenke" href="/slik-fungerer-det">
              {L('Se hvordan det fungerer, i fire deler', 'See how it works, in four parts')} <span className="pil" aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>

      {/* ============ SPØRSMÅL OG SVAR ============ */}
      <section className="sek faq" data-tema="lys" aria-labelledby="h2-faq">
        <div className="wrap faq__in">
          <div>
            <p className="over">{L('Spørsmål og svar', 'Questions and answers')}</p>
            <h2 id="h2-faq">{L('Før dere begynner', 'Before you begin')}</h2>
          </div>
          <Faq />
        </div>
      </section>

      {/* ============ VEIVISEREN ============
          Ikke id="veiviser": det er veiviseren selv (main#veiviser), som blir liggende skjult i siden når man går
          fra /veiviser hit, og CSS-en dens gjelder alt med den id-en (src/seo/veiviserHost.js) */}
      <section className="sek vei mork-mat levende kurve-begge" id="om-veiviseren" data-tema="mork" aria-labelledby="h2-vei">
        <div className="wrap vei__in">
          <figure className="vei__fig">
            {/* Telefonen er tegnet etter veiviserens inngang i demoen, ikke et skjermbilde */}
            <div className="telefon"><div className="skjerm">
              <div className="tlf" role="img" aria-label={L(
                'Fra demoen: veiviseren «Arveveiviser: fra dødsfall til fordelt bo, steg for steg» med kortet «Hvem arver – og hvor mye?».',
                'From the demo: the guide «Arveveiviser: fra dødsfall til fordelt bo, steg for steg» (Inheritance guide: from death to a settled estate, step by step) with the card «Hvem arver – og hvor mye?» (Who inherits, and how much?).',
              )}>
                <div className="tlf__topp"><span className="tlf__logo" /><span className="tlf__av">M</span></div>
                <div className="tlf__banner">{L('Du ser på en demo av Fam. Hansen sitt bo.', 'You are looking at a demo of the Hansen family’s estate.')}</div>
                <div className="tlf__tilbake">{L('← Tilbake til boet', '← Back to the estate')}</div>
                <div className="tlf__inn">
                  <p className="tlf__over">Om arveprosessen</p>
                  <p className="tlf__h">Arveveiviser: fra dødsfall til fordelt bo, steg for steg</p>
                  <p className="tlf__p">Se arveoppgjøret fase for fase, med begreper og offentlige ressurser. Spørsmålene under gir en veiledende oversikt over hvem som arver.</p>
                  <div className="tlf__kort">
                    <p className="tlf__over">Arveveiviser</p>
                    <p className="tlf__h tlf__h--s">Hvem arver – og hvor mye?</p>
                    <p className="tlf__p">Svar på noen enkle spørsmål om familien og økonomien. Du får en oversikt over hvem som arver, omtrent hvor mye hver får, og hva dere bør gjøre nå.</p>
                    <p className="tlf__ok"><span>✓</span> Du trenger ikke kunne noe om arveregler</p>
                  </div>
                </div>
              </div>
            </div></div>
            <figcaption className="fig__tekst">
              <span className="fig__over">{L('Fra demoen', 'From the demo')}</span>
              <em>{L('Veiviserens inngang og faseoversikt.', 'The guide’s entry point and overview of phases.')}</em>
            </figcaption>
          </figure>
          <div className="vei__tekst">
            <p className="over">{L('Veiviser', 'Guide')}</p>
            <h2 id="h2-vei">{L('Trenger du oversikt over arveprosessen?', 'Need an overview of the inheritance process?')}</h2>
            <p>{L(
              'Veiviseren samler prosessen i faser, forklarer begreper og lenker til offentlige ressurser. Den kan hjelpe deg å finne informasjon om det som kommer før og etter fordelingen av innboet.',
              'The guide gathers the process into phases, explains the terms and links to official Norwegian resources. It can help you find information about what comes before and after the contents are shared out.',
            )}</p>
            {/* Veiviseren finnes foreløpig bare på norsk; det sies der det er relevant */}
            <a className="lenke" href="/veiviser">
              {L('Åpne veiviseren', 'Open the guide (in Norwegian)')} <span className="pil" aria-hidden="true">→</span>
            </a>
          </div>
        </div>
      </section>

      {/* ============ PRØV DET SELV ============ */}
      {/* id="demo": «Prøv demo» peker på /#demo, så lenken virker også uten JavaScript */}
      <section className="sek cta" id="demo" data-tema="lys" aria-labelledby="h2-demo">
        <div className="wrap cta__in">
          <p className="over over--sentrert">{L('Prøv det selv', 'Try it yourself')}</p>
          <h2 id="h2-demo">{L('Se hvordan Arvklart fungerer for en familie', 'See how Arvklart works for a family')}</h2>
          <p>{L(
            'Utforsk et ferdig eksempelbo og se hvordan gjenstander, ønsker og fordeling vises i Arvklart.',
            'Explore a ready-made example estate and see how items, wishes and the division appear in Arvklart.',
          )}</p>
          <div className="cta__knapper">
            <DemoCta demo={demo} className="btn btn--stor" />
            <BestillCta bestill={bestill} className="btn btn--stor btn--linje" />
          </div>
          <DemoError demo={demo} center />
          <p className="cta__liten">{L('Usikker på om Arvklart passer for dere?', 'Not sure whether Arvklart suits you?')}{' '}
            <a className="lenke" href="/kontakt">{L('Kontakt oss', 'Contact us')}</a>.</p>
        </div>
      </section>
    </SiteLayout>
  )
}
