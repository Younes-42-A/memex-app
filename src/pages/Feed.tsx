import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
} from 'react'

import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import uploadIcon from '../assets/upload.png'
import addIcon from '../assets/add.svg'
import shareIcon from '../assets/share.svg'
import { askAxi } from '../services/axi'
import {
  deleteRepositoryAndFiles,
  deleteRepositoryFile,
  loadRepositories,
  saveRepository,
  saveRepositoryFiles,
} from '../workspaceStorage'
import type { StoredRepository, StoredRepositoryFile } from '../workspaceStorage'
import { readSavedProfile } from '../storage/profile'
import type { interfaceText } from '../i18n'
import ConfirmDialog from '../components/ConfirmDialog'

export type FeedAction = 'create-repository' | 'add-files'
const subjectTags = ['SM', 'ISE', 'HIS', 'EF', 'ASD', 'AM', 'ALG'] as const
type SubjectTag = (typeof subjectTags)[number]
type FeedFilter = 'all' | SubjectTag

type FeedProps = {
  text: typeof interfaceText.en
  requestedAction: FeedAction | null
  repositoryId?: string
  profilePhoto?: string
  onActionHandled: () => void
}

type EnrichedFeedItem = {
  id: string
  repositoryId: string
  name: string
  description: string
  language: string
  stars: number
  files: StoredRepositoryFile[]
  kind: 'pdf' | 'visual' | 'code' | 'guide'
  primaryPdf?: StoredRepositoryFile
  primaryVisual?: StoredRepositoryFile
  primaryCode?: StoredRepositoryFile
}

type FeedComment = {
  id: string
  text: string
  photo: string
}

const emptyRepository = { name: '', description: '', language: '' }

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function isPdfFile(file: StoredRepositoryFile): boolean {
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

function isVisualFile(file: StoredRepositoryFile): boolean {
  return file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name)
}

function createRepositoryFileRecords(repositoryId: string, files: File[]): StoredRepositoryFile[] {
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

function useObjectUrl(blob: Blob): string | null {
  const [objectUrl, setObjectUrl] = useState<string | null>(null)

  useEffect(() => {
    const url = URL.createObjectURL(blob)
    // Object URLs must be recreated after commit when StrictMode replays effects.
    // oxlint-disable-next-line react/set-state-in-effect
    setObjectUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return objectUrl
}

function getDisplayFileName(name: string): string {
  return name.replace(/\.[^.]+$/, '')
}

function getFeedItemTitle(item: EnrichedFeedItem): string {
  const fileName = item.primaryVisual?.name ?? item.primaryPdf?.name
  return fileName ? getDisplayFileName(fileName) : item.name
}

function getSubjectTag(value: string): SubjectTag | null {
  const normalized = value.trim().toUpperCase()
  return subjectTags.find((tag) => new RegExp(`^${tag}\\d*(?:$|[\\s-–—])`).test(normalized)) ?? null
}

function getFeedLanguageLabel(value: string, postLabel: string): string {
  return /^(study note|ملاحظة دراسية|note d’étude)$/i.test(value.trim()) ? postLabel : value
}

function getFileExtension(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

const textFileExtensions = new Set([
  'bash', 'c', 'cc', 'cpp', 'css', 'csv', 'cxx', 'go', 'h', 'hpp', 'html', 'htm',
  'ini', 'java', 'js', 'json', 'jsx', 'kt', 'kts', 'md', 'php', 'py', 'pyw', 'rb',
  'rs', 'sh', 'sql', 'swift', 'toml', 'ts', 'tsx', 'txt', 'xml', 'yaml', 'yml',
])
const codeFileExtensions = new Set([
  'bash', 'c', 'cc', 'cpp', 'cxx', 'go', 'h', 'hpp', 'java', 'js', 'jsx', 'kt',
  'kts', 'php', 'py', 'pyw', 'rb', 'rs', 'sh', 'sql', 'swift', 'ts', 'tsx',
])

function isTextFile(file: StoredRepositoryFile): boolean {
  return file.type.startsWith('text/') || textFileExtensions.has(getFileExtension(file.name))
}

function isCodeFile(file: StoredRepositoryFile): boolean {
  return codeFileExtensions.has(getFileExtension(file.name))
}

function buildFeedItems(
  repositories: StoredRepository[],
  repositoryFiles: StoredRepositoryFile[],
): EnrichedFeedItem[] {
  const filesByRepository = new Map<string, StoredRepositoryFile[]>()
  for (const file of repositoryFiles) {
    const repositoryFilesForId = filesByRepository.get(file.repositoryId) ?? []
    repositoryFilesForId.push(file)
    filesByRepository.set(file.repositoryId, repositoryFilesForId)
  }

  return repositories.flatMap<EnrichedFeedItem>((repository) => {
    const files = (filesByRepository.get(repository.id) ?? [])
      .sort((a, b) => b.addedAt - a.addedAt)
    const resource = {
      repositoryId: repository.id,
      name: repository.name,
      description: repository.description,
      language: repository.language,
      stars: 0,
      files,
    }

    if (files.length === 0) {
      return [{ ...resource, id: repository.id, kind: 'guide' }]
    }

    return files.map((file) => {
      const primaryPdf = isPdfFile(file) ? file : undefined
      const primaryVisual = isVisualFile(file) ? file : undefined
      const primaryCode = isCodeFile(file) ? file : undefined
      const kind: EnrichedFeedItem['kind'] = primaryPdf
        ? 'pdf'
        : primaryVisual
          ? 'visual'
          : primaryCode
            ? 'code'
            : 'guide'

      return {
        ...resource,
        id: `${repository.id}:${file.id}`,
        kind,
        primaryPdf,
        primaryVisual,
        primaryCode,
      }
    })
  })
}

function filterFeedItems(
  items: EnrichedFeedItem[],
  query: string,
  activeFilter: FeedFilter,
): EnrichedFeedItem[] {
  const normalizedQuery = query.trim().toLowerCase()
  return items.filter((item) => {
    if (activeFilter !== 'all' && getSubjectTag(item.language) !== activeFilter) return false
    if (!normalizedQuery) return true
    const fileName = item.primaryVisual?.name ?? item.primaryPdf?.name ?? ''
    return `${item.name} ${item.description} ${item.language} ${fileName}`
      .toLowerCase()
      .includes(normalizedQuery)
  })
}

function useLocalStorageIds(storageKey: string) {
  const [ids, setIds] = useState<string[]>(() => {
    try {
      if (typeof window === 'undefined') return []
      const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]')
      return Array.isArray(saved)
        ? saved.filter((id): id is string => typeof id === 'string')
        : []
    } catch (error) {
      console.error(`Could not read ${storageKey} from localStorage.`, error)
      return []
    }
  })

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(storageKey, JSON.stringify(ids))
      }
    } catch (error) {
      console.error(`Could not save ${storageKey} to localStorage.`, error)
    }
  }, [ids, storageKey])

  return [ids, setIds] as const
}

