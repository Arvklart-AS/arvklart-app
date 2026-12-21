// Kallene til databasen for tidligere gaver (20261222120000_tidligere_gaver.sql). Klienten kan bare lese tabellen;
// registrering, endring og fjerning går gjennom save_prior_gift() og delete_prior_gift(), som logger.
import { supabase } from '../supabase'

export const loadPriorGifts = estateId => supabase.from('prior_gifts')
  .select('id, heir_id, description, given_year, value_then, advance, note, created_by, created_at, updated_by, updated_at')
  .eq('estate_id', estateId).order('created_at')

// giftId null = ny gave i boet estateId. value fra readGiftForm (priorGifts.js).
export const savePriorGift = (estateId, giftId, { heirId, description, year, value, advance, note }) =>
  supabase.rpc('save_prior_gift', {
    p_estate: giftId ? null : estateId, p_gift: giftId || null, p_heir: heirId, p_description: description,
    p_year: year, p_value: value, p_advance: advance, p_note: note,
  })

export const deletePriorGift = giftId => supabase.rpc('delete_prior_gift', { p_gift: giftId })
