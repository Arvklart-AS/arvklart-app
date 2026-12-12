import { useEffect, useRef, useState } from 'react'
import SiteLayout, { DemoCta, DemoError } from '../../nettsted/SiteLayout'
import PageHero from '../../nettsted/PageHero'
import FilmDialog from '../../nettsted/FilmDialog'
import { SLIK_FUNGERER_DET_FILM, filmPaaSpraaket, velgFilm } from '../../nettsted/filmer'
import useDemo from '../../nettsted/useDemo'
import { useHydrated } from '../../nettsted/useHydrated'
import { L } from '../../lib/oversettelse/lang'

// /slik-fungerer-det — produktet forklart i fire deler, fulgt gjennom ett oljemaleri fra
// eksempelboet. Designfasit: «designdemo v4» (desember 2026).
//
// Oppbygning: én linje man følger del for del. Delen man er på, er åpen, med tekst, en tegnet
// produktvisning og «Neste: …». Delene man har lest, ligger på den mørke silken i sidetoppen, og
// de som kommer, står som rader under. Utdypingen (roller, fordelingsmåtene, KI-anslag,
// godkjenning) åpnes med «Les mer». Ingen automatikk og ingen animasjon: innholdet byttes med en
// gang, og fokus flyttes til overskriften i delen som åpnes.
//
// Uten JavaScript (den forhåndsrendrede HTML-en, altså det søkemotorene leser) står alle fire delene
// åpne etter hverandre, med utdypingen. Én-om-gangen slås på først når React har tatt over
// (useHydrated), så hydreringen ser nøyaktig den samme HTML-en.
//
// Påstandene er kontrollert mot koden (se docs/ny-offentlig-nettside.md):
//  - filtrene i galleriet er de som finnes i src/lib/bo/itemFilters.js, og «Ingen vil ha» samler også
//    det ingen har svart på ennå
//  - vekslende runder: administrator setter rekkefølgen (som den står, eller trukket tilfeldig),
//    og rundene snur (ConflictPage.jsx)
//  - verdiforslag: bare på et anslag som er satt (vote_item_value)
//  - fordelingsverdien settes av administrator (set_agreed_values), og godkjenning er registrert
//    med innlogging, ikke BankID (20261020/20261021)
//
// Produktvisningene er tegnet etter demoen i sidens stil (ikke skjermbilder), og merket «Fra demoen».
// Navnene og gjenstandene er eksempelboets.

const MALERI = '/nettsted/plakat-maleri.webp'
const VASE = '/nettsted/plakat-vase.webp'
const SERVISE = '/nettsted/plakat-servise.webp'

const Av = ({ b }) => <span className="mk__av">{b}</span>

