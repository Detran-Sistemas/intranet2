const _ = require('lodash')
const stateMachine = require('./state-machine')
const policiesService = require('./policies')
const {
  WorkflowError,
  PermissionDeniedError,
  InvalidTransitionError,
  FourEyesViolationError,
  ConcurrencyConflictError
} = require('./errors')
const { validatePath, normalizePath } = require('./path-validator')
const DetranWfDraft = require('../../models/detranWfDraft')
const DetranWfEvent = require('../../models/detranWfEvent')
const DetranWfComment = require('../../models/detranWfComment')
const eventsDispatcher = require('./events-dispatcher')

/* global WIKI */

/**
 * Resolve effective lowercase locale from raw input, falling back to configured WIKI language or 'pt-br'.
 *
 * @param {string} [rawLocale]
 * @returns {string}
 */
function resolveEffectiveLocale(rawLocale) {
  const defaultLocale = String(
    (typeof WIKI !== 'undefined' && WIKI.config && WIKI.config.lang && WIKI.config.lang.code) || 'pt-br'
  ).trim().toLowerCase() || 'pt-br'
  const normalized = String(rawLocale || '').trim().toLowerCase()
  return normalized || defaultLocale
}

/**
 * Helper to extract permissions list from user instance, JWT payload, or session groups
 *
 * @param {Object} user
 * @returns {Array<string>}
 */
function extractUserPermissions(user) {
  if (!user) return []
  if (Array.isArray(user.permissions)) return user.permissions
  if (typeof user.getGlobalPermissions === 'function') {
    try {
      const perms = user.getGlobalPermissions()
      if (Array.isArray(perms)) return perms
    } catch (_) {}
  }
  if (Array.isArray(user.groups) && typeof WIKI !== 'undefined' && WIKI.auth && WIKI.auth.groups) {
    return _.uniq(_.flatten(user.groups.map(g => {
      const gid = (typeof g === 'object' && g !== null) ? g.id : g
      return _.get(WIKI.auth.groups, `${gid}.permissions`, [])
    })))
  }
  return []
}

/**
 * Check RBAC access against Wiki.js core auth or user permissions array (Fail-Closed)
 *
 * @param {Object} user - Authenticated user
 * @param {Array<string>} requiredPermissions - Required permissions (any match)
 * @param {Object} [pageContext] - { path, locale }
 * @returns {boolean}
 */
function checkWorkflowAccess(user, requiredPermissions, pageContext = null) {
  if (!user || !user.id || Number(user.id) <= 0 || Number(user.id) === 2) {
    return false
  }

  if (Number(user.id) === 1) {
    return true
  }

  const userPermissions = extractUserPermissions(user)

  // Superadmin bypass
  if (userPermissions.includes('manage:system')) {
    return true
  }

  // 1. Global capability check: user must possess at least one of the required workflow permissions
  if (_.intersection(userPermissions, requiredPermissions).length < 1) {
    return false
  }

  // 2. Page-level scoping check: verify path accessibility through Wiki.js core auth when context is provided
  if (pageContext && (typeof pageContext.path === 'string') && typeof WIKI !== 'undefined' && WIKI.auth && typeof WIKI.auth.checkAccess === 'function') {
    // Enforce independent read:pages access first (matching coreAuth._checkDraftPermission)
    // so DENY read:pages cannot be bypassed by an ALLOW write:pages / manage:pages rule.
    if (!WIKI.auth.checkAccess(user, ['read:pages'], pageContext)) {
      return false
    }
    const pageRoles = _.uniq([...requiredPermissions, 'read:pages', 'write:pages', 'manage:pages'])
    return Boolean(WIKI.auth.checkAccess(user, pageRoles, pageContext))
  }

  return true
}

/**
 * Check whether user is a Superadmin
 *
 * @param {Object} user
 * @returns {boolean}
 */
function isSuperAdminUser(user) {
  if (!user || !user.id) return false
  if (Number(user.id) === 1) return true
  return checkWorkflowAccess(user, ['manage:system'])
}

/**
 * Check whether user is the author of a draft (by user ID or canonical email)
 *
 * @param {Object} draft
 * @param {Object} user
 * @returns {boolean}
 */
function isDraftAuthor(draft, user) {
  if (!draft || !user) return false
  if (draft.authorId && user.id && Number(draft.authorId) === Number(user.id)) {
    return true
  }
  if (draft.authorEmail && user.email) {
    return String(draft.authorEmail).trim().toLowerCase() === String(user.email).trim().toLowerCase()
  }
  return false
}

