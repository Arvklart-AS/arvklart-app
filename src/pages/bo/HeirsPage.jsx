// «Arvinger» (/estate/:id/heirs): personene i boet med relasjon, e-post og andel. E-posten styrer hvem som kan bli med,
// og hvem som godkjenner fordelingen, står her (DecidersPanel).
import { useEffect, useRef, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase, getEstateMembers } from '../../lib/supabase'
import { WIZARD_TAG } from '../../lib/bo/wizardEstate'
import DecidersPanel from '../../components/arvinger/DecidersPanel'
import PriorGiftsPanel from '../../components/arvinger/PriorGiftsPanel'
import { L, locale } from '../../lib/oversettelse/lang'
import { Modal } from '../../components/felles/UI'
import { StepTop, PageHead, Ini } from '../../components/felles/Steps'
import { itemValue } from '../../lib/fordeling/distribution'
import { parseNOK } from '../../lib/oversettelse/format'
import InviteCard from '../../components/arvinger/InviteCard'
import { SPOUSE, COHABITANT, SPOUSE_UNCLEAR, isSpouseRelationship } from '../../lib/fordeling/ownership'

// Ektefelle/registrert partner og samboer er egne valg (ulike regler for innboet, src/lib/fordeling/ownership.js). Den
// eldre verdien «Ektefelle / Partner» (også fra arveveiviseren) kan ikke velges, vises som ikke avklart, og
// administrator bes velge en av de to.
const RELATIONSHIPS = ['Barn', SPOUSE, COHABITANT, 'Søsken', 'Forelder', 'Barnebarn', 'Bobestyrer', 'Advokat', 'Rådgiver', 'Annen']
// Relasjonen lagres på norsk (også fra arveveiviseren) og oversettes bare ved visning
const RELATIONSHIP_EN = { 'Barn': 'Child', [SPOUSE]: 'Spouse / registered partner', [COHABITANT]: 'Cohabitant', 'Søsken': 'Sibling', 'Forelder': 'Parent', 'Barnebarn': 'Grandchild', 'Bobestyrer': 'Estate administrator', 'Advokat': 'Lawyer', 'Rådgiver': 'Adviser', 'Annen': 'Other' }
const relLabel = r => r === SPOUSE_UNCLEAR ? L('Ektefelle eller samboer – ikke avklart', 'Spouse or cohabitant – not clarified') : L(r, RELATIONSHIP_EN[r] || r)
const normEmail = e => (e || '').trim().toLowerCase()
const isEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

