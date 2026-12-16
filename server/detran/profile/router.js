const express = require('express')
const multer = require('multer')
const { logSecurityAuditEvent, extractClientIp } = require('../../helpers/security-audit-logger')
const { invalidateUserTelemetryCache, setCachedUserTelemetry } = require('../../helpers/user-activity-logger')
const {
  AVATAR_MAX_BYTES,
  decodeAvatarDataUrl,
  getMyProfilePayload,
  saveUserProfile,
  skipUserOnboarding,
  saveUserAvatarUpload,
  readAvatarBinary,
  fetchPublicBirthdays
} = require('./service')

const profileRouter = express.Router()
const birthdaysRouter = express.Router()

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

function avatarUploadMiddleware(req, res, next) {
  const contentType = String((req.headers && req.headers['content-type']) || '').toLowerCase()
  if (contentType.includes('multipart/form-data')) {
    const upload = multer({
      storage: multer.memoryStorage(),
      limits: {
        fileSize: AVATAR_MAX_BYTES,
        files: 1
      }
    }).any()

    return upload(req, res, err => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ ok: false, error: 'A foto de perfil deve ter no máximo 2 MB.' })
        }
        return res.status(400).json({ ok: false, error: err.message || 'Erro ao processar arquivo de avatar.' })
      }
      return next()
    })
  }
  return express.json({ limit: '3mb' })(req, res, err => {
    if (err) {
      return res.status(400).json({ ok: false, error: 'Payload de imagem inválido ou excede o limite de 2 MB.' })
    }
    return next()
  })
}

/**
 * GET /api/detran/profile/me
 * Returns authenticated user's extended profile, onboarding status, active sectors,
 * preset avatars, and suggested interest topics.
 */
profileRouter.get('/me', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const data = await getMyProfilePayload(user)
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate')
    return res.json({
      ok: true,
      ...data
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar perfil do usuário.' })
  }
})

/**
 * PUT /api/detran/profile/me
 * Creates or updates authenticated user's extended profile and onboarding completion.
 */
profileRouter.put('/me', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const body = req.body || {}
    const { profile, jwt } = await saveUserProfile(user, body)

    invalidateUserTelemetryCache(user.id)
    setCachedUserTelemetry(user.id, {
      userSector: profile.department || user.location || null,
      userJobTitle: profile.jobTitle || user.jobTitle || null
    })

    logSecurityAuditEvent({
      req,
      user,
      event: body.completeOnboarding ? 'DETRAN_ONBOARDING_COMPLETED' : 'DETRAN_PROFILE_UPDATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranUserProfile:${user.id}`,
      outcome: 'success',
      details: {
        onboardingStatus: profile.onboardingStatus,
        hasBirthDate: Boolean(profile.birthDate),
        showBirthday: Boolean(profile.showBirthday),
        hasSector: Boolean(profile.sectorId || profile.department)
      }
    })

    return res.json({
      ok: true,
      profile,
      ...(jwt ? { jwt } : {})
    })
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Dados inválidos para salvar o perfil.' })
  }
})

/**
 * POST /api/detran/profile/onboarding/skip
 * Marks the user's onboarding as skipped so the modal does not auto-open again.
 */
profileRouter.post('/onboarding/skip', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const { profile } = await skipUserOnboarding(user)

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_ONBOARDING_SKIPPED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranUserProfile:${user.id}`,
      outcome: 'success',
      details: { onboardingStatus: profile.onboardingStatus }
    })

    return res.json({
      ok: true,
      profile
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao registrar dispensa do onboarding.' })
  }
})

/**
 * POST /api/detran/profile/avatar
 * Uploads a profile avatar (JPG, PNG or WebP up to 2MB) via multipart/form-data or base64 dataUrl.
 */
profileRouter.post('/avatar', avatarUploadMiddleware, async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    let buffer = null
    if (Array.isArray(req.files) && req.files.length > 0 && Buffer.isBuffer(req.files[0].buffer)) {
      buffer = req.files[0].buffer
    } else if (req.file && Buffer.isBuffer(req.file.buffer)) {
      buffer = req.file.buffer
    } else if (req.body && typeof req.body.dataUrl === 'string') {
      buffer = decodeAvatarDataUrl(req.body.dataUrl)
    }

    if (!buffer) {
      return res.status(400).json({ ok: false, error: 'Nenhum arquivo de imagem recebido.' })
    }

    const result = await saveUserAvatarUpload(user, { buffer })

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_AVATAR_UPLOADED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranUserAvatar:${user.id}`,
      outcome: 'success',
      details: {
        filename: result.filename,
        mimeType: result.mimeType,
        size: result.size
      }
    })

    return res.status(200).json({
      ok: true,
      avatarUrl: result.avatarUrl,
      mimeType: result.mimeType,
      size: result.size,
      ...(result.jwt ? { jwt: result.jwt } : {})
    })
  } catch (err) {
    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_AVATAR_UPLOAD_BLOCKED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranUserAvatar:${user.id}`,
      outcome: 'blocked',
      details: { reason: err.message || 'invalid_avatar' }
    })
    return res.status(400).json({ ok: false, error: err.message || 'Não foi possível enviar a foto de perfil.' })
  }
})

/**
 * GET /api/detran/profile/avatars/:filename
 * Serves uploaded raster avatars strictly to authenticated intranet users.
 */
profileRouter.get('/avatars/:filename', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const file = await readAvatarBinary(req.params.filename)
    if (!file) {
      return res.status(404).json({ ok: false, error: 'Avatar não encontrado.' })
    }
    res.set('Content-Type', file.mimeType)
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Cache-Control', 'private, max-age=86400')
    return res.status(200).send(file.buffer)
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar imagem de avatar.' })
  }
})

/**
 * GET /api/detran/birthdays
 * Returns public birthdays for today and the current (or requested) month,
 * respecting showBirthday = true and NEVER exposing birthYear / birthDate.
 */
birthdaysRouter.get('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const requestedMonth = req.query && req.query.month ? req.query.month : null
    const payload = await fetchPublicBirthdays({ requestedMonth })
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate')
    return res.json({
      ok: true,
      ...payload
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar aniversariantes.' })
  }
})

module.exports = {
  profileRouter,
  birthdaysRouter
}
