export const API_BASE_URL = 'https://memex-app.onrender.com'

const DEFAULT_TIMEOUT_MS = 65_000

export type ApiRequestOptions = Omit<RequestInit, 'body' | 'headers'> & {
  authenticated?: boolean
  headers?: HeadersInit
  json?: unknown
  body?: BodyInit | null
  timeoutMs?: number
}

export type ApiErrorCode =
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'INVALID_RESPONSE'

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly data: unknown

  constructor(
    message: string,
    status: number,
    code: ApiErrorCode,
    data: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.data = data
  }
}

function resolveApiUrl(path: string) {
  if (/^https?:\/\//i.test(path)) return path
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

function getErrorMessage(data: unknown, fallback: string) {
  if (typeof data === 'string' && data.trim()) return data
  if (typeof data === 'object' && data !== null) {
    if ('detail' in data) {
      if (typeof data.detail === 'string' && data.detail.trim()) return data.detail
      if (Array.isArray(data.detail)) {
        const messages = data.detail
          .map((item) => {
            if (typeof item === 'string') return item
            if (typeof item === 'object' && item !== null && 'msg' in item && typeof item.msg === 'string') {
              return item.msg
            }
            return null
          })
          .filter((message): message is string => Boolean(message))
        if (messages.length > 0) return messages.join('; ')
      }
    }
    if ('message' in data && typeof data.message === 'string' && data.message.trim()) {
      return data.message
    }
    if ('error' in data && typeof data.error === 'string' && data.error.trim()) {
      return data.error
    }
  }
  return fallback
}

async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text()
  if (!text) return null

  const contentType = response.headers.get('content-type')
  if (contentType?.includes('application/json')) {
    try {
      return JSON.parse(text) as unknown
    } catch {
      return text
    }
  }
  return text
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const {
    authenticated = false,
    headers: initialHeaders,
    json,
    body,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    signal: externalSignal,
    ...requestOptions
  } = options

  if (json !== undefined && body !== undefined) {
    throw new TypeError('Use either json or body, not both.')
  }

  const headers = new Headers(initialHeaders)
  if (json !== undefined) {
    headers.set('content-type', 'application/json')
  }
  if (authenticated) {
    const accessToken = getAccessToken()
    if (!accessToken) {
      throw new ApiError('Authentication is required.', 401, 'HTTP_ERROR', null)
    }
    headers.set('authorization', `Bearer ${accessToken}`)
  }

  const controller = new AbortController()
  let timedOut = false
  let externalAbortHandler: (() => void) | undefined

  if (externalSignal) {
    externalAbortHandler = () => controller.abort(externalSignal.reason)
    if (externalSignal.aborted) {
      externalAbortHandler()
    } else {
      externalSignal.addEventListener('abort', externalAbortHandler, { once: true })
    }
  }

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    const response = await fetch(resolveApiUrl(path), {
      ...requestOptions,
      credentials: requestOptions.credentials ?? 'include',
      headers,
      body: json !== undefined ? JSON.stringify(json) : body,
      signal: controller.signal,
    })

    const data = await parseResponse(response)
    if (!response.ok) {
      if (response.status === 401) setAccessToken(null)
      throw new ApiError(
        getErrorMessage(data, `Request failed with status ${response.status}.`),
        response.status,
        'HTTP_ERROR',
        data,
      )
    }

    return data as T
  } catch (error: unknown) {
    if (error instanceof ApiError) throw error
    if (timedOut) {
      throw new ApiError(
        `The server did not respond within ${Math.ceil(timeoutMs / 1000)} seconds.`,
        0,
        'TIMEOUT',
        null,
      )
    }
    if (controller.signal.aborted) {
      throw new ApiError('The request was aborted.', 0, 'ABORTED', null)
    }
    throw new ApiError(
      error instanceof Error ? error.message : 'The server could not be reached.',
      0,
      'NETWORK_ERROR',
      null,
    )
  } finally {
    globalThis.clearTimeout(timeoutId)
    if (externalSignal && externalAbortHandler) {
      externalSignal.removeEventListener('abort', externalAbortHandler)
    }
  }
}

export function getAccessToken() {
  return accessToken
}

let accessToken: string | null = null

export function setAccessToken(token: string | null) {
  accessToken = token
}
