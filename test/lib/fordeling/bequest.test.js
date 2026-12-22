// Testamenterte gjenstander (src/lib/fordeling/bequest.js)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isBequeathed, inPlay, isOutOfPlay, bequestRecipient, bequestText } from '../../../src/lib/fordeling/bequest.js'
import { singleInterestAssignments } from '../../../src/lib/fordeling/distribution.js'
import { isContested, getUndecided } from '../../../src/lib/bo/estateProgress.js'

const heirs = [{ id: 'K', name: 'Kari', user_id: 'k', relationship: 'Barn' }, { id: 'L', name: 'Lars', user_id: 'l', relationship: 'Barn' }]
const members = [{ user_id: 'k', profiles: { email: 'k@x' } }, { user_id: 'l', profiles: { email: 'l@x' } }]

test('testamentert til en person på listen eller en som ikke står der', () => {
  assert.equal(isBequeathed({}), false)
  assert.equal(isBequeathed({ bequest_heir_id: 'K' }), true)
  assert.equal(isBequeathed({ bequest_name: 'Kirkens Bymisjon' }), true)
  assert.deepEqual(bequestRecipient({ bequest_heir_id: 'K' }, heirs), { name: 'Kari', heir: heirs[0], outside: false })
  assert.deepEqual(bequestRecipient({ bequest_name: 'Kirkens Bymisjon' }, heirs), { name: 'Kirkens Bymisjon', heir: null, outside: true })
  assert.equal(bequestRecipient({}, heirs), null)
  assert.equal(bequestText({ bequest_heir_id: 'L' }, heirs), 'Testamentert til Lars')
})

test('en testamentert gjenstand er ute av fordelingen, som en tildelt', () => {
  assert.equal(inPlay({ status: 'active' }), true)
  assert.equal(isOutOfPlay({ status: 'assigned' }), true)
  assert.equal(isOutOfPlay({ status: 'active', bequest_name: 'Noen' }), true)
})

test('ingen metode og ingen svar venter på en testamentert gjenstand', () => {
  const b = { id: 'b', status: 'active', bequest_heir_id: 'K', interests: [{ user_id: 'k' }, { user_id: 'l' }] }
  const solo = { id: 's', status: 'active', bequest_name: 'Noen', interests: [{ user_id: 'k' }] }
  const none = { id: 'n', status: 'active', bequest_name: 'Noen', interests: [] }
  const passes = [{ item_id: 's', user_id: 'l' }]
  assert.equal(isContested(b), false)
  assert.deepEqual(singleInterestAssignments([solo], members, passes, heirs), { ready: [], unlinked: [], waiting: [] })
  assert.deepEqual(getUndecided([b, solo, none], members, [], heirs), [])
})
