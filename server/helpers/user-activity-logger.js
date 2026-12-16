const crypto = require('crypto')

const SECRET_KEY_PATTERN = /password|pass|pwd|secret|token|jwt|apikey|authorization|cookie|dataurl|credential|privatekey|session/i
const CONTENT_KEY_PATTERN = /^(content|html|markdown|body|scriptCss|scriptJs|rawHtml)$/i
const MAX_CACHE_ENTRIES = 1000
const CACHE_TTL_MS = 10 * 60 * 1000

const userTelemetryCache = new Map()

/**
 * Resolve best-effort client IP respecting reverse-proxy headers.
 */
function extractClientIp (req) {
  if (!req || typeof req !== 'object') return null
  const forwarded = req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim()
  }
  return req.ip || (req.connection && req.connection.remoteAddress) || (req.socket && req.socket.remoteAddress) || null
}

/**
 * Recursively redact secrets and omit long document payloads for safe, LGPD-friendly logging.
 */
function sanitizeAuditValue (value, key = '', depth = 0) {
  if (key && SECRET_KEY_PATTERN.test(key)) {
    return '[REDACTED]'
  }
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    if (key && CONTENT_KEY_PATTERN.test(key) && value.length > 60) {
      return '[OMITTED_CONTENT]'
    }
    if (/^data:[^;]+;base64,/i.test(value)) {
      return '[REDACTED]'
    }
    if (value.length > 256) {
      return `${value.slice(0, 256)}...[TRUNCATED]`
    }
    return value
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value
  }
  if (depth >= 3) {
    return '[MAX_DEPTH]'
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map(item => sanitizeAuditValue(item, '', depth + 1))
  }
  if (typeof value === 'object') {
    const out = {}
    const keys = Object.keys(value).slice(0, 30)
    for (const k of keys) {
      out[k] = sanitizeAuditValue(value[k], k, depth + 1)
    }
    return out
  }
  return String(value)
}

/**
 * Lightweight User-Agent classification for device/browser telemetry charts.
 */
function parseUserAgentSummary (userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent.trim() : ''
  if (!ua) {
    return { deviceType: 'unknown', browser: 'Unknown' }
  }

  let deviceType = 'desktop'
  if (/bot|crawler|spider|curl|wget|headless|health|monitor|scanner|python-requests/i.test(ua)) {
    deviceType = 'bot'
  } else if (/ipad|tablet|playbook|silk/i.test(ua) || (/android/i.test(ua) && !/mobile/i.test(ua))) {
    deviceType = 'tablet'
  } else if (/mobi|iphone|ipod|android.*mobile|windows phone/i.test(ua)) {
    deviceType = 'mobile'
  }

  let browser = 'Other'
  if (/edg\/|edge\//i.test(ua)) {
    browser = 'Edge'
  } else if (/opr\/|opera/i.test(ua)) {
    browser = 'Opera'
  } else if (/chrome|crios/i.test(ua) && !/edg/i.test(ua)) {
    browser = 'Chrome'
  } else if (/firefox|fxios/i.test(ua)) {
    browser = 'Firefox'
  } else if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) {
    browser = 'Safari'
  } else if (/trident|msie/i.test(ua)) {
    browser = 'IE'
  }

  return { deviceType, browser }
}

/**
 * Resolve highest-privilege functional role for user segmentation charts.
 */
function resolveUserRole (user) {
  if (!user || typeof user !== 'object') {
    return 'anonymous'
  }
  if (user.api) {
    return 'api'
  }
  const numericId = Number(user.id)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) {
    return 'guest'
  }
  if (numericId === 1) {
    return 'admin'
  }

  let perms = []
  if (Array.isArray(user.permissions)) {
    perms = user.permissions
  } else if (typeof user.getGlobalPermissions === 'function') {
    try {
      const resolved = user.getGlobalPermissions()
      if (Array.isArray(resolved)) perms = resolved
    } catch {
      perms = []
    }
  }

  if (perms.includes('manage:system')) return 'admin'
  if (perms.includes('approve:pages')) return 'approver'
  if (perms.includes('review:pages')) return 'reviewer'
  if (perms.includes('publish:comunicados')) return 'publisher'
  if (perms.includes('write:pages') || perms.includes('write:drafts')) return 'editor'
  return 'reader'
}

