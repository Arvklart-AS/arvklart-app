import { useState } from 'react'
import { L, isEn } from '../lib/oversettelse/lang'
import FilmDialog from './FilmDialog'

// PRODUKTFILMEN PÅ FORSIDEN (designdemo v4)
//
// Under heroen står et stillbilde fra filmen, tegnet i sidens stil: de fire delene av filmen
// (ta et bilde, felles oversikt, ønsker og hvorfor, fordel sammen) rundt serviset i midten.
// Bare tre små bilder fra eksempelboet (public/nettsted/plakat-*.webp), resten er CSS, så
// tegningen er skarp i alle størrelser og nesten ingenting å laste.
//
// «Se video · 0:47» åpner filmen (47 sekunder, uten lyd) i en dialog, på norsk eller engelsk etter
// språkvalget, og i 16:9 over 980 px og 4:5 under. Ingen videobytes lastes før noen trykker.
//
// Tekstalternativet (WCAG 1.2.1, film uten lyd): stillbildet har en tekst (role="img"), og filmen
// peker med aria-describedby på en visuelt skjult beskrivelse. Beskrivelsen er den samme som i de
// strukturerte dataene (videoJsonLd() i src/seo/pages.js); test/seo/seo.test.js krever det.

// Filnavnene står i sin helhet, ikke satt sammen av biter: test/seo/nettsted.test.js leser
// kildefilene og krever at hver fil i public/nettsted/ er i bruk, og den leter etter hele
// filnavn i anførselstegn. En mal som `forsidefilm-${sp}.mp4` ville gjort filene «ubrukte».
const FILM = {
  no: {
    pc: '/nettsted/forsidefilm-no.mp4',
    mobil: '/nettsted/forsidefilm-no-mobil.mp4',
    plakat: '/nettsted/forsidefilm-no-plakat.webp',
    mobilplakat: '/nettsted/forsidefilm-no-mobil-plakat.webp',
  },
  en: {
    pc: '/nettsted/forsidefilm-en.mp4',
    mobil: '/nettsted/forsidefilm-en-mobil.mp4',
    plakat: '/nettsted/forsidefilm-en-plakat.webp',
    mobilplakat: '/nettsted/forsidefilm-en-mobil-plakat.webp',
  },
}

// Gjenstandene fra eksempelboet, slik de står i filmen
const MALERI = '/nettsted/plakat-maleri.webp'
const VASE = '/nettsted/plakat-vase.webp'
const SERVISE = '/nettsted/plakat-servise.webp'

