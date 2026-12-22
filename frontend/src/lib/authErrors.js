// Turns a Supabase auth error into a message a first-time user can act on.
const messages = {
  invalid_credentials: 'Email or password is incorrect.',
  email_not_confirmed:
    'Confirm your email first. Enter the 6-digit code from your signup email, or resend a new code.',
  weak_password: 'Choose a stronger password with at least 8 characters.',
  email_address_invalid: 'Enter a valid email address.',
  user_already_exists: 'An account with this email already exists. Log in instead.',
  over_email_send_rate_limit: 'Too many emails sent. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a few minutes and try again.',
  same_password: 'Choose a password different from your current one.',
  session_not_found: 'This reset link has expired. Request a new one on the forgot password page.',
  signup_disabled: 'Sign up is closed right now. Please try again later.',
  otp_expired: 'This code is invalid or has expired. Request a new code and try again.',
  email_exists: 'That email address is already associated with another account.',
}

export function authErrorMessage(error) {
  if (error?.code && messages[error.code]) return messages[error.code]
  // Thrown by supabase-js when the session behind a reset link no longer exists.
  if (error?.name === 'AuthSessionMissingError') return messages.session_not_found
  if (error?.name === 'AuthRetryableFetchError' || error?.name === 'TypeError') {
    return "Can't reach the server. Check your internet connection and try again."
  }
  return 'Something went wrong. Please try again.'
}