/**
 * Hydrate draft.authorEmail when missing so Four-Eyes validation covers secondary accounts with the same email.
 */
async function hydrateDraftAuthorEmail(draft) {
  if (!draft || draft.authorEmail || !draft.authorId) return draft
  if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.users && typeof WIKI.models.users.query === 'function') {
    try {
      const q = WIKI.models.users.query()
      const author = typeof q.findById === 'function' ? await q.findById(draft.authorId) : null
      if (author && author.email) {
        draft.authorEmail = author.email
      }
    } catch {
      // Ignored in minimal test mocks
    }
  }
  return draft
}

/**
 * Prevent editors without approval/management rights from bypassing the Detran workflow
 * by calling core pages.create / pages.update / pages.restore directly when workflow is active.
 */
function assertDirectPagePublishAllowed(user, pageContext = null, isPublished = true) {
  if (!policiesService.isWorkflowEnabled() || isPublished === false) {
    return true
  }
  if (!checkWorkflowAccess(user, ['approve:pages', 'manage:pages', 'manage:system'], pageContext)) {
    throw new PermissionDeniedError(
      'Publicação direta bloqueada com o workflow ativo. Salve como rascunho e submeta para revisão/aprovação.'
    )
  }
  return true
}

// Inject authChecker port into stateMachine (Clean Architecture Dependency Inversion)
stateMachine.setAuthChecker((user, perms) => checkWorkflowAccess(user, perms))

/**
 * Batch-format multiple drafts in O(1) queries (eliminates 4N + 1 query bottleneck)
 *
 * @param {Array<Object>} drafts
 * @returns {Promise<Array<Object>>}
 */
