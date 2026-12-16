function sanitizeAccountTag (value) {
  const clean = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
  return clean || 'detran-mg'
}

export function resolveAppSection (pathname = '') {
  const p = String(pathname || (typeof window !== 'undefined' && window.location ? window.location.pathname : '/'))
  if (p === '/' || /\/home$/i.test(p)) return 'home'
  if (p.indexOf('/apps') === 0) return 'apps'
  if (p.indexOf('/comunicados') === 0) return 'comunicados'
  if (p.indexOf('/w') === 0 || p.indexOf('/workflow') === 0) return 'workflow'
  if (p.indexOf('/a') === 0) return 'admin'
  if (p.indexOf('/p') === 0) return 'profile'
  if (p.indexOf('/e') === 0) return 'editor'
  if (p.indexOf('/login') === 0) return 'auth'
  return 'wiki'
}

function getAppInsights () {
  if (typeof window === 'undefined') return null
  return window.appInsights || null
}

function buildUserProperties () {
  if (typeof window === 'undefined') return {}
  const u = window.siteTelemetryUser || null
  const props = {
    appSection: resolveAppSection(),
    theme: 'detran'
  }
  if (u && u.userId) {
    props.userId = String(u.userId)
    props.isAuthenticated = 'true'
    if (u.userRole) props.userRole = String(u.userRole)
    if (u.userSector) props.userSector = String(u.userSector)
    if (u.userJobTitle) props.userJobTitle = String(u.userJobTitle)
  } else {
    props.isAuthenticated = 'false'
    props.userRole = 'guest'
  }
  return props
}

export function syncTelemetryUserContext (user = null, extraProfile = {}) {
  if (typeof window === 'undefined') return null
  const current = window.siteTelemetryUser && typeof window.siteTelemetryUser === 'object' ?
    { ...window.siteTelemetryUser } :
    {}

  const userId = user && user.id && Number(user.id) > 0 && Number(user.id) !== 2 ?
    String(user.id) :
    (current.userId || null)

  if (!userId) {
    window.siteTelemetryUser = null
    const ai = getAppInsights()
    if (ai && typeof ai.clearAuthenticatedUserContext === 'function') {
      try { ai.clearAuthenticatedUserContext() } catch (e) {}
    }
    return null
  }

  const sector = extraProfile.department || extraProfile.sector || current.userSector || ''
  const jobTitle = extraProfile.jobTitle || current.userJobTitle || ''

  const merged = {
    userId,
    userRole: current.userRole || 'reader',
    userSector: sector,
    userJobTitle: jobTitle,
    accountId: sanitizeAccountTag(sector || 'detran-mg')
  }

  window.siteTelemetryUser = merged
  const ai = getAppInsights()
  if (ai && typeof ai.setAuthenticatedUserContext === 'function') {
    try {
      ai.setAuthenticatedUserContext(merged.userId, merged.accountId, true)
    } catch (e) {}
  }
  return merged
}

export function trackTelemetryEvent (name, properties = {}, measurements = {}) {
  const ai = getAppInsights()
  if (!ai || typeof ai.trackEvent !== 'function' || !name) return false
  try {
    ai.trackEvent(
      { name: String(name) },
      { ...buildUserProperties(), ...properties },
      measurements
    )
    return true
  } catch (e) {
    return false
  }
}

export function trackTelemetryPageView (name, uri = null, properties = {}) {
  const ai = getAppInsights()
  if (!ai || typeof ai.trackPageView !== 'function') return false
  try {
    const resolvedUri = uri || (typeof window !== 'undefined' ? (window.location.pathname + window.location.search) : '/')
    ai.trackPageView({
      name: String(name || document.title || 'Intranet Detran-MG'),
      uri: resolvedUri,
      properties: { ...buildUserProperties(), ...properties }
    })
    return true
  } catch (e) {
    return false
  }
}

export function trackTelemetryException (err, properties = {}, severityLevel = 3) {
  const ai = getAppInsights()
  if (!ai || typeof ai.trackException !== 'function') return false
  try {
    const exception = err instanceof Error ? err : new Error(String(err || 'Client error'))
    ai.trackException({
      exception,
      severityLevel,
      properties: { ...buildUserProperties(), ...properties }
    })
    return true
  } catch (e) {
    return false
  }
}
