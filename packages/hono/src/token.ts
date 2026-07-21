import type { Context } from 'hono'
import { TokenError } from '@ssojet/auth-core'
import { clientFor } from './middleware.js'
import { writeSessionCookie } from './cookies.js'

/**
 * Returns a valid access token for the current session, refreshing if needed.
 * On refresh, the rotated session is re-sealed and the session cookie is
 * rewritten on this response so the new tokens persist. Throws TokenError if
 * there is no authenticated session.
 */
export async function getAccessToken(c: Context): Promise<string> {
  const value = c.get('ssojet') ?? { user: null, isAuthenticated: false, session: null }
  if (!value.session) {
    throw new TokenError('No authenticated session; call getAccessToken only behind requiresAuth')
  }
  const client = clientFor(c)
  const { accessToken, session, changed } = await client.getAccessToken(value.session)
  if (changed) {
    const secure = client.config.appBaseUrl.startsWith('https:')
    writeSessionCookie(c, await client.sealSession(session), { secure, ttlSec: client.config.sessionTtlSec })
    // Keep the in-request context consistent for any later handler.
    c.set('ssojet', { user: session.user, isAuthenticated: true, session })
  }
  return accessToken
}
