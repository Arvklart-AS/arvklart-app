// Testamenterte gjenstander (items.bequest_heir_id / bequest_name / bequest_note, 20261221120000_testamenterte_gjenstander.sql).
// En testamentert gjenstand står utenfor fordelingen: ingen ønsker, metoder, tildeling eller «Ingen vil ha», og verdien
// regnes ikke med i summen per arving. Merket er familiens registrering; Arvklart vurderer ikke testamentet.
// Ren logikk uten Supabase (testes med node --test); set_bequest kalles fra assignments.js.
import { L } from '../oversettelse/lang.js'

export const isBequeathed = item => !!(item?.bequest_heir_id || item?.bequest_name)

// Utenfor fordelingen: tildelt, testamentert eller noen gjør krav på den (items.ownership_status, ownership.js:
// på vent eller hører ikke til boet). Det som ikke er utenfor, kan arvingene svare på og fordeles.
export const isOutOfPlay = item => item?.status === 'assigned' || isBequeathed(item) || !!item?.ownership_status
export const inPlay = item => !isOutOfPlay(item)

// { name, heir, outside } eller null. heir er personen på listen; outside betyr at mottakeren ikke står på listen.
export function bequestRecipient(item, heirs = []) {
  if (!isBequeathed(item)) return null
  if (item.bequest_heir_id) {
    const heir = heirs.find(h => h.id === item.bequest_heir_id) || null
    return { name: heir?.name || L('person som er fjernet fra listen', 'person removed from the list'), heir, outside: false }
  }
  return { name: item.bequest_name, heir: null, outside: true }
}

// «Testamentert til Kari»
export const bequestText = (item, heirs = []) => {
  const r = bequestRecipient(item, heirs)
  return r ? L(`Testamentert til ${r.name}`, `Left by will to ${r.name}`) : null
}

// Forklaringen som står ved testamenterte gjenstander i fordelingen og protokollen
export const bequestDisclaimer = () => L(
  'Registrert av familien. Arvklart vurderer ikke testamentet. Gjenstandene fordeles ikke og regnes ikke med i summen per person; om verdien skal regnes med i arven, avhenger av testamentet.',
  'Registered by the family. Arvklart does not assess the will. These items are not distributed and are not counted in the totals per person; whether their value counts towards the inheritance depends on the will.')
