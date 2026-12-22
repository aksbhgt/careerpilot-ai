import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { buildSignupOptions } from '../lib/legalConsent'
import { AuthContext } from './authContext'

const callbackUrl = () => `${window.location.origin}/auth/callback`
const resetUrl = () => `${window.location.origin}/auth/reset-password`

export default function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // Fires once with the saved session (or none), then on every login, logout and token
    // refresh. Keep this callback free of other Supabase calls, which can deadlock here.
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const value = useMemo(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signUp: ({ email, password, fullName, consent }) =>
        supabase.auth.signUp({
          email,
          password,
          options: buildSignupOptions({
            fullName,
            consent,
            emailRedirectTo: callbackUrl(),
          }),
        }),
      signIn: ({ email, password }) => supabase.auth.signInWithPassword({ email, password }),
      signOut: (options) => supabase.auth.signOut(options),
      resendConfirmation: (email) =>
        supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: callbackUrl() } }),
      resendSignupOtp: (email) => supabase.auth.resend({ type: 'signup', email }),
      verifySignupOtp: ({ email, token }) =>
        supabase.auth.verifyOtp({ email, token, type: 'signup' }),
      requestPasswordReset: (email) =>
        supabase.auth.resetPasswordForEmail(email, { redirectTo: resetUrl() }),

      updatePassword: async (password) => {
        const result = await supabase.auth.updateUser({ password })
        if (!result.error) await supabase.auth.signOut({ scope: 'others' })
        return result
      },
      requestEmailChange: (newEmail) => supabase.auth.updateUser({ email: newEmail }),
      verifyEmailChangeOtp: ({ email, token }) =>
        supabase.auth.verifyOtp({ email, token, type: 'email_change' }),
      refreshSession: () => supabase.auth.refreshSession(),
    }),
    [session, loading],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