export default function HeirsPage({ session, profile, onToast, isDemo }) {
  const [sharesConfirmed, setSharesConfirmed] = useState(false)
  const [savedMode, setSavedMode] = useState('equal')
  const { id } = useParams()
  const navigate = useNavigate()
  const [heirs, setHeirs] = useState([])
  const [items, setItems] = useState([]) // tildelte gjenstander, for «Per gjenstand» i kalkulatoren
  const [totalValue, setTotalValue] = useState('')
  const [splitMode, setSplitMode] = useState('equal')
  const [showAdd, setShowAdd] = useState(false)
  const [newHeir, setNewHeir] = useState({ name: '', email: '', relationship: 'Barn', notes: '', percentage: '' })
  const [myRole, setMyRole] = useState('member')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [inviteCode, setInviteCode] = useState('')
  const [memberEmails, setMemberEmails] = useState([])
  const [memberList, setMemberList] = useState([])
  const [copied, setCopied] = useState('')
  const [emailEdit, setEmailEdit] = useState(null)
  const [confirmHeir, setConfirmHeir] = useState(null)
  const [invitee, setInvitee] = useState(null) // arvingen invitasjonskortet gjelder
  const [estateName, setEstateName] = useState('')
  const [selfAdd, setSelfAdd] = useState(false) // skjemaet legger inn administratoren selv, og kobler kontoen etterpå
  const [adding, setAdding] = useState(false)
  const nameRef = useRef(null)
  // Når skjemaet åpnes, havner fokus i navnefeltet (og feltet vises), uansett hvor på siden man trykket
  useEffect(() => { if (showAdd) { nameRef.current?.focus(); nameRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }) } }, [showAdd])

  const load = async () => {
    const [{ data: hs }, { data: mem }, { data: es }, { data: members }, { data: its }] = await Promise.all([
      supabase.from('heirs').select('*').eq('estate_id', id).order('created_at'),
      supabase.from('estate_members').select('role').eq('estate_id', id).eq('user_id', session.user.id).single(),
      supabase.from('estates').select('name, total_value, split_mode, invite_code, shares_confirmed').eq('id', id).single(),
      getEstateMembers(id),
      supabase.from('items').select('id, status, assigned_heir_id, agreed_value').eq('estate_id', id),
    ])
    setHeirs(hs || [])
    setItems(its || [])
    setMyRole(mem?.role || 'member')
    setInviteCode(es?.invite_code || '')
    setEstateName(es?.name || '')
    setMemberEmails((members || []).map(m => normEmail(m.profiles?.email)).filter(Boolean))
    setMemberList(members || [])
    if (es?.total_value) setTotalValue(es.total_value.toString())
    if (es?.split_mode) setSplitMode(es.split_mode)
    setSharesConfirmed(!!es?.shares_confirmed)
    setSavedMode(es?.split_mode || 'equal')
    setLoading(false)
  }

  useEffect(() => { load() }, [id])

  // Arvinger og e-postene deres styrer hvem som kan bli med i boet, så bare admin endrer dem.
  const canEdit = myRole === 'admin' && !isDemo

  // Arveandelene brukes i fordelingen av innbo og løsøre bare når administrator har bekreftet at de gjelder
  // (confirm_shares, logges). Databasen sjekker at de summerer til 100 og nullstiller ved endringer.
  const setConfirmed = async (confirmed) => {
    const { error } = await supabase.rpc('confirm_shares', { p_estate: id, p_confirmed: confirmed })
    if (error) { onToast?.(L('Kunne ikke bekrefte. Lagre andelene først, og sjekk at de summerer til 100 %.', 'Could not confirm. Save the shares first and check that they add up to 100%.'), 'error'); return }
    onToast?.(confirmed ? L('Andelene brukes når innbo og løsøre fordeles', 'The shares are used when the household contents are divided') : L('Bekreftelsen er trukket', 'The confirmation has been withdrawn'))
    load()
  }

  const saveSettings = async () => {
    setSaving(true)
    const { error } = await supabase.from('estates').update({ total_value: parseNOK(totalValue) || null, split_mode: splitMode }).eq('id', id)
    let failed = Boolean(error)
    if (!error && splitMode === 'custom') {
      for (const heir of heirs) {
        const { error: heirError } = await supabase.from('heirs').update({ percentage: parseFloat(heir.percentage) || 0 }).eq('id', heir.id)
        if (heirError) failed = true
      }
    }
    setSaving(false)
    onToast?.(failed ? L('Kunne ikke lagre alle innstillingene', 'Could not save all the settings') : L('Innstillingene er lagret', 'The settings have been saved'), failed ? 'error' : 'success')
    load()
  }

  const addHeir = async () => {
    if (!newHeir.name.trim() || adding) return
    const email = normEmail(newHeir.email)
    if (email && !isEmail(email)) { onToast?.(L('Ugyldig e-postadresse', 'Invalid email address'), 'error'); return }
    setAdding(true)
    if (selfAdd) {
      // Hent listen på nytt rett før: står e-posten der allerede (f.eks. etter et dobbeltklikk), lages ingen ny rad
      const { data: now } = await supabase.from('heirs').select('id, email').eq('estate_id', id)
      if ((now || []).some(h => normEmail(h.email) === email)) {
        setAdding(false); setSelfAdd(false); setShowAdd(false)
        onToast?.(L('Du står allerede på listen. Koble kontoen din til deg selv.', 'You are already on the list. Link your account to yourself.'), 'error')
        load()
        return
      }
    }
    const { error } = await supabase.from('heirs').insert({ ...newHeir, email: email || null, estate_id: id, percentage: parseFloat(newHeir.percentage) || 0 })
    if (error) { setAdding(false); onToast?.(L('Kunne ikke legge til arving: ', 'Could not add heir: ') + error.message, 'error'); return }
    if (selfAdd) {
      // Koblingen gjøres av databasen (join_estate), med samme e-postkontroll som når en arving blir med.
      // Feiler den, står personen på listen uten kobling, og «Dette er meg» kan prøves igjen.
      const { error: linkError } = await supabase.rpc('join_estate', { p_code: inviteCode })
      if (linkError) onToast?.(L('Du er lagt til på listen, men kontoen ble ikke koblet. Trykk «Dette er meg – koble kontoen» for å prøve igjen.', 'You have been added to the list, but your account was not linked. Tap «This is me – link my account» to try again.'), 'error')
      else onToast?.(L('Du står nå på listen, og kontoen din er koblet', 'You are now on the list, and your account is linked'))
    } else {
      onToast?.(L(`${newHeir.name.trim()} er lagt til`, `${newHeir.name.trim()} has been added`))
      // Neste steg vises der og da: send invitasjonen (ikke bare en melding som forsvinner)
      if (email) setInvitee({ name: newHeir.name.trim(), email })
    }
    setAdding(false)
    setSelfAdd(false)
    setNewHeir({ name: '', email: '', relationship: 'Barn', notes: '', percentage: '' })
    setShowAdd(false)
    load()
  }

  // Er administratoren selv på listen? Leses fra databasen ved hver lasting.
  const myEmail = normEmail(session.user.email)
  const myHeir = heirs.find(h => h.user_id === session.user.id)
  const sameEmail = myEmail ? heirs.filter(h => normEmail(h.email) === myEmail) : []
  const selfState = myHeir ? 'linked'
    : sameEmail.length > 1 ? 'ambiguous'
    : sameEmail.length === 1 ? (sameEmail[0].user_id ? 'taken' : 'link')
    : 'absent'
  const linkSelf = async () => {
    if (adding) return
    setAdding(true)
    const { error } = await supabase.rpc('join_estate', { p_code: inviteCode })
    setAdding(false)
    if (error) onToast?.(L('Kunne ikke koble kontoen. Prøv igjen.', 'Could not link the account. Please try again.'), 'error')
    else onToast?.(L('Kontoen din er koblet til deg på listen', 'Your account is linked to you on the list'))
    load()
  }
  const startSelfAdd = () => {
    setSelfAdd(true)
    setNewHeir({ name: profile?.display_name || '', email: myEmail, relationship: 'Barn', notes: '', percentage: '' })
    setShowAdd(true)
  }
  // Samme standard som databasen setter for alle nye personer på listen (guard_heir_insert)
  const advisorRole = ['Bobestyrer', 'Advokat', 'Rådgiver'].includes(newHeir.relationship)

  const saveEmail = async () => {
    const email = normEmail(emailEdit.value)
    if (email && !isEmail(email)) { onToast?.(L('Ugyldig e-postadresse', 'Invalid email address'), 'error'); return }
    const { error } = await supabase.from('heirs').update({ email: email || null }).eq('id', emailEdit.id)
    if (error) { onToast?.(L('Kunne ikke lagre e-post: ', 'Could not save email: ') + error.message, 'error'); return }
    setEmailEdit(null)
    load()
  }

  // «Ektefelle / Partner» avklares til ektefelle/registrert partner eller samboer (bare administrator, RLS)
  const saveRelationship = async (heir, relationship) => {
    const { error } = await supabase.from('heirs').update({ relationship }).eq('id', heir.id)
    if (error) { onToast?.(L('Kunne ikke lagre relasjonen. Prøv igjen.', 'Could not save the relationship. Please try again.'), 'error'); return }
    onToast?.(L(`${heir.name} er registrert som ${relLabel(relationship).toLowerCase()}`, `${heir.name} is registered as ${relLabel(relationship).toLowerCase()}`))
    load()
  }

  const copy = (what, text) => {
    navigator.clipboard?.writeText(text)
    setCopied(what)
    setTimeout(() => setCopied(''), 2000)
  }
  const inviteUrl = inviteCode ? `${window.location.origin}/join/${inviteCode}` : ''

  const removeHeir = async (heirId) => {
    setConfirmHeir(null)
    const { error } = await supabase.from('heirs').delete().eq('id', heirId)
    // Sperrene i databasen gir en forklaring: tidligere gaver, en testamentert gjenstand eller et krav på eierskap
    // står på personen
    const msg = error?.message || ''
    if (error) onToast?.(/gaver/i.test(msg)
      ? L('Personen har registrerte tidligere gaver. Fjern gavene først.', 'The person has registered earlier gifts. Remove the gifts first.')
      : /testament/i.test(msg)
        ? L('Personen står som mottaker av en testamentert gjenstand. Fjern merket først.', 'The person is the recipient of an item left by will. Remove the mark first.')
        : /krav/i.test(msg)
          ? L('Personen har gjort krav på en gjenstand, og kravet står i historikken. Personen kan derfor ikke fjernes fra listen.', 'The person has claimed an item, and the claim is part of the history. The person therefore cannot be removed from the list.')
          : L('Kunne ikke fjerne arvingen', 'Could not remove the heir'), 'error')
    load()
  }

  const updateLocalPercentage = (heirId, val) => {
    setHeirs(prev => prev.map(h => h.id === heirId ? { ...h, percentage: val } : h))
  }

  const total = parseNOK(totalValue) || 0
  const equalShare = heirs.length > 0 ? total / heirs.length : 0
  const totalCustom = heirs.reduce((a, h) => a + (parseFloat(h.percentage) || 0), 0)
  const customValid = Math.abs(totalCustom - 100) < 0.1


  const formatMoney = (n) => {
    if (n === null || isNaN(n)) return '—'
    return new Intl.NumberFormat(locale(), { style: 'currency', currency: 'NOK', maximumFractionDigits: 0 }).format(n)
  }

  if (loading) return <div className="a-side"><p className="a-muted" role="status">{L('Laster…', 'Loading…')}</p></div>

  const joinedOf = h => Boolean(h.user_id) || (h.email && memberEmails.includes(normEmail(h.email)))
  const cardsClass = `a-hcards n${Math.min(Math.max(heirs.length, 1), 4)}`
  const openAdd = () => { setSelfAdd(false); setNewHeir({ name: '', email: '', relationship: 'Barn', notes: '', percentage: '' }); setShowAdd(!showAdd || selfAdd) }
  const closeAdd = () => { setShowAdd(false); setSelfAdd(false) }

  // «Per gjenstand»: verdien av gjenstandene hver person er tildelt så langt (fordelingsverdien; uten verdi teller ikke)
  const perItem = Object.fromEntries(heirs.map(h => [h.id, 0]))
  for (const it of items) if (it.assigned_heir_id && it.assigned_heir_id in perItem) perItem[it.assigned_heir_id] += itemValue(it) || 0
  const perItemSum = Object.values(perItem).reduce((a, b) => a + b, 0)
  const rows = heirs.map(h => {
    if (splitMode === 'assigned') return { h, pct: perItemSum ? `${(perItem[h.id] / perItemSum * 100).toLocaleString(locale(), { maximumFractionDigits: 1 })} %` : '–', amount: perItem[h.id] }
    if (splitMode === 'custom') return { h, pct: null, amount: total ? total * ((parseFloat(h.percentage) || 0) / 100) : null }
    return { h, pct: `${(100 / heirs.length).toLocaleString(locale(), { maximumFractionDigits: 1 })} %`, amount: total ? equalShare : null }
  })

  const field = (id, label, input) => <div className="a-f"><label htmlFor={id}>{label}</label>{input}</div>
  const addForm = (
    <div className="a-addc">
      {!selfAdd && <p className="a-lab">{L('Alternativ 2', 'Option 2')}</p>}
      <h3>{selfAdd ? L('Legg meg til på listen', 'Add me to the list') : L('Legg til og inviter', 'Add and invite')}</h3>
      {!selfAdd && <p className="a-muted">{L('Skriv inn navn og e-post. Etterpå får du en ferdig invitasjon å sende, og arvingen blir med ved å logge inn med denne e-posten.', 'Enter name and email. Then you get a ready-made invitation to send, and the heir joins by logging in with this email.')}</p>}
      <div className="a-hform">
        {field('heirs-f2', L('Fullt navn *', 'Full name *'), <input id="heirs-f2" className="a-inp" ref={nameRef} value={newHeir.name} onChange={e => setNewHeir(p => ({ ...p, name: e.target.value }))} placeholder={L('f.eks. Kari Hansen', 'e.g. Jane Smith')} maxLength={100} autoComplete="off" />)}
        {field('heirs-f3', L('E-post (den arvingen logger inn med)', 'Email (the one the heir logs in with)'), <input id="heirs-f3" className="a-inp" type="email" value={newHeir.email} readOnly={selfAdd} onChange={e => setNewHeir(p => ({ ...p, email: e.target.value }))} placeholder={L('kari@epost.no', 'jane@email.com')} maxLength={254} autoComplete="off" />)}
        {field('heirs-f4', L('Relasjon', 'Relationship'), (
          <select id="heirs-f4" className="a-inp" value={newHeir.relationship} onChange={e => setNewHeir(p => ({ ...p, relationship: e.target.value }))}>
            {RELATIONSHIPS.map(r => <option key={r} value={r}>{relLabel(r)}</option>)}
          </select>
        ))}
        {splitMode === 'custom' && field('heirs-f5', L('Andel %', 'Share %'), <input id="heirs-f5" className="a-inp" type="number" min="0" max="100" value={newHeir.percentage} onChange={e => setNewHeir(p => ({ ...p, percentage: e.target.value }))} placeholder={L('f.eks. 25', 'e.g. 25')} />)}
        {field('heirs-f6', L('Notater', 'Notes'), <input id="heirs-f6" className="a-inp" value={newHeir.notes} onChange={e => setNewHeir(p => ({ ...p, notes: e.target.value }))} placeholder={L('Relevante notater…', 'Relevant notes…')} maxLength={500} autoComplete="off" />)}
      </div>
      {selfAdd && (
        <div className="a-box" role="status">
          <strong>{L('Dette betyr det:', 'What this means:')}</strong>
          <ul className="a-ul">
            <li>{advisorRole ? L('Du kan ikke få gjenstander, og du skal ikke godkjenne fordelingen (som for alle med denne rollen).', 'You cannot receive items and will not approve the distribution (as for everyone with this role).') : L('Du kan få gjenstander, og du blir en av dem som må godkjenne fordelingen (som for alle andre på listen).', 'You can receive items, and you become one of those who must approve the distribution (as for everyone else on the list).')}</li>
            {splitMode === 'custom' && <li>{L('Andelen din blir 0 % til du endrer den. De andres andeler endres ikke.', 'Your share will be 0% until you change it. The others\' shares are not changed.')}</li>}
            {sharesConfirmed && <li>{L('Bekreftelsen av arveandelene nullstilles, fordi listen endres.', 'The confirmation of the shares is reset, because the list changes.')}</li>}
            <li>{L('Har dere lagt frem et forslag til fordeling, blir det utdatert og må legges frem på nytt.', 'If you have proposed a distribution, it becomes outdated and must be proposed again.')}</li>
          </ul>
        </div>
      )}
      <div className="a-rowb">
        <button type="button" className="a-btn" onClick={addHeir} disabled={!newHeir.name.trim() || adding}>{selfAdd ? L('Legg meg til', 'Add me') : L('Legg til arving', 'Add heir')}</button>
        <button type="button" className="a-ghost" onClick={closeAdd}>{L('Avbryt', 'Cancel')}</button>
      </div>
    </div>
  )

  return (
    <div className="a-side">
      <StepTop estateId={id} userId={session.user.id} isDemo={isDemo} step={1} />
      <PageHead eye={L('Steg 1', 'Step 1')} title={L('Bo og familie', 'Estate and family')}
        intro={L('Her legger dere grunnlaget før fordelingen starter. Legg inn arvingene og inviter dem, slik at alle kan logge inn og være med. Kalkulatoren viser omtrent hvor mye hver arving får av boet.',
          'This is where you lay the groundwork before the distribution starts. Add the heirs and invite them, so everyone can log in and take part. The calculator shows roughly how much each heir gets of the estate.')} />

      <section className="a-sec" aria-labelledby="arvingene">
        <div className="a-head">
          <h2 id="arvingene">{L('Arvingene', 'The heirs')}</h2>
          {canEdit && <button type="button" className="a-ghost" onClick={openAdd} aria-expanded={showAdd && !selfAdd} aria-controls="add-heir-form">{L('+ Legg til arving', '+ Add heir')}</button>}
        </div>

        {/* Administratoren selv på listen: brukerrollen gir ingen rett til gjenstander eller til å godkjenne */}
        {canEdit && !showAdd && (
          <div role="status" className="a-box a-self">
            {selfState === 'linked' && L(`Du står på listen som ${myHeir.name}.`, `You are on the list as ${myHeir.name}.`)}
            {selfState === 'link' && <>
              <span>{L(`E-posten din står på ${sameEmail[0].name}. Er det deg, kobler du kontoen så du kan få gjenstander og godkjenne fordelingen.`, `Your email is on ${sameEmail[0].name}. If that is you, link your account so you can receive items and approve the distribution.`)}</span>
              <button type="button" className="a-btn a-sm" onClick={linkSelf} disabled={adding}>{L('Dette er meg – koble kontoen', 'This is me – link my account')}</button>
            </>}
            {selfState === 'ambiguous' && L('E-posten din står på flere personer på listen, så Arvklart kan ikke vite hvem av dem du er. Rett e-posten på den som ikke er deg.', 'Your email is on several people on the list, so Arvklart cannot tell which of them you are. Correct the email on the one who is not you.')}
            {selfState === 'taken' && L(`E-posten din står på ${sameEmail[0].name}, som er koblet til en annen konto. Rett e-posten hvis det er feil.`, `Your email is on ${sameEmail[0].name}, who is linked to another account. Correct the email if this is wrong.`)}
            {selfState === 'absent' && <>
              <span>{L('Du står ikke på listen. Skal du selv få gjenstander eller godkjenne fordelingen, må du stå der. Å være administrator gir ingen rett til gjenstander.', 'You are not on the list. If you are to receive items or approve the distribution, you must be on it. Being administrator gives no right to items.')}</span>
              <button type="button" className="a-ghost a-sm" onClick={startSelfAdd}>{L('Legg meg til på listen', 'Add me to the list')}</button>
            </>}
          </div>
        )}

        {/* Legg til: del koden, eller legg inn navn og e-post og send en ferdig invitasjon */}
        {showAdd && canEdit && (
          <div id="add-heir-form" className={selfAdd ? 'a-addp a-en' : 'a-addp'}>
            {!selfAdd && (
              <div className="a-addc">
                <p className="a-lab">{L('Alternativ 1', 'Option 1')}</p>
                <h3>{L('Del koden', 'Share the code')}</h3>
                <p className="a-muted">{L('Står arvingen på listen med e-posten sin, kan du sende koden eller lenken på SMS eller e-post. Arvingen logger inn med den e-posten og skriver inn koden.', 'If the heir is on the list with their email, you can send the code or link by text message or email. The heir logs in with that email and enters the code.')}</p>
                {inviteCode ? (
                  <div className="a-code">
                    <span>{inviteCode}</span>
                    <button type="button" className="a-btn" onClick={() => copy('code', inviteCode)}>{copied === 'code' ? L('Kopiert ✓', 'Copied ✓') : L('Kopier kode', 'Copy code')}</button>
                    <button type="button" className="a-linkbtn" onClick={() => copy('link', inviteUrl)}>{copied === 'link' ? L('Kopiert ✓', 'Copied ✓') : L('Kopier lenke', 'Copy link')}</button>
                  </div>
                ) : <p className="a-note">{L('Boet har ingen invitasjonskode ennå. Den lages under «Administrer boet».', 'The estate has no invitation code yet. It is created under «Manage the estate».')}</p>}
              </div>
            )}
            {addForm}
            {!selfAdd && <button type="button" className="a-linkbtn a-addx" onClick={closeAdd}>{L('Lukk', 'Close')}</button>}
          </div>
        )}

        {heirs.some(h => h.notes?.startsWith(WIZARD_TAG)) && (
          <div className="a-box a-self">
            <span>{L('Arvingene og prosentene er beregnet i arveveiviseren etter arveloven. Endrer du svarene der og lagrer på nytt, oppdateres de automatisk.',
              'The heirs and percentages were calculated in the inheritance guide under the Norwegian Inheritance Act. If you change your answers there and save again, they are updated automatically.')}</span>
            {canEdit && <button type="button" className="a-ghost a-sm" onClick={() => navigate(`/estate/${id}/guide`)}>{L('Endre svarene i veiviseren', 'Change the answers in the guide')}</button>}
          </div>
        )}

        {invitee && canEdit && inviteUrl && (
          <InviteCard heir={invitee} estateName={estateName} inviteUrl={inviteUrl} onClose={() => setInvitee(null)} />
        )}

        {heirs.length === 0 ? (
          <div className="a-empty">
            <p>{canEdit ? L('Ingen arvinger lagt til ennå.', 'No heirs added yet.') : L('Administratoren har ikke lagt inn arvinger ennå.', 'The administrator has not added any heirs yet.')}</p>
            {canEdit && !showAdd && <button type="button" className="a-btn" onClick={openAdd}>{L('Legg til den første arvingen', 'Add the first heir')}</button>}
          </div>
        ) : (
          <div className={cardsClass}>
            {heirs.map(heir => {
              const joined = joinedOf(heir)
              return (
                <article key={heir.id} className="a-hcard">
                  <h3 title={heir.name}>{heir.name}</h3>
                  <dl>
                    <div><dt>{L('Relasjon', 'Relationship')}</dt><dd>{relLabel(heir.relationship)}
                      {heir.relationship === SPOUSE_UNCLEAR && canEdit && (
                        <span className="a-rowb" role="group" aria-label={L(`Avklar relasjonen for ${heir.name}`, `Clarify the relationship for ${heir.name}`)} style={{ marginTop: '6px' }}>
                          <button type="button" className="a-ghost a-sm" onClick={() => saveRelationship(heir, SPOUSE)}>{L('Ektefelle / registrert partner', 'Spouse / registered partner')}</button>
                          <button type="button" className="a-ghost a-sm" onClick={() => saveRelationship(heir, COHABITANT)}>{L('Samboer', 'Cohabitant')}</button>
                        </span>
                      )}
                    </dd></div>
                    <div><dt>{L('E-post', 'Email')}</dt><dd>
                      {emailEdit?.id === heir.id ? (
                        <span className="a-hmail">
                          <label className="a-vh" htmlFor={`mail-${heir.id}`}>{L(`E-post for ${heir.name}`, `Email for ${heir.name}`)}</label>
                          <input id={`mail-${heir.id}`} className="a-inp" type="email" autoFocus value={emailEdit.value} onChange={e => setEmailEdit(p => ({ ...p, value: e.target.value }))}
                            onKeyDown={e => { if (e.key === 'Enter') saveEmail(); if (e.key === 'Escape') setEmailEdit(null) }} placeholder={L('kari@epost.no', 'jane@email.com')} maxLength={254} />
                          <span className="a-rowb">
                            <button type="button" className="a-btn a-sm a-lysk" onClick={saveEmail}>{L('Lagre', 'Save')}</button>
                            <button type="button" className="a-hlink" onClick={() => setEmailEdit(null)}>{L('Avbryt', 'Cancel')}</button>
                          </span>
                        </span>
                      ) : (heir.email || <span className="a-hwait">{L('Mangler – kan ikke bli med', 'Missing – cannot join')}</span>)}
                    </dd></div>
                    <div><dt>{L('Status', 'Status')}</dt><dd>
                      {heir.access_removed_at ? <span className="a-hwait">{L('Tilgangen er fjernet', 'Access removed')}</span>
                        : joined ? <span className="a-hok">✓ {L('Har blitt med', 'Has joined')}</span>
                        : heir.email ? <span className="a-hwait">◷ {L('Ikke blitt med ennå', 'Not joined yet')}</span>
                        : <span>{L('Kan ikke bli med uten e-post', 'Cannot join without email')}</span>}
                    </dd></div>
                    <div><dt>{L('Rolle i oppgjøret', 'Role in the settlement')}</dt><dd>
                      <ul className="a-hchk">
                        <li className={heir.must_approve === false ? 'no' : ''}><i aria-hidden="true">{heir.must_approve === false ? '–' : '✓'}</i>{heir.must_approve === false ? L('Godkjenner ikke fordelingen', 'Does not approve the distribution') : L('Godkjenner fordelingen', 'Approves the distribution')}</li>
                        <li className={heir.receives_items === false ? 'no' : ''}><i aria-hidden="true">{heir.receives_items === false ? '–' : '✓'}</i>{heir.receives_items === false ? L('Får ikke gjenstander', 'Does not receive items') : L('Kan få gjenstander', 'Can receive items')}</li>
                      </ul>
                    </dd></div>
                  </dl>
                  {heir.notes && !heir.notes.startsWith(WIZARD_TAG) && <p className="a-hnote">{heir.notes}</p>}
                  {canEdit && emailEdit?.id !== heir.id && (
                    <div className="a-hacts">
                      {heir.email && !joined && inviteUrl && <button type="button" onClick={() => setInvitee({ name: heir.name, email: normEmail(heir.email) })}>{L(`Send invitasjon til ${heir.name}`, `Send invitation to ${heir.name}`)}</button>}
                      {!joined && <button type="button" onClick={() => setEmailEdit({ id: heir.id, value: heir.email || '' })} aria-label={heir.email ? L(`Endre e-post for ${heir.name}`, `Change email for ${heir.name}`) : L(`Legg til e-post for ${heir.name}`, `Add email for ${heir.name}`)}>{heir.email ? L('Endre e-post', 'Change email') : L('Legg til e-post', 'Add email')}</button>}
                      <button type="button" className="slett" onClick={() => setConfirmHeir(heir)} aria-label={L(`Fjern ${heir.name}`, `Remove ${heir.name}`)}>{L('Fjern', 'Remove')}</button>
                    </div>
                  )}
                </article>
              )
            })}
          </div>
        )}
        <p className="a-note">{L('Listen er familiens egen registrering. Arvklart avgjør ikke hvem som har arverett. Er dere usikre, bør dere få juridisk råd.', 'The list is the family\'s own registration. Arvklart does not decide who is entitled to inherit. If you are unsure, get legal advice.')}</p>
      </section>

      {/* Hvem godkjenner fordelingen (F6): beslutningstakere og representanter */}
      <DecidersPanel estateId={id} heirs={heirs} members={memberList} userId={session.user.id} userEmail={session.user.email} inviteCode={inviteCode} isAdmin={myRole === 'admin'} isDemo={isDemo} onChanged={load} onToast={onToast} />

      {/* Tidligere gaver (funn 3): alle kan registrere; ingenting trekkes fra */}
      <PriorGiftsPanel estateId={id} heirs={heirs} members={memberList} userId={session.user.id} isAdmin={myRole === 'admin'} isDemo={isDemo} onToast={onToast} />

      <section className="a-sec" aria-labelledby="kalkulator">
        <h2 id="kalkulator">{L('Fordelingskalkulator', 'Distribution calculator')}</h2>
        <div className="a-calc">
          <div className="a-f">
            <label htmlFor="heirs-f1">{L('Total boverdi (omtrentlig)', 'Total estate value (approximate)')}</label>
            <input id="heirs-f1" className="a-inp a-kort" inputMode="numeric" value={totalValue} onChange={e => setTotalValue(e.target.value)} placeholder={L('f.eks. 500 000', 'e.g. 500,000')} autoComplete="off" />
          </div>
          <div>
            <p className="a-flab" id="hvordan">{L('Hvordan fordele', 'How to split')}</p>
            <div className="a-seg" role="group" aria-labelledby="hvordan">
              {[['equal', L('Lik fordeling', 'Equal split')], ['custom', L('Egendefinert %', 'Custom %')], ['assigned', L('Per gjenstand', 'Per item')]].map(([k, label]) => (
                <button key={k} type="button" aria-pressed={splitMode === k} onClick={() => setSplitMode(k)}>{label}</button>
              ))}
            </div>
          </div>
        </div>
        {heirs.length > 0 && (
          <table className="a-tbl">
            <thead><tr><th scope="col">{L('Arving', 'Heir')}</th><th scope="col" className="a-num">{L('Andel', 'Share')}</th><th scope="col" className="a-num">{L('Beløp', 'Amount')}</th></tr></thead>
            <tbody>
              {rows.map(({ h, pct, amount }, i) => (
                <tr key={h.id}>
                  <td><Ini name={h.name} index={i} /> {h.name}</td>
                  <td className="a-num">
                    {splitMode === 'custom'
                      ? (canEdit
                        ? <><input className="a-inp a-pct" type="number" min="0" max="100" value={h.percentage ?? ''} onChange={e => updateLocalPercentage(h.id, e.target.value)} aria-label={L(`Prosent for ${h.name}`, `Percentage for ${h.name}`)} /> %</>
                        : `${(parseFloat(h.percentage) || 0).toLocaleString(locale())} %`)
                      : pct}
                  </td>
                  <td className="a-num">{amount === null ? '–' : formatMoney(amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {splitMode === 'custom' && heirs.length > 0 && (
          <p className={customValid ? 'a-note' : 'a-note a-warn'} role="status">
            {customValid ? L('Prosentene summerer seg til 100.', 'The percentages add up to 100.') : L(`Prosentene summerer seg til ${totalCustom.toLocaleString(locale(), { maximumFractionDigits: 1 })} %, ikke 100 %.`, `The percentages add up to ${totalCustom.toLocaleString(locale(), { maximumFractionDigits: 1 })}%, not 100%.`)}
          </p>
        )}
        {splitMode === 'assigned' && (
          <p className="a-note">{perItemSum ? L('Regnet ut fra fordelingsverdien av gjenstandene hver arving er tildelt så langt. Gjenstander uten fordelingsverdi er ikke med.', 'Calculated from the distribution value of the items each heir has been assigned so far. Items without a distribution value are not included.') : L('Ingen gjenstander med fordelingsverdi er tildelt ennå, så denne beregningen blir først meningsfull etter steg 3.', 'No items with a distribution value have been assigned yet, so this calculation only becomes meaningful after step 3.')}</p>
        )}
        {canEdit && (
          <div className="a-rowb">
            <button type="button" className="a-btn" onClick={saveSettings} disabled={saving}>{saving ? L('Lagrer…', 'Saving…') : L('Lagre innstillinger', 'Save settings')}</button>
          </div>
        )}
        {splitMode === 'custom' && savedMode === 'custom' && heirs.length > 0 && customValid && (
          <div role="status" className="a-box a-self">
            <span>{sharesConfirmed
              ? L('Bekreftet: andelene brukes som beslutningsstøtte når innbo og løsøre fordeles (jevn fordeling vektes etter dem).', 'Confirmed: the shares are used as decision support when the household contents are divided (the equal distribution is weighted by them).')
              : L('Gjelder disse andelene også fordelingen av innbo og løsøre? Først når administrator har bekreftet det, vektes jevn fordeling etter dem, og oversikten viser avvik fra andelene. Ellers regner jevn fordeling alle likt, og ingen avvik vises.', 'Do these shares also apply to the household contents? Only when the administrator has confirmed it is the equal distribution weighted by them, and the overview shows deviations from the shares. Otherwise the equal distribution counts everyone the same, and no deviations are shown.')}</span>
            {/* Med ektefelle eller samboer er andelene av arven ikke andeler av innboet (arveloven §§ 109, 113–114) */}
            {heirs.some(h => isSpouseRelationship(h.relationship)) && (
              <span className="a-note" style={{ display: 'block' }}>{L('Med ektefelle eller samboer gjelder egne regler for innboet. I et felleseie er halvparten ektefellens og ikke arv, og gjenlevende ektefelle eller samboer kan ha rett til å overta innbo fra den felles boligen (arveloven §§ 109, 113 og 114). Prosentene fra arveveiviseren er andeler av arven, ikke av innboet. Er dere usikre, spør tingretten eller en advokat før dere bekrefter.',
                'With a spouse or cohabitant, special rules apply to the household contents. In community property, half belongs to the spouse and is not inheritance, and a surviving spouse or cohabitant may have the right to take over contents from the shared home (Inheritance Act §§ 109, 113 and 114). The percentages from the inheritance guide are shares of the inheritance, not of the contents. If you are unsure, ask the district court or a lawyer before you confirm.')}</span>
            )}
            {canEdit && (
              <button type="button" className={sharesConfirmed ? 'a-ghost a-sm' : 'a-btn a-sm'} onClick={() => setConfirmed(!sharesConfirmed)}>
                {sharesConfirmed ? L('Trekk bekreftelsen', 'Withdraw the confirmation') : L('Bekreft at andelene gjelder innbo og løsøre', 'Confirm that the shares apply to the household contents')}
              </button>
            )}
          </div>
        )}
        <p className="a-note">{L('Beregningen er bare til informasjon og er ikke juridisk eller økonomisk rådgivning. Det er administratoren som velger og lagrer fordelingsmåten.', 'The calculation is for information only and is not legal or financial advice. The administrator chooses and saves how to split.')}</p>
      </section>

      {confirmHeir && (
        <Modal onClose={() => setConfirmHeir(null)} labelledBy="remove-heir-title" maxWidth={400}>
            <h3 id="remove-heir-title" style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#2A1D14', marginBottom:'8px' }}>{L(`Fjerne ${confirmHeir.name}?`, `Remove ${confirmHeir.name}?`)}</h3>
            <p style={{ fontSize:'0.875rem', color:'#2A1D14', lineHeight:1.6 }}>{L('Arvingen fjernes fra listen. Med en e-post på listen kan arvingen bli med i boet; uten kan de ikke det. Allerede innmeldte medlemmer fjernes under «Administrer».', 'The heir is removed from the list. With an email on the list the heir can join the estate; without it they cannot. Members who have already joined are removed under «Manage».')}</p>
            <div style={{ display:'flex', gap:'10px', marginTop:'20px' }}>
              <button onClick={() => setConfirmHeir(null)} className="a-ghost" style={{ flex:1 }}>{L('Avbryt', 'Cancel')}</button>
              <button onClick={() => removeHeir(confirmHeir.id)} className="a-btn a-slett" style={{ flex:1 }}>{L('Fjern', 'Remove')}</button>
            </div>
        </Modal>
      )}
    </div>
  )
}