function MediaPreview({ file, title }: { file: StoredRepositoryFile; title: string }) {
  const objectUrl = useObjectUrl(file.blob)

  return (
    <div className="feed-card-media">
      {objectUrl && <img src={objectUrl} alt={title} loading="lazy" />}
      {file.type === 'image/gif' && <span className="feed-badge feed-badge--gif">GIF</span>}
    </div>
  )
}

function PdfPreview({ file }: { file: StoredRepositoryFile }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [previewUnavailable, setPreviewUnavailable] = useState(false)

  useEffect(() => {
    let cancelled = false
    let cancelRender: (() => void) | undefined
    let destroyLoadingTask: (() => void) | undefined

    async function renderFirstPage() {
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(await file.blob.arrayBuffer()),
        })
        destroyLoadingTask = () => {
          void loadingTask.destroy()
        }
        const pdf = await loadingTask.promise
        if (cancelled) return

        const page = await pdf.getPage(1)
        const container = containerRef.current
        const canvas = canvasRef.current
        if (cancelled) return
        if (!container || !canvas) {
          throw new Error('The PDF preview canvas is unavailable.')
        }

        const baseViewport = page.getViewport({ scale: 1 })
        const fitScale = Math.min(
          container.clientWidth / baseViewport.width,
          container.clientHeight / baseViewport.height,
        )
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = page.getViewport({ scale: fitScale * pixelRatio })
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        canvas.style.width = `${Math.ceil(viewport.width / pixelRatio)}px`
        canvas.style.height = `${Math.ceil(viewport.height / pixelRatio)}px`

        const renderTask = page.render({ canvas, viewport })
        cancelRender = () => renderTask.cancel()
        await renderTask.promise
      } catch (error) {
        if (!cancelled && !(error instanceof Error && error.name === 'RenderingCancelledException')) {
          setPreviewUnavailable(true)
        }
      }
    }

    void renderFirstPage()
    return () => {
      cancelled = true
      cancelRender?.()
      destroyLoadingTask?.()
    }
  }, [file.blob])

  return (
    <div className="feed-pdf-preview" ref={containerRef}>
      <canvas ref={canvasRef} aria-label={`First page preview of ${file.name}`} />
      {previewUnavailable && <span className="feed-pdf-preview-error">Preview unavailable</span>}
    </div>
  )
}

