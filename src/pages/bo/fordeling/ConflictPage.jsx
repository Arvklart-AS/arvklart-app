// Steg 3 «Fordel» (/estate/:id/conflicts, app-designet fra 11.12.2026): fanene «Ønskes av flere», «Ingen vil ha»
// og «Hvem får hva». Under «Ønskes av flere»: snakk sammen først, og fordel med loddtrekning, vekslende runder eller
// jevn verdifordeling. Bare administrator fordeler, og bare avklarte gjenstander.
import { useEffect, useState } from 'react'
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { getItemsWithResponses } from '../../../lib/bo/heirResponsesApi'
import { isCountedWish, wishKey, personWants, outsideFor } from '../../../lib/bo/heirResponses'
import { loadStatusExtras } from '../../../lib/bo/decisions'
import { decidingMembers, getUndecided, isContested, isSettled, pendingMembersFor } from '../../../lib/bo/estateProgress'
import { inPlay } from '../../../lib/fordeling/bequest'
import { estateFacts } from '../../../lib/bo/estateSteps'
import { parseNOK, formatNOK as formatAmount } from '../../../lib/oversettelse/format'
import { L } from '../../../lib/oversettelse/lang'
import { equalValueResolutions, itemsWithoutValue, valueTotal, confirmedWeights, aiEstimate, itemValue } from '../../../lib/fordeling/distribution'
import { summarizeDistribution } from '../../../lib/fordeling/distributionSummary'
import { ItemHead } from '../../../components/felles/ItemThumb'
import { Pic } from '../../../components/gjenstand/ItemText'
import { assignItems, drawLot } from '../../../lib/fordeling/assignments'
import TalkFirstList from '../../../components/fordeling/TalkFirstList'
import FordelTabs, { FORDEL_INTRO } from '../../../components/fordeling/FordelTabs'
import MethodBand from '../../../components/fordeling/MethodBand'
import OverviewTable from '../../../components/fordeling/OverviewTable'
import SingleAssign from '../../../components/fordeling/SingleAssign'
import { StepTop, PageHead, StatusIcon, Ini, names } from '../../../components/felles/Steps'
import { makeNameOf } from '../../../lib/fordeling/eventText'
import { recipientsOf, recipientIdOf, interestedPeople, personOfUser, recipientsWithoutAccount } from '../../../lib/fordeling/recipients'

// null når gjenstanden ikke har en verdi som kan leses som kroner
const formatNOK = (v) => (parseNOK(v) === null ? null : formatAmount(v))
const count = n => L(`${n} ${n === 1 ? 'gjenstand' : 'gjenstander'}`, `${n} ${n === 1 ? 'item' : 'items'}`)
const firstName = n => (n || '').trim().split(/\s+/)[0] || n

