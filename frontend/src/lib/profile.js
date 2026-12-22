export const PROFILE_FIELD_MAX_LENGTH = 100

const PROFILE_FIELDS = ['full_name', 'course', 'interested_job_role']
const GREETING_EMOJIS = ['☀️', '🌱', '✨', '🚀', '🌟', '🌈', '🧭']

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
      const label =
        field === 'full_name'
          ? 'Full name'
          : field === 'course'
            ? 'Course'
            : 'Interested job role'
      errors[field] = `${label} must be ${PROFILE_FIELD_MAX_LENGTH} characters or fewer.`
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

export function timeBasedGreeting(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

export function dailyGreetingEmoji(date = new Date()) {
  const localDay = Math.floor(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000,
  )
  const index = ((localDay % GREETING_EMOJIS.length) + GREETING_EMOJIS.length) % GREETING_EMOJIS.length
  return GREETING_EMOJIS[index]
}

export function formatCourse(value) {
  return typeof value === 'string' ? value.trim().toUpperCase() : ''
}

export function formatJobRole(value) {
  if (typeof value !== 'string') return ''
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s-])([a-z])/g, (_, separator, letter) => `${separator}${letter.toUpperCase()}`)
}
