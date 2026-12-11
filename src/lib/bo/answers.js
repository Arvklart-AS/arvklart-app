// Svaret ditt på en gjenstand: 'ja' («Vil ha»), 'nei' («Nei takk») eller null (ikke svart). Brukes av
// gjenstandslisten («Velg flere», «Én og én», «Endre», «Angre») og gjenstandssiden.
// Interesse og «nei takk» utelukker hverandre (decisions.js); å fjerne svaret fjerner også begrunnelsen.
import { removeInterest } from '../supabase'
import { addPass, addInterestClearingPass, removePass } from './decisions'

export const answerOf = (item, userId, passes = []) =>
  item.interests?.some(x => x.user_id === userId) ? 'ja'
    : passes.some(p => p.item_id === item.id && p.user_id === userId) ? 'nei' : null

// Setter svaret. current er svaret før; er det det samme, gjøres ingenting. Returnerer { error }.
export async function setAnswer(itemId, userId, answer, current) {
  if (answer === current) return { error: null }
  if (answer === 'ja') return addInterestClearingPass(itemId, userId, '')
  if (answer === 'nei') return addPass(itemId, userId)
  const { error } = await removeInterest(itemId, userId)
  if (error) return { error }
  return removePass(itemId, userId)
}
