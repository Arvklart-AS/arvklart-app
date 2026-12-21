// Bildene og fontene til de offentlige markedssidene (public/nettsted/, public/fonter/).
//  - Ingen personopplysninger i filene: EXIF/GPS, XMP, IPTC eller kommentarer. Fire av bildene er
//    portretter av ekte personer, og skjermbildene er tatt på noens maskin.
//  - Hvert bilde sidene bruker finnes, og hver fil som ligger der er i bruk (ingen død vekt).
//  - Hvert produktutsnitt har en synlig etikett («Skjermbilde fra demoen» / «… fra Arvklart»).
//    Det er redelighetskravet fra integrasjonspakken: bildene er statiske utsnitt, ikke levende
//    komponenter, og de oppdaterer seg ikke når produktet endrer seg.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { FORSIDEFILM, SLIK_FUNGERER_DET_FILM } from '../../src/nettsted/filmer.js'

const root = new URL('../../', import.meta.url)
const read = p => readFileSync(new URL(p, root), 'utf8')
const bytes = p => readFileSync(new URL(p, root))
const DIR = 'public/nettsted'

// Kildefilene som kan peke på et bilde
const KILDER = [
  ...readdirSync(new URL('src/nettsted/', root)).filter(f => f !== '_LESMEG.md').map(f => `src/nettsted/${f}`),
  'src/pages/offentlig/LandingPage.jsx', 'src/pages/offentlig/HowItWorksPage.jsx', 'src/pages/offentlig/AboutPage.jsx', 'src/pages/offentlig/ContactPage.jsx',
]
const kildetekst = KILDER.map(read).join('\n')
// _LESMEG.md beskriver mappen i repoet og publiseres ikke (byggesteget fjerner den, src/seo/vitePlugin.js)
const filer = readdirSync(new URL(`${DIR}/`, root)).filter(f => f !== '_LESMEG.md').sort()

// ── metadata i filene ──────────────────────────────────────────────────────────────────────────
// JPEG: APP1 (EXIF/XMP), APP13 (IPTC) og kommentarer kan inneholde sted, kamera og navn
function jpegMetadata(buf) {
  assert.equal(buf.readUInt16BE(0), 0xffd8, 'ikke JPEG')
  const found = []
  for (let i = 2; i < buf.length - 4;) {
    if (buf[i] !== 0xff) break
    const marker = buf[i + 1]
    if (marker === 0xda || marker === 0xd9) break // bildedata starter
    const len = buf.readUInt16BE(i + 2)
    const id = buf.subarray(i + 4, i + 16).toString('latin1')
    if (marker === 0xe1) found.push(id.startsWith('Exif') ? 'EXIF' : id.startsWith('http://ns.adobe.com') ? 'XMP' : 'APP1')
    if (marker === 0xed) found.push('IPTC')
    if (marker === 0xfe) found.push('kommentar')
    i += 2 + len
  }
  return found
}

// WebP: RIFF-beholder med egne EXIF- og XMP-blokker
function webpMetadata(buf) {
  assert.equal(buf.subarray(0, 4).toString('latin1'), 'RIFF', 'ikke RIFF')
  assert.equal(buf.subarray(8, 12).toString('latin1'), 'WEBP', 'ikke WebP')
  const found = []
  for (let i = 12; i + 8 <= buf.length;) {
    const tag = buf.subarray(i, i + 4).toString('latin1')
    const size = buf.readUInt32LE(i + 4)
    if (tag === 'EXIF' || tag === 'XMP ') found.push(tag.trim())
    i += 8 + size + (size & 1)
  }
  return found
}

// PNG: eXIf og tekstblokker
function pngMetadata(buf) {
  assert.equal(buf.subarray(0, 8).toString('latin1'), '\x89PNG\r\n\x1a\n', 'ikke PNG')
  const found = []
  for (let i = 8; i + 8 <= buf.length;) {
    const len = buf.readUInt32BE(i)
    const tag = buf.subarray(i + 4, i + 8).toString('latin1')
    if (['eXIf', 'tEXt', 'iTXt', 'zTXt'].includes(tag)) found.push(tag)
    if (tag === 'IEND') break
    i += 12 + len
  }
  return found
}

