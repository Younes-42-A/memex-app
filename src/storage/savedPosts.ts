/* Reads and writes the ids of feed posts saved on this device. */
const storageKey = 'memex-saved-posts'

export function readSavedPostIds(): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((id): id is string => typeof id === 'string')
  } catch {
    return []
  }
}

export function writeSavedPostIds(ids: string[]) {
  window.localStorage.setItem(storageKey, JSON.stringify(ids))
}
