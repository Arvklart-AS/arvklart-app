// Statusen i et bo: de fire stegene (src/lib/bo/estateSteps.js) og den neste oppgaven («Anbefalt nå»,
// src/lib/bo/estateOverview.js). Toppfeltet (statuspanelet bak navneknappen) og stegsidene (fremdriftslinjen)
// viser det samme, så det hentes én gang per bo og deles. Endres gjenstander, ønsker eller «nei takk»
// (sanntid), eller ber en side om det (refreshEstateStatus), hentes det på nytt.
import { useEffect, useMemo, useState } from 'react'
import { getEstate, supabase } from '../lib/supabase'
import { getItemsWithResponses } from '../lib/bo/heirResponsesApi'
import { loadStatusExtras } from '../lib/bo/decisions'
import { approvalSummary } from '../lib/fordeling/approval'
import { estateSteps, currentStep, estateFacts } from '../lib/bo/estateSteps'
import { overviewCounts, recommendation } from '../lib/bo/estateOverview'
import { buildRemainingSteps } from '../lib/bo/estateProgress'

const store = new Map() // `${bo}:${bruker}` -> { data, at, loading, subs:Set, channel, timer, run }
const FRESH_MS = 20000

async function fetchStatus(estateId, userId) {
  const [{ data: estate }, { data: items }, { data: membership }, extras, approval] = await Promise.all([
    getEstate(estateId),
    getItemsWithResponses(estateId),
    supabase.from('estate_members').select('role').eq('estate_id', estateId).eq('user_id', userId).maybeSingle(),
    loadStatusExtras(estateId),
    approvalSummary(estateId, userId).catch(() => null),
  ])
  return { estate, items: items || [], myRole: membership?.role || 'member', extras, approval }
}

function entry(key) {
  if (!store.has(key)) store.set(key, { data: null, at: 0, subs: new Set(), run: 0 })
  return store.get(key)
}

function load(estateId, userId, force = false) {
  const key = `${estateId}:${userId}`
  const e = entry(key)
  if (!force && (e.loading || Date.now() - e.at < FRESH_MS)) return
  const run = ++e.run
  e.loading = true
  fetchStatus(estateId, userId).then(
    data => { if (run !== e.run) return; e.data = data; e.at = Date.now(); e.loading = false; e.subs.forEach(f => f()) },
    () => { if (run === e.run) e.loading = false },
  )
}

// En side som har endret noe statusen bygger på (svar, tildeling, forslag), ber om ny status
export function refreshEstateStatus(estateId) {
  for (const key of store.keys()) {
    if (!key.startsWith(`${estateId}:`)) continue
    const [, userId] = key.split(':')
    load(estateId, userId, true)
  }
}

export function useEstateStatus(estateId, userId, { isDemo = false } = {}) {
  const key = estateId && userId ? `${estateId}:${userId}` : null
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!key) return
    const e = entry(key)
    const sub = () => setTick(t => t + 1)
    e.subs.add(sub)
    load(estateId, userId)
    // Én sanntidskanal per bo, så lenge noen viser statusen
    if (!e.channel) {
      const again = () => { clearTimeout(e.timer); e.timer = setTimeout(() => load(estateId, userId, true), 400) }
      e.channel = supabase.channel(`status-${key}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: `estate_id=eq.${estateId}` }, again)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'interests' }, again)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'item_passes' }, again)
        .subscribe()
    }
    return () => {
      e.subs.delete(sub)
      if (!e.subs.size && e.channel) { clearTimeout(e.timer); supabase.removeChannel(e.channel); e.channel = null }
    }
  }, [key, estateId, userId])

  const data = key ? store.get(key)?.data : null
  return useMemo(() => {
    if (!data) return { loading: true, steps: null, current: 0, next: null, facts: null, refresh: () => key && load(estateId, userId, true) }
    const isAdmin = data.myRole === 'admin'
    const steps = estateSteps({ estateId, userId, items: data.items, extras: data.extras, approval: data.approval, isAdmin })
    const counts = overviewCounts({ items: data.items, userId, extras: data.extras })
    const remaining = data.extras ? buildRemainingSteps({ estateId, userId, items: data.items, ...data.extras, proposal: data.approval ? { needsMyResponse: data.approval.needsMyResponse } : null }) : null
    const next = recommendation({ estateId, estate: data.estate, counts, steps: remaining, isAdmin, isDemo })
    return {
      loading: false, ...data, isAdmin, steps, current: currentStep(steps), next, counts, remaining,
      facts: estateFacts({ userId, items: data.items, extras: data.extras }),
      refresh: () => load(estateId, userId, true),
    }
  }, [data, estateId, userId, isDemo, key])
}
