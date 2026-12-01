// Dialoger som deles av sidene for å legge til gjenstander: AI-samtykke og demo-melding.
import { L } from '../../lib/oversettelse/lang'
import { demoFeatureMessage } from '../../lib/demo/demo'
import { Modal } from '../felles/UI'

// Demoen kan prøve AI-funksjonene, men ikke lagre eller bruke dem ubegrenset
export function DemoNotice({ onClose, onSignup }) {
  return (
    <Modal onClose={onClose} labelledBy="demo-notice-title" zIndex={300}>
        <h3 id="demo-notice-title" style={{ fontFamily: "'Bodoni Moda', 'Times New Roman', serif", fontSize: '1.1875rem', fontWeight: '400', color: '#F2EEE6', marginBottom: '10px' }}>{L('Dette er en demo', 'This is a demo')}</h3>
        <p style={{ fontSize: '0.875rem', color: '#F2EEE6', lineHeight: 1.6, marginBottom: '22px' }}>{demoFeatureMessage()}</p>
        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button onClick={onClose} style={{ flex: '1 1 120px', padding: '11px', background: 'none', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '999px', cursor: 'pointer', color: '#F2EEE6', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif' }}>{L('Fortsett demoen', 'Continue the demo')}</button>
          <button onClick={onSignup} style={{ flex: '2 1 180px', padding: '11px', background: '#F2EEE6', color: '#1F221E', border: 'none', borderRadius: '999px', cursor: 'pointer', fontSize: '0.875rem', fontFamily: 'Karla, sans-serif' }}>{L('Opprett konto', 'Create an account')}</button>
        </div>
    </Modal>
  )
}

// Samtykke før noe sendes til AI-tjenesten (GDPR art. 6 nr. 1 a). Kan trekkes tilbake under «Min konto».
export function AiConsent({ onCancel, onAccept }) {
  return (
    <div style={{ marginTop: '10px', background: '#1F221E', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '10px', padding: '14px' }}>
      <div style={{ fontSize: '0.8125rem', color: '#F2EEE6', fontWeight: '500', marginBottom: '6px' }}>{L('Opplysningene sendes til en AI-tjeneste', 'The information is sent to an AI service')}</div>
      <p style={{ fontSize: '0.75rem', color: '#F2EEE6', lineHeight: '1.6', marginBottom: '10px' }}>
        {L('For å identifisere og verdsette gjenstanden sendes bildet og beskrivelsen til Anthropic (USA). Anthropic bruker dem som standard ikke til å trene AI-modeller, og sletter dem som hovedregel innen 30 dager. Du kan trekke samtykket tilbake under «Min konto». Les mer i vår', 'To identify and value the item, the photo and description are sent to Anthropic (USA). By default, Anthropic does not use them to train AI models, and as a rule deletes them within 30 days. You can withdraw your consent under «My account». Read more in our')} <a href="/personvern" target="_blank" rel="noreferrer" style={{ color: '#9DAA8C' }}>{L('personvernerklæring', 'privacy policy')}</a>.
      </p>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button onClick={onCancel} style={{ flex: 1, padding: '8px', background: 'none', border: '1px solid rgba(242, 238, 230, 0.14)', borderRadius: '7px', cursor: 'pointer', fontSize: '0.8125rem', fontFamily: 'Karla, sans-serif', color: '#F2EEE6' }}>{L('Avbryt', 'Cancel')}</button>
        <button onClick={onAccept} style={{ flex: 2, padding: '8px', background: '#F2EEE6', color: '#1F221E', border: 'none', borderRadius: '7px', cursor: 'pointer', fontSize: '0.8125rem', fontFamily: 'Karla, sans-serif' }}>{L('Godta og fortsett', 'Accept and continue')}</button>
      </div>
    </div>
  )
}
