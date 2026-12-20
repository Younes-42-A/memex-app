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
import type { interfaceText } from '../i18n'

type NotebooksProps = {
  text: typeof interfaceText.en
}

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

export default function Notebooks({ text }: NotebooksProps) {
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
          `${text.notebooksLoadError} ${
            loadError instanceof Error ? loadError.message : text.notebooksUnknownStorageError
          }`,
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [text.notebooksLoadError, text.notebooksUnknownStorageError])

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
        `${text.notebookDeleteError} ${
          deleteError instanceof Error ? deleteError.message : text.notebooksUnknownStorageError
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
      if (!coverResponse.ok) throw new Error(text.notebookCoverLoadError)
      const repository: StoredRepository = {
        id: crypto.randomUUID(),
        name,
        description: text.notebookPrivateCopyDescription,
        language: 'English',
        createdAt: Date.now(),
        coverBlob: await coverResponse.blob(),
      }
      await saveNotebook(repository)
      window.location.hash = `repository-files?repositoryId=${encodeURIComponent(repository.id)}&return=notebooks`
    } catch (openError: unknown) {
      setError(
        `${text.notebookOpenError} ${
          openError instanceof Error ? openError.message : text.notebooksUnknownStorageError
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
          <span className="notebooks-eyebrow">{text.notebooksKicker}</span>
          <h1>{text.notebooksTitle}</h1>
          <p>{text.notebooksIntro}</p>
        </div>
        <div className="notebooks-hero-actions">
          <div className="notebooks-hero-stat">
            <strong>{repositories.length}</strong>
            <span>{text.notebooksPrivate}</span>
          </div>
          <div className="notebooks-hero-stat">
            <strong>{publicNotebooks.length}</strong>
            <span>{text.notebooksShared}</span>
          </div>
          <a className="primary-button notebooks-new-button" href="#notebook-create">
            <span aria-hidden="true">＋</span>
            {text.notebooksNew}
          </a>
        </div>
      </header>

      {error && <p className="status-message" role="alert">{error}</p>}

      <div className="notebooks-toolbar">
        <label className="notebooks-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">{text.notebooksSearchLabel}</span>
          <input
            type="search"
            value={query}
            placeholder={text.notebooksSearchPlaceholder}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <div className="notebooks-filter" aria-label={text.notebooksFilterLabel}>
          {(['all', 'shared', 'private'] as const).map((value) => (
            <button
              type="button"
              key={value}
              className={filter === value ? 'active' : ''}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {value === 'all' ? text.notebooksAll : value === 'shared' ? text.notebooksShared : text.notebooksPrivate}
            </button>
          ))}
        </div>
      </div>

      {!hasVisibleNotebooks && normalizedQuery && (
        <div className="notebooks-search-empty">
          <span aria-hidden="true">⌕</span>
          <strong>{text.notebooksNoResults}</strong>
          <p>{text.notebooksNoResultsHelp}</p>
          <button type="button" onClick={() => setQuery('')}>{text.notebooksClearSearch}</button>
        </div>
      )}

      {visiblePublicNotebooks.length > 0 && (
        <section className="notebooks-section" aria-labelledby="public-notebooks-title">
        <div className="notebooks-section-heading">
          <div>
            <span className="section-kicker">{text.notebooksDiscover}</span>
            <h2 id="public-notebooks-title">{text.notebooksPublicTitle}</h2>
            <p>{text.notebooksPublicIntro}</p>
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
                  <span className="notebook-card-label">{text.notebooksSharedResource}</span>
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
            <span className="section-kicker">{text.notebooksWorkspaceKicker}</span>
            <h2 id="my-notebooks-title">{text.notebooksMyTitle}</h2>
            <p>{text.notebooksMyIntro}</p>
          </div>
          <span className="notebooks-count">{visibleRepositories.length}</span>
        </div>

        {loading ? (
          <p className="notebooks-loading">{text.notebooksLoading}</p>
        ) : visibleRepositories.length === 0 && !normalizedQuery ? (
          <div className="empty-state notebooks-empty">
            <span className="notebooks-empty-icon" aria-hidden="true">＋</span>
            <strong>{text.notebooksCreateFirst}</strong>
            <p>{text.notebooksCreateFirstHelp}</p>
            <a className="primary-button" href="#notebook-create">
              {text.notebooksNew}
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
                    aria-label={`${text.notebooksOpen} ${repository.name}`}
                  >
                    <PrivateNotebookCover
                      name={repository.name}
                      files={files}
                      coverBlob={repository.coverBlob}
                    />
                    <div className="feed-card-body notebook-card-body">
                      <div className="notebook-card-meta">
                        <span className="notebook-card-label">{text.notebooksPrivate}</span>
                        <span className="notebook-card-arrow" aria-hidden="true">→</span>
                      </div>
                      <h3 className="feed-card-title">{repository.name}</h3>
                      <p className="feed-card-desc">
                        {repository.description || text.notebooksPrivateStudy}
                      </p>
                      <span className="notebook-card-file-count">
                        {files.length} {files.length === 1 ? text.notebooksFile : text.notebooksFiles}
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
                      {deletingId === repository.id ? text.notebooksDeleting : text.notebooksDelete}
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
          title={`${text.notebooksDeleteTitle} "${pendingDelete.name}"?`}
          description={text.notebooksDeleteDescription}
          confirmLabel={text.notebooksDeleteConfirm}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => handleDelete(pendingDelete)}
        />
      )}
    </div>
  )
}
