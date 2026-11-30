/* Renders the profile overview and opens the edit-profile dialog. */
import { useState } from 'react'
import type { interfaceText } from '../i18n'
import type { Profile as ProfileData } from '../types'
import ProfileEditModal from '../components/ProfileEditModal'

type ProfileProps = {
  text: typeof interfaceText.en
  username: string
  profile: ProfileData
  onUpdateProfile: (changes: Partial<ProfileData>) => void
}

export default function Profile({
  text,
  username,
  profile,
  onUpdateProfile,
}: ProfileProps) {
  const [editing, setEditing] = useState(false)
  const displayName = profile.name || username

  return (
    <section className="content-section profile-section" aria-labelledby="profile-title">
      <div className="section-heading">
        <div>
          <p className="section-kicker">{text.yourStory}</p>
          <h2 id="profile-title">{text.profile}</h2>
        </div>
        <button className="primary-button" type="button" onClick={() => setEditing(true)}>
          {text.editProfile}
        </button>
      </div>

      <div className="profile-card">
        <div className="profile-header">
          <div className="profile-avatar">
            {profile.photo
              ? <img src={profile.photo} alt={`${displayName}'s profile`} />
              : <span aria-hidden="true">{displayName.charAt(0)}</span>}
          </div>
          <div className="profile-identity">
            <h3>{displayName}</h3>
            <p>{profile.email || text.student}</p>
            <small className="profile-help">{text.profileHelp}</small>
          </div>
        </div>

        <div className="profile-bio">
          <span>{text.bio}</span>
          <p>{profile.bio || text.noBio}</p>
        </div>
      </div>

      {editing && (
        <ProfileEditModal
          text={text}
          profile={profile}
          onClose={() => setEditing(false)}
          onSave={(changes) => {
            onUpdateProfile(changes)
            setEditing(false)
          }}
        />
      )}
    </section>
  )
}
