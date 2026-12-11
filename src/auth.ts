import { ApiError, apiRequest, setAccessToken as setClientAccessToken } from './lib/apiClient'

export { getAccessToken, setAccessToken } from './lib/apiClient'

export type AuthResult = {
  accessToken: string
  refreshToken?: string | null
  tokenType?: string
  user: unknown
}

export type GoogleLoginRequest = {
  idToken: string
}

export async function postAuth<TResponse, TRequest = unknown>(
  url: string,
  body?: TRequest,
): Promise<TResponse> {
  return apiRequest<TResponse>(url, {
    method: 'POST',
    json: body,
  })
}

export function setAccessTokenFromResult(result: AuthResult) {
  const token = result.accessToken
  if (typeof token !== 'string' || token.trim() === '') {
    setClientAccessToken(null)
    throw new ApiError(
      'Authentication response did not include an access token.',
      0,
      'INVALID_RESPONSE',
      result,
    )
  }
  setClientAccessToken(token)
  return token
}
