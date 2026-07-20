import { ConfigError } from './errors.js'

export interface SSOJetConfigInput {
  /** Tenant host, e.g. "acme.auth.ssojet.com". A protocol prefix is tolerated. */
  domain: string
  clientId: string
  clientSecret: string
  /** Public origin of this app, e.g. "https://myapp.com". */
  appBaseUrl: string
  /** Encryption keys. Decryption tries every key; encryption always uses the first. */
  sessionSecrets: string[]
  scope?: string
  /** Extra parameters appended to the authorization request (connection, organization, prompt...). */
  authorizationParams?: Record<string, string>
  clockToleranceSec?: number
  sessionTtlSec?: number
}

export interface SSOJetConfig extends Required<Omit<SSOJetConfigInput, 'authorizationParams'>> {
  authorizationParams: Record<string, string>
  /** Canonical issuer, always with a trailing slash. */
  issuer: string
}

const DEFAULT_SCOPE = 'openid profile email offline_access'
const DEFAULT_CLOCK_TOLERANCE_SEC = 60
const DEFAULT_SESSION_TTL_SEC = 60 * 60 * 24
const MIN_SECRET_LENGTH = 32

function require_(value: string | undefined, field: string): string {
  if (!value || value.trim() === '') {
    throw new ConfigError(`Missing required configuration: ${field}`)
  }
  return value.trim()
}

export function validateConfig(input: SSOJetConfigInput): SSOJetConfig {
  const domain = require_(input.domain, 'domain').replace(/^https?:\/\//, '').replace(/\/+$/, '')
  const appBaseUrl = require_(input.appBaseUrl, 'appBaseUrl').replace(/\/+$/, '')

  const secrets = input.sessionSecrets ?? []
  if (secrets.length === 0) {
    throw new ConfigError('At least one entry in sessionSecrets is required')
  }
  for (const s of secrets) {
    if (typeof s !== 'string' || s.length < MIN_SECRET_LENGTH) {
      throw new ConfigError(`Each session secret must be at least ${MIN_SECRET_LENGTH} characters`)
    }
  }

  return {
    domain,
    clientId: require_(input.clientId, 'clientId'),
    clientSecret: require_(input.clientSecret, 'clientSecret'),
    appBaseUrl,
    sessionSecrets: secrets,
    scope: input.scope ?? DEFAULT_SCOPE,
    authorizationParams: input.authorizationParams ?? {},
    clockToleranceSec: input.clockToleranceSec ?? DEFAULT_CLOCK_TOLERANCE_SEC,
    sessionTtlSec: input.sessionTtlSec ?? DEFAULT_SESSION_TTL_SEC,
    issuer: `https://${domain}/`,
  }
}
