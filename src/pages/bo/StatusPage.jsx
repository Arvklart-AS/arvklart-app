// «Hva gjenstår» (/estate/:id/status): hvor langt fordelingen har kommet, og stegene som står igjen for brukeren
// (src/lib/bo/estateProgress.js).
import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { getEstate } from '../../lib/supabase'
import { getItemsWithResponses } from '../../lib/bo/heirResponsesApi'
import { buildRemainingSteps } from '../../lib/bo/estateProgress'
import { loadStatusExtras } from '../../lib/bo/decisions'
import { proposalForMe } from '../../lib/fordeling/approval'
import { L } from '../../lib/oversettelse/lang'
import { Overline } from '../../components/felles/UI'
import { Back } from '../../components/felles/Steps'

export default function StatusPage({ session }) {
  const { id } = useParams()
  const navigate = useNavigate()
  const [estate, setEstate] = useState(null)
  const [items, setItems] = useState([])
  const [steps, setSteps] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    (async () => {
      const [{ data: est }, { data: its }] = await Promise.all([getEstate(id), getItemsWithResponses(id)])
      const all = its || []
      const [extras, proposal] = await Promise.all([loadStatusExtras(id), proposalForMe(id, session.user.id).catch(() => null)])
      setEstate(est)
      setItems(all)
      setSteps(buildRemainingSteps({ estateId: id, userId: session.user.id, items: all, ...extras, proposal }))
      setLoading(false)
    })()
  }, [id])

  if (loading) return <div style={{ padding:'80px', textAlign:'center', color:'#4F463A', fontFamily:'Karla, sans-serif' }}>{L('Laster…', 'Loading…')}</div>

  const assigned = items.filter(i => i.status === 'assigned').length
  const pct = items.length ? Math.round((assigned / items.length) * 100) : 0

  return (
    <div style={{ maxWidth:'560px', margin:'0 auto', padding:'28px 16px 60px', fontFamily:'Karla, sans-serif' }}>
      <Back to={`/estate/${id}`} style={{ display: 'inline-block', marginBottom: '18px' }}>{L('Tilbake til boet', 'Back to the estate')}</Back>
      <Overline>{L('Fordeling', 'Distribution')}</Overline>
      <h1 className="a-h1" style={{ fontWeight:'400', color:'#2A1D14', marginBottom:'4px' }}>{L('Hva gjenstår', 'What remains')}</h1>
      {estate?.name && <p style={{ color:'#4F463A', fontSize:'0.875rem', marginBottom:'20px' }}>{estate.name}</p>}

      <div style={{ marginBottom:'28px' }}>
        <div style={{ display:'flex', justifyContent:'space-between', fontSize:'0.8125rem', color:'#2A1D14', marginBottom:'6px' }}>
          <span>{L(`${assigned} av ${items.length} gjenstander tildelt`, `${assigned} of ${items.length} items assigned`)}</span>
          <span>{pct} %</span>
        </div>
        <div style={{ height:'6px', background:'#EEF0E5', borderRadius:'3px', overflow:'hidden' }}>
          <div style={{ height:'100%', width:`${pct}%`, background:'#24392A', borderRadius:'3px' }} />
        </div>
      </div>

      <button onClick={() => navigate(`/estate/${id}/fordeling`)} style={{ width:'100%', marginBottom:'24px', minHeight:'44px', padding:'10px 14px', background:'#F7F6EF', border:'1px solid rgba(42, 29, 20, 0.55)', borderRadius:'10px', cursor:'pointer', color:'#2A1D14', fontSize:'0.875rem', fontFamily:'Karla, sans-serif', textAlign:'left' }}>
        {L('Se fordelingen – per arving, og utkast som PDF', 'See the distribution – per heir, and a draft as PDF')} →
      </button>

      {steps.length === 0 ? (
        <div style={{ background:'#EEF0E5', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'12px', padding:'24px', textAlign:'center' }}>
          <div style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'1.125rem', color:'#2A1D14', marginBottom:'4px' }}>{L('Alt er klart', 'All done')}</div>
          <div style={{ fontSize:'0.8125rem', color:'#2A1D14' }}>{L('Det er ingenting som gjenstår i boet.', 'Nothing remains in the estate.')}</div>
        </div>
      ) : (
        <ol style={{ listStyle:'none', padding:0, margin:0, display:'flex', flexDirection:'column', gap:'10px' }}>
          {steps.map((step, i) => (
            <li key={step.key} style={{ background:'#F7F6EF', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius:'12px', padding:'14px 16px', display:'flex', gap:'12px', alignItems:'flex-start' }}>
              <div style={{ width:'24px', height:'24px', borderRadius:'50%', border:'1.5px solid rgba(42, 29, 20, 0.16)', color:'#4F463A', fontSize:'0.75rem', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>{i + 1}</div>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:'0.875rem', color:'#2A1D14', fontWeight:'500', lineHeight:1.4 }}>{step.title}</div>
                {step.detail && <div style={{ fontSize:'0.75rem', color:'#4F463A', marginTop:'3px', lineHeight:1.5 }}>{step.detail}</div>}
              </div>
              {step.path && (
                <button onClick={() => navigate(step.path)} style={{ flexShrink:0, padding:'6px 12px', background:'none', border:'1px solid rgba(42, 29, 20, 0.16)', borderRadius: '999px', cursor:'pointer', color:'#2A1D14', fontSize:'0.75rem', fontFamily:'Karla, sans-serif', whiteSpace:'nowrap' }}>
                  {step.pathLabel || L('Åpne', 'Open')} →
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
