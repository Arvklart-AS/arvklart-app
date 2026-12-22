import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { supabase, getComments } from '../../../lib/supabase'
import { useEstateData } from '../../../hooks/useEstateData'
import { refreshEstateStatus } from '../../../hooks/useEstateStatus'
import { getStatusBreakdown, getUndecided, decidingMembers } from '../../../lib/bo/estateProgress'
import { ITEM_FILTERS, filterByKey, filterItems, filterCounts } from '../../../lib/bo/itemFilters'
import { answerOf, setAnswer } from '../../../lib/bo/answers'
import { myProxyAnswer } from '../../../lib/bo/heirResponses'
import { addInterestClearingPass, setInterestReason } from '../../../lib/bo/decisions'
import { readReasonDraft, writeReasonDraft, clearReasonDraft } from '../../../lib/bo/reasonDraft'
import { itemValue } from '../../../lib/fordeling/distribution'
import { recipientOf } from '../../../lib/fordeling/recipients'
import { bequestText, inPlay, isBequeathed, isOutOfPlay } from '../../../lib/fordeling/bequest'
import { hasClaim, isNotEstate } from '../../../lib/fordeling/ownership'
import { formatNOK, parseNOK } from '../../../lib/oversettelse/format'
import { removeImages, itemImageUrls } from '../../../lib/bilder/images'
import { categoryLabel } from '../../../lib/bo/categories'
import { L } from '../../../lib/oversettelse/lang'
import { Modal } from '../../../components/felles/UI'
import { StepTop, PageHead, Ini, names } from '../../../components/felles/Steps'
import ReasonEditor from '../../../components/fordeling/ReasonEditor'
import { ItemHead } from '../../../components/felles/ItemThumb'
import { Pic, Desc } from '../../../components/gjenstand/ItemText'

// Steg 2, gjenstandene i boet (app-designet fra 11.12.2026). Fanene «Venter på deg», «Alle» og «Mine ønsker»,
// tre visninger (rutenett, liste og «Én og én»), «Velg flere» for å svare på mange om gangen, og «Analyse».
// Utvalget står i adressen (?vis=…&kategori=…&sok=…&visning=…), så gjenstandssiden kan gå tilbake hit med
// samme utvalg (state.back). Uten vis vises «Venter på deg».
//
// Svaret («Vil ha» / «Nei takk») vises med en gang (overrides) og lagres med setAnswer (src/lib/bo/answers.js);
// når dataene fra databasen viser det samme, slippes den lokale verdien.
const MODES = [
  { key: 'rutenett', label: () => L('Rutenett', 'Grid'), icon: <><rect x="1.5" y="1.5" width="5" height="5" /><rect x="9.5" y="1.5" width="5" height="5" /><rect x="1.5" y="9.5" width="5" height="5" /><rect x="9.5" y="9.5" width="5" height="5" /></> },
  { key: 'liste', label: () => L('Liste', 'List'), icon: <><rect x="1.5" y="2" width="3.5" height="3.5" /><rect x="1.5" y="10.5" width="3.5" height="3.5" /><path d="M7.5 3.75h7M7.5 12.25h7" /></> },
  { key: 'en', label: () => L('Én og én', 'One by one'), icon: <><rect x="2.5" y="1.5" width="11" height="9" /><path d="M5 13.5h6" /></> },
]
const TABS = ['venter', 'alle', 'mine']
const BATCH = 5 // samtidige kall når mange svar lagres på én gang