// De tegnede produktvisningene. Teksten i dem er appens egen (norsk eller engelsk etter språket);
// navn, gjenstander og begrunnelser er eksempelboets, som står på norsk i databasen.
const MOCK = {
  skjema: () => (<>
    <p className="mk__over">{L('Gjenstander', 'Items')}</p>
    <p className="mk__h">{L('Legg til gjenstand', 'Add item')}</p>
    <p className="mk__small">{L('Bilder (valgfri, maks 5)', 'Photos (optional, max 5)')}</p>
    <div className="mk__rad">
      <span className="mk__flis"><b>+</b>{L('Ta bilder', 'Take photos')}</span>
      <span className="mk__flis"><b>+</b>{L('Velg bilder', 'Choose photos')}</span>
    </div>
    <p className="mk__small mk__small--top">{L('Navn på gjenstand *', 'Item name *')}</p>
    <div className="mk__felt">{L('f.eks. Bestemors gyngestol', 'e.g. Grandma’s rocking chair')}</div>
  </>),
  svar: () => (
    <div className="mk__gj">
      <img src={MALERI} width="148" height="197" alt="" loading="lazy" />
      <div>
        <p className="mk__over">{L('Kunst', 'Art')}</p>
        <p className="mk__h mk__h--s">Oljemaleri av blomster</p>
        <div className="mk__rad">
          <span className="mk__knapp">{L('Nei takk', 'No thanks')}</span>
          <span className="mk__knapp mk__knapp--v">{L('Vil ha', 'Want it')}</span>
        </div>
      </div>
    </div>
  ),
  galleri: () => (<>
    <div className="mk__rad mk__mellom">
      <p className="mk__h mk__h--s" style={{ margin: 0 }}>{L('Alle gjenstander (10)', 'All items (10)')}</p>
      <span className="mk__chip">{L('Alle kategorier', 'All categories')}</span>
    </div>
    <div className="mk__rad" style={{ margin: '12px 0 16px', flexWrap: 'wrap' }}>
      <span className="mk__chip mk__chip--v">{L('Alle', 'All')}</span>
      <span className="mk__chip">{L('Mine ønsker', 'My wishes')}</span>
      <span className="mk__chip">{L('Ettertraktede', 'Contested')}</span>
      <span className="mk__chip">{L('Ingen vil ha', 'Unwanted')}</span>
      <span className="mk__chip">{L('Tildelt', 'Assigned')}</span>
    </div>
    <div className="mk__galleri">
      <div><div className="mk__bilde" style={{ backgroundImage: `url("${MALERI}")` }}><span className="mk__merke">{L('2 vil ha', '2 want it')}</span></div>
        <b>Oljemaleri av blomster</b><span>Lars og Kari Hansen</span></div>
      <div><div className="mk__bilde mk__bilde--lys" style={{ backgroundImage: `url("${SERVISE}")` }} />
        <b>Middagsservise</b><span>Mona Hansen-Dahl</span></div>
      <div><div className="mk__bilde mk__bilde--lys" style={{ backgroundImage: `url("${VASE}")` }} />
        <b>Kinesisk vase</b><span>Kari Hansen</span></div>
    </div>
  </>),
  onsker: () => (<>
    <div className="mk__rad mk__mellom">
      <p className="mk__over" style={{ margin: 0 }}>{L('Flere ønsker denne (2)', 'Several want this (2)')}</p>
      <span className="mk__chip">{L('Tildel', 'Allocate')}</span>
    </div>
    <p className="mk__p">{L(
      'Snakk sammen først: se hvorfor hver enkelt ønsker den. Kanskje noen vil la en annen få den.',
      'Talk it over first: see why each person wants it. Perhaps someone will let another have it.',
    )}</p>
    <div className="mk__person"><Av b="L" /><div><b>Lars Hansen</b>
      <em>«Pappa var veldig glad i dette maleriet. Ønsker flere det, tar vi en prat først»</em></div></div>
    <div className="mk__person"><Av b="K" /><div><b>Kari Hansen</b>
      <em>«Det hørte alltid til i stua. Jeg kan ikke forestille meg det noe annet sted»</em></div></div>
  </>),
  metoder: () => (<>
    <p className="mk__over">{L('Løsningsmetoder', 'Methods')}</p>
    <div className="mk__valg mk__valg--v"><b>{L('Loddtrekning', 'Lottery')}</b>
      <span>{L('Tilfeldig trekning blant dem som ønsker gjenstanden', 'A random draw among those who want the item')}</span></div>
    <div className="mk__valg"><b>{L('Vekslende runder', 'Alternating rounds')}</b>
      <span>{L('Én gjenstand hver, etter tur', 'One item each, in turn')}</span></div>
    <div className="mk__valg"><b>{L('Jevn verdifordeling', 'Even value split')}</b>
      <span>{L('Balanserer fordelingsverdiene', 'Balances the distribution values')}</span></div>
  </>),
  dok: () => (<>
    <p className="mk__over">{L('Steg 4', 'Step 4')}</p>
    <p className="mk__h">{L('Protokoll og godkjenning', 'Record and approval')}</p>
    <p className="mk__p">{L('Alt er foreløpig til alle har godkjent fordelingen.', 'Everything is provisional until everyone has approved the division.')}</p>
    <div className="mk__linje"><span>Kari Hansen</span><span>Oljemaleri av blomster</span></div>
    <div className="mk__linje"><span>Mona Hansen-Dahl</span><span>Middagsservise</span></div>
    <div className="mk__linje mk__linje--u"><span>{L('Ikke avklart', 'Not settled')}</span><span>Kinesisk vase</span></div>
    <span className="mk__knapp" style={{ marginTop: '18px' }}>{L('Last ned utkast (PDF)', 'Download draft (PDF)')}</span>
    <p className="mk__p" style={{ margin: '18px 0 0', fontSize: '.8125rem' }}>{L(
      'Godkjenningen registreres med innloggingen din. Arvklart verifiserer ikke identitet med BankID.',
      'The approval is registered with your login. Arvklart does not verify identity with BankID.',
    )}</p>
  </>),
}

