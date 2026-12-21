export function runResumeDeleteOnce(lock, request) {
  if (lock.current) return null

  lock.current = true
  return Promise.resolve()
    .then(request)
    .finally(() => {
      lock.current = false
    })
}
