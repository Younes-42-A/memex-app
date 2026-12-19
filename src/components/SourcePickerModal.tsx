import { useEffect, useState, type FormEvent } from 'react'
import { loadGoogleIdentityServices } from '../utils/google'

type SourcePickerTab = 'web' | 'drive'

type DriveFile = {
  id: string
  name: string
  mimeType: string
  size?: string
  modifiedTime?: string
}

type SourcePickerModalProps = {
  initialTab: SourcePickerTab
  onClose: () => void
  onImport: (files: File[]) => Promise<void>
}

function getDriveFileName(file: DriveFile): string {
  if (file.mimeType.startsWith('application/vnd.google-apps.') && !/\.pdf$/i.test(file.name)) {
    return `${file.name}.pdf`
  }
  return file.name
}

async function downloadDriveFile(accessToken: string, file: DriveFile): Promise<File> {
  const isGoogleDocument = file.mimeType.startsWith('application/vnd.google-apps.')
  const url = isGoogleDocument
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=application/pdf`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!response.ok) throw new Error(`"${file.name}" could not be downloaded.`)

  const blob = await response.blob()
  const type = isGoogleDocument ? 'application/pdf' : file.mimeType
  return new File([blob], getDriveFileName(file), {
    type,
    lastModified: file.modifiedTime ? new Date(file.modifiedTime).getTime() : Date.now(),
  })
}

export default function SourcePickerModal({
  initialTab,
  onClose,
  onImport,
}: SourcePickerModalProps) {
  const [tab, setTab] = useState<SourcePickerTab>(initialTab)
  const [webQuery, setWebQuery] = useState('')
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [accessToken, setAccessToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  async function connectDrive() {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
    if (!clientId) {
      setError('Google Drive is not configured. Add VITE_GOOGLE_CLIENT_ID to your environment.')
      return
    }

    setLoading(true)
    setError('')
    try {
      await loadGoogleIdentityServices()
      const oauth2 = window.google?.accounts.oauth2
      if (!oauth2) throw new Error('Google authentication could not be initialized.')

      const token = await new Promise<string>((resolve, reject) => {
        const tokenClient = oauth2.initTokenClient({
          client_id: clientId,
          scope: 'https://www.googleapis.com/auth/drive.readonly',
          callback: (response) => {
            if (response.access_token) resolve(response.access_token)
            else reject(new Error(response.error || 'Google Drive authorization was cancelled.'))
          },
        })
        tokenClient.requestAccessToken({ prompt: 'consent' })
      })

      setAccessToken(token)
      const query = new URLSearchParams({
        q: "trashed=false",
        fields: 'files(id,name,mimeType,size,modifiedTime)',
        pageSize: '100',
        orderBy: 'modifiedTime desc',
      })
      const response = await fetch(`https://www.googleapis.com/drive/v3/files?${query}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('Google Drive files could not be loaded.')
      const result = await response.json() as { files?: DriveFile[] }
      setDriveFiles(result.files ?? [])
    } catch (connectError: unknown) {
      setError(connectError instanceof Error ? connectError.message : 'Google Drive could not be opened.')
    } finally {
      setLoading(false)
    }
  }

  async function importSelectedFiles() {
    if (!accessToken || selectedIds.length === 0) return
    setImporting(true)
    setError('')
    try {
      const selectedFiles = driveFiles.filter((file) => selectedIds.includes(file.id))
      const downloaded = await Promise.all(
        selectedFiles.map((file) => downloadDriveFile(accessToken, file)),
      )
      await onImport(downloaded)
      onClose()
    } catch (importError: unknown) {
      setError(importError instanceof Error ? importError.message : 'Drive files could not be imported.')
    } finally {
      setImporting(false)
    }
  }

  function searchWeb(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const query = webQuery.trim()
    if (!query) return
    window.open(
      `https://www.google.com/search?q=${encodeURIComponent(query)}`,
      '_blank',
      'noopener,noreferrer',
    )
  }

  return (
    <div className="source-picker-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section className="source-picker-modal" role="dialog" aria-modal="true" aria-labelledby="source-picker-title">
        <header>
          <div>
            <span>ADD SOURCES</span>
            <h2 id="source-picker-title">Choose where to get your sources</h2>
          </div>
          <button type="button" aria-label="Close source picker" onClick={onClose}>×</button>
        </header>

        <div className="source-picker-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'web'}
            className={tab === 'web' ? 'active' : ''}
            onClick={() => setTab('web')}
          >
            <span aria-hidden="true">◎</span>
            Web
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'drive'}
            className={tab === 'drive' ? 'active' : ''}
            onClick={() => setTab('drive')}
          >
            <span aria-hidden="true">△</span>
            Google Drive
          </button>
        </div>

        {error && <p className="source-picker-error" role="alert">{error}</p>}

        {tab === 'web' ? (
          <form className="source-picker-web" onSubmit={searchWeb}>
            <span aria-hidden="true">◎</span>
            <h3>Search the Web</h3>
            <p>Search Google and open the best results in a new tab.</p>
            <label>
              <span className="visually-hidden">Web search query</span>
              <input
                value={webQuery}
                placeholder="Search a topic..."
                onChange={(event) => setWebQuery(event.target.value)}
              />
            </label>
            <button className="primary-button" type="submit" disabled={!webQuery.trim()}>
              Search Web
            </button>
          </form>
        ) : (
          <div className="source-picker-drive">
            {!accessToken ? (
              <div className="source-picker-drive-connect">
                <span aria-hidden="true">△</span>
                <h3>Connect Google Drive</h3>
                <p>Authorize Memex to read the files you choose. Files stay in your browser.</p>
                <button className="primary-button" type="button" disabled={loading} onClick={() => void connectDrive()}>
                  {loading ? 'Connecting...' : 'Connect Google Drive'}
                </button>
              </div>
            ) : (
              <>
                <div className="source-picker-drive-heading">
                  <div>
                    <h3>Your Drive files</h3>
                    <p>Select files to add to this notebook.</p>
                  </div>
                  <span>{selectedIds.length} selected</span>
                </div>
                <div className="source-picker-drive-list">
                  {driveFiles.length === 0 ? (
                    <p>No Drive files found.</p>
                  ) : driveFiles.map((file) => (
                    <label key={file.id}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(file.id)}
                        onChange={() => setSelectedIds((current) => (
                          current.includes(file.id)
                            ? current.filter((id) => id !== file.id)
                            : [...current, file.id]
                        ))}
                      />
                      <span aria-hidden="true">▤</span>
                      <span>
                        <strong>{file.name}</strong>
                        <small>{file.mimeType}</small>
                      </span>
                    </label>
                  ))}
                </div>
                <div className="source-picker-actions">
                  <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
                  <button
                    type="button"
                    className="primary-button"
                    disabled={selectedIds.length === 0 || importing}
                    onClick={() => void importSelectedFiles()}
                  >
                    {importing ? 'Importing...' : `Add ${selectedIds.length || ''} file${selectedIds.length === 1 ? '' : 's'}`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
