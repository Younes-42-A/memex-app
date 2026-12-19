import { useEffect, useState } from 'react'

import {
  deleteNotebookAndFiles,
  loadNotebooks,
  saveNotebook,
} from '../workspaceStorage'
import type {
  StoredRepository,
  StoredRepositoryFile,
} from '../workspaceStorage'
import { publicNotebooks } from '../data/publicNotebooks'
import ConfirmDialog from '../components/ConfirmDialog'

function getNotebookInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  return words.slice(0, 2).map((word) => word[0]).join('').toUpperCase()
}

function useObjectUrl(blob: Blob | undefined): string | null {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) {
      // oxlint-disable-next-line react/set-state-in-effect
      setObjectUrl(null)
      return
    }

    const url = URL.createObjectURL(blob)
    // oxlint-disable-next-line react/set-state-in-effect
    setObjectUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return objectUrl
}

function PublicNotebookCover({
  name,
  imageSrc,
}: {
  name: string
  imageSrc: string
}) {
  const [imageFailed, setImageFailed] = useState(false)

  return (
    <div className="feed-card-media notebook-cover">
      {imageFailed ? (
        <div className="notebook-cover-fallback" aria-label={`${name} cover unavailable`}>
          <span>{getNotebookInitials(name)}</span>
        </div>
      ) : (
        <img
          src={imageSrc}
          alt={name}
          loading="lazy"
          onError={() => setImageFailed(true)}
        />
      )}
    </div>
  )
}

function PrivateNotebookCover({
  name,
  files,
  coverBlob,
}: {
  name: string
  files: StoredRepositoryFile[]
  coverBlob?: Blob
}) {
  const coverFile = files.find((file) => (
    file.type.startsWith('image/')
    || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)
  ))
  const objectUrl = useObjectUrl(coverBlob ?? coverFile?.blob)

  return (
    <div className="feed-card-media notebook-cover">
      {objectUrl ? (
        <img src={objectUrl} alt={`${name} cover`} />
      ) : (
        <div className="notebook-cover-fallback" aria-label={`${name} cover unavailable`}>
          <span>{getNotebookInitials(name)}</span>
        </div>
      )}
    </div>
  )
}