export default function EstateItemsPage({ session, onToast, isDemo }) {
  const { id } = useParams()
  const location = useLocation()
  const userId = session.user.id
  const { loading, estate, items, categories, myRole, extras, reload } = useEstateData(id, userId, { withProgress: true })
  const [params, setParams] = useSearchParams()
  const [overrides, setOverrides] = useState({}) // item_id -> 'ja' | 'nei' | null, til databasen viser det samme
  const [sel, setSel] = useState(null)            // «Velg flere»: valgte id-er, eller null
  const [selMsg, setSelMsg] = useState(null)      // { n, kind, prev } etter at mange er besvart (for «Angre»)
  const [busy, setBusy] = useState(false)
  const [idx, setIdx] = useState(0)               // «Én og én»: plassen i utvalget
  const [askWhy, setAskWhy] = useState(null)      // «Én og én»: gjenstanden du nettopp sa «Vil ha» til
  const [kept, setKept] = useState([])            // «Én og én»: det du har svart på her, til visningen lukkes
  const bodyRef = useRef(null)
  const [confirmItem, setConfirmItem] = useState(null)
  const [deleting, setDeleting] = useState(false)
  // Søk, filtre og «Analyse» ligger bak «Søk og filtrer» på mobil. Åpent fra start når adressen har et utvalg
  // fanene ikke viser, så det synes hvorfor listen er kortere.
  const [showFilters, setShowFilters] = useState(() => params.has('sok') || params.has('kategori') || (params.has('vis') && !TABS.includes(filterByKey(params.get('vis')).key)))
  const scrollKey = `bo_gjenstander_scroll_${id}`
  const ready = !loading && !!extras

  // Tilbake fra en gjenstand: samme sted i listen
  useEffect(() => {
    if (!ready) return
    let saved = null
    try { saved = sessionStorage.getItem(scrollKey); sessionStorage.removeItem(scrollKey) } catch { /* privat modus */ }
    if (saved) setTimeout(() => window.scrollTo({ top: parseInt(saved, 10), behavior: 'instant' }), 50)
  }, [ready])

  // Svar som databasen nå viser, trenger ikke lenger den lokale verdien
  const passes = extras?.passes || []
  useEffect(() => {
    setOverrides(o => {
      const left = Object.entries(o).filter(([itemId, a]) => {
        const item = items.find(i => i.id === itemId)
        return item && answerOf(item, userId, passes) !== a
      })
      return left.length === Object.keys(o).length ? o : Object.fromEntries(left)
    })
  }, [items, extras])

  // Utvalget fra adressen. Ukjente verdier (f.eks. en slettet kategori) gir alle.
  const vis = params.has('vis') ? filterByKey(params.get('vis')).key : 'venter'
  const category = categories.some(c => c.id === params.get('kategori')) ? params.get('kategori') : 'alle'
  const query = params.get('sok') || ''
  const visning = params.get('visning')
  const mode = ['liste', 'en', 'analyse'].includes(visning) ? visning : 'rutenett'
  useEffect(() => { setIdx(0); setAskWhy(null); setSelMsg(null); setKept([]) }, [vis, category, query, mode])

  // «Én og én» på større skjermer: rull bare så langt at hele gjenstanden, med knappene og «Forrige/Neste», synes.
  // På mobil fyller den skjermen (a-enfull), og da trengs det ikke.
  useEffect(() => {
    const el = bodyRef.current
    if (!el || !el.classList.contains('a-enfull') || window.matchMedia('(max-width:600px)').matches) return
    el.scrollIntoView({ block: 'nearest' })
  }, [mode, idx, askWhy, loading, !!extras])

  if (loading || (!extras && estate)) return <Message>{L('Laster…', 'Loading…')}</Message>
  if (!estate) return <Message>{L('Fant ikke boet. Det kan være slettet, eller du er ikke medlem.', 'Estate not found. It may have been deleted, or you are not a member.')}</Message>

  const setParam = (key, value, standard) => setParams(prev => {
    const next = new URLSearchParams(prev)
    if (!value || value === standard) next.delete(key); else next.set(key, value)
    return next
  }, { replace: true })
  const setVis = key => setParam('vis', key, 'venter')
  const setMode = key => { setParam('visning', key, 'rutenett'); if (key === 'en' || key === 'analyse') setSel(null) }

  // Svarene slik brukeren ser dem: databasen, med det som nettopp er trykket på
  const mineIds = new Set()
  const effItems = items.map(i => {
    if (!(i.id in overrides)) return i
    const others = (i.interests || []).filter(x => x.user_id !== userId)
    const mine = i.interests?.find(x => x.user_id === userId) || { user_id: userId, item_id: i.id, reason: null }
    mineIds.add(i.id)
    return { ...i, interests: overrides[i.id] === 'ja' ? [...others, mine] : others }
  })
  const effPasses = [
    ...passes.filter(p => !(p.user_id === userId && mineIds.has(p.item_id))),
    ...Object.entries(overrides).filter(([, a]) => a === 'nei').map(([item_id]) => ({ item_id, user_id: userId })),
  ]
  const answerFor = item => answerOf(item, userId, effPasses)
  const counts = filterCounts(effItems, userId, effPasses)
  const baseList = filterItems(effItems, { vis, category, query }, userId, effPasses)
  // «Én og én»: det du svarer på, blir stående til du lukker visningen (også i «Venter på deg»), så «← Forrige»
  // og «Endre svar» virker. Svaret kan alltid endres; manglende svar regnes aldri som «nei takk».
  const list = mode === 'en' && kept.length
    ? filterItems(effItems, { vis: 'alle', category, query }, userId, effPasses).filter(i => kept.includes(i.id) || baseList.includes(i))
    : baseList
  const narrowed = category !== 'alle' || query.trim() !== ''
  const filterCount = (query.trim() ? 1 : 0) + (category !== 'alle' ? 1 : 0) + (TABS.includes(vis) ? 0 : 1)
  const isAdmin = myRole === 'admin'
  const members = extras?.members || []
  const heirs = extras?.heirs || []
  // Fornavn er nok i kortene og listene (som i designet); hele navnet står i title på initialene
  const fullName = uid => members.find(m => m.user_id === uid)?.profiles?.display_name || L('Ukjent', 'Unknown')
  const nameOf = uid => uid === userId ? L('Du', 'You') : fullName(uid).trim().split(/\s+/)[0]
  const indexOf = uid => Math.max(0, members.findIndex(m => m.user_id === uid))

  // Gjenstandssiden går tilbake hit, med samme utvalg (ItemDetailPage leser state.back)
  const back = location.pathname + location.search
  const rememberScroll = () => { try { sessionStorage.setItem(scrollKey, String(window.scrollY)) } catch { /* privat modus */ } }
  const itemLink = item => ({ to: `/estate/${id}/item/${item.id}`, state: { back }, onClick: rememberScroll })
  // Den som la inn gjenstanden kan slette den bare før den er tildelt (håndheves også i databasen)
  const canDelete = item => !isDemo && !isBequeathed(item) && !hasClaim(item) && (isAdmin || (item.added_by === userId && !item.assigned_to && item.status !== 'assigned'))
  const changed = () => { reload(); refreshEstateStatus(id) }

  const answer = async (item, kind) => {
    const cur = answerFor(item)
    if (kind === cur || isOutOfPlay(item)) return false
    setOverrides(o => ({ ...o, [item.id]: kind }))
    // Ønsket fjernes: en påbegynt begrunnelse på det går også
    if (kind !== 'ja') clearReasonDraft(userId, item.id)
    const { error } = await setAnswer(item.id, userId, kind, cur, myProxyAnswer(item, passes, userId)?.heir_id)
    if (error) {
      setOverrides(o => { const n = { ...o }; delete n[item.id]; return n })
      onToast(L('Kunne ikke lagre svaret. Prøv igjen.', 'Could not save your answer. Please try again.'), 'error')
      return false
    }
    changed()
    return true
  }

  // Mange svar på én gang. prev: svaret (og begrunnelsen) før, så «Angre» kan legge alt tilbake.
  const answerMany = async (targets, kind) => {
    const todo = targets.filter(i => inPlay(i) && answerFor(i) !== kind)
    const prev = Object.fromEntries(targets.map(i => [i.id, { answer: answerFor(i), reason: i.interests?.find(x => x.user_id === userId)?.reason || null }]))
    setBusy(true)
    setOverrides(o => ({ ...o, ...Object.fromEntries(todo.map(i => [i.id, kind])) }))
    const failed = []
    for (let n = 0; n < todo.length; n += BATCH) {
      await Promise.all(todo.slice(n, n + BATCH).map(async i => {
        const { error } = await setAnswer(i.id, userId, kind, prev[i.id].answer, myProxyAnswer(i, passes, userId)?.heir_id)
        if (error) failed.push(i.id)
      }))
    }
    setBusy(false)
    if (failed.length) {
      setOverrides(o => { const x = { ...o }; failed.forEach(f => delete x[f]); return x })
      onToast(L(`${failed.length} av svarene ble ikke lagret. Prøv igjen.`, `${failed.length} of the answers were not saved. Please try again.`), 'error')
    }
    changed()
    return { n: targets.length, kind, prev }
  }

  const undoMany = async () => {
    if (!selMsg || busy) return
    const { prev, kind } = selMsg
    setBusy(true)
    const entries = Object.entries(prev).filter(([, p]) => p.answer !== kind)
    setOverrides(o => ({ ...o, ...Object.fromEntries(entries.map(([itemId, p]) => [itemId, p.answer])) }))
    let failed = 0
    for (let n = 0; n < entries.length; n += BATCH) {
      await Promise.all(entries.slice(n, n + BATCH).map(async ([itemId, p]) => {
        // Et ønske legges tilbake med begrunnelsen det hadde
        const { error } = p.answer === 'ja' ? await addInterestClearingPass(itemId, userId, p.reason || '') : await setAnswer(itemId, userId, p.answer, kind)
        if (error) failed++
      }))
    }
    setBusy(false)
    setSelMsg(null)
    if (failed) onToast(L('Noen av svarene kunne ikke settes tilbake. Prøv igjen.', 'Some answers could not be restored. Please try again.'), 'error')
    else onToast(L('Svarene er satt tilbake', 'The answers have been restored'))
    changed()
  }

  const confirmDelete = async () => {
    if (!confirmItem || deleting) return
    setDeleting(true)
    const { data, error } = await supabase.from('items').delete().eq('id', confirmItem.id).select('id')
    setDeleting(false)
    if (error || !data?.length) { onToast(L('Kunne ikke slette gjenstanden. Bare admin og den som la den inn kan slette den.', 'Could not delete the item. Only an admin and the person who added it can delete it.'), 'error'); return }
    await removeImages(itemImageUrls(confirmItem))
    onToast(L('Gjenstand slettet', 'Item deleted'))
    setConfirmItem(null)
    changed()
  }

  const tabLabel = key => ({ venter: L('Venter på deg', 'Waiting for you'), alle: L('Alle', 'All'), mine: L('Mine ønsker', 'My wishes') })[key]
  const answerable = list.filter(inPlay)
  const selOn = sel !== null
  const selected = selOn ? sel.filter(x => answerable.some(i => i.id === x)) : []
  // «Én og én» forbi den siste i «Venter på deg», og alt er besvart: ferdig (ikke i fullskjerm)
  const enDone = mode === 'en' && !askWhy && idx >= list.length && vis === 'venter' && !narrowed && !baseList.length
  const enfull = mode === 'en' && !selOn && !enDone && (list.length > 0 || !!askWhy)

  // Det som står i hvert kort og hver rad
  const valText = item => {
    const v = itemValue(item)
    if (v !== null) return formatNOK(v)
    const est = parseNOK(item.estimated_value)
    return est ? `${L('ca.', 'approx.')} ${formatNOK(est)}` : L('Ikke vurdert', 'Not valued')
  }
  const wantsText = item => {
    const w = item.interests || []
    if (!w.length) return L('Ingen ennå', 'No one yet')
    const list = [...w.filter(x => x.user_id === userId), ...w.filter(x => x.user_id !== userId)].map(x => nameOf(x.user_id))
    return L(`${names(list)} vil ha`, `${names(list)} ${list.length === 1 && list[0] !== 'You' ? 'wants' : 'want'} it`)
  }
  // Tildelt, testamentert eller omstridt: ingen svar å gi
  const assignedText = item => {
    if (isBequeathed(item)) return bequestText(item, heirs)
    if (hasClaim(item)) return isNotEstate(item) ? L('Hører ikke til boet', 'Not part of the estate') : L('På vent: noen gjør krav på den', 'On hold: someone claims it')
    const r = recipientOf(item, heirs)
    return r ? L(`Tildelt ${r.name}`, `Assigned to ${r.name}`) : L('Tildelt', 'Assigned')
  }
  const reasonOf = item => item.interests?.find(x => x.user_id === userId)?.reason || null
  const pic = item => <Pic item={item} />
  const del = item => canDelete(item) && (
    <button type="button" className="a-linkbtn a-rust" onClick={() => setConfirmItem(item)} aria-label={L(`Slett «${item.title}»`, `Delete «${item.title}»`)}>{L('Slett', 'Delete')}</button>
  )

  const cardAnswer = item => {
    const a = answerFor(item)
    if (isOutOfPlay(item)) return <div className="a-done"><b>{assignedText(item)}</b>{del(item)}</div>
    if (!a) return (
      <>
        <div className="a-qa">
          <button type="button" className="a-ghost" onClick={() => answer(item, 'nei')} aria-label={L(`Nei takk til «${item.title}»`, `No thanks to «${item.title}»`)}>{L('Nei takk', 'No thanks')}</button>
          <button type="button" className="a-btn" onClick={() => answer(item, 'ja')} aria-label={L(`Vil ha «${item.title}»`, `Want «${item.title}»`)}>{L('Vil ha', 'Want')}</button>
        </div>
        {del(item)}
      </>
    )
    return (
      <>
        <div className="a-done">
          {a === 'ja' ? <b>{L('Vil ha ✓', 'Want ✓')}</b> : <b className="a-nei">{L('Nei takk', 'No thanks')}</b>}
          <span>
            {del(item)}{' '}
            <button type="button" className="a-linkbtn" onClick={() => answer(item, null)} aria-label={L(`Endre svaret på «${item.title}»`, `Change your answer to «${item.title}»`)}>{L('Endre', 'Change')}</button>
          </span>
        </div>
        {/* Begrunnelsen legges til på kortet, uten å åpne gjenstanden */}
        {a === 'ja' && (vis === 'mine' || !reasonOf(item)) && (
          <ReasonEditor key={item.id} itemId={item.id} itemTitle={item.title} userId={userId} savedReason={reasonOf(item)}
            compact onToast={onToast} onSaved={changed} />
        )}
      </>
    )
  }

  const rowAnswer = item => {
    const a = answerFor(item)
    if (isOutOfPlay(item)) return <div className="a-ans"><span className="a-val">{assignedText(item)}</span>{del(item)}</div>
    if (!a) return (
      <div className="a-ans">
        {del(item)}
        <button type="button" className="a-ghost" onClick={() => answer(item, 'nei')} aria-label={L(`Nei takk til «${item.title}»`, `No thanks to «${item.title}»`)}>{L('Nei takk', 'No thanks')}</button>
        <button type="button" className="a-btn" onClick={() => answer(item, 'ja')} aria-label={L(`Vil ha «${item.title}»`, `Want «${item.title}»`)}>{L('Vil ha', 'Want')}</button>
      </div>
    )
    return (
      <div className="a-ans">
        <span className="a-val" style={{ color: a === 'ja' ? '#24392A' : '#4F463A' }}>{a === 'ja' ? L('Vil ha', 'Want') : L('Nei takk', 'No thanks')}</span>
        {a === 'ja' && !reasonOf(item) && <Link className="a-whyl" {...itemLink(item)}>{L('+ Si hvorfor', '+ Say why')}</Link>}
        {del(item)}
        <button type="button" className="a-linkbtn" onClick={() => answer(item, null)} aria-label={L(`Endre svaret på «${item.title}»`, `Change your answer to «${item.title}»`)}>{L('Endre', 'Change')}</button>
      </div>
    )
  }

  const body = () => {
    if (mode === 'analyse') return items.length ? <Analytics items={effItems} categories={categories} /> : empty()

    if (selOn) {
      if (!answerable.length) return <p className="a-empty">{L('Ingen gjenstander å svare på i dette utvalget.', 'No items to answer in this selection.')}</p>
      const chk = itemId => <span className="a-pchk" aria-hidden="true">{selected.includes(itemId) ? '✓' : ''}</span>
      const toggle = itemId => setSel(s => s.includes(itemId) ? s.filter(x => x !== itemId) : [...s, itemId])
      return mode === 'liste'
        ? <div className="a-liste">{answerable.map(item => (
            <button key={item.id} type="button" className="a-row a-pick" aria-pressed={selected.includes(item.id)} onClick={() => toggle(item.id)}>
              {chk(item.id)}{pic(item)}
              <span><b className="a-nm">{item.title}</b><span className="a-sub" style={{ display: 'block' }}>{catText(item)} · {valText(item)}</span></span>
            </button>
          ))}</div>
        : <div className="a-grid">{answerable.map(item => (
            <button key={item.id} type="button" className="a-card a-pick" aria-pressed={selected.includes(item.id)} onClick={() => toggle(item.id)}>
              <span className="a-pw">{pic(item)}{chk(item.id)}</span>
              <b className="a-nm">{item.title}</b>
              <span className="a-vv">{valText(item)}</span>
            </button>
          ))}</div>
    }

    if (mode === 'en' && askWhy) return (
      <AskWhy item={askWhy} userId={userId} onToast={onToast} label={enLabel()}
        onClose={() => setMode('rutenett')}
        onDone={() => { setAskWhy(null); setIdx(i => i + 1); changed() }} />
    )

    if (!list.length) {
      if (!items.length) return empty()
      if (vis === 'venter' && !narrowed) return finished()
      return (
        <div className="a-empty">
          <p>
            {query.trim() ? L(`Ingen gjenstander passer «${query.trim()}».`, `No items match «${query.trim()}».`)
              : vis === 'mine' ? L('Du har ikke ønsket noe ennå.', 'You have not wished for anything yet.')
              : L('Ingen gjenstander i dette utvalget.', 'No items in this selection.')}
          </p>
          <div className="a-acts" style={{ marginTop: '12px' }}>
            {query.trim() && <button type="button" className="a-ghost a-sm" onClick={() => setParam('sok', '', '')}>{L('Tøm søket', 'Clear the search')}</button>}
            {!query.trim() && (narrowed || vis !== 'alle') && <button type="button" className="a-ghost a-sm" onClick={() => setParams({ vis: 'alle' }, { replace: true })}>{L('Vis alle gjenstander', 'Show all items')}</button>}
          </div>
        </div>
      )
    }

    if (mode === 'liste') return (
      <div className="a-liste">{list.map(item => (
        <div key={item.id} className="a-row">
          <Link {...itemLink(item)} tabIndex={-1} aria-hidden="true">{pic(item)}</Link>
          <div><Link className="a-nm" {...itemLink(item)}>{item.title}</Link><p className="a-sub">{catText(item)} · {valText(item)}</p></div>
          <p className="a-wa">{wantsText(item)}</p>
          {rowAnswer(item)}
        </div>
      ))}</div>
    )

    if (mode === 'en') {
      if (enDone) return finished()
      const i = Math.min(Math.max(idx, 0), list.length - 1)
      const item = list[i]
      return (
        <OneByOne key={item.id} item={item} index={i} total={list.length} label={enLabel()} answer={answerFor(item)}
          userId={userId} nameOf={nameOf} fullName={fullName} indexOf={indexOf} valText={valText} assigned={isOutOfPlay(item) ? assignedText(item) : null}
          link={itemLink(item)}
          onClose={() => setMode('rutenett')}
          onStep={d => setIdx(i + d)}
          onAnswer={async kind => {
            // Står i utvalget før svaret lagres, så neste gjenstand ikke blinker forbi
            setKept(k => (k.includes(item.id) ? k : [...k, item.id]))
            const ok = await answer(item, kind)
            if (!ok) return
            if (kind === 'ja') setAskWhy(item)
            else setIdx(i + 1)
          }}
          onUndo={() => answer(item, null)} />
      )
    }

    return (
      <div className="a-grid">{list.map(item => (
        <div key={item.id} className="a-card">
          <Link className="a-im" {...itemLink(item)} tabIndex={-1} aria-hidden="true">{pic(item)}</Link>
          <Link className="a-nm" {...itemLink(item)}>{item.title}</Link>
          <p>{valText(item)}</p>
          <p className="a-w">{wantsText(item)}</p>
          <div className="a-ca">{cardAnswer(item)}</div>
        </div>
      ))}</div>
    )
  }

  const enLabel = () => tabLabel(vis) || filterByKey(vis).label()

  // «Venter på deg» er tom: du har tatt stilling til alt
  function finished() {
    const undecided = getUndecided(effItems, members, effPasses, heirs)
    const allDone = undecided.length === 0
    const open = effItems.filter(inPlay).length
    const deciding = decidingMembers(members, heirs)
    return (
      <section className="a-fin" aria-labelledby="ferdig-tittel">
        <p className="a-lab a-okl">✓ <span>{L('Du har tatt stilling til alt', 'You have answered everything')}</span></p>
        <h2 id="ferdig-tittel">{allDone ? L('Alle har svart. Dere kan gå videre til fordelingen.', 'Everyone has answered. You can move on to the distribution.') : L('Bra jobbet. Nå venter vi på de andre.', 'Well done. Now we wait for the others.')}</h2>
        <p className="a-muted">{allDone
          ? L('I neste steg fordeler dere det flere ønsker, og bestemmer hva som skjer med det ingen vil ha.', 'In the next step you distribute what several people want, and decide what happens to what no one wants.')
          : L('Fordelingen starter når alle har svart. Du kan fortsatt endre svarene dine.', 'The distribution starts when everyone has answered. You can still change your answers.')}</p>
        <div className="a-acts">
          <Link className="a-btn" to={`/estate/${id}/conflicts`}>{L('Gå til Fordel →', 'Go to Distribute →')}</Link>
          <button type="button" className="a-ghost" onClick={() => setVis('mine')}>{L(`Se mine ønsker (${counts.mine})`, `See my wishes (${counts.mine})`)}</button>
          {mode === 'en' && list.length > 0 && <button type="button" className="a-linkbtn" onClick={() => setIdx(list.length - 1)}>{L('← Forrige gjenstand', '← Previous item')}</button>}
        </div>
        {!allDone && (
          <div style={{ marginTop: '8px' }} aria-label={L('Hvem som har svart', 'Who has answered')} role="group">
            {deciding.map(m => {
              const left = undecided.find(u => u.member.user_id === m.user_id)?.items.length || 0
              return (
                <div key={m.user_id} className="a-wr">
                  <span>{nameOf(m.user_id)}</span>
                  {left ? <span className="a-wl">{L(`${open - left} av ${open}`, `${open - left} of ${open}`)}</span> : <span className="a-wd">{L('✓ Ferdig', '✓ Done')}</span>}
                  <span />
                </div>
              )
            })}
          </div>
        )}
      </section>
    )
  }

  function empty() {
    return (
      <div className="a-empty">
        <p>{L('Ingen gjenstander ennå.', 'No items yet.')}</p>
        {!isDemo && <div className="a-acts" style={{ marginTop: '12px' }}><Link className="a-btn" to={`/estate/${id}/legg-til`}>{L('Legg til første gjenstand', 'Add the first item')}</Link></div>}
      </div>
    )
  }

  const catText = item => item.categories ? categoryLabel(item.categories.label) : L('Uten kategori', 'No category')

  return (
    <div className="a-side">
      <StepTop estateId={id} userId={userId} isDemo={isDemo} step={2} />
      <PageHead eye={L('Steg 2', 'Step 2')} title={L('Gjenstander', 'Items')}
        intro={L('Alle kan legge inn gjenstander med bilde. Trykk «Vil ha» eller «Nei takk» på hver gjenstand. Vil du ha noe, kan du skrive hvorfor.',
          'Everyone can add items with a photo. Tap «Want» or «No thanks» on each item. If you want something, you can say why.')}>
        {isDemo
          ? <Link to={`/estate/${id}/add`} className="a-ghost">{L('Prøv AI-verdivurdering', 'Try AI valuation')}</Link>
          : <Link to={`/estate/${id}/legg-til`} className="a-ghost">{L('+ Legg til gjenstander', '+ Add items')}</Link>}
      </PageHead>

      <section aria-label={L('Gjenstandene', 'The items')}>
        {items.length > 0 && <>
          <div className="a-tools">
            <div className="a-tabs">
              {TABS.map(key => (
                <button key={key} type="button" className="a-tab" aria-pressed={vis === key && mode !== 'analyse'} onClick={() => { setVis(key); if (mode === 'analyse') setMode('rutenett') }}>
                  {tabLabel(key)} ({counts[key]})
                </button>
              ))}
            </div>
            <div className="a-right">
              {mode !== 'analyse' && (list.length > 0 || selOn) && (
                <button type="button" className="a-ghost a-selbtn" aria-pressed={selOn}
                  onClick={() => { setSelMsg(null); if (selOn) setSel(null); else { setSel([]); if (mode === 'en') setMode('rutenett') } }}>
                  {L('Velg flere', 'Select several')}
                </button>
              )}
              <div className="a-modes" role="group" aria-label={L('Visning', 'View')}>
                {MODES.map(m => (
                  <button key={m.key} type="button" className="a-mode" aria-pressed={mode === m.key} aria-label={m.label()} title={m.label()} onClick={() => setMode(m.key)}>
                    <svg viewBox="0 0 16 16" aria-hidden="true">{m.icon}</svg>
                  </button>
                ))}
              </div>
              {/* Bare på mobil (appCss.js); ellers står søket og filtrene alltid under */}
              {mode !== 'analyse' && (
                <button type="button" className="a-ghost a-selbtn a-filtbtn" aria-expanded={showFilters} aria-controls="a-filtre" onClick={() => setShowFilters(!showFilters)}>
                  {L('Søk og filtrer', 'Search and filter')}{filterCount > 0 && ` (${filterCount})`}
                </button>
              )}
            </div>
          </div>

          <div id="a-filtre" className={showFilters || mode === 'analyse' ? 'a-filt on' : 'a-filt'} role="search">
            {mode !== 'analyse' && <>
              <input type="search" className="a-sok" value={query} onChange={e => setParam('sok', e.target.value, '')}
                aria-label={L('Søk i boet', 'Search the estate')} placeholder={L('Søk etter gjenstand…', 'Search for an item…')} />
              <select value={vis} onChange={e => setVis(e.target.value)} aria-label={L('Vis', 'Show')}>
                {ITEM_FILTERS.map(f => <option key={f.key} value={f.key}>{f.label()} ({counts[f.key]})</option>)}
              </select>
              {categories.length > 0 && (
                <select value={category} onChange={e => setParam('kategori', e.target.value, 'alle')} aria-label={L('Kategori', 'Category')}>
                  <option value="alle">{L('Alle kategorier', 'All categories')}</option>
                  {categories.map(c => <option key={c.id} value={c.id}>{c.emoji} {categoryLabel(c.label)}</option>)}
                </select>
              )}
            </>}
            <button type="button" className="a-ghost a-sm a-anab" aria-pressed={mode === 'analyse'} onClick={() => setMode(mode === 'analyse' ? 'rutenett' : 'analyse')}>{L('Analyse', 'Analytics')}</button>
            <p className="a-count" role="status">
              {mode === 'analyse' ? L(`${items.length} ${items.length === 1 ? 'gjenstand' : 'gjenstander'} i ${estate.name}`, `${items.length} ${items.length === 1 ? 'item' : 'items'} in ${estate.name}`)
                : L(`Viser ${list.length} av ${items.length} gjenstander`, `Showing ${list.length} of ${items.length} items`)}
            </p>
          </div>
        </>}

        {selOn && (
          <div className="a-selbar" role="region" aria-label={L('Velg flere', 'Select several')}>
            <button type="button" className="a-selx" onClick={() => setSel(null)} aria-label={L('Lukk velg flere', 'Close select several')}>×</button>
            <div className="a-sl">
              <strong>{L(`${selected.length} valgt`, `${selected.length} selected`)}</strong>
              <button type="button" className="a-selg" onClick={() => setSel(answerable.map(i => i.id))}>{L(`Velg alle ${answerable.length}`, `Select all ${answerable.length}`)}</button>
              <button type="button" className="a-selg" disabled={!selected.length} onClick={() => setSel([])}>{L('Fjern valg', 'Clear selection')}</button>
            </div>
            <div className="a-sr">
              <button type="button" className="a-sell" disabled={!selected.length || busy}
                onClick={async () => { const msg = await answerMany(answerable.filter(i => selected.includes(i.id)), 'nei'); setSel(null); setSelMsg(msg) }}>
                {L(`Nei takk til ${selected.length || ''} valgte`, `No thanks to ${selected.length || ''} selected`).replace('  ', ' ')}
              </button>
              <button type="button" className="a-sell yes" disabled={!selected.length || busy}
                onClick={async () => { const msg = await answerMany(answerable.filter(i => selected.includes(i.id)), 'ja'); setSel(null); setSelMsg(msg) }}>
                {L(`Vil ha ${selected.length || ''} valgte`, `Want ${selected.length || ''} selected`).replace('  ', ' ')}
              </button>
            </div>
          </div>
        )}
        {selMsg && (
          <div className="a-selmsg" role="status">
            <span><strong>{selMsg.kind === 'ja'
              ? L(`✓ Du har svart vil ha på ${selMsg.n} ${selMsg.n === 1 ? 'gjenstand' : 'gjenstander'}.`, `✓ You answered want on ${selMsg.n} ${selMsg.n === 1 ? 'item' : 'items'}.`)
              : L(`✓ Du har svart nei takk på ${selMsg.n} ${selMsg.n === 1 ? 'gjenstand' : 'gjenstander'}.`, `✓ You answered no thanks on ${selMsg.n} ${selMsg.n === 1 ? 'item' : 'items'}.`)}</strong></span>
            <button type="button" className="a-linkbtn" onClick={undoMany} disabled={busy}>{L('Angre', 'Undo')}</button>
          </div>
        )}

        <div ref={bodyRef} className={enfull ? 'a-enfull' : undefined} style={{ marginTop: '22px' }}>{body()}</div>
      </section>

      {confirmItem && (
        <Modal onClose={() => setConfirmItem(null)} labelledBy="slett-tittel" maxWidth={380}>
          <h2 id="slett-tittel" style={{ fontSize: '1.125rem', marginBottom: '8px' }}>{L('Slett gjenstand', 'Delete item')}</h2>
          <div style={{ display: 'flex', marginBottom: '10px' }}><ItemHead item={confirmItem} size={120} still /></div>
          <p className="a-muted" style={{ fontSize: '0.8125rem', marginBottom: '24px' }}>{L('Kan ikke angres.', 'This cannot be undone.')}</p>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button type="button" className="a-ghost" style={{ flex: 1 }} onClick={() => setConfirmItem(null)}>{L('Avbryt', 'Cancel')}</button>
            <button type="button" className="a-btn a-slett" style={{ flex: 1 }} onClick={confirmDelete} disabled={deleting}>{deleting ? L('Sletter…', 'Deleting…') : L('Slett', 'Delete')}</button>
          </div>
        </Modal>
      )}
    </div>
  )
}