export default function ConflictPage({ session, onToast, isDemo }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const tab = params.get('vis') === 'oversikt' ? 'oversikt' : 'flere'
  const [items, setItems] = useState([]) // omstridte gjenstander som er avklart: bare disse fordeles med metodene
  const [contested, setContested] = useState([]) // alle omstridte, også de som venter på svar
  const [waiting, setWaiting] = useState([]) // [{ item, pending }]: omstridte der noen ikke har svart
  const [members, setMembers] = useState([])
  const [mode, setMode] = useState('lottery')
  const [resolutions, setResolutions] = useState({})
  const [talkedOutside, setTalkedOutside] = useState(false) // «Vi har snakket med …» når noen på listen ikke er med i boet
  const [animating, setAnimating] = useState(null)
  const [countdown, setCountdown] = useState(null)
  const [snakeOrderIds, setSnakeOrderIds] = useState([])
  const [snakePos, setSnakePos] = useState(0)
  const [draftStarted, setDraftStarted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [applying, setApplying] = useState(false)
  const [undecided, setUndecided] = useState([])
  const [assignedItems, setAssignedItems] = useState([])
  const [allItems, setAllItems] = useState([])
  const [heirs, setHeirs] = useState([])
  const [estate, setEstate] = useState(null)
  const [settingValues, setSettingValues] = useState(false)
  const [withdrawn, setWithdrawn] = useState({}) // «Trekk ønsket mitt»: itemId → begrunnelse, til angring
  const [myRole, setMyRole] = useState('member')
  const [extras, setExtras] = useState(null)

  const load = async () => {
    const [{ data: its }, extras, { data: mem }, { data: est }] = await Promise.all([
      getItemsWithResponses(id),
      loadStatusExtras(id),
      supabase.from('estate_members').select('role').eq('estate_id', id).eq('user_id', session.user.id).maybeSingle(),
      supabase.from('estates').select('split_mode, shares_confirmed, status').eq('id', id).maybeSingle(),
    ])
    setHeirs(extras.heirs)
    setExtras(extras)
    setEstate(est || null)
    const ms = extras.members
    const memberIds = new Set(ms.map(m => m.user_id))
    // Interesser fra tidligere medlemmer teller ikke med i fordelingen; svar registrert for personer uten konto gjør det
    const all = (its || []).map(i => ({ ...i, interests: (i.interests || []).filter(x => isCountedWish(x, memberIds)) }))
    // Bare avklarte gjenstander fordeles: manglende svar regnes aldri som «nei takk» (samme regel i databasen)
    const omstridt = all.filter(isContested)
    setContested(omstridt)
    setItems(omstridt.filter(i => isSettled(i, ms, extras.passes, extras.heirs)))
    setWaiting(omstridt.filter(i => !isSettled(i, ms, extras.passes, extras.heirs))
      .map(i => ({ item: i, pending: pendingMembersFor(i, ms, extras.passes, extras.heirs) })))
    setAssignedItems(all.filter(i => i.status === 'assigned'))
    setAllItems(all)
    setMembers(ms)
    setMyRole(mem?.role || 'member')
    setUndecided(getUndecided(all, ms, extras.passes, extras.heirs))
    setSnakeOrderIds(recipientsOf(extras.heirs).map(h => h.id))
    setLoading(false)
  }

  useEffect(() => { load() }, [id])

  // Ønskene er registrert av kontoer (medlemmer); fordelingen går til personene på listen som kan få
  // gjenstander (src/lib/fordeling/recipients.js), også personer uten konto. Brukerrollen gir ingen rett til gjenstander.
  const nameOf = makeNameOf(members)
  const memberIndex = (userId) => Math.max(0, members.findIndex(m => m.user_id === userId))
  const people = recipientsOf(heirs)
  const getPerson = (pid) => people.find(p => p.id === pid)
  const personIndex = (pid) => Math.max(0, people.findIndex(p => p.id === pid))

  // Det hver arving allerede har fått tildelt, er utgangspunktet for den jevne fordelingen.
  // Ukjent verdi er ikke 0 (src/lib/fordeling/distribution.js): mangler noe verdi, regnes ikke jevn fordeling ut
  const alreadyAssigned = (pid) => valueTotal(assignedItems.filter(i => recipientIdOf(i, heirs) === pid))
  const missingValues = itemsWithoutValue(items, assignedItems)
  // Bekreftede arveandeler (src/lib/fordeling/distribution.js): ellers lik deling
  const weights = confirmedWeights(heirs, estate)
  const computeEqualResolutions = () => equalValueResolutions(items, people, assignedItems, weights)
  const canUseAi = missingValues.filter(i => aiEstimate(i) !== null)

  useEffect(() => {
    if (mode === 'equal' && items.length && people.length) {
      setResolutions(computeEqualResolutions())
    } else if (mode !== 'equal') {
      setResolutions({})
      setSnakePos(0)
      setDraftStarted(false)
    }
  }, [mode, items, assignedItems, members, heirs, estate])

  // «Bruk AI-anslaget som fordelingsverdi» for gjenstandene som mangler fordelingsverdi (administrator, logges)
  const useAiAsValue = async () => {
    setSettingValues(true)
    const { error } = await supabase.rpc('set_agreed_values', { p_estate: id, p_values: canUseAi.map(i => ({ item_id: i.id, value: aiEstimate(i), source: 'ai' })) })
    setSettingValues(false)
    if (error) { onToast(L('Kunne ikke sette fordelingsverdiene. Prøv igjen.', 'Could not set the distribution values. Please try again.'), 'error'); return }
    onToast(L('AI-anslagene er brukt som foreslått fordelingsverdi', 'The AI estimates are used as the proposed distribution value'))
    load()
  }

  const drawLottery = async (item) => {
    if (animating) return
    const interested = interestedPeople(item, people).map(p => p.id)
    setAnimating(item.id)
    for (let i = 3; i >= 1; i--) {
      setCountdown(i)
      await new Promise(r => setTimeout(r, 450))
    }
    setCountdown('!')
    // Loddet trekkes av databasen blant dem som ønsker gjenstanden, og trekningen logges (også om den gjøres på nytt)
    const [{ data, error }] = await Promise.all([drawLot(item.id), new Promise(r => setTimeout(r, 350))])
    const winner = data?.winner_heir || personOfUser(data?.winner, people)?.id
    if (error || !winner || !interested.includes(winner)) {
      onToast(!interested.length
        ? L('Ingen av dem som ønsker gjenstanden, står på listen over personer som kan få gjenstander.', 'None of those who want the item are on the list of people who can receive items.')
        : L('Kunne ikke trekke lodd. Prøv igjen.', 'Could not draw lots. Please try again.'), 'error')
    } else {
      if (data?.repeated) onToast(L(`Det er allerede trukket lodd om ${item.title} med de samme ønskene, så resultatet står. Ny trekning er bare mulig hvis ønskene endres.`, `Lots have already been drawn for ${item.title} with the same wishes, so the result stands. A new draw is only possible if the wishes change.`))
      setResolutions(prev => ({ ...prev, [item.id]: winner }))
    }
    setAnimating(null)
    setCountdown(null)
  }

  const drawAll = async () => {
    for (const item of items.filter(i => !resolutions[i.id])) {
      await drawLottery(item)
      await new Promise(r => setTimeout(r, 200))
    }
  }

  const getSnakeUser = (pos) => {
    if (!snakeOrderIds.length) return null
    const n = snakeOrderIds.length
    const round = Math.floor(pos / n)
    const posInRound = pos % n
    const order = round % 2 === 0 ? snakeOrderIds : [...snakeOrderIds].reverse()
    return order[posInRound]
  }

  const wants = (pid, item) => personWants(item, getPerson(pid))
  const wantsAny = (pid, list) => list.some(i => wants(pid, i))

  // Neste plass i rekkefølgen der arvingen fortsatt vil ha noe av det som er igjen.
  const nextPickPos = (fromPos, unclaimed) => {
    for (let pos = fromPos; pos < fromPos + snakeOrderIds.length; pos++) {
      if (wantsAny(getSnakeUser(pos), unclaimed)) return pos
    }
    return fromPos
  }

  const currentSnakeUser = getSnakeUser(snakePos)
  const unclaimedItems = items.filter(i => !resolutions[i.id])
  const resolvedCount = Object.keys(resolutions).length
  const allResolved = items.length > 0 && resolvedCount === items.length

  // Man kan bare velge blant gjenstandene man selv har vist interesse for.
  const snakePick = (itemId) => {
    const item = unclaimedItems.find(i => i.id === itemId)
    if (!currentSnakeUser || !item || !wants(currentSnakeUser, item)) return
    setResolutions(prev => ({ ...prev, [itemId]: currentSnakeUser }))
    setSnakePos(nextPickPos(snakePos + 1, unclaimedItems.filter(i => i.id !== itemId)))
  }

  const shuffleSnake = () => {
    setSnakeOrderIds(prev => {
      const arr = [...prev]
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]]
      }
      return arr
    })
  }

  // Alt tildeles i én transaksjon i databasen, med metoden logget. Gjenstander som en annen har tildelt
  // i mellomtiden, hoppes over. Etter loddtrekning må tildelingen være lik databasens trekning.
  // Rett før tildelingen hentes ønskene på nytt: har de endret seg mens dere fordelte, tildeles ingenting.
  // Databasen sjekker det samme (20261023_settled_assignment_checks.sql).
  const apply = async () => {
    setApplying(true)
    // Databasen krever bekreftelsen når noen på listen ikke er med i boet (20261220120000_fordeling_sperrer.sql)
    const list = Object.entries(resolutions).map(([item_id, heir_id]) => ({ item_id, heir_id, ...(outsideList.length ? { confirmed: true } : {}) }))
    const [{ data: fresh }, extras] = await Promise.all([getItemsWithResponses(id), loadStatusExtras(id)])
    const memberIds = new Set(extras.members.map(m => m.user_id))
    const wishes = i => (i?.interests || []).filter(x => isCountedWish(x, memberIds)).map(wishKey).sort().join(',')
    const changed = list.some(({ item_id }) => {
      const before = items.find(i => i.id === item_id)
      const now = (fresh || []).find(i => i.id === item_id)
      if (!now || now.status === 'assigned') return false // allerede tildelt: hoppes over av databasen
      const nowMembers = { ...now, interests: (now.interests || []).filter(x => isCountedWish(x, memberIds)) }
      return wishes(before) !== wishes(now) || !isSettled(nowMembers, extras.members, extras.passes, extras.heirs)
    })
    if (changed) {
      setApplying(false)
      onToast(L('Ønskene er endret mens dere fordelte – ingenting ble tildelt. Se over på nytt.', 'The wishes changed while you were distributing – nothing was assigned. Please review again.'), 'error')
      setResolutions({}); setSnakePos(0); setDraftStarted(false)
      load()
      return
    }
    const { data, error } = await assignItems(id, list, mode)
    setApplying(false)
    if (error) {
      onToast(/endret|stilling/.test(error.message || '')
        ? L('Ønskene er endret mens dere fordelte – ingenting ble tildelt. Se over på nytt.', 'The wishes changed while you were distributing – nothing was assigned. Please review again.')
        : error.hint === 'confirm_required' || /Bekreftelse mangler/.test(error.message || '')
          ? L('Listen over personer i boet er endret – ingenting ble tildelt. Se over og bekreft på nytt.', 'The list of people in the estate has changed – nothing was assigned. Please review and confirm again.')
          : L('Ingenting ble tildelt. Prøv igjen.', 'Nothing was assigned. Please try again.'), 'error')
      setResolutions({}); setSnakePos(0); setDraftStarted(false)
      load()
      return
    }
    const count = data?.assigned || 0
    const failed = list.length - count
    if (failed) onToast(L(`${count} tildelt. ${failed} kunne ikke tildeles – de kan allerede være tildelt.`, `${count} assigned. ${failed} could not be assigned – they may already be assigned.`), 'error')
    else onToast(L(`${count} ${count === 1 ? 'gjenstand' : 'gjenstander'} tildelt`, `${count} ${count === 1 ? 'item' : 'items'} assigned`))
    navigate(`/estate/${id}`)
  }

  const memberTotals = people.map((m, i) => {
    const mine = items.filter(it => resolutions[it.id] === m.id)
    const earlier = alreadyAssigned(m.id)
    const now = valueTotal(mine)
    return { ...m, index: i, assignedItems: mine, earlier: earlier.sum, total: earlier.sum + now.sum, unknown: earlier.unknown + now.unknown }
  })

  if (loading) return <div className="a-side"><p className="a-empty" role="status">{L('Laster…', 'Loading…')}</p></div>

  const isAdmin = myRole === 'admin'
  const closed = estate?.status === 'closed'
  const facts = estateFacts({ userId: session.user.id, items: allItems, extras })
  const head = (
    <>
      <StepTop estateId={id} userId={session.user.id} isDemo={isDemo} step={3} />
      <PageHead eye={L('Steg 3', 'Step 3')} title={L('Fordel', 'Distribute')} intro={FORDEL_INTRO()} />
    </>
  )
  const valueMeta = item => itemValue(item) === null ? L('Uten fordelingsverdi', 'No distribution value') : formatNOK(itemValue(item))
  const singles = isAdmin && !closed && (
    <SingleAssign estateId={id} data={{ items: allItems, ...extras }} onToast={onToast} onDone={load}
      refetch={async () => {
        const [{ data: its }, ex] = await Promise.all([getItemsWithResponses(id), loadStatusExtras(id)])
        return { items: its || [], members: ex.members, passes: ex.passes, heirs: ex.heirs }
      }} />
  )

  // Ikke alle har svart: arvingene ser hvem som mangler, og administrator kommer videre når noe er avklart.
  // Manglende svar regnes aldri som «nei takk».
  if (undecided.length && (!isAdmin || !items.length)) {
    const meMissing = undecided.some(u => u.member.user_id === session.user.id)
    const open = allItems.filter(inPlay).length
    const who = decidingMembers(members, heirs).map(m => {
      const missing = undecided.find(u => u.member.user_id === m.user_id)?.items.length || 0
      const name = m.user_id === session.user.id ? L('Du', 'You') : firstName(m.profiles?.display_name || L('En arving', 'An heir'))
      return { id: m.user_id, name, done: open - missing, missing }
    })
    return (
      <div className="a-side">
        {head}
        <div className="a-cline" role="status">
          <span className="a-cl">
            <span className="a-vlab wait"><StatusIcon kind="wait" /><span>{L('Venter', 'Waiting')}</span></span>
            {who.map((p, i) => (
              <span key={p.id} style={{ display: 'contents' }}>
                {i > 0 && <span className="a-cs" aria-hidden="true">|</span>}
                <span className="a-cw">{p.name} {p.missing ? <b>{L(`${p.done} av ${open}`, `${p.done} of ${open}`)}</b> : <span className="a-ck" aria-label={L('ferdig', 'done')}>✓</span>}</span>
              </span>
            ))}
          </span>
          {meMissing && <Link className="a-btn a-sm" to={`/estate/${id}/gjenstander?vis=venter&visning=en`}>{L('Ta stilling →', 'Decide →')}</Link>}
        </div>
        <p className="a-note" style={{ marginTop: '-12px' }}>{L('Fordelingen starter når alle har svart «Vil ha» eller «Nei takk» på hver gjenstand. At noen ikke har svart, regnes ikke som nei takk.', 'The distribution starts when everyone has answered «Want» or «No thanks» on every item. Not answering is not counted as no thanks.')}</p>
        {singles}
        <MethodBand />
        <section className="a-sec" aria-labelledby="sa-langt" style={{ marginTop: '32px' }}>
          <h2 id="sa-langt">{L('Så langt ønskes av flere', 'Wanted by several so far')}</h2>
          {contested.length ? (
            <div style={{ borderBottom: '1px solid var(--rule)' }}>
              {contested.map(i => (
                <Link key={i.id} className="a-wrow" to={`/estate/${id}/item/${i.id}`}>
                  <Pic item={i} alt="" />
                  <span className="a-wn">{i.title}</span>
                  <span className="a-ww">{L('Ønskes av', 'Wanted by')} {names((i.interests || []).map(x => x.user_id === session.user.id ? L('deg', 'you') : firstName(x.proxy ? x.profiles?.display_name : nameOf(x.user_id))))}</span>
                  <span className="a-wv">{valueMeta(i)}</span>
                </Link>
              ))}
            </div>
          ) : <p className="a-empty">{L('Ingen gjenstander ønskes av flere så langt.', 'No items are wanted by several so far.')}</p>}
        </section>
      </div>
    )
  }

  const tabs = <FordelTabs estateId={id} current={tab} contested={facts.contested} unwanted={facts.unwanted} />
  // Personer på listen som ikke er med i boet og ikke har et registrert svar på gjenstandene som fordeles, har ikke
  // kunnet svare: «avklart» gjelder bare medlemmene (heirResponses.js, item_heirs_without_response i databasen)
  const outsideList = outsideFor(recipientsWithoutAccount(members, heirs), items, extras?.passes || [])
  const outsideNames = outsideList.map(h => h.name).join(', ')
  const outsideBlocks = outsideList.length > 0 && !talkedOutside

  if (tab === 'oversikt') return (
    <div className="a-side">
      {head}
      <div>{tabs}</div>
      <section className="a-sec" aria-labelledby="hvem-far-hva">
        <h2 id="hvem-far-hva" className="a-vh">{L('Hvem får hva', 'Who gets what')}</h2>
        <OverviewTable s={summarizeDistribution({ items: allItems, members, heirs, estate })} />
        <div><Link className="a-ghost" to={`/estate/${id}/fordeling`}>{L('Gå til protokollen →', 'Go to the record →')}</Link></div>
      </section>
    </div>
  )

  // Det administrator gjør med hver gjenstand, til høyre i raden
  const resFor = item => {
    if (!items.some(i => i.id === item.id)) {
      const w = waiting.find(x => x.item.id === item.id)
      return w ? <span className="a-muted">{L('Venter på', 'Waiting for')} {names(w.pending.map(m => m.user_id === session.user.id ? L('deg', 'you') : firstName(m.profiles?.display_name || L('en arving', 'an heir'))))}</span> : null
    }
    const winnerId = resolutions[item.id]
    if (winnerId) {
      const p = getPerson(winnerId)
      return (
        <>
          <span className="a-ok">{L(`${p?.name || '?'} får den`, `${p?.name || '?'} gets it`)}{mode === 'equal' ? ` (${L('forslag', 'proposal')})` : ''}</span>
        </>
      )
    }
    if (mode === 'lottery') return animating === item.id
      ? <span className="a-drawn" aria-live="polite">{countdown}</span>
      : <button type="button" className="a-btn a-sm" onClick={() => drawLottery(item)} disabled={!!animating || outsideBlocks}>{L('Trekk vinner', 'Draw winner')}</button>
    if (mode === 'snake' && draftStarted && currentSnakeUser) {
      const who = firstName(getPerson(currentSnakeUser)?.name || '?')
      return wants(currentSnakeUser, item)
        ? <button type="button" className="a-btn a-sm" onClick={() => snakePick(item.id)}>{L(`Velg for ${who}`, `Pick for ${who}`)}</button>
        : <span className="a-muted">{L(`${who} ønsker ikke denne`, `${who} does not want this`)}</span>
    }
    if (mode === 'equal' && itemValue(item) === null) return <span className="a-muted">{L('Mangler fordelingsverdi', 'No distribution value')}</span>
    return <span className="a-muted">{L('Ikke fordelt ennå', 'Not distributed yet')}</span>
  }

  const showBar = isAdmin && resolvedCount > 0
  const roundLabel = L(`Runde ${Math.floor(snakePos / Math.max(1, snakeOrderIds.length)) + 1}, valg ${(snakePos % Math.max(1, snakeOrderIds.length)) + 1} av ${snakeOrderIds.length}`,
    `Round ${Math.floor(snakePos / Math.max(1, snakeOrderIds.length)) + 1}, pick ${(snakePos % Math.max(1, snakeOrderIds.length)) + 1} of ${snakeOrderIds.length}`)

  return (
    <div className={`a-side${showBar ? ' a-hasbar' : ''}`}>
      {head}
      <div>{tabs}</div>
      {singles}

      {isAdmin && waiting.length > 0 && (
        <div className="a-box" role="status">
          <p className="a-itxt" style={{ margin: 0 }}>
            <strong>{L(`${count(waiting.length)} venter på svar og fordeles ikke ennå.`, `${count(waiting.length)} ${waiting.length === 1 ? 'is' : 'are'} waiting for answers and not distributed yet.`)}</strong>{' '}
            {L('At noen ikke har svart, regnes ikke som nei takk.', 'Not answering is not counted as no thanks.')}
          </p>
          {undecided.some(u => u.member.user_id === session.user.id) && <Link className="a-btn a-sm" style={{ marginTop: '10px' }} to={`/estate/${id}/gjenstander?vis=venter&visning=en`}>{L('Ta stilling →', 'Decide →')}</Link>}
        </div>
      )}

      {isAdmin && !people.length && (
        <div className="a-box" role="status">
          <p className="a-itxt" style={{ margin: '0 0 6px' }}>{L('Før gjenstandene kan fordeles, må dere legge inn hvem som kan få gjenstander under «Bo og familie».', 'Before the items can be distributed, add who can receive items under «Estate and family».')}</p>
          <Link className="a-linkbtn" to={`/estate/${id}/heirs`}>{L('Gå til «Bo og familie»', 'Go to «Estate and family»')}</Link>
        </div>
      )}

      {!isAdmin && items.length > 0 && (
        <p className="a-itxt">{L('Alle har tatt stilling. Administratoren gjennomfører den metoden dere er blitt enige om, gjerne mens dere er samlet.', 'Everyone has decided. The administrator carries out the method you have agreed on, ideally while you are together.')}</p>
      )}

      {contested.length > 0 && outsideList.length > 0 && (
        <div className="a-note" role="status">
          <p>{L(`${outsideList.map(h => h.name).join(', ')} står på listen, men er ikke med i boet og har ikke kunnet svare. At alle har tatt stilling, gjelder bare dem som er med. Snakk med ${outsideList.length === 1 ? 'hen' : 'dem'}, eller inviter ${outsideList.length === 1 ? 'hen' : 'dem'}, før dere fordeler.`,
          `${outsideList.map(h => h.name).join(', ')} ${outsideList.length === 1 ? 'is' : 'are'} on the list, but ${outsideList.length === 1 ? 'has' : 'have'} not joined the estate and could not answer. «Everyone has decided» only covers those who have joined. Talk to them, or invite them, before you distribute.`)}</p>
          {isAdmin && items.length > 0 && (
            <label style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', marginTop: '8px' }}>
              <input type="checkbox" checked={talkedOutside} onChange={e => setTalkedOutside(e.target.checked)} />
              <span>{L(`Vi har snakket med ${outsideNames}, og de ønsker ikke disse gjenstandene`, `We have talked to ${outsideNames}, and they do not want these items`)}</span>
            </label>
          )}
        </div>
      )}
      {contested.length > 0 && <MethodBand mode={mode} onPick={isAdmin && items.length ? setMode : undefined} />}

      {(contested.length > 0 || Object.keys(withdrawn).length > 0) ? (
        <section className="a-sec" aria-labelledby="gjenstandene" style={{ marginTop: '28px' }}>
          <div className="a-eyerow" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <h2 id="gjenstandene">{L('Gjenstandene', 'The items')}</h2>
            {isAdmin && items.length > 0 && (
              <div className="a-rowb">
                {mode === 'lottery' && unclaimedItems.length > 1 && <button type="button" className="a-ghost a-sm" onClick={drawAll} disabled={!!animating || outsideBlocks}>{L('Trekk alle på én gang', 'Draw all at once')}</button>}
                {mode === 'equal' && <button type="button" className="a-ghost a-sm" onClick={() => setResolutions(computeEqualResolutions())}>{L('Foreslå jevn fordeling', 'Propose an even split')}</button>}
                {(resolvedCount > 0 || draftStarted) && mode !== 'equal' && <button type="button" className="a-linkbtn" disabled={!!animating} onClick={() => { setResolutions({}); setSnakePos(0); setDraftStarted(false) }}>{L('Nullstill', 'Reset')}</button>}
              </div>
            )}
          </div>

          {isAdmin && mode === 'snake' && !draftStarted && items.length > 0 && (
            <div className="a-box a-sec" style={{ gap: '12px' }}>
              <h3 style={{ fontSize: '1.125rem' }}>{L('Rekkefølge', 'Picking order')}</h3>
              <p className="a-itxt" style={{ margin: 0 }}>{L('Den som velger sist i én runde, velger først i neste. Slik veksler det hvem som velger først.', 'Whoever chooses last in one round chooses first in the next. That way the first pick alternates.')}</p>
              <ol className="a-order">
                {snakeOrderIds.map((pid, i) => <li key={pid}><span className="a-muted">{i + 1}.</span><Ini name={getPerson(pid)?.name} index={personIndex(pid)} />{getPerson(pid)?.name || '?'}</li>)}
              </ol>
              <div className="a-rowb">
                <button type="button" className="a-ghost" onClick={shuffleSnake}>{L('Tilfeldig rekkefølge', 'Shuffle')}</button>
                <button type="button" className="a-btn" onClick={() => { setSnakePos(nextPickPos(0, items)); setDraftStarted(true) }}>{L('Start valgrundene →', 'Start picking →')}</button>
              </div>
            </div>
          )}

          {isAdmin && mode === 'snake' && draftStarted && (
            <div className="a-turn" role="status">
              {unclaimedItems.length > 0 ? (
                <>
                  <span className="a-muted">{roundLabel}</span>
                  <b>{L(`${firstName(getPerson(currentSnakeUser)?.name || '?')} velger nå`, `${firstName(getPerson(currentSnakeUser)?.name || '?')} is choosing`)}</b>
                  <span>{L('Velg med knappen ved gjenstanden. Man kan bare velge det man selv ønsker.', 'Pick with the button by the item. You can only pick what you want yourself.')}</span>
                  <span className="a-muted">{L('Neste:', 'Next:')} {Array.from({ length: snakeOrderIds.length * 2 }, (_, i) => getSnakeUser(snakePos + 1 + i))
                    .filter(pid => wantsAny(pid, unclaimedItems)).slice(0, 3).map(pid => firstName(getPerson(pid)?.name)).join(', ') || '—'}</span>
                </>
              ) : (
                <>
                  <b>{L('Alle valg er gjort', 'All picks are done')}</b>
                  <span>{L('Bekreft fordelingen nederst for å tildele gjenstandene.', 'Confirm the distribution at the bottom to assign the items.')}</span>
                </>
              )}
            </div>
          )}

          {isAdmin && mode === 'equal' && missingValues.length > 0 && (
            <div className="a-box a-sec" role="status" style={{ gap: '10px' }}>
              <p className="a-itxt" style={{ margin: 0 }}><strong>{L(`${count(missingValues.length)} mangler fordelingsverdi og er ikke med i den jevne fordelingen.`, `${count(missingValues.length)} ${missingValues.length === 1 ? 'lacks' : 'lack'} a distribution value and ${missingValues.length === 1 ? 'is' : 'are'} not included in the even split.`)}</strong>{' '}
                {L('De kan fordeles på annen måte, eller få en fordelingsverdi først. En manglende verdi regnes aldri som 0 kr; 0 kr må settes eksplisitt.', 'They can be divided another way, or be given a distribution value first. A missing value is never counted as 0 kr; 0 kr must be set explicitly.')}</p>
              {canUseAi.length > 0 && <div><button type="button" className="a-btn a-sm" onClick={useAiAsValue} disabled={settingValues}>{L(`Bruk AI-anslaget som fordelingsverdi (${canUseAi.length})`, `Use the AI estimate as distribution value (${canUseAi.length})`)}</button></div>}
              <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: '10px' }}>
                {missingValues.map(it => (
                  <li key={it.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                    <ItemHead item={it} size={72}>
                      <span style={{ fontSize: '0.8125rem' }}>{it.status === 'assigned' ? L('Tildelt tidligere', 'Assigned earlier') : ''}{aiEstimate(it) !== null ? `${it.status === 'assigned' ? ' · ' : ''}${L('AI-anslag', 'AI estimate')} ${formatNOK(aiEstimate(it))}` : ''}</span>
                    </ItemHead>
                    <Link className="a-ghost a-sm" to={`/estate/${id}/item/${it.id}`}>{L(`Sett fordelingsverdi på ${it.title}`, `Set distribution value for ${it.title}`)}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <TalkFirstList items={contested} allItems={allItems} nameOf={nameOf} myUserId={session.user.id} estateId={id} onChanged={load} onToast={onToast}
            withdrawn={withdrawn} setWithdrawn={setWithdrawn} res={isAdmin ? resFor : undefined} meta={valueMeta} indexOf={memberIndex} />

          {isAdmin && mode === 'equal' && items.length > 0 && (
            <section className="a-sec" aria-labelledby="jevn-forslag" style={{ marginTop: '12px' }}>
              <h3 id="jevn-forslag" style={{ fontSize: '1.125rem' }}>{L('Slik blir summene', 'The resulting totals')}</h3>
              <table className="a-tbl">
                <thead><tr><th>{L('Arving', 'Heir')}</th><th>{L('Får her', 'Gets here')}</th><th className="a-num">{L('Totalt', 'Total')}</th></tr></thead>
                <tbody>
                  {memberTotals.map(m => (
                    <tr key={m.id}>
                      <td><Ini name={m.name} index={m.index} /> {m.name}</td>
                      <td>{m.assignedItems.length ? m.assignedItems.map(i => i.title).join(', ') : <span className="a-muted">{L('Ingenting', 'Nothing')}</span>}</td>
                      <td className="a-num">{formatNOK(m.total) || '—'}{m.earlier > 0 && <><br /><span className="a-muted">{L('inkl.', 'incl.')} {formatNOK(m.earlier)} {L('tildelt tidligere', 'assigned earlier')}</span></>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="a-note">
                {L('Forslag til jevn fordeling – beslutningsstøtte, ikke en fasit. Gjenstandene med fordelingsverdi sorteres etter synkende verdi, og neste gjenstand går til den av de interesserte som har lavest sum så langt, medregnet det hver arving allerede har fått. Fordelingsverdiene er foreslåtte til dere har godkjent fordelingen.',
                  'A proposal for an equal distribution – decision support, not a final answer. Items with a distribution value are sorted by descending value, and the next item goes to the interested heir with the lowest sum so far, including what each heir has already received. The distribution values are proposals until you have approved the distribution.')}
                {' '}{weights
                  ? L('Fordelingen er vektet etter arveandelene dere har bekreftet.', 'The distribution is weighted by the inheritance shares you have confirmed.')
                  : L('Alle regnes likt; arveandeler brukes bare når administrator har bekreftet at de gjelder innbo og løsøre (under «Bo og familie»).', 'Everyone counts equally; inheritance shares are only used when the administrator has confirmed that they apply to household contents (under «Estate and family»).')}
              </p>
            </section>
          )}
        </section>
      ) : (
        <p className="a-empty">{L('Ingen gjenstander ønskes av flere.', 'No items are wanted by several.')}</p>
      )}

      {showBar && (
        <div className="a-applybar" role="region" aria-label={L('Bekreft fordelingen', 'Confirm the distribution')}>
          <div>
            <div>
              <strong>{L(`${resolvedCount} av ${items.length} gjenstander løst`, `${resolvedCount} of ${items.length} items resolved`)}</strong>
              {!allResolved && <p>{L('Resten forblir ufordelt til neste runde', 'The rest stay undistributed until the next round')}</p>}
            </div>
            <button type="button" className="a-btn" onClick={apply} disabled={applying || !!animating || outsideBlocks}>
              {applying ? L('Tildeler…', 'Assigning…') : L(`Bekreft og tildel (${resolvedCount})`, `Confirm and assign (${resolvedCount})`)}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

