import { useEffect, useRef } from 'react'
import { L } from '../lib/oversettelse/lang'

// FILMEN I EN DIALOG
// Brukes av forsiden (produktfilmen, src/nettsted/Signature.jsx) og «Slik fungerer det» (filmen på
// 1:15). <dialog> med showModal(): nettleseren fanger fokus, Escape lukker, og fokus går tilbake til
// knappen som åpnet den.
//
// INGEN VIDEOBYTES FØR NOEN TRYKKER: <video> settes først inn når dialogen åpnes, og tas ut igjen når
// den lukkes, så filmen stopper. Uten lyd, uten løkke; den starter fordi brukeren ba om det.
export default function FilmDialog({ open, onClose, src, poster, label, describedBy }) {
  const ref = useRef(null)
  const video = useRef(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      d.showModal()
      // nekter nettleseren autostart, står kontrollene der og brukeren kan trykke selv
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
          <video ref={video} src={src} poster={poster} controls playsInline preload="auto"
            aria-label={label} aria-describedby={describedBy} />
        )}
      </div>
    </dialog>
  )
}
