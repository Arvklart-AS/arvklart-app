// Bildet og beskrivelsen av en gjenstand slik gjenstandssiden og «Én og én» viser dem (klassene i appCss.js).
import { useLayoutEffect, useRef, useState } from 'react'
import { L } from '../../lib/oversettelse/lang'
import StoredImage from '../felles/StoredImage'

// Bildet av gjenstanden, eller en flate med «Uten bilde»
export function Pic({ item, src, alt = '', style }) {
  const url = src || item?.image_url
  return url
    ? <StoredImage className="a-pic" src={url} alt={alt} loading="lazy" style={style} fallback={<span className="a-nopic" />} />
    : <span className="a-nopic">{L('Uten bilde', 'No photo')}</span>
}

// Beskrivelsen og tilleggene fra familien («Kari: …»). Får ikke alt plass ved siden av bildet, kuttes teksten
// ved en hel linje, og «Vis mer» (eller et trykk på teksten) viser resten. Knappen vises bare når teksten er
// kuttet. En linje med onDelete får en lenke for å slette den (egne tillegg).
export function Desc({ lines, itemKey }) {
  const ref = useRef(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)
  const text = lines.map(l => `${l.who || ''}${l.text}`).join('\n')

  useLayoutEffect(() => {
    const c = ref.current
    if (!c) return
    const fit = () => {
      c.style.maxHeight = ''
      if (open) { setCut(false); return }
      const side = c.closest('.a-iside'), one = c.closest('.a-one')
      const pic = one?.querySelector('.a-ipic .a-pic, .a-ipic .a-nopic'), bot = side?.querySelector('.a-ibot')
      const narrow = window.matchMedia('(max-width:700px)').matches
      const full = c.closest('.a-enfull')
      let avail
      if (full && narrow) { const over = full.scrollHeight - full.clientHeight; avail = over > 0 ? c.scrollHeight - over : c.scrollHeight + 1 }
      else avail = narrow || !pic || !bot ? 180 : pic.offsetHeight - (c.getBoundingClientRect().top - side.getBoundingClientRect().top) - bot.offsetHeight
      if (c.scrollHeight <= avail) { setCut(false); return }
      // Kutt ved bunnen av siste hele linje som får plass
      const limit = Math.max(avail - 32, 45), top = c.getBoundingClientRect().top, r = document.createRange()
      let at = 0
      c.querySelectorAll('p').forEach(p => {
        r.selectNodeContents(p)
        Array.from(r.getClientRects()).forEach(q => { const b = q.bottom - top; if (b <= limit + 1 && b > at) at = b })
      })
      c.style.maxHeight = `${Math.ceil(at || limit)}px`
      setCut(true)
    }
    fit()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => fit()) : null
    const pic = c.closest('.a-one')?.querySelector('.a-ipic')
    if (ro && pic) ro.observe(pic)
    window.addEventListener('resize', fit)
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit) }
  }, [open, text, itemKey])

  return (
    <>
      <div ref={ref} className={`a-dclip${cut ? ' cut' : ''}${open ? ' open' : ''}`} onClick={() => { if (cut && !open) setOpen(true) }}>
        {lines.map(l => (
          <p key={l.key}>
            {l.who && <span className="a-dwho">{l.who}: </span>}{l.text}
            {l.onDelete && <> <button type="button" className="a-linkbtn a-dslett" aria-label={L('Slett tillegget ditt', 'Delete your note')}
              onClick={e => { e.stopPropagation(); l.onDelete() }}>{L('slett', 'delete')}</button></>}
          </p>
        ))}
      </div>
      {(cut || open) && (
        <button type="button" className="a-linkbtn a-dmorebtn" aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {open ? L('Vis mindre', 'Show less') : L('Vis mer', 'Show more')}
        </button>
      )}
    </>
  )
}

// Den lille knappen ved beskrivelsen og verdien («Legg til informasjon», «Foreslå en annen verdi»)
export function AddButton({ label, onClick }) {
  return (
    <button type="button" className="a-cbtn" aria-label={label} title={label} onClick={onClick}>
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
        <path d="M3 4h14v9H8l-4 3v-3H3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10 6.5v4M8 8.5h4" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    </button>
  )
}
