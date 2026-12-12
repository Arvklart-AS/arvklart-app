// Det lyse uttrykket i den innloggede appen (app-designet fra 11.12.2026): lys lin og skoggrønn silke, blekk til
// tekst og teak til overlinjene. Komponentene og stegsidene bruker klassene i appCss.js; resten av sidene har
// fargene i inline style.
//
// Denne filen er liten med vilje: App.jsx bruker den, og den havner da i hovedfilen som også lastes på de
// offentlige sidene. CSS-en for sidene ligger i appCss.js, som lastes med toppfeltet.

export const C = {
  lin: '#ECF0E2',       // bakgrunn
  hvit: '#F7F6EF',      // kort og flater
  felt: '#FBFAF6',      // skjemafelt og innfelte bokser
  flateHoy: '#EEF0E5',  // bokser i kort, menyer og bildebakgrunn
  silke: '#E2EACD',     // bilde mangler, merkelapper
  skog: '#24392A',      // fylte knapper og det som er valgt
  smaragd: '#2F573E',   // «ferdig», aksent og fokusring (6,9:1 mot lin)
  blekk: '#2A1D14',     // tekst
  dempet: '#4F463A',    // sekundærtekst (8:1 mot lin)
  teak: '#654527',      // overlinjene og «venter på deg»
  rust: '#9A3B2E',      // sletting og feil
  lys: '#F4F2EB',       // tekst på mørk flate
  kant: 'rgba(42, 29, 20, 0.16)',  // hårstreker, bare pynt
  linje: 'rgba(42, 29, 20, 0.55)', // feltkanter (3:1)
}

// Sidene som også vises for utloggede, har sitt eget lyse oppsett med produktpaletten (papir #F5F2EB): forsiden,
// veiviseren, personvern, kontakt, guidene, invitasjonen, nytt passord og founder. Resten er appen (.app-lys).
export const isLightAppPath = pathname =>
  pathname === '/' || /^\/(veiviser|personvern|kontakt|guider|join|nytt-passord|founder|home|slik-fungerer-det|om-oss)(\/|$)/.test(pathname) ||
  /^\/estate\/[^/]+\/guide\/?$/.test(pathname)

// Markedssidene har sin egen header med menyen øverst (SiteLayout.jsx), også for innloggede. TopBar vises ikke der.
export const hasSiteHeader = pathname => /^\/(slik-fungerer-det|om-oss|kontakt)?\/?$/.test(pathname)

// Grunnen for appen: Bodoni Moda fra /fonter (som src/nettsted/site.css), silkebakgrunnen, blekk som tekst,
// fokusring i smaragd og rullemarg under det faste toppfeltet. Resten står i appCss.js.
export const appBaseCss = `
@font-face{font-family:'Bodoni Moda';font-style:normal;font-weight:400 700;font-display:swap;src:url('/fonter/bodoni-moda-400-latin.woff2') format('woff2');unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2122,U+2212}
.app-lys{min-height:100vh;color:#2A1D14;color-scheme:light;font-optical-sizing:none;background:radial-gradient(46% 38% at 18% 42%,rgba(250,249,243,.95),rgba(250,249,243,0)) 0 0/100% 1500px repeat-y,radial-gradient(40% 34% at 86% 58%,rgba(210,222,186,.75),rgba(210,222,186,0)) 0 520px/100% 1800px repeat-y,radial-gradient(160% 70% at 120% 50%,rgba(255,255,255,0) 54%,rgba(255,255,255,.5) 60%,rgba(255,255,255,0) 67%) 0 0/100% 2300px repeat-y,#ECF0E2}
html:has(.app-shell){scroll-padding-top:72px}
.app-lys :focus-visible{outline-color:#2F573E}
.app-lys input::placeholder,.app-lys textarea::placeholder{color:rgba(79,70,58,.8)}
`
