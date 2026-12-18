export const LEGAL_POLICY_VERSION = '2026-12-18'

export const LEGAL_PATHS = {
  privacy: '/privacy',
  terms: '/terms',
}

export function hasRequiredSignupConsent(consent) {
  return (
    consent?.ageConfirmed === true &&
    consent?.termsAccepted === true &&
    consent?.privacyAcknowledged === true
  )
}

export function buildSignupOptions({ fullName, consent, emailRedirectTo }) {
  if (!hasRequiredSignupConsent(consent)) {
    throw new Error('Age declaration and legal consent are required.')
  }

  return {
    data: {
      full_name: fullName,
      age_over_18: true,
      terms_accepted: true,
      privacy_acknowledged: true,
      legal_policy_version: LEGAL_POLICY_VERSION,
    },
    emailRedirectTo,
  }
}
