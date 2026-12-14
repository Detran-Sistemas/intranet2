const { checkWorkflowAccess } = require('./workflow/use-cases')

const AUTHOR_VIEW_PERMISSIONS = [
  'review:pages',
  'approve:pages',
  'manage:pages',
  'manage:system'
]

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
  if (!user || !user.id || Number(user.id) <= 0 || Number(user.id) === 2) {
    return false
  }
  if (Number(user.id) === 1) {
    return true
  }

  const resolvedAuth = authApi || (typeof global !== 'undefined' && global.WIKI && global.WIKI.auth) || null

  if (resolvedAuth && typeof resolvedAuth.checkAccess === 'function') {
    if (resolvedAuth.checkAccess(user, ['manage:pages', 'manage:system'], pageContext)) {
      return true
    }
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
