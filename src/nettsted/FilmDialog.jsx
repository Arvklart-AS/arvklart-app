import { useEffect, useRef } from 'react'
import { L } from '../lib/oversettelse/lang'

// FILMEN I EN DIALOG
// Brukes av forsiden (src/nettsted/Signature.jsx) og «Slik fungerer det». <dialog> med showModal():
// nettleseren fanger fokus, Escape lukker, og fokus går tilbake til knappen som åpnet den.
//
// `film` er { src, poster } fra velgFilm() i filmer.js, eller null når dialogen er lukket.
//
// INGEN VIDEOBYTES FØR NOEN TRYKKER: <video> settes først inn når dialogen åpnes, og tas ut igjen når
// den lukkes, så filmen og lyden stopper. Filmene har lyd, så de spilles aldri av seg selv: de starter
// fordi brukeren trykket, har kontroller, og går ikke i løkke.
export default function FilmDialog({ film, onClose, label, describedBy }) {
  const ref = useRef(null)
  const video = useRef(null)
  const open = !!film

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // nekter nettleseren å starte, står kontrollene der og brukeren kan trykke selv
      video.current?.play().catch(() => {})
    }
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog ref={ref} className="filmdialog" aria-label={label} onClose={onClose}
      // Et trykk utenfor filmen (på bakgrunnen) lukker, som i designet
      onClick={e => { if (e.target === ref.current) onClose() }}>
      <div className="filmdialog__in">
        <button type="button" className="filmdialog__lukk" onClick={onClose}
          aria-label={L('Lukk filmen', 'Close the film')}>×</button>
        {open && (
          <video ref={video} src={film.src} poster={film.poster} controls playsInline preload="auto"
            aria-label={label} aria-describedby={describedBy} />
        )}
      </div>
    </dialog>
  )
}
