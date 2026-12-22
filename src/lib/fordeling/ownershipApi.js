// Kallene til databasen for omstridt eierskap (20261223120000_omstridt_eierskap.sql). Klienten kan bare lese
// ownership_claims; alt annet går gjennom funksjonene, som logger.
import { supabase } from '../supabase'

const COLS = 'id, item_id, claimant_heir_id, claimant_name, reason, status, proposed_outcome, proposed_note, proposed_by, proposed_at, decided_by, decided_at, created_by, created_at'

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