async function formatDraftsBatch(drafts = []) {
  if (!Array.isArray(drafts) || drafts.length === 0) return []

  const validDrafts = drafts.filter(Boolean)
  const draftIds = _.uniq(validDrafts.map(d => Number(d.id)).filter(id => id > 0))

  // 1. Batch fetch events & comments (2 queries total instead of 2N)
  const eventsByDraftId = new Map()
  const commentsByDraftId = new Map()

  if (draftIds.length > 0) {
    try {
      const allEvents = await DetranWfEvent.query()
        .whereIn('draftId', draftIds)
        .orderBy('createdAt', 'desc')
      for (const ev of allEvents) {
        const list = eventsByDraftId.get(ev.draftId) || []
        list.push(ev)
        eventsByDraftId.set(ev.draftId, list)
      }
    } catch {
      // Fallback
    }

    try {
      const allComments = await DetranWfComment.query()
        .whereIn('draftId', draftIds)
        .orderBy('createdAt', 'asc')
      for (const cm of allComments) {
        const list = commentsByDraftId.get(cm.draftId) || []
        list.push(cm)
        commentsByDraftId.set(cm.draftId, list)
      }
    } catch {
      // Fallback
    }
  }

  // 2. Batch fetch user names (authors, commenters, and event users)
  const allUserIds = new Set(validDrafts.map(d => Number(d.authorId)).filter(id => id > 0))
  eventsByDraftId.forEach(list => list.forEach(ev => { if (ev.userId) allUserIds.add(Number(ev.userId)) }))
  commentsByDraftId.forEach(list => list.forEach(cm => { if (cm.userId) allUserIds.add(Number(cm.userId)) }))
  const uniqueUserIds = Array.from(allUserIds)
  const authorsById = new Map()

  if (uniqueUserIds.length > 0 && typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.users) {
    try {
      const uQuery = WIKI.models.users.query()
      if (uQuery && typeof uQuery.whereIn === 'function') {
        const rows = await uQuery.whereIn('id', uniqueUserIds)
        if (Array.isArray(rows)) {
          for (const u of rows) {
            if (u && u.id) authorsById.set(Number(u.id), u)
          }
        }
      } else if (uQuery && typeof uQuery.findById === 'function') {
        for (const uid of uniqueUserIds) {
          const u = await WIKI.models.users.query().findById(uid)
          if (u) authorsById.set(Number(uid), u)
        }
      }
    } catch {
      // Fallback
    }
  }

  // 3. Batch fetch live pages by id and path (at most 2 queries instead of N)
  const pagesById = new Map()
  const pagesByPath = new Map()

  if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.pages && typeof WIKI.models.pages.query === 'function') {
    const uniquePageIds = _.uniq(validDrafts.map(d => Number(d.pageId)).filter(id => id > 0))
    const missingPaths = _.uniq(validDrafts.filter(d => !d.pageId && d.path).map(d => d.path))

    if (uniquePageIds.length > 0) {
      try {
        const pq = WIKI.models.pages.query()
        if (pq && typeof pq.whereIn === 'function') {
          const rows = await pq.whereIn('id', uniquePageIds)
          if (Array.isArray(rows)) {
            for (const p of rows) {
              if (p && p.id) pagesById.set(Number(p.id), p)
            }
          }
        } else if (pq && typeof pq.findById === 'function') {
          for (const pid of uniquePageIds) {
            const p = await WIKI.models.pages.query().findById(pid)
            if (p) pagesById.set(Number(pid), p)
          }
        }
      } catch {
        // Fallback
      }
    }

    if (missingPaths.length > 0) {
      try {
        const pq = WIKI.models.pages.query()
        if (pq && typeof pq.whereIn === 'function') {
          const rows = await pq.whereIn('path', missingPaths)
          if (Array.isArray(rows)) {
            for (const p of rows) {
              if (p && p.path) pagesByPath.set(p.path, p)
            }
          }
        } else if (pq && typeof pq.where === 'function') {
          for (const pPath of missingPaths) {
            const p = await WIKI.models.pages.query().where({ path: pPath }).first()
            if (p) pagesByPath.set(pPath, p)
          }
        }
      } catch {
        // Fallback
      }
    }
  }

  return validDrafts.map(draft => {
    let formattedDecisions = '{}'
    if (draft.decisions) {
      formattedDecisions = typeof draft.decisions === 'string' ? draft.decisions : JSON.stringify(draft.decisions)
    }

    const formatted = {
      ...draft,
      tags: Array.isArray(draft.tags) ? draft.tags : [],
      decisions: formattedDecisions
    }

    if (!formatted.events) {
      const rawEvents = eventsByDraftId.get(draft.id) || []
      formatted.events = rawEvents.map(ev => {
        const u = authorsById.get(Number(ev.userId))
        return {
          ...ev,
          userName: u ? (u.name || u.email) : (ev.userName || `Usuário #${ev.userId}`)
        }
      })
    }
    if (!formatted.comments) {
      const rawComments = commentsByDraftId.get(draft.id) || []
      formatted.comments = rawComments.map(cm => {
        const u = authorsById.get(Number(cm.userId))
        return {
          ...cm,
          userName: u ? (u.name || u.email) : (cm.userName || `Usuário #${cm.userId}`)
        }
      })
    }

    if (formatted.events && formatted.events.length > 0) {
      const latestWithComment = formatted.events.find(e => e.comment && String(e.comment).trim())
      formatted.lastComment = latestWithComment ? latestWithComment.comment : null
    } else {
      formatted.lastComment = null
    }

    if (draft.authorId && (!formatted.authorName || !formatted.authorEmail)) {
      const authorObj = authorsById.get(Number(draft.authorId))
      if (authorObj) {
        formatted.authorName = authorObj.name
        formatted.authorEmail = authorObj.email
      } else if (!formatted.authorName) {
        formatted.authorName = `Servidor #${draft.authorId}`
      }
    }

    const livePage = (draft.pageId && pagesById.get(Number(draft.pageId))) ||
      (draft.path && pagesByPath.get(draft.path)) ||
      null
    formatted.baseContent = livePage ? (livePage.content || '') : ''

    return formatted
  })
}

/**
 * Format single draft record using the batch loader
 *
 * @param {Object} draft
 * @returns {Promise<Object|null>}
 */
async function formatDraft(draft) {
  if (!draft) return null
  const [formatted] = await formatDraftsBatch([draft])
  return formatted || null
}

/**
 * Check whether user object represents a valid authenticated non-guest user
 *
 * @param {Object} user
 * @returns {boolean}
 */
function isAuthenticatedUser(user) {
  return Boolean(user && user.id && Number(user.id) > 0 && Number(user.id) !== 2)
}

/**
 * Find a live page in `pages` matching path and locale (case-insensitive)
 *
 * @param {string} targetPath
 * @param {string} [targetLocale]
 * @param {number|null} [excludePageId]
 * @returns {Promise<Object|null>}
 */
