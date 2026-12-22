import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  MAX_JOB_DESCRIPTION_CHARS,
  normalizeFocusAreas,
  validateInterviewSetup,
} from '../src/lib/interview.js'

test('normalizeFocusAreas trims, dedupes, keeps custom focus, and caps count', () => {
  assert.deepEqual(
    normalizeFocusAreas([' Projects ', 'projects', 'Communication'], '  System design  '),
    ['Projects', 'Communication', 'System design'],
  )
})

test('validateInterviewSetup builds payload with defaults/clean values', () => {
  const result = validateInterviewSetup({
    role: '  Python Developer ',
    level: 'fresher',
    interviewType: 'mixed',
    difficulty: 'balanced',
    count: 10,
    focusAreas: ['Projects'],
    customFocus: 'APIs',
    jobDescription: '  Build REST APIs  ',
  })
  assert.equal(result.ok, true)
  assert.deepEqual(result.value, {
    role: 'Python Developer',
    level: 'fresher',
    interview_type: 'mixed',
    difficulty: 'balanced',
    count: 10,
    focus_areas: ['Projects', 'APIs'],
    job_description: 'Build REST APIs',
  })
})

test('validateInterviewSetup rejects invalid and oversized inputs', () => {
  assert.equal(validateInterviewSetup({ role: 'x', level: 'fresher', interviewType: 'mixed', difficulty: 'balanced', count: 10 }).ok, false)
  assert.equal(
    validateInterviewSetup({
      role: 'Dev',
      level: 'fresher',
      interviewType: 'mixed',
      difficulty: 'balanced',
      count: 10,
      jobDescription: 'x'.repeat(MAX_JOB_DESCRIPTION_CHARS + 1),
    }).ok,
    false,
  )
  assert.equal(
    validateInterviewSetup({
      role: 'Dev',
      level: 'nope',
      interviewType: 'mixed',
      difficulty: 'balanced',
      count: 10,
    }).ok,
    false,
  )
})


test('validateInterviewSetup accepts all supported counts and difficulties', () => {
  for (const count of [5, 10, 15]) {
    for (const difficulty of ['easy', 'balanced', 'challenging']) {
      const result = validateInterviewSetup({
        role: 'Data Analyst',
        level: 'fresher',
        interviewType: 'technical',
        difficulty,
        count,
        focusAreas: ['SQL'],
        customFocus: '',
        jobDescription: '',
      })
      assert.equal(result.ok, true)
      assert.equal(result.value.count, count)
      assert.equal(result.value.difficulty, difficulty)
    }
  }
})