/**
 * Resolve or generate a request correlation ID.
 */
function resolveRequestId (req) {
  if (req && typeof req === 'object') {
    if (typeof req.requestId === 'string' && req.requestId.trim()) {
      return req.requestId.trim()
    }
    const headers = req.headers || {}
    const incoming = headers['x-request-id'] || headers['x-ms-request-id']
    if (typeof incoming === 'string' && incoming.trim()) {
      return incoming.trim().slice(0, 64)
    }
    if (typeof headers.traceparent === 'string') {
      const parts = headers.traceparent.split('-')
      if (parts[1] && parts[1].length >= 8) {
        return parts[1].slice(0, 32)
      }
    }
  }
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return crypto.randomBytes(12).toString('hex')
}

/**
 * Derive a non-reversible session fingerprint for session-level aggregation without leaking secrets.
 */
function deriveSessionFingerprint (req) {
  if (!req || typeof req !== 'object') return null
  const cookies = req.cookies || {}
  const headers = req.headers || {}
  const seed = req.sessionID ||
    cookies.jwt ||
    headers.authorization ||
    (extractClientIp(req) ? `${extractClientIp(req)}|${headers['user-agent'] || ''}` : '')
  if (!seed) return null
  return crypto.createHash('sha256').update(String(seed)).digest('hex').slice(0, 16)
}

/**
 * Store user sector/jobTitle metadata in short-lived memory cache.
 */
function setCachedUserTelemetry (userId, meta = {}) {
  const numericId = Number(userId)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) return
  if (userTelemetryCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = userTelemetryCache.keys().next().value
    if (firstKey !== undefined) {
      userTelemetryCache.delete(firstKey)
    }
  }
  userTelemetryCache.set(numericId, {
    userSector: meta.userSector ? String(meta.userSector).trim().slice(0, 160) : null,
    userJobTitle: meta.userJobTitle ? String(meta.userJobTitle).trim().slice(0, 160) : null,
    expiresAt: Date.now() + CACHE_TTL_MS
  })
}

/**
 * Invalidate cached user sector/jobTitle when profile changes.
 */
function invalidateUserTelemetryCache (userId) {
  const numericId = Number(userId)
  if (Number.isFinite(numericId) && numericId > 0) {
    userTelemetryCache.delete(numericId)
  }
}

/**
 * Return cached sector/jobTitle if unexpired.
 */
function getCachedUserTelemetry (userId) {
  const numericId = Number(userId)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) {
    return null
  }
  const hit = userTelemetryCache.get(numericId)
  if (!hit) return null
  if (hit.expiresAt <= Date.now()) {
    userTelemetryCache.delete(numericId)
    return null
  }
  return hit
}

/**
 * Lazily load and cache user's department/sector and jobTitle from DB without throwing.
 */
async function primeUserTelemetryCache (user) {
  if (!user || typeof user !== 'object') return null
  const numericId = Number(user.id)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) return null

  const existing = getCachedUserTelemetry(numericId)
  if (existing) {
    return existing
  }

  let userSector = (user.department || user.location || '').trim() || null
  let userJobTitle = (user.jobTitle || '').trim() || null

  try {
    const DetranUserProfile = require('../models/detranUserProfile')
    const ext = await DetranUserProfile.query()
      .select('department', 'jobTitle')
      .where('userId', numericId)
      .first()
    if (ext) {
      if (ext.department && String(ext.department).trim()) {
        userSector = String(ext.department).trim()
      }
      if (ext.jobTitle && String(ext.jobTitle).trim()) {
        userJobTitle = String(ext.jobTitle).trim()
      }
    }
  } catch {
    // Ignore when DB/table is unavailable (e.g. isolated unit tests)
  }

  try {
    if ((!userSector || !userJobTitle) && global.WIKI && global.WIKI.models && global.WIKI.models.users) {
      const dbUser = await global.WIKI.models.users.query()
        .select('location', 'jobTitle')
        .findById(numericId)
      if (dbUser) {
        if (!userSector && dbUser.location && String(dbUser.location).trim()) {
          userSector = String(dbUser.location).trim()
        }
        if (!userJobTitle && dbUser.jobTitle && String(dbUser.jobTitle).trim()) {
          userJobTitle = String(dbUser.jobTitle).trim()
        }
      }
    }
  } catch {
    // Ignore DB fallback errors
  }

  setCachedUserTelemetry(numericId, { userSector, userJobTitle })
  return getCachedUserTelemetry(numericId)
}

