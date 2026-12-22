export const fileTypeLabel = (type) => (type === 'docx' ? 'DOCX' : 'PDF')

export function resumeDisplayName(filename, fileType) {
  const fallback = `${fileTypeLabel(fileType)} resume`
  if (typeof filename !== 'string' || !filename.trim()) return fallback

  const hasInvalidCharacter =
    filename.includes('/') ||
    filename.includes('\\') ||
    Array.from(filename).some((character) => {
      const codePoint = character.codePointAt(0)
      return codePoint < 32 || (codePoint >= 0x7f && codePoint <= 0x9f)
    })
  return hasInvalidCharacter ? fallback : filename
}