// ── De fire delene ───────────────────────────────────────────────────────────────────────────────
const DELER = () => [
  {
    t: L('Samle gjenstandene', 'Gather the items'),
    kort: L('Ta et bilde, se over og lagre.', 'Take a photo, check it and save.'),
    p: [
      L('Alle som er med i boet kan legge inn, ikke bare den som opprettet det. Ta et bilde, se over opplysningene og lagre.',
        'Everyone taking part can add items, not just whoever created the estate. Take a photo, check the details and save.'),
      L('Kategorier og søk gjør at dere finner igjen én bestemt ting senere.',
        'Categories and search make it possible to find one particular thing again later.'),
    ],
    figs: [{
      k: 'skjema', cls: 'sf-fig--mid',
      alt: L('Fra demoen: skjemaet «Legg til gjenstand» med «Bilder (valgfri, maks 5)», knappene «Ta bilder» og «Velg bilder», og feltet «Navn på gjenstand».',
        'From the demo: the «Add item» form with «Photos (optional, max 5)», the «Take photos» and «Choose photos» buttons, and the «Item name» field.'),
      cap: L('Bildene er valgfrie. Bare navnet må fylles ut.', 'The photos are optional. Only the name has to be filled in.'),
    }],
    merT: L('Hvis dere vil bruke KI-hjelp', 'If you want to use the AI help'),
    mer: [
      ['', L('KI-hjelpen er valgfri. Verken registreringen eller fordelingen krever den, og en gjenstand kan legges inn uten bilde.',
        'The AI help is optional. Neither registering nor dividing requires it, and an item can be added without a photo.')],
      [L('Forslag til opplysninger', 'Suggestions for the details'),
        L('Tar du et bilde, kan KI foreslå navn, kategori og tilstand. Du ser over forslaget før du lagrer.',
          'If you take a photo, AI can suggest a name, a category and a condition. You look the suggestion over before saving.')],
      // KI-anslag → deltakerne kan si seg uenige og foreslå et annet beløp → admin setter fordelingsverdien
      [L('Tre tall som ikke er det samme', 'Three figures that are not the same'),
        L('KI kan gi et anslag. Er anslaget satt, kan hver deltaker si seg enig eller foreslå et annet beløp. Fordelingsverdien, som fordelingen regnes ut fra, settes av den som administrerer boet.',
          'AI can give an estimate. Once an estimate is set, each participant can agree with it or suggest a different figure. The distribution value, which the division is calculated from, is set by whoever administers the estate.')],
      [L('Trenger dere en verdi som skal stå seg utenfor familien', 'If you need a value that holds up outside the family'),
        L('Da er det en takstmann som gir den. Anslaget i Arvklart er veiledende.',
          'Then a professional valuer is the one to give it. The estimate in Arvklart is indicative.')],
    ],
  },
  {
    t: L('Inviter familien og se ønskene', 'Invite the family and see the wishes'),
    kort: L('Hver svarer på én gjenstand av gangen.', 'Each person answers one item at a time.'),
    p: [
      L('Du registrerer navn og e-postadresse. Arvklart lager en invitasjonsmelding med en lenke, som du sender videre selv.',
        'You register names and email addresses. Arvklart writes an invitation message with a link, which you send on yourself.'),
      L('Den som er invitert logger inn med den samme e-postadressen og svarer på én gjenstand av gangen.',
        'The person invited logs in with that same email address and answers one item at a time.'),
    ],
    figs: [
      {
        k: 'svar', cls: 'sf-fig--mid',
        alt: L('Fra demoen: knappene «Nei takk» og «Vil ha» ved oljemaleriet.', 'From the demo: the «No thanks» and «Want it» buttons by the oil painting.'),
        cap: L('To knapper. Ja eller nei takk, én gjenstand av gangen.', 'Two buttons. Yes or no thanks, one item at a time.'),
      },
      {
        k: 'galleri', cls: 'sf-fig--bred',
        alt: L('Fra demoen: gjenstandene i boet med valgene Alle, Mine ønsker, Ettertraktede, Ingen vil ha og Tildelt.',
          'From the demo: the items in the estate with the choices All, My wishes, Contested, Unwanted and Assigned.'),
        cap: L(
          'Galleriet kan filtreres på dine egne svar, på hva flere har sagt ja til, hva noen vil ha, hva ingen har sagt ja til, og hva som allerede er tildelt.',
          'The gallery can be filtered by your own answers, by what several people have said yes to, what someone wants, what no one has said yes to, and what has already been allocated.',
        ),
      },
    ],
    merT: L('Hvem kan gjøre hva', 'Who can do what'),
    mer: [
      [L('Alle som er med i boet', 'Everyone taking part in the estate'),
        L('Logger inn med e-postadressen de er invitert med, ser gjennom gjenstandene, legger gjerne til noe selv med bilde, og svarer «Vil ha» eller «Nei takk» på én gjenstand av gangen. Begrunnelsen er valgfri, men det er den teksten de andre ser når flere vil ha det samme.',
          'They log in with the email address they were invited with, look through the items, add something themselves if they like, and answer «Want it» or «No thanks» one item at a time. The explanation is optional, but it is the text the others see when several people want the same thing.')],
      [L('Den som administrerer boet', 'Whoever administers the estate'),
        L('Oppretter boet, inviterer familien, setter fordelingsverdiene som fordelingen regnes ut fra, gjennomfører fordelingen og registrerer tildelingene.',
          'Creates the estate, invites the family, sets the distribution values the division is calculated from, carries out the division and registers the allocations.')],
      [L('Å administrere er ikke å bestemme', 'Administering is not deciding'),
        L('Administratorrollen er en tilgang i verktøyet. Familien tar beslutningene sammen, og Arvklart setter ingen frist for når dere skal være ferdige.',
          'The administrator role is an access level in the tool. The family makes the decisions together, and Arvklart sets no deadline for when you have to be finished.')],
      [L('Invitasjonen sendes av et menneske', 'A person sends the invitation'),
        L('Arvklart lager meldingen med lenken. Det er du som sender den videre, for eksempel på SMS.',
          'Arvklart writes the message with the link. You are the one who sends it on, by text message for instance.')],
    ],
  },
  {
    t: L('Finn en fordeling', 'Find a division'),
    kort: L('Når flere vil ha det samme, i fire trinn.', 'When several want the same thing, in four steps.'),
    p: [L('To av de tre arvingene ønsker seg oljemaleriet. Her er de fire trinnene, slik de ser ut i løsningen.',
      'Two of the three heirs want the oil painting. Here are the four steps, as they look in the tool.')],
    trinn: [
      [L('Du svarer «Vil ha»', 'You answer «Want it»'),
        L('Du trykker «Vil ha» ved maleriet.', 'You press «Want it» by the painting.'),
        L('Svaret registreres på deg. Du kan skrive hvorfor gjenstanden betyr noe for deg, men du må ikke.',
          'The answer is registered to you. You can write why the item matters to you, but you do not have to.')],
      [L('Flere vil ha det samme', 'Several want the same thing'),
        L('Kari og Lars har svart det samme på maleriet.', 'Kari and Lars have given the same answer on the painting.'),
        L('Gjenstanden merkes «2 vil ha» i galleriet, med navnene på dem som har svart. Filteret «Ettertraktede» samler alle slike gjenstander.',
          'The item is marked «2 want it» in the gallery, with the names of those who answered. The «Contested» filter gathers every item like it.')],
      [L('Begrunnelsene står side om side', 'The explanations sit side by side'),
        L('Dere åpner maleriet og leser hva hver av dere har skrevet.', 'You open the painting and read what each of you has written.'),
        L('Arvklart ber dere snakke sammen først, og viser begrunnelsene ved siden av hverandre i stedet for i hver sin samtale. Hver av dere kan trekke sitt eget ønske.',
          'Arvklart asks you to talk it over first, and shows the explanations next to each other instead of in separate conversations. Each of you can withdraw your own wish.')],
      [L('Dere velger en fordelingsmåte', 'You choose a method'),
        L('Blir dere ikke enige, åpner administrator «Løsningsmetoder».', 'If you cannot agree, the administrator opens «Methods».'),
        L('Ingen metode starter av seg selv. Administrator gjennomfører den valgte metoden, og resultatet er et forslag dere kan justere før det registreres.',
          'No method starts on its own. The administrator carries out the chosen method, and the result is a proposal you can adjust before it is registered.')],
    ],
    figs: [
      {
        k: 'onsker', cls: 'sf-fig--bred',
        alt: L('Fra demoen: «Flere ønsker denne (2)» med teksten «Snakk sammen først» og begrunnelsene fra Lars Hansen og Kari Hansen om oljemaleriet.',
          'From the demo: «Several want this (2)» with the text «Talk it over first» and the explanations from Lars Hansen and Kari Hansen about the oil painting.'),
        cap: L('«Snakk sammen først»: hver arvings begrunnelse står side om side.', '«Talk it over first»: each heir’s explanation sits side by side.'),
      },
      {
        k: 'metoder', cls: 'sf-fig--mid',
        alt: L('Fra demoen: valget mellom Loddtrekning, Vekslende runder og Jevn verdifordeling.',
          'From the demo: the choice between Lottery, Alternating rounds and Even value split.'),
        cap: L('Metodevalget slik det står i demoen.', 'The choice of method as it appears in the demo.'),
      },
    ],
    merT: L('De tre fordelingsmåtene, og når de kan brukes', 'The three methods, and when they can be used'),
    mer: [
      [L('Loddtrekning', 'Lottery'),
        L('Tilfeldig trekning blant dem som ønsker gjenstanden. Et valg familien kan ta når begrunnelsene veier likt.',
          'A random draw among those who want the item. A choice the family can make when the explanations weigh equally.')],
      // Rekkefølgen settes av administrator – som listen står, eller trukket tilfeldig – og snur hver runde
      [L('Vekslende runder', 'Alternating rounds'),
        L('Deltakerne velger én gjenstand hver, etter tur. Administrator setter rekkefølgen, enten som listen står eller trukket tilfeldig, og den som velger sist i én runde velger først i neste.',
          'Participants pick one item each, in turn. The administrator sets the order, either as the list stands or drawn at random, and whoever picks last in one round picks first in the next.')],
      [L('Jevn verdifordeling', 'Even value split'),
        L('Et forslag som balanserer fordelingsverdiene mellom mottakerne. Det gjelder gjenstandene i boet, og er ikke en beregning av arveandeler.',
          'A proposal that balances the distribution values between the recipients. It applies to the items in the estate, and is not a calculation of inheritance shares under Norwegian law.')],
      [L('Et manglende svar er ikke et nei', 'A missing answer is not a no'),
        L('Skal en gjenstand fordeles med en av metodene, må svarene fra dem det gjelder være på plass først. Har noen ikke svart ennå, er ikke gjenstanden klar.',
          'Before an item can be divided with one of the methods, the answers from those concerned have to be in. If someone has not answered yet, the item is not ready.')],
      // «Ingen vil ha» teller gjenstander uten interesser, også de ubesvarte (itemFilters.js)
      [L('«Ingen vil ha» betyr to ting', '«Unwanted» covers two things'),
        L('Filteret samler både det alle har sagt nei takk til, og det ingen har rukket å svare på. Hvem som mangler, ser den som administrerer boet.',
          'The filter covers both what everyone has declined and what no one has got round to answering. Whoever administers the estate can see who is missing.')],
    ],
  },
  {
    t: L('Se og dokumenter resultatet', 'See and document the result'),
    kort: L('Hvem får hva, og hva som ikke er avklart.', 'Who gets what, and what is not settled.'),
    p: [
      L('Tildelingene står registrert i boet, med hvem som får hva.', 'The allocations are registered in the estate, with who gets what.'),
      L('Dere kan hente ut fordelingen som PDF underveis, og det som ikke er avklart står oppført som uavklart i stedet for å utelates.',
        'You can take the division out as a PDF along the way, and whatever is not settled is listed as unsettled rather than left out.'),
    ],
    figs: [{
      k: 'dok', cls: 'sf-fig--mid',
      alt: L('Fra demoen: «Protokoll og godkjenning» med hvem som får hva, det som ikke er avklart, knappen «Last ned utkast (PDF)» og teksten om godkjenning uten BankID.',
        'From the demo: «Record and approval» with who gets what, what is not settled, the «Download draft (PDF)» button and the text about approval without BankID.'),
      cap: L('Utkastet til protokoll, som også kan lastes ned som PDF.', 'The draft record, which can also be downloaded as a PDF.'),
    }],
    merT: L('Hva «godkjent» betyr i Arvklart', 'What «approved» means in Arvklart'),
    mer: [
      [L('Forslag, tildeling og godkjenning er tre ting', 'Proposal, allocation and approval are three things'),
        L('Et forslag er noe dere ser på. En tildeling er registrert i boet. Godkjenningen er det hver beslutningstaker gjør til slutt.',
          'A proposal is something you look at. An allocation is registered in the estate. The approval is what each decision-maker does at the end.')],
      [L('Alt er foreløpig til alle har godkjent', 'Everything is provisional until everyone has approved'),
        L('Fordelingen står som et utkast underveis. Først når alle beslutningstakerne har godkjent, regnes den som godkjent i løsningen.',
          'The division stands as a draft along the way. Only when every decision-maker has approved does it count as approved in the tool.')],
      [L('Godkjenningen knyttes til kontoen som er logget inn', 'The approval is tied to the account that is logged in'),
        L('Arvklart verifiserer ikke identitet med BankID. Godkjenning i løsningen er ikke en BankID-signering.',
          'Arvklart does not verify identity with BankID. Approving in the tool is not a BankID signature.')],
    ],
  },
]