/**
 * Extract unified user, role, sector, session, and device telemetry context.
 */
function extractUserTelemetryContext (user = null, req = null, fallback = {}) {
  const effectiveUser = user || (req && req.user) || null
  const rawId = (effectiveUser && effectiveUser.id !== undefined && effectiveUser.id !== null) ?
    effectiveUser.id :
    (fallback.userId !== undefined ? fallback.userId : fallback.actorId)
  const numericId = rawId !== undefined && rawId !== null && rawId !== '' ? Number(rawId) : null
  const userId = Number.isFinite(numericId) ? numericId : null

  const isGuest = userId === null || userId <= 0 || userId === 2
  const isAuthenticated = !isGuest
  const userType = (effectiveUser && effectiveUser.api) ?
    'api' :
    (userId === 2 ? 'guest' : (isAuthenticated ? 'authenticated' : 'anonymous'))

  const cached = isAuthenticated ? getCachedUserTelemetry(userId) : null
  const rawSector = (effectiveUser && (effectiveUser.department || effectiveUser.location)) ||
    (cached && cached.userSector) ||
    fallback.userSector ||
    null
  const rawJobTitle = (effectiveUser && effectiveUser.jobTitle) ||
    (cached && cached.userJobTitle) ||
    fallback.userJobTitle ||
    null

  const userAgent = (req && req.headers && req.headers['user-agent']) || fallback.userAgent || null
  const { deviceType, browser } = parseUserAgentSummary(userAgent)

  return {
    userId,
    userName: (effectiveUser && effectiveUser.name) || fallback.userName || null,
    userEmail: (effectiveUser && effectiveUser.email) || fallback.userEmail || fallback.actorEmail || null,
    userType,
    userRole: effectiveUser ? resolveUserRole(effectiveUser) : (isGuest ? 'guest' : 'anonymous'),
    userSector: rawSector ? String(rawSector).trim().slice(0, 160) : null,
    userJobTitle: rawJobTitle ? String(rawJobTitle).trim().slice(0, 160) : null,
    isAuthenticated,
    sessionId: fallback.sessionId || deriveSessionFingerprint(req),
    requestId: fallback.requestId || (req ? resolveRequestId(req) : null),
    ip: fallback.ip !== undefined ? fallback.ip : extractClientIp(req),
    userAgent,
    deviceType,
    browser
  }
}

/**
 * Build minimal, safe user context for client-side Azure Application Insights initialization.
 * Follows LGPD data minimization: omits direct PII (name/email) and uses pseudonymous userId + institutional role/sector.
 */
function buildFrontendTelemetryUser (user) {
  if (!user || typeof user !== 'object') return null
  const numericId = Number(user.id)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) {
    return null
  }
  const ctx = extractUserTelemetryContext(user, null)
  const rawAccount = ctx.userSector || 'detran-mg'
  // App Insights SDK disallows spaces and [,;=|] in authenticatedUserId / accountId
  const safeAccountId = String(rawAccount)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'detran-mg'

  return {
    userId: String(numericId),
    userRole: ctx.userRole,
    userSector: ctx.userSector || '',
    userJobTitle: ctx.userJobTitle || '',
    accountId: safeAccountId
  }
}

/**
 * Redact accidental CPF and email patterns from free-text telemetry fields (e.g., search queries).
 */
function redactPiiFromText (rawText) {
  if (typeof rawText !== 'string' || !rawText) return ''
  return rawText
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF_REDACTED]')
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]')
}

/**
 * Emit a structured single-line JSON user activity record to stdout (App Insights / Log Analytics ready).
 */
