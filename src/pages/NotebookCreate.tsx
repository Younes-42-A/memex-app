import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { saveNotebook, saveNotebookFiles } from '../workspaceStorage'
import type { StoredRepository, StoredRepositoryFile } from '../workspaceStorage'
import { formatSize } from '../utils/format'

const subjects = ['SM', 'ISE', 'HIS', 'EF', 'ASD', 'AM', 'ALG'] as const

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

export default function NotebookCreate() {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [subject, setSubject] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const coverInputRef = useRef<HTMLInputElement>(null)
  const coverUrl = useObjectUrl(coverFile ?? undefined)

  function handleFiles(event: ChangeEvent<HTMLInputElement>) {
    setFiles(Array.from(event.target.files ?? []))
    event.target.value = ''
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanName = name.trim()
    if (!cleanName || !subject) return

    setSaving(true)
    setError('')
    try {
      const repository: StoredRepository = {
        id: crypto.randomUUID(),
        name: cleanName,
        description: description.trim(),
        language: subject,
        createdAt: Date.now(),
        coverBlob: coverFile ?? undefined,
      }
      await saveNotebook(repository)
      const records = createFileRecords(repository.id, files)
      if (records.length > 0) await saveNotebookFiles(records)
      window.location.hash = `repository-files?repositoryId=${encodeURIComponent(repository.id)}&return=notebooks`
    } catch (saveError: unknown) {
      setError(saveError instanceof Error ? saveError.message : 'Notebook could not be created.')
      setSaving(false)
    }
  }

  return (
    <div className="notebook-create-page">
      <aside className="notebook-create-intro">
        <a href="#notebooks" className="notebook-workspace-back">
          <span aria-hidden="true">←</span>
          <span>Back to Notebooks</span>
        </a>
        <span className="notebooks-eyebrow">CREATE A NOTEBOOK</span>
        <h1>Build a focused study workspace.</h1>
        <p>Choose a subject, add your materials, and start a private AXI conversation grounded in your sources.</p>
        <div className="notebook-create-benefits">
          <span><b>01</b> Give your notebook a clear name</span>
          <span><b>02</b> Add the files you want to study</span>
          <span><b>03</b> Ask AXI about your sources</span>
        </div>
      </aside>

      <form className="notebook-create-form" onSubmit={handleSubmit}>
        <div className="notebook-create-form-heading">
          <span>NOTEBOOK DETAILS</span>
          <h2>Customize your notebook</h2>
          <p>Set the basics now. You can add or remove sources later.</p>
        </div>

        {error && <p className="status-message" role="alert">{error}</p>}

        <label>
          <span>Notebook name</span>
          <input
            value={name}
            maxLength={80}
            required
            placeholder="e.g. Linear Algebra - Exam Review"
            onChange={(event) => setName(event.target.value)}
          />
        </label>

        <div className="notebook-create-cover">
          <span>Notebook cover <small>Optional</small></span>
          <input
            ref={coverInputRef}
            className="visually-hidden"
            type="file"
            accept="image/*"
            onChange={(event) => setCoverFile(event.target.files?.[0] ?? null)}
          />
          <button type="button" onClick={() => coverInputRef.current?.click()}>
            {coverUrl ? (
              <img src={coverUrl} alt="Selected notebook cover preview" />
            ) : (
              <span className="notebook-create-cover-placeholder" aria-hidden="true">▧</span>
            )}
            <span>
              <strong>{coverFile ? coverFile.name : 'Choose a cover image'}</strong>
              <small>{coverFile ? formatSize(coverFile.size) : 'PNG, JPG, WEBP or SVG'}</small>
            </span>
          </button>
          {coverFile && (
            <button
              type="button"
              className="notebook-create-cover-remove"
              onClick={() => setCoverFile(null)}
            >
              Remove cover
            </button>
          )}
        </div>

        <label>
          <span>Description <small>Optional</small></span>
          <textarea
            value={description}
            rows={3}
            maxLength={240}
            placeholder="What will you study in this notebook?"
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>

        <fieldset>
          <legend>Subject</legend>
          <div className="notebook-create-subjects">
            {subjects.map((item) => (
              <button
                type="button"
                key={item}
                className={subject === item ? 'active' : ''}
                aria-pressed={subject === item}
                onClick={() => setSubject(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="notebook-create-files">
          <span>Study materials <small>Optional</small></span>
          <input
            ref={fileInputRef}
            className="visually-hidden"
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,image/*"
            onChange={handleFiles}
          />
          <button type="button" onClick={() => fileInputRef.current?.click()}>
            <span aria-hidden="true">＋</span>
            <strong>{files.length > 0 ? `${files.length} file${files.length === 1 ? '' : 's'} selected` : 'Add study materials'}</strong>
            <small>{files.length > 0 ? formatSize(files.reduce((total, file) => total + file.size, 0)) : 'PDF, DOCX, PPTX, XLSX or images'}</small>
          </button>
          {files.length > 0 && (
            <div className="notebook-create-file-list">
              {files.map((file) => (
                <span key={`${file.name}-${file.lastModified}`}>
                  <b>{file.name}</b>
                  <small>{formatSize(file.size)}</small>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="notebook-create-actions">
          <a className="secondary-button" href="#notebooks">Cancel</a>
          <button className="primary-button" type="submit" disabled={!name.trim() || !subject || saving}>
            {saving ? 'Creating...' : 'Create notebook'}
          </button>
        </div>
      </form>
    </div>
  )
}
