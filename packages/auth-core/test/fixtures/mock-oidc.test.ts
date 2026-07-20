import { describe, it, expect, afterEach } from 'vitest'
import { createMockOidc, MOCK_ISSUER } from './mock-oidc.js'
import { jwtVerify, createLocalJWKSet } from 'jose'

let restore: (() => void) | undefined
afterEach(() => { restore?.(); restore = undefined })

describe('mock oidc fixture', () => {
  it('serves discovery without end_session by default', async () => {
    const mock = await createMockOidc()
    restore = mock.install()
    const doc = await (await fetch(`${MOCK_ISSUER}.well-known/openid-configuration`)).json()
    expect(doc.issuer).toBe(MOCK_ISSUER)
    expect(doc.end_session_endpoint).toBeUndefined()
  })

  it('advertises end_session when enabled', async () => {
    const mock = await createMockOidc()
    mock.supportsEndSession = true
    restore = mock.install()
    const doc = await (await fetch(`${MOCK_ISSUER}.well-known/openid-configuration`)).json()
    expect(doc.end_session_endpoint).toBe(`${MOCK_ISSUER}oidc/logout`)
  })

  it('issues ID tokens verifiable against its own JWKS', async () => {
    const mock = await createMockOidc()
    restore = mock.install()
    const token = await mock.issueIdToken()
    const jwks = await (await fetch(`${MOCK_ISSUER}.well-known/jwks.json`)).json()
    const { payload } = await jwtVerify(token, createLocalJWKSet(jwks), {
      issuer: MOCK_ISSUER, audience: 'client-abc',
    })
    expect(payload.sub).toBe('user-1')
  })

  it('restores the original fetch', async () => {
    const mock = await createMockOidc()
    const before = globalThis.fetch
    const undo = mock.install()
    expect(globalThis.fetch).not.toBe(before)
    undo()
    expect(globalThis.fetch).toBe(before)
  })
})