// «Les mer: hvis dere vil bruke KI-hjelp»
const lc = s => s.charAt(0).toLowerCase() + s.slice(1)

function Fig({ k, cls, alt, cap }) {
  return (
    <figure className={`sf-fig ${cls}`}>
      <div className="mk" role="img" aria-label={alt}>{MOCK[k]()}</div>
      <figcaption className="fig__tekst">
        <span className="fig__over">{L('Fra demoen', 'From the demo')}</span>
        <em>{cap}</em>
      </figcaption>
    </figure>
  )
}

// En del som ikke er åpen: hele raden er trykkbar (tallet, tittelen og den korte teksten)
function Rad({ d, i, ferdig, onGa }) {
  return (
    <li className={ferdig ? 'sf-ferdig' : 'sf-kom'}>
      {/* Tallet er en ekstra trykkflate for mus og finger; tastatur og skjermleser bruker raden */}
      <button className="sf-mrk" type="button" tabIndex={-1} aria-hidden="true" onClick={onGa}>{ferdig ? '✓' : i + 1}</button>
      <button className="sf-rad" type="button" onClick={onGa}>
        <span className="sf-rad__t">
          <span className="visuelt-skjult">{ferdig ? L(`Tilbake til del ${i + 1}: `, `Back to part ${i + 1}: `) : L(`Gå til del ${i + 1}: `, `Go to part ${i + 1}: `)}</span>
          {d.t}
        </span>
        <span className="sf-kort-t">{d.kort}</span>
      </button>
    </li>
  )
}

