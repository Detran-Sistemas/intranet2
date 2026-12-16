const {
  parseUserAgentSummary,
  resolveUserRole,
  resolveRequestId,
  deriveSessionFingerprint,
  setCachedUserTelemetry,
  invalidateUserTelemetryCache,
  extractUserTelemetryContext,
  buildFrontendTelemetryUser,
  redactPiiFromText,
  logUserActivity,
  logDiagnosticError,
  requestCorrelationMiddleware
} = require('../../../helpers/user-activity-logger')
const { logSecurityAuditEvent } = require('../../../helpers/security-audit-logger')
const {
  resolveAppSection,
  syncTelemetryUserContext,
  trackTelemetryEvent,
  trackTelemetryPageView,
  trackTelemetryException
} = require('../../../../client/helpers/telemetry')

describe('User-Focused Telemetry & App Insights Integration', () => {
  afterEach(() => {
    invalidateUserTelemetryCache(42)
    invalidateUserTelemetryCache(55)
    delete global.window
    delete global.document
  })

  test('parseUserAgentSummary classifies browsers and device types accurately', () => {
    expect(parseUserAgentSummary('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0')).toEqual({
      deviceType: 'desktop',
      browser: 'Edge'
    })
    expect(parseUserAgentSummary('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')).toEqual({
      deviceType: 'mobile',
      browser: 'Safari'
    })
    expect(parseUserAgentSummary('Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) Firefox/118.0')).toEqual({
      deviceType: 'tablet',
      browser: 'Firefox'
    })
    expect(parseUserAgentSummary('curl/8.4.0')).toEqual({
      deviceType: 'bot',
      browser: 'Other'
    })
  })

  test('resolveUserRole maps Wiki/Detran permissions cleanly', () => {
    expect(resolveUserRole(null)).toBe('anonymous')
    expect(resolveUserRole({ id: 2 })).toBe('guest')
    expect(resolveUserRole({ id: 1 })).toBe('admin')
    expect(resolveUserRole({ id: 10, permissions: ['manage:system'] })).toBe('admin')
    expect(resolveUserRole({ id: 11, permissions: ['approve:pages', 'review:pages'] })).toBe('approver')
    expect(resolveUserRole({ id: 12, permissions: ['review:pages'] })).toBe('reviewer')
    expect(resolveUserRole({ id: 13, permissions: ['publish:comunicados'] })).toBe('publisher')
    expect(resolveUserRole({ id: 14, permissions: ['write:drafts'] })).toBe('editor')
    expect(resolveUserRole({ id: 15, permissions: ['read:pages'] })).toBe('reader')
  })

  test('deriveSessionFingerprint generates consistent hash without exposing raw JWT', () => {
    const req = {
      cookies: { jwt: 'secret.jwt.token.value' },
      headers: { 'user-agent': 'Chrome/120' },
      ip: '10.0.0.5'
    }
    const fp1 = deriveSessionFingerprint(req)
    const fp2 = deriveSessionFingerprint(req)

    expect(fp1).toHaveLength(16)
    expect(fp1).toBe(fp2)
    expect(fp1).not.toContain('secret')
    expect(fp1).not.toContain('jwt')
  })

  test('extractUserTelemetryContext enriches logs with cached sector, role, IP, and requestId', () => {
    setCachedUserTelemetry(42, {
      userSector: 'Diretoria de Tecnologia (DTI)',
      userJobTitle: 'Analista de Sistemas'
    })

    const req = {
      method: 'GET',
      path: '/pt-br/normativos/portaria-01',
      ip: '10.1.2.3',
      headers: {
        'x-forwarded-for': '200.150.10.20, 10.0.0.1',
        'x-request-id': 'req-detran-123',
        'user-agent': 'Mozilla/5.0 Chrome/120.0.0.0 Edg/120.0.0.0'
      },
      cookies: { jwt: 'tok-abc' },
      user: {
        id: 42,
        name: 'Maria Clara',
        email: 'maria@detran.mg.gov.br',
        permissions: ['write:drafts']
      }
    }

    const ctx = extractUserTelemetryContext(req.user, req)
    expect(ctx.userId).toBe(42)
    expect(ctx.userName).toBe('Maria Clara')
    expect(ctx.userEmail).toBe('maria@detran.mg.gov.br')
    expect(ctx.userRole).toBe('editor')
    expect(ctx.userSector).toBe('Diretoria de Tecnologia (DTI)')
    expect(ctx.userJobTitle).toBe('Analista de Sistemas')
    expect(ctx.isAuthenticated).toBe(true)
    expect(ctx.ip).toBe('200.150.10.20')
    expect(ctx.requestId).toBe('req-detran-123')
    expect(ctx.deviceType).toBe('desktop')
    expect(ctx.browser).toBe('Edge')
    expect(ctx.sessionId).toHaveLength(16)
  })

  test('buildFrontendTelemetryUser sanitizes accountId for App Insights SDK and hides guests', () => {
    expect(buildFrontendTelemetryUser(null)).toBeNull()
    expect(buildFrontendTelemetryUser({ id: 2, name: 'Guest' })).toBeNull()

    setCachedUserTelemetry(55, { userSector: 'Coordenação de Inovação / TI', userJobTitle: 'Gestora' })
    const frontendUser = buildFrontendTelemetryUser({
      id: 55,
      name: 'Carla',
      email: 'carla@detran.mg.gov.br',
      permissions: ['publish:comunicados']
    })

    expect(frontendUser).toEqual({
      userId: '55',
      userRole: 'publisher',
      userSector: 'Coordenação de Inovação / TI',
      userJobTitle: 'Gestora',
      accountId: 'Coordenacao-de-Inovacao-TI'
    })
    expect(frontendUser.userEmail).toBeUndefined()
    expect(frontendUser.userName).toBeUndefined()
    expect(redactPiiFromText('buscar 123.456.789-00 e fulano@detran.mg.gov.br')).toBe('buscar [CPF_REDACTED] e [EMAIL_REDACTED]')
  })

  test('logUserActivity emits unified App Insights JSON and redacts sensitive fields', () => {
    const entries = []
    logUserActivity({
      event: 'SEARCH_EXECUTED',
      category: 'search',
      action: 'search',
      outcome: 'success',
      durationMs: 28,
      target: 'pages.search',
      user: { id: 42, name: 'João', email: 'joao@detran.mg.gov.br', permissions: ['read:pages'] },
      details: {
        query: 'habilitação',
        visibleHits: 5,
        token: 'super-secret-jwt'
      }
    }, line => entries.push(JSON.parse(line)))

    expect(entries).toHaveLength(1)
    expect(entries[0].schemaVersion).toBe('1.0')
    expect(entries[0].logType).toBe('USER_ACTIVITY')
    expect(entries[0].event).toBe('SEARCH_EXECUTED')
    expect(entries[0].userId).toBe(42)
    expect(entries[0].userRole).toBe('reader')
    expect(entries[0].durationMs).toBe(28)
    expect(entries[0].details.query).toBe('habilitação')
    expect(entries[0].details.token).toBe('[REDACTED]')
  })

  test('logDiagnosticError captures error name, message, stackSummary, and user correlation', () => {
    const entries = []
    const boom = new Error('Falha ao conectar no catálogo')
    boom.code = 'ETIMEDOUT'

    logDiagnosticError(boom, {
      event: 'HTTP_SERVER_ERROR',
      statusCode: 500,
      path: '/apps',
      user: { id: 42, email: 'maria@detran.mg.gov.br' }
    }, line => entries.push(JSON.parse(line)))

    expect(entries).toHaveLength(1)
    expect(entries[0].logType).toBe('APP_DIAGNOSTIC')
    expect(entries[0].event).toBe('HTTP_SERVER_ERROR')
    expect(entries[0].outcome).toBe('error')
    expect(entries[0].statusCode).toBe(500)
    expect(entries[0].errorCode).toBe('ETIMEDOUT')
    expect(entries[0].errorMessage).toContain('Falha ao conectar')
    expect(entries[0].stackSummary).toBeTruthy()
    expect(entries[0].userId).toBe(42)
  })

  test('logSecurityAuditEvent normalizes actorId/actorEmail into top-level userId/userEmail and userSector', () => {
    setCachedUserTelemetry(42, { userSector: 'Ascom', userJobTitle: 'Comunicadora' })
    const entries = []

    logSecurityAuditEvent({
      event: 'ANNOUNCEMENT_CREATED',
      actorId: 42,
      actorEmail: 'ascom@detran.mg.gov.br',
      target: 'announcement:7',
      outcome: 'success'
    }, line => entries.push(JSON.parse(line)))

    expect(entries).toHaveLength(1)
    expect(entries[0].logType).toBe('SECURITY_AUDIT')
    expect(entries[0].event).toBe('ANNOUNCEMENT_CREATED')
    expect(entries[0].userId).toBe(42)
    expect(entries[0].userEmail).toBe('ascom@detran.mg.gov.br')
    expect(entries[0].userSector).toBe('Ascom')
  })

  test('requestCorrelationMiddleware attaches req.requestId and X-Request-Id header', () => {
    const mw = requestCorrelationMiddleware()
    const headers = {}
    const req = { headers: {} }
    const res = {
      setHeader: (k, v) => { headers[k] = v }
    }
    let called = false
    mw(req, res, () => { called = true })

    expect(called).toBe(true)
    expect(req.requestId).toBeTruthy()
    expect(headers['X-Request-Id']).toBe(req.requestId)
    expect(resolveRequestId({ headers: { traceparent: '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01' } }))
      .toBe('4bf92f3577b34da6a3ce929d0e0e4736')
  })

  test('client telemetry helper syncs Azure App Insights context and tracks events/exceptions safely', () => {
    const calls = {
      authCtx: [],
      events: [],
      pageViews: [],
      exceptions: []
    }
    global.document = { title: 'Intranet Detran-MG' }
    global.window = {
      location: { pathname: '/pt-br/home', search: '' },
      siteTelemetryUser: { userRole: 'editor' },
      appInsights: {
        setAuthenticatedUserContext: (...args) => calls.authCtx.push(args),
        clearAuthenticatedUserContext: () => calls.authCtx.push(['CLEARED']),
        trackEvent: (...args) => calls.events.push(args),
        trackPageView: (...args) => calls.pageViews.push(args),
        trackException: (...args) => calls.exceptions.push(args)
      }
    }

    expect(resolveAppSection('/pt-br/home')).toBe('home')
    expect(resolveAppSection('/apps')).toBe('apps')
    expect(resolveAppSection('/comunicados')).toBe('comunicados')
    expect(resolveAppSection('/w')).toBe('workflow')

    syncTelemetryUserContext(
      { id: 42, name: 'Ana', email: 'ana@detran.mg.gov.br' },
      { department: 'Diretoria de Habilitação', jobTitle: 'Coordenadora' }
    )

    expect(calls.authCtx[0]).toEqual(['42', 'Diretoria-de-Habilitacao', true])
    expect(trackTelemetryEvent('AppCardClicked', { appSlug: 'sei' })).toBe(true)
    expect(calls.events[0][0]).toEqual({ name: 'AppCardClicked' })
    expect(calls.events[0][1].userSector).toBe('Diretoria de Habilitação')
    expect(calls.events[0][1].appSlug).toBe('sei')

    expect(trackTelemetryPageView('Admin Panel', '/a/apps')).toBe(true)
    expect(calls.pageViews[0][0].name).toBe('Admin Panel')

    expect(trackTelemetryException(new Error('UI crash'), { component: 'AdminApps' })).toBe(true)
    expect(calls.exceptions[0][0].properties.userId).toBe('42')
    expect(calls.exceptions[0][0].properties.component).toBe('AdminApps')
  })
})
