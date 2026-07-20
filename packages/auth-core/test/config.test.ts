import { describe, it, expect } from 'vitest'
import { validateConfig } from '../src/config.js'
import { ConfigError } from '../src/errors.js'

const valid = {
  domain: 'dns-mo.auth.ssojet.com',
  clientId: 'client-abc',
  clientSecret: 'secret-xyz',
  appBaseUrl: 'https://myapp.com',
  sessionSecrets: ['a-secret-that-is-at-least-32-chars!!'],
}

describe('validateConfig', () => {
  it('applies documented defaults', () => {
    const c = validateConfig(valid)
    expect(c.scope).toBe('openid profile email offline_access')
    expect(c.clockToleranceSec).toBe(60)
    expect(c.issuer).toBe('https://dns-mo.auth.ssojet.com/')
  })

  it('strips a protocol accidentally included in domain', () => {
    expect(validateConfig({ ...valid, domain: 'https://dns-mo.auth.ssojet.com' }).issuer)
      .toBe('https://dns-mo.auth.ssojet.com/')
  })

  it('removes a trailing slash from appBaseUrl', () => {
    expect(validateConfig({ ...valid, appBaseUrl: 'https://myapp.com/' }).appBaseUrl)
      .toBe('https://myapp.com')
  })

  it.each(['domain', 'clientId', 'clientSecret', 'appBaseUrl'] as const)(
    'rejects missing %s', (field) => {
      const bad = { ...valid, [field]: '' }
      expect(() => validateConfig(bad)).toThrow(ConfigError)
    },
  )

  it('rejects a session secret shorter than 32 characters', () => {
    expect(() => validateConfig({ ...valid, sessionSecrets: ['too-short'] }))
      .toThrow(/at least 32 characters/)
  })

  it('rejects an empty session secret list', () => {
    expect(() => validateConfig({ ...valid, sessionSecrets: [] })).toThrow(ConfigError)
  })
})
