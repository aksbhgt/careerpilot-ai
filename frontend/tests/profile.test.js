import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  normalizeProfile,
  profileUpdatePayload,
  validateProfile,
} from '../src/lib/profile.js'

test('normalizes profile fields without exposing extra fields', () => {
  assert.deepEqual(
    normalizeProfile({ full_name: 'Asha', course: null, plan: 'premium' }),
    { full_name: 'Asha', course: '' },
  )
})

test('validates profile fields against the API limit', () => {
  const errors = validateProfile({
    full_name: 'A'.repeat(101),
    course: 'B'.repeat(100),
  })

  assert.deepEqual(Object.keys(errors), ['full_name'])
})

test('trims profile values and sends blanks as null', () => {
  assert.deepEqual(
    profileUpdatePayload({ full_name: ' Asha ', course: '   ' }),
    { full_name: 'Asha', course: null },
  )
})
