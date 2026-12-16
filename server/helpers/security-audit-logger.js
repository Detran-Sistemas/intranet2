const { getOperationAST } = require('graphql')
const {
  extractClientIp,
  sanitizeAuditValue,
  extractUserTelemetryContext
} = require('./user-activity-logger')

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
 * Automatically enriches events with normalized user context for App Insights / Log Analytics.
 */
function logSecurityAuditEvent (payload = {}, sink = console.log) {
  try {
    const safePayload = payload && typeof payload === 'object' ? { ...payload } : {}
    const req = safePayload.req || null
    const user = safePayload.user || (req && req.user) || null
    delete safePayload.req
    delete safePayload.user

    const userCtx = extractUserTelemetryContext(user, req, safePayload)

    const entry = {
      timestamp: new Date().toISOString(),
      schemaVersion: '1.0',
      logType: 'SECURITY_AUDIT',
      event: 'SECURITY_AUDIT',
      ...userCtx,
      ...safePayload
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
          const userCtx = extractUserTelemetryContext(user, req)

          const record = {
            category: 'graphql',
            action: meta.operationType === 'mutation' ? 'mutate' : 'query',
            outcome,
            operationType: meta.operationType,
            operationName: meta.operationName,
            rootFields: meta.rootFields,
            ...userCtx,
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
      const userCtx = extractUserTelemetryContext(user, req)
      logSecurityAuditEvent({
        category,
        action: isAuthRoute ? 'auth' : (isUploadRoute ? 'upload' : 'blocked'),
        outcome,
        method: req.method,
        path: reqPath,
        statusCode: res.statusCode,
        ...userCtx,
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