function Apen({ d, i, alle, neste, mer, onMer, onNeste, demo }) {
  const merId = `sf-mer-${i + 1}`
  return (
    <li className="sf-naa" id={alle ? undefined : 'sf-naa'}>
      <span className="sf-mrk" aria-hidden="true">{i + 1}</span>
      <div className="sf-apen">
        <p className="sf-lab">{L(`Del ${i + 1} av 4`, `Part ${i + 1} of 4`)}</p>
        <h2 id={`del-${i + 1}`} tabIndex={-1}>{d.t}</h2>
        <div className="sf-kropp">
          <div className="sf-tekst">
            {d.p.map(t => <p key={t}>{t}</p>)}
            {d.trinn && (
              <ol className="sf-trinn">
                {d.trinn.map(([t, gjor, skjer]) => (
                  <li key={t}>
                    <b>{t}</b>
                    <p><span>{L('Du gjør', 'You do')}</span>{gjor}</p>
                    <p><span>{L('Da skjer', 'What happens')}</span>{skjer}</p>
                  </li>
                ))}
              </ol>
            )}
            {!alle && (
              <div className="sf-handling">
                {neste
                  ? <button className="btn" type="button" onClick={onNeste}>{L('Neste:', 'Next:')} {neste.t}</button>
                  : <DemoCta demo={demo} />}
                <button className="sf-mer-knapp" type="button" aria-expanded={mer} aria-controls={merId} onClick={onMer}>
                  <span>{L('Les mer:', 'Read more:')} {lc(d.merT)}</span>
                </button>
              </div>
            )}
            <div className="sf-mer" id={merId} hidden={!alle && !mer}>
              <p className="sf-mer__t">{d.merT}</p>
              {d.mer.map(([h, p]) => (
                <div key={p}>{h && <h3>{h}</h3>}<p>{p}</p></div>
              ))}
            </div>
          </div>
          <div className="sf-figs">{d.figs.map(f => <Fig key={f.k} {...f} />)}</div>
        </div>
      </div>
    </li>
  )
}

