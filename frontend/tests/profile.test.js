import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  dailyGreetingEmoji,
  formatCourse,
  formatJobRole,
  normalizeProfile,
  profileUpdatePayload,
  timeBasedGreeting,
  validateProfile,
} from '../src/lib/profile.js'

test('normalizes profile fields without exposing extra fields', () => {
  assert.deepEqual(
    normalizeProfile({
      full_name: 'Asha',
      course: null,
      interested_job_role: 'Developer',
      plan: 'premium',
    }),
    { full_name: 'Asha', course: '', interested_job_role: 'Developer' },
  )
})

test('validates profile fields against the API limit', () => {
  const errors = validateProfile({
    full_name: 'A'.repeat(101),
    course: 'B'.repeat(100),
    interested_job_role: 'C'.repeat(101),
  })

  assert.deepEqual(Object.keys(errors), ['full_name', 'interested_job_role'])
})

test('trims profile values and sends blanks as null', () => {
  assert.deepEqual(
    profileUpdatePayload({
      full_name: ' Asha ',
      course: '   ',
      interested_job_role: ' Developer ',
    }),
    { full_name: 'Asha', course: null, interested_job_role: 'Developer' },
  )
})

test('chooses a greeting based on the local time of day', () => {
  assert.equal(timeBasedGreeting(new Date(2026, 0, 1, 8)), 'Good morning')
  assert.equal(timeBasedGreeting(new Date(2026, 0, 1, 14)), 'Good afternoon')
  assert.equal(timeBasedGreeting(new Date(2026, 0, 1, 19)), 'Good evening')
})

test('formats course and job-role values for display without changing stored values', () => {
  assert.equal(formatCourse(' ba '), 'BA')
  assert.equal(formatJobRole(' cyber security analyst '), 'Cyber Security Analyst')
  assert.equal(formatJobRole('cyber   security analyst'), 'Cyber Security Analyst')
  assert.equal(formatJobRole('data-science engineer'), 'Data-Science Engineer')
  assert.equal(formatCourse(null), '')
  assert.equal(formatCourse('  '), '')
  assert.equal(formatJobRole(null), '')
  assert.equal(formatJobRole('  '), '')
})

test('selects a stable greeting emoji for each local date', () => {
  const morning = new Date(2026, 0, 1, 8)
  const evening = new Date(2026, 0, 1, 20)
  const nextDay = new Date(2026, 0, 2, 8)

  assert.equal(dailyGreetingEmoji(morning), dailyGreetingEmoji(evening))
  assert.notEqual(dailyGreetingEmoji(morning), dailyGreetingEmoji(nextDay))
})
