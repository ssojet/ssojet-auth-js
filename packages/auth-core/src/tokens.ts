import { TokenError } from './errors.js'

export interface TokenSet {
  accessToken: string
  refreshToken?: string
  idToken?: string
  /** Absolute expiry, epoch seconds. */
  expiresAt: number
}

interface TokenEndpointResponse {
  access_token?: string
  refresh_token?: string
  id_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

/** Default lifetime when the IdP omits expires_in. Deliberately conservative. */
const FALLBACK_EXPIRES_IN_SEC = 3600

function basicAuth(clientId: string, clientSecret: string): string {
  // btoa is a Web Standard global, available on every target runtime.
  return `Basic ${btoa(`${clientId}:${clientSecret}`)}`
}

async function postToTokenEndpoint(
  tokenEndpoint: string,
  clientId: string,
  clientSecret: string,
  params: URLSearchParams,
): Promise<TokenSet> {
  let response: Response
  try {
    response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json',
        authorization: basicAuth(clientId, clientSecret),
      },
      body: params.toString(),
    })
  } catch (cause) {
    throw new TokenError(`Could not reach the token endpoint at ${tokenEndpoint}`, { cause })
  }

  let data: TokenEndpointResponse
  try {
    data = (await response.json()) as TokenEndpointResponse
  } catch (cause) {
    throw new TokenError(`Token endpoint returned a non-JSON response (HTTP ${response.status})`, { cause })
  }

  if (!response.ok || data.error) {
    const detail = data.error_description ? `: ${data.error_description}` : ''
    throw new TokenError(`Token request failed with "${data.error ?? response.status}"${detail}`)
  }

  if (!data.access_token) {
    throw new TokenError('Token endpoint response did not include an access_token')
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    idToken: data.id_token,
    expiresAt: Math.floor(Date.now() / 1000) + (data.expires_in ?? FALLBACK_EXPIRES_IN_SEC),
  }
}

export interface ExchangeCodeParams {
  tokenEndpoint: string
  clientId: string
  clientSecret: string
  code: string
  codeVerifier: string
  redirectUri: string
}

export function exchangeCode(p: ExchangeCodeParams): Promise<TokenSet> {
  return postToTokenEndpoint(p.tokenEndpoint, p.clientId, p.clientSecret, new URLSearchParams({
    grant_type: 'authorization_code',
    code: p.code,
    redirect_uri: p.redirectUri,
    code_verifier: p.codeVerifier,
    client_id: p.clientId,
  }))
}

/**
 * In-flight refreshes keyed by session. Without this, a page issuing several
 * parallel API calls on an expired token would stampede the token endpoint and
 * race to persist conflicting sessions.
 */
const inflight = new Map<string, Promise<TokenSet>>()

export function clearInflightRefreshes(): void {
  inflight.clear()
}

export interface RefreshParams {
  tokenEndpoint: string
  clientId: string
  clientSecret: string
  refreshToken: string
  /** Deduplication key. Concurrent refreshes for one session share a request. */
  sessionKey: string
}

export function refreshTokens(p: RefreshParams): Promise<TokenSet> {
  const existing = inflight.get(p.sessionKey)
  if (existing) return existing

  const pending = postToTokenEndpoint(p.tokenEndpoint, p.clientId, p.clientSecret, new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: p.refreshToken,
    client_id: p.clientId,
  }))
    .then((tokens) => ({
      ...tokens,
      // Rotation is optional; when the IdP returns no new token, keep the old one.
      refreshToken: tokens.refreshToken ?? p.refreshToken,
    }))
    .finally(() => {
      // Always clear, including on failure, so a retry is possible.
      inflight.delete(p.sessionKey)
    })

  inflight.set(p.sessionKey, pending)
  return pending
}
