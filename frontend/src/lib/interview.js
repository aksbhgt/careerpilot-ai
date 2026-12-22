export const ROLE_SUGGESTIONS = [
  'Software Developer',
  'Frontend Developer',
  'Backend Developer',
  'Full Stack Developer',
  'Data Analyst',
  'Data Scientist',
  'Python Developer',
  'Java Developer',
  'DevOps Engineer',
  'QA / Test Engineer',
  'Mobile App Developer',
  'UI/UX Designer',
  'Product Manager',
  'Business Analyst',
  'Cybersecurity Analyst',
]

export const EXPERIENCE_OPTIONS = [
  { value: 'fresher', label: 'Fresher' },
  { value: '0_1_years', label: '0–1 years' },
  { value: '1_3_years', label: '1–3 years' },
  { value: '3_5_years', label: '3–5 years' },
  { value: '5_plus_years', label: '5+ years' },
]

export const INTERVIEW_TYPE_OPTIONS = [
  { value: 'technical', label: 'Technical' },
  { value: 'hr', label: 'HR' },
  { value: 'behavioral', label: 'Behavioral' },
  { value: 'mixed', label: 'Mixed' },
]

export const DIFFICULTY_OPTIONS = [
  { value: 'easy', label: 'Easy' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'challenging', label: 'Challenging' },
]

export const QUESTION_COUNT_OPTIONS = [5, 10, 15]

export const FOCUS_AREA_OPTIONS = [
  'Technical knowledge',
  'Problem solving',
  'Programming',
  'Data structures and algorithms',
  'Projects',
  'Communication',
  'HR questions',
  'Behavioral questions',
  'System design',
]

export const MAX_JOB_DESCRIPTION_CHARS = 3500
export const MAX_CUSTOM_FOCUS_CHARS = 120

export function normalizeFocusAreas(selected = [], custom = '') {
  const out = []
  const seen = new Set()
  for (const item of [...selected, custom]) {
    const value = String(item || '').trim().replace(/\s+/g, ' ')
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(value.slice(0, 40))
    if (out.length >= 8) break
  }
  return out
}

export function validateInterviewSetup(form) {
  const role = String(form.role || '').trim()
  if (role.length < 2) return { ok: false, error: 'Enter a target role (at least 2 characters).' }
  if (role.length > 100) return { ok: false, error: 'Target role is too long.' }
  if (!EXPERIENCE_OPTIONS.some((o) => o.value === form.level)) return { ok: false, error: 'Select a valid experience level.' }
  if (!INTERVIEW_TYPE_OPTIONS.some((o) => o.value === form.interviewType)) return { ok: false, error: 'Select a valid interview type.' }
  if (!DIFFICULTY_OPTIONS.some((o) => o.value === form.difficulty)) return { ok: false, error: 'Select a valid difficulty.' }
  if (!QUESTION_COUNT_OPTIONS.includes(Number(form.count))) return { ok: false, error: 'Select a valid question count.' }
  const jd = String(form.jobDescription || '')
  if (jd.length > MAX_JOB_DESCRIPTION_CHARS) return { ok: false, error: `Job description must be ${MAX_JOB_DESCRIPTION_CHARS} characters or less.` }
  const focusAreas = normalizeFocusAreas(form.focusAreas, form.customFocus)
  return {
    ok: true,
    value: {
      role,
      level: form.level,
      interview_type: form.interviewType,
      difficulty: form.difficulty,
      count: Number(form.count),
      focus_areas: focusAreas,
      job_description: jd.trim() || undefined,
    },
  }
}

export function formatDimensionLabel(key) {
  const map = {
    technical_correctness: 'Technical correctness',
    relevance: 'Relevance',
    clarity_structure: 'Clarity & structure',
    depth_understanding: 'Depth of understanding',
    communication: 'Communication',
  }
  return map[key] || key
}
