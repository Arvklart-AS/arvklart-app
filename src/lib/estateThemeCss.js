// CSS for oversikten i boet og gjenstandslisten (fargene står i estateTheme.js). Uttrykket følger den offentlige
// nettsiden (src/site/site.css, designdemo v4): lyse flater, Bodoni Moda på overskrifter, overlinjer med strek,
// pilleknapper, hårstreker og nummererte rader med pluss/minus. «Anbefalt nå» er den ene smaragdflaten, som heroen.
// Sidene bruker en <style>-blokk med klasser (prefiks «bo-») i stedet for bare inline style: hover, fokus,
// <details>-gruppene og mobiloppsettet krever CSS. Alt er avgrenset til .bo-flate, så ingenting lekker ut.
import { C } from './estateTheme.js'

const SERIF = `'Bodoni Moda', 'Times New Roman', serif`
const EASE = 'cubic-bezier(.22, .61, .36, 1)'
// Pil ned i nedtrekkslister (data-URI er tillatt av CSP-en: img-src data:)
const CHEVRON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M2 4l4 4 4-4' fill='none' stroke='%234F463A' stroke-width='1.6'/%3E%3C/svg%3E")`

export const boCss = `
/* Lange ord («fordelingskalkulatoren») deles i stedet for å kuttes, også med ekstra stor tekst på smal skjerm */
.bo-flate { color: ${C.blekk}; font-family: Karla, sans-serif; overflow-wrap: break-word; hyphens: auto; }
.bo-flate :focus-visible { outline: 3px solid ${C.jade}; outline-offset: 2px; }
.bo-flate h1, .bo-flate h2 { font-family: ${SERIF}; font-weight: 400; font-optical-sizing: none; letter-spacing: -0.015em; color: ${C.blekk}; text-wrap: balance; }
.bo-side { max-width: 52rem; margin: 0 auto; padding: 1.25rem 1rem 4rem; display: flex; flex-direction: column; gap: 1.5rem; }
.bo-side.bred { max-width: 72rem; gap: 1.25rem; }
.bo-dempet { color: ${C.dempet}; }
.bo-ingress { font-size: clamp(1.02rem, 0.95rem + 0.35vw, 1.2rem); line-height: 1.55; color: ${C.dempet}; max-width: 60ch; }
.bo-ord { color: ${C.ordfarge}; }
/* Overlinje: liten etikett med en strek foran, som på nettsiden */
.bo-overlinje { display: flex; align-items: center; gap: 0.9em; margin: 0; font-size: 0.75rem; font-weight: 600; line-height: 1.4; letter-spacing: 0.22em; text-transform: uppercase; color: ${C.messing}; }
.bo-overlinje::before { content: ''; flex: 0 0 24px; height: 1px; background: currentColor; opacity: 0.85; }

/* Lenker og knapper: tynn understrek og pilleknapper med et lite løft, som på nettsiden */
.bo-topplinje { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: -1rem; }
.bo-lenke { display: inline-flex; align-items: center; min-height: 44px; padding: 0; background: none; border: 0; color: ${C.dempet}; font: inherit; font-size: 0.9375rem; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 5px; text-decoration-color: rgba(79, 70, 58, 0.8); cursor: pointer; }
.bo-lenke:hover { color: ${C.blekk}; text-decoration-color: currentColor; }
.bo-knapp { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 48px; padding: 0 1.7em; border-radius: 999px; border: 1.5px solid ${C.smaragd}; background: transparent; color: ${C.smaragd}; font: inherit; font-size: 0.9375rem; font-weight: 600; text-decoration: none; white-space: nowrap; cursor: pointer; transition: background-color 0.2s ease, color 0.2s ease; }
.bo-knapp:hover { background: rgba(36, 57, 42, 0.07); }
.bo-knapp.stille { border-color: ${C.linje}; color: ${C.blekk}; }
.bo-knapp.stille:hover { border-color: ${C.jade}; }
.bo-knapp.fylt { background: ${C.smaragd}; color: ${C.lin}; }
.bo-knapp.fylt:hover { background: ${C.smaragdHover}; }
.bo-knapp.slett { background: ${C.rust}; border-color: ${C.rust}; color: ${C.lin}; }
.bo-knapp:disabled { opacity: 0.55; cursor: not-allowed; }

/* Oversikten */
.bo-hode { display: flex; flex-direction: column; gap: 1rem; }
.bo-hode h1 { font-size: clamp(1.75rem, 1.4rem + 1.2vw, 2.25rem); line-height: 1.1; letter-spacing: -0.02em; }
.bo-status { display: flex; align-items: center; gap: 0.875rem; flex-wrap: wrap; font-size: 0.9375rem; color: ${C.dempet}; font-variant-numeric: tabular-nums; }
.bo-spor { width: 11rem; max-width: 100%; height: 4px; border-radius: 2px; background: ${C.kant}; overflow: hidden; }
.bo-spor > span { display: block; height: 100%; background: ${C.jade}; }
.bo-melding { background: ${C.flate}; border: 1px solid ${C.linje}; border-radius: 10px; padding: 1rem 1.25rem; color: ${C.dempet}; font-size: 0.875rem; line-height: 1.5; }
/* «Anbefalt nå»: et varmt lys og stor overskrift, som toppen av nettsiden */
.bo-anbefalt { background: linear-gradient(160deg, #22402F 0%, #1B3527 55%, #152C20 100%); color: ${C.lin}; border-radius: 14px; padding: clamp(1.4rem, 1rem + 2vw, 2.4rem); display: flex; justify-content: space-between; align-items: center; gap: 1rem 1.5rem; flex-wrap: wrap; box-shadow: 0 24px 48px -36px rgba(16, 37, 26, 0.7); }
.bo-anbefalt h2 { color: ${C.lin}; }
.bo-anbefalt .bo-overlinje { color: #EDE4C9; }
.bo-anbefalt .bo-ord { color: #E5D8B2; }
.bo-anbefalt .bo-knapp.fylt { background: ${C.lin}; color: #152C20; border-color: ${C.lin}; }
.bo-anbefalt .bo-knapp.fylt:hover { background: #FFFFFF; }
.bo-anbefalt :focus-visible { outline-color: #EDE4C9; }
.bo-anbefalt .tekst { flex: 1 1 18rem; min-width: 0; display: flex; flex-direction: column; gap: 0.75rem; }
.bo-anbefalt h2 { font-size: clamp(1.6rem, 1.15rem + 1.8vw, 2.5rem); line-height: 1.1; }
.bo-anbefalt p { color: #E2DED2; line-height: 1.55; }
.bo-valgseksjon { display: flex; flex-direction: column; gap: 1rem; }
.bo-stor { font-family: Karla, sans-serif !important; font-size: 1.125rem; font-weight: 700; line-height: 1.3; letter-spacing: 0; }

/* «Hva vil du gjøre?»: nummererte rader med hårstreker og pluss/minus */
.bo-grupper { display: flex; flex-direction: column; margin-top: 0.75rem; border-top: 1px solid ${C.kant}; }
.bo-gruppe { border-bottom: 1px solid ${C.kant}; }
.bo-gruppe[open] { border-bottom-color: ${C.linje}; }
.bo-gruppe > summary { list-style: none; display: grid; grid-template-columns: 3rem minmax(0, 1fr) auto 1.25rem; align-items: center; gap: 0.875rem; padding: 1rem 0; cursor: pointer; }
.bo-gruppe > summary::-webkit-details-marker { display: none; }
.bo-nr { font-family: ${SERIF}; font-size: 1rem; color: ${C.dempet}; }
.bo-gruppe[open] .bo-nr { color: ${C.jade}; }
.bo-gruppe .tittel { display: block; font-family: Karla, sans-serif; font-size: 1.0625rem; font-weight: 700; line-height: 1.3; }
.bo-gruppe .beskrivelse { display: block; margin-top: 0.2rem; font-size: 0.9375rem; color: ${C.dempet}; }
.bo-hint { font-size: 0.8125rem; font-weight: 600; color: ${C.jade}; white-space: nowrap; }
.bo-pluss { position: relative; width: 1.1rem; height: 1.1rem; justify-self: end; }
.bo-pluss::before, .bo-pluss::after { content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: ${C.jade}; }
.bo-pluss::after { transform: rotate(90deg); transition: transform 0.24s ${EASE}; }
.bo-gruppe[open] .bo-pluss::after { transform: rotate(90deg) scaleX(0); }
.bo-valg { list-style: none; margin: 0; padding: 0 0 1.25rem 3rem; }
.bo-valg a { display: grid; grid-template-columns: minmax(0, 1fr) auto 1.125rem; align-items: center; gap: 0.875rem; padding: 0.95rem 0.75rem; border-top: 1px solid rgba(42, 29, 20, 0.09); color: ${C.blekk}; text-decoration: none; }
.bo-valg li:first-child a { border-top-color: transparent; }
.bo-valg a:hover { background: rgba(42, 29, 20, 0.04); border-radius: 6px; }
.bo-valg a:hover .navn { text-decoration: underline; text-underline-offset: 4px; }
.bo-valg .navn { display: block; font-weight: 600; font-size: 1.02rem; }
.bo-valg .forklaring { display: block; font-size: 0.9375rem; color: ${C.dempet}; }
.bo-valg .til { color: ${C.dempet}; }
.bo-tall { font-size: 0.8125rem; font-weight: 600; border-radius: 999px; padding: 0.0625rem 0.625rem; min-width: 1.75rem; text-align: center; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bo-tall.venter { background: ${C.jade}; color: ${C.lin}; }
.bo-tall.noytral { color: ${C.dempet}; border: 1px solid ${C.kant}; font-weight: 500; }

/* Gjenstandslisten */
.bo-listehode { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; }
.bo-listehode > div { display: flex; flex-direction: column; gap: 0.75rem; }
.bo-listehode h1 { font-size: clamp(1.75rem, 1.4rem + 1.2vw, 2.25rem); line-height: 1.1; letter-spacing: -0.02em; }
.bo-verktoy { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: 0.625rem; align-items: center; }
.bo-flate input[type="search"], .bo-flate select { width: 100%; min-width: 0; min-height: 48px; padding: 0.625rem 0.875rem; border-radius: 8px; border: 1px solid ${C.linje}; background-color: ${C.flate}; color: ${C.blekk}; font: inherit; font-size: 1rem; }
.bo-flate select { appearance: none; -webkit-appearance: none; padding-right: 2.5rem; background-image: ${CHEVRON}; background-repeat: no-repeat; background-position: right 0.875rem center; background-size: 0.75rem; }
.bo-flate input::placeholder { color: rgba(79, 70, 58, 0.8); }
.bo-flate option { background: ${C.flate}; color: ${C.blekk}; }
.bo-bryter { display: inline-flex; justify-self: start; border: 1px solid ${C.linje}; border-radius: 999px; padding: 3px; gap: 2px; }
.bo-bryter button { min-height: 40px; padding: 0 0.875rem; border: 0; border-radius: 999px; background: none; color: ${C.dempet}; font: inherit; font-size: 0.875rem; cursor: pointer; }
/* Valgt visning: salvie flate med smaragd tekst og halvfet skrift (ikke bare farge) */
.bo-bryter button[aria-pressed="true"] { background: #E3EAD6; color: #1B3527; font-weight: 700; box-shadow: inset 0 0 0 1px rgba(36, 57, 42, 0.35); }
.bo-seksjon { display: flex; flex-direction: column; gap: 0.75rem; }
/* Mellomtitlene («Mine ønsker», «Andre gjenstander») som overlinjer */
.bo-flate .bo-seksjon > h2 { display: flex; align-items: center; gap: 0.9em; font-family: Karla, sans-serif; font-size: 0.75rem; font-weight: 600; letter-spacing: 0.22em; text-transform: uppercase; color: ${C.messing}; }
.bo-flate .bo-seksjon > h2::before { content: ''; flex: 0 0 44px; height: 1px; background: currentColor; opacity: 0.85; }
.bo-rutenett { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 14rem), 1fr)); gap: 1rem; }
.bo-kort { position: relative; display: flex; flex-direction: column; min-width: 0; background: ${C.flate}; border: 1px solid ${C.kant}; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 2px rgba(16, 37, 26, 0.05); }
.bo-kort.mitt { border: 2px solid ${C.jade}; }
.bo-kort > a { display: flex; flex-direction: column; flex: 1; color: inherit; text-decoration: none; }
.bo-kort > a:hover .navn { text-decoration: underline; text-underline-offset: 4px; }
.bo-bilde { position: relative; aspect-ratio: 4 / 3; max-width: 100%; background: ${C.flateHoy}; display: grid; place-items: center; overflow: hidden; }
/* Bildet legges oppå boksen (absolute), så høyden følger 4:3-boksen og ikke bildet. Uten dette ble stående bilder
   like høye som de er brede, og bunnen ble kuttet; nå vises hele gjenstanden */
.bo-bilde img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.bo-plassholder { display: flex; flex-direction: column; align-items: center; gap: 0.25rem; color: ${C.dempet}; font-size: 0.8125rem; padding: 0 0.5rem; text-align: center; }
.bo-plassholder .emoji { font-size: 2.5rem; line-height: 1; }
.bo-merke { position: absolute; left: 0.5rem; top: 0.5rem; font-size: 0.75rem; font-weight: 600; padding: 0.125rem 0.625rem; border-radius: 999px; }
.bo-merke.tildelt { background: ${C.jade}; color: ${C.lin}; }
.bo-merke.flere { background: ${C.jord}; color: ${C.blekk}; box-shadow: inset 0 0 0 1px ${C.linje}; }
.bo-merke.disponert { background: ${C.side}; color: ${C.blekk}; box-shadow: inset 0 0 0 1px ${C.linje}; }
.bo-kort .tekst { display: flex; flex-direction: column; gap: 0.25rem; padding: 0.75rem 0.875rem 0.875rem; }
/* Navnet på gjenstanden i Bodoni, som navnene på nettsiden */
/* Navnet på kortet i sans: kort er arbeidsflate, ikke overskrift */
.bo-kort .navn { font-family: Karla, sans-serif; font-size: 1rem; font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; }
.bo-kort .verdi, .bo-kort .hvem { font-size: 0.875rem; color: ${C.dempet}; font-variant-numeric: tabular-nums; }
.bo-kort .hvem.ingen { font-style: italic; }
.bo-kort .begrunnelse { padding: 0.5rem 0.875rem 0.875rem; border-top: 1px solid ${C.kant}; }
/* «Slett» er dempet til den pekes på eller får fokus, så den ikke tar oppmerksomheten fra gjenstandene */
.bo-slett { position: absolute; right: 0.5rem; top: 0.5rem; z-index: 2; min-height: 36px; padding: 0 0.875rem; border: 0; border-radius: 999px; background: rgba(252, 252, 249, 0.94); color: ${C.dempet}; box-shadow: inset 0 0 0 1px ${C.kant}; font: inherit; font-size: 0.8125rem; font-weight: 600; cursor: pointer; }
.bo-slett:hover, .bo-slett:focus-visible { background: ${C.rust}; color: ${C.lin}; }
.bo-tom { display: flex; flex-direction: column; align-items: center; gap: 1rem; padding: 4rem 1rem; text-align: center; color: ${C.dempet}; }
.bo-panel { background: ${C.flate}; border: 1px solid ${C.kant}; border-radius: 12px; padding: 1.5rem; display: flex; flex-direction: column; gap: 1rem; }
.bo-panel h2 { font-family: Karla, sans-serif; font-size: 1.125rem; font-weight: 700; letter-spacing: 0; }
.bo-analyse { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: 1rem; }
.bo-stolper { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.625rem; }
.bo-stolper li { display: grid; grid-template-columns: minmax(0, 9rem) minmax(0, 1fr) 2rem; gap: 0.75rem; align-items: center; font-size: 0.875rem; }
.bo-stolper .navn { line-height: 1.3; }
.bo-stolper .stolpe { height: 0.75rem; border-radius: 3px; background: ${C.kant}; overflow: hidden; }
.bo-stolper .stolpe span { display: block; height: 100%; background: ${C.jade}; }
.bo-stolper .antall { text-align: right; color: ${C.dempet}; font-variant-numeric: tabular-nums; }
.bo-stabel { display: flex; height: 0.875rem; border-radius: 4px; overflow: hidden; gap: 2px; background: ${C.kant}; }
.bo-tegnforklaring { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 0.375rem 1.25rem; font-size: 0.875rem; color: ${C.dempet}; font-variant-numeric: tabular-nums; }
.bo-tegnforklaring i { display: inline-block; width: 0.625rem; height: 0.625rem; border-radius: 2px; margin-right: 0.375rem; }

/* ===== Dashbordet (oversikten). Funksjonelt: sans på alt unntatt bonavnet, kompakt, kort med diskret kant. ===== */
.bo-side.dash { max-width: 68rem; gap: 1.25rem; }
.dash-hode { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem 2rem; flex-wrap: wrap; }
.dash-navn { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; flex: 1 1 22rem; }
.dash-navn h1 { font-size: clamp(1.75rem, 1.4rem + 1.2vw, 2.25rem); line-height: 1.1; letter-spacing: -0.02em; }
.dash-ingress { color: ${C.dempet}; font-size: 0.9375rem; line-height: 1.5; max-width: 60ch; }
.dash-tall { display: grid; grid-template-columns: repeat(4, auto); gap: 0 0.5rem; margin: 0; background: ${C.flate}; border: 1px solid ${C.kant}; border-radius: 12px; overflow: hidden; }
.dash-tall > div { padding: 0.6rem 1rem; border-left: 1px solid ${C.kant}; }
.dash-tall > div:first-child { border-left: 0; }
.dash-tall dt { font-size: 0.8125rem; color: ${C.dempet}; margin: 0; }
.dash-tall dd { margin: 0.1rem 0 0; font-size: 1.25rem; font-weight: 700; color: ${C.blekk}; font-variant-numeric: tabular-nums; }
.dash-tall dd .av { font-size: 0.875rem; font-weight: 500; color: ${C.dempet}; }
.dash-tall dd.rolle { font-size: 1rem; padding-top: 0.2rem; }
/* Neste steg: én stripe i smaragd, ikke et stort kort */
.dash-neste { display: flex; align-items: center; justify-content: space-between; gap: 0.75rem 1.5rem; flex-wrap: wrap; background: ${C.smaragd}; color: ${C.lin}; border-radius: 12px; padding: 0.9rem 1.1rem 0.9rem 1.25rem; }
.dash-neste .tekst { flex: 1 1 20rem; min-width: 0; display: flex; flex-direction: column; gap: 0.15rem; }
.dash-neste__lab { margin: 0; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: #E3EAD6; }
.bo-flate .dash-neste h2 { font-family: Karla, sans-serif; font-size: 1.125rem; font-weight: 700; line-height: 1.3; letter-spacing: 0; color: ${C.lin}; }
.dash-neste p { margin: 0; color: #E2DED2; font-size: 0.9375rem; line-height: 1.45; }
.dash-neste .bo-ord { color: #E5D8B2; }
.dash-neste .bo-knapp.fylt { background: ${C.lin}; color: ${C.smaragd}; border-color: ${C.lin}; }
.dash-neste .bo-knapp.fylt:hover { background: #FFFFFF; }
.dash-neste :focus-visible { outline-color: #EDE4C9; }
/* Fremdriften: fem kort på rad på PC, en liste på mobil. Status = symbol + tekst. */
.dash-seksjonshode { display: flex; align-items: baseline; justify-content: space-between; gap: 0.25rem 1rem; flex-wrap: wrap; margin-bottom: 0.625rem; }
.bo-flate .dash-seksjonshode h2 { font-family: Karla, sans-serif; font-size: 1.125rem; font-weight: 700; letter-spacing: 0; }
.dash-seksjonshode p { margin: 0; font-size: 0.875rem; color: ${C.dempet}; }
.dash-steg { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 0.625rem; }
.dash-kort { hyphens: manual; height: 100%; display: flex; flex-direction: column; gap: 0.4rem; padding: 0.85rem 0.9rem 0.95rem; background: ${C.flate}; border: 1px solid ${C.kant}; border-radius: 12px; color: inherit; text-decoration: none; box-shadow: 0 1px 2px rgba(16, 37, 26, 0.04); }
.dash-kort:hover { border-color: ${C.linje}; }
.dash-kort:hover .tittel { text-decoration: underline; text-underline-offset: 3px; }
.dash-kort .topp { display: flex; align-items: center; gap: 0.5rem; }
.dash-kort .nr { display: inline-grid; place-items: center; flex: none; width: 1.5rem; height: 1.5rem; border-radius: 50%; background: #E3EAD6; color: ${C.smaragd}; font-size: 0.8125rem; font-weight: 700; }
.dash-kort .tittel { font-size: 0.9375rem; font-weight: 700; line-height: 1.25; }
.dash-kort .detalj { font-size: 0.875rem; line-height: 1.4; color: ${C.dempet}; }
.dash-kort .din { font-size: 0.875rem; font-weight: 700; color: ${C.rust}; }
.dash-kort .din.ok { color: ${C.jade}; }
.dash-status { display: inline-flex; align-items: center; gap: 0.35rem; align-self: flex-start; padding: 0.1rem 0.55rem 0.1rem 0.4rem; border-radius: 999px; font-size: 0.8125rem; font-weight: 700; }
.dash-status.s-ferdig { background: #E3EAD6; color: #1B3527; }
.dash-status.s-pagar { background: #F3E7D3; color: #6E4A2A; }
.dash-status.s-lopende { background: #EEF1E6; color: ${C.smaragd}; }
.dash-status.s-ikke { background: transparent; color: ${C.dempet}; box-shadow: inset 0 0 0 1px ${C.kant}; }
@media (max-width: 68rem) { .dash-steg { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 40rem) {
  .dash-tall { grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
  .dash-tall > div:nth-child(3) { border-left: 0; }
  .dash-tall > div:nth-child(n+3) { border-top: 1px solid ${C.kant}; }
  .dash-steg { grid-template-columns: 1fr; gap: 0.5rem; }
  /* Status under tittelen (ikke ved siden av), så lange titler ikke kuttes med stor tekst */
  .dash-kort .tittel { min-width: 0; overflow-wrap: anywhere; }
}
/* Fra 1100 px står navigasjonen i sidemenyen (EstateNav) */
@media (min-width: 1100px) { .dash-mobilmeny { display: none; } }

@media (max-width: 45rem) {
  .bo-verktoy { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .bo-verktoy > :first-child { grid-column: 1 / -1; }
  .bo-verktoy .bo-bryter { grid-column: 1 / -1; justify-self: start; }
}
/* Smal mobil: én nedtrekksliste per linje, så antallet i «Vis» («Alle gjenstander (8)») ikke kuttes */
@media (max-width: 30rem) {
  .bo-verktoy { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 40rem) {
  .bo-side { padding-top: 1rem; gap: 1.5rem; }
  .bo-anbefalt .bo-knapp { flex: 1 1 100%; }
  .bo-gruppe > summary { grid-template-columns: 2.25rem minmax(0, 1fr) 1.25rem; gap: 0.25rem 0.75rem; padding: 1.2rem 0; }
  .bo-gruppe > summary > .bo-nr { grid-column: 1; grid-row: 1 / span 2; align-self: start; padding-top: 0.35rem; }
  .bo-gruppe > summary > :nth-child(2) { grid-column: 2; grid-row: 1; }
  .bo-gruppe > summary .bo-hint { grid-column: 2; grid-row: 2; white-space: normal; }
  .bo-gruppe > summary .bo-pluss { grid-column: 3; grid-row: 1 / span 2; }
  .bo-valg { padding-left: 0; }
}
@media (max-width: 37.5rem) {
  .bo-rutenett { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.625rem; }
  .bo-kort .tekst { padding: 0.625rem; }
  .bo-kort .begrunnelse { padding: 0.5rem 0.625rem 0.625rem; }
  .bo-stolper li { grid-template-columns: minmax(0, 6rem) minmax(0, 1fr) 1.75rem; }
}
@media (prefers-reduced-motion: reduce) {
  .bo-knapp, .bo-pluss::after { transition: none; }
}
`