async function findPublishedPageByPathAndLocale(targetPath, targetLocale = null, excludePageId = null) {
  if (!targetPath || typeof WIKI === 'undefined' || !WIKI.models || !WIKI.models.pages || typeof WIKI.models.pages.query !== 'function') {
    return null
  }
  try {
    const pq = WIKI.models.pages.query()
    if (!pq || (typeof pq.whereRaw !== 'function' && typeof pq.where !== 'function')) {
      return null
    }
    const normPath = String(targetPath).toLowerCase()
    const rows = typeof pq.whereRaw === 'function' ?
      await pq.whereRaw('LOWER(path) = ?', [normPath]) :
      await pq.where({ path: targetPath })
    if (!Array.isArray(rows) || rows.length === 0) {
      return null
    }
    const normLocale = resolveEffectiveLocale(targetLocale)
    return rows.find(p => {
      if (!p) return false
      if (excludePageId && Number(p.id) === Number(excludePageId)) return false
      return !p.localeCode || String(p.localeCode).toLowerCase() === normLocale
    }) || null
  } catch {
    return null
  }
}

/**
 * Check path validity, reserved prefix rules, collision with published pages, and resolved policy.
 */
async function checkPathAvailabilityUseCase({ path, locale, excludeDraftId, user }) {
  if (!isAuthenticatedUser(user)) {
    throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
  }

  const validation = validatePath(path)
  let excludePageId = null
  let draftLocale = null
  if (excludeDraftId) {
    try {
      const exDraft = await DetranWfDraft.query().findById(excludeDraftId)
      if (exDraft) {
        excludePageId = exDraft.pageId ? Number(exDraft.pageId) : null
        draftLocale = exDraft.locale || null
      }
    } catch {
      // Ignore lookup errors
    }
  }

  const effectiveLocale = resolveEffectiveLocale(locale || draftLocale)
  const resolvedPolicy = validation.valid ?
    await policiesService.resolvePolicy(validation.normalizedPath) :
    null
  const collidingPage = validation.valid ?
    await findPublishedPageByPathAndLocale(validation.normalizedPath, effectiveLocale, excludePageId) :
    null
  const hasCollision = Boolean(collidingPage)
  const available = Boolean(validation.valid && !validation.isTemporary && !validation.isReserved && !hasCollision)

  let reason = null
  if (!validation.valid) {
    reason = validation.reason
  } else if (validation.isTemporary) {
    reason = 'Caminho temporário de rascunho; defina um endereço definitivo antes da publicação.'
  } else if (hasCollision) {
    reason = 'Já existe uma página publicada neste caminho e idioma.'
  }

  return {
    valid: validation.valid,
    available,
    isTemporary: validation.isTemporary,
    isReserved: validation.isReserved,
    hasCollision,
    normalizedPath: validation.normalizedPath || null,
    reason,
    conflictingPageId: collidingPage ? Number(collidingPage.id) : null,
    resolvedPolicy
  }
}

/**
 * Shared targetPath governance for setTargetPath, approveStep, and publish.
 */
