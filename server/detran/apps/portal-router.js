const express = require('express')
const { checkWorkflowAccess } = require('../workflow/use-cases')
const { logSecurityAuditEvent, extractClientIp } = require('../../helpers/security-audit-logger')
const { getPortalSettings, updatePortalSettings } = require('./service')
const DetranUserProfile = require('../../models/detranUserProfile')

/* global WIKI */

const router = express.Router()

function getAuthenticatedUser(req) {
  if (!req || !req.user || req.user.id === undefined || req.user.id === null) {
    return null
  }
  if (typeof req.user.id === 'boolean' || (typeof req.user.id === 'string' && !req.user.id.trim())) {
    return null
  }
  const numericId = Number(req.user.id)
  if (!Number.isFinite(numericId) || numericId <= 0 || numericId === 2) {
    return null
  }
  return req.user
}

function isSystemAdmin(user) {
  return Boolean(checkWorkflowAccess(user, ['manage:system']))
}

/**
 * GET /api/detran/portal
 * Returns Home Portal institutional settings and authenticated user profile (including jobTitle).
 */
router.get('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const portal = await getPortalSettings()

    let userProfile = {
      id: Number(user.id),
      name: user.name || '',
      email: user.email || '',
      jobTitle: user.jobTitle || '',
      department: user.location || '',
      avatarUrl: user.pictureUrl && user.pictureUrl !== 'internal' ? user.pictureUrl : ''
    }

    if (typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.users && typeof WIKI.models.users.query === 'function') {
      try {
        const dbUser = await WIKI.models.users.query()
          .select('id', 'name', 'email', 'jobTitle')
          .findById(Number(user.id))
        if (dbUser) {
          userProfile = {
            ...userProfile,
            id: Number(dbUser.id),
            name: dbUser.name || userProfile.name,
            email: dbUser.email || userProfile.email,
            jobTitle: dbUser.jobTitle || ''
          }
        }
      } catch (userErr) {
        // Fallback seguro para dados presentes em req.user
      }
    }

    try {
      const extProfile = await DetranUserProfile.query()
        .select('jobTitle', 'department', 'avatarUrl', 'onboardingStatus')
        .where('userId', Number(user.id))
        .first()
      if (extProfile) {
        if (extProfile.jobTitle) userProfile.jobTitle = extProfile.jobTitle
        if (extProfile.department) userProfile.department = extProfile.department
        if (extProfile.avatarUrl) userProfile.avatarUrl = extProfile.avatarUrl
        userProfile.onboardingStatus = extProfile.onboardingStatus || 'pending'
      }
    } catch (extErr) {
      // Fallback silencioso caso tabela ainda não exista em testes isolados
    }

    return res.json({
      ok: true,
      portal,
      user: userProfile
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar configurações do portal.' })
  }
})

async function handleUpdatePortal(req, res) {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária.' })
  }

  try {
    const portal = await updatePortalSettings(req.body || {}, user)

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_PORTAL_SETTINGS_UPDATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: 'detranPortalSettings:home',
      outcome: 'success',
      details: {
        hasWelcomeTitle: Boolean(portal.welcomeTitle),
        homeLayout: portal.homeLayout,
        homeCardSizes: portal.homeCardSizes
      }
    })

    return res.json({
      ok: true,
      portal
    })
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Dados inválidos.' })
  }
}

router.put('/', handleUpdatePortal)
router.patch('/', handleUpdatePortal)

module.exports = router
