// «Administrer» (/estate/:id/admin): invitasjon, medlemmer, merkevare og avslutning av boet. Bare for administrator.
import { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getEstate, getEstateMembers, updateEstate, supabase } from '../../lib/supabase'
import { usePlan } from '../../hooks/usePlan'
import { uploadEstateImage } from '../../lib/bilder/images'
import { Avatar, Card, Overline } from '../../components/felles/UI'
import { L, locale } from '../../lib/oversettelse/lang'
import StoredImage from '../../components/felles/StoredImage'
import { APP_HOME } from '../../lib/navigasjon/routes'
import { Back } from '../../components/felles/Steps'

const genCode = () => Math.random().toString(36).substring(2, 8).toUpperCase()

// Tekstfargen i forhåndsvisningen av merkevarefargen: lys tekst på mørk farge, mørk tekst på lys
const brandText = c => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return '#F4F2EB'; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255 > 0.55 ? '#2A1D14' : '#F4F2EB' }

export default function AdminPage({ session, profile, onToast }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [estate, setEstate] = useState(null)
  const [members, setMembers] = useState([])
  const [brandColor, setBrandColor] = useState('#1F221E')
  const [saving, setSaving] = useState(false)
  const [logoFile, setLogoFile] = useState(null)
  const [logoPreview, setLogoPreview] = useState(null)
  const [copied, setCopied] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(null)
  const [confirmClose, setConfirmClose] = useState(false)
  const [removed, setRemoved] = useState([]) // personer på listen som er fjernet fra boet (heirs.access_removed_at)
  const logoRef = useRef()
  const { can } = usePlan()

  const load = async () => {
    const [{ data: est }, { data: mems }, { data: gone }] = await Promise.all([
      getEstate(id),
      getEstateMembers(id),
      supabase.from('heirs').select('id, name, email, access_removed_at').eq('estate_id', id).not('access_removed_at', 'is', null).order('access_removed_at', { ascending: false }),
    ])
    setEstate(est)
    setMembers(mems || [])
    setRemoved((gone || []).filter(h => h.access_removed_at)) // tom før migreringen 20261202120000 er kjørt (kolonnen finnes ikke)
    setLoaded(true)
    setBrandColor(est?.branding_color || '#1F221E')
    setLogoPreview(est?.branding_logo || null)
  }

  useEffect(() => { load() }, [id])

  const inviteUrl = estate ? `${window.location.origin}/join/${estate.invite_code}` : ''

  const copyInvite = () => {
    navigator.clipboard.writeText(inviteUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const regenerateCode = async () => {
    // Koden er unik; prøv på nytt hvis den tilfeldigvis er tatt
    for (let attempt = 0; attempt < 3; attempt++) {
      const { error } = await updateEstate(id, { invite_code: genCode() })
      if (!error) { onToast(L('Invitasjonslenke fornyet ✓', 'Invite link renewed ✓')); load(); return }
      if (error.code !== '23505') break
    }
    onToast(L('Kunne ikke fornye invitasjonskoden', 'Could not renew the invite code'), 'error')
  }

  const saveBranding = async () => {
    setSaving(true)
    try {
      let logoUrl = estate.branding_logo
      if (logoFile) logoUrl = await uploadEstateImage(logoFile, id, 'logo')
      const { error } = await updateEstate(id, { branding_color: brandColor, branding_logo: logoUrl })
      if (error) throw error
      setLogoFile(null)
      onToast(L('Merkevare lagret ✓', 'Branding saved ✓'))
      load()
    } catch {
      onToast(L('Kunne ikke lagre merkevaren', 'Could not save the branding'), 'error')
    }
    setSaving(false)
  }

  const removeMember = async (member) => {
    const { error } = await supabase.rpc('remove_estate_member', { p_estate_id: id, p_user_id: member.user_id })
    setConfirmRemove(null)
    if (error) { onToast(error.message.includes('cannot_remove_owner') ? L('Eieren av boet kan ikke fjernes', 'The owner of the estate cannot be removed') : L('Kunne ikke fjerne medlemmet', 'Could not remove the member'), 'error'); return }
    onToast(L('Medlemmet er fjernet og kan ikke bli med igjen før du gir tilgangen tilbake', 'The member has been removed and cannot rejoin until you restore access'))
    load()
  }

  // Personen blir ikke medlem av seg selv, men kan bli med igjen via invitasjonen (restore_member_access)
  const restoreAccess = async (heir) => {
    const { error } = await supabase.rpc('restore_member_access', { p_heir: heir.id })
    if (error) { onToast(L('Kunne ikke gi tilgangen tilbake', 'Could not restore access'), 'error'); return }
    onToast(L(`${heir.name} kan bli med igjen via invitasjonen`, `${heir.name} can rejoin via the invitation`))
    load()
  }

  // Avsluttede bo oppbevares til de slettes på forespørsel (ingen automatisk sletting, se personvernerklæringen)
  const setClosed = async (closed) => {
    const { error } = await updateEstate(id, closed ? { status: 'closed', closed_at: new Date().toISOString() } : { status: 'active', closed_at: null })
    setConfirmClose(false)
    if (error) { onToast(L('Kunne ikke endre status på boet', 'Could not change the status of the estate'), 'error'); return }
    onToast(closed ? L('Boet er avsluttet', 'The estate is closed') : L('Boet er åpnet igjen', 'The estate has been reopened'))
    load()
  }

  const handleLogo = (e) => {
    const file = e.target.files[0]
    if (!file) return
    setLogoFile(file)
    const reader = new FileReader()
    reader.onload = ev => setLogoPreview(ev.target.result)
    reader.readAsDataURL(file)
  }

  if (!loaded) return <div style={{ padding:'80px', textAlign:'center', color:'#4F463A', fontFamily:'Karla, sans-serif' }}>{L('Laster…', 'Loading…')}</div>

  const myRole = members.find(m => m.user_id === session.user.id)?.role
  if (!estate || myRole !== 'admin') return (
    <div style={{ padding:'80px 16px', textAlign:'center', color:'#4F463A', fontFamily:'Karla, sans-serif' }}>
      <p style={{ marginBottom:'16px' }}>{L('Bare administratorer av boet har tilgang til denne siden.', 'Only administrators of the estate can access this page.')}</p>
      <button onClick={() => navigate(estate ? `/estate/${id}` : APP_HOME)} style={{ padding:'10px 20px', background:'#24392A', color:'#F4F2EB', border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>{L('Tilbake', 'Back')}</button>
    </div>
  )

  return (
    <div style={{ maxWidth:'680px', margin:'0 auto', padding:'28px 16px', fontFamily:'Karla, sans-serif' }}>
      <Back to={`/estate/${id}`} style={{ display: 'inline-block', marginBottom: '18px' }}>{L('Tilbake til boet', 'Back to the estate')}</Back>
      <Overline>{L('Boet', 'The estate')}</Overline>
      <h1 className="a-h1" style={{ fontWeight:'400', color:'#2A1D14', marginBottom:'28px' }}>{L('Administrer', 'Manage')} — {estate.name}</h1>

      {/* Invitasjon: hovedveien er en ferdig melding per arving under «Arvinger». Lenken er en reserve. */}
      <Card style={{ padding:'28px', marginBottom:'20px' }}>
        <h2 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#2A1D14', marginBottom:'6px' }}>{L('Inviter arvingene', 'Invite the heirs')}</h2>
        <p style={{ fontSize:'0.875rem', color:'#2A1D14', marginBottom:'16px', lineHeight:'1.6' }}>
          {L('Under «Arvinger» får hver arving en ferdig melding med lenken, som du sender på SMS eller e-post. De blir med ved å logge inn med e-posten som er lagt inn på dem.', 'Under «Heirs» each heir gets a ready-made message with the link, which you send by text message or email. They join by logging in with the email added for them.')}
        </p>
        <button onClick={() => navigate(`/estate/${id}/heirs`)} style={{ minHeight:'44px', padding:'11px 18px', background:'#24392A', color:'#F4F2EB', border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.9375rem', fontFamily:'Karla, sans-serif', marginBottom:'16px' }}>
          {L('Send invitasjoner', 'Send invitations')}
        </button>
        <details>
          <summary style={{ cursor:'pointer', fontSize:'0.875rem', color:'#2A1D14', minHeight:'44px', display:'flex', alignItems:'center' }}>{L('Annen måte: kopier lenke eller kode', 'Another way: copy the link or code')}</summary>
          <div style={{ display:'flex', gap:'8px', margin:'8px 0 12px' }}>
            <input value={inviteUrl} readOnly aria-label={L('Invitasjonslenke', 'Invite link')}
              style={{ flex:1, minWidth:0, padding:'11px 14px', border:'1px solid rgba(42, 29, 20, 0.55)', borderRadius:'8px', fontSize:'0.8125rem', background:'#FBFAF6', color:'#2A1D14', fontFamily:'monospace' }} />
            <button onClick={copyInvite} style={{ padding:'11px 18px', background: copied?'#24392A':'#F7F6EF', color: copied?'#F4F2EB':'#2A1D14', border:'1px solid rgba(42, 29, 20, 0.55)', borderRadius: '999px', cursor:'pointer', fontSize:'0.875rem', fontFamily:'Karla, sans-serif', whiteSpace:'nowrap' }}>
              {copied ? L('✓ Kopiert!', '✓ Copied!') : L('Kopier lenke', 'Copy link')}
            </button>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:'4px 12px', flexWrap:'wrap' }}>
            <span style={{ fontSize:'0.8125rem', color:'#4F463A' }}>{L('Invitasjonskode:', 'Invite code:')} <strong style={{ letterSpacing:'2px', color:'#2A1D14' }}>{estate.invite_code}</strong></span>
            <button onClick={regenerateCode} style={{ fontSize:'0.75rem', color:'#654527', background:'none', border:'none', cursor:'pointer', textDecoration:'underline', fontFamily:'Karla, sans-serif' }}>{L('Forny kode', 'Renew code')}</button>
          </div>
        </details>
      </Card>

      {/* Members */}
      <Card style={{ padding:'28px', marginBottom:'20px' }}>
        <h2 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#2A1D14', marginBottom:'16px' }}>{L('Medlemmer', 'Members')} ({members.length})</h2>
        <div style={{ display:'flex', flexDirection:'column', gap:'8px' }}>
          {members.map(m => (
            <div key={m.user_id} style={{ display:'flex', alignItems:'center', gap:'12px', padding:'12px 14px', background:'#FBFAF6', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'8px' }}>
              <Avatar name={m.profiles?.display_name||'?'} size={38} color={m.profiles?.avatar_color} />
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:'0.875rem', color:'#2A1D14', fontWeight:'500' }}>{m.profiles?.display_name}</div>
                <div style={{ fontSize:'0.75rem', color:'#4F463A', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{m.profiles?.email}</div>
              </div>
              <span style={{ flexShrink:0, fontSize:'0.6875rem', background:m.role==='admin'?'#EEF0E5':'#EEF0E5', color:m.role==='admin'?'#2A1D14':'#2F573E', padding:'3px 8px', borderRadius:'20px', textTransform:'uppercase', letterSpacing:'0.5px' }}>{m.user_id === estate.owner_id ? L('Eier', 'Owner') : m.role === 'admin' ? L('Admin', 'Admin') : L('Medlem', 'Member')}</span>
              {m.user_id !== session.user.id && m.user_id !== estate.owner_id && (
                confirmRemove === m.user_id ? (
                  <span style={{ display:'flex', gap:'6px' }}>
                    <button onClick={()=>removeMember(m)} style={{ padding:'4px 10px', background:'#9A3B2E', color:'#F4F2EB', border:'none', borderRadius:'6px', cursor:'pointer', fontSize:'0.75rem', fontFamily:'Karla, sans-serif' }}>{L('Fjern', 'Remove')}</button>
                    <button onClick={()=>setConfirmRemove(null)} style={{ padding:'4px 10px', background:'none', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'6px', cursor:'pointer', fontSize:'0.75rem', color:'#2A1D14', fontFamily:'Karla, sans-serif' }}>{L('Avbryt', 'Cancel')}</button>
                  </span>
                ) : (
                  <button onClick={()=>setConfirmRemove(m.user_id)} title={L('Fjern fra boet', 'Remove from the estate')} style={{ background:'none', border:'none', color:'#4F463A', cursor:'pointer', fontSize:'1.125rem', padding:'0 4px' }}>×</button>
                )
              )}
            </div>
          ))}
        </div>
        <p style={{ fontSize:'0.75rem', color:'#4F463A', marginTop:'12px', lineHeight:'1.5' }}>
          {L('Når et medlem fjernes, mister det tilgangen til boet med en gang, og interessene for gjenstander som ikke er tildelt, fjernes. Personen står fortsatt på arvelisten, men kan ikke bli med igjen via invitasjonen før du gir tilgangen tilbake.', 'When a member is removed, they lose access to the estate at once, and their interests in unassigned items are removed. The person stays on the list of heirs, but cannot rejoin via the invitation until you restore access.')}
        </p>
        {removed.length > 0 && (
          <>
            <h3 style={{ fontSize:'0.875rem', fontWeight:'500', color:'#2A1D14', margin:'20px 0 8px' }}>{L('Fjernet fra boet', 'Removed from the estate')}</h3>
            <div style={{ display:'flex', flexDirection:'column', gap:'8px' }}>
              {removed.map(h => (
                <div key={h.id} style={{ display:'flex', alignItems:'center', gap:'12px', flexWrap:'wrap', padding:'12px 14px', background:'#FBFAF6', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'8px' }}>
                  <div style={{ flex:1, minWidth:'160px' }}>
                    <div style={{ fontSize:'0.875rem', color:'#2A1D14', fontWeight:'500' }}>{h.name}</div>
                    <div style={{ fontSize:'0.75rem', color:'#4F463A', overflowWrap:'anywhere' }}>
                      {h.email ? `${h.email} · ` : ''}{L('fjernet', 'removed')} {new Date(h.access_removed_at).toLocaleDateString(locale())}
                    </div>
                  </div>
                  <button onClick={() => restoreAccess(h)} style={{ minHeight:'44px', padding:'8px 14px', background:'none', border:'1px solid rgba(42, 29, 20, 0.55)', borderRadius:'999px', cursor:'pointer', fontSize:'0.8125rem', color:'#2A1D14', fontFamily:'Karla, sans-serif' }}>{L('Gi tilgang igjen', 'Restore access')}</button>
                </div>
              ))}
            </div>
          </>
        )}
      </Card>

      {/* White-label branding */}
      <Card style={{ padding:'28px', marginBottom:'20px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'6px' }}>
          <h2 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#2A1D14' }}>{L('Merkevare', 'Branding')}</h2>
        </div>
        <p style={{ fontSize:'0.8125rem', color:'#4F463A', marginBottom:'20px' }}>{L('Tilpass utseendet for dine klienter — din logo og farger i topplinjen.', 'Customise the look for your clients — your logo and colours in the top bar.')}</p>

        <div style={{ display:'flex', gap:'20px', flexWrap:'wrap', marginBottom:'20px' }}>
          <div style={{ flex:1, minWidth:'160px' }}>
            <label htmlFor="admin-f1" style={{ display:'block', fontSize:'0.8125rem', color:'#4F463A', marginBottom:'8px' }}>{L('Merkevarefarge', 'Brand colour')}</label>
            <div style={{ display:'flex', gap:'10px', alignItems:'center' }}>
              <input id="admin-f1" type="color" value={brandColor} onChange={e=>setBrandColor(e.target.value)}
                style={{ width:'48px', height:'48px', border:'1px solid rgba(42, 29, 20, 0.55)', borderRadius:'8px', cursor:'pointer', padding:'2px' }} />
              <span style={{ fontSize:'0.8125rem', color:'#2A1D14', fontFamily:'monospace' }}>{brandColor}</span>
            </div>
          </div>
          <div style={{ flex:1, minWidth:'160px' }}>
            <div style={{ display:'block', fontSize:'0.8125rem', color:'#4F463A', marginBottom:'8px' }}>{L('Logotype', 'Logo')}</div>
            <div onClick={()=>can('whitelabel')&&logoRef.current.click()} style={{ width:'80px', height:'48px', background:'#EEF0E5', border:'1px dashed rgba(42, 29, 20, 0.16)', borderRadius:'8px', display:'flex', alignItems:'center', justifyContent:'center', cursor: can('whitelabel')?'pointer':'not-allowed', overflow:'hidden' }}>
              {logoPreview
                ? <StoredImage src={logoPreview} alt="logo" style={{ width:'100%', height:'100%', objectFit:'contain' }} />
                : <span style={{ fontSize:'0.8125rem', color:'#4F463A' }}>Logo</span>}
            </div>
            <input ref={logoRef} type="file" accept="image/*" onChange={handleLogo} style={{ display:'none' }} />
          </div>
        </div>

        <div style={{ background:brandColor, border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'10px', padding:'14px 18px', display:'flex', alignItems:'center', gap:'12px', marginBottom:'20px' }}>
          {logoPreview
            ? <StoredImage src={logoPreview} alt="" style={{ height:'24px', borderRadius:'4px' }} />
            : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={brandText(brandColor)} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v18M7 21h10M5 7h4M15 7h4M5 7L2.5 12a2.5 2.5 0 0 0 5 0L5 7zM19 7l-2.5 5a2.5 2.5 0 0 0 5 0L19 7z"/></svg>}
          <span style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'0.9375rem', color:brandText(brandColor) }}>
            {estate.name} · Arvklart
          </span>
        </div>

        <button onClick={saveBranding} disabled={saving || !can('whitelabel')} style={{
          padding:'11px 22px', background: can('whitelabel')?'#24392A':'rgba(42, 29, 20, 0.16)',
          color:'#F4F2EB', border:'none', borderRadius: '999px',
          cursor:can('whitelabel')?'pointer':'not-allowed', fontSize:'0.875rem', fontFamily:'Karla, sans-serif',
        }}>{saving?L('Lagrer…','Saving…'):L('Lagre merkevare','Save branding')}</button>
      </Card>

      {/* Categories */}
      <Card style={{ padding:'28px', marginBottom:'20px' }}>
        <h2 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#2A1D14', marginBottom:'6px' }}>{L('Kategorier', 'Categories')}</h2>
        <p style={{ fontSize:'0.8125rem', color:'#4F463A', marginBottom:'16px' }}>{L('Administrer kategoriene som er tilgjengelige for gjenstander i dette boet.', 'Manage the categories available for items in this estate.')}</p>
        <button onClick={()=>navigate(`/estate/${id}/categories`)} style={{ padding:'9px 18px', background:'none', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius: '999px', cursor:'pointer', color:'#2A1D14', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>
          {L('Administrer kategorier →', 'Manage categories →')}
        </button>
      </Card>

      {/* Avslutt boet */}
      <Card style={{ padding:'28px' }}>
        <h2 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', fontWeight:'400', color:'#2A1D14', marginBottom:'6px' }}>{estate.status === 'closed' ? L('Boet er avsluttet', 'The estate is closed') : L('Avslutt boet', 'Close the estate')}</h2>
        <p style={{ fontSize:'0.8125rem', color:'#4F463A', marginBottom:'16px', lineHeight:'1.6' }}>
          {estate.status === 'closed'
            ? `${L('Avsluttet', 'Closed')} ${estate.closed_at ? new Date(estate.closed_at).toLocaleDateString(locale(), { day:'numeric', month:'long', year:'numeric' }) : ''}. ${L('Boet oppbevares med bilder og dokumenter til det slettes; det finnes ingen automatisk sletting. Du kan be Arvklart slette det (admin@arvklart.no). Vi kontrollerer at forespørselen kommer fra en administrator av boet før noe slettes. Slettingen gjelder hele boet for alle medlemmer og kan ikke angres.', 'The estate is kept with its photos and documents until it is deleted; there is no automatic deletion. You can ask Arvklart to delete it (admin@arvklart.no). We check that the request comes from an administrator of the estate before anything is deleted. The deletion applies to the whole estate for all members and cannot be undone.')}`
            : L('Når oppgjøret er ferdig, kan du avslutte boet. Det oppbevares da med bilder og dokumenter til det slettes; det finnes ingen automatisk sletting. Last ned det dere trenger.', 'When the settlement is finished, you can close the estate. It is then kept with its photos and documents until it is deleted; there is no automatic deletion. Download what you need.')}
        </p>
        {estate.status === 'closed' ? (
          <button onClick={() => setClosed(false)} style={{ padding:'9px 18px', background:'none', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius: '999px', cursor:'pointer', color:'#2A1D14', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>{L('Åpne boet igjen', 'Reopen the estate')}</button>
        ) : confirmClose ? (
          <>
          <p role="status" style={{ fontSize:'0.8125rem', color:'#2A1D14', background:'#FBFAF6', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'8px', padding:'10px 12px', marginBottom:'12px', lineHeight:1.6 }}>
            {L('Før dere avslutter: se over fordelingen og last ned protokollen.', 'Before you close: review the distribution and download the record.')}{' '}
            <button onClick={() => navigate(`/estate/${id}/fordeling`)} style={{ background:'none', border:'none', padding:0, color:'#654527', textDecoration:'underline', cursor:'pointer', fontSize:'0.8125rem', fontFamily:'Karla, sans-serif' }}>{L('Se fordelingen', 'See the distribution')}</button>
          </p>
          <div style={{ display:'flex', gap:'10px', alignItems:'center', flexWrap:'wrap' }}>
            <span style={{ fontSize:'0.8125rem', color:'#9A3B2E' }}>{L('Avslutte boet?', 'Close the estate?')}</span>
            <button onClick={() => setClosed(true)} style={{ padding:'8px 16px', background:'#9A3B2E', color:'#F4F2EB', border:'none', borderRadius: '999px', cursor:'pointer', fontSize:'0.8125rem', fontFamily:'Karla, sans-serif' }}>{L('Ja, avslutt', 'Yes, close it')}</button>
            <button onClick={() => setConfirmClose(false)} style={{ padding:'8px 16px', background:'none', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius: '999px', cursor:'pointer', color:'#2A1D14', fontSize:'0.8125rem', fontFamily:'Karla, sans-serif' }}>{L('Avbryt', 'Cancel')}</button>
          </div>
          </>
        ) : (
          <button onClick={() => setConfirmClose(true)} style={{ padding:'9px 18px', background:'none', border:'1px solid #9A3B2E', borderRadius: '999px', cursor:'pointer', color:'#9A3B2E', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>{L('Avslutt boet…', 'Close the estate…')}</button>
        )}
      </Card>
    </div>
  )
}