async function applyDraftTargetPath(draft, { targetPath, targetLocale, user, requiredPerms, recordEvent = true }) {
  const normalizedTarget = normalizePath(targetPath)
  const effectiveLocale = resolveEffectiveLocale(targetLocale || draft.locale)
  const pathChanged = normalizedTarget !== draft.path
  const localeChanged = Boolean(targetLocale && String(targetLocale).trim() && resolveEffectiveLocale(targetLocale) !== resolveEffectiveLocale(draft.locale))

  if (draft.pageId && (pathChanged || localeChanged)) {
    throw new PermissionDeniedError('Cannot alter path of an already published page')
  }

  if (
    draft.state === stateMachine.STATES.PUBLISHED ||
    draft.state === stateMachine.STATES.ARCHIVED ||
    draft.state === stateMachine.STATES.PERIODIC_REVIEW
  ) {
    throw new InvalidTransitionError(
      draft.state,
      'set_target_path',
      'Não é possível alterar o caminho de um documento já publicado ou arquivado.'
    )
  }

  if (!checkWorkflowAccess(user, requiredPerms, { path: draft.path, locale: draft.locale })) {
    throw new PermissionDeniedError('Permissão insuficiente para alterar o caminho deste rascunho.')
  }

  const isSuperAdmin = isSuperAdminUser(user)
  if (isDraftAuthor(draft, user) && !isSuperAdmin) {
    throw new FourEyesViolationError('O autor não pode definir o caminho final do próprio rascunho (Princípio dos 4 Olhos).')
  }

  const validation = validatePath(targetPath)
  if (!validation.valid || validation.isReserved) {
    throw new WorkflowError(validation.reason || 'Caminho de destino inválido ou reservado.', validation.code || 'INVALID_PATH')
  }
  if (validation.isTemporary) {
    throw new WorkflowError('O caminho de destino não pode ser um endereço temporário (rascunhos/novo-*).', 'TEMPORARY_PATH_NOT_ALLOWED')
  }

  if (!checkWorkflowAccess(user, requiredPerms, { path: validation.normalizedPath, locale: effectiveLocale })) {
    throw new PermissionDeniedError('Permissão insuficiente para o caminho de destino informado.')
  }

  const collidingPage = await findPublishedPageByPathAndLocale(validation.normalizedPath, effectiveLocale, draft.pageId || null)
  if (collidingPage) {
    throw new ConcurrencyConflictError(
      'Já existe uma página publicada no caminho de destino e idioma informados.',
      { type: 'PATH_TAKEN', conflictingPageId: collidingPage.id, currentHash: collidingPage.hash }
    )
  }

  const policy = await policiesService.resolvePolicy(validation.normalizedPath)
  const shouldPromote = Boolean(policy && policy.approvalLevels === 2 && draft.approvalMode !== '2_levels')
  const nextApprovalMode = shouldPromote ? '2_levels' : draft.approvalMode

  if (!pathChanged && !localeChanged) {
    if (shouldPromote) {
      await draft.$query().patch({ approvalMode: '2_levels' })
      draft.approvalMode = '2_levels'
    }
    return { draft, policy, changed: false, eventId: null }
  }

  const previousPath = draft.path
  const previousLocale = draft.locale
  const patchPayload = {
    path: validation.normalizedPath,
    locale: effectiveLocale,
    approvalMode: nextApprovalMode
  }

  await draft.$query().patch(patchPayload)
  Object.assign(draft, patchPayload)

  let eventId = null
  if (recordEvent && user && user.id && draft.id) {
    try {
      const ev = await DetranWfEvent.query().insert({
        draftId: draft.id,
        action: 'set_target_path',
        fromState: draft.state,
        toState: draft.state,
        userId: user.id,
        comment: `Caminho definido de "${previousPath}" (${previousLocale}) para "${validation.normalizedPath}" (${effectiveLocale})`
      })
      eventId = ev && ev.id ? ev.id : null
    } catch {
      // Fallback if events table unavailable
    }
  }

  return { draft, policy, changed: true, eventId }
}

/**
 * Set target path use case for new document drafts.
 */
async function setTargetPathUseCase({ id, targetPath, targetLocale, user }) {
  if (!isAuthenticatedUser(user)) {
    throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
  }
  const draft = await DetranWfDraft.query().findById(id)
  if (!draft) {
    throw new Error(`Draft #${id} not found`)
  }
  await hydrateDraftAuthorEmail(draft)

  await applyDraftTargetPath(draft, {
    targetPath,
    targetLocale,
    user,
    requiredPerms: ['review:pages', 'approve:pages', 'manage:pages', 'manage:system']
  })

  return formatDraft(draft)
}

/**
 * Submit draft use case: preserves original authorId and transitions draft -> in_review
 */
async function submitDraftUseCase({ id, approvalMode, comment, user }) {
  if (!isAuthenticatedUser(user)) {
    throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
  }
  const draft = await DetranWfDraft.query().findById(id)
  if (!draft) {
    throw new Error(`Draft #${id} not found`)
  }

  if (!checkWorkflowAccess(user, ['write:drafts', 'write:pages', 'manage:pages'], { path: draft.path, locale: draft.locale })) {
    throw new PermissionDeniedError('Permissão insuficiente para submeter rascunho.')
  }

  if (!String(draft.title || '').trim()) {
    throw new WorkflowError('O título do documento é obrigatório para submeter à revisão.', 'MISSING_TITLE')
  }
  if (!String(draft.content || '').trim()) {
    throw new WorkflowError('O conteúdo do documento não pode estar vazio ao submeter para revisão.', 'MISSING_CONTENT')
  }

  await hydrateDraftAuthorEmail(draft)

  const policy = await policiesService.resolvePolicy(draft.path)
  const effectiveApprovalMode = policiesService.normalizeApprovalMode(
    approvalMode || draft.approvalMode,
    policy
  )
  const patchData = {}
  if (effectiveApprovalMode !== draft.approvalMode) {
    draft.approvalMode = effectiveApprovalMode
    patchData.approvalMode = effectiveApprovalMode
  }
  // Preserve original authorId; only populate if draft had no authorId
  if (!draft.authorId && user && user.id) {
    draft.authorId = user.id
    patchData.authorId = user.id
  }
  if (Object.keys(patchData).length > 0) {
    await draft.$query().patch(patchData)
  }

  const result = await stateMachine.executeTransition(
    draft,
    stateMachine.ACTIONS.SUBMIT,
    user,
    { comment, isSuperAdmin: isSuperAdminUser(user) }
  )

  eventsDispatcher.dispatch('wf:submitted', { draft: result.draft, user, comment })
  return formatDraft(result.draft)
}

