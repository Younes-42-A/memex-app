/* Instagram-style profile: header, stats, Posts/Saved tabs, and post grid. */
import { useEffect, useMemo, useState } from 'react'
import { feedItems } from '../data/feedItems'
import type { interfaceText } from '../i18n'
import type { Profile as ProfileData } from '../types'
import { loadRepositories } from '../workspaceStorage'
import type { StoredRepository } from '../workspaceStorage'

type ProfileProps = {
  text: typeof interfaceText.en
  username: string
  profile: ProfileData
  savedPostIds: string[]
  courseCount: number
  onEditProfile: () => void
  onToggleSavePost: (id: string) => void
}

type ProfilePost = {
  id: string
  name: string
  description: string
  language: string
}

export default function Profile({
  text,
  username,
  profile,
  savedPostIds,
  courseCount,
  onEditProfile,
  onToggleSavePost,
}: ProfileProps) {
  const [tab, setTab] = useState<'posts' | 'saved'>('posts')
  const [repositories, setRepositories] = useState<StoredRepository[]>([])

  useEffect(() => {
    let cancelled = false
    loadRepositories()
      .then(({ repositories: savedRepositories }) => {
        if (!cancelled) setRepositories(savedRepositories)
      })
      .catch(() => {
        /* The static feed still renders if stored repositories cannot load. */
      })
    return () => {
      cancelled = true
    }
  }, [])

  const userPosts = useMemo<ProfilePost[]>(
    () => repositories.map((repository) => ({
      id: repository.id,
      name: repository.name,
      description: repository.description,
      language: repository.language,
    })),
    [repositories],
  )
  const allPosts = useMemo<ProfilePost[]>(
    () => [
      ...feedItems.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        language: item.language,
      })),
      ...userPosts,
    ],
    [userPosts],
  )
  const savedPosts = useMemo(
    () => allPosts.filter((post) => savedPostIds.includes(post.id)),
    [allPosts, savedPostIds],
  )
  const visiblePosts = tab === 'saved' ? savedPosts : userPosts
  const displayName = profile.name || username
  const showDisplayName = profile.name && profile.name !== username

  return (
    <section className="content-section profile-section" aria-labelledby="profile-title">
      <div className="ig-profile">
        <div className="ig-avatar">
          {profile.photo
            ? <img src={profile.photo} alt={`${displayName}'s profile`} />
            : <span aria-hidden="true">{displayName.charAt(0)}</span>}
        </div>

        <h2 className="ig-username" id="profile-title">{username}</h2>

        <button className="ig-edit-button" type="button" onClick={onEditProfile}>
          {text.editProfile}
        </button>

        <ul className="ig-stats">
          <li><strong>{userPosts.length}</strong><span>{text.posts}</span></li>
          <li><strong>{savedPosts.length}</strong><span>{text.saved}</span></li>
          <li><strong>{courseCount}</strong><span>{text.coursesStat}</span></li>
        </ul>

        {showDisplayName && <p className="ig-display-name"><bdi>{profile.name}</bdi></p>}
        <p className="ig-bio"><bdi>{profile.bio || text.noBio}</bdi></p>
      </div>

      <div className="ig-tabs" role="tablist" aria-label={text.profile}>
        <button
          className={`ig-tab${tab === 'posts' ? ' active' : ''}`}
          id="ig-tab-posts"
          type="button"
          role="tab"
          aria-selected={tab === 'posts'}
          aria-controls="ig-panel"
          onClick={() => setTab('posts')}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1" />
            <rect x="14" y="3" width="7" height="7" rx="1" />
            <rect x="3" y="14" width="7" height="7" rx="1" />
            <rect x="14" y="14" width="7" height="7" rx="1" />
          </svg>
          {text.posts}
        </button>
        <button
          className={`ig-tab${tab === 'saved' ? ' active' : ''}`}
          id="ig-tab-saved"
          type="button"
          role="tab"
          aria-selected={tab === 'saved'}
          aria-controls="ig-panel"
          onClick={() => setTab('saved')}
        >
          <svg viewBox="0 0 24 24" fill={tab === 'saved' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z" />
          </svg>
          {text.saved}
        </button>
      </div>

      <div
        className="ig-panel"
        id="ig-panel"
        role="tabpanel"
        aria-labelledby={tab === 'posts' ? 'ig-tab-posts' : 'ig-tab-saved'}
      >
        {visiblePosts.length > 0 ? (
          <div className="ig-grid">
            {visiblePosts.map((post) => (
              <article className="ig-tile" key={post.id}>
                <div className="ig-tile-cover">
                  <span className="ig-tile-initial" aria-hidden="true">
                    {post.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="ig-tile-language">{post.language}</span>
                  {tab === 'saved' && (
                    <button
                      className="ig-tile-remove"
                      type="button"
                      aria-label={`${text.unsavePost}: ${post.name}`}
                      title={text.unsavePost}
                      onClick={() => onToggleSavePost(post.id)}
                    >
                      ×
                    </button>
                  )}
                </div>
                <div className="ig-tile-body">
                  <h3><bdi>{post.name}</bdi></h3>
                  <p><bdi>{post.description}</bdi></p>
                </div>
              </article>
            ))}
          </div>
        ) : tab === 'saved' ? (
          <div className="ig-empty">
            <strong>{text.noSavedPosts}</strong>
            <p>{text.noSavedPostsHelp}</p>
            <a href="#feed">{text.browseFeed}</a>
          </div>
        ) : (
          <div className="ig-empty">
            <strong>{text.noPosts}</strong>
            <p>{text.noPostsHelp}</p>
          </div>
        )}
      </div>
    </section>
  )
}