const codeKeywords = new Set([
  'and', 'as', 'async', 'await', 'auto', 'bool', 'break', 'case', 'catch', 'char',
  'class', 'const', 'continue', 'def', 'default', 'delete', 'do', 'double', 'elif',
  'else', 'enum', 'except', 'export', 'extern', 'false', 'False', 'finally', 'float',
  'for', 'from', 'function', 'if', 'import', 'in', 'int', 'interface', 'is', 'lambda',
  'let', 'long', 'namespace', 'new', 'nil', 'None', 'not', 'null', 'or', 'pass',
  'private', 'protected', 'public', 'raise', 'return', 'self', 'short', 'signed',
  'sizeof', 'static', 'str', 'struct', 'switch', 'this', 'throw', 'true', 'True',
  'try', 'typedef', 'type', 'typeof', 'undefined', 'union', 'unsigned', 'using',
  'var', 'void', 'while', 'with', 'yield',
])
const codeTokenPattern =
  /(\/\/.*|\/\*.*?\*\/|#.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b[A-Za-z_]\w*\b|\b\d+(?:\.\d+)?\b)/g
const pythonTokenPattern =
  /(#.*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b[A-Za-z_]\w*\b|\b\d+(?:\.\d+)?\b)/g

function highlightCodeLine(line: string, extension: string): ReactNode {
  const tokenPattern = extension === 'py' || extension === 'pyw'
    ? pythonTokenPattern
    : codeTokenPattern
  return line.split(tokenPattern).map((token, index) => {
    if (!token) return null
    let className: string | null = null

    if (
      (token.startsWith('//') && extension !== 'py' && extension !== 'pyw')
      || ((extension === 'py' || extension === 'pyw') && token.startsWith('#'))
    ) {
      className = 'feed-code-comment'
    } else if (token.startsWith('/*')) {
      className = 'feed-code-comment'
    } else if (token.startsWith('"') || token.startsWith("'")) {
      className = 'feed-code-string'
    } else if (/^\d/.test(token)) {
      className = 'feed-code-number'
    } else if (token.startsWith('#')) {
      className = 'feed-code-preprocessor'
    } else if (codeKeywords.has(token)) {
      className = 'feed-code-keyword'
    }

    return className
      ? <span className={className} key={index}>{token}</span>
      : token
  })
}

function CodeCardPreview({ file }: { file: StoredRepositoryFile }) {
  const [preview, setPreview] = useState<{
    blob: Blob
    lines: string[]
    error?: string
  } | null>(null)
  const extension = getFileExtension(file.name)

  useEffect(() => {
    let cancelled = false
    void file.blob.slice(0, 2048).text()
      .then((content) => {
        if (!cancelled) {
          setPreview({
            blob: file.blob,
            lines: content.split(/\r?\n/).slice(0, 4),
          })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error(`Could not preview ${file.name}.`, error)
          setPreview({
            blob: file.blob,
            lines: [],
            error: 'Code preview unavailable',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [file.blob, file.name])

  const currentPreview = preview?.blob === file.blob ? preview : null

  return (
    <div className="feed-code-card-cover" aria-hidden="true">
      <div className="feed-code-card-header">
        <span className="feed-code-card-icon">&lt;/&gt;</span>
        <span className="feed-code-card-filename" title={file.name}>{file.name}</span>
        <span className="feed-code-card-extension">{extension.toUpperCase()}</span>
      </div>
      <div className="feed-code-card-lines">
        {currentPreview?.lines.length ? (
          currentPreview.lines.map((line, index) => (
            <div className="feed-code-card-line" key={`${file.id}-${index}`}>
              <span className="feed-code-card-line-number">{index + 1}</span>
              <code className="feed-code-card-line-source">
                {highlightCodeLine(line, extension)}
              </code>
            </div>
          ))
        ) : (
          <span className="feed-code-card-placeholder">
            {currentPreview?.error ?? 'Loading source preview…'}
          </span>
        )}
      </div>
    </div>
  )
}

const maxTextPreviewBytes = 256 * 1024

function TextFilePreview({
  file,
  objectUrl,
  downloadLabel,
}: {
  file: StoredRepositoryFile
  objectUrl: string
  downloadLabel: string
}) {
  const [preview, setPreview] = useState<{
    blob: Blob
    content?: string
    error?: string
  } | null>(null)
  const extension = getFileExtension(file.name)

  useEffect(() => {
    if (file.size > maxTextPreviewBytes) return

    let cancelled = false
    void file.blob.text()
      .then((content) => {
        if (!cancelled) setPreview({ blob: file.blob, content })
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPreview({
            blob: file.blob,
            error: error instanceof Error ? error.message : 'The file could not be read.',
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [file.blob, file.size])

  const currentPreview = preview?.blob === file.blob ? preview : null
  const tooLarge = file.size > maxTextPreviewBytes
  const lines = currentPreview?.content?.split(/\r?\n/)
  const error = tooLarge
    ? 'This file is too large to preview. Download it to view the full file.'
    : currentPreview?.error

  return (
    <section className="feed-code-preview" aria-label={`File preview: ${file.name}`}>
      <header className="feed-code-header">
        <div className="feed-code-file-meta">
          <span className="feed-code-file-icon" aria-hidden="true">&lt;/&gt;</span>
          <div className="feed-code-file-label">
            <strong title={file.name}>{file.name}</strong>
            <span>{extension ? extension.toUpperCase() : 'TEXT'} · {lines?.length ?? '…'} lines</span>
          </div>
        </div>
        <a
          className="feed-code-download"
          href={objectUrl}
          download={file.name}
          title={file.name}
        >
          <span aria-hidden="true">↓</span>
          {downloadLabel}
        </a>
      </header>
      {error ? (
        <div className="feed-code-state" role="status">{error}</div>
      ) : lines ? (
        <pre className="feed-code-content" aria-label={`Source of ${file.name}`}>
          <code>
            {lines.map((line, index) => (
              <span className="feed-code-line" key={`${file.id}-${index}`}>
                <span className="feed-code-line-number" aria-hidden="true">{index + 1}</span>
                <span className="feed-code-line-source">{highlightCodeLine(line, extension)}</span>
              </span>
            ))}
          </code>
        </pre>
      ) : (
        <div className="feed-code-state" role="status">Loading file preview…</div>
      )}
    </section>
  )
}

function FileQuickViewer({
  file,
  text,
}: {
  file: StoredRepositoryFile
  text: typeof interfaceText.en
}) {
  const objectUrl = useObjectUrl(file.blob)
  if (!objectUrl) return null

  if (isTextFile(file)) {
    return (
      <div className="feed-detail-viewer">
        <TextFilePreview file={file} objectUrl={objectUrl} downloadLabel={text.download} />
      </div>
    )
  }

  if (isVisualFile(file)) {
    return (
      <div className="feed-detail-viewer">
        <a
          className="feed-detail-preview-link"
          href={objectUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${file.name} in a new tab`}
        >
          <img className="feed-detail-preview-img" src={objectUrl} alt={file.name} />
        </a>
        <a className="feed-detail-download" href={objectUrl} download={file.name} title={file.name}>
          <span aria-hidden="true">↓</span>
          {text.download}
        </a>
      </div>
    )
  }

  if (isPdfFile(file)) {
    return (
      <div className="feed-detail-viewer">
        <div className="feed-detail-pdf-box">
          <iframe title={file.name} src={objectUrl} className="feed-detail-pdf-frame" />
          <a href={objectUrl} target="_blank" rel="noreferrer" className="feed-back-link">
            Open PDF in full tab ↗
          </a>
        </div>
        <a className="feed-detail-download" href={objectUrl} download={file.name} title={file.name}>
          <span aria-hidden="true">↓</span>
          {text.download}
        </a>
      </div>
    )
  }

  return (
    <div className="feed-detail-viewer">
      <a href={objectUrl} download={file.name} className="feed-detail-download" title={file.name}>
        <span aria-hidden="true">↓</span>
        {text.download} · {file.name} ({formatBytes(file.size)})
      </a>
    </div>
  )
}

export default function Feed({
  text,
  requestedAction,
  repositoryId,
  profilePhoto,
  onActionHandled,
}: FeedProps) {
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState<FeedFilter>('all')
  const [feedAnswer, setFeedAnswer] = useState('')
  const [detailAnswer, setDetailAnswer] = useState('')
  const [loading, setLoading] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [repositories, setRepositories] = useState<StoredRepository[]>([])
  const [repositoryFiles, setRepositoryFiles] = useState<StoredRepositoryFile[]>([])
  const [repositoryForm, setRepositoryForm] = useState(emptyRepository)
  const [selectedRepositoryId, setSelectedRepositoryId] = useState('')
  const [filesToAdd, setFilesToAdd] = useState<File[]>([])
  const [status, setStatus] = useState('')
  const [inspectedItemId, setInspectedItemId] = useState<string | null>(null)
  const [selectedPreviewFileId, setSelectedPreviewFileId] = useState<string | null>(null)
  const [openMenuItemId, setOpenMenuItemId] = useState<string | null>(null)
  const [pendingFeedDelete, setPendingFeedDelete] = useState<EnrichedFeedItem | null>(null)
  const [pendingCommentDelete, setPendingCommentDelete] = useState<{
    itemId: string
    comment: FeedComment
  } | null>(null)
  const [likedItemIds, setLikedItemIds] = useLocalStorageIds('memex-feed-likes')
  const [savedItemIds, setSavedItemIds] = useLocalStorageIds('memex-feed-saved')
  const [commentsByItem, setCommentsByItem] = useState<Record<string, FeedComment[]>>(() => {
    try {
      const saved: unknown = JSON.parse(window.localStorage.getItem('memex-feed-comments') ?? '{}')
      if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {}
      const profilePhoto = readSavedProfile().profile.photo
      return Object.fromEntries(
        Object.entries(saved).map(([itemId, comments]) => [
          itemId,
          Array.isArray(comments)
            ? comments.flatMap((comment): FeedComment[] => {
                if (typeof comment === 'string') {
                  return [{ id: crypto.randomUUID(), text: comment, photo: profilePhoto }]
                }
                if (
                  typeof comment === 'object'
                  && comment !== null
                  && 'id' in comment
                  && typeof comment.id === 'string'
                  && 'text' in comment
                  && typeof comment.text === 'string'
                  && 'photo' in comment
                  && typeof comment.photo === 'string'
                ) {
                  return [{ id: comment.id, text: comment.text, photo: comment.photo }]
                }
                return []
              })
            : [],
        ]),
      )
    } catch {
      return {}
    }
  })
  const [commentDraft, setCommentDraft] = useState('')
  const [chatDraft, setChatDraft] = useState('')
  const fileTabsRef = useRef<HTMLDivElement>(null)
  const cardMenuOptionsRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let cancelled = false
    loadRepositories()
      .then(({ repositories: savedRepositories, files: savedFiles }) => {
        if (cancelled) return
        setRepositories(savedRepositories)
        setRepositoryFiles(savedFiles)
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setStatus(
            `Repositories could not be loaded: ${error instanceof Error ? error.message : 'Unknown storage error.'}`,
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    window.localStorage.setItem('memex-feed-comments', JSON.stringify(commentsByItem))
  }, [commentsByItem])

  useEffect(() => {
    if (!openMenuItemId) return

    function handleDocumentMouseDown(event: MouseEvent) {
      if (
        event.target instanceof Node
        && !cardMenuOptionsRef.current?.contains(event.target)
      ) {
        setOpenMenuItemId(null)
      }
    }

    function handleDocumentKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpenMenuItemId(null)
    }

    document.addEventListener('mousedown', handleDocumentMouseDown)
    document.addEventListener('keydown', handleDocumentKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleDocumentMouseDown)
      document.removeEventListener('keydown', handleDocumentKeyDown)
    }
  }, [openMenuItemId])

  const availableRepositories = repositories

  const activeAction = requestedAction
  const targetRepositoryId = selectedRepositoryId
    || availableRepositories.find((repository) => repository.id === repositoryId)?.id
    || availableRepositories[0]?.id
    || ''

  const enrichedItems = useMemo(
    () => buildFeedItems(repositories, repositoryFiles),
    [repositories, repositoryFiles],
  )

  const results = useMemo(
    () => filterFeedItems(enrichedItems, query, activeFilter),
    [enrichedItems, activeFilter, query],
  )

  const inspectedItem = useMemo(
    () => enrichedItems.find((item) => item.id === inspectedItemId) ?? null,
    [enrichedItems, inspectedItemId],
  )

  const activePreviewFile = useMemo(() => {
    if (!inspectedItem || inspectedItem.files.length === 0) return null
    return (
      inspectedItem.files.find((f) => f.id === selectedPreviewFileId) ??
      inspectedItem.files.find(
        (file) =>
          file.id === (inspectedItem.primaryVisual?.id ?? inspectedItem.primaryPdf?.id),
      ) ??
      inspectedItem.files[0]
    )
  }, [inspectedItem, selectedPreviewFileId])

  useEffect(() => {
    fileTabsRef.current
      ?.querySelector<HTMLElement>('.is-active')
      ?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  }, [selectedPreviewFileId])

  const relatedItems = useMemo(() => {
    if (!inspectedItem) return []
    const currentSubject = getSubjectTag(inspectedItem.language)
    return enrichedItems
      .filter(
        (item) =>
          item.id !== inspectedItem.id && (item.primaryVisual || item.primaryPdf),
      )
      .sort(
        (a, b) =>
          Number(getSubjectTag(b.language) === currentSubject) -
          Number(getSubjectTag(a.language) === currentSubject),
      )
  }, [enrichedItems, inspectedItem])

  async function handleAsk(customQuestion?: string) {
    const prompt = (customQuestion ?? query).trim()
    if (!prompt) return
    setLoading(true)
    try {
      const response = await askAxi({
        question: prompt,
        context: results.map((item) => item.name),
      })
      setDetailAnswer(response.answer)
    } finally {
      setLoading(false)
    }
  }

  async function handleCreateRepository(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!repositoryForm.language || filesToAdd.length === 0) {
      setStatus('Choose a subject and add at least one PDF or image.')
      return
    }
    const repository: StoredRepository = {
      id: crypto.randomUUID(),
      name: repositoryForm.name.trim(),
      description: repositoryForm.description.trim(),
      language: repositoryForm.language.trim() || text.post,
      createdAt: Date.now(),
    }
    try {
      await saveRepository(repository)
    } catch (error) {
      setStatus(
        `Resource could not be created: ${error instanceof Error ? error.message : 'Unknown storage error.'}`,
      )
      return
    }

    setRepositories((current) => [repository, ...current])
    setSelectedRepositoryId(repository.id)
    setRepositoryForm(emptyRepository)

    const records = createRepositoryFileRecords(repository.id, filesToAdd)
    if (records.length > 0) {
      try {
        await saveRepositoryFiles(records)
        setRepositoryFiles((current) => [...records, ...current])
        setFilesToAdd([])
        setStatus(`Post "${repository.name}" published with ${records.length} file${records.length === 1 ? '' : 's'}.`)
      } catch (error) {
        setStatus(
          `Post created, but its files could not be saved: ${error instanceof Error ? error.message : 'Unknown storage error.'}`,
        )
        onActionHandled()
        return
      }
    } else {
      setStatus(`Post "${repository.name}" published.`)
    }
    onActionHandled()
  }

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    setFilesToAdd(Array.from(event.target.files ?? []))
    setStatus('')
  }

  async function handleAddFiles(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!targetRepositoryId || filesToAdd.length === 0) return

    const records = createRepositoryFileRecords(targetRepositoryId, filesToAdd)
    try {
      await saveRepositoryFiles(records)
      setRepositoryFiles((current) => [...records, ...current])
      setFilesToAdd([])
      onActionHandled()
      setStatus(`${records.length} file${records.length === 1 ? '' : 's'} added to the feed.`)
    } catch (error) {
      setStatus(
        `Files could not be added: ${error instanceof Error ? error.message : 'Unknown storage error.'}`,
      )
    }
  }

  function openItemInspector(item: EnrichedFeedItem) {
    setOpenMenuItemId(null)
    setDetailAnswer('')
    setInspectedItemId(item.id)
    setSelectedPreviewFileId(
      item.primaryVisual?.id ?? item.primaryPdf?.id ?? item.files[0]?.id ?? null,
    )
    window.requestAnimationFrame(() => {
      document.getElementById('feed-selected-detail')?.scrollIntoView({
        block: 'start',
        behavior: 'smooth',
      })
    })
  }

  async function handleDeleteFeedItem(item: EnrichedFeedItem) {
    const attachedFile = item.primaryVisual ?? item.primaryPdf ?? item.files[0]
    const deletesPost = !attachedFile || item.files.length === 1
    const description = attachedFile?.name ?? item.name
    try {
      if (deletesPost) {
        await deleteRepositoryAndFiles(item.repositoryId)
        setRepositories((current) =>
          current.filter((repository) => repository.id !== item.repositoryId),
        )
      } else if (attachedFile) {
        await deleteRepositoryFile(attachedFile.id)
      }
      setRepositoryFiles((current) =>
        current.filter((file) => file.id !== attachedFile?.id),
      )
      if (deletesPost) {
        setSelectedRepositoryId((current) =>
          current === item.repositoryId ? '' : current,
        )
      }
      setInspectedItemId((current) => (current === item.id ? null : current))
      if (inspectedItemId === item.id) setDetailAnswer('')
      setStatus(`"${description}" deleted from the feed.`)
    } catch (error) {
      setStatus(
        `Could not delete "${description}": ${error instanceof Error ? error.message : 'Unknown storage error.'}`,
      )
    }
  }

  function deleteComment(itemId: string, commentId: string) {
    setCommentsByItem((current) => {
      const remaining = (current[itemId] ?? []).filter(
        (itemComment) => itemComment.id !== commentId,
      )
      if (remaining.length === 0) {
        const next = { ...current }
        delete next[itemId]
        return next
      }
      return { ...current, [itemId]: remaining }
    })
  }

  return (
    <>
      <section className="feed-page" aria-labelledby="feed-title">
        <header className="feed-heading">
          <div>
            <h1 id="feed-title">
              {activeAction === 'create-repository'
                ? 'Create a study resource'
                : activeAction === 'add-files'
                  ? 'Add files to a resource'
                  : 'Feed'}
            </h1>
            {!activeAction && (
              <p className="feed-subtitle">
                Your course materials, organized for focused study.
              </p>
            )}
          </div>

          {activeAction ? (
            <button
              type="button"
              className="secondary-button"
              onClick={onActionHandled}
            >
              Back to Feed
            </button>
          ) : (
            <div className="feed-toolbar">
              <input
                type="search"
                className="feed-search"
                placeholder="Search lessons, PDFs, topics..."
                value={query}
                onChange={(event) => {
                  setOpenMenuItemId(null)
                  setQuery(event.target.value)
                }}
              />
              <a className="secondary-button feed-create-trigger" href="#repository-create">
                Create post
              </a>
              <a className="secondary-button feed-create-trigger" href="#feed-add-files">
                Upload File 
              </a>
            </div>
          )}
        </header>

        {!activeAction && (
          <div className="feed-filters" role="tablist" aria-label="Filter feed by subject">
            {(
              [
                { id: 'all', label: 'All' },
                ...subjectTags.map((tag) => ({ id: tag, label: tag })),
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeFilter === tab.id}
                className={`feed-filter-chip ${activeFilter === tab.id ? 'is-active' : ''}`}
                onClick={() => {
                  setOpenMenuItemId(null)
                  setActiveFilter(tab.id)
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {feedAnswer && !activeAction && (
          <div className="axi-answer-box">
            <div className="axi-answer-header">
              <span>AXI Study Assistant</span>
              <button
                type="button"
                className="feed-clear-btn"
                onClick={() => setFeedAnswer('')}
                aria-label="Close AXI answer"
              >
                ✕
              </button>
            </div>
            <p className="axi-answer">{feedAnswer}</p>
          </div>
        )}

        {activeAction === 'create-repository' && (
          <div className="feed-create-layout">
            <aside className="feed-create-intro">
              <span className="feed-create-eyebrow">SHARE KNOWLEDGE</span>
              <h2>Turn your notes into a study card.</h2>
              <p>Add one clear idea, choose its subject, and upload the material your classmates need.</p>
              <div className="feed-create-benefits">
                <span><b>01</b> Keep it focused</span>
                <span><b>02</b> Make it searchable</span>
                <span><b>03</b> Help everyone study</span>
              </div>
            </aside>

            <form className="feed-action-panel feed-create-form" onSubmit={handleCreateRepository}>
              <div className="feed-form-section">
                <label htmlFor="study-card-title">Topic / Card title</label>
                <input
                  id="study-card-title"
                  required
                  placeholder="e.g., Linear Algebra — Eigenvalues"
                  value={repositoryForm.name}
                  onChange={(event) =>
                    setRepositoryForm({ ...repositoryForm, name: event.target.value })
                  }
                />
              </div>

              <div className="feed-form-section">
                <label htmlFor="study-card-summary">Key takeaway <span>Optional</span></label>
                <textarea
                  id="study-card-summary"
                  placeholder="Summarize the core idea in 2–3 clear lines..."
                  value={repositoryForm.description}
                  onChange={(event) =>
                    setRepositoryForm({ ...repositoryForm, description: event.target.value })
                  }
                  rows={3}
                />
              </div>

              <fieldset className="feed-subject-picker">
                <legend>Subject</legend>
                <div className="feed-subject-options">
                  {subjectTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      className={repositoryForm.language === tag ? 'is-selected' : ''}
                      aria-pressed={repositoryForm.language === tag}
                      onClick={() =>
                        setRepositoryForm({ ...repositoryForm, language: tag })
                      }
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </fieldset>

              <div className="feed-form-section">
                <label>Study materials</label>
                <label
                  className={`feed-upload-dropzone ${dragActive ? 'is-dragging' : ''} ${filesToAdd.length > 0 ? 'has-files' : ''}`}
                  onDragEnter={(event) => {
                    event.preventDefault()
                    setDragActive(true)
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDragLeave={(event) => {
                    event.preventDefault()
                    setDragActive(false)
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    setDragActive(false)
                    setFilesToAdd(Array.from(event.dataTransfer.files))
                    setStatus('')
                  }}
                >
                  <input
                    type="file"
                    multiple
                    accept=".pdf,image/*"
                    onChange={handleFileSelection}
                  />
                  <span className="feed-upload-icon" aria-hidden="true">
                    <img src={uploadIcon} alt="" />
                  </span>
                  {filesToAdd.length > 0 ? (
                    <span>
                      <strong>{filesToAdd.length} file{filesToAdd.length === 1 ? '' : 's'} ready</strong>
                      <small>{formatBytes(filesToAdd.reduce((total, file) => total + file.size, 0))}</small>
                    </span>
                  ) : (
                    <span>
                      <strong>Drop PDFs or images here</strong>
                      <small>or click to browse · PDF, PNG, JPG</small>
                    </span>
                  )}
                </label>
              </div>

              <div className="feed-form-actions">
                <button
                  className="primary-button feed-publish-button"
                  type="submit"
                  disabled={!repositoryForm.language || filesToAdd.length === 0}
                >
                  Publish to Feed
                  <span aria-hidden="true">→</span>
                </button>
                <button className="secondary-button" type="button" onClick={onActionHandled}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {activeAction === 'add-files' && (
          availableRepositories.length === 0 ? (
            <div className="feed-empty-state">
              <p className="feed-empty">Create a post before adding files to your feed.</p>
              <a className="primary-button feed-empty-action" href="#repository-create">
                Create your first post
              </a>
            </div>
          ) : (
          <div className="feed-create-layout feed-add-layout">
            <aside className="feed-create-intro">
              <span className="feed-create-eyebrow">EXPAND A RESOURCE</span>
              <h2>Add more to an existing study card.</h2>
              <p>Upload a PDF, diagram, image, or concise GIF and keep everything in one place.</p>
              <div className="feed-create-benefits">
                <span><b>01</b> Choose a resource</span>
                <span><b>02</b> Add your materials</span>
                <span><b>03</b> Make studying easier</span>
              </div>
            </aside>

            <form className="feed-action-panel feed-create-form" onSubmit={handleAddFiles}>
              <div className="feed-form-section">
                <label htmlFor="target-resource">Target resource</label>
                <select
                  id="target-resource"
                  required
                  value={targetRepositoryId}
                  onChange={(event) => setSelectedRepositoryId(event.target.value)}
                >
                  {availableRepositories.map((repository) => (
                    <option key={repository.id} value={repository.id}>
                      {repository.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="feed-form-section">
                <label>Study materials</label>
                <label
                  className={`feed-upload-dropzone ${dragActive ? 'is-dragging' : ''} ${filesToAdd.length > 0 ? 'has-files' : ''}`}
                  onDragEnter={(event) => {
                    event.preventDefault()
                    setDragActive(true)
                  }}
                  onDragOver={(event) => event.preventDefault()}
                  onDragLeave={(event) => {
                    event.preventDefault()
                    setDragActive(false)
                  }}
                  onDrop={(event) => {
                    event.preventDefault()
                    setDragActive(false)
                    setFilesToAdd(Array.from(event.dataTransfer.files))
                    setStatus('')
                  }}
                >
                  <input
                    type="file"
                    multiple
                    accept=".pdf,image/*"
                    onChange={handleFileSelection}
                  />
                  <span className="feed-upload-icon" aria-hidden="true">
                    <img src={uploadIcon} alt="" />
                  </span>
                  {filesToAdd.length > 0 ? (
                    <span>
                      <strong>{filesToAdd.length} file{filesToAdd.length === 1 ? '' : 's'} ready</strong>
                      <small>{formatBytes(filesToAdd.reduce((total, file) => total + file.size, 0))}</small>
                    </span>
                  ) : (
                    <span>
                      <strong>Drop PDFs or images here</strong>
                      <small>or click to browse · PDF, PNG, JPG, GIF</small>
                    </span>
                  )}
                </label>
              </div>

              <div className="feed-form-actions">
                <button
                  className="primary-button feed-publish-button"
                  type="submit"
                  disabled={!targetRepositoryId || filesToAdd.length === 0}
                >
                  Attach files
                  <span aria-hidden="true">→</span>
                </button>
                <button className="secondary-button" type="button" onClick={onActionHandled}>
                  Cancel
                </button>
              </div>
            </form>
          </div>
          )
        )}

        {status && (
          <p className="feed-status" role="status">
            {status}
          </p>
        )}

        {!activeAction &&
          (inspectedItem ? (
            <section
              className="feed-detail-page"
              id="feed-selected-detail"
              aria-label={`Selected post: ${getFeedItemTitle(inspectedItem)}`}
            >
              <div className="feed-detail-layout">
                <article className="feed-detail-feature">
                  <div className="feed-detail-preview-column">
                    {inspectedItem.files.length > 1 && (
                      <div className="feed-detail-file-picker" role="group" aria-label="Select attached file">
                        <div className="feed-detail-file-tabs" ref={fileTabsRef}>
                          {inspectedItem.files.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              title={file.name}
                              aria-label={`Preview ${file.name}`}
                              aria-pressed={activePreviewFile?.id === file.id}
                              className={`feed-filter-chip ${activePreviewFile?.id === file.id ? 'is-active' : ''}`}
                              onClick={() => setSelectedPreviewFileId(file.id)}
                            >
                              {file.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {activePreviewFile ? (
                      <div className="feed-detail-files">
                        <FileQuickViewer file={activePreviewFile} text={text} />
                      </div>
                    ) : (
                      <p className="feed-detail-empty">No files attached to this card yet.</p>
                    )}
                  </div>

                  <div className="feed-detail-details">
                    <header className="feed-detail-item-header">
                      <div className="feed-detail-heading">
                        <span className="feed-tag">{getFeedLanguageLabel(inspectedItem.language, text.post)}</span>
                        <h2>{getFeedItemTitle(inspectedItem)}</h2>
                      </div>
                      <button
                        type="button"
                        className="feed-detail-close"
                        onClick={() => {
                          setDetailAnswer('')
                          setInspectedItemId(null)
                        }}
                        aria-label="Back to feed"
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </header>
                    <div className="feed-detail-about">
                      <span className="feed-detail-eyebrow">{text.studyResource}</span>
                      <h3>About this post</h3>
                      <p className="feed-detail-desc">
                        {inspectedItem.description || 'Explore this resource and its attached study materials.'}
                      </p>
                    </div>
                    {(() => {
                      const itemComments = commentsByItem[inspectedItem.id] ?? []
                      const liked = likedItemIds.includes(inspectedItem.id)
                      const saved = savedItemIds.includes(inspectedItem.id)
                      return (
                        <div className="feed-detail-social">
                          <div className="feed-detail-author">
                            <span className="feed-detail-author-avatar" aria-hidden="true">
                              {profilePhoto
                                ? <img src={profilePhoto} alt="" />
                                : <img src={addIcon} alt="" />}
                            </span>
                            <div>
                              <strong>Younes</strong>
                              <span>Post owner</span>
                            </div>
                          </div>

                          <div className="feed-detail-actions">
                            <div className="feed-detail-action-buttons">
                              <button
                                type="button"
                                className={`feed-detail-action feed-detail-like ${liked ? 'is-liked' : ''}`}
                                aria-pressed={liked}
                                onClick={() => setLikedItemIds((current) =>
                                  liked
                                    ? current.filter((id) => id !== inspectedItem.id)
                                    : [...current, inspectedItem.id],
                                )}
                              >
                                <span aria-hidden="true">{liked ? '♥' : '♡'}</span>
                                <span>{(inspectedItem.stars + (liked ? 1 : 0))} likes</span>
                              </button>
                              <button
                                type="button"
                                className="feed-detail-action"
                                onClick={() => {
                                  const shareUrl = `${window.location.origin}${window.location.pathname}#feed`
                                  void navigator.clipboard?.writeText(shareUrl)
                                  setStatus('Post link copied.')
                                }}
                              >
                                <img className="feed-detail-share-icon" src={shareIcon} alt="" />
                                <span>{text.share}</span>
                              </button>
                              <button
                                type="button"
                                className={`feed-detail-action ${saved ? 'is-saved' : ''}`}
                                aria-pressed={saved}
                                onClick={() => setSavedItemIds((current) =>
                                  saved
                                    ? current.filter((id) => id !== inspectedItem.id)
                                    : [...current, inspectedItem.id],
                                )}
                              >
                                <span aria-hidden="true">{saved ? '★' : '☆'}</span>
                                <span>{saved ? text.saved : text.savePost}</span>
                              </button>
                            </div>
                            <span>{inspectedItem.files.length} {inspectedItem.files.length === 1 ? 'file' : 'files'} · {formatBytes(inspectedItem.files.reduce((total, file) => total + file.size, 0))}</span>
                          </div>

                          <div className="feed-detail-comments">
                            <strong>Comments <span>{itemComments.length}</span></strong>
                            {itemComments.length > 0 && (
                              <div className="feed-detail-comment-list">
                                {itemComments.map((comment) => (
                                  <article className="feed-detail-comment" key={comment.id}>
                                    <span className="feed-detail-comment-avatar" aria-hidden="true">
                                      {comment.photo
                                        ? <img src={comment.photo} alt="" />
                                        : <span>Y</span>}
                                    </span>
                                    <div className="feed-detail-comment-content">
                                      <strong>Younes</strong>
                                      <p>{comment.text}</p>
                                    </div>
                                    <button
                                      type="button"
                                      className="feed-detail-comment-delete"
                                      aria-label={`Delete comment: ${comment.text}`}
                                      onClick={() => setPendingCommentDelete({
                                        itemId: inspectedItem.id,
                                        comment,
                                      })}
                                    >
                                      ×
                                    </button>
                                  </article>
                                ))}
                              </div>
                            )}
                            <form
                              className="feed-detail-comment-form"
                              onSubmit={(event) => {
                                event.preventDefault()
                                const value = commentDraft.trim()
                                if (!value) return
                                setCommentsByItem((current) => ({
                                  ...current,
                                  [inspectedItem.id]: [
                                    ...(current[inspectedItem.id] ?? []),
                                    {
                                      id: crypto.randomUUID(),
                                      text: value,
                                      photo: profilePhoto ?? '',
                                    },
                                  ],
                                }))
                                setCommentDraft('')
                              }}
                            >
                              <input
                                value={commentDraft}
                                onChange={(event) => setCommentDraft(event.target.value)}
                                placeholder="Write a comment..."
                                aria-label="Write a comment"
                              />
                              <button type="submit" aria-label="Send comment">
                                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                                  <path d="M12 5v14M5 12h14" />
                                </svg>
                              </button>
                            </form>
                          </div>

                        </div>
                      )
                    })()}
                  </div>
                </article>

                <aside className="feed-detail-chat" aria-label="Ask AXI about this post">
                  <section className="feed-detail-axi">
                    <div className="feed-detail-axi-heading">
                      <span aria-hidden="true">✦</span>
                      <div>
                        <strong>Ask AXI about this post</strong>
                        <small>Your study assistant</small>
                      </div>
                    </div>

                    {!detailAnswer && (
                      <>
                        <p className="feed-detail-axi-greeting">
                          Welcome! Ask me anything about this resource.
                        </p>
                        <div className="feed-detail-axi-prompts" aria-label="Suggested questions">
                          {[
                            'Summarize this resource',
                            'Explain the key concepts',
                            'Create study questions',
                          ].map((prompt) => (
                            <button
                              type="button"
                              key={prompt}
                              onClick={() => {
                                setChatDraft(prompt)
                                void handleAsk(`${prompt}: ${getFeedItemTitle(inspectedItem)}`)
                              }}
                            >
                              {prompt}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {detailAnswer && <p className="feed-detail-axi-answer">{detailAnswer}</p>}
                    <form
                      className="feed-detail-axi-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        const topic = getFeedItemTitle(inspectedItem)
                        const question = chatDraft.trim()
                        if (!question) {
                          void handleAsk(`Explain the key concepts of: ${topic}`)
                          return
                        }
                        setChatDraft('')
                        void handleAsk(`${question}\nContext: ${topic}`)
                      }}
                    >
                      <input
                        value={chatDraft}
                        onChange={(event) => setChatDraft(event.target.value)}
                        placeholder="Ask a question..."
                        aria-label="Ask AXI about this post"
                      />
                      <button type="submit" disabled={loading} aria-label="Send to AXI">
                        {loading ? (
                          <span className="feed-detail-axi-loading" aria-hidden="true" />
                        ) : (
                          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                            <path d="m6 11 6-6 6 6M12 5v14" />
                          </svg>
                        )}
                      </button>
                    </form>
                  </section>
                </aside>
              </div>
              {relatedItems.length > 0 && (
                <section className="feed-detail-more" aria-label="More posts from your feed">
                  <div className="feed-masonry">
                    {relatedItems.map((item) => {
                      const fileCount = item.files.length
                      const cardTitle = item.primaryVisual
                        ? getDisplayFileName(item.primaryVisual.name)
                        : item.primaryPdf
                          ? getDisplayFileName(item.primaryPdf.name)
                          : item.name
                      return (
                        <article className={`feed-card feed-card--${item.kind}`} key={item.id}>
                          <a
                            className="feed-card-open"
                            href="#feed"
                            onClick={(event) => {
                              event.preventDefault()
                              openItemInspector(item)
                            }}
                            aria-label={`Open ${item.primaryVisual?.name ?? item.primaryPdf?.name ?? item.primaryCode?.name ?? item.name}`}
                          >
                            {item.primaryVisual ? (
                              <MediaPreview file={item.primaryVisual} title={item.primaryVisual.name} />
                            ) : item.primaryPdf ? (
                              <PdfPreview file={item.primaryPdf} />
                            ) : item.primaryCode ? (
                              <CodeCardPreview file={item.primaryCode} />
                            ) : (
                              <div className="feed-concept-banner">
                                <span className="feed-badge feed-badge--guide">CONCEPT</span>
                                <span className="feed-concept-tag">{getFeedLanguageLabel(item.language, text.post)}</span>
                              </div>
                            )}
                          </a>
                          <div
                            className={`feed-card-body ${item.primaryVisual || item.primaryPdf || item.primaryCode ? 'feed-card-body--media' : ''}`}
                          >
                            <div className="feed-card-caption">
                              {item.primaryPdf && (
                                <span className="feed-badge feed-badge--pdf">PDF</span>
                              )}
                              <h2>
                                <a
                                  className="feed-card-title"
                                  href="#feed"
                                  onClick={(event) => {
                                    event.preventDefault()
                                    openItemInspector(item)
                                  }}
                                >
                                  {cardTitle}
                                </a>
                              </h2>
                            </div>
                            {!item.primaryVisual && !item.primaryPdf && item.description && (
                              <p className="feed-card-desc">{item.description}</p>
                            )}
                            {!item.primaryVisual && !item.primaryPdf && (
                              <footer>
                                <span className="feed-tag">{getFeedLanguageLabel(item.language, text.post)}</span>
                                {fileCount > 0 && (
                                  <div className="feed-card-meta">
                                    <span className="feed-file-count">
                                      {fileCount} {fileCount === 1 ? 'file' : 'files'}
                                    </span>
                                  </div>
                                )}
                              </footer>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </section>
              )}
            </section>
          ) : results.length === 0 ? (
            <div className="feed-empty-state">
              <p className="feed-empty">
                {repositories.length === 0
                  ? 'Your feed is empty. Add your first post to get started.'
                  : `No study cards match ${query ? `“${query}”` : 'this filter'}.`}
              </p>
              {repositories.length === 0 && (
                <a className="primary-button feed-empty-action" href="#repository-create">
                  Create your first post
                </a>
              )}
            </div>
          ) : (
            <div className="feed-masonry">
              {results.map((item) => {
                const fileCount = item.files.length
                const cardTitle = item.primaryVisual
                  ? getDisplayFileName(item.primaryVisual.name)
                  : item.primaryPdf
                    ? getDisplayFileName(item.primaryPdf.name)
                    : item.name
                return (
                  <article className={`feed-card feed-card--${item.kind}`} key={item.id}>
                    <a
                      className="feed-card-open"
                      href="#feed"
                      onClick={(event) => {
                        event.preventDefault()
                        openItemInspector(item)
                      }}
                      aria-label={`Open ${item.primaryVisual?.name ?? item.primaryPdf?.name ?? item.primaryCode?.name ?? item.name}`}
                    >
                      {item.primaryVisual ? (
                        <MediaPreview file={item.primaryVisual} title={item.primaryVisual.name} />
                      ) : item.primaryPdf ? (
                        <PdfPreview file={item.primaryPdf} />
                      ) : item.primaryCode ? (
                        <CodeCardPreview file={item.primaryCode} />
                      ) : (
                        <div className="feed-concept-banner">
                          <span className="feed-badge feed-badge--guide">CONCEPT</span>
                          <span className="feed-concept-tag">{getFeedLanguageLabel(item.language, text.post)}</span>
                        </div>
                      )}
                    </a>
                    <div
                      className={`feed-card-body ${item.primaryVisual || item.primaryPdf || item.primaryCode ? 'feed-card-body--media' : ''}`}
                    >
                      <div className="feed-card-caption">
                        {item.primaryPdf && (
                          <span className="feed-badge feed-badge--pdf">PDF</span>
                        )}
                        <h2>
                          <a
                            className="feed-card-title"
                            href="#feed"
                            onClick={(event) => {
                              event.preventDefault()
                              openItemInspector(item)
                            }}
                          >
                            {cardTitle}
                          </a>
                        </h2>
                        <div className="feed-card-options" ref={cardMenuOptionsRef}>
                          <button
                            className="feed-card-menu"
                            type="button"
                            aria-label={`More options for ${cardTitle}`}
                            aria-haspopup="true"
                            aria-expanded={openMenuItemId === item.id}
                            onClick={() =>
                              setOpenMenuItemId((current) =>
                                current === item.id ? null : item.id,
                              )
                            }
                          >
                            ···
                          </button>
                          {openMenuItemId === item.id && (
                            <div className="feed-card-menu-popover">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuItemId(null)
                                  setPendingFeedDelete(item)
                                }}
                              >
                                Delete post
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                      {!item.primaryVisual && !item.primaryPdf && item.description && (
                        <p className="feed-card-desc">{item.description}</p>
                      )}
                      {!item.primaryVisual && !item.primaryPdf && (
                        <footer>
                          <span className="feed-tag">{getFeedLanguageLabel(item.language, text.post)}</span>
                          <div className="feed-card-meta">
                            {fileCount > 0 && (
                              <span className="feed-file-count">
                                {fileCount} {fileCount === 1 ? 'file' : 'files'}
                              </span>
                            )}
                          </div>
                        </footer>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          ))}
      </section>
      {pendingFeedDelete && (
        <ConfirmDialog
          title={`Delete "${pendingFeedDelete.name}"?`}
          description="This feed item and its associated data will be permanently deleted."
          confirmLabel="Delete from Feed"
          onCancel={() => setPendingFeedDelete(null)}
          onConfirm={async () => {
            await handleDeleteFeedItem(pendingFeedDelete)
            setPendingFeedDelete(null)
          }}
        />
      )}
      {pendingCommentDelete && (
        <ConfirmDialog
          title="Delete this comment?"
          description="This comment will be permanently removed."
          confirmLabel="Delete comment"
          onCancel={() => setPendingCommentDelete(null)}
          onConfirm={() => {
            deleteComment(pendingCommentDelete.itemId, pendingCommentDelete.comment.id)
            setPendingCommentDelete(null)
          }}
        />
      )}
    </>
  )
}