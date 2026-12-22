// Tekst for hendelsene i fordelingsloggen (estate_events) på brukerens språk. Brukes i «Historikk» og
// senere i protokollen. nameOf(userId) gir visningsnavnet; ukjente og slettede brukere får en fast tekst.
import { L } from '../oversettelse/lang.js'
import { formatNOK } from '../oversettelse/format.js'
import { spouseKind, spouseRole, spouseLaw } from './ownership.js'

// Ektefelle, samboer eller ikke avklart for en hendelse om ektefellens rett
const kindOfEvent = d => spouseKind(d?.relationship) || 'unclear'
const role = d => spouseRole(kindOfEvent(d))

const formatKr = v => formatNOK(Number(v))

export const DELETED_USER = '00000000-0000-0000-0000-000000000000'

export const methodLabel = m => ({
  manual: L('valgt av administrator', 'chosen by the administrator'),
  single: L('den eneste som ønsket den', 'the only one who wanted it'),
  lottery: L('etter loddtrekning', 'after drawing lots'),
  snake: L('i runder', 'in rounds'),
  equal: L('etter jevn verdifordeling', 'by equal value'),
  spouse_right: L('gjenlevende ektefelle eller samboer overtar (arveloven §§ 113–114 eller husstandsfellesskapsloven § 2)', 'the surviving spouse or cohabitant takes it over (Inheritance Act sections 113–114 or Joint Household Act section 2)'),
}[m] || '')

export function makeNameOf(members = []) {
  const names = new Map(members.map(m => [m.user_id, m.profiles?.display_name || m.display_name]))
  return id => (id === DELETED_USER ? L('slettet bruker', 'deleted user') : names.get(id) || L('tidligere medlem', 'former member'))
}

