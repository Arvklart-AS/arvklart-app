// «Min konto» (/konto): tekststørrelse, språk, nedlasting av egne data (PDF), AI-samtykke og sletting av kontoen.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { hasAiConsent, withdrawAiConsent } from '../../lib/ai/aiConsent'
import { L, getLang } from '../../lib/oversettelse/lang'
import { changeLanguage } from '../../lib/oversettelse/languagePref'
import { isDemoSession } from '../../lib/demo/demo'
import TextSizeControl from '../../components/felles/TextSizeControl'
import { HOME } from '../../lib/navigasjon/routes'
import { Overline } from '../../components/felles/UI'

export default function AccountPage({ session, onToast }) {
  const navigate = useNavigate()
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [aiConsent, setAiConsent] = useState(hasAiConsent)

  // Alt som er knyttet til brukeren: profil, bo, interesser, nei takk, kommentarer,
  // gjenstander og dokumenter brukeren har lagt inn, og tilbakemeldinger.
  const exportData = async () => {
    setExporting(true)
    try {
      const uid = session.user.id
      const results = await Promise.all([
        supabase.from('profiles').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('estate_members').select('role, joined_at, estates(name)').eq('user_id', uid),
        supabase.from('interests').select('*, items(title)').eq('user_id', uid),
        supabase.from('item_passes').select('created_at, items(title)').eq('user_id', uid),
        supabase.from('comments').select('*, items(title)').eq('user_id', uid),
        supabase.from('items').select('title, description, estimated_value, created_at, ai_analysis, estates(name)').eq('added_by', uid),
        supabase.from('documents').select('name, folder, created_at, estates(name)').eq('uploaded_by', uid),
        supabase.from('feedback').select('type, content, nps_score, created_at').eq('user_id', uid),
        // Verdivurderinger brukeren har stemt på (med eventuelle egne verdiforslag), og oppgaver hen har fått eller fullført
        supabase.from('items').select('title, value_suggestions, estates(name)').contains('value_voter_ids', [uid]),
        supabase.from('tasks').select('title, completed, completed_at, estates(name)').or(`assigned_to.eq.${uid},completed_by.eq.${uid}`),
      ])
      const failed = results.find(r => r.error)
      if (failed) throw failed.error
      const [profile, estates, interests, passes, comments, items, documents, feedback, votes, tasks] = results.map(r => r.data)
      const { buildDataExportPdf } = await import('../../lib/personvern/dataExportPdf')
      buildDataExportPdf({ email: session.user.email, userId: uid, profile, estates, interests, passes, comments, items, documents, feedback, votes, tasks }).save(L('mine-data-arvklart.pdf', 'my-data-arvklart.pdf'))
      onToast(L('Data lastet ned', 'Data downloaded'))
    } catch (e) {
      console.error('Eksport feilet:', e)
      // Etter en ny versjon av appen kan en gammel fane mangle eksportmodulen
      onToast(String(e?.message || '').includes('dynamically imported module') ? L('Eksport feilet – last siden på nytt og prøv igjen', 'Export failed – reload the page and try again') : L('Eksport feilet', 'Export failed'), 'error')
    }
    setExporting(false)
  }

  const deleteAccount = async () => {
    setDeleting(true)
    try {
      const { data, error } = await supabase.functions.invoke('delete-account', { method: 'POST' })
      if (error || !data?.success) {
        let code = data?.code
        try { code = code || (await error?.context?.json())?.code } catch { /* ikke JSON */ }
        throw Object.assign(new Error('delete-account'), { code })
      }
      await supabase.auth.signOut()
      navigate(HOME)
    } catch (e) {
      // Fast melding på brukerens språk (serveren sender aldri råtekst); slettingen kan prøves på nytt
      onToast(e.code === 'delete_failed'
        ? L('Kontoen kunne ikke slettes helt. Prøv igjen, eller kontakt oss.', 'The account could not be fully deleted. Please try again, or contact us.')
        : L('Kontoen kunne ikke slettes. Prøv igjen.', 'The account could not be deleted. Please try again.'), 'error')
      setDeleting(false)
    }
  }

  return (
    <div style={{ maxWidth: '560px', margin: '0 auto', padding: '40px 20px', fontFamily: 'Karla, sans-serif' }}>
      <Overline>{L('Konto', 'Account')}</Overline>
      <h1 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'clamp(1.9rem, 1.3rem + 2.6vw, 3rem)', lineHeight:1.08, letterSpacing:'-0.02em', fontWeight: '400', color: '#F2EEE6', marginBottom: '6px' }}>{L('Min konto', 'My account')}</h1>
      <p style={{ color: '#B9B4A8', fontSize: '0.875rem', marginBottom: '32px' }}>{session.user.email}</p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

        <div style={{ background: '#272A25', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '12px', padding: '24px' }}>
          <h2 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.0625rem', fontWeight: '400', color: '#F2EEE6', marginBottom: '12px' }}>{L('Visning', 'Display')}</h2>
          <TextSizeControl />
          <p style={{ fontSize: '0.8125rem', color: '#B9B4A8', marginTop: '10px', lineHeight: 1.5 }}>{L('Gjelder på denne enheten. Teksten følger også tekststørrelsen du har valgt på telefonen.', 'Applies on this device. The text also follows the text size you have chosen on your phone.')}</p>
        </div>

        {/* Språk per konto: følger brukeren til andre enheter. Endrer ikke det som er lagret i boet. */}
        <fieldset style={{ background: '#272A25', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '12px', padding: '24px', margin: 0 }}>
          <legend style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.0625rem', fontWeight: '400', color: '#F2EEE6', padding: '0 4px' }}>{L('Språk', 'Language')}</legend>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '4px' }}>
            {[['no', 'Norsk'], ['en', 'English']].map(([code, label]) => (
              <label key={code} style={{ display: 'flex', alignItems: 'center', gap: '8px', minHeight: '44px', padding: '8px 14px', border: `2px solid ${getLang() === code ? '#9DAA8C' : 'rgba(242, 238, 230, 0.14)'}`, borderRadius: '8px', cursor: 'pointer', fontSize: '0.9375rem', color: '#F2EEE6' }}>
                <input type="radio" name="account-lang" value={code} checked={getLang() === code} lang={code === 'en' ? 'en' : 'no'}
                  onChange={() => changeLanguage(code, { userId: session.user.id, isDemo: isDemoSession(session) })} />
                <span lang={code === 'en' ? 'en' : 'no'}>{label}</span>
              </label>
            ))}
          </div>
          <p style={{ fontSize: '0.8125rem', color: '#B9B4A8', marginTop: '10px', lineHeight: 1.5 }}>{L('Lagres på kontoen din og gjelder på alle enheter. Det dere har skrevet i boet, oversettes ikke.', 'Saved to your account and used on all devices. What has been written in the estate is not translated.')}</p>
        </fieldset>

        <div style={{ background: '#272A25', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '12px', padding: '24px' }}>
          <h2 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.0625rem', fontWeight: '400', color: '#F2EEE6', marginBottom: '6px' }}>{L('Last ned dine data', 'Download your data')}</h2>
          <p style={{ fontSize: '0.875rem', color: '#F2EEE6', marginBottom: '16px', lineHeight: '1.6' }}>{L('Last ned personopplysningene vi har om deg som PDF: profil, bo du er med i, interesser, kommentarer, gjenstander og dokumenter du har lagt inn, og tilbakemeldinger.', 'Download the personal data we hold about you as a PDF: profile, estates you belong to, interests, comments, items and documents you have added, and feedback.')}</p>
          <button onClick={exportData} disabled={exporting} style={{ padding: '10px 20px', background: '#F2EEE6', color: '#1F221E', border: 'none', borderRadius: '999px', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif' }}>
            {exporting ? L('Eksporterer…', 'Exporting…') : L('Last ned mine data', 'Download my data')}
          </button>
        </div>

        <div style={{ background: '#272A25', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '12px', padding: '24px' }}>
          <h2 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.0625rem', fontWeight: '400', color: '#F2EEE6', marginBottom: '6px' }}>{L('Samtykke til AI-analyse', 'Consent to AI analysis')}</h2>
          <p style={{ fontSize: '0.875rem', color: '#F2EEE6', marginBottom: '12px', lineHeight: '1.6' }}>
            {aiConsent
              ? L('Du har samtykket til at bilder og beskrivelser sendes til Anthropic når du bruker AI-analyse eller verdiestimat i denne nettleseren.', 'You have consented to photos and descriptions being sent to Anthropic when you use AI analysis or value estimates in this browser.')
              : L('Du har ikke gitt samtykke til AI-analyse i denne nettleseren. Du blir spurt første gang du bruker funksjonen.', 'You have not consented to AI analysis in this browser. You will be asked the first time you use the feature.')}
          </p>
          {aiConsent && (
            <button onClick={() => { withdrawAiConsent(); setAiConsent(false); onToast(L('Samtykket er trukket tilbake', 'Your consent has been withdrawn')) }} style={{ padding: '9px 18px', background: 'none', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '999px', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif', color: '#F2EEE6' }}>{L('Trekk tilbake samtykket', 'Withdraw consent')}</button>
          )}
        </div>

        <div style={{ background: '#272A25', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '12px', padding: '24px' }}>
          <h2 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.0625rem', fontWeight: '400', color: '#F2EEE6', marginBottom: '6px' }}>{L('Personvern og vilkår', 'Privacy and terms')}</h2>
          <p style={{ fontSize: '0.875rem', color: '#F2EEE6', marginBottom: '12px', lineHeight: '1.6' }}>{L('Les vår personvernerklæring og vilkår for bruk av tjenesten.', 'Read our privacy policy and terms of use for the service.')}</p>
          <a href="/personvern" style={{ fontSize: '0.875rem', color: '#9DAA8C' }}>{L('Åpne personvernerklæring →', 'Open privacy policy →')}</a>
        </div>

        <div style={{ background: '#272A25', border: '1px solid #E08A7A', borderRadius: '12px', padding: '24px' }}>
          <h2 style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.0625rem', fontWeight: '400', color: '#E08A7A', marginBottom: '6px' }}>{L('Slett konto', 'Delete account')}</h2>
          <p style={{ fontSize: '0.875rem', color: '#F2EEE6', marginBottom: '16px', lineHeight: '1.6' }}>{L('Sletter kontoen og personopplysningene dine permanent. Bo der du er eneste medlem, slettes med bilder og dokumenter. Bo du deler med andre, beholdes for dem: ønskene, kommentarene og profilen din slettes, mens gjenstander, bilder og dokumenter du har lagt inn, blir værende uten navnet ditt, og verdiforslagene og stemmene dine blir stående uten navnet ditt. Står du på listen over personer i boet, blir det som er registrert om deg der (navn, e-post, relasjon og andel) og om fordelingen (tildelinger og godkjenninger) stående til boet slettes. Er du eneste administrator, overtar den som har vært lengst med.', 'Permanently deletes your account and your personal data. Estates where you are the only member are deleted with photos and documents. Estates you share with others are kept for them: your wishes, comments and profile are deleted, while items, photos and documents you added remain without your name, and your value suggestions and votes remain without your name. If you are on the list of people in the estate, what is registered about you there (name, email, relationship and share) and about the distribution (assignments and approvals) remains until the estate is deleted. If you are the only administrator, the member who has been there longest takes over.')}</p>
          {!confirmDelete ? (
            <button onClick={() => setConfirmDelete(true)} style={{ padding: '10px 20px', background: 'none', border: '1px solid #E08A7A', color: '#E08A7A', borderRadius: '999px', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif' }}>{L('Slett min konto', 'Delete my account')}</button>
          ) : (
            <div>
              <p style={{ fontSize: '0.875rem', color: '#E08A7A', marginBottom: '12px', fontWeight: '500' }}>{L('Er du helt sikker? Dette kan ikke angres.', 'Are you absolutely sure? This cannot be undone.')}</p>
              <div style={{ display: 'flex', gap: '10px' }}>
                <button onClick={() => setConfirmDelete(false)} style={{ flex: 1, padding: '10px', background: 'none', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '999px', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif', color: '#F2EEE6' }}>{L('Avbryt', 'Cancel')}</button>
                <button onClick={deleteAccount} disabled={deleting} style={{ flex: 1, padding: '10px', background: '#E08A7A', color: '#1F221E', border: 'none', borderRadius: '999px', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif' }}>
                  {deleting ? L('Sletter…', 'Deleting…') : L('Ja, slett permanent', 'Yes, delete permanently')}
                </button>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  )
}
