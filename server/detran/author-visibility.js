const { checkWorkflowAccess } = require('./workflow/use-cases')

const AUTHOR_VIEW_PERMISSIONS = [
  'review:pages',
  'approve:pages',
  'manage:pages',
  'manage:system'
]

const WORKFLOW_AUTHOR_PERMISSIONS = ['review:pages', 'approve:pages']

function extractGlobalPermissions(user, resolvedAuth) {
  if (!user) return []
  if (Array.isArray(user.permissions)) {
    return user.permissions
  }
  if (typeof user.getGlobalPermissions === 'function') {
    try {
      const perms = user.getGlobalPermissions()
      if (Array.isArray(perms)) return perms
    } catch (err) {}
  }
  if (Array.isArray(user.groups) && resolvedAuth && resolvedAuth.groups) {
    const out = new Set()
    for (const grp of user.groups) {
      const gid = (grp && typeof grp === 'object') ? grp.id : grp
      const grpPerms = resolvedAuth.groups[gid] && resolvedAuth.groups[gid].permissions
      if (Array.isArray(grpPerms)) {
        grpPerms.forEach(p => out.add(p))
      }
    }
    return Array.from(out)
  }
  return []
}

function hasScopedWorkflowAuthorRules(user, resolvedAuth) {
  if (!user || !Array.isArray(user.groups) || !resolvedAuth || !resolvedAuth.groups) {
    return false
  }
  for (const grp of user.groups) {
    const gid = (grp && typeof grp === 'object') ? grp.id : grp
    const rules = resolvedAuth.groups[gid] && resolvedAuth.groups[gid].pageRules
    if (!Array.isArray(rules)) continue
    for (const rule of rules) {
      if (rule && Array.isArray(rule.roles) && rule.roles.some(r => WORKFLOW_AUTHOR_PERMISSIONS.includes(r))) {
        return true
      }
    }
  }
  return false
}

/**
 * Determine whether a user is allowed to view document/history authors.
 * Restricted exclusively to higher-level roles: reviewers, approvers,
 * page managers, and system administrators.
 *
 * @param {Object|null} user
 * @param {Object|null} [pageContext]
 * @param {Object|null} [authApi] - Optional Wiki.js auth object (defaults to global WIKI.auth)
 * @returns {boolean}
 */
function canViewAuthors(user, pageContext = null, authApi = null) {
  if (!user || user.id === undefined || user.id === null) {
    return false
  }
  const numericId = Number(user.id)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) {
    return false
  }
  if (numericId === 1) {
    return true
  }

  const resolvedAuth = authApi || (typeof global !== 'undefined' && global.WIKI && global.WIKI.auth) || null

  if (resolvedAuth && typeof resolvedAuth.checkAccess === 'function') {
    if (resolvedAuth.checkAccess(user, ['manage:system'], pageContext)) {
      return true
    }

    const hasPathContext = Boolean(pageContext && typeof pageContext.path === 'string')
    if (hasPathContext && !resolvedAuth.checkAccess(user, ['read:pages'], pageContext)) {
      return false
    }

    if (resolvedAuth.checkAccess(user, AUTHOR_VIEW_PERMISSIONS, pageContext)) {
      return true
    }

    if (hasPathContext && !hasScopedWorkflowAuthorRules(user, resolvedAuth)) {
      const globalPerms = extractGlobalPermissions(user, resolvedAuth)
      if (globalPerms.some(p => WORKFLOW_AUTHOR_PERMISSIONS.includes(p))) {
        return true
      }
    }

    return false
  }

  return Boolean(checkWorkflowAccess(user, AUTHOR_VIEW_PERMISSIONS, pageContext))
}

/**
 * Redact author/creator metadata from a page, history entry, or version object
 * when the current user does not have permission to view authors.
 * Preserves GraphQL non-null field types (0 or '' for IDs, '' for strings).
 *
 * @param {Object|Array|null} input
 * @param {boolean} canView
 * @returns {Object|Array|null}
 */
function redactAuthorFields(input, canView) {
  if (!input || canView) {
    return input
  }

  if (Array.isArray(input)) {
    return input.map(item => redactAuthorFields(item, false))
  }

  if (typeof input !== 'object') {
    return input
  }

  const clone = { ...input }

  if (Object.prototype.hasOwnProperty.call(clone, 'authorId')) {
    clone.authorId = typeof clone.authorId === 'string' ? '' : 0
  }
  if (Object.prototype.hasOwnProperty.call(clone, 'authorName')) {
    clone.authorName = ''
  }
  if (Object.prototype.hasOwnProperty.call(clone, 'authorEmail')) {
    clone.authorEmail = ''
  }
  if (Object.prototype.hasOwnProperty.call(clone, 'creatorId')) {
    clone.creatorId = typeof clone.creatorId === 'string' ? '' : 0
  }
  if (Object.prototype.hasOwnProperty.call(clone, 'creatorName')) {
    clone.creatorName = ''
  }
  if (Object.prototype.hasOwnProperty.call(clone, 'creatorEmail')) {
    clone.creatorEmail = ''
  }
  if (Array.isArray(clone.trail)) {
    clone.trail = clone.trail.map(item => redactAuthorFields(item, false))
  }

  return clone
}

module.exports = {
  AUTHOR_VIEW_PERMISSIONS,
  canViewAuthors,
  redactAuthorFields
}
