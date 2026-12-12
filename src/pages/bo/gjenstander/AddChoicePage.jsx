import { Link, useParams } from 'react-router-dom'
import { L } from '../../../lib/oversettelse/lang'
import { Back } from '../../../components/felles/Steps'

// «+ Legg til gjenstander»: et helt rom («Legg til flere», mange bilder om gangen) eller én gjenstand.
// Demoen kan ikke lagre, så den sendes til «Legg til gjenstand», der AI-en kan prøves.
export default function AddChoicePage({ isDemo }) {
  const { id } = useParams()
  return (
    <div className="a-side a-smal">
      <Back to={`/estate/${id}/gjenstander`}>{L('Gjenstander', 'Items')}</Back>
      <div>
        <p className="a-eye">{L('Legg til', 'Add')}</p>
        <h1 className="a-h1">{L('Hva vil du legge til?', 'What do you want to add?')}</h1>
        {isDemo && <p className="a-intro">{L('I demoen kan du prøve AI-en på én gjenstand, men ingenting lagres.', 'In the demo you can try the AI on one item, but nothing is saved.')}</p>}
      </div>
      <div className="a-choice">
        {!isDemo && (
          <Link to={`/estate/${id}/add-many`}>
            <svg viewBox="0 0 36 36" aria-hidden="true"><path d="M4 16 18 5l14 11v15H4z" /><path d="M14 31v-9h8v9" /></svg>
            <h2>{L('Et helt rom', 'A whole room')}</h2>
            <p>{L('Ta bilder av flere ting i samme rom. AI-en foreslår navn, kategori og verdi, og du ser over før noe lagres.', 'Photograph several things in the same room. The AI suggests a name, category and value, and you review before anything is saved.')}</p>
          </Link>
        )}
        <Link to={`/estate/${id}/add`}>
          <svg viewBox="0 0 36 36" aria-hidden="true"><rect x="6" y="9" width="24" height="18" /><circle cx="18" cy="18" r="5" /><path d="M13 9l2-3h6l2 3" /></svg>
          <h2>{L('Én gjenstand', 'One item')}</h2>
          <p>{L('Ett bilde, med navn, kategori og verdi.', 'One photo, with name, category and value.')}</p>
        </Link>
      </div>
    </div>
  )
}
