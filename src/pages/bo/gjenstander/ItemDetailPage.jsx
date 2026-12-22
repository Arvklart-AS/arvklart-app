// Gjenstandssiden (/estate/:id/item/:itemId), etter app-designet fra 11.12.2026: bildet til venstre; kategori,
// tittel, beskrivelsen med familiens tillegg («Kari: …»), fordelingsverdien og «Vil ha»/«Nei takk» til høyre, på
// linje med bunnen av bildet. Under: hvem som vil ha den og hvorfor (med tildeling), verdianslaget, hva AI-en så,
// sammenligning med markedet og historikken.
import { useEffect, useState } from 'react'
import { Link, useParams, useNavigate, useLocation } from 'react-router-dom'
import { removeInterest, getComments, addComment, deleteComment, getEstateMembers, supabase } from '../../../lib/supabase'
import { getPasses, addPass, removePass, addInterestClearingPass } from '../../../lib/bo/decisions'
import { refreshEstateStatus } from '../../../hooks/useEstateStatus'
import { formatNOK, parseNOK } from '../../../lib/oversettelse/format'
import { removeImages, itemImageUrls } from '../../../lib/bilder/images'
import { L, locale } from '../../../lib/oversettelse/lang'
import { categoryLabel } from '../../../lib/bo/categories'
import ReasonEditor from '../../../components/fordeling/ReasonEditor'
import AnalysisDetails from '../../../components/gjenstand/AnalysisDetails'
import AiCorrectionsForm from '../../../components/gjenstand/AiCorrectionsForm'
import MarketCompare from '../../../components/verdi/MarketCompare'
import ItemHistory from '../../../components/gjenstand/ItemHistory'
import AgreedValue from '../../../components/verdi/AgreedValue'
import { Pic, Desc, AddButton } from '../../../components/gjenstand/ItemText'
import { Ini } from '../../../components/felles/Steps'
import { withCorrections } from '../../../lib/ai/aiCorrections'
import { formatRange, withheldFor } from '../../../lib/verdi/valueAdvice'
import { assignItems, unassignItem } from '../../../lib/fordeling/assignments'
import { recipientsOf, recipientOf, isUnconfirmedAssignment, recipientsWithoutAccount } from '../../../lib/fordeling/recipients'
import { proxyPasses, myProxyAnswer, personOfWish, isCountedWish, outsideFor as outsideWithoutResponse, personWants, registeredByText } from '../../../lib/bo/heirResponses'
import { getItemWithResponses, setHeirResponse } from '../../../lib/bo/heirResponsesApi'
import ProxyAnswersPanel from '../../../components/arvinger/ProxyAnswersPanel'
import { pendingMembersFor } from '../../../lib/bo/estateProgress'
import { isBequeathed, bequestText } from '../../../lib/fordeling/bequest'
import BequestPanel from '../../../components/fordeling/BequestPanel'
import OwnershipPanel from '../../../components/fordeling/OwnershipPanel'
import { hasClaim, isNotEstate } from '../../../lib/fordeling/ownership'

const firstName = name => String(name || '').trim().split(/\s+/)[0] || L('Ukjent', 'Unknown')
const Check = () => <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3L13 4.5" fill="none" stroke="currentColor" strokeWidth="2" /></svg>