export default function HowItWorksPage({ loggedIn = false }) {
  const demo = useDemo({ loggedIn })
  const hydrated = useHydrated()
  const [aapen, setAapen] = useState(0)
  const [mer, setMer] = useState(false)
  const [film, setFilm] = useState(null)
  const flytt = useRef(false)
  const deler = DELER()
  const alle = !hydrated // uten JavaScript: alle fire åpne

  const ga = (i) => { flytt.current = true; setMer(false); setAapen(i) }

  // Når en ny del åpnes: rull dit og sett fokus på overskriften, så skjermlesere og tastatur følger med
  useEffect(() => {
    if (!flytt.current) return
    flytt.current = false
    const el = document.getElementById('sf-naa')
    if (!el) return
    const topp = document.querySelector('.ak .hdr')?.offsetHeight || 76
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - topp - 20, behavior: 'instant' })
    el.querySelector('h2')?.focus({ preventScroll: true })
  }, [aapen])

  // «Les mer»: utdypingen rulles inn i bildet hvis den havner under kanten
  useEffect(() => {
    if (mer) document.getElementById(`sf-mer-${aapen + 1}`)?.scrollIntoView({ block: 'nearest' })
  }, [mer, aapen])

  return (
    <SiteLayout current="/slik-fungerer-det" demo={demo} loggedIn={loggedIn}>
      <PageHero crumb={L('Slik fungerer det', 'How it works')} overline={L('Slik fungerer det', 'How it works')}
        h1={L('Slik fordeler dere innbo med Arvklart', 'How you share out a home with Arvklart')}
        lead={L(
          'Fire deler, fra de første bildene til en fordeling dere kan dokumentere. Vi følger ett oljemaleri fra eksempelboet hele veien.',
          'Four parts, from the first photos to a division you can document. We follow one oil painting from the example estate all the way.',
        )}>
        <ul className="fakta" aria-label={L('Om eksempelboet', 'About the example estate')}>
          <li>{L('3 arvinger', '3 heirs')}</li>
          <li>{L('10 gjenstander', '10 items')}</li>
          <li>{L('Ingen konto trengs', 'No account needed')}</li>
        </ul>
        <div className="side-lenker">
          <DemoCta demo={demo} className="btn btn--stor" />
          {/* En lenke til filmfilen, så den virker uten JavaScript; med JavaScript åpnes filmen i en dialog */}
          <a className="lenke" href={filmPaaSpraaket(SLIK_FUNGERER_DET_FILM).pc} onClick={e => { e.preventDefault(); setFilm(velgFilm(SLIK_FUNGERER_DET_FILM)) }}>
            {L('Se filmen · 1:30', 'Watch the film · 1:30')}
          </a>
        </div>
        <DemoError demo={demo} />
        {/* Delene man har lest, på den mørke silken. Startpunktet står alltid, så linjen begynner her. */}
        <ol className="sf-linje" aria-label={L('Delene du har lest', 'The parts you have read')}>
          <li className="sf-start" aria-hidden="true"><span className="sf-mrk" /></li>
          {!alle && deler.slice(0, aapen).map((d, i) => <Rad key={d.t} d={d} i={i} ferdig onGa={() => ga(i)} />)}
        </ol>
      </PageHero>

      <section className="lys-del" data-tema="lys" aria-label={L('De fire delene', 'The four parts')}>
        <div className="wrap">
          <ol className="sf-linje">
            {alle
              ? deler.map((d, i) => <Apen key={d.t} d={d} i={i} alle demo={demo} />)
              : <>
                <Apen d={deler[aapen]} i={aapen} neste={deler[aapen + 1]} demo={demo}
                  mer={mer} onMer={() => setMer(m => !m)} onNeste={() => ga(aapen + 1)} />
                {deler.slice(aapen + 1).map((d, k) => <Rad key={d.t} d={d} i={aapen + 1 + k} onGa={() => ga(aapen + 1 + k)} />)}
              </>}
          </ol>
        </div>
      </section>

      <section className="sf-sammen silke kurve-begge" data-tema="mork" aria-labelledby="h2-sammen">
        <div className="wrap sf-sammen__in">
          <div>
            <p className="over">{L('Sammenhengen', 'The wider picture')}</p>
            <h2 id="h2-sammen">{L('En del av arveoppgjøret', 'One part of the estate settlement')}</h2>
            <p>{L(
              'Arvklart hjelper med oversikten over og fordelingen av innbo og løsøre. Tjenesten avgjør ikke arverett og erstatter ikke juridisk rådgivning.',
              'Arvklart helps with the overview and the sharing out of household contents and personal belongings. The service does not determine inheritance rights under Norwegian law, and it does not replace legal advice.',
            )}</p>
            <p>{L(
              'Veiviseren gir en bredere oversikt over arveprosessen og viser videre til relevante ressurser.',
              'The guide gives a broader overview of the Norwegian inheritance process and points on to relevant resources.',
            )}</p>
            <a className="lenke" href="/veiviser">
              {L('Åpne veiviseren', 'Open the guide (in Norwegian)')} <span className="pil" aria-hidden="true">→</span>
            </a>
          </div>
          <ol className="faser" aria-label={L('Hvor Arvklart kommer inn', 'Where Arvklart comes in')}>
            <li>{L('Før fordelingen', 'Before the division')}</li>
            <li className="her">{L('Fordeling av innbo og løsøre', 'Sharing out household contents')}<span>{L('Her hjelper Arvklart', 'This is where Arvklart helps')}</span></li>
            <li>{L('Etter fordelingen', 'After the division')}</li>
          </ol>
        </div>
      </section>

      <section className="sek cta" data-tema="lys" aria-label={L('Prøv det selv', 'Try it yourself')}>
        <div className="wrap cta__in">
          <p className="over over--sentrert">{L('Prøv det selv', 'Try it yourself')}</p>
          <p>{L(
            'Eksempelboet har 3 arvinger og 10 gjenstander. Du kan utforske gjenstandene, vise interesse og se fordelingsmetodene uten å registrere deg.',
            'The example estate has 3 heirs and 10 items. You can explore the items, register interest and look at the distribution methods without signing up.',
          )}</p>
          <DemoCta demo={demo} className="btn btn--stor" />
          <DemoError demo={demo} center />
          <p className="cta__liten">{L('Ingen registrering. Du utforsker et offentlig eksempelbo.', 'No sign-up. You explore a public example estate.')}{' '}
            <a className="lenke" href="/kontakt">{L('Spør oss om noe', 'Ask us something')}</a>.</p>
        </div>
      </section>

      <FilmDialog film={film} onClose={() => setFilm(null)}
        label={L(
          'Film på 1 minutt og 30 sekunder, med norsk fortellerstemme: skjermbilder fra Arvklart som viser gjenstandene i et bo, ønskene fra familien, fordelingen og protokollen.',
          'A film of 1 minute 30 seconds, with music and no narration: screens from Arvklart showing the items in an estate, the family’s wishes, the division and the record.',
        )} />
    </SiteLayout>
  )
}