export default function Notebooks() {
  const [repositories, setRepositories] = useState<StoredRepository[]>([])
  const [repositoryFiles, setRepositoryFiles] = useState<StoredRepositoryFile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<StoredRepository | null>(null)
  const [openingId, setOpeningId] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'all' | 'shared' | 'private'>('all')

  useEffect(() => {
    let cancelled = false

    loadNotebooks()
      .then(({ repositories: savedRepositories, files: savedFiles }) => {
        if (cancelled) return
        setRepositories(savedRepositories)
        setRepositoryFiles(savedFiles)
        setLoading(false)
      })
      .catch((loadError: unknown) => {
        if (cancelled) return
        setError(
          `Private notebooks could not be loaded: ${
            loadError instanceof Error ? loadError.message : 'Unknown storage error.'
          }`,
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  async function handleDelete(repository: StoredRepository) {
    setDeletingId(repository.id)
    setError('')
    try {
      await deleteNotebookAndFiles(repository.id)
      setRepositories((current) =>
        current.filter((item) => item.id !== repository.id),
      )
      setRepositoryFiles((current) =>
        current.filter((file) => file.repositoryId !== repository.id),
      )
    } catch (deleteError: unknown) {
      setError(
        `Notebook could not be deleted: ${
          deleteError instanceof Error ? deleteError.message : 'Unknown storage error.'
        }`,
      )
    } finally {
      setDeletingId(null)
      setPendingDelete(null)
    }
  }

  async function openPublicNotebook(name: string, id: string, imageSrc: string) {
    setOpeningId(id)
    setError('')
    try {
      const coverResponse = await fetch(imageSrc)
      if (!coverResponse.ok) throw new Error('The public notebook cover could not be loaded.')
      const repository: StoredRepository = {
        id: crypto.randomUUID(),
        name,
        description: 'A private copy created from a shared notebook.',
        language: 'English',
        createdAt: Date.now(),
        coverBlob: await coverResponse.blob(),
      }
      await saveNotebook(repository)
      window.location.hash = `repository-files?repositoryId=${encodeURIComponent(repository.id)}&return=notebooks`
    } catch (openError: unknown) {
      setError(
        `Notebook could not be opened: ${
          openError instanceof Error ? openError.message : 'Unknown storage error.'
        }`,
      )
      setOpeningId(null)
    }
  }

  const normalizedQuery = query.trim().toLowerCase()
  const visiblePublicNotebooks = publicNotebooks.filter((notebook) => (
    filter !== 'private'
    && (!normalizedQuery || `${notebook.name} ${notebook.description ?? ''}`.toLowerCase().includes(normalizedQuery))
  ))
  const visibleRepositories = repositories.filter((repository) => (
    filter !== 'shared'
    && (!normalizedQuery || `${repository.name} ${repository.description ?? ''}`.toLowerCase().includes(normalizedQuery))
  ))
  const hasVisibleNotebooks = visiblePublicNotebooks.length > 0 || visibleRepositories.length > 0

  return (
    <div className="notebooks-page">
      <header className="notebooks-hero">
        <div className="notebooks-hero-copy">
          <span className="notebooks-eyebrow">STUDY WORKSPACE</span>
          <h1>Your notebooks, in one place.</h1>
          <p>Create private study spaces and explore shared resources built for faster learning.</p>
        </div>
        <div className="notebooks-hero-actions">
          <div className="notebooks-hero-stat">
            <strong>{repositories.length}</strong>
            <span>Private</span>
          </div>
          <div className="notebooks-hero-stat">
            <strong>{publicNotebooks.length}</strong>
            <span>Shared</span>
          </div>
          <a className="primary-button notebooks-new-button" href="#notebook-create">
            <span aria-hidden="true">＋</span>
            New notebook
          </a>
        </div>
      </header>

      {error && <p className="status-message" role="alert">{error}</p>}

      <div className="notebooks-toolbar">
        <label className="notebooks-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">Search notebooks</span>
          <input
            type="search"
            value={query}
            placeholder="Search notebooks..."
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="notebooks-filter" aria-label="Filter notebooks">
          {(['all', 'shared', 'private'] as const).map((value) => (
            <button
              type="button"
              key={value}
              className={filter === value ? 'active' : ''}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value === 'all' ? 'All' : value === 'shared' ? 'Shared' : 'Private'}
            </button>
          ))}
        </div>
      </div>

      {!hasVisibleNotebooks && normalizedQuery && (
        <div className="notebooks-search-empty">
          <span aria-hidden="true">⌕</span>
          <strong>No notebooks found</strong>
          <p>Try another title or clear your search.</p>
          <button type="button" onClick={() => setQuery('')}>Clear search</button>
        </div>
      )}

      {visiblePublicNotebooks.length > 0 && (
        <section className="notebooks-section" aria-labelledby="public-notebooks-title">
        <div className="notebooks-section-heading">
          <div>
            <span className="section-kicker">DISCOVER</span>
            <h2 id="public-notebooks-title">Public Notebooks</h2>
            <p>Curated resources ready to explore.</p>
          </div>
          <span className="notebooks-count">{visiblePublicNotebooks.length}</span>
        </div>

        <div className="notebooks-grid">
          {visiblePublicNotebooks.map((notebook) => (
            <button
              type="button"
              className="feed-card notebook-card notebook-card--public notebook-card-button"
              key={notebook.id}
              disabled={openingId === notebook.id}
              onClick={() => void openPublicNotebook(notebook.name, notebook.id, notebook.imageSrc)}
            >
              <PublicNotebookCover name={notebook.name} imageSrc={notebook.imageSrc} />
              <div className="feed-card-body notebook-card-body">
                <div className="notebook-card-meta">
                  <span className="notebook-card-label">Shared resource</span>
                  <span className="notebook-card-arrow" aria-hidden="true">↗</span>
                </div>
                <h3 className="feed-card-title">{notebook.name}</h3>
                {notebook.description && (
                  <p className="feed-card-desc">{notebook.description}</p>
                )}
              </div>
            </button>
          ))}
        </div>
        </section>
      )}

      {filter !== 'shared' && (!normalizedQuery || visibleRepositories.length > 0) && (
        <section className="notebooks-section" aria-labelledby="my-notebooks-title">
        <div className="notebooks-section-heading">
          <div>
            <span className="section-kicker">YOUR WORKSPACE</span>
            <h2 id="my-notebooks-title">My Notebooks</h2>
            <p>Private spaces for your files and study materials.</p>
          </div>
          <span className="notebooks-count">{visibleRepositories.length}</span>
        </div>

        {loading ? (
          <p className="notebooks-loading">Loading private notebooks...</p>
        ) : visibleRepositories.length === 0 && !normalizedQuery ? (
          <div className="empty-state notebooks-empty">
            <span className="notebooks-empty-icon" aria-hidden="true">＋</span>
            <strong>Create your first notebook</strong>
            <p>Bring files, references, and study materials together in one private workspace.</p>
            <a className="primary-button" href="#notebook-create">
              New notebook
            </a>
          </div>
        ) : (
          <div className="notebooks-grid">
            {visibleRepositories.map((repository) => {
              const files = repositoryFiles.filter(
                (file) => file.repositoryId === repository.id,
              )
              return (
                <article className="feed-card notebook-card" key={repository.id}>
                  <a
                    className="feed-card-open notebook-card-open"
                    href={`#repository-files?repositoryId=${encodeURIComponent(repository.id)}&return=notebooks`}
                    aria-label={`Open ${repository.name}`}
                  >
                    <PrivateNotebookCover
                      name={repository.name}
                      files={files}
                      coverBlob={repository.coverBlob}
                    />
                    <div className="feed-card-body notebook-card-body">
                      <div className="notebook-card-meta">
                        <span className="notebook-card-label">Private</span>
                        <span className="notebook-card-arrow" aria-hidden="true">→</span>
                      </div>
                      <h3 className="feed-card-title">{repository.name}</h3>
                      <p className="feed-card-desc">
                        {repository.description || 'Private study notebook'}
                      </p>
                      <span className="notebook-card-file-count">
                        {files.length} {files.length === 1 ? 'file' : 'files'}
                      </span>
                    </div>
                  </a>
                  <div className="notebook-card-actions">
                    <button
                      className="text-button notebook-delete"
                      type="button"
                      disabled={deletingId === repository.id}
                      onClick={() => setPendingDelete(repository)}
                    >
                      {deletingId === repository.id ? 'Deleting...' : 'Delete'}
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
        </section>
      )}
      {pendingDelete && (
        <ConfirmDialog
          title={`Delete "${pendingDelete.name}"?`}
          description="This notebook and every source inside it will be permanently deleted."
          confirmLabel="Delete notebook"
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => handleDelete(pendingDelete)}
        />
      )}
    </div>
  )
}