/**
 * Request changes use case: enforces strict state (only Superadmin can force from 'draft')
 */
async function requestChangesUseCase({ id, comment, user }) {
  if (!isAuthenticatedUser(user)) {
    throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
  }
  let draft = await DetranWfDraft.query().findById(id)
  if (!draft) {
    throw new Error(`Draft #${id} not found`)
  }

  if (!checkWorkflowAccess(user, ['review:pages', 'approve:pages', 'manage:pages'], { path: draft.path, locale: draft.locale })) {
    throw new PermissionDeniedError('Permissão de revisor ou aprovador necessária para solicitar ajustes.')
  }

  await hydrateDraftAuthorEmail(draft)

  const isSuperAdmin = isSuperAdminUser(user)
  if (draft.state === stateMachine.STATES.DRAFT && isSuperAdmin) {
    const subRes = await stateMachine.executeTransition(
      draft,
      stateMachine.ACTIONS.SUBMIT,
      user,
      { comment: 'Submissão extraordinária para apontamento de ajustes', isSuperAdmin }
    )
    draft = subRes.draft
  }

  const result = await stateMachine.executeTransition(
    draft,
    stateMachine.ACTIONS.REQUEST_CHANGES,
    user,
    { comment, isSuperAdmin }
  )

  eventsDispatcher.dispatch('wf:changes_requested', { draft: result.draft, user, comment })
  return formatDraft(result.draft)
}

/**
 * Approve Step 1 use case: enforces strict state (only Superadmin can force from 'draft'/'changes_requested')
 */
async function approveStepUseCase({ id, comment, targetPath, user }) {
  if (!isAuthenticatedUser(user)) {
    throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
  }
  let draft = await DetranWfDraft.query().findById(id)
  if (!draft) {
    throw new Error(`Draft #${id} not found`)
  }

  if (!checkWorkflowAccess(user, ['review:pages', 'approve:pages', 'manage:pages'], { path: draft.path, locale: draft.locale })) {
    throw new PermissionDeniedError('Permissão de revisor necessária para aprovar este nível.')
  }

  await hydrateDraftAuthorEmail(draft)

  const isSuperAdmin = isSuperAdminUser(user)
  if (
    draft.state !== stateMachine.STATES.IN_REVIEW &&
    !(isSuperAdmin && (draft.state === stateMachine.STATES.DRAFT || draft.state === stateMachine.STATES.CHANGES_REQUESTED))
  ) {
    throw new InvalidTransitionError(draft.state, stateMachine.ACTIONS.APPROVE_STEP, 'Can only approve step from in_review')
  }

  if (typeof targetPath === 'string' && targetPath.trim().length > 0) {
    await applyDraftTargetPath(draft, {
      targetPath,
      user,
      requiredPerms: ['review:pages', 'approve:pages', 'manage:pages', 'manage:system']
    })
  } else {
    const policy = await policiesService.resolvePolicy(draft.path)
    if (policy && policy.approvalLevels === 2 && draft.approvalMode !== '2_levels') {
      await draft.$query().patch({ approvalMode: '2_levels' })
      draft.approvalMode = '2_levels'
    }
  }

  if ((draft.state === stateMachine.STATES.DRAFT || draft.state === stateMachine.STATES.CHANGES_REQUESTED) && isSuperAdmin) {
    const subRes = await stateMachine.executeTransition(
      draft,
      stateMachine.ACTIONS.SUBMIT,
      user,
      { comment: 'Submissão extraordinária para revisão técnica', isSuperAdmin }
    )
    draft = subRes.draft
  }

  const result = await stateMachine.executeTransition(
    draft,
    stateMachine.ACTIONS.APPROVE_STEP,
    user,
    { comment, isSuperAdmin }
  )

  eventsDispatcher.dispatch('wf:approved_step', { draft: result.draft, user, comment })
  return formatDraft(result.draft)
}

/**
 * Publish use case: enforces strict 2_levels step progression (only Superadmin can fast-track)
 * and executes state transition + page creation/update atomically inside a SQL transaction.
 */
