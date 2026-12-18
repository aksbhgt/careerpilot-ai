import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import {
  buildSignupOptions,
  hasRequiredSignupConsent,
  LEGAL_PATHS,
  LEGAL_POLICY_VERSION,
} from '../src/lib/legalConsent.js'

test('signup requires age declaration, Terms acceptance, and Privacy acknowledgement', () => {
  assert.equal(hasRequiredSignupConsent({ ageConfirmed: true, termsAccepted: true, privacyAcknowledged: true }), true)
  assert.equal(hasRequiredSignupConsent({ ageConfirmed: false, termsAccepted: true, privacyAcknowledged: true }), false)
  assert.equal(hasRequiredSignupConsent({ ageConfirmed: true, termsAccepted: false, privacyAcknowledged: true }), false)
  assert.equal(hasRequiredSignupConsent({ ageConfirmed: true, termsAccepted: true, privacyAcknowledged: false }), false)
})

test('signup options include the accepted policy version and reject incomplete consent', () => {
  const options = buildSignupOptions({
    fullName: 'Asha',
    consent: { ageConfirmed: true, termsAccepted: true, privacyAcknowledged: true },
    emailRedirectTo: 'https://example.test/auth/callback',
  })

  assert.deepEqual(options, {
    data: {
      full_name: 'Asha',
      age_over_18: true,
      terms_accepted: true,
      privacy_acknowledged: true,
      legal_policy_version: LEGAL_POLICY_VERSION,
    },
    emailRedirectTo: 'https://example.test/auth/callback',
  })
  assert.throws(
    () =>
      buildSignupOptions({
        fullName: 'Asha',
        consent: { ageConfirmed: true, termsAccepted: false, privacyAcknowledged: true },
        emailRedirectTo: 'https://example.test/auth/callback',
      }),
    /consent are required/,
  )
})

test('legal policy routes are mounted at their public paths', async () => {
  assert.deepEqual(LEGAL_PATHS, { privacy: '/privacy', terms: '/terms' })
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8')
  assert.match(app, /path={LEGAL_PATHS\.privacy} element={<PrivacyPolicy \/>}/)
  assert.match(app, /path={LEGAL_PATHS\.terms} element={<TermsOfService \/>}/)
})