// MP4: metadata ligger i «udta»- og «meta»-bokser. Filen leses som bokstruktur, ikke som rå bytes:
// et tekstsøk gjennom 14 MB komprimert video treffer boksnavn ved ren tilfeldighet. «mdat» (selve
// videodataene) åpnes aldri. Interessante bokser er sted (©xyz, loci, Apples location-nøkkel),
// kamera (©mak, ©mod), navn, forfatter og kommentarer (©nam, ©cmt, ©aut, ©swr), opptakstidspunkt
// (©day) og XMP (uuid-boks).
const MP4_BEHOLDERE = new Set(['moov', 'trak', 'udta', 'meta', 'ilst', 'mdia', 'minf', 'stbl', 'edts', 'moof', 'traf'])
const MP4_FOLSOMME = ['\u00a9xyz', '\u00a9mak', '\u00a9mod', '\u00a9nam', '\u00a9cmt', '\u00a9aut', '\u00a9swr', '\u00a9day',
  'loci', 'gps ', 'gpsa', 'XMP_', 'titl', 'auth', 'dscp', 'perf']
function mp4Metadata(buf) {
  assert.equal(buf.subarray(4, 8).toString('latin1'), 'ftyp', 'ikke MP4')
  const funnet = new Set()
  const gaa = (fra, til, dybde) => {
    if (dybde > 8) return
    for (let i = fra; i + 8 <= til;) {
      let size = buf.readUInt32BE(i)
      const type = buf.subarray(i + 4, i + 8).toString('latin1')
      let innhold = i + 8
      if (size === 1) { size = Number(buf.readBigUInt64BE(i + 8)); innhold = i + 16 }
      else if (size === 0) size = til - i
      if (size < 8 || i + size > til) break
      if (MP4_FOLSOMME.includes(type)) funnet.add(type)
      // «meta» er en FullBox: fire byte versjon og flagg før barna
      if (type === 'meta') gaa(innhold + 4, i + size, dybde + 1)
      else if (MP4_BEHOLDERE.has(type)) gaa(innhold, i + size, dybde + 1)
      // Apples stedsnøkkel ligger som tekst i «keys»-boksen
      else if (type === 'keys' && buf.subarray(innhold, i + size).toString('latin1').includes('com.apple.quicktime.location')) funnet.add('apple-location')
      else if (type === 'uuid' && buf.subarray(innhold, i + size).toString('latin1').includes('adobe:ns:meta')) funnet.add('XMP')
      i += size
    }
  }
  gaa(0, buf.length, 0)
  return [...funnet].sort()
}

test('nettstedets bilder har ingen EXIF, XMP, IPTC eller kommentarer', () => {
  assert.ok(filer.length >= 18, `fant bare ${filer.length} filer i ${DIR}`)
  for (const f of filer) {
    const buf = bytes(`${DIR}/${f}`)
    const meta = f.endsWith('.jpg') || f.endsWith('.jpeg') ? jpegMetadata(buf)
      : f.endsWith('.webp') ? webpMetadata(buf)
        : f.endsWith('.png') ? pngMetadata(buf)
          : f.endsWith('.mp4') ? mp4Metadata(buf)
            : null
    assert.ok(meta !== null, `${f}: ukjent filtype – legg til en kontroll før den publiseres`)
    assert.deepEqual(meta, [], `${f} inneholder ${meta.join(', ')}`)
  }
})

test('kontrollen finner sted og kamera i en MP4 som har det', () => {
  const boks = (type, data) => {
    const d = Buffer.from(data, 'latin1')
    const b = Buffer.alloc(8 + d.length)
    b.writeUInt32BE(8 + d.length, 0); b.write(type, 4, 'latin1'); d.copy(b, 8)
    return b
  }
  const udta = Buffer.concat([boks('\u00a9xyz', '+59.9-010.7/'), boks('\u00a9mod', 'iPhone 15 Pro')])
  const med = Buffer.concat([
    boks('ftyp', 'isom'),
    boks('moov', Buffer.concat([boks('udta', udta)]).toString('latin1')),
  ])
  assert.deepEqual(mp4Metadata(med), ['\u00a9mod', '\u00a9xyz'])
  // Rå videodata skal aldri gi treff, selv om bytene tilfeldigvis staver et boksnavn
  const stoy = Buffer.concat([boks('ftyp', 'isom'), boks('mdat', '\u00a9cmt noe GPS tull \u00a9xyz')])
  assert.deepEqual(mp4Metadata(stoy), [])
  assert.throws(() => mp4Metadata(Buffer.alloc(16)), /ikke MP4/)
})