export default function ItemDetailPage({ session, onToast, isDemo }) {
  const { id, itemId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const userId = session.user.id
  const [item, setItem] = useState(null)
  const [comments, setComments] = useState([])
  const [members, setMembers] = useState([])
  const [heirs, setHeirs] = useState([]) // personene på listen; tildeling skjer til personen
  const [myRole, setMyRole] = useState('member')
  const [passes, setPasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [imageIndex, setImageIndex] = useState(0)
  const [addingInfo, setAddingInfo] = useState(false) // skjemaet for et tillegg ved beskrivelsen
  const [infoText, setInfoText] = useState('')
  const [justWanted, setJustWanted] = useState(false) // «Vil ha» akkurat trykket: feltet for begrunnelsen åpnes
  const [withdrawn, setWithdrawn] = useState(null) // { reason } etter at ønsket er trukket, til angring
  const [showAssign, setShowAssign] = useState(false)
  const [assignPick, setAssignPick] = useState(null) // valgt person når noen ikke har svart: tildelingen må bekreftes
  const [showConfirm, setShowConfirm] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [suggestedValue, setSuggestedValue] = useState('')
  const [showSuggestInput, setShowSuggestInput] = useState(false)
  const [correcting, setCorrecting] = useState(false)

  // Tilbake går til gjenstandslisten med samme utvalg som før (EstateItemsPage sender det med i state.back).
  // Åpnet fra et annet sted (lenke, ny fane) går den til hele listen.
  const backTo = typeof location.state?.back === 'string' && location.state.back.startsWith(`/estate/${id}/`)
    ? location.state.back
    : `/estate/${id}/gjenstander`
  const backLabel = backTo.startsWith(`/estate/${id}/gjenstander`) ? L('Gjenstander', 'Items') : L('Tilbake', 'Back')

  // Lenken «Kommenter» (…#kommentarer) ruller ned til beskrivelsen og åpner feltet for et tillegg
  useEffect(() => {
    if (loading || location.hash !== '#kommentarer') return
    if (!isDemo) setAddingInfo(true)
    document.getElementById('kommentarer')?.scrollIntoView({ block: 'center' })
  }, [loading, location.hash])

  const load = async () => {
    const [{ data: it, responses }, { data: cms }, { data: mems }, { data: mem }, ps, { data: hs }] = await Promise.all([
      getItemWithResponses(itemId),
      getComments(itemId),
      getEstateMembers(id),
      supabase.from('estate_members').select('role').eq('estate_id', id).eq('user_id', userId).single(),
      getPasses([itemId]),
      supabase.from('heirs').select('id, name, email, relationship, user_id, receives_items, must_approve').eq('estate_id', id).order('created_at'),
    ])
    setHeirs(hs || [])
    setItem(it)
    // «nei takk» som er registrert for personer uten konto, ligger sammen med de vanlige (heirResponses.js)
    setPasses([...ps, ...proxyPasses(responses || [], hs || [])])
    setComments(cms || [])
    setMembers(mems || [])
    setMyRole(mem?.role || 'member')
    setLoading(false)
  }

  useEffect(() => {
    load()
    setImageIndex(0)
    const channel = supabase.channel(`item-detail-${itemId}`)
      .on('postgres_changes', { event:'*', schema:'public', table:'comments', filter:`item_id=eq.${itemId}` }, load)
      .on('postgres_changes', { event:'*', schema:'public', table:'interests', filter:`item_id=eq.${itemId}` }, load)
      .on('postgres_changes', { event:'*', schema:'public', table:'item_passes', filter:`item_id=eq.${itemId}` }, load)
      .on('postgres_changes', { event:'*', schema:'public', table:'heir_responses', filter:`item_id=eq.${itemId}` }, load)
      .subscribe()
    return () => supabase.removeChannel(channel)
  }, [itemId])

  if (loading) return <div className="a-side"><p className="a-muted" role="status">{L('Laster…', 'Loading…')}</p></div>
  if (!item) return (
    <div className="a-side">
      <Link className="a-back" to={backTo}>← {backLabel}</Link>
      <p className="a-muted">{L('Gjenstand ikke funnet.', 'Item not found.')}</p>
    </div>
  )

  const myInterest = item.interests?.find(x => x.user_id === userId)
  const myPass = passes.some(p => p.user_id === userId)
  // Svaret kan være registrert for meg før jeg ble med i boet (heirResponses.js); da fjernes det med set_heir_response
  const myProxy = myProxyAnswer(item, passes, userId)
  const isAssigned = item.status === 'assigned'
  // Testamentert: står utenfor fordelingen (ingen svar, tildeling eller metoder; bequest.js)
  const bequeathed = isBequeathed(item)
  // Noen gjør krav på den (på vent) eller den hører ikke til boet (ownership.js): fordeles ikke
  const claimed = hasClaim(item)
  const outOfPlay = isAssigned || bequeathed || claimed
  const contested = !outOfPlay && (item.interests?.length || 0) > 1
  const isAdmin = myRole === 'admin'
  const canEdit = !isDemo
  // Den som la inn gjenstanden kan slette den bare før den er tildelt (håndheves også i databasen)
  const canDelete = !isDemo && !bequeathed && !claimed && (isAdmin || (item.added_by === userId && !item.assigned_to && !isAssigned))
  // AI-ens identifikasjon kan rettes av administrator og den som la inn gjenstanden (håndheves i guard_item_update)
  const canCorrect = !isDemo && (isAdmin || item.added_by === userId)
  const hasVoted = (item.value_voter_ids || []).includes(userId)
  const allImages = itemImageUrls(item)
  const shown = Math.min(imageIndex, Math.max(allImages.length - 1, 0))
  const recipient = recipientOf(item, heirs)
  const people = recipientsOf(heirs)
  const unconfirmed = isUnconfirmedAssignment(item)
  // Medlemmer som ikke har svart på gjenstanden (rådgiverroller teller ikke). Manglende svar er ikke «nei takk».
  const pending = outOfPlay ? [] : pendingMembersFor(item, members, passes, heirs)
  const pendingNames = pending.map(m => m.user_id === userId ? L('du', 'you') : (m.profiles?.display_name || L('en arving', 'an heir'))).join(', ')
  // Manuell tildeling krever et ekstra trykk når noen ikke har svart, når andre enn mottakeren ønsker gjenstanden,
  // når noen på listen ikke er med i boet, og når administrator tildeler den til seg selv. Administratorrollen er en
  // tilgang i verktøyet, ikke en fullmakt. Databasen krever det samme ("confirmed", 20261220120000_fordeling_sperrer.sql).
  const wantNames = (item.interests || []).map(x => personOfWish(x, people)?.name
    || members.find(m => m.user_id === x.user_id)?.profiles?.display_name).filter(Boolean).join(', ')
  const pickedPerson = people.find(h => h.id === assignPick) || null
  const pickedSelf = !!pickedPerson?.user_id && pickedPerson.user_id === userId
  const memberIds = new Set(members.map(m => m.user_id))
  const memberWishes = (item.interests || []).filter(x => isCountedWish(x, memberIds))
  const othersWant = h => !outOfPlay && memberWishes.some(x => (x.proxy ? x.heir_id !== h?.id : x.user_id !== h?.user_id))
  // Personer uten konto som ikke har et registrert svar på gjenstanden (samme regel som databasen)
  const outsideAll = recipientsWithoutAccount(members, heirs)
  const outside = outsideWithoutResponse(outsideAll, [item], passes)
  const outsideFor = h => outside.filter(o => o.id !== h?.id)
  const pickedOutside = outsideFor(pickedPerson)
  const needsConfirm = h => pending.length > 0 || othersWant(h) || outsideFor(h).length > 0 || (!!h.user_id && h.user_id === userId)
  const accountName = members.find(m => m.user_id === item.assigned_to)?.profiles?.display_name || L('et tidligere medlem', 'a former member')
  const indexOf = uid => Math.max(0, members.findIndex(m => m.user_id === uid))
  const cat = item.categories ? categoryLabel(item.categories.label) : L('Uten kategori', 'No category')
  // Står AI-ens anslag fortsatt som verdien, vises spennet: ett tall alene ser mer presist ut enn det er
  const range = item.ai_analysis?.valuation?.estimate
  const estimateRange = item.estimated_value && range && Number(range.likely) === parseNOK(item.estimated_value) ? formatRange(range.low, range.high) : null
  const estimateText = item.estimated_value ? (estimateRange || formatNOK(item.estimated_value)) : null

  // Kjører en handling én gang om gangen og viser feilen hvis den ikke gikk gjennom.
  const run = async (action, okMsg, errMsg) => {
    if (busy) return false
    setBusy(true)
    const { error } = (await action()) || {}
    setBusy(false)
    if (error) { onToast(errMsg, 'error'); return false }
    if (okMsg) onToast(okMsg)
    load()
    refreshEstateStatus(id)
    return true
  }

  // Rettelsene bygges på det som er lagret nå, så andre endringer i ai_analysis ikke går tapt
  const saveCorrections = async (values) => {
    const ok = await run(async () => {
      const { data, error } = await supabase.from('items').select('ai_analysis').eq('id', itemId).single()
      if (error) return { error }
      const next = withCorrections(data?.ai_analysis, values, userId)
      return next ? supabase.from('items').update({ ai_analysis: next }).eq('id', itemId) : {}
    }, L('Rettelsene er lagret', 'Corrections saved'), L('Kunne ikke lagre rettelsene. Prøv igjen.', 'Could not save the corrections. Please try again.'))
    if (ok) setCorrecting(false)
  }

  // «Vil ha» lagres med en gang; feltet for begrunnelsen åpnes under, og den er valgfri
  const want = async () => {
    const ok = await run(() => addInterestClearingPass(itemId, userId, ''), L('Registrert at du vil ha denne', 'Noted that you want this'), L('Kunne ikke registrere ønsket. Prøv igjen.', 'Could not register your wish. Please try again.'))
    if (ok) { setJustWanted(true); setWithdrawn(null) }
  }
  const handlePass = () => run(() => addPass(itemId, userId), L('Registrert at du ikke skal ha denne', 'Noted that you do not want this'), L('Kunne ikke lagre. Prøv igjen.', 'Could not save. Please try again.'))
  const undoPass = () => run(() => (myProxy ? setHeirResponse(itemId, myProxy.heir_id, null) : removePass(itemId, userId)), L('Svaret ditt er fjernet', 'Your answer has been removed'), L('Kunne ikke angre. Prøv igjen.', 'Could not undo. Please try again.'))

  // Ønsket trekkes («Endre svar», eller «Trekk ønsket mitt» når flere ønsker den, K4). Det kan angres: ønsket
  // og begrunnelsen legges inn igjen. Begge deler logges av databasen.
  const withdrawWish = async () => {
    const saved = { reason: myInterest?.reason || '', contested }
    const ok = await run(() => (myInterest?.proxy ? setHeirResponse(itemId, myInterest.heir_id, null) : removeInterest(itemId, userId)), contested ? L('Du har trukket ønsket ditt', 'You have withdrawn your wish') : null, L('Kunne ikke trekke ønsket. Prøv igjen.', 'Could not withdraw your wish. Please try again.'))
    if (ok) { setWithdrawn(saved); setJustWanted(false) }
  }
  const undoWithdraw = async () => {
    const ok = await run(() => addInterestClearingPass(itemId, userId, withdrawn?.reason || ''), L('Ønsket ditt er lagt inn igjen', 'Your wish has been added again'), L('Kunne ikke angre. Gjenstanden kan allerede være tildelt.', 'Could not undo. The item may already be assigned.'))
    if (ok) setWithdrawn(null)
  }
  const changeAnswer = () => (myInterest ? withdrawWish() : undoPass())

  // Stemmen lagres av databasen (vote_item_value): én stemme per person, og ingen kan endre andres
  const vote = async (kind, value, okText) => {
    if (busy) return false
    setBusy(true)
    const { data, error } = await supabase.rpc('vote_item_value', { p_item: itemId, p_vote: kind, p_value: kind === 'disagree' ? value : null })
    setBusy(false)
    if (error) { onToast(L('Kunne ikke lagre stemmen. Prøv igjen.', 'Could not save your vote. Please try again.'), 'error'); return false }
    if (data?.ok) onToast(okText)
    load()
    return true
  }
  const handleEstimateVote = async (kind, suggested) => {
    const value = parseNOK(suggested)
    if (kind === 'disagree' && suggested && value === null) { onToast(L('Skriv estimatet som et beløp, f.eks. 1500', 'Enter the estimate as an amount, e.g. 1500'), 'error'); return }
    if (await vote(kind, value, L('Stemme registrert', 'Vote registered'))) { setShowSuggestInput(false); setSuggestedValue('') }
  }
  const suggestValue = value => vote('disagree', value, L('Forslaget ditt er registrert', 'Your suggestion has been registered'))

  // Tillegg ved beskrivelsen lagres som kommentarer på gjenstanden og vises som «Kari: …»
  const saveInfo = async e => {
    e.preventDefault()
    if (!infoText.trim()) return
    const ok = await run(() => addComment(itemId, userId, infoText.trim()), null, L('Kunne ikke lagre tillegget. Prøv igjen.', 'Could not save the note. Try again.'))
    if (ok) { setInfoText(''); setAddingInfo(false) }
  }
  const removeInfo = c => run(() => deleteComment(c.id), L('Tillegget er slettet', 'The note has been deleted'), L('Kunne ikke slette tillegget', 'Could not delete the note'))

  // confirmed: administrator har sett varslene (ikke svart, andre ønsker den, utenfor boet, til seg selv)
  const handleAssign = async (heirId, confirmed = false) => {
    const ok = await run(
      // Er gjenstanden allerede tildelt (av en annen samtidig), hoppes den over og regnes som ikke tildelt
      async () => { const r = await assignItems(id, [{ item_id: itemId, heir_id: heirId, ...(confirmed ? { confirmed: true } : {}) }], 'manual'); return r.error || r.data?.assigned ? r : { error: 'skipped' } },
      L('Gjenstand tildelt', 'Item assigned'), L('Kunne ikke tildele. Bare administratorer kan tildele gjenstander.', 'Could not assign. Only administrators can assign items.'),
    )
    if (ok) { setShowAssign(false); setAssignPick(null) }
  }

  // Eldre tildeling uten bekreftet person: familien bekrefter mottakeren (logges, endres aldri automatisk)
  const handleConfirm = async (heirId) => {
    const ok = await run(() => supabase.rpc('confirm_assignment_recipient', { p_item: itemId, p_heir: heirId }),
      L('Mottakeren er bekreftet', 'The recipient has been confirmed'), L('Kunne ikke bekrefte mottakeren. Prøv igjen.', 'Could not confirm the recipient. Please try again.'))
    if (ok) setShowConfirm(false)
  }

  const handleUnassign = () => run(
    () => unassignItem(itemId),
    L('Tildelingen er angret', 'The assignment has been undone'), L('Kunne ikke angre tildelingen.', 'Could not undo the assignment.'),
  )

  const handleDelete = async () => {
    if (busy) return
    setBusy(true)
    const { data, error } = await supabase.from('items').delete().eq('id', itemId).select('id')
    setBusy(false)
    if (error || !data?.length) { onToast(L('Kunne ikke slette gjenstanden. Bare admin og den som la den inn kan slette den.', 'Could not delete the item. Only an admin and the person who added it can delete it.'), 'error'); return }
    await removeImages(allImages)
    refreshEstateStatus(id)
    onToast(L('Gjenstand slettet', 'Item deleted'))
    navigate(backTo)
  }

  const lines = [
    ...(item.description ? [{ key: 'd', text: item.description }] : []),
    ...comments.map(c => ({
      key: c.id,
      who: c.user_id === userId ? L('Du', 'You') : firstName(c.profiles?.display_name),
      text: c.content,
      onDelete: c.user_id === userId && !isDemo ? () => removeInfo(c) : null,
    })),
  ]
  const addedBy = item.added_by === userId ? L('deg', 'you') : (item.added_by_name || L('ukjent', 'unknown'))
  const assignedText = unconfirmed
    ? (item.assigned_to ? L(`Tildelt kontoen til ${accountName}`, `Assigned to ${accountName}'s account`) : L('Tildelt en konto som senere er slettet', 'Assigned to an account that has since been deleted'))
    : `${L('Tildelt', 'Assigned to')} ${recipient?.user_id && recipient.user_id === userId ? L('deg', 'you') : recipient?.name || L('en arving', 'an heir')}`

  const personList = (onPick, note) => (
    <div className="a-plist">
      {!people.length && (
        <p className="a-note">
          {L('Legg først inn personene som kan få gjenstander under «Arvinger».', 'First add the people who can receive items under «Heirs».')}{' '}
          <Link to={`/estate/${id}/heirs`}>{L('Gå til «Arvinger»', 'Go to «Heirs»')}</Link>
        </p>
      )}
      {people.map(h => (
        <button key={h.id} type="button" onClick={() => onPick(h)} aria-pressed={assignPick === h.id} disabled={busy}>
          <Ini name={h.name || '?'} index={h.user_id ? indexOf(h.user_id) : 0} />
          <span>{h.name}</span>
          {note(h) && <span className="a-ptag">{note(h)}</span>}
        </button>
      ))}
    </div>
  )

  return (
    <div className="a-side">
      <div className="a-lnk">
        <Link to={backTo}>← {backLabel}</Link>
        {canEdit && <Link to={`/estate/${id}/item/${itemId}/edit`}>{L('Rediger gjenstanden', 'Edit the item')}</Link>}
      </div>

      <div className="a-one">
        <div className="a-ipic">
          <div className="a-car">
            <Pic item={item} src={allImages[shown]} alt={item.title} />
            {allImages.length > 1 && (
              <>
                <button type="button" className="a-carb a-carl" disabled={shown === 0} onClick={() => setImageIndex(shown - 1)} aria-label={L('Forrige bilde', 'Previous photo')}>‹</button>
                <button type="button" className="a-carb a-carr" disabled={shown >= allImages.length - 1} onClick={() => setImageIndex(shown + 1)} aria-label={L('Neste bilde', 'Next photo')}>›</button>
                <span className="a-carn" aria-live="polite">{L(`Bilde ${shown + 1} av ${allImages.length}`, `Photo ${shown + 1} of ${allImages.length}`)}</span>
              </>
            )}
          </div>
          <p className="a-byl">{L('Lagt inn av', 'Added by')} {addedBy} · {new Date(item.created_at).toLocaleDateString(locale(), { day:'numeric', month:'long', year:'numeric' })}</p>
        </div>

        <div className="a-iside">
          <p className="a-eye">{cat}</p>
          <h1 className="a-ititle">{item.title}</h1>
          <div className="a-idesc" id="kommentarer">
            <div className="a-ddv">
              {lines.length ? <Desc lines={lines} itemKey={item.id} /> : <p className="a-muted">{L('Ingen beskrivelse ennå.', 'No description yet.')}</p>}
              {addingInfo && (
                <form className="a-iform" onSubmit={saveInfo}>
                  <label className="a-vh" htmlFor="info-input">{L('Legg til om gjenstanden', 'Add something about the item')}</label>
                  <div className="a-ig">
                    <textarea id="info-input" value={infoText} onChange={e => setInfoText(e.target.value)} maxLength={2000} rows={2} autoFocus
                      placeholder={L('For eksempel hvor den kommer fra', 'For example where it comes from')} />
                    <button className="a-btn" type="submit" disabled={busy || !infoText.trim()}>{L('Lagre', 'Save')}</button>
                    <button className="a-linkbtn" type="button" onClick={() => { setAddingInfo(false); setInfoText('') }}>{L('Avbryt', 'Cancel')}</button>
                  </div>
                  <span className="a-note">{L('Alle i boet ser det du skriver, med navnet ditt.', 'Everyone in the estate sees what you write, with your name.')}</span>
                </form>
              )}
              {isDemo && <p className="a-note">{L('I demoen kan du ikke skrive tillegg.', 'You cannot add notes in the demo.')}</p>}
            </div>
            {!isDemo && !addingInfo && <AddButton label={L('Legg til informasjon', 'Add information')} onClick={() => setAddingInfo(true)} />}
          </div>

          <div className="a-ibot">
            <AgreedValue item={item} estateId={id} canEdit={isAdmin && !isDemo} canSuggest={!isDemo && !hasVoted}
              onSuggest={suggestValue} estimateText={estimateText} onChanged={load} onToast={onToast} />
            {isAssigned ? (
              <div className="a-aband nei">
                <span>{assignedText}</span>
                {isAdmin && <button type="button" onClick={handleUnassign} disabled={busy}>{L('Angre tildeling', 'Undo assignment')}</button>}
              </div>
            ) : bequeathed ? (
              <div className="a-aband nei">
                <span>{bequestText(item, heirs)}</span>
              </div>
            ) : claimed ? (
              <div className="a-aband nei">
                <span>{isNotEstate(item) ? L('Hører ikke til boet', 'Not part of the estate') : L('På vent: noen gjør krav på den', 'On hold: someone claims it')}</span>
                <a href="#eierskap">{L('Se hvorfor', 'See why')}</a>
              </div>
            ) : myInterest ? (
              <div className="a-aband">
                <span><Check />{L('Du vil ha denne', 'You want this')}</span>
                <button type="button" onClick={changeAnswer} disabled={busy}>{L('Endre svar', 'Change answer')}</button>
              </div>
            ) : myPass ? (
              <div className="a-aband nei">
                <span>{myProxy?.response === 'pass' ? L('«Nei takk» ble registrert for deg', '«No thanks» was registered for you') : L('Du har sagt nei takk', 'You said no thanks')}</span>
                <button type="button" onClick={changeAnswer} disabled={busy}>{L('Endre svar', 'Change answer')}</button>
              </div>
            ) : (
              <div className="a-big">
                <button type="button" className="a-ghost" onClick={handlePass} disabled={busy}>{L('Nei takk', 'No thanks')}</button>
                <button type="button" className="a-btn" onClick={want} disabled={busy}>{L('Vil ha', 'Want')}</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {isAssigned && unconfirmed && (
        <section className="a-isec" role="status">
          <p className="a-note">
            {L('Mottakeren er ikke bekreftet som en person på listen over personer i boet. Familien bekrefter hvem som skal ha gjenstanden.', 'The recipient is not confirmed as a person on the list of people in the estate. The family confirms who should have the item.')}
            {!isAdmin && ' ' + L('Det gjør administratoren av boet.', 'The estate administrator does this.')}
          </p>
          {isAdmin && !isDemo && !showConfirm && (
            <button type="button" className="a-btn a-sm" style={{ alignSelf:'flex-start', marginTop:'10px' }} onClick={() => setShowConfirm(true)}>{L('Bekreft mottaker', 'Confirm recipient')}</button>
          )}
          {isAdmin && showConfirm && (
            <div className="a-assign">
              <p>{L('Hvem skal ha den?', 'Who should have it?')}</p>
              {personList(h => handleConfirm(h.id), h => (h.user_id && h.user_id === item.assigned_to ? L('kontoen den er tildelt', 'the account it is assigned to') : null))}
              <button type="button" className="a-linkbtn" onClick={() => setShowConfirm(false)}>{L('Avbryt', 'Cancel')}</button>
            </div>
          )}
        </section>
      )}

      <BequestPanel item={item} heirs={heirs} canEdit={isAdmin && !isDemo && !claimed} onChanged={load} onToast={onToast} />
      <OwnershipPanel item={item} heirs={heirs} members={members} userId={userId} isAdmin={isAdmin} isDemo={isDemo} onChanged={load} onToast={onToast} />

      <section className="a-isec" aria-labelledby="hvem-vil-ha">
        <div className="a-eyerow">
          <h2 id="hvem-vil-ha" className="a-eye a-nol">{L('Hvem vil ha den, og hvorfor', 'Who wants it, and why')}</h2>
          {isAdmin && !outOfPlay && (
            <button type="button" className="a-ghost a-sm" aria-expanded={showAssign} onClick={() => { if (!showAssign) load(); setShowAssign(!showAssign); setAssignPick(null) }}>
              {L('Tildel', 'Assign')}
            </button>
          )}
        </div>
        {showAssign && !outOfPlay && (
          <div className="a-assign">
            <p>{L('Hvem skal ha den?', 'Who should have it?')}</p>
            {pending.length > 0 && (
              <p className="a-box" role="status">
                <strong>{L('Disse har ikke svart på denne gjenstanden:', 'These people have not answered on this item:')}</strong> {pendingNames}.{' '}
                {L('Tildeler du nå, registreres det at de ikke hadde svart. Det betyr ikke at de har sagt nei takk.', 'If you assign it now, it is recorded that they had not answered. It does not mean they said no thanks.')}
              </p>
            )}
            {assignPick && othersWant(pickedPerson) && (
              <p className="a-box" role="status">
                <strong>{contested ? L(`Flere ønsker den: ${wantNames}.`, `Several people want it: ${wantNames}.`) : L(`${wantNames} ønsker den.`, `${wantNames} wants it.`)}</strong>{' '}
                {L('Tildel den bare hvis dere er enige, eller bruk en fordelingsmetode på «Fordel». Tildelingen står i historikken og i protokollen.', 'Only assign it if you agree, or use a distribution method under «Distribute». The assignment is shown in the history and in the record.')}
              </p>
            )}
            {assignPick && pickedOutside.length > 0 && (
              <p className="a-box" role="status">
                {L(`${pickedOutside.map(h => h.name).join(', ')} står på listen, men er ikke med i boet og har ikke kunnet svare. Tildel bare hvis dere har snakket med ${pickedOutside.length === 1 ? 'hen' : 'dem'}.`,
                  `${pickedOutside.map(h => h.name).join(', ')} ${pickedOutside.length === 1 ? 'is' : 'are'} on the list, but ${pickedOutside.length === 1 ? 'has' : 'have'} not joined the estate and could not answer. Only assign it if you have talked to them.`)}
              </p>
            )}
            {assignPick && pickedSelf && (
              <p className="a-box" role="status">
                {L('Du tildeler gjenstanden til deg selv. Det står i historikken og i protokollen, og de andre beslutningstakerne må godkjenne fordelingen.', 'You are assigning the item to yourself. This is shown in the history and in the record, and the other decision-makers must approve the distribution.')}
              </p>
            )}
            {assignPick && (
              <div className="a-rowb">
                <button type="button" className="a-btn" onClick={() => handleAssign(assignPick, true)} disabled={busy}>
                  {pending.length
                    ? L(`Tildel til ${pickedPerson?.name || ''} før alle har svart`, `Assign to ${pickedPerson?.name || ''} before everyone has answered`)
                    : L(`Tildel til ${pickedPerson?.name || ''}`, `Assign to ${pickedPerson?.name || ''}`)}
                </button>
                <button type="button" className="a-ghost" onClick={() => setAssignPick(null)}>{L('Avbryt', 'Cancel')}</button>
              </div>
            )}
            {personList(h => (needsConfirm(h) ? setAssignPick(h.id) : handleAssign(h.id)), h => (personWants(item, h) ? L('ønsker den', 'wants it') : null))}
          </div>
        )}
        {contested && (
          <p className="a-talk">
            <b>{L(`Flere ønsker denne (${item.interests.length})`, `Several want this (${item.interests.length})`)}</b>
            <span>{L('Snakk sammen først: se hvorfor hver enkelt ønsker den. Kanskje noen vil la en annen få den. Dere kan skrive til hverandre med knappen ved beskrivelsen.',
              'Talk first: see why each of you wants it. Perhaps someone will let another have it. You can write to each other with the button by the description.')}</span>
          </p>
        )}
        {bequeathed && item.interests?.length > 0 && (
          <p className="a-note">{L('Ønskene står, men gjelder ikke så lenge gjenstanden er registrert som testamentert.', 'The wishes remain, but do not apply while the item is registered as left by will.')}</p>
        )}
        {claimed && item.interests?.length > 0 && (
          <p className="a-note">{L('Ønskene står, men gjelder ikke mens noen gjør krav på gjenstanden eller den ikke hører til boet.', 'The wishes remain, but do not apply while someone claims the item or it is not part of the estate.')}</p>
        )}
        {withdrawn && !outOfPlay && (
          <div className="a-wdone" role="status">
            <span>{withdrawn.contested ? L('Du har trukket ønsket ditt, så de andre kan få den.', 'You have withdrawn your wish so the others can have it.') : L('Du har trukket ønsket ditt.', 'You have withdrawn your wish.')}</span>
            <button type="button" className="a-ghost a-sm" onClick={undoWithdraw} disabled={busy}>{L('Angre', 'Undo')}</button>
          </div>
        )}
        {item.interests?.length ? item.interests.map(x => {
          const me = x.user_id === userId
          const name = x.profiles?.display_name || L('Ukjent', 'Unknown')
          // Registrert for en person uten konto (heirResponses.js): begrunnelsen kan bare endres av den som svarer for hen
          const by = x.proxy ? registeredByText(x.registered_by, members, userId) : null
          return (
            <div key={x.id} className="a-irow">
              <span className="a-iw"><Ini name={name} index={indexOf(x.user_id)} title={name} /><b>{me ? L('Du', 'You') : firstName(name)}</b></span>
              <div className="a-ireason">
                {by && <span className="a-muted a-sm">{me ? L(`Svaret ble ${by} før du ble med. Du kan endre det.`, `The answer was ${by} before you joined. You can change it.`) : by}</span>}
                {me && !x.proxy
                  ? <ReasonEditor key={itemId} itemId={itemId} userId={userId} savedReason={x.reason || null} onToast={onToast} onSaved={load} startOpen={justWanted && !x.reason} />
                  : x.reason ? <span>«{x.reason}»</span> : <i className="a-muted">{L('Har ikke skrevet hvorfor', 'Has not written why')}</i>}
                {contested && me && (
                  <button type="button" className="a-linkbtn" onClick={withdrawWish} disabled={busy}>{L('Trekk ønsket mitt', 'Withdraw my wish')}</button>
                )}
              </div>
            </div>
          )
        }) : <p className="a-muted a-ie">{L('Ingen har sagt at de vil ha den ennå.', 'No one has said they want it yet.')}</p>}
        {!outOfPlay && !isDemo && outsideAll.length > 0 && (
          <ProxyAnswersPanel item={item} outside={outsideAll} passes={passes} members={members} userId={userId}
            isAdmin={isAdmin} estateId={id} onToast={onToast} onChanged={() => { load(); refreshEstateStatus(id) }} />
        )}
      </section>

      {item.estimated_value && (
        <section className="a-isec" aria-labelledby="verdiestimat">
          <h2 id="verdiestimat" className="a-eye a-nol">{L('Verdiestimat (veiledende)', 'Value estimate (indicative)')}</h2>
          <p className="a-vbig a-vmid">{estimateText}</p>
          {estimateRange && <p className="a-note">{L(`Sannsynlig spenn · lagret som ${formatNOK(item.estimated_value)}`, `Likely range · saved as ${formatNOK(item.estimated_value)}`)}</p>}
          {item.estimate_reasoning && <p className="a-itxt">{item.estimate_reasoning}</p>}
          {item.estimate_confidence === 'low' && (
            <p className="a-box">
              {/* Pekte før ut av appen («Sjekk gjerne på Finn.no»), mens «Sammenlign med markedet»
                  ligger lenger ned på denne siden med ferdige søkelenker og plass til prisene de finner. */}
              {L(
                'Estimatet er usikkert — gjenstanden kan ha spesiell verdi. Under «Sammenlign med markedet» nedenfor finner dere søkelenker, og der kan dere legge inn priser dere finner på tilsvarende gjenstander.',
                'The estimate is uncertain — the item may have special value. Under «Compare with the market» below you will find search links, and you can add prices you find for similar items.'
              )}
            </p>
          )}
          {((item.value_agree_count || 0) + (item.value_disagree_count || 0)) > 0 && (() => {
            const total = (item.value_agree_count || 0) + (item.value_disagree_count || 0)
            return <p className="a-note">{L('Enig', 'Agree')}: {item.value_agree_count || 0} · {L('Uenig', 'Disagree')}: {item.value_disagree_count || 0} ({total} {total === 1 ? L('stemme', 'vote') : L('stemmer', 'votes')})</p>
          })()}
          {isDemo ? null : hasVoted ? (
            <p className="a-note">{L('Du har stemt.', 'You have voted.')}</p>
          ) : (
            <div className="a-vote">
              <div className="a-rowb">
                <button type="button" className="a-ghost a-sm" onClick={() => { handleEstimateVote('agree'); setShowSuggestInput(false) }} disabled={busy}>{L('Enig', 'Agree')}</button>
                <button type="button" className="a-ghost a-sm" aria-expanded={showSuggestInput} onClick={() => setShowSuggestInput(!showSuggestInput)}>{L('Uenig', 'Disagree')}</button>
              </div>
              {showSuggestInput && (
                <div className="a-ig">
                  <label className="a-vh" htmlFor="estimate-input">{L('Ditt estimat i kroner', 'Your estimate in NOK')}</label>
                  <input id="estimate-input" inputMode="numeric" value={suggestedValue} onChange={e => setSuggestedValue(e.target.value)} placeholder={L('Ditt estimat (NOK)', 'Your estimate (NOK)')} autoComplete="off" />
                  <button type="button" className="a-btn" onClick={() => handleEstimateVote('disagree', suggestedValue)} disabled={busy}>{L('Send inn', 'Submit')}</button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* AI-en gir ikke tall for kunst, smykker, sølv og gull (valueAdvice): arvingene kan likevel foreslå en verdi.
          Lagres med vote_item_value som et forslag (teller som «Uenig» i databasen); administrator setter fordelingsverdien. */}
      {!item.estimated_value && (withheldFor(item.ai_analysis) || (item.value_suggestions || []).length > 0) && (
        <SuggestValue isDemo={isDemo} hasVoted={hasVoted} busy={busy} onToast={onToast} onSuggest={suggestValue} />
      )}

      <div className="a-dets">
        {/* AI-vurderingen fra da gjenstanden ble lagt inn: bare til opplysning, adskilt fra det som er registrert */}
        {item.ai_analysis?.ai && (
          <details>
            <summary>{L('Hva AI-en så', 'What the AI saw')}</summary>
            <div className="a-detb">
              {correcting ? (
                <AiCorrectionsForm record={item.ai_analysis} saving={busy} onSave={saveCorrections} onCancel={() => setCorrecting(false)} />
              ) : (
                <>
                  <AnalysisDetails analysis={item.ai_analysis} heading={false} />
                  {canCorrect && <button type="button" className="a-ghost a-sm" style={{ marginTop:'12px' }} onClick={() => setCorrecting(true)}>{L('Rett opplysningene', 'Correct the details')}</button>}
                </>
              )}
            </div>
          </details>
        )}
        {/* Sammenligninger og verdianslag: valgfritt; søkelenker og liste for alle, endringer for admin og den som la inn */}
        <MarketCompare item={item} userId={userId} canEdit={canCorrect} onChanged={load} onToast={onToast} />
        {/* Fordelingsloggen for gjenstanden (tildeling, loddtrekning, ønsker) – kan ikke endres i appen */}
        <ItemHistory itemId={itemId} members={members} refreshKey={`${item.status}:${item.assigned_heir_id}:${item.interests?.length || 0}`} />
      </div>

      {canDelete && (
        <div className="a-idel">
          {!showDeleteConfirm ? (
            <button type="button" className="a-linkbtn a-rust" onClick={() => setShowDeleteConfirm(true)}>{L('Slett gjenstand…', 'Delete item…')}</button>
          ) : (
            <div className="a-rowb">
              <span>{L('Er du sikker? Kan ikke angres.', 'Are you sure? This cannot be undone.')}</span>
              <button type="button" className="a-btn a-slett a-sm" onClick={handleDelete} disabled={busy}>{L('Slett', 'Delete')}</button>
              <button type="button" className="a-ghost a-sm" onClick={() => setShowDeleteConfirm(false)}>{L('Avbryt', 'Cancel')}</button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// «Hva er den verdt?»: for kunst, smykker, sølv og gull gir ikke AI-en et tall, men arvingene kan foreslå en verdi
function SuggestValue({ isDemo, hasVoted, busy, onToast, onSuggest }) {
  const [text, setText] = useState('')
  const submit = async e => {
    e.preventDefault()
    const v = parseNOK(text)
    if (v === null) { onToast(L('Skriv forslaget som et beløp, f.eks. 3900', 'Enter the suggestion as an amount, e.g. 3900'), 'error'); return }
    if (await onSuggest(v)) setText('')
  }
  return (
    <section className="a-isec" aria-labelledby="suggest-value-title">
      <h2 id="suggest-value-title" className="a-ih2">{L('Hva er den verdt?', 'What is it worth?')}</h2>
      <p className="a-itxt">
        {L('AI-en gir ikke et tall for kunst, smykker, sølv og gull, fordi den ofte bommer der. Har du en formening, et takstbeløp eller en solgt pris, kan du foreslå en verdi. Administrator setter fordelingsverdien.',
          'The AI does not give a figure for art, jewellery, silver and gold, because it is often far off there. If you have an idea, an appraisal or a sold price, you can suggest a value. The administrator sets the distribution value.')}
      </p>
      {isDemo ? null : hasVoted ? (
        <p className="a-note">{L('Du har foreslått en verdi.', 'You have suggested a value.')}</p>
      ) : (
        <form className="a-f" onSubmit={submit}>
          <label htmlFor="suggest-value">{L('Ditt forslag i kroner', 'Your suggestion in NOK')}</label>
          <div className="a-ig">
            <input id="suggest-value" inputMode="numeric" value={text} onChange={e => setText(e.target.value)} autoComplete="off" />
            <button type="submit" className="a-btn" disabled={busy}>{L('Foreslå verdi', 'Suggest value')}</button>
          </div>
        </form>
      )}
    </section>
  )
}
