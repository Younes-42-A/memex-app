import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import {
  deleteNotebookFile,
  loadNotebooks,
  saveNotebookFiles,
} from '../workspaceStorage'
import type {
  StoredRepository,
  StoredRepositoryFile,
} from '../workspaceStorage'
import { formatSize } from '../utils/format'
import SourcePickerModal from '../components/SourcePickerModal'
import ConfirmDialog from '../components/ConfirmDialog'

type NotebookWorkspaceProps = {
  repositoryId: string
}

function createFileRecords(repositoryId: string, files: File[]): StoredRepositoryFile[] {
  const addedAt = Date.now()
  return files.map((file) => ({
    id: crypto.randomUUID(),
    repositoryId,
    name: file.name,
    type: file.type,
    lastModified: file.lastModified,
    size: file.size,
    addedAt,
    blob: file,
  }))
}

function getFileKind(file: StoredRepositoryFile): string {
  if (file.type.includes('pdf') || /\.pdf$/i.test(file.name)) return 'PDF'
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)) return 'IMAGE'
  if (file.type === 'text/plain' || /\.txt$/i.test(file.name)) return 'NOTE'
  if (/\.docx?$/i.test(file.name)) return 'DOC'
  if (/\.pptx?$/i.test(file.name)) return 'PPT'
  if (/\.xlsx?$/i.test(file.name)) return 'XLS'
  return 'FILE'
}

