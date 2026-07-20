import { DiscoveryError } from './errors.js'

export interface OidcMetadata {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
  userinfo_endpoint?: string
  /** Absent on SSOJet today. Presence is checked at runtime, never assumed. */
  end_session_endpoint?: string
  revocation_endpoint?: string
  introspection_endpoint?: string
  code_challenge_methods_supported?: string[]
  grant_types_supported?: string[]
  scopes_supported?: string[]
  token_endpoint_auth_methods_supported?: string[]
  id_token_signing_alg_values_supported?: string[]
}

const REQUIRED_FIELDS = ['issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri'] as const

/**
 * Per-isolate cache. Workers isolates are short-lived, so an unbounded
 * in-memory map keyed by domain is appropriate and self-limiting.
 * Holds promises, not values, so concurrent cold calls share one request.
 */
const cache = new Map<string, Promise<OidcMetadata>>()

export function clearDiscoveryCache(): void {
  cache.clear()
}

export function discover(domain: string): Promise<OidcMetadata> {
  const cached = cache.get(domain)
  if (cached) return cached

  const pending = fetchMetadata(domain).catch((err) => {
    // Never cache a failure: a transient 500 must not wedge this isolate.
    cache.delete(domain)
    throw err
  })

  cache.set(domain, pending)
  return pending
}

async function fetchMetadata(domain: string): Promise<OidcMetadata> {
  const url = `https://${domain}/.well-known/openid-configuration`

  let response: Response
  try {
    response = await fetch(url, { headers: { accept: 'application/json' } })
  } catch (cause) {
    throw new DiscoveryError(`Could not reach the discovery document at ${url}`, { cause })
  }

  if (!response.ok) {
    throw new DiscoveryError(`Discovery request to ${url} failed with HTTP ${response.status}`)
  }

  let meta: OidcMetadata
  try {
    meta = (await response.json()) as OidcMetadata
  } catch (cause) {
    throw new DiscoveryError(`Discovery document at ${url} was not valid JSON`, { cause })
  }

  for (const field of REQUIRED_FIELDS) {
    if (typeof meta[field] !== 'string' || meta[field] === '') {
      throw new DiscoveryError(`Discovery document at ${url} is missing required field "${field}"`)
    }
  }

  // OIDC Discovery §4.3: the returned issuer must match the one requested.
  const expectedIssuer = `https://${domain}/`
  if (meta.issuer !== expectedIssuer) {
    throw new DiscoveryError(`Discovery issuer "${meta.issuer}" does not match expected "${expectedIssuer}"`)
  }

  return meta
}
