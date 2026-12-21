/* Reads the saved profile and provides its default value. */
import type { Profile } from '../types'

export const defaultProfile: Profile = { username: 'Younes', name: '', email: '', bio: '', photo: '' }

function readText(value: unknown) {
  return typeof value === 'string' ? value : ''
}

export function readSavedProfile() {
  try {
    const savedProfile = window.localStorage.getItem('memex-profile')
    if (!savedProfile) return { profile: defaultProfile, status: '' }

    const parsed: unknown = JSON.parse(savedProfile)
    if (typeof parsed !== 'object' || parsed === null) {
      return { profile: defaultProfile, status: 'Your saved profile could not be read. You can create a new one.' }
    }

    const saved = parsed as Record<string, unknown>
    if (typeof saved.bio !== 'string' || typeof saved.photo !== 'string') {
      return { profile: defaultProfile, status: 'Your saved profile could not be read. You can create a new one.' }
    }

    return {
      profile: {
        username: readText(saved.username) || defaultProfile.username,
        name: readText(saved.name),
        email: readText(saved.email),
        bio: saved.bio,
        photo: saved.photo,
      },
      status: '',
    }
  } catch {
    return { profile: defaultProfile, status: 'Your saved profile could not be loaded. Changes may not be saved.' }
  }
}