function Plakat() {
  return (
    <div className="plk" role="img" aria-label={L(
      'Stillbilde fra filmen: en gjenstand legges inn med bilde og kategori, familien får én felles oversikt, hver arving skriver hvorfor gjenstanden betyr noe, og administratoren velger hvem som skal ha den.',
      'Still from the film: an item is added with a photo and a category, the family gets one shared overview, each heir writes why the item matters, and the administrator chooses who should have it.',
    )}>
      <svg className="plk__spor" viewBox="0 0 1000 562" preserveAspectRatio="none" aria-hidden="true">
        <path d="M335 150 C 370 170, 360 220, 372 250" /><path d="M335 400 C 370 390, 360 350, 372 330" />
        <path d="M665 175 C 630 190, 640 230, 628 250" /><path d="M665 360 C 630 350, 640 330, 628 320" />
      </svg>
      <div className="plk__p plk__p--1">
        <p className="plk__lab"><b>1</b>{L('Ta et bilde', 'Take a photo')}</p>
        <div className="plk__flate">
          <span className="plk__small">{L('Navn på gjenstand *', 'Item name *')}</span>
          <div className="plk__felt">Servise med nisser, glass og porselen</div>
          <span className="plk__small">{L('Kategori', 'Category')}</span>
          <div className="plk__rad">
            <span className="plk__chip">{L('Elektronikk', 'Electronics')}</span>
            <span className="plk__chip plk__chip--valgt">{L('Kjøkken og porselen', 'Kitchen and china')}</span>
          </div>
        </div>
      </div>
      <div className="plk__p plk__p--2">
        <p className="plk__lab"><b>2</b>{L('Felles oversikt', 'Shared overview')}</p>
        <div className="plk__flate plk__to">
          <div className="plk__g">
            <div className="plk__bilde" style={{ backgroundImage: `url("${MALERI}")` }}>
              <span className="plk__merke">{L('2 vil ha', '2 want it')}</span>
            </div>
            <b>Oljemaleri av blomster</b><span>{L('ca. 4 000 kr', 'approx. NOK 4,000')}</span><span>Lars og Kari Hansen</span>
          </div>
          <div className="plk__g">
            <div className="plk__bilde plk__bilde--lys" style={{ backgroundImage: `url("${VASE}")` }} />
            <b>Kinesisk porselensvase</b><span>{L('ca. 6 500 kr', 'approx. NOK 6,500')}</span><span>Kari Hansen</span>
          </div>
        </div>
      </div>
      <div className="plk__midt"><img src={SERVISE} width="204" height="208" alt="" /></div>
      <div className="plk__p plk__p--3">
        <p className="plk__lab"><b>3</b>{L('Ønsker og hvorfor', 'Wishes and why')}</p>
        <div className="plk__flate">
          <div className="plk__rad plk__mellom">
            <span className="plk__small" style={{ margin: 0 }}>{L('Interesserte (1)', 'Interested (1)')}</span>
            <span className="plk__chip">{L('Tildel', 'Allocate')}</span>
          </div>
          <div className="plk__person">
            <span className="plk__av">M</span>
            <div><b>Mona Hansen-Dahl</b> <span className="plk__small">{L('(deg)', '(you)')}</span>
              <em>«Dette minner meg om julemiddagene hos mormor.»</em></div>
          </div>
        </div>
      </div>
      <div className="plk__p plk__p--4">
        <p className="plk__lab"><b>4</b>{L('Fordel sammen', 'Divide together')}</p>
        <div className="plk__flate">
          <span className="plk__small">{L('Hvem skal ha den?', 'Who should have it?')}</span>
          <div className="plk__valg"><span className="plk__av">K</span>Kari Hansen</div>
          <div className="plk__valg"><span className="plk__av">L</span>Lars Hansen</div>
          <div className="plk__valg plk__valg--valgt"><span className="plk__av">M</span>Mona Hansen-Dahl<small>{L('ønsker den', 'wants it')}</small></div>
        </div>
      </div>
    </div>
  )
}

export default function Signature() {
  const [film, setFilm] = useState(null)
  const fil = isEn() ? FILM.en : FILM.no

  // Filmen velges først når det trykkes: bredden kan ha endret seg siden siden ble lastet
  const apne = () => {
    const bred = window.matchMedia('(min-width: 981px)').matches
    setFilm(bred ? { src: fil.pc, poster: fil.plakat } : { src: fil.mobil, poster: fil.mobilplakat })
  }

  return (
    <section className="film-sone" data-tema="lys" aria-label={L('Film om eksempelboet', 'Film about the example estate')}>
      <div className="film-scene">
        <div className="film">
          <Plakat />
          <button type="button" className="film__knapp" onClick={apne}
            /* Det tilgjengelige navnet må INNEHOLDE den synlige teksten (WCAG 2.5.3 «Label in Name»),
               ellers treffer ikke talestyring knappen når noen sier det de ser. Derfor står den
               synlige teksten først, og resten som utdyping. */
            aria-label={L('Se video · 0:47 – om hvordan Arvklart fungerer, uten lyd',
              'Watch video · 0:47 – about how Arvklart works, without sound')}>
            <span className="film__ik" aria-hidden="true" />
            {L('Se video · 0:47', 'Watch video · 0:47')}
          </button>
        </div>
      </div>
      {/* Tekstalternativet til filmen (WCAG 1.2.1), lest av skjermlesere via aria-describedby */}
      <p id="film-tekst" className="visuelt-skjult">{L(
        'Filmen viser eksempelboet i Arvklart: en gjenstand legges inn med bilde, navn og kategori; familien får én felles oversikt over gjenstandene med verdianslag og hvem som ønsker hva; hver arving kan skrive hvorfor en gjenstand betyr noe; og til slutt velger administratoren hvem som skal ha den. Filmen er uten lyd.',
        'The film shows the example estate in Arvklart: an item is added with a photo, a name and a category; the family gets one shared overview of the items with estimated values and who wants what; each heir can write why an item matters to them; and finally the administrator chooses who should have it. The film has no sound.',
      )}</p>
      <FilmDialog open={!!film} onClose={() => setFilm(null)} src={film?.src} poster={film?.poster}
        label={L('Film om hvordan Arvklart fungerer, 47 sekunder, uten lyd', 'Film about how Arvklart works, 47 seconds, without sound')}
        describedBy="film-tekst" />
    </section>
  )
}