export function eventText(e, nameOf) {
  const d = e.data || {}
  const who = e.actor ? nameOf(e.actor) : L('Arvklart', 'Arvklart')
  switch (e.kind) {
    // Fra 20261021 står mottakeren som person på listen (d.name); eldre hendelser har bare kontoen (d.to/d.from)
    // pending_responses (fra 20261023): kontoene som ikke hadde svart da gjenstanden ble tildelt. Ikke «nei takk».
    case 'assigned': {
      const n = Array.isArray(d.pending_responses) ? d.pending_responses.length : 0
      const before = n ? L(` før alle hadde svart (${n} hadde ikke svart)`, ` before everyone had answered (${n} had not answered)`) : ''
      const w = Array.isArray(d.warnings) ? d.warnings : []
      const others = w.includes('others_want') ? L(', selv om andre også ønsket den', ', although others wanted it too') : ''
      const outside = w.includes('outside') ? L(', og bekreftet at personer på listen som ikke er med i boet, er spurt', ', and confirmed that people on the list who have not joined have been asked') : ''
      return L(`${who} tildelte gjenstanden til ${d.name || nameOf(d.to)} (${methodLabel(d.method)})${before}${others}${outside}`, `${who} assigned the item to ${d.name || nameOf(d.to)} (${methodLabel(d.method)})${before}${others}${outside}`)
    }
    case 'unassigned': return L(`${who} angret tildelingen til ${d.name || nameOf(d.from)}`, `${who} undid the assignment to ${d.name || nameOf(d.from)}`)
    case 'assignment_confirmed': return L(`${who} bekreftet at ${d.name} skal ha gjenstanden`, `${who} confirmed that ${d.name} should have the item`)
    case 'heir_receives_set': return d.value
      ? L(`${who} registrerte at ${d.name} kan få gjenstander`, `${who} registered that ${d.name} can receive items`)
      : L(`${who} registrerte at ${d.name} ikke skal få gjenstander`, `${who} registered that ${d.name} will not receive items`)
    case 'lottery_draw': {
      const names = (d.candidates || []).map(nameOf).join(', ')
      const winner = d.winner_name || nameOf(d.winner)
      return L(`Loddtrekning nr. ${d.draw_no} blant ${names}: ${winner} ble trukket`, `Draw no. ${d.draw_no} among ${names}: ${winner} was drawn`)
    }
    case 'wish_added': return L(`${nameOf(d.user_id)} ønsker denne`, `${nameOf(d.user_id)} wants this`)
    case 'wish_removed': return L(`${nameOf(d.user_id)} trakk ønsket sitt`, `${nameOf(d.user_id)} withdrew their wish`)
    case 'pass_added': return L(`${nameOf(d.user_id)} sa nei takk`, `${nameOf(d.user_id)} said no thanks`)
    case 'pass_removed': return L(`${nameOf(d.user_id)} angret «nei takk»`, `${nameOf(d.user_id)} undid «no thanks»`)
    case 'agreed_value_set': {
      const src = { ai: L('fra AI-anslaget', 'from the AI estimate'), heir: L('fra en arvings forslag', 'from an heir’s suggestion'), manual: L('manuelt', 'manually') }[d.source] || ''
      return d.value === null || d.value === undefined
        ? L(`${who} fjernet fordelingsverdien`, `${who} removed the distribution value`)
        : L(`${who} satte fordelingsverdi ${formatKr(d.value)} ${src}`, `${who} set the distribution value to ${formatKr(d.value)} ${src}`)
    }
    case 'member_removed': {
      // Den fjernede er ikke lenger medlem; navnet fra arvelisten står i hendelsen
      const names = (d.heirs || []).map(h => h.name).filter(Boolean).join(', ')
      const whom = names || nameOf(d.user_id)
      return names
        ? L(`${who} fjernet ${whom} fra boet. ${whom} kan ikke bli med igjen før tilgangen gis tilbake`, `${who} removed ${whom} from the estate. ${whom} cannot rejoin until access is restored`)
        : L(`${who} fjernet ${whom} fra boet`, `${who} removed ${whom} from the estate`)
    }
    case 'member_access_restored': return L(`${who} ga ${d.name} tilgang igjen; personen kan bli med via invitasjonen`, `${who} restored access for ${d.name}; they can join via the invitation`)
    case 'heir_linked': return L(`${nameOf(d.user_id)} ble koblet til arvelisten ved å bli med via invitasjonen`, `${nameOf(d.user_id)} was linked to the list of heirs by joining via the invitation`)
    case 'shares_confirmed': return L(`${who} bekreftet at arveandelene gjelder fordelingen av innbo og løsøre`, `${who} confirmed that the inheritance shares apply to the household contents`)
    case 'shares_unconfirmed': return d.reason === 'heirs_changed'
      ? L('Bekreftelsen av arveandelene ble nullstilt fordi arvelisten ble endret', 'The confirmation of the shares was reset because the list of heirs changed')
      : L(`${who} trakk bekreftelsen av arveandelene`, `${who} withdrew the confirmation of the shares`)
    case 'disposition_set': {
      const label = { sell: L('selges', 'be sold'), donate: L('gis bort', 'be given away'), discard: L('kastes', 'be discarded') }[d.disposition]
      if (d.reason === 'assigned') return L('Disponeringen ble fjernet fordi gjenstanden ble tildelt en arving', 'The disposition was removed because the item was assigned to an heir')
      return label ? L(`${who} foreslo at gjenstanden skal ${label}`, `${who} proposed that the item should ${label}`) : L(`${who} satte gjenstanden tilbake til «ikke bestemt»`, `${who} set the item back to «not decided»`)
    }
    case 'bequest_set': {
      const to = d.outside ? L(`${d.name} (står ikke på listen)`, `${d.name} (not on the list)`) : d.name
      return d.previous
        ? L(`${who} endret testamentet: gjenstanden er testamentert til ${to}`, `${who} changed the will entry: the item is left to ${to}`)
        : L(`${who} registrerte at gjenstanden er testamentert til ${to}`, `${who} registered that the item is left by will to ${to}`)
    }
    case 'bequest_cleared': return L(`${who} fjernet merket om at gjenstanden er testamentert`, `${who} removed the mark that the item is left by will`)
    // Tidligere gaver (20261222120000): d.name er mottakeren på listen, d.description gaven
    // Svar registrert for en person uten konto (20261225120000). replaced_by_own: personen har svart selv
    case 'proxy_response': {
      const n = d.name || L('en person', 'a person')
      if (d.replaced_by_own) return L(`${n} svarte selv, og svaret som var registrert for ${n}, ble erstattet`, `${n} answered themselves, and the answer registered for them was replaced`)
      if (!d.response) return L(`${who} fjernet svaret som var registrert for ${n}`, `${who} removed the answer registered for ${n}`)
      return d.response === 'want'
        ? L(`${who} registrerte at ${n} vil ha gjenstanden`, `${who} registered that ${n} wants the item`)
        : L(`${who} registrerte at ${n} sier nei takk`, `${who} registered that ${n} says no thanks`)
    }
    case 'gift_added': return L(`${who} registrerte en tidligere gave til ${d.name}: ${d.description}`, `${who} registered an earlier gift to ${d.name}: ${d.description}`)
    case 'gift_changed': return L(`${who} endret en tidligere gave til ${d.name}: ${d.description}`, `${who} changed an earlier gift to ${d.name}: ${d.description}`)
    case 'gift_removed': return L(`${who} fjernet en tidligere gave til ${d.previous?.name || L('en person', 'a person')}: ${d.previous?.description || ''}`, `${who} removed an earlier gift to ${d.previous?.name || 'a person'}: ${d.previous?.description || ''}`)
    // Krav på eierskap (20261223120000): d.name er den som gjør krav, d.outside at hen ikke står på listen
    // Ektefellens rett (20261224120000): d.kind === 'spouse_right'. Fra 20261226120000 logger add_spouse_claim også
    // relasjonen (d.relationship); uten den står «ektefelle eller samboer»
    case 'claim_added': if (d.kind === 'spouse_right') return L(`${who} registrerte at ${d.name} (${role(d)}) vil overta gjenstanden etter ${spouseLaw(kindOfEvent(d))}: «${d.reason}». Den står på vent.`,
      `${who} registered that ${d.name} (${role(d)}) wants to take over the item under the ${spouseLaw(kindOfEvent(d))}: «${d.reason}». It is on hold.`)
      return L(`${who} registrerte at ${d.name}${d.outside ? ' (står ikke på listen)' : ''} gjør krav på gjenstanden: «${d.reason}». Den står på vent.`,
      `${who} registered that ${d.name}${d.outside ? ' (not on the list)' : ''} claims the item: «${d.reason}». It is on hold.`)
    case 'claim_outcome_proposed': if (d.kind === 'spouse_right') return d.outcome === 'accepted'
      ? L(`${who} foreslo at ${d.name} (${role(d)}) overtar gjenstanden`, `${who} proposed that ${d.name} (${role(d)}) takes over the item`)
      : L(`${who} foreslo at ${d.name} (${role(d)}) ikke overtar gjenstanden: den fordeles som før`, `${who} proposed that ${d.name} (${role(d)}) does not take over the item: it is distributed as before`)
      return d.outcome === 'accepted'
      ? L(`${who} foreslo at kravet fra ${d.name} godtas: gjenstanden hører ikke til boet`, `${who} proposed accepting the claim from ${d.name}: the item is not part of the estate`)
      : L(`${who} foreslo at kravet fra ${d.name} avvises: gjenstanden fordeles som før`, `${who} proposed rejecting the claim from ${d.name}: the item is distributed as before`)
    case 'claim_confirmed': if (d.kind === 'spouse_right') return d.outcome === 'accepted'
      ? L(`${who} bekreftet at ${d.name} (${role(d)}) overtar gjenstanden`, `${who} confirmed that ${d.name} (${role(d)}) takes over the item`)
      : L(`${who} bekreftet at ${d.name} (${role(d)}) ikke overtar gjenstanden: den fordeles som før`, `${who} confirmed that ${d.name} (${role(d)}) does not take over the item: it is distributed as before`)
      return d.outcome === 'accepted'
      ? L(`${who} bekreftet at kravet fra ${d.name} godtas: gjenstanden hører ikke til boet`, `${who} confirmed accepting the claim from ${d.name}: the item is not part of the estate`)
      : L(`${who} bekreftet at kravet fra ${d.name} avvises: gjenstanden fordeles som før`, `${who} confirmed rejecting the claim from ${d.name}: the item is distributed as before`)
    case 'claim_withdrawn': if (d.kind === 'spouse_right') return L(`${who} trakk at ${d.name} (${role(d)}) vil overta gjenstanden. Den fordeles som før.`, `${who} withdrew that ${d.name} (${role(d)}) wants to take over the item. It is distributed as before.`)
      return L(`${who} trakk kravet fra ${d.name}. Gjenstanden fordeles som før.`, `${who} withdrew the claim from ${d.name}. The item is distributed as before.`)
    case 'heir_added': return L(`${who} la ${d.name} til på arvelisten${d.must_approve ? '' : ' (godkjenner ikke)'}`, `${who} added ${d.name} to the list of heirs${d.must_approve ? '' : ' (does not approve)'}`)
    case 'heir_removed': return L(`${who} fjernet ${d.name} fra arvelisten`, `${who} removed ${d.name} from the list of heirs`)
    case 'heir_changed': return L(`${who} endret ${d.name} på arvelisten`, `${who} changed ${d.name} on the list of heirs`)
    case 'decider_added': return L(`${who} gjorde ${d.name} til beslutningstaker`, `${who} made ${d.name} a decision-maker`)
    case 'decider_removal_requested': return L(`${who} ba om at ${d.name} ikke skal godkjenne fordelingen («${d.reason}»)`, `${who} requested that ${d.name} should not approve the distribution («${d.reason}»)`)
    case 'decider_removed': return d.by_self
      ? L(`${d.name} valgte å ikke godkjenne fordelingen («${d.reason}»)`, `${d.name} chose not to approve the distribution («${d.reason}»)`)
      : L(`${who} bekreftet at ${d.name} ikke skal godkjenne fordelingen`, `${who} confirmed that ${d.name} should not approve the distribution`)
    case 'representative_added': return L(`${who} registrerte ${nameOf(d.user_id)} som ${d.kind === 'verge' ? 'verge' : 'fullmektig'} for ${d.name} (ubekreftet)`, `${who} registered ${nameOf(d.user_id)} as ${d.kind === 'verge' ? 'guardian' : 'proxy'} for ${d.name} (unconfirmed)`)
    case 'representative_verified': return L(`${who} bekreftet representasjonen for ${nameOf(d.user_id)}`, `${who} confirmed the representation for ${nameOf(d.user_id)}`)
    case 'representative_revoked': return L(`${who} trakk representasjonen for ${nameOf(d.user_id)}`, `${who} withdrew the representation for ${nameOf(d.user_id)}`)
    case 'distribution_proposed': return L(`${who} la frem forslag til fordeling (versjon ${d.version_no})`, `${who} proposed the distribution (version ${d.version_no})`)
    case 'distribution_approved_by': return L(`Godkjenning registrert for ${d.name}${d.via_representative ? ' (via representant)' : ''}`, `Approval registered for ${d.name}${d.via_representative ? ' (via representative)' : ''}`)
    case 'distribution_objected_by': return L(`${d.name} er ikke enig i forslaget`, `${d.name} disagrees with the proposal`)
    case 'distribution_approved': return L(`Fordelingen (versjon ${d.version_no}) er godkjent av alle beslutningstakerne`, `The distribution (version ${d.version_no}) has been approved by all decision-makers`)
    default: return L('Endring registrert', 'Change recorded')
  }
}
