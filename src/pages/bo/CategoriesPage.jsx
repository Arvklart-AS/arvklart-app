// Kategoriene i et bo (/estate/:id/categories): legg til og fjern. Bare administratorer kan fjerne (håndheves i databasen).
import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { L } from '../../lib/oversettelse/lang'
import { categoryLabel } from '../../lib/bo/categories'
import { Overline } from '../../components/felles/UI'

export default function CategoriesPage({ onToast }) {
  const navigate = useNavigate()
  const { id } = useParams()
  const [categories, setCategories] = useState([])
  const [newLabel, setNewLabel] = useState('')
  const [newEmoji, setNewEmoji] = useState('📦')
  const [showPicker, setShowPicker] = useState(false)
  const EMOJIS = ['🛋️','🖼️','📚','🍳','🏺','📺','🧣','📦','🪑','🛏️','🪞','🎨','🎻','⌚','💍','🪴','🧸','🎁','🗝️','📷','🪆','🧩','🍷','🕰️','🪵','🧺','💻','🎭']

  const load = () => supabase.from('categories').select('*').eq('estate_id', id).order('label').then(({data})=>setCategories(data||[]))
  useEffect(()=>{load()},[id])

  const add = async () => {
    if (!newLabel.trim()) return
    const { error } = await supabase.from('categories').insert({ label:newLabel.trim(), emoji:newEmoji, estate_id:id })
    if (error) { onToast(L('Kunne ikke legge til kategorien', 'Could not add the category'), 'error'); return }
    setNewLabel(''); setNewEmoji('📦'); setShowPicker(false); onToast(L('Kategori lagt til ✓', 'Category added ✓')); load()
  }
  // Gjenstander i kategorien beholdes, men står uten kategori
  const remove = async (catId) => {
    const { data, error } = await supabase.from('categories').delete().eq('id', catId).select('id')
    if (error || !data?.length) { onToast(L('Kunne ikke fjerne kategorien. Bare administratorer kan gjøre det.', 'Could not remove the category. Only administrators can do that.'), 'error'); return }
    onToast(L('Kategori fjernet', 'Category removed')); load()
  }

  const input = { padding:'10px 14px', border:'1px solid rgba(242, 238, 230, 0.4)', borderRadius:'8px', fontSize:'0.9375rem', background:'#1F221E', color:'#F2EEE6', fontFamily:'Karla, sans-serif' }

  return (
    <div style={{ maxWidth:'520px', margin:'0 auto', padding:'28px 16px', fontFamily:'Karla, sans-serif' }}>
      <button onClick={()=>navigate(`/estate/${id}/admin`)} style={{ background:'none', border:'none', color:'#B9B4A8', cursor:'pointer', fontSize:'0.8125rem', padding:'0 0 20px', fontFamily:'Karla, sans-serif' }}>{L('← Tilbake til administrasjon', '← Back to administration')}</button>
      <Overline>{L('Boet', 'The estate')}</Overline>
      <h1 style={{ fontFamily:"'Bodoni Moda', 'Times New Roman', serif", fontSize:'clamp(1.9rem, 1.3rem + 2.6vw, 3rem)', lineHeight:1.08, letterSpacing:'-0.02em', fontWeight:'400', color:'#F2EEE6', marginBottom:'28px' }}>{L('Kategorier', 'Categories')}</h1>

      <div style={{ background:'#272A25', border:'1px solid rgba(242, 238, 230, 0.14)', borderRadius:'12px', padding:'24px', marginBottom:'16px' }}>
        <p style={{ fontSize:'0.8125rem', color:'#B9B4A8', marginBottom:'14px' }}>{L('Legg til ny kategori:', 'Add a new category:')}</p>
        <div style={{ display:'flex', gap:'8px', marginBottom: showPicker?'12px':'0' }}>
          <button onClick={()=>setShowPicker(!showPicker)} style={{ ...input, padding:'10px 14px', cursor:'pointer', fontSize:'1.25rem' }}>{newEmoji}</button>
          <input value={newLabel} onChange={e=>setNewLabel(e.target.value)} onKeyDown={e=>e.key==='Enter'&&add()} placeholder={L('Kategorinavn…', 'Category name…')} maxLength={100} style={{ ...input, flex:1, minWidth:0 }} />
          <button onClick={add} disabled={!newLabel.trim()} style={{ padding:'10px 18px', background:newLabel.trim()?'#F2EEE6':'rgba(242, 238, 230, 0.14)', color:'#1F221E', border:'none', borderRadius: '999px', cursor:newLabel.trim()?'pointer':'not-allowed', fontSize:'0.875rem', fontFamily:'Karla, sans-serif' }}>+</button>
        </div>
        {showPicker && (
          <div style={{ display:'flex', flexWrap:'wrap', gap:'6px', padding:'12px', background:'#30342D', borderRadius:'8px' }}>
            {EMOJIS.map(e=>(<button key={e} onClick={()=>{setNewEmoji(e);setShowPicker(false)}} style={{ fontSize:'1.25rem', background:newEmoji===e?'rgba(242, 238, 230, 0.14)':'none', border:'none', cursor:'pointer', padding:'5px', borderRadius:'6px' }}>{e}</button>))}
          </div>
        )}
      </div>

      <div style={{ background:'#272A25', border:'1px solid rgba(242, 238, 230, 0.14)', borderRadius:'12px', overflow:'hidden' }}>
        {categories.length === 0 && (
          <div style={{ padding:'24px', textAlign:'center', color:'#B9B4A8', fontSize:'0.875rem' }}>{L('Ingen kategorier ennå. Legg til den første.', 'No categories yet. Add the first one.')}</div>
        )}
        {categories.map((c,i)=>(
          <div key={c.id} style={{ display:'flex', alignItems:'center', padding:'14px 20px', borderBottom:i<categories.length-1?'1px solid rgba(242, 238, 230, 0.14)':'none' }}>
            <span style={{ fontSize:'1.25rem', marginRight:'14px' }}>{c.emoji}</span>
            <span style={{ flex:1, fontSize:'0.9375rem', color:'#F2EEE6' }}>{categoryLabel(c.label)}</span>
            <button onClick={()=>remove(c.id)} title={L('Fjern kategori', 'Remove category')} style={{ background:'none', border:'none', color:'#B9B4A8', cursor:'pointer', fontSize:'1.25rem' }}>×</button>
          </div>
        ))}
      </div>
    </div>
  )
}