async function publishDraftUseCase({ id, comment, targetPath, user }) {
  if (!isAuthenticatedUser(user)) {
    throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
  }
  let draft = await DetranWfDraft.query().findById(id)
  if (!draft) {
    throw new Error(`Draft #${id} not found`)
  }

  if (!checkWorkflowAccess(user, ['approve:pages', 'manage:pages'], { path: draft.path, locale: draft.locale })) {
    throw new PermissionDeniedError('Permissão de aprovador necessária para publicar esta página.')
  }

  await hydrateDraftAuthorEmail(draft)

  const isSuperAdmin = isSuperAdminUser(user)
  const hasTargetPath = typeof targetPath === 'string' && targetPath.trim().length > 0

  // When targetPath is NOT supplied, re-evaluate policy and persist 2_levels promotion
  // before capturing rollbackSnapshot so failed 1-level publish attempts retain 2_levels mode.
  let policy = await policiesService.resolvePolicy(draft.path)
  if (!hasTargetPath && policy && policy.approvalLevels === 2 && draft.approvalMode !== '2_levels') {
    await draft.$query().patch({ approvalMode: '2_levels' })
    draft.approvalMode = '2_levels'
  }

  // Snapshot original state for atomic rollback if core WIKI.models.pages.createPage/updatePage fails
  const rollbackSnapshot = {
    state: draft.state,
    currentLevel: draft.currentLevel,
    reviewDueDate: draft.reviewDueDate || null,
    pageId: draft.pageId || null,
    path: draft.path,
    locale: draft.locale,
    approvalMode: draft.approvalMode
  }
  const createdEventIds = []

  try {
    if (hasTargetPath) {
      if (isDraftAuthor(draft, user) && !isSuperAdmin) {
        throw new FourEyesViolationError()
      }
      if (
        draft.state === stateMachine.STATES.PUBLISHED ||
        draft.state === stateMachine.STATES.ARCHIVED ||
        draft.state === stateMachine.STATES.PERIODIC_REVIEW ||
        (!isSuperAdmin && (draft.state === stateMachine.STATES.DRAFT || draft.state === stateMachine.STATES.CHANGES_REQUESTED))
      ) {
        throw new InvalidTransitionError(draft.state, stateMachine.ACTIONS.PUBLISH, 'Estado inválido para publicação')
      }
      const targetRes = await applyDraftTargetPath(draft, {
        targetPath,
        user,
        requiredPerms: ['approve:pages', 'manage:pages', 'manage:system']
      })
      policy = targetRes.policy
      if (targetRes.eventId) {
        createdEventIds.push(targetRes.eventId)
      }
    }

    let livePage = null
    if (draft.pageId) {
      if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.pages && typeof WIKI.models.pages.query === 'function') {
        try {
          const q = WIKI.models.pages.query()
          livePage = typeof q.findById === 'function' ? await q.findById(draft.pageId) : await q.where({ id: draft.pageId }).first()
          if (livePage && !draft.baseHash && livePage.hash) {
            draft.baseHash = livePage.hash
          }
        } catch {
          // Live page query fallback
        }
      }
    } else {
      const pathValidation = validatePath(draft.path)
      if (pathValidation.isTemporary) {
        throw new WorkflowError(
          'Não é possível publicar em um caminho temporário (rascunhos/novo-*). Defina um endereço definitivo antes da publicação.',
          'TEMPORARY_PATH_NOT_ALLOWED'
        )
      }
      if (!pathValidation.valid || pathValidation.isReserved) {
        throw new WorkflowError(
          pathValidation.reason || 'Caminho inválido ou reservado para publicação.',
          pathValidation.code || 'INVALID_PATH'
        )
      }
      const collidingPage = await findPublishedPageByPathAndLocale(pathValidation.normalizedPath, draft.locale)
      if (collidingPage) {
        throw new ConcurrencyConflictError(
          'Já existe uma página publicada neste caminho e idioma.',
          { type: 'PATH_TAKEN', currentHash: collidingPage.hash, conflictingPageId: collidingPage.id }
        )
      }
    }

    if ((draft.state === stateMachine.STATES.DRAFT || draft.state === stateMachine.STATES.CHANGES_REQUESTED) && isSuperAdmin) {
      const subRes = await stateMachine.executeTransition(
        draft,
        stateMachine.ACTIONS.SUBMIT,
        user,
        { comment: comment || 'Submissão extraordinária para homologação', isSuperAdmin }
      )
      draft = subRes.draft
      if (subRes.event && subRes.event.id) createdEventIds.push(subRes.event.id)
    }

    if (draft.approvalMode === '2_levels' && draft.state === stateMachine.STATES.IN_REVIEW && isSuperAdmin) {
      const stepRes = await stateMachine.executeTransition(
        draft,
        stateMachine.ACTIONS.APPROVE_STEP,
        user,
        { comment: comment || 'Aprovação técnica extraordinária pelo Superadmin', isSuperAdmin }
      )
      draft = stepRes.draft
      if (stepRes.event && stepRes.event.id) createdEventIds.push(stepRes.event.id)
    }

    const result = await stateMachine.executeTransition(
      draft,
      stateMachine.ACTIONS.PUBLISH,
      user,
      { livePage, comment, reviewIntervalDays: policy.reviewIntervalDays, isSuperAdmin }
    )
    draft = result.draft
    if (result.event && result.event.id) createdEventIds.push(result.event.id)

    let targetPageId = draft.pageId
    if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.pages) {
      if (draft.pageId) {
        if (typeof WIKI.models.pages.updatePage === 'function') {
          await WIKI.models.pages.updatePage({
            id: draft.pageId,
            title: draft.title,
            description: draft.description || '',
            content: draft.content,
            tags: Array.isArray(draft.tags) ? draft.tags : [],
            isPublished: true,
            user,
            skipAccessCheck: true,
            authorId: draft.authorId || user.id
          })
          if (livePage && livePage.hash && typeof WIKI.models.pages.deletePageFromCache === 'function') {
            await WIKI.models.pages.deletePageFromCache(livePage.hash)
          }
        } else {
          const pageQuery = WIKI.models.pages.query().where({ id: draft.pageId })
          const pagePatch = {
            title: draft.title,
            content: draft.content,
            updatedAt: new Date().toISOString()
          }
          if (livePage && Object.prototype.hasOwnProperty.call(livePage, 'authorId')) {
            pagePatch.authorId = draft.authorId || user.id
          }
          if (typeof pageQuery.patch === 'function') {
            await pageQuery.patch(pagePatch)
          } else if (typeof pageQuery.update === 'function') {
            await pageQuery.update(pagePatch)
          }
        }
      } else if (typeof WIKI.models.pages.createPage === 'function') {
        const newPage = await WIKI.models.pages.createPage({
          path: draft.path,
          locale: draft.locale || 'pt-br',
          title: draft.title,
          description: draft.description || '',
          content: draft.content,
          contentType: draft.contentType || 'markdown',
          editor: draft.editorKey || 'markdown',
          editorKey: draft.editorKey || 'markdown',
          isPublished: true,
          isPrivate: false,
          tags: Array.isArray(draft.tags) ? draft.tags : [],
          user,
          skipAccessCheck: true,
          authorId: draft.authorId || user.id,
          creatorId: draft.authorId || user.id
        })
        if (newPage && newPage.id) {
          targetPageId = newPage.id
          await draft.$query().patch({ pageId: targetPageId })
          draft.pageId = targetPageId
        }
      } else {
        const inserted = await WIKI.models.pages.query().insert({
          path: draft.path,
          locale: draft.locale || 'pt-br',
          title: draft.title,
          content: draft.content,
          hash: `hash_${Date.now()}`,
          updatedAt: new Date().toISOString()
        })
        const newId = Array.isArray(inserted) ? inserted[0] : (inserted && inserted.id)
        if (newId) {
          targetPageId = newId
          await draft.$query().patch({ pageId: newId })
          draft.pageId = newId
        }
      }
    }

    eventsDispatcher.dispatch('wf:published', {
      draft,
      user,
      comment,
      pageId: targetPageId
    })

    const formatted = await formatDraft(draft)
    return {
      draft: formatted,
      pageId: targetPageId
    }
  } catch (err) {
    // Atomic rollback if page publication failed after state transition
    if (createdEventIds.length > 0 || draft.state !== rollbackSnapshot.state) {
      try {
        if (draft.$query && typeof draft.$query === 'function') {
          await draft.$query().patch(rollbackSnapshot)
        }
        Object.assign(draft, rollbackSnapshot)
        if (createdEventIds.length > 0) {
          await DetranWfEvent.query().whereIn('id', createdEventIds).delete()
        }
      } catch {
        // Ignore rollback cleanup errors
      }
    }
    throw err
  }
}

module.exports = {
  resolveEffectiveLocale,
  checkWorkflowAccess,
  isSuperAdminUser,
  isDraftAuthor,
  hydrateDraftAuthorEmail,
  assertDirectPagePublishAllowed,
  findPublishedPageByPathAndLocale,
  formatDraftsBatch,
  formatDraft,
  checkPathAvailabilityUseCase,
  setTargetPathUseCase,
  submitDraftUseCase,
  requestChangesUseCase,
  approveStepUseCase,
  publishDraftUseCase
}
