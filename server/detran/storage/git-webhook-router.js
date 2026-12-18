const express = require('express')
const _ = require('lodash')
const { logSecurityAuditEvent } = require('../../helpers/security-audit-logger')
const { logUserActivity } = require('../../helpers/user-activity-logger')
const { verifyWebhookAuthorization } = require('./git-sync-helpers')

/* global WIKI */

/**
 * Resolve active Git storage target and configuration from global WIKI runtime or injected overrides.
 *
 * @param {Object} [deps]
 * @returns {Object|null}
 */
function resolveActiveGitTarget(deps = {}) {
  if (typeof deps.getGitTarget === 'function') {
    return deps.getGitTarget()
  }
  const targets = _.get(global, 'WIKI.models.storage.targets', [])
  if (!Array.isArray(targets)) return null
  return _.find(targets, t => t && t.key === 'git' && t.isEnabled && t.fn) || null
}

/**
 * Build Express router exposing authenticated Git webhook and admin manual sync endpoints.
 *
 * @param {Object} [deps]
 * @returns {express.Router}
 */
function createGitWebhookRouter(deps = {}) {
  const router = express.Router()

  /**
   * POST /api/detran/storage/git/webhook
   * Validates GitHub HMAC SHA-256 signature (`X-Hub-Signature-256`) or shared token (`X-Webhook-Token`)
   * and triggers immediate serialized Git <-> Intranet synchronization.
   */
  router.post('/webhook', async (req, res) => {
    const gitTarget = resolveActiveGitTarget(deps)
    if (!gitTarget || !gitTarget.fn || typeof gitTarget.fn.sync !== 'function') {
      return res.status(403).json({
        ok: false,
        error: 'Módulo de armazenamento Git não está ativo.'
      })
    }

    const configuredSecret = String(
      (gitTarget.fn.config && gitTarget.fn.config.webhookSecret) ||
      process.env.DETRAN_GIT_WEBHOOK_SECRET ||
      ''
    ).trim()

    const authResult = verifyWebhookAuthorization({
      rawBody: req.rawBody !== undefined ? req.rawBody : req.body,
      headers: req.headers,
      configuredSecret
    })

    if (!authResult.ok) {
      logSecurityAuditEvent({
        event: 'GIT_WEBHOOK_REJECTED',
        req,
        target: 'storage:git',
        outcome: 'denied',
        details: { reason: authResult.reason }
      })
      return res.status(authResult.status).json({
        ok: false,
        error: authResult.reason === 'webhook_not_configured' ?
          'Segredo do webhook Git não configurado.' :
          'Assinatura ou token de webhook inválido.'
      })
    }

    const ghEvent = String(req.headers['x-github-event'] || 'push').trim().toLowerCase()
    if (ghEvent === 'ping') {
      return res.json({ ok: true, event: 'ping', pong: true })
    }

    const configuredBranch = String((gitTarget.fn.config && gitTarget.fn.config.branch) || '').trim()
    const payloadRef = req.body && typeof req.body.ref === 'string' ? req.body.ref.trim() : ''
    if (configuredBranch && payloadRef && payloadRef.startsWith('refs/heads/')) {
      const pushedBranch = payloadRef.slice('refs/heads/'.length)
      if (pushedBranch !== configuredBranch) {
        return res.json({
          ok: true,
          skipped: true,
          reason: 'different_branch',
          expectedBranch: configuredBranch,
          pushedBranch
        })
      }
    }

    try {
      const syncResult = await gitTarget.fn.sync()

      if (typeof deps.updateStorageStatus === 'function') {
        await deps.updateStorageStatus('operational', '')
      } else if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.storage) {
        await WIKI.models.storage.query().patch({
          state: {
            status: 'operational',
            message: '',
            lastAttempt: new Date().toISOString()
          }
        }).where('key', 'git')
      }

      logSecurityAuditEvent({
        event: 'GIT_WEBHOOK_SYNCED',
        req,
        target: 'storage:git',
        outcome: 'success',
        details: {
          event: ghEvent,
          ref: payloadRef || null,
          beforeHead: syncResult && syncResult.beforeHead ? syncResult.beforeHead : null,
          afterHead: syncResult && syncResult.afterHead ? syncResult.afterHead : null
        }
      })

      return res.json({
        ok: true,
        synced: true,
        beforeHead: (syncResult && syncResult.beforeHead) || null,
        afterHead: (syncResult && syncResult.afterHead) || null
      })
    } catch (err) {
      if (typeof deps.updateStorageStatus === 'function') {
        await deps.updateStorageStatus('error', err.message).catch(() => {})
      } else if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.storage) {
        await WIKI.models.storage.query().patch({
          state: {
            status: 'error',
            message: err.message,
            lastAttempt: new Date().toISOString()
          }
        }).where('key', 'git').catch(() => {})
      }

      logSecurityAuditEvent({
        event: 'GIT_WEBHOOK_SYNC_FAILED',
        req,
        target: 'storage:git',
        outcome: 'failure',
        details: { error: err.message }
      })

      return res.status(500).json({
        ok: false,
        error: 'Falha ao executar sincronização Git.'
      })
    }
  })

  /**
   * POST /api/detran/storage/git/sync
   * Admin-only manual sync trigger (requires `manage:system`).
   */
  router.post('/sync', async (req, res) => {
    const user = req.user
    const canManage = user && Number(user.id) !== 2 &&
      typeof WIKI !== 'undefined' && WIKI.auth && typeof WIKI.auth.checkAccess === 'function' &&
      WIKI.auth.checkAccess(user, ['manage:system'])

    if (!canManage) {
      return res.status(403).json({
        ok: false,
        error: 'Permissão administrativa necessária para sincronização manual.'
      })
    }

    const gitTarget = resolveActiveGitTarget(deps)
    if (!gitTarget || !gitTarget.fn || typeof gitTarget.fn.sync !== 'function') {
      return res.status(400).json({
        ok: false,
        error: 'Módulo de armazenamento Git não está habilitado.'
      })
    }

    try {
      const syncResult = await gitTarget.fn.sync()
      logUserActivity({
        req,
        user,
        event: 'GIT_MANUAL_SYNC_TRIGGERED',
        category: 'admin',
        action: 'sync',
        outcome: 'success',
        target: 'storage:git',
        details: {
          beforeHead: (syncResult && syncResult.beforeHead) || null,
          afterHead: (syncResult && syncResult.afterHead) || null
        }
      })
      return res.json({
        ok: true,
        synced: true,
        beforeHead: (syncResult && syncResult.beforeHead) || null,
        afterHead: (syncResult && syncResult.afterHead) || null
      })
    } catch (err) {
      return res.status(500).json({
        ok: false,
        error: err.message || 'Falha ao sincronizar repositório Git.'
      })
    }
  })

  return router
}

module.exports = createGitWebhookRouter()
module.exports.createGitWebhookRouter = createGitWebhookRouter
