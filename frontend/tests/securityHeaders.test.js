import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')

function directive(name) {
  const csp = headers
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.startsWith('Content-Security-Policy:'))
  assert.ok(csp, 'Content-Security-Policy header should exist')
  const part = csp
    .slice('Content-Security-Policy:'.length)
    .split(';')
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name} `))
  assert.ok(part, `CSP should define ${name}`)
  return part.split(/\s+/).slice(1)
}

test('CSP keeps production-only connect sources without staging hosts or wildcards', () => {
  assert.doesNotMatch(headers, /staging|onrender\.com/i)
  const sources = directive('connect-src')
  assert.ok(sources.includes("'self'"))
  for (const source of sources) {
    if (source === "'self'") continue
    assert.match(source, /^(?:https|wss):\/\//)
    assert.equal(source.includes('*'), false)
  }
  assert.deepEqual(directive('object-src'), ["'none'"])
  assert.deepEqual(directive('frame-src'), ["'none'"])
  assert.deepEqual(directive('frame-ancestors'), ["'none'"])
  assert.deepEqual(directive('base-uri'), ["'self'"])
})
