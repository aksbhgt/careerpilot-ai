import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const analysis = readFileSync(new URL('../src/components/dashboard/ResumeAnalysis.jsx', import.meta.url), 'utf8')
const interview = readFileSync(new URL('../src/pages/dashboard/Interview.jsx', import.meta.url), 'utf8')

function extractFunction(source, name) {
  return source.match(new RegExp(`async function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}`))?.[0] || ''
}

test('resume analysis updates state from POST response without a follow-up GET', () => {
  const handler = extractFunction(analysis, 'handleSubmit')
  assert.ok(handler, 'handleSubmit handler missing')
  assert.match(handler, /await api\.post\(`\/api\/resume\/\$\{resume\.id\}\/analyze`/)
  assert.doesNotMatch(handler, /api\.get\(/)
  assert.match(handler, /setReport\(\(current\) => \(\{[\s\S]*?\.\.\.data[\s\S]*?improved: current\?\.improved \?\? data\.improved \?\? null/)
  assert.match(handler, /celebrate\(\)/)
})

test('resume analysis keeps initial saved-report load GET outside submit', () => {
  assert.match(analysis, /useEffect\([\s\S]*?api\.get\(`\/api\/resume\/\$\{resume\.id\}`\)/)
})

test('interview session creation loads detail because POST returns summary only', () => {
  const handler = extractFunction(interview, 'createSession')
  assert.ok(handler, 'createSession handler missing')
  assert.match(handler, /const created = await api\.post\('\/api\/interview\/sessions'/)
  assert.match(handler, /const detail = await api\.get\(`\/api\/interview\/sessions\/\$\{created\.id\}`\)/)
  assert.match(handler, /setSession\(detail\)/)
  assert.match(handler, /upsertSessionSummary\(detail\)/)
})

test('interview answer submission loads updated detail for report and hints', () => {
  const handler = extractFunction(interview, 'submitAnswer')
  assert.ok(handler, 'submitAnswer handler missing')
  const tryBlock = handler.match(/try \{[\s\S]*?\n\s*\} catch/) ?.[0] || ''
  assert.match(tryBlock, /await api\.post\(`\/api\/interview\/sessions\/\$\{session\.id\}\/answers`/)
  assert.match(tryBlock, /const updated = await api\.get\(`\/api\/interview\/sessions\/\$\{session\.id\}`\)/)
  assert.match(tryBlock, /setSession\(updated\)/)
  assert.match(tryBlock, /upsertSessionSummary\(updated\)/)
  assert.match(tryBlock, /celebrate\(\)/)
})

test('interview answer error path still refreshes authoritative state and keeps error visible', () => {
  const handler = extractFunction(interview, 'submitAnswer')
  const catchBlock = handler.match(/\} catch \(err\) \{[\s\S]*?\n\s*\} finally/) ?.[0] || ''
  assert.match(catchBlock, /setError\(getErrorMessage\(err\)\)/)
  assert.match(catchBlock, /const latest = await api\.get\(`\/api\/interview\/sessions\/\$\{session\.id\}`\)/)
  assert.match(catchBlock, /setSession\(latest\)/)
  assert.match(catchBlock, /upsertSessionSummary\(latest\)/)
})
