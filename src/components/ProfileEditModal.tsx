/* Dialog for editing the profile name, photo, email, and bio. */
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import type { interfaceText } from '../i18n'
import type { Profile as ProfileData } from '../types'

type ProfileEditModalProps = {
  text: typeof interfaceText.en
  profile: ProfileData
  onClose: () => void
  onSave: (changes: Partial<ProfileData>) => void
}

const maxPhotoBytes = 2 * 1024 * 1024

export default function ProfileEditModal({ text, profile, onClose, onSave }: ProfileEditModalProps) {
  const [draft, setDraft] = useState<ProfileData>(profile)
  const [error, setError] = useState('')
  const dialogRef = useRef<HTMLElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    closeButtonRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
        return
      }
      if (event.key !== 'Tab') return

      const focusableElements = dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
      )
      if (!focusableElements?.length) return
      const first = focusableElements[0]
      const last = focusableElements[focusableElements.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  function updateDraft(changes: Partial<ProfileData>) {
    setDraft((current) => ({ ...current, ...changes }))
    setError('')
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {    const photo = event.target.files?.[0]
    event.target.value = ''
    if (!photo) return
    if (!photo.type.startsWith('image/')) {
      setError(text.chooseImageFile)
      return
    }
    if (photo.size > maxPhotoBytes) {
      setError(text.photoTooLarge)
      return
    }

    const reader = new FileReader()
    reader.addEventListener('load', () => {
      if (typeof reader.result !== 'string') {
        setError(text.photoReadFailed)
        return
      }
      setDraft((current) => ({ ...current, photo: reader.result as string }))
      setError('')    })
    reader.addEventListener('error', () => setError(text.photoReadFailed))
    reader.readAsDataURL(photo)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.name.trim()
    const email = draft.email.trim()
    if (!name) {
      setError(text.nameRequired)
      return
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(text.emailInvalid)
      return
    }
    onSave({ name, email, bio: draft.bio, photo: draft.photo })
  }

  const previewName = draft.name.trim() || text.student

  return (
    <div
      className="profile-edit-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="profile-edit-modal"
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-edit-title"
      >
        <header className="profile-edit-header">
          <div>
            <p className="section-kicker">{text.yourStory}</p>
            <h2 id="profile-edit-title">{text.editProfile}</h2>
            <p>{text.editProfileIntro}</p>
          </div>
          <button
            ref={closeButtonRef}
            className="profile-edit-close"
            type="button"
            onClick={onClose}
            aria-label={text.cancel}
          >
            ×
          </button>
        </header>

        <form onSubmit={handleSubmit} noValidate>
          <div className="profile-edit-photo">
            <span className="profile-avatar profile-edit-avatar">
              {draft.photo
                ? <img src={draft.photo} alt="" />
                : <span aria-hidden="true">{previewName.charAt(0)}</span>}
            </span>
            <div className="profile-edit-photo-actions">
              <strong>{text.profilePicture}</strong>
              <div className="profile-photo-actions">
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                >
                  {draft.photo ? text.changePhoto : text.addPhoto}
                </button>
                {draft.photo && (
                  <button
                    className="text-button"
                    type="button"
                    onClick={() => updateDraft({ photo: '' })}
                  >
                    {text.removePhoto}
                  </button>
                )}
              </div>
              <input
                ref={photoInputRef}
                className="visually-hidden"
                type="file"
                accept="image/*"
                aria-label={text.profilePicture}
                onChange={handlePhotoChange}
              />
              <small className="profile-help">{text.imageHelp}</small>
            </div>
          </div>

          <label className="profile-edit-field">
            <span>{text.name}</span>
            <input
              type="text"
              value={draft.name}
              maxLength={60}
              placeholder={text.namePlaceholder}
              autoComplete="name"
              onChange={(event) => updateDraft({ name: event.target.value })}
            />
          </label>

          <label className="profile-edit-field">
            <span>{text.email}</span>
            <input
              type="email"
              value={draft.email}
              maxLength={120}
              placeholder={text.emailPlaceholder}
              autoComplete="email"
              onChange={(event) => updateDraft({ email: event.target.value })}
            />
            <small>{text.emailHelp}</small>
          </label>

          <label className="profile-edit-field">
            <span>{text.bio}</span>
            <textarea
              value={draft.bio}
              maxLength={300}
              rows={4}
              placeholder={text.tellAboutYourself}
              onChange={(event) => updateDraft({ bio: event.target.value })}
            />
            <small className="profile-edit-count">{draft.bio.length}/300</small>
          </label>

          {error && <p className="profile-edit-error" role="alert">{error}</p>}

          <footer className="profile-edit-actions">
            <button className="profile-edit-cancel" type="button" onClick={onClose}>
              {text.cancel}
            </button>
            <button className="primary-button" type="submit">
              {text.saveChanges}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
