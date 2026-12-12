import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

// Anything starting with VITE_ is bundled into public JavaScript, so a key that can
// bypass row-level security (a secret key or the legacy service_role key) must never be here.
function isPrivilegedKey(key) {
  if (key.startsWith('sb_secret_')) return true
  const payload = key.split('.')[1]
  if (!payload) return false
  try {
    const claims = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    return claims.role === 'service_role'
  } catch {
    return false
  }
}

if (!url || !publishableKey) {
  throw new Error(
    'Missing Supabase settings. Copy frontend/.env.example to frontend/.env, fill in ' +
      'VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then restart the dev server.',
  )
}

if (isPrivilegedKey(publishableKey)) {
  throw new Error(
    'VITE_SUPABASE_PUBLISHABLE_KEY contains a secret key. Use the sb_publishable_ key. ' +
      'If this key was ever deployed or committed, rotate it in the Supabase dashboard.',
  )
}

export const supabase = createClient(url, publishableKey)
