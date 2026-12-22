// Kallene til databasen for omstridt eierskap (20261223120000_omstridt_eierskap.sql). Klienten kan bare lese
// ownership_claims; alt annet går gjennom funksjonene, som logger.
import { supabase } from '../supabase'

// Alle kolonnene: kind finnes først fra 20261224120000, og en navngitt kolonne som mangler, ville gitt en feil
const COLS = '*'

export const loadClaims = estateId => supabase.from('ownership_claims').select(COLS).eq('estate_id', estateId).order('created_at')
export const loadItemClaims = itemId => supabase.from('ownership_claims').select(COLS).eq('item_id', itemId).order('created_at')

// heirId (en person på listen) eller name (en som ikke står der)
export const addClaim = (itemId, { heirId = null, name = null, reason }) =>
  supabase.rpc('add_ownership_claim', { p_item: itemId, p_heir: heirId, p_name: name, p_reason: reason })

// outcome: 'accepted' | 'rejected'
export const proposeClaimOutcome = (claimId, outcome, note = null) =>
  supabase.rpc('propose_claim_outcome', { p_claim: claimId, p_outcome: outcome, p_note: note })

export const confirmClaimOutcome = claimId => supabase.rpc('confirm_claim_outcome', { p_claim: claimId })
export const withdrawClaim = claimId => supabase.rpc('withdraw_ownership_claim', { p_claim: claimId })

// Ektefellens rett (20261224120000): ektefellen/partneren på listen vil overta gjenstanden
export const addSpouseClaim = (itemId, { heirId, reason }) =>
  supabase.rpc('add_spouse_claim', { p_item: itemId, p_heir: heirId, p_reason: reason })
