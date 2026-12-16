const graphHelper = require('../../helpers/graph')
const stateMachine = require('../../detran/workflow/state-machine')
const policiesService = require('../../detran/workflow/policies')
const { WorkflowError, PermissionDeniedError, InvalidTransitionError } = require('../../detran/workflow/errors')
const { validatePath, normalizePath } = require('../../detran/workflow/path-validator')
const DetranWfDraft = require('../../models/detranWfDraft')
const DetranWfComment = require('../../models/detranWfComment')
const eventsDispatcher = require('../../detran/workflow/events-dispatcher')
const { logUserActivity } = require('../../helpers/user-activity-logger')
const {
  resolveEffectiveLocale,
  checkWorkflowAccess,
  isSuperAdminUser,
  isDraftAuthor,
  hydrateDraftAuthorEmail,
  formatDraftsBatch,
  formatDraft,
  checkPathAvailabilityUseCase,
  setTargetPathUseCase,
  submitDraftUseCase,
  requestChangesUseCase,
  approveStepUseCase,
  publishDraftUseCase
} = require('../../detran/workflow/use-cases')

/* global WIKI */

/**
 * Extract authenticated user from GraphQL execution context
 */
function getContextUser(context) {
  if (!context) return null
  let user = null
  if (context.req && context.req.user) {
    user = context.req.user
  } else if (context.user) {
    user = context.user
  }
  // In Wiki.js, Guest is user ID 2, and any user <= 0 is unauthenticated
  if (!user || !user.id || Number(user.id) <= 0 || Number(user.id) === 2) {
    return null
  }
  return user
}

