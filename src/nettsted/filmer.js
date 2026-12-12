import { isEn } from '../lib/oversettelse/lang.js'

// FILMENE PÅ MARKEDSSIDENE
// Hver film finnes på norsk (fortellerstemme og musikk) og engelsk (musikk og lydeffekter, ingen
// fortellerstemme), i 16:9 og i 4:5 for mobil, med et stillbilde til hver.
//
// Filnavnene står i sin helhet, ikke satt sammen av biter: test/seo/nettsted.test.js leser
// kildefilene og krever at hver fil i public/nettsted/ er i bruk, og den leter etter hele
// filnavn i anførselstegn. En mal som `forsidefilm-${sp}.mp4` ville gjort filene «ubrukte».
export const FORSIDEFILM = {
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

export const SLIK_FUNGERER_DET_FILM = {
  no: {
    pc: '/nettsted/slik-fungerer-det-no.mp4',
    mobil: '/nettsted/slik-fungerer-det-no-mobil.mp4',
    plakat: '/nettsted/slik-fungerer-det-no-plakat.webp',
    mobilplakat: '/nettsted/slik-fungerer-det-no-mobil-plakat.webp',
  },
  en: {
    pc: '/nettsted/slik-fungerer-det-en.mp4',
    mobil: '/nettsted/slik-fungerer-det-en-mobil.mp4',
    plakat: '/nettsted/slik-fungerer-det-en-plakat.webp',
    mobilplakat: '/nettsted/slik-fungerer-det-en-mobil-plakat.webp',
  },
}

// 16:9 fra 701 px, 4:5 på smalere skjermer
export const BRED_SKJERM = '(min-width: 701px)'

export const filmPaaSpraaket = film => (isEn() ? film.en : film.no)

// Kalles først når det trykkes: bredden kan ha endret seg siden siden ble lastet
export const velgFilm = film => {
  const f = filmPaaSpraaket(film)
  return window.matchMedia(BRED_SKJERM).matches ? { src: f.pc, poster: f.plakat } : { src: f.mobil, poster: f.mobilplakat }
}