// «Én og én»: én gjenstand om gangen, med bilde, beskrivelse og tillegg, fordelingsverdi og hvem som ellers
// ønsker den. På mobil fyller den skjermen (a-enfull), med en linje øverst som lukker den.
function OneByOne({ item, index, total, label, answer, userId, nameOf, fullName, indexOf, valText, assigned, link, onClose, onStep, onAnswer, onUndo }) {
  const [comments, setComments] = useState([])
  useEffect(() => {
    let alive = true
    getComments(item.id).then(({ data }) => { if (alive) setComments(data || []) })
    return () => { alive = false }
  }, [item.id])

  const lines = [
    ...(item.description ? [{ key: 'd', text: item.description }] : []),
    ...comments.map(c => ({ key: c.id, who: c.user_id === userId ? L('Du', 'You') : (c.profiles?.display_name || L('Ukjent', 'Unknown')).trim().split(/\s+/)[0], text: c.content })),
  ]
  const others = (item.interests || []).filter(x => x.user_id !== userId)
  const agreed = itemValue(item)
  const suggestions = (item.value_suggestions || []).filter(s => Number.isFinite(Number(s?.value)))
  const est = parseNOK(item.estimated_value)
  const cat = item.categories ? categoryLabel(item.categories.label) : L('Uten kategori', 'No category')

  return (
    <>
      <div className="a-enbar">
        <span>{label} · {index + 1} {L('av', 'of')} {total}</span>
        <button type="button" onClick={onClose} aria-label={L('Lukk én og én', 'Close one by one')}>×</button>
      </div>
      <div className="a-one">
        <div className="a-ipic">
          <Link {...link} tabIndex={-1} aria-hidden="true"><Pic item={item} /></Link>
          <Link className="a-morebtn" {...link}>{L('Mer om gjenstanden →', 'More about the item →')}</Link>
        </div>
        <div className="a-iside">
          <div className="a-eyerow"><p className="a-eye">{cat}</p><span className="a-cnt">{index + 1} {L('av', 'of')} {total}</span></div>
          <h2 className="a-ititle">{item.title}</h2>
          <div className="a-idesc">
            <div className="a-ddv">
              {lines.length ? <Desc lines={lines} itemKey={item.id} /> : <p className="a-muted">{L('Ingen beskrivelse ennå.', 'No description yet.')}</p>}
            </div>
          </div>
          <div className="a-ibot">
            <div className="a-ival two">
              <div className="a-ddv">
                <span className="a-vlab">{L('Fordelingsverdi', 'Distribution value')}</span>
                <span className="a-vbig">{agreed !== null ? formatNOK(agreed) : L('Ikke satt', 'Not set')}</span>
                {suggestions.length > 0 && <span className="a-vsug">{L('Forslag', 'Suggestions')}: {suggestions.map(s => `${s.name || L('Ukjent', 'Unknown')} ${formatNOK(s.value)}`).join(' · ')}</span>}
                {agreed === null && est ? <span className="a-vsug">{L('Veiledende anslag', 'Indicative estimate')}: {valText({ ...item, agreed_value: null })}</span> : null}
              </div>
              <div className="a-ddv">
                <span className="a-vlab">{L('Ønskes også av', 'Also wanted by')}</span>
                {others.length
                  ? <ul className="a-wlist">{others.map(x => <li key={x.user_id}><Ini name={nameOf(x.user_id)} index={indexOf(x.user_id)} title={fullName(x.user_id)} /><b>{nameOf(x.user_id)}</b></li>)}</ul>
                  : <span className="a-wnone">{L('Ingen ennå', 'No one yet')}</span>}
              </div>
            </div>
            {assigned ? (
              <div className="a-aband nei"><span>{assigned}</span></div>
            ) : answer ? (
              <div className={answer === 'ja' ? 'a-aband' : 'a-aband nei'}>
                <span>{answer === 'ja'
                  ? <><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>{L('Du vil ha denne', 'You want this')}</>
                  : L('Du har sagt nei takk', 'You said no thanks')}</span>
                <button type="button" onClick={onUndo}>{L('Endre svar', 'Change answer')}</button>
              </div>
            ) : (
              <div className="a-big">
                <button type="button" className="a-ghost" onClick={() => onAnswer('nei')}>{L('Nei takk', 'No thanks')}</button>
                <button type="button" className="a-btn" onClick={() => onAnswer('ja')}>{L('Vil ha', 'Want')}</button>
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="a-onenav">
        <button type="button" disabled={index === 0} onClick={() => onStep(-1)}>{L('← Forrige', '← Previous')}</button>
        <button type="button" disabled={index >= total - 1} onClick={() => onStep(1)}>{L('Neste →', 'Next →')}</button>
      </div>
    </>
  )
}

// Etter «Vil ha» i «Én og én»: si hvorfor (valgfritt), før neste gjenstand. Påbegynt tekst tas vare på i fanen
// (reasonDraft.js) ved «Hopp over», lukking og feil, og tilbys igjen på gjenstanden; den lagres bare med «Lagre».
function AskWhy({ item, userId, onToast, label, onClose, onDone }) {
  const [text, setText] = useState(() => readReasonDraft(userId, item.id) || '')
  const [saving, setSaving] = useState(false)
  const field = useRef(null)
  useEffect(() => { field.current?.focus() }, [])
  const change = v => { setText(v); writeReasonDraft(userId, item.id, v) }
  const save = async () => {
    if (!text.trim()) { clearReasonDraft(userId, item.id); onDone(); return }
    setSaving(true)
    const { error } = await setInterestReason(item.id, userId, text)
    setSaving(false)
    if (error) { onToast(L('Kunne ikke lagre begrunnelsen. Teksten er tatt vare på, prøv igjen.', 'Could not save the reason. The text has been kept, please try again.'), 'error'); return }
    clearReasonDraft(userId, item.id)
    onToast(L('Begrunnelse lagret', 'Reason saved'))
    onDone()
  }
  return (
    <>
      <div className="a-enbar">
        <span>{label}</span>
        <button type="button" onClick={onClose} aria-label={L('Lukk én og én', 'Close one by one')}>×</button>
      </div>
      <div className="a-one">
        <div className="a-ipic"><Pic item={item} /></div>
        <div className="a-iside">
          <p className="a-lab a-okl">✓ <span>{L('Du vil ha', 'You want')}</span></p>
          <h2 className="a-ititle">{item.title}</h2>
          <div className="a-why" style={{ marginTop: '18px' }}>
            <label htmlFor="askwhy" style={{ display: 'block', fontSize: '0.8125rem', fontWeight: 700, marginBottom: '6px' }}>{L('Si hvorfor den betyr noe for deg (valgfritt)', 'Say why it means something to you (optional)')}</label>
            <textarea id="askwhy" ref={field} rows={3} maxLength={1000} value={text} onChange={e => change(e.target.value)}
              aria-describedby="askwhy-hint" placeholder={L('For eksempel et minne eller hva du vil bruke den til', 'For example a memory or what you will use it for')} />
            <p id="askwhy-hint" className="a-note" style={{ marginTop: '6px' }}>{L('De andre ser begrunnelsen inne på gjenstanden og når dere fordeler.', 'The others see the reason on the item and when you distribute.')}</p>
          </div>
          <div className="a-big" style={{ marginTop: '14px' }}>
            <button type="button" className="a-ghost" onClick={onDone}>{L('Hopp over', 'Skip')}</button>
            <button type="button" className="a-btn" onClick={save} disabled={saving}>{saving ? L('Lagrer…', 'Saving…') : L('Lagre og gå videre', 'Save and continue')}</button>
          </div>
        </div>
      </div>
    </>
  )
}

// Fordelingen av alle gjenstandene: per kategori og per status. Tallene står ved siden av hver stolpe,
// så ingenting avhenger av fargene alene.
function Analytics({ items, categories }) {
  const known = new Set(categories.map(c => c.id))
  const byCategory = [
    ...categories.map(c => ({ key: c.id, name: `${c.emoji} ${categoryLabel(c.label)}`, n: items.filter(i => i.category_id === c.id).length })),
    { key: 'uten', name: L('📦 Uten kategori', '📦 No category'), n: items.filter(i => !known.has(i.category_id)).length },
  ].filter(x => x.n > 0).sort((a, b) => b.n - a.n)
  const max = Math.max(1, ...byCategory.map(x => x.n))

  const b = getStatusBreakdown(items)
  const status = [
    { key: 'assigned', label: L('Tildelt', 'Assigned'), n: b.assigned, color: '#2F573E' },
    // Bare når det finnes testamenterte gjenstander, så forklaringen ikke får en tom rad
    ...(b.bequeathed ? [{ key: 'bequeathed', label: L('Testamentert', 'Left by will'), n: b.bequeathed, color: '#24392A' }] : []),
    { key: 'contested', label: L('Ettertraktet', 'Contested'), n: b.contested, color: '#654527' },
    { key: 'single', label: L('Én vil ha', 'One wants it'), n: b.single, color: '#9CC7AA' },
    { key: 'none', label: L('Ingen ønsker ennå', 'No wishes yet'), n: b.none, color: '#F7F6EF' },
  ]

  return (
    <div className="a-ana">
      <section className="a-box" aria-labelledby="analyse-kategori">
        <h2 id="analyse-kategori">{L('Gjenstander per kategori', 'Items per category')}</h2>
        <ul className="a-bars">
          {byCategory.map(x => (
            <li key={x.key}>
              <span>{x.name}</span>
              <span className="a-sb" aria-hidden="true"><i style={{ width: `${x.n / max * 100}%` }} /></span>
              <span className="a-n2">{x.n}</span>
            </li>
          ))}
        </ul>
      </section>
      <section className="a-box" aria-labelledby="analyse-status">
        <h2 id="analyse-status">{L('Status', 'Status')}</h2>
        <div className="a-stack" aria-hidden="true">
          {status.filter(s => s.n > 0).map(s => <span key={s.key} style={{ width: `${s.n / items.length * 100}%`, background: s.color, boxShadow: s.key === 'none' ? 'inset 0 0 0 1px rgba(42,29,20,.55)' : 'none' }} />)}
        </div>
        <ul className="a-legend">
          {status.map(s => (
            <li key={s.key}><i style={{ background: s.color, boxShadow: s.key === 'none' ? 'inset 0 0 0 1px rgba(42,29,20,.55)' : 'none' }} />{s.label} {s.n}</li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function Message({ children }) {
  return <div className="a-side"><p role="status" className="a-empty" style={{ padding: '80px 0', textAlign: 'center' }}>{children}</p></div>
}
