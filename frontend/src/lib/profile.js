export const PROFILE_FIELD_MAX_LENGTH = 100

const PROFILE_FIELDS = ['full_name', 'course']

export function normalizeProfile(profile) {
  return Object.fromEntries(
    PROFILE_FIELDS.map((field) => [
      field,
      typeof profile?.[field] === 'string' ? profile[field] : '',
    ]),
  )
}

export function validateProfile(values) {
  const errors = {}
  for (const field of PROFILE_FIELDS) {
    if (values[field].length > PROFILE_FIELD_MAX_LENGTH) {
      errors[field] = `${field === 'full_name' ? 'Full name' : 'Course'} must be ${PROFILE_FIELD_MAX_LENGTH} characters or fewer.`
    }
  }
  return errors
}

export function profileUpdatePayload(values) {
  return Object.fromEntries(
    PROFILE_FIELDS.map((field) => {
      const value = values[field].trim()
      return [field, value || null]
    }),
  )
}
