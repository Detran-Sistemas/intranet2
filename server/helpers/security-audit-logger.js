const { getOperationAST } = require('graphql')

const SECRET_KEY_PATTERN = /password|pass|pwd|secret|token|jwt|apikey|authorization|cookie|dataurl|credential|privatekey|session/i
const CONTENT_KEY_PATTERN = /^(content|html|markdown|body|scriptCss|scriptJs|rawHtml)$/i

const SENSITIVE_GRAPHQL_PREFIXES = [
  'users',
  'groups',
  'authentication',
  'apiKeys',
  'system',
  'logging',
  'storage',
  'analytics',
  'mail',
  'contribute',
  'assets',
  'workflow.drafts',
  'workflow.draft',
  'workflow.config',
  'workflow.policies',
  'pages.history',
  'pages.version',
  'pages.conflictLatest'
]

const BLOCKED_ERROR_PATTERNS = /PermissionDenied|Unauthorized|Forbidden|FourEyes|UNAUTHENTICATED|FORBIDDEN|introspection/i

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
 * Recursively redact secrets and omit long document payloads for safe, LGPD-friendly audit logging.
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
 * Extract GraphQL operation type, name, root/sub-namespace fields, and variable keys from AST.
 */
function extractGraphQLOperationMeta (requestContext) {
  if (!requestContext || typeof requestContext !== 'object') {
    return {
      operationType: 'unknown',
      operationName: null,
      rootFields: [],
      variableKeys: []
    }
  }

  const req = requestContext.request || {}
  let operation = requestContext.operation
  if (!operation && requestContext.document) {
    try {
      operation = getOperationAST(requestContext.document, req.operationName)
    } catch {
      operation = null
    }
  }

  const operationType = (operation && operation.operation) || 'unknown'
  const operationName = requestContext.operationName || (operation && operation.name && operation.name.value) || req.operationName || null
  const variableKeys = req.variables && typeof req.variables === 'object' ? Object.keys(req.variables) : []

  const rootFields = []
  const selections = (operation && operation.selectionSet && operation.selectionSet.selections) || []
  for (const sel of selections) {
    if (!sel || sel.kind !== 'Field' || !sel.name) continue
    const topName = sel.name.value
    const subSelections = (sel.selectionSet && sel.selectionSet.selections) || []
    let addedSub = false
    for (const sub of subSelections) {
      if (sub && sub.kind === 'Field' && sub.name) {
        rootFields.push(`${topName}.${sub.name.value}`)
        addedSub = true
      }
    }
    if (!addedSub) {
      rootFields.push(topName)
    }
  }

  return {
    operationType,
    operationName,
    rootFields: Array.from(new Set(rootFields)),
    variableKeys
  }
}

/**
 * Inspect Wiki.js responseResult objects inside response.data to catch soft-returned errors (HTTP 200).
 */
function extractResponseResultErrors (data, depth = 0) {
  if (!data || typeof data !== 'object' || depth > 3) {
    return []
  }

  const found = []
  if (
    Object.prototype.hasOwnProperty.call(data, 'responseResult') &&
    data.responseResult &&
    typeof data.responseResult === 'object' &&
    data.responseResult.succeeded === false
  ) {
    found.push({
      slug: data.responseResult.slug || 'Error',
      errorCode: data.responseResult.errorCode || null,
      message: typeof data.responseResult.message === 'string' ?
        data.responseResult.message.slice(0, 200) :
        'Operation failed'
    })
  }

  for (const key of Object.keys(data)) {
    if (key === 'responseResult') continue
    const val = data[key]
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      found.push(...extractResponseResultErrors(val, depth + 1))
    }
  }

  return found
}

/**
 * Determine whether a GraphQL operation warrants an audit log entry.
 */
function shouldAuditGraphQLOperation ({ operationType, rootFields, outcome }) {
  if (outcome !== 'allowed') {
    return true
  }
  if (operationType === 'mutation' || operationType === 'subscription') {
    return true
  }
  return rootFields.some(field => (
    SENSITIVE_GRAPHQL_PREFIXES.some(prefix => field === prefix || field.startsWith(`${prefix}.`))
  ))
}

/**
 * Emit a single-line JSON audit record to stdout (fail-safe: never throws).
 */
function logSecurityAuditEvent (payload, sink = console.log) {
  try {
    const entry = {
      timestamp: new Date().toISOString(),
      event: 'SECURITY_AUDIT',
      ...payload
    }
    sink(JSON.stringify(entry))
  } catch {
    // Audit logging must never disrupt request handling
  }
}

/**
 * Apollo Server 2.x plugin that audits GraphQL mutations, sensitive queries,
 * introspection attempts, validation failures, and resolver-level denials.
 */
