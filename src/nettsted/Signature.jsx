import { useState } from 'react'
import { L } from '../lib/oversettelse/lang'
import FilmDialog from './FilmDialog'
import { BRED_SKJERM, FORSIDEFILM, filmPaaSpraaket, velgFilm } from './filmer'

// PRODUKTFILMEN PÅ FORSIDEN
//
// Under heroen står stillbildet fra filmen, med knappen «Se video · 0:47» midt på. Knappen er ekte
// HTML og ligger ikke i bildet. Bildet og filmen følger språkvalget, i 16:9 på brede skjermer og 4:5
// på mobil (src/nettsted/filmer.js). Ingen videobytes lastes før noen trykker.
//
// Tekstalternativet: stillbildet har alt-tekst, og filmen peker med aria-describedby på en visuelt
// skjult beskrivelse. Den norske beskrivelsen er den samme som i de strukturerte dataene
// (videoJsonLd() i src/seo/pages.js); test/seo/seo.test.js krever det.
export default function Signature() {
  const [film, setFilm] = useState(null)
  const fil = filmPaaSpraaket(FORSIDEFILM)

  return (
    <section className="film-sone" data-tema="lys" aria-label={L('Film om eksempelboet', 'Film about the example estate')}>
      <div className="film-scene">
        <div className="film">
          <picture>
            <source media={BRED_SKJERM} srcSet={fil.plakat} width="1920" height="1080" />
            <img className="film__plakat" src={fil.mobilplakat} width="1080" height="1350" decoding="async"
              alt={L(
                'Stillbilde fra filmen: en gjenstand legges inn med bilde og kategori, familien får én felles oversikt, hver arving skriver hvorfor gjenstanden betyr noe, og administratoren velger hvem som skal ha den.',
                'Still from the film: an item is added with a photo and a category, the family gets one shared overview, each heir writes why the item matters, and the administrator chooses who should have it.',
              )} />
          </picture>
          <button type="button" className="film__knapp" onClick={() => setFilm(velgFilm(FORSIDEFILM))}
            /* Det tilgjengelige navnet må INNEHOLDE den synlige teksten (WCAG 2.5.3 «Label in Name»),
               ellers treffer ikke talestyring knappen når noen sier det de ser. Derfor står den
               synlige teksten først, og resten som utdyping. */
            aria-label={L('Se video · 0:47 – om hvordan Arvklart fungerer, med lyd',
              'Watch video · 0:47 – about how Arvklart works, with sound')}>
            <span className="film__ik" aria-hidden="true" />
            {L('Se video · 0:47', 'Watch video · 0:47')}
          </button>
        </div>
      </div>
      {/* Beskrivelsen av filmen, lest av skjermlesere via aria-describedby */}
      <p id="film-tekst" className="visuelt-skjult">{L(
        'Filmen viser eksempelboet i Arvklart: familien får én felles oversikt over gjenstandene og hvem som ønsker hva; en gjenstand legges inn med bilde, KI foreslår navn, kategori og beskrivelse, og brukeren ser over og lagrer; hver arving kan skrive hvorfor en gjenstand betyr noe; KI kan gi et veiledende verdianslag, som ikke er en takst; administratoren tildeler gjenstanden; og resultatet tas vare på i en protokoll som PDF. Filmen har norsk fortellerstemme og musikk.',
        'The film shows the example estate in Arvklart: the family gets one shared overview of the items and who wants what; an item is added with a photo, AI suggests a name, a category and a description, and the user reviews and saves; each heir can write why an item matters to them; AI can give an indicative value estimate, which is not a valuation; the administrator assigns the item; and the result is kept in a record as a PDF. The film has music and sound effects, but no narration: everything is said in text on the screen.',
      )}</p>
      <FilmDialog film={film} onClose={() => setFilm(null)}
        label={L('Film om hvordan Arvklart fungerer, 47 sekunder, med norsk fortellerstemme', 'Film about how Arvklart works, 47 seconds, with music and no narration')}
        describedBy="film-tekst" />
    </section>
  )
}
