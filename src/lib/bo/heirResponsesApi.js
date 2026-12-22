// Kallene for svar registrert for personer uten konto (logikken står i heirResponses.js).
// Tåler at migreringen 20261225120000 ikke er kjørt: da finnes ingen svar, og gjenstandene er som før.
import { supabase, getItems, getItem, fetchAll } from '../supabase'
import { withHeirResponses } from './heirResponses.js'

export async function getEstateHeirResponses(estateId) {
  const { data, error } = await fetchAll(() => supabase.from('heir_responses')
    .select('id, item_id, heir_id, response, reason, registered_by, created_at')
    .eq('estate_id', estateId).order('id'))
  return error ? [] : (data || [])
}

const heirsOf = async estateId => {
  const { data } = await supabase.from('heirs').select('id, name, user_id, receives_items').eq('estate_id', estateId)
  return data || []
}

// Som getItems (src/lib/supabase.js), med de registrerte «vil ha» lagt inn i interests
export async function getItemsWithResponses(estateId) {
  const [res, responses, heirs] = await Promise.all([getItems(estateId), getEstateHeirResponses(estateId), heirsOf(estateId)])
  if (res.error || !responses.length) return res
  return { ...res, data: withHeirResponses(res.data || [], responses, heirs) }
}

// Som getItem, med de registrerte svarene: { data, error, responses }
export async function getItemWithResponses(itemId) {
  const res = await getItem(itemId)
  if (res.error || !res.data) return { ...res, responses: [] }
  const { data: rows, error } = await supabase.from('heir_responses')
    .select('id, item_id, heir_id, response, reason, registered_by, created_at').eq('item_id', itemId)
  const responses = error ? [] : (rows || [])
  if (!responses.length) return { ...res, responses }
  const heirs = await heirsOf(res.data.estate_id)
  return { ...res, data: withHeirResponses([res.data], responses, heirs)[0], responses }
}

// response: 'want' | 'pass' | null (fjerner svaret)
export const setHeirResponse = (itemId, heirId, response, reason = null) =>
  supabase.rpc('set_heir_response', { p_item: itemId, p_heir: heirId, p_response: response, p_reason: reason })