function createGraphQLAuditPlugin (options = {}) {
  const sink = typeof options.sink === 'function' ? options.sink : console.log

  return {
    requestDidStart () {
      const startedAt = Date.now()

      return {
        willSendResponse (requestContext) {
          const ctx = requestContext.context || {}
          const req = ctx.req || {}
          const res = ctx.res || {}

          if (res.locals && typeof res.locals === 'object') {
            res.locals.__gqlAudited = true
          }

          const meta = extractGraphQLOperationMeta(requestContext)
          const rawErrors = Array.isArray(requestContext.errors) ? requestContext.errors : []
          const responseErrors = (requestContext.response && Array.isArray(requestContext.response.errors)) ?
            requestContext.response.errors :
            []
          const softErrors = extractResponseResultErrors(requestContext.response && requestContext.response.data)

          const allErrors = [...rawErrors, ...responseErrors]
          const errorCodes = []
          const errorMessages = []

          for (const err of allErrors) {
            if (!err) continue
            const code = (err.extensions && err.extensions.code) || err.name || 'GRAPHQL_ERROR'
            if (!errorCodes.includes(code)) errorCodes.push(code)
            if (err.message && errorMessages.length < 3) {
              errorMessages.push(String(err.message).slice(0, 200))
            }
          }
          for (const sErr of softErrors) {
            if (sErr.slug && !errorCodes.includes(sErr.slug)) errorCodes.push(sErr.slug)
            if (sErr.message && errorMessages.length < 3) errorMessages.push(sErr.message)
          }

          let outcome = 'allowed'
          if (errorCodes.length > 0) {
            const combined = `${errorCodes.join(' ')} ${errorMessages.join(' ')}`
            const isBlocked = BLOCKED_ERROR_PATTERNS.test(combined) ||
              errorCodes.includes('GRAPHQL_VALIDATION_FAILED')
            outcome = isBlocked ? 'blocked' : 'error'
          }

          if (!shouldAuditGraphQLOperation({ ...meta, outcome })) {
            return
          }

          const user = req.user || ctx.user || null
          const userId = user && user.id ? Number(user.id) : null
          const userEmail = (user && user.email) || null

          const record = {
            category: 'graphql',
            outcome,
            operationType: meta.operationType,
            operationName: meta.operationName,
            rootFields: meta.rootFields,
            userId,
            userEmail,
            ip: extractClientIp(req),
            userAgent: (req.headers && req.headers['user-agent']) || null,
            durationMs: Date.now() - startedAt
          }

          if (meta.variableKeys.length > 0) {
            record.variableKeys = meta.variableKeys
            record.sanitizedVariables = sanitizeAuditValue(
              requestContext.request && requestContext.request.variables
            )
          }

          if (outcome !== 'allowed') {
            record.errorCodes = errorCodes
            record.errorMessages = errorMessages
            const rawQuery = (requestContext.source || (requestContext.request && requestContext.request.query) || '').trim()
            if (rawQuery) {
              record.querySnippet = rawQuery.replace(/\s+/g, ' ').slice(0, 300)
            }
          }

          logSecurityAuditEvent(record, sink)
        }
      }
    }
  }
}

/**
 * Express middleware that audits auth endpoints, upload attempts, and HTTP 401/403 responses.
 */
function securityAuditHttpMiddleware (options = {}) {
  const sink = typeof options.sink === 'function' ? options.sink : console.log

  return function (req, res, next) {
    const reqPath = req.path || req.originalUrl || ''
    if (reqPath.startsWith('/_assets') || reqPath === '/healthz') {
      return next()
    }

    const startedAt = Date.now()
    res.on('finish', () => {
      if (res.locals && res.locals.__gqlAudited && res.statusCode < 400) {
        return
      }

      const isAuthRoute = reqPath === '/login' ||
        reqPath.startsWith('/login/') ||
        reqPath === '/logout' ||
        reqPath.startsWith('/verify/') ||
        reqPath.startsWith('/login-reset/') ||
        reqPath === '/register'
      const isUploadRoute = reqPath === '/upload' || reqPath === '/u'
      const isSecurityStatus = res.statusCode === 401 || res.statusCode === 403 || res.statusCode === 429

      if (!isSecurityStatus && !isUploadRoute && !(isAuthRoute && req.method === 'POST')) {
        return
      }

      let category = 'http_security'
      if (isUploadRoute) {
        category = 'upload'
      } else if (isAuthRoute) {
        category = 'auth'
      }

      let outcome = 'allowed'
      if (isSecurityStatus) {
        outcome = 'blocked'
      } else if (res.statusCode >= 400) {
        outcome = 'error'
      }

      const user = req.user || null
      logSecurityAuditEvent({
        category,
        outcome,
        method: req.method,
        path: reqPath,
        statusCode: res.statusCode,
        userId: user && user.id ? Number(user.id) : null,
        userEmail: (user && user.email) || null,
        ip: extractClientIp(req),
        userAgent: (req.headers && req.headers['user-agent']) || null,
        durationMs: Date.now() - startedAt
      }, sink)
    })

    return next()
  }
}

module.exports = {
  extractClientIp,
  sanitizeAuditValue,
  extractGraphQLOperationMeta,
  extractResponseResultErrors,
  shouldAuditGraphQLOperation,
  logSecurityAuditEvent,
  createGraphQLAuditPlugin,
  securityAuditHttpMiddleware
}