test('kontrollen finner metadata i et bilde som har det', () => {
  // minimal JPEG med en EXIF-blokk
  const exif = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10]), Buffer.from('Exif\0\0'), Buffer.alloc(8),
    Buffer.from([0xff, 0xda]),
  ])
  assert.deepEqual(jpegMetadata(exif), ['EXIF'])
})

test('hvert bilde sidene bruker finnes, og hver fil er i bruk', () => {
  // filnavnene står enten i src= eller i en liste (portrettene i LandingPage/AboutPage)
  const brukt = new Set([...kildetekst.matchAll(/['"\/]([\w.-]+\.(?:webp|jpg|png|mp4))['"]/g)].map(m => m[1]))
  // logo-maske.png brukes som CSS-maske, ikke som <img>
  const maske = read('src/nettsted/site.css').match(/--logo:url\(\/nettsted\/([\w.-]+)\)/)
  assert.ok(maske, 'logoen hentes ikke fra /nettsted/ i site.css')
  brukt.add(maske[1])
  for (const f of brukt) assert.ok(filer.includes(f), `${f} brukes, men ligger ikke i ${DIR}`)
  for (const f of filer) assert.ok(brukt.has(f), `${f} ligger i ${DIR}, men brukes ikke`)
})

test('filmene: hver film har egne filer på norsk og engelsk, og riktig format på PC og mobil', () => {
  const webpMaal = f => {
    const b = bytes(`public${f}`)
    assert.equal(b.subarray(12, 16).toString('latin1'), 'VP8 ', `${f}: ukjent WebP-variant`)
    return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]
  }
  const alle = []
  for (const film of [FORSIDEFILM, SLIK_FUNGERER_DET_FILM]) {
    for (const sp of ['no', 'en']) {
      const f = film[sp]
      for (const fil of Object.values(f)) assert.match(fil, new RegExp(`-${sp}[-.]`), `${fil} ligger under «${sp}»`)
      assert.deepEqual(webpMaal(f.plakat), [1920, 1080])
      assert.deepEqual(webpMaal(f.mobilplakat), [1080, 1350])
      alle.push(...Object.values(f))
    }
  }
  assert.equal(new Set(alle).size, 16, 'samme fil er brukt to steder')
  // Filmene har lyd: ingen tekst på sidene skal si noe annet
  assert.doesNotMatch(kildetekst, /uten lyd|without sound|has no sound/i)
})

test('skrifttypene: bare Bodoni Moda selvhostes, og lisensen ligger ved', () => {
  const fonter = readdirSync(new URL('public/fonter/', root)).sort()
  assert.ok(fonter.includes('OFL-bodoni-moda.txt'), 'lisensteksten (SIL OFL 1.1) mangler')
  const css = read('src/nettsted/site.css')
  for (const f of fonter.filter(f => f.endsWith('.woff2'))) assert.ok(css.includes(`/fonter/${f}`), `${f} brukes ikke`)
  // En lokal @font-face med familienavnet «Karla» ville overstyrt appens vekter 300/500/600
  assert.doesNotMatch(css, /@font-face\{[^}]*font-family:'Karla'[^}]*\}/s, 'Karla skal ikke selvhostes her, se docs/ny-offentlig-nettside.md')
})

test('hver tegnede produktvisning har en tekst og er merket «Fra demoen»', () => {
  // Produktvisningene er tegnet i sidens stil etter demoen (designdemo v4), ikke skjermbilder.
  // Hver av dem har role="img" med en tekst som sier hva den viser, og figurene har den synlige
  // merkingen «Fra demoen». Stillbildet til filmen på forsiden (Signature.jsx) har alt-tekst, men
  // ingen synlig merking: knappen midt på bildet sier at det er en video.
  const how = read('src/pages/offentlig/HowItWorksPage.jsx')
  const land = read('src/pages/offentlig/LandingPage.jsx')
  assert.match(how, /<div className="mk" role="img" aria-label=\{alt\}>/)
  assert.match(how, /<span className="fig__over">\{L\('Fra demoen', 'From the demo'\)\}<\/span>/)
  assert.match(land, /<div className="tlf" role="img" aria-label=\{L\(/)
  assert.match(land, /<span className="fig__over">\{L\('Fra demoen', 'From the demo'\)\}<\/span>/)
  assert.match(read('src/nettsted/Signature.jsx'), /<img className="film__plakat"[^>]*\salt=\{L\(/)
  // Hver figur på «Slik fungerer det» har både alt og bildetekst på begge språk
  for (const m of how.matchAll(/\{\s*k: '(\w+)'[\s\S]*?alt: L\(([\s\S]*?)\),\s*cap: L\(([\s\S]*?)\),\s*\}/g)) {
    assert.ok(m[2].split("', '").length === 2 || m[2].includes("',\n"), `${m[1]}: alt-teksten mangler engelsk`)
  }
})

// ── Selskapsopplysninger og produktpåstander ────────────────────────────────────────────────────

test('behandlingsansvarlig: personvernerklæringen og bunnteksten oppgir det samme', () => {
  const company = read('src/pages/offentlig/PrivacyPage.jsx').match(/const COMPANY = \{ name: '([^']*)', orgnr: '([^']*)' \}/)
  assert.ok(company, 'fant ikke COMPANY i PrivacyPage.jsx')
  const [, navn, orgnr] = company
  assert.equal(navn, 'Arvklart AS', 'behandlingsansvarlig mangler eller er endret')
  assert.equal(orgnr, '938 816 085')
  // Bunnteksten bruker harde mellomrom i tallet
  const foot = read('src/nettsted/SiteLayout.jsx')
  assert.ok(foot.includes('Arvklart AS'), 'bunnteksten mangler selskapsnavnet')
  assert.ok(foot.includes(orgnr.replace(/ /g, '&nbsp;')), `bunnteksten mangler org.nr. ${orgnr}`)
})

// Formuleringer som ikke stemte med produktkoden, og som ikke skal krype inn igjen.
// Se docs/ny-offentlig-nettside.md for hva koden faktisk gjør.
const SIDER = ['src/pages/offentlig/LandingPage.jsx', 'src/pages/offentlig/HowItWorksPage.jsx', 'src/pages/offentlig/AboutPage.jsx',
  'src/pages/offentlig/ContactPage.jsx', 'src/nettsted/Signature.jsx', 'src/nettsted/Faq.jsx']

test('produktpåstander: ingen av de uriktige formuleringene står igjen', () => {
  const tekst = SIDER.map(read).join('\n')
  for (const [feil, hvorfor] of [
    [/hvor mange runder, avtaler dere selv/i, 'antall runder følger av gjenstandene, ikke av en avtale'],
    [/hva bare én vil ha/i, 'det finnes ingen «bare én»-fane i galleriet'],
    [/hva ingen har svart på ennå/i, '«Ingen ønsker ennå» samler også ubesvarte; det finnes ingen egen fane'],
    [/Alle kan foreslå en verdi/i, 'verdiforslag går bare som «Uenig» på et eksisterende KI-anslag'],
    [/Deltakere kan foreslå sin egen verdi/i, 'samme: forutsetter et KI-anslag'],
    [/Ingen frist i løsningen/i, 'familien kan selv sette datoer på oppgaver; Arvklart setter ingen'],
  ]) assert.doesNotMatch(tekst, feil, `${feil} — ${hvorfor}`)
})

test('produktpåstander: de rettede formuleringene står der, på begge språk', () => {
  const how = read('src/pages/offentlig/HowItWorksPage.jsx')
  // Vekslende runder: administrator setter rekkefølgen, og rundene snur
  assert.match(how, /Administrator setter rekkefølgen/)
  assert.match(how, /The administrator sets the order/)
  // Filtrene er de som finnes i EstatePage.jsx
  assert.match(how, /dine egne svar, på hva flere har sagt ja til/)
  assert.match(how, /Filteret samler både det alle har sagt nei takk til, og det ingen har rukket å svare på/)
  // Verdiforslag forutsetter et KI-anslag (vote_item_value), og står slik på begge språk
  assert.match(how, /Er anslaget satt, kan hver deltaker si seg enig eller foreslå et annet beløp/)
  assert.match(how, /Once an estimate is set, each participant can agree with it or suggest a different figure/)
  // Fordelingsverdien settes av administrator (set_agreed_values)
  assert.match(how, /Fordelingsverdien, som fordelingen regnes ut fra, settes av den som administrerer boet/)
})

test('alle fire sidene er oversatt: ingen av dem mangler L()', () => {
  for (const f of SIDER) {
    const s = read(f)
    assert.match(s, /\bL\(/, `${f}: ingen oversettelser`)
    assert.ok((s.match(/\bL\(/g) || []).length > 5, `${f}: mistenkelig få oversettelser`)
  }
  // Rotelementet merkes med gjeldende språk, så engelsk innhold ikke står under lang="nb"
  assert.match(read('src/nettsted/SiteLayout.jsx'), /lang=\{isEn\(\) \? 'en' : 'nb'\}/)
})

test('ordskiftet går i rolig tempo, én runde, og kan stanses (WCAG 2.2.2)', () => {
  const rot = read('src/nettsted/Rotator.jsx')
  const css = read('src/nettsted/site.css')
  const tempo = +rot.match(/const TEMPO = (\d+)/)[1]
  assert.ok(tempo >= 2500 && tempo <= 4000, `hvert uttrykk står i ${tempo} ms`)
  // Uttrykkene finnes på begge språk, og ingen er lengre enn det skriftstørrelsen på mobil er regnet ut fra
  const ord = [...rot.match(/const ORD = \(\) => \[([\s\S]*?)\n\]/)[1].matchAll(/L\('([^']+)', (?:'([^']+)'|"([^"]+)")\)/g)].map(m => [m[1], m[2] || m[3]])
  assert.ok(ord.length >= 6, `${ord.length} uttrykk`)
  for (const o of ord.flat()) assert.ok(o.length <= 'pappas platesamling'.length, `«${o}» er for langt`)
  // Runden varer i mer enn fem sekunder, så knappen som stanser den, må stå på forsiden
  assert.match(read('src/pages/offentlig/LandingPage.jsx'), /<OrdskiftKnapp gaar=\{gaar\} veksle=\{veksle\} \/>/)
  assert.match(rot, /if \(neste === 0\) setGaar\(false\)/)
  assert.match(rot, /prefers-reduced-motion: reduce/)
  // Ingen annen bevegelse på forsiden som går av seg selv
  assert.doesNotMatch(css, /animation:[^;}]*infinite/)
})

test('portrettene på «Om oss» finnes i full oppløsning, og største bredde stemmer med filen', () => {
  const om = read('src/pages/offentlig/AboutPage.jsx')
  const filer = [...om.matchAll(/\['\/nettsted\/(t-[a-z]+)-(\d+)\.webp', (\d+)\]/g)]
  assert.equal(new Set(filer.map(m => m[1])).size, 4)
  for (const [, navn, iNavnet, bredde] of filer) assert.equal(iNavnet, bredde, navn)
  for (const navn of new Set(filer.map(m => m[1]))) {
    const storst = Math.max(...filer.filter(m => m[1] === navn).map(m => +m[3]))
    assert.ok(storst >= 900, `${navn}: største bilde er bare ${storst} px bredt`)
  }
})

test('color-mix har statisk fallback, og margene settes uttrykkelig', () => {
  const css = read('src/nettsted/site.css')
  // Hver color-mix-deklarasjon skal ha en fast verdi for samme variabel rett foran.
  // --skall, --skallkant og --skallmork hørte til enhetsgruppen (.rigg) i signaturen, som er
  // erstattet av produktfilmen. De finnes ikke lenger, så de står ikke her.
  for (const v of ['--ordfarge']) {
    const faste = new RegExp(`${v}:#[0-9A-Fa-f]{6};`)
    assert.match(css, faste, `${v} mangler fallback uten color-mix()`)
  }
  assert.match(css, /\.ak dl,\.ak dt,\.ak dd,\.ak figure/, 'margene settes ikke uttrykkelig')
})
