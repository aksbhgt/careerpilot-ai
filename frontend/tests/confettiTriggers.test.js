import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const interview = readFileSync(new URL('../src/pages/dashboard/Interview.jsx', import.meta.url), 'utf8')
const analysis = readFileSync(new URL('../src/components/dashboard/ResumeAnalysis.jsx', import.meta.url), 'utf8')

test('interview celebrates after every accepted answer submission (not score-gated)', () => {
  // Success path: POST answer, GET updated session, then celebrate.
  assert.match(interview, /await api\.post\(`\/api\/interview\/sessions\/\$\{session\.id\}\/answers`[\s\S]*?const updated = await api\.get\(`\/api\/interview\/sessions\/\$\{session\.id\}`\)[\s\S]*?celebrate\(\)/)
  // Regression: no score/completion gating.
  assert.doesNotMatch(interview, /score\s*>=\s*8\)\s*celebrate\(\)/)
  assert.doesNotMatch(interview, /updated\.status === 'completed' \|\| latest\?\.evaluation\?\.score/)
})

test('interview does not celebrate on failed submission path', () => {
  const submitBlock = interview.match(/async function submitAnswer[\s\S]*?finally \{[\s\S]*?\n  \}/)?.[0] || ''
  assert.ok(submitBlock.includes('celebrate()'))
  // celebrate appears once in the handler and only in the try (before catch).
  const tryBlock = submitBlock.match(/try \{[\s\S]*?\n\s*\} catch/)?.[0] || ''
  const catchBlock = submitBlock.match(/\} catch \(err\) \{[\s\S]*?\n\s*\} finally/)?.[0] || ''
  assert.match(tryBlock, /celebrate\(\)/)
  assert.doesNotMatch(catchBlock, /celebrate\(\)/)
})

test('resume analysis celebrates only after successful analysis response', () => {
  const handler = analysis.match(/async function handleSubmit[\s\S]*?finally \{[\s\S]*?\n  \}/)?.[0] || ''
  assert.ok(handler, 'handleSubmit handler missing')
  const tryBlock = handler.match(/try \{[\s\S]*?\n\s*\} catch/)?.[0] || ''
  const catchBlock = handler.match(/\} catch \(err\) \{[\s\S]*?\n\s*\} finally/)?.[0] || ''
  assert.match(tryBlock, /await api\.post\(`\/api\/resume\/\$\{resume\.id\}\/analyze`[\s\S]*?celebrate\(\)/)
  assert.doesNotMatch(catchBlock, /celebrate\(\)/)
})