module.exports = {
  Query: {
    async workflow() { return {} }
  },
  Mutation: {
    async workflow() { return {} },
    async workflowSubmit(obj, args, context) {
      return module.exports.DetranWorkflowMutation.submit(obj, args, context)
    },
    async workflowRetract(obj, args, context) {
      return module.exports.DetranWorkflowMutation.retract(obj, args, context)
    },
    async workflowSaveDraft(obj, args, context) {
      return module.exports.DetranWorkflowMutation.saveDraft(obj, args, context)
    }
  },

  DetranWorkflowQuery: {
    /**
     * Get single draft by ID
     */
    async draft(obj, args, context) {
      const hasAuthContext = Boolean(context && (context.req || Object.prototype.hasOwnProperty.call(context, 'user')))
      const user = hasAuthContext ? getContextUser(context) : null
      if (hasAuthContext && !user) {
        throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
      }

      const draft = await DetranWfDraft.query().findById(args.id)
      if (!draft) {
        return null
      }

      if (hasAuthContext) {
        await hydrateDraftAuthorEmail(draft)
        const draftPageCtx = { path: draft.path, locale: resolveEffectiveLocale(draft.locale) }
        const isAuthor = isDraftAuthor(draft, user)
        const canAuthorAccess = isAuthor && checkWorkflowAccess(
          user,
          ['write:drafts', 'write:pages', 'review:pages', 'approve:pages', 'manage:pages', 'manage:system'],
          draftPageCtx
        )
        const canReviewOrManage = checkWorkflowAccess(
          user,
          ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'],
          draftPageCtx
        )
        if (!canAuthorAccess && !canReviewOrManage) {
          throw new PermissionDeniedError('Permissão insuficiente para consultar este rascunho.')
        }
      }

      return formatDraft(draft)
    },

    /**
     * Get active draft by path and locale
     */
    async draftByPath(obj, args, context) {
      const normLocale = resolveEffectiveLocale(args.locale)
      const targetPath = typeof args.path === 'string' ? normalizePath(args.path) : args.path
      if (!targetPath) {
        return null
      }
      const hasAuthContext = Boolean(context && (context.req || Object.prototype.hasOwnProperty.call(context, 'user')))
      const user = hasAuthContext ? getContextUser(context) : null
      if (hasAuthContext && !user) {
        return null
      }

      const candidates = await DetranWfDraft.query()
        .whereRaw('LOWER(path) = ?', [String(targetPath).toLowerCase()])
        .whereRaw('LOWER(locale) = ?', [normLocale])
        .whereIn('state', [
          stateMachine.STATES.DRAFT,
          stateMachine.STATES.CHANGES_REQUESTED,
          stateMachine.STATES.IN_REVIEW,
          stateMachine.STATES.AWAITING_APPROVAL
        ])
        .orderBy('updatedAt', 'desc')

      if (!candidates || candidates.length === 0) {
        return null
      }

      if (!hasAuthContext) {
        return formatDraft(candidates[0])
      }

      for (const candidate of candidates) {
        await hydrateDraftAuthorEmail(candidate)
        const candidateCtx = { path: candidate.path, locale: resolveEffectiveLocale(candidate.locale) }
        const isAuthor = isDraftAuthor(candidate, user)
        const canAuthorAccess = isAuthor && checkWorkflowAccess(
          user,
          ['write:drafts', 'write:pages', 'review:pages', 'approve:pages', 'manage:pages', 'manage:system'],
          candidateCtx
        )
        const canReviewOrManage = checkWorkflowAccess(
          user,
          ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'],
          candidateCtx
        )
        if (canAuthorAccess || canReviewOrManage) {
          return formatDraft(candidate)
        }
      }

      return null
    },

    /**
     * List drafts with optional filtering
     */
    async drafts(obj, args, context) {
      const user = getContextUser(context)
      // In real HTTP requests, an unauthenticated session cannot query drafts
      if (context && context.req && !user) {
        return []
      }
      if (!user && !args.authorId && !args.state) {
        return []
      }

      const isSuperAdmin = isSuperAdminUser(user)
      const canReviewWorkflow = checkWorkflowAccess(user, ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'])

      if (!isSuperAdmin && !canReviewWorkflow) {
        if (!user || !user.id) {
          return []
        }
        if (args.authorId && Number(args.authorId) !== Number(user.id)) {
          return []
        }
      }

      const query = DetranWfDraft.query().orderBy('updatedAt', 'desc')

      if (args.state) {
        query.where('state', args.state)
      }
      if (!isSuperAdmin && !canReviewWorkflow && user && user.id) {
        query.where('authorId', user.id)
      } else if (args.authorId) {
        query.where('authorId', Number(args.authorId))
      }
      if (args.locale && String(args.locale).trim()) {
        query.whereRaw('LOWER(locale) = ?', [String(args.locale).trim().toLowerCase()])
      }
      if (args.limit) {
        query.limit(args.limit)
      }
      if (args.offset) {
        query.offset(args.offset)
      }

      let drafts = await query
      if (user && !isSuperAdmin) {
        drafts = drafts.filter(d => (
          isDraftAuthor(d, user) ||
          checkWorkflowAccess(user, ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'], { path: d.path, locale: d.locale })
        ))
      }
      return formatDraftsBatch(drafts)
    },

    /**
     * List pending tasks for current user
     */
    async pendingTasks(obj, args, context) {
      const user = getContextUser(context)
      if (!user) {
        return []
      }
      const isSuperAdmin = isSuperAdminUser(user)

      const query = DetranWfDraft.query().orderBy('updatedAt', 'desc')

      if (isSuperAdmin) {
        query.whereIn('state', [
          stateMachine.STATES.IN_REVIEW,
          stateMachine.STATES.AWAITING_APPROVAL,
          stateMachine.STATES.PERIODIC_REVIEW,
          stateMachine.STATES.CHANGES_REQUESTED
        ])
      } else {
        const canReview = checkWorkflowAccess(user, ['review:pages', 'manage:pages', 'manage:system'])
        const canApprove = checkWorkflowAccess(user, ['approve:pages', 'manage:pages', 'manage:system'])

        const reviewableStates = []
        if (canReview) {
          reviewableStates.push(stateMachine.STATES.IN_REVIEW, stateMachine.STATES.PERIODIC_REVIEW)
        }
        if (canApprove) {
          reviewableStates.push(stateMachine.STATES.AWAITING_APPROVAL)
        }

        query.where((builder) => {
          if (reviewableStates.length > 0) {
            builder.where((sub) => {
              sub.whereIn('state', reviewableStates)
                .andWhere('authorId', '!=', user.id)
            }).orWhere((sub) => {
              sub.where('state', stateMachine.STATES.CHANGES_REQUESTED)
                .andWhere('authorId', user.id)
            })
          } else {
            builder.where('state', stateMachine.STATES.CHANGES_REQUESTED)
              .andWhere('authorId', user.id)
          }
        })
      }

      if (args.limit) {
        query.limit(args.limit)
      }
      if (args.offset) {
        query.offset(args.offset)
      }

      const drafts = await query
      return formatDraftsBatch(drafts)
    },

    /**
     * Get workflow configuration and feature flag
     */
    async config() {
      return policiesService.getWorkflowConfig()
    },

    /**
     * List configured workflow policies
     */
    async policies() {
      return policiesService.listPolicies()
    },

    /**
     * Get effective policy for path
     */
    async policy(obj, args) {
      return policiesService.resolvePolicy(args.path)
    },

    /**
     * Check path availability, format validity, reserved prefixes, and collisions
     */
    async checkPathAvailability(obj, args, context) {
      const user = getContextUser(context)
      return checkPathAvailabilityUseCase({
        path: args.path,
        locale: args.locale,
        excludeDraftId: args.excludeDraftId,
        user
      })
    }
  },

  DetranWorkflowMutation: {
    /**
     * Save or create a draft
     */
    async saveDraft(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }

        const inputPath = typeof args.path === 'string' ? normalizePath(args.path) : args.path

        let targetDraftId = args.id
        if (!targetDraftId && inputPath) {
          const activeCandidates = await DetranWfDraft.query()
            .whereRaw('LOWER(path) = ?', [String(inputPath).toLowerCase()])
            .whereRaw('LOWER(locale) = ?', [resolveEffectiveLocale(args.locale)])
            .whereIn('state', [
              stateMachine.STATES.DRAFT,
              stateMachine.STATES.CHANGES_REQUESTED,
              stateMachine.STATES.IN_REVIEW,
              stateMachine.STATES.AWAITING_APPROVAL
            ])
            .orderBy('updatedAt', 'desc')
          for (const candidate of activeCandidates) {
            await hydrateDraftAuthorEmail(candidate)
            if (isDraftAuthor(candidate, user)) {
              targetDraftId = candidate.id
              break
            }
          }
        }

        let draft = targetDraftId ? await DetranWfDraft.query().findById(targetDraftId) : null
        if (targetDraftId && !draft) {
          throw new Error(`Draft #${targetDraftId} not found`)
        }

        // RBAC Check: creating/editing own draft requires write perms; inline review edit on in_review/awaiting_approval strictly requires reviewer/approver perms
        const isReviewEditableState = Boolean(
          draft && (draft.state === stateMachine.STATES.IN_REVIEW || draft.state === stateMachine.STATES.AWAITING_APPROVAL)
        )
        const requiredPerms = isReviewEditableState ?
          ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'] :
          ['write:drafts', 'write:pages', 'review:pages', 'approve:pages', 'manage:pages', 'manage:system']
        // Always bind access check to the existing draft's persisted path/locale to prevent path-spoofing IDOR
        const effectivePath = (draft && draft.path) || inputPath
        const effectiveLocale = resolveEffectiveLocale((draft && draft.locale) || args.locale)

        if (!checkWorkflowAccess(user, requiredPerms, { path: effectivePath, locale: effectiveLocale })) {
          throw new PermissionDeniedError('Permissão insuficiente para criar ou editar rascunho.')
        }

        if (!draft) {
          const pathValidation = validatePath(effectivePath)
          if (!pathValidation.valid) {
            throw new WorkflowError(
              pathValidation.reason || 'Caminho de página inválido.',
              pathValidation.code || 'INVALID_PATH'
            )
          }
        }

        if (draft && draft.authorId) {
          await hydrateDraftAuthorEmail(draft)
        }

        if (draft && !isReviewEditableState && draft.authorId) {
          if (!isDraftAuthor(draft, user) && !checkWorkflowAccess(user, ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'], { path: effectivePath, locale: effectiveLocale })) {
            throw new PermissionDeniedError('Apenas o autor do rascunho ou um revisor autorizado pode editar este rascunho.')
          }
        }

        if (draft && draft.pageId && args.pageId && Number(args.pageId) !== Number(draft.pageId)) {
          throw new PermissionDeniedError('Não é permitido alterar o vínculo de página (pageId) de um rascunho existente.')
        }

        const effectivePolicy = await policiesService.resolvePolicy(effectivePath)
        const lockTwoLevels = Boolean(
          draft &&
          draft.approvalMode === '2_levels' &&
          [stateMachine.STATES.IN_REVIEW, stateMachine.STATES.AWAITING_APPROVAL].includes(draft.state)
        )
        const requestedApprovalMode = lockTwoLevels ?
          '2_levels' :
          (args.approvalMode || (draft && draft.approvalMode))
        const approvalMode = policiesService.normalizeApprovalMode(requestedApprovalMode, effectivePolicy)

        let resolvedPageId = args.pageId || (draft && draft.pageId) || null
        let resolvedBaseHash = args.baseHash || (draft && draft.baseHash) || null
        if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.pages && typeof WIKI.models.pages.query === 'function') {
          let livePage = null
          let lookupPerformed = false
          try {
            if (resolvedPageId) {
              lookupPerformed = true
              const pq = WIKI.models.pages.query()
              livePage = typeof pq.findById === 'function' ?
                await pq.findById(resolvedPageId) :
                await pq.where({ id: resolvedPageId }).first()
            } else if (effectivePath) {
              const pq = WIKI.models.pages.query()
              if (pq && (typeof pq.whereRaw === 'function' || typeof pq.where === 'function')) {
                const candidates = typeof pq.whereRaw === 'function' ?
                  await pq.whereRaw('LOWER(path) = ?', [String(effectivePath).toLowerCase()]) :
                  await pq.where({ path: effectivePath })
                const list = Array.isArray(candidates) ? candidates : (candidates ? [candidates] : [])
                const normLocale = String(effectiveLocale).toLowerCase()
                livePage = list.find(p => p && (!p.localeCode || String(p.localeCode).toLowerCase() === normLocale)) || null
              }
            }
          } catch {
            // Ignored if pages table/model differs in mock
          }

          if (resolvedPageId && lookupPerformed) {
            if (
              !livePage ||
              String(livePage.path || '').toLowerCase() !== String(effectivePath || '').toLowerCase() ||
              (livePage.localeCode && String(livePage.localeCode).toLowerCase() !== String(effectiveLocale).toLowerCase())
            ) {
              throw new PermissionDeniedError('Página vinculada (pageId) não corresponde ao caminho ou idioma do rascunho.')
            }
            resolvedBaseHash = resolvedBaseHash || livePage.hash || null
          } else if (livePage) {
            resolvedPageId = resolvedPageId || livePage.id
            resolvedBaseHash = resolvedBaseHash || livePage.hash || null
          }
        }

        if (draft) {
          await stateMachine.executeTransition(draft, stateMachine.ACTIONS.SAVE_DRAFT, user)

          const patchData = {
            pageId: resolvedPageId || draft.pageId || null,
            baseHash: resolvedBaseHash || draft.baseHash || null,
            title: args.title !== undefined ? args.title : draft.title,
            description: args.description !== undefined ? args.description : draft.description,
            content: args.content !== undefined ? args.content : draft.content,
            contentType: args.contentType || draft.contentType,
            editorKey: args.editorKey || draft.editorKey,
            tags: args.tags || draft.tags,
            approvalMode
          }
          if (args.decisions !== undefined) {
            patchData.decisions = args.decisions
          }
          if (!draft.authorId && user && user.id) {
            patchData.authorId = user.id
          }
          await draft.$query().patch(patchData)
          draft = await DetranWfDraft.query().findById(targetDraftId)
        } else {
          draft = await DetranWfDraft.query().insert({
            pageId: resolvedPageId,
            path: effectivePath,
            locale: effectiveLocale,
            title: args.title,
            description: args.description || null,
            content: args.content,
            contentType: args.contentType || 'markdown',
            editorKey: args.editorKey || 'markdown',
            tags: args.tags || [],
            decisions: args.decisions || '{}',
            approvalMode,
            currentLevel: 1,
            authorId: user.id,
            baseHash: resolvedBaseHash
          })
        }

        const formatted = await formatDraft(draft)
        return {
          responseResult: graphHelper.generateSuccess('Rascunho salvo com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Submit draft for review
     */
    async submit(obj, args, context) {
      try {
        const user = getContextUser(context)
        const formatted = await submitDraftUseCase({
          id: args.id,
          approvalMode: args.approvalMode,
          comment: args.comment,
          user
        })
        logUserActivity({
          req: context && context.req,
          user,
          event: 'WORKFLOW_SUBMITTED',
          category: 'workflow',
          action: 'submit',
          outcome: 'success',
          locale: formatted && formatted.locale,
          target: `draft:${args.id}`,
          details: {
            draftId: Number(args.id),
            path: formatted && formatted.path,
            approvalMode: formatted && formatted.approvalMode,
            state: formatted && formatted.state
          }
        })
        return {
          responseResult: graphHelper.generateSuccess('Documento submetido para revisão com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Retract submitted draft back to editable draft (Author or Admin only)
     */
    async retract(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }
        const draft = await DetranWfDraft.query().findById(args.id)
        if (!draft) {
          throw new Error(`Draft #${args.id} not found`)
        }

        if (!checkWorkflowAccess(user, ['write:drafts', 'write:pages', 'manage:pages', 'manage:system'], { path: draft.path, locale: draft.locale })) {
          throw new PermissionDeniedError('Permissão insuficiente para retratar rascunho.')
        }

        const result = await stateMachine.executeTransition(
          draft,
          stateMachine.ACTIONS.RETRACT,
          user,
          { comment: args.comment }
        )

        eventsDispatcher.dispatch('wf:retracted', { draft: result.draft, user, comment: args.comment })

        const formatted = await formatDraft(result.draft)
        logUserActivity({
          req: context && context.req,
          user,
          event: 'WORKFLOW_RETRACTED',
          category: 'workflow',
          action: 'retract',
          outcome: 'success',
          locale: formatted && formatted.locale,
          target: `draft:${args.id}`,
          details: {
            draftId: Number(args.id),
            path: formatted && formatted.path,
            state: formatted && formatted.state
          }
        })
        return {
          responseResult: graphHelper.generateSuccess('Documento puxado de volta para edição com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Request adjustments
     */
    async requestChanges(obj, args, context) {
      try {
        const user = getContextUser(context)
        const formatted = await requestChangesUseCase({
          id: args.id,
          comment: args.comment,
          user
        })
        logUserActivity({
          req: context && context.req,
          user,
          event: 'WORKFLOW_CHANGES_REQUESTED',
          category: 'workflow',
          action: 'reject',
          outcome: 'success',
          locale: formatted && formatted.locale,
          target: `draft:${args.id}`,
          details: {
            draftId: Number(args.id),
            path: formatted && formatted.path,
            state: formatted && formatted.state
          }
        })
        return {
          responseResult: graphHelper.generateSuccess('Ajustes solicitados ao autor com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Define target publication path for a new document draft
     */
    async setTargetPath(obj, args, context) {
      try {
        const user = getContextUser(context)
        const formatted = await setTargetPathUseCase({
          id: args.id,
          targetPath: args.targetPath,
          targetLocale: args.targetLocale,
          user
        })
        return {
          responseResult: graphHelper.generateSuccess('Caminho de publicação definido com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Approve Step 1
     */
    async approveStep(obj, args, context) {
      try {
        const user = getContextUser(context)
        const formatted = await approveStepUseCase({
          id: args.id,
          comment: args.comment,
          targetPath: args.targetPath,
          user
        })
        logUserActivity({
          req: context && context.req,
          user,
          event: 'WORKFLOW_STEP_APPROVED',
          category: 'workflow',
          action: 'approve',
          outcome: 'success',
          locale: formatted && formatted.locale,
          target: `draft:${args.id}`,
          details: {
            draftId: Number(args.id),
            path: formatted && formatted.path,
            state: formatted && formatted.state
          }
        })
        return {
          responseResult: graphHelper.generateSuccess('Nível 1 aprovado com sucesso. Encaminhado para homologação final.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Publish document officially
     */
    async publish(obj, args, context) {
      try {
        const user = getContextUser(context)
        const { draft: formatted, pageId } = await publishDraftUseCase({
          id: args.id,
          comment: args.comment,
          targetPath: args.targetPath,
          user
        })
        logUserActivity({
          req: context && context.req,
          user,
          event: 'WORKFLOW_PUBLISHED',
          category: 'workflow',
          action: 'publish',
          outcome: 'success',
          locale: formatted && formatted.locale,
          target: `page:${pageId || (formatted && formatted.path) || args.id}`,
          details: {
            draftId: Number(args.id),
            pageId: pageId || null,
            path: formatted && formatted.path,
            state: formatted && formatted.state
          }
        })
        return {
          responseResult: graphHelper.generateSuccess('Documento publicado oficialmente com sucesso.'),
          draft: formatted,
          pageId
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Add line-anchored review comment
     */
    async addComment(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }
        const draft = await DetranWfDraft.query().findById(args.draftId)
        if (!draft) {
          throw new Error(`Draft #${args.draftId} not found`)
        }
        if (!checkWorkflowAccess(user, ['write:drafts', 'write:pages', 'review:pages', 'approve:pages', 'manage:pages', 'manage:system'], { path: draft.path, locale: draft.locale })) {
          throw new PermissionDeniedError('Permissão insuficiente para comentar neste rascunho.')
        }
        const comment = await DetranWfComment.query().insert({
          draftId: args.draftId,
          userId: user.id,
          lineNumber: args.lineNumber || null,
          anchorText: args.anchorText || null,
          body: args.body,
          resolved: false
        })
        comment.userName = user.name || 'Servidor'

        return {
          responseResult: graphHelper.generateSuccess('Comentário registrado com sucesso.'),
          comment
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Toggle comment resolution
     */
    async resolveComment(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }

        const comment = await DetranWfComment.query().findById(args.id)
        if (!comment) {
          throw new Error(`Comment #${args.id} not found`)
        }

        const draft = comment.draftId ? await DetranWfDraft.query().findById(comment.draftId) : null
        if (!draft) {
          throw new Error(`Draft for Comment #${args.id} not found`)
        }

        await hydrateDraftAuthorEmail(draft)
        const isAuthor = isDraftAuthor(draft, user)
        const isCommentAuthor = Boolean(comment.userId && Number(comment.userId) === Number(user.id))
        const canReviewDraft = checkWorkflowAccess(
          user,
          ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'],
          { path: draft.path, locale: draft.locale }
        )

        if (
          !canReviewDraft &&
          !(isAuthor && checkWorkflowAccess(user, ['write:drafts', 'write:pages'], { path: draft.path, locale: draft.locale })) &&
          !(isCommentAuthor && checkWorkflowAccess(user, ['write:drafts', 'write:pages'], { path: draft.path, locale: draft.locale }))
        ) {
          throw new PermissionDeniedError('Permissão insuficiente para alterar status de comentário neste rascunho.')
        }

        let parsedAnchor = null
        if (comment.anchorText) {
          try {
            const parsed = JSON.parse(comment.anchorText)
            if (parsed && typeof parsed === 'object') {
              parsedAnchor = parsed
            }
          } catch {}
        }

        const hasExplicitDecision = typeof args.decision === 'string' && args.decision.length > 0
        const isRedactionItem = Boolean(parsedAnchor && parsedAnchor.type === 'redaction')

        if (hasExplicitDecision || isRedactionItem) {
          if (draft.state === stateMachine.STATES.PUBLISHED || draft.state === stateMachine.STATES.ARCHIVED) {
            throw new InvalidTransitionError(draft.state, 'resolve_comment_decision', 'Não é possível decidir alterações em um documento já publicado ou arquivado.')
          }
          if (isAuthor && !isSuperAdminUser(user)) {
            throw new PermissionDeniedError('O autor não pode aceitar ou recusar as alterações que ele mesmo realizou.')
          }
          if (!canReviewDraft) {
            throw new PermissionDeniedError('Permissão de revisor ou aprovador necessária para decidir sobre alterações.')
          }
        }

        const patchData = { resolved: args.resolved }
        if (parsedAnchor) {
          parsedAnchor.status = args.decision || (args.resolved ? 'accepted' : 'pending')
          if (args.resolved) {
            parsedAnchor.reviewedAt = new Date().toISOString()
          } else {
            delete parsedAnchor.reviewedAt
          }
          patchData.anchorText = JSON.stringify(parsedAnchor)
        }

        await comment.$query().patch(patchData)
        const status = graphHelper.generateSuccess('Status do comentário atualizado.')
        return {
          ...status,
          responseResult: status
        }
      } catch (err) {
        const errStatus = graphHelper.generateError(err, false)
        return {
          ...errStatus,
          responseResult: errStatus
        }
      }
    },

    /**
     * Persist reviewer decision on a diff suggestion
     */
    async setSuggestionDecision(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }

        const draft = await DetranWfDraft.query().findById(args.draftId)
        if (!draft) {
          throw new Error(`Draft #${args.draftId} not found`)
        }

        if (draft.state === stateMachine.STATES.PUBLISHED || draft.state === stateMachine.STATES.ARCHIVED) {
          throw new InvalidTransitionError(draft.state, 'set_suggestion_decision', 'Não é possível decidir alterações em um documento já publicado ou arquivado.')
        }
        await hydrateDraftAuthorEmail(draft)
        if (isDraftAuthor(draft, user) && !isSuperAdminUser(user)) {
          throw new PermissionDeniedError('O autor não pode aceitar ou recusar as alterações que ele mesmo realizou.')
        }
        if (!checkWorkflowAccess(user, ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'], { path: draft.path, locale: draft.locale })) {
          throw new PermissionDeniedError('Permissão de revisor ou aprovador necessária para decidir sobre alterações.')
        }

        let currentDecisions = {}
        if (draft.decisions) {
          try {
            currentDecisions = typeof draft.decisions === 'string' ? JSON.parse(draft.decisions) : draft.decisions
          } catch {
            currentDecisions = {}
          }
        }

        if (!currentDecisions._timestamps || typeof currentDecisions._timestamps !== 'object') {
          currentDecisions._timestamps = {}
        }

        if (args.decision === 'pending') {
          delete currentDecisions[args.suggestionId]
          delete currentDecisions._timestamps[args.suggestionId]
          if (Object.keys(currentDecisions._timestamps).length === 0) {
            delete currentDecisions._timestamps
          }
        } else {
          currentDecisions[args.suggestionId] = args.decision
          currentDecisions._timestamps[args.suggestionId] = new Date().toISOString()
        }

        const patchData = {
          decisions: JSON.stringify(currentDecisions)
        }
        if (typeof args.content === 'string' && args.content.length > 0) {
          patchData.content = args.content
        }

        await draft.$query().patch(patchData)
        const updated = await DetranWfDraft.query().findById(args.draftId)
        const formatted = await formatDraft(updated)

        return {
          responseResult: graphHelper.generateSuccess('Decisão sobre alteração registrada com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Revalidate periodic review validity
     */
    async revalidate(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }
        if (!checkWorkflowAccess(user, ['approve:pages', 'manage:pages'])) {
          throw new PermissionDeniedError('Permissão de aprovador necessária para revalidar normativo.')
        }

        const draft = await DetranWfDraft.query().findById(args.id)
        if (!draft) {
          throw new Error(`Draft #${args.id} not found`)
        }

        const policy = await policiesService.resolvePolicy(draft.path)
        const result = await stateMachine.executeTransition(
          draft,
          stateMachine.ACTIONS.REVALIDATE,
          user,
          { comment: args.comment, reviewIntervalDays: policy.reviewIntervalDays }
        )

        eventsDispatcher.dispatch('wf:revalidated', { draft: result.draft, user, comment: args.comment })

        const formatted = await formatDraft(result.draft)
        logUserActivity({
          req: context && context.req,
          user,
          event: 'WORKFLOW_REVALIDATED',
          category: 'workflow',
          action: 'revalidate',
          outcome: 'success',
          locale: formatted && formatted.locale,
          target: `draft:${args.id}`,
          details: {
            draftId: Number(args.id),
            path: formatted && formatted.path,
            state: formatted && formatted.state
          }
        })
        return {
          responseResult: graphHelper.generateSuccess('Vigência revalidada com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Archive document
     */
    async archive(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user) {
          throw new PermissionDeniedError('Acesso não autenticado. Faça login para continuar.')
        }
        if (!checkWorkflowAccess(user, ['manage:pages'])) {
          throw new PermissionDeniedError('Permissão de gestor de conteúdo necessária para arquivar.')
        }

        const draft = await DetranWfDraft.query().findById(args.id)
        if (!draft) {
          throw new Error(`Draft #${args.id} not found`)
        }

        const result = await stateMachine.executeTransition(
          draft,
          stateMachine.ACTIONS.ARCHIVE,
          user,
          { comment: args.comment }
        )

        const formatted = await formatDraft(result.draft)
        return {
          responseResult: graphHelper.generateSuccess('Documento arquivado com sucesso.'),
          draft: formatted
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Set workflow configuration / feature flag
     */
    async setConfig(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user || !checkWorkflowAccess(user, ['manage:system'])) {
          throw new PermissionDeniedError('Permissão de administrador necessária para alterar configurações.')
        }

        const config = await policiesService.setWorkflowConfig(args)
        return {
          responseResult: graphHelper.generateSuccess('Configurações de workflow atualizadas com sucesso.'),
          config
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Create or update workflow policy
     */
    async setPolicy(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user || !checkWorkflowAccess(user, ['manage:system'])) {
          throw new PermissionDeniedError('Permissão de administrador necessária para configurar políticas.')
        }

        const policy = await policiesService.setPolicy(args)
        return {
          responseResult: graphHelper.generateSuccess('Política de workflow salva com sucesso.'),
          policy
        }
      } catch (err) {
        return graphHelper.generateError(err)
      }
    },

    /**
     * Delete workflow policy
     */
    async deletePolicy(obj, args, context) {
      try {
        const user = getContextUser(context)
        if (!user || !checkWorkflowAccess(user, ['manage:system'])) {
          throw new PermissionDeniedError('Permissão de administrador necessária para excluir políticas.')
        }

        await policiesService.deletePolicy(args.id)
        return graphHelper.generateSuccess('Política de workflow removida com sucesso.')
      } catch (err) {
        return graphHelper.generateError(err)
      }
    }
  },
  DetranWorkflowComment: {
    async userName(obj) {
      if (obj.userName) return obj.userName
      if (obj.userId && typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.users) {
        try {
          const u = await WIKI.models.users.query().findById(obj.userId)
          if (u) return u.name || u.email
        } catch (e) {}
      }
      return `Usuário #${obj.userId}`
    }
  },
  DetranWorkflowEvent: {
    async userName(obj) {
      if (obj.userName) return obj.userName
      if (obj.userId && typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.users) {
        try {
          const u = await WIKI.models.users.query().findById(obj.userId)
          if (u) return u.name || u.email
        } catch (e) {}
      }
      return `Usuário #${obj.userId}`
    }
  }
}
