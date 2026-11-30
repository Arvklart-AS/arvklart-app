import { useEffect, useState } from 'react'

// Er vinduet bredt nok til sidemenyen i et bo (1100 px, samme grense som .app-ramme i estateTheme.js)?
// Sidemenyen og nedtrekksgruppene på oversikten rendres bare der de vises, så de samme lenkene aldri står to ganger
// i siden (skjult med CSS ville de fortsatt vært i DOM-en, og lest opp eller funnet to ganger).
export const WIDE_QUERY = '(min-width: 1100px)'

export function useWide() {
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(WIDE_QUERY).matches)
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE_QUERY)
    if (!mq) return
    const on = () => setWide(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return !!wide
}