function logUserActivity (payload = {}, sink = console.log) {
  try {
    const req = payload.req || null
    const user = payload.user || (req && req.user) || null
    const userCtx = extractUserTelemetryContext(user, req, payload)

    const entry = {
      timestamp: new Date().toISOString(),
      schemaVersion: '1.0',
      logType: payload.logType || 'USER_ACTIVITY',
      event: payload.event || 'USER_ACTION',
      category: payload.category || 'general',
      action: payload.action || 'view',
      outcome: payload.outcome || 'success',
      ...userCtx,
      method: payload.method || (req && req.method) || null,
      path: payload.path || (req && (req.path || req.originalUrl)) || null,
      route: payload.route || null,
      locale: payload.locale || null,
      statusCode: payload.statusCode !== undefined ? payload.statusCode : null,
      durationMs: payload.durationMs !== undefined ? payload.durationMs : null,
      target: payload.target || null
    }

    if (payload.details && typeof payload.details === 'object') {
      entry.details = sanitizeAuditValue(payload.details)
    }

    sink(JSON.stringify(entry))
  } catch {
    // Telemetry must never disrupt request handling
  }
}

/**
 * Emit a structured single-line JSON diagnostic/error event for fast troubleshooting in App Insights.
 */
function logDiagnosticError (err, context = {}, sink = console.error) {
  try {
    const req = context.req || null
    const user = context.user || (req && req.user) || null
    const userCtx = extractUserTelemetryContext(user, req, context)

    let errorName = 'Error'
    let errorCode = null
    let errorMessage = 'Unknown error'
    let stackSummary = null

    if (err instanceof Error) {
      errorName = err.name || 'Error'
      errorCode = err.code || err.status || err.statusCode || null
      errorMessage = String(err.message || 'Unknown error').slice(0, 300)
      if (typeof err.stack === 'string') {
        stackSummary = err.stack
          .split('\n')
          .slice(0, 6)
          .map(line => line.trim())
          .join(' | ')
          .slice(0, 600)
      }
    } else if (err && typeof err === 'object') {
      errorName = err.name || 'ErrorObject'
      errorCode = err.code || err.status || err.statusCode || null
      errorMessage = String(err.message || JSON.stringify(sanitizeAuditValue(err))).slice(0, 300)
    } else if (err !== undefined && err !== null) {
      errorMessage = String(err).slice(0, 300)
    }

    const entry = {
      timestamp: new Date().toISOString(),
      schemaVersion: '1.0',
      logType: 'APP_DIAGNOSTIC',
      event: context.event || 'APP_ERROR',
      category: context.category || 'diagnostic',
      action: context.action || 'error',
      outcome: 'error',
      severity: context.severity || 'error',
      ...userCtx,
      method: context.method || (req && req.method) || null,
      path: context.path || (req && (req.path || req.originalUrl)) || null,
      statusCode: context.statusCode !== undefined ? context.statusCode : (errorCode && Number.isInteger(Number(errorCode)) ? Number(errorCode) : null),
      target: context.target || null,
      errorName,
      errorCode,
      errorMessage,
      stackSummary
    }

    if (context.details && typeof context.details === 'object') {
      entry.details = sanitizeAuditValue(context.details)
    }

    sink(JSON.stringify(entry))
  } catch {
    // Diagnostic logging must never throw
  }
}

/**
 * Express middleware that attaches a correlation requestId and sets X-Request-Id header.
 */
function requestCorrelationMiddleware () {
  return function (req, res, next) {
    try {
      const reqId = resolveRequestId(req)
      req.requestId = reqId
      if (res && typeof res.setHeader === 'function') {
        res.setHeader('X-Request-Id', reqId)
      }
    } catch {
      // Non-blocking
    }
    return next()
  }
}

module.exports = {
  extractClientIp,
  sanitizeAuditValue,
  parseUserAgentSummary,
  resolveUserRole,
  resolveRequestId,
  deriveSessionFingerprint,
  setCachedUserTelemetry,
  invalidateUserTelemetryCache,
  getCachedUserTelemetry,
  primeUserTelemetryCache,
  extractUserTelemetryContext,
  buildFrontendTelemetryUser,
  redactPiiFromText,
  logUserActivity,
  logDiagnosticError,
  requestCorrelationMiddleware
}