export default function NotebookWorkspace({ repositoryId }: NotebookWorkspaceProps) {
  const [repository, setRepository] = useState<StoredRepository | null>(null)
  const [files, setFiles] = useState<StoredRepositoryFile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([])
  const [sourceQuery, setSourceQuery] = useState('')
  const [promptMode, setPromptMode] = useState<'ask' | 'summarize' | 'quiz'>('ask')
  const [prompt, setPrompt] = useState('')
  const [editingNote, setEditingNote] = useState<StoredRepositoryFile | null>(null)
  const [noteTitle, setNoteTitle] = useState('')
  const [noteContent, setNoteContent] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [sourcePickerOpen, setSourcePickerOpen] = useState(false)
  const [sourcePickerTab, setSourcePickerTab] = useState<'web' | 'drive'>('web')
  const [pendingDelete, setPendingDelete] = useState<StoredRepositoryFile | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    loadNotebooks()
      .then(({ repositories, files: savedFiles }) => {
        if (cancelled) return
        setRepository(repositories.find((item) => item.id === repositoryId) ?? null)
        const notebookFiles = savedFiles.filter((file) => file.repositoryId === repositoryId)
        setFiles(notebookFiles)
        setSelectedFileIds(notebookFiles.map((file) => file.id))
        setLoading(false)
      })
      .catch((loadError: unknown) => {
        if (cancelled) return
        setError(loadError instanceof Error ? loadError.message : 'Notebook could not be loaded.')
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [repositoryId])

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files ?? [])
    event.target.value = ''
    if (!selectedFiles.length) return
    setError('')
    try {
      const records = createFileRecords(repositoryId, selectedFiles)
      await saveNotebookFiles(records)
      setFiles((current) => [...current, ...records])
      setSelectedFileIds((current) => [...current, ...records.map((file) => file.id)])
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Files could not be added.')
    }
  }

  async function addImportedFiles(selectedFiles: File[]) {
    if (selectedFiles.length === 0) return
    setError('')
    const records = createFileRecords(repositoryId, selectedFiles)
    await saveNotebookFiles(records)
    setFiles((current) => [...current, ...records])
    setSelectedFileIds((current) => [...current, ...records.map((file) => file.id)])
  }

  async function handleDeleteFile(id: string) {
    setError('')
    try {
      await deleteNotebookFile(id)
      setFiles((current) => current.filter((file) => file.id !== id))
      setSelectedFileIds((current) => current.filter((fileId) => fileId !== id))
    } catch (deleteError: unknown) {
      setError(deleteError instanceof Error ? deleteError.message : 'File could not be removed.')
    }
  }

  async function handleCreateNote() {
    setError('')
    try {
      const note = new File(
        [''],
        `Untitled note ${files.length + 1}.txt`,
        { type: 'text/plain', lastModified: Date.now() },
      )
      const record = createFileRecords(repositoryId, [note])[0]
      await saveNotebookFiles([record])
      setFiles((current) => [...current, record])
      setSelectedFileIds((current) => [...current, record.id])
      setEditingNote(record)
      setNoteTitle('Untitled note')
      setNoteContent('')
    } catch (createError: unknown) {
      setError(createError instanceof Error ? createError.message : 'Note could not be created.')
    }
  }

  function toggleFileSelection(id: string) {
    setSelectedFileIds((current) => (
      current.includes(id)
        ? current.filter((fileId) => fileId !== id)
        : [...current, id]
    ))
  }

  function toggleAllFiles() {
    setSelectedFileIds((current) => (
      current.length === files.length ? [] : files.map((file) => file.id)
    ))
  }

  const visibleFiles = files.filter((file) => (
    !sourceQuery.trim()
    || file.name.toLowerCase().includes(sourceQuery.trim().toLowerCase())
  ))

  async function openNoteEditor(file: StoredRepositoryFile) {
    setError('')
    try {
      setEditingNote(file)
      setNoteTitle(file.name.replace(/\.txt$/i, ''))
      setNoteContent(await file.blob.text())
    } catch (openError: unknown) {
      setEditingNote(null)
      setError(openError instanceof Error ? openError.message : 'Note could not be opened.')
    }
  }

  async function saveNote() {
    if (!editingNote) return
    const cleanTitle = noteTitle.trim() || 'Untitled note'
    const fileName = /\.txt$/i.test(cleanTitle) ? cleanTitle : `${cleanTitle}.txt`
    const blob = new Blob([noteContent], { type: 'text/plain' })
    const updatedNote: StoredRepositoryFile = {
      ...editingNote,
      name: fileName,
      type: 'text/plain',
      lastModified: Date.now(),
      size: blob.size,
      blob,
    }

    setNoteSaving(true)
    setError('')
    try {
      await saveNotebookFiles([updatedNote])
      setFiles((current) => current.map((file) => (
        file.id === updatedNote.id ? updatedNote : file
      )))
      setEditingNote(updatedNote)
      setNoteTitle(cleanTitle)
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Note could not be saved.')
    } finally {
      setNoteSaving(false)
    }
  }

  async function deleteEditingNote() {
    if (!editingNote) return
    setPendingDelete(editingNote)
  }

  if (loading) {
    return <div className="notebook-workspace-loading">Loading notebook...</div>
  }

  if (!repository) {
    return (
      <div className="notebook-workspace-not-found">
        <strong>Notebook not found</strong>
        <p>This notebook may have been deleted or is no longer available.</p>
        <a className="secondary-button" href="#notebooks">Back to Notebooks</a>
      </div>
    )
  }

  if (editingNote) {
    return (
      <div className="notebook-note-editor">
        <header className="notebook-note-editor-header">
          <div>
            <a href="#notebooks" className="notebook-workspace-back">
              <span aria-hidden="true">←</span>
              <span>Back to Notebooks</span>
            </a>
            <span className="notebook-note-editor-kicker">NOTE EDITOR</span>
            <input
              value={noteTitle}
              maxLength={80}
              aria-label="Note title"
              onChange={(event) => setNoteTitle(event.target.value)}
            />
          </div>
          <div className="notebook-note-editor-actions">
            <button type="button" className="secondary-button" onClick={() => setEditingNote(null)}>
              Close
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={noteSaving}
              onClick={() => void saveNote()}
            >
              {noteSaving ? 'Saving...' : 'Save note'}
            </button>
          </div>
        </header>

        {error && <p className="status-message" role="alert">{error}</p>}

        <div className="notebook-note-editor-toolbar" aria-label="Note formatting toolbar">
          <button type="button" aria-label="Undo">↶</button>
          <button type="button" aria-label="Redo">↷</button>
          <span />
          <button type="button" aria-label="Bold"><b>B</b></button>
          <button type="button" aria-label="Italic"><i>I</i></button>
          <button type="button" aria-label="Insert link">↗</button>
          <button type="button" aria-label="Bulleted list">•≡</button>
          <button type="button" aria-label="Numbered list">1≡</button>
          <button type="button" aria-label="Delete note" className="notebook-note-delete" onClick={() => void deleteEditingNote()}>
            Delete
          </button>
        </div>

        <textarea
          className="notebook-note-editor-content"
          value={noteContent}
          placeholder="Start writing..."
          onChange={(event) => setNoteContent(event.target.value)}
          spellCheck
        />
        <footer className="notebook-note-editor-footer">
          <span>{noteContent.trim() ? `${noteContent.trim().split(/\s+/).length} words` : '0 words'}</span>
          <span>Saved to this notebook</span>
        </footer>
        {pendingDelete && (
          <ConfirmDialog
            title={`Delete "${pendingDelete.name}"?`}
            description="This note will be permanently removed from the notebook."
            confirmLabel="Delete note"
            onCancel={() => setPendingDelete(null)}
            onConfirm={async () => {
              await handleDeleteFile(pendingDelete.id)
              setPendingDelete(null)
              setEditingNote(null)
            }}
          />
        )}
      </div>
    )
  }

  return (
    <div className="notebook-workspace">
      <header className="notebook-workspace-header">
        <div className="notebook-workspace-title">
          <a href="#notebooks" className="notebook-workspace-back">
            <span aria-hidden="true">←</span>
            <span>Back to Notebooks</span>
          </a>
          <div className="notebook-workspace-title-row">
            <span className="notebook-private-badge">PRIVATE NOTEBOOK</span>
            <h1>{repository.name}</h1>
          </div>
          <p>{repository.description || 'Private study notebook'}</p>
        </div>
        <div className="notebook-workspace-header-actions">
          <a className="primary-button" href="#notebook-create">New notebook</a>
        </div>
      </header>

      {error && <p className="status-message" role="alert">{error}</p>}

      <div className="notebook-workspace-grid">
        <aside className="notebook-sources" aria-label="Notebook sources">
          <div className="notebook-sources-heading">
            <div>
              <span className="section-kicker">SOURCES</span>
              <h2>Notebook sources</h2>
              <p>Files used by AXI in this notebook.</p>
            </div>
            <span className="notebook-source-count">{files.length}</span>
          </div>
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            multiple
            onChange={handleFileChange}
          />
          <div className="notebook-source-actions">
            <button type="button" onClick={() => fileInputRef.current?.click()}>
              <span aria-hidden="true">＋</span>
              Add sources
            </button>
            <button type="button" onClick={() => void handleCreateNote()}>
              <span aria-hidden="true">＋</span>
              Create note
            </button>
          </div>

          <label className="notebook-web-search">
            <span aria-hidden="true">⌕</span>
            <input
              value={sourceQuery}
              placeholder="Search sources..."
              onChange={(event) => setSourceQuery(event.target.value)}
            />
          </label>

          <div className="notebook-web-tools">
            <button
              type="button"
              aria-label="Search the Web"
              onClick={() => {
                setSourcePickerTab('web')
                setSourcePickerOpen(true)
              }}
            >
              <span aria-hidden="true">◎</span> Web
            </button>
            <button
              type="button"
              aria-label="Add from Google Drive"
              onClick={() => {
                setSourcePickerTab('drive')
                setSourcePickerOpen(true)
              }}
            >
              <span aria-hidden="true">△</span> Google Drive
            </button>
          </div>

          {files.length === 0 ? (
            <div className="notebook-sources-empty">
              <svg viewBox="0 0 64 64" aria-hidden="true">
                <rect x="10" y="8" width="44" height="48" rx="8" />
                <path d="M21 21h22M21 31h16M21 41h10" />
                <circle cx="49" cy="49" r="11" />
                <path d="M49 44v10M44 49h10" />
              </svg>
              <strong>No sources yet</strong>
              <p>Add PDFs, documents, or images to give AXI context for your study session.</p>
              <button type="button" onClick={() => fileInputRef.current?.click()}>
                <span aria-hidden="true">＋</span>
                Add your first source
              </button>
            </div>
          ) : (
            <>
              <div className="notebook-source-select-all">
                <button type="button" onClick={toggleAllFiles}>
                  <span
                    className={`notebook-source-checkbox${selectedFileIds.length === files.length ? ' checked' : ''}`}
                    aria-hidden="true"
                  >
                    {selectedFileIds.length === files.length ? '✓' : ''}
                  </span>
                  Select all
                </button>
                <span>{selectedFileIds.length} selected</span>
              </div>
              <div className="notebook-source-list">
              {visibleFiles.map((file) => (
                <div
                  className={`notebook-source-item${selectedFileIds.includes(file.id) ? ' active' : ''}`}
                  key={file.id}
                >
                  <button
                    type="button"
                    className="notebook-source-check"
                    aria-label={`${selectedFileIds.includes(file.id) ? 'Deselect' : 'Select'} ${file.name}`}
                    onClick={() => toggleFileSelection(file.id)}
                  >
                    <span
                      className={`notebook-source-checkbox${selectedFileIds.includes(file.id) ? ' checked' : ''}`}
                      aria-hidden="true"
                    >
                      {selectedFileIds.includes(file.id) ? '✓' : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    className="notebook-source-main"
                    onClick={() => (
                      file.type === 'text/plain' || /\.txt$/i.test(file.name)
                        ? void openNoteEditor(file)
                        : toggleFileSelection(file.id)
                    )}
                  >
                    <span className={`notebook-source-icon notebook-source-icon--${getFileKind(file).toLowerCase()}`} aria-hidden="true">
                      {getFileKind(file)}
                    </span>
                    <span className="notebook-source-copy">
                      <strong>{file.name}</strong>
                      <small>{getFileKind(file)} · {formatSize(file.size)}</small>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    title="Remove source"
                    onClick={() => setPendingDelete(file)}
                  >
                    ×
                  </button>
                </div>
              ))}
              </div>
            </>
          )}
        </aside>

        <main className="notebook-chat">
          <div className="notebook-chat-heading">
            <span className="notebook-chat-icon" aria-hidden="true">✦</span>
            <div>
              <span>AXI STUDY CHAT</span>
              <h2>Ask about your notebook</h2>
            </div>
            {sourcePickerOpen && (
              <SourcePickerModal
                initialTab={sourcePickerTab}
                onClose={() => setSourcePickerOpen(false)}
                onImport={addImportedFiles}
              />
            )}
            {pendingDelete && (
              <ConfirmDialog
                title={`Remove "${pendingDelete.name}"?`}
                description="This source will be removed from the notebook."
                confirmLabel="Remove source"
                onCancel={() => setPendingDelete(null)}
                onConfirm={async () => {
                  await handleDeleteFile(pendingDelete.id)
                  setPendingDelete(null)
                }}
              />
            )}
          </div>
          <div className="notebook-chat-empty">
            <div className="notebook-chat-orb" aria-hidden="true">
              <span>✦</span>
            </div>
            <span className="notebook-chat-eyebrow">YOUR AI STUDY PARTNER</span>
            <h3>What do you want to learn?</h3>
            <p>Turn your sources into clear explanations, summaries, and questions you can actually remember.</p>
            <div className="notebook-suggestion-grid">
              <button type="button" onClick={() => {
                setPromptMode('summarize')
                setPrompt('Summarize the most important ideas from my sources.')
              }}>
                <span aria-hidden="true">≡</span>
                <span><strong>Summarize</strong><small>Get the key ideas in minutes</small></span>
              </button>
              <button type="button" onClick={() => {
                setPromptMode('quiz')
                setPrompt('Create a short quiz from my selected sources.')
              }}>
                <span aria-hidden="true">?</span>
                <span><strong>Test my knowledge</strong><small>Generate focused practice questions</small></span>
              </button>
              <button type="button" onClick={() => {
                setPromptMode('ask')
                setPrompt('Explain the most difficult concept in simple terms.')
              }}>
                <span aria-hidden="true">✦</span>
                <span><strong>Explain a concept</strong><small>Make complex topics easy to understand</small></span>
              </button>
            </div>
          </div>
          <div className="notebook-chat-composer">
            <div className="notebook-chat-mode" role="radiogroup" aria-label="Question mode">
              {(['ask', 'summarize', 'quiz'] as const).map((mode) => (
                <button
                  type="button"
                  key={mode}
                  className={promptMode === mode ? 'active' : ''}
                  aria-pressed={promptMode === mode}
                  role="radio"
                  aria-checked={promptMode === mode}
                  onClick={() => setPromptMode(mode)}
                >
                  <span aria-hidden="true">
                    {mode === 'ask' ? '✦' : mode === 'summarize' ? '≡' : '?'}
                  </span>
                  {mode === 'ask' ? 'Ask' : mode === 'summarize' ? 'Summarize' : 'Quiz'}
                </button>
              ))}
            </div>
            <textarea
              value={prompt}
              rows={3}
              placeholder={
                promptMode === 'summarize'
                  ? 'Summarize the key ideas from my sources...'
                  : promptMode === 'quiz'
                    ? 'Create a quiz from my selected sources...'
                    : 'Ask a question about your sources...'
              }
              onChange={(event) => setPrompt(event.target.value)}
            />
            <div>
              <span>{selectedFileIds.length === 0 ? 'No sources selected' : `${selectedFileIds.length} selected source${selectedFileIds.length === 1 ? '' : 's'}`}</span>
              <button type="button" disabled={!prompt.trim()} aria-label="Send question">➤</button>
            </div>
          </div>
          <p className="notebook-chat-note">AXI chat connection is not configured yet.</p>
        </main>
      </div>
    </div>
  )
}
