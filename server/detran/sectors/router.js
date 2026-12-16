const express = require('express')
const DetranSector = require('../../models/detranSector')
const { checkWorkflowAccess } = require('../workflow/use-cases')
const { logSecurityAuditEvent, extractClientIp } = require('../../helpers/security-audit-logger')
const {
  validateAndSanitizeSectorInput,
  serializeSector
} = require('./service')

const router = express.Router()

function getAuthenticatedUser(req) {
  if (!req || !req.user || Number(req.user.id) <= 0 || Number(req.user.id) === 2) {
    return null
  }
  return req.user
}

function isSystemAdmin(user) {
  return Boolean(checkWorkflowAccess(user, ['manage:system']))
}

/**
 * GET /api/detran/sectors
 * Lists active institutional sectors for authenticated users (onboarding, announcements, profile),
 * or all sectors (including inactive) for manage:system when ?includeInactive=1.
 */
router.get('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const canManage = isSystemAdmin(user)
    const includeInactive = canManage && (req.query.includeInactive === '1' || req.query.includeInactive === 'true')

    let query = DetranSector.query()
      .orderBy('sortOrder', 'asc')
      .orderBy('name', 'asc')

    if (!includeInactive) {
      query = query.where('isActive', true)
    }

    const rows = await query
    return res.json({
      ok: true,
      sectors: rows.map(serializeSector)
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar setores cadastrados.' })
  }
})

/**
 * POST /api/detran/sectors
 * Creates a new institutional sector (manage:system only).
 */
router.post('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária para gerenciar setores.' })
  }

  try {
    const clean = validateAndSanitizeSectorInput(req.body || {})
    const duplicate = await DetranSector.query()
      .whereRaw('LOWER(name) = ?', [clean.name.toLowerCase()])
      .first()
    if (duplicate) {
      return res.status(409).json({ ok: false, error: 'Já existe um setor cadastrado com este nome.' })
    }

    const created = await DetranSector.query().insert(clean)

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_SECTOR_CREATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranSector:${created.id}`,
      outcome: 'success',
      details: { name: created.name, acronym: created.acronym, isActive: created.isActive }
    })

    return res.status(201).json({ ok: true, sector: serializeSector(created) })
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Dados inválidos para cadastro do setor.' })
  }
})

/**
 * PUT /api/detran/sectors/:id
 * Updates an existing institutional sector (manage:system only).
 */
router.put('/:id', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária para gerenciar setores.' })
  }

  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ ok: false, error: 'ID inválido.' })
  }

  try {
    const existing = await DetranSector.query().findById(id)
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Setor não encontrado.' })
    }

    const clean = validateAndSanitizeSectorInput(req.body || {})
    const duplicate = await DetranSector.query()
      .whereRaw('LOWER(name) = ?', [clean.name.toLowerCase()])
      .whereNot('id', id)
      .first()
    if (duplicate) {
      return res.status(409).json({ ok: false, error: 'Já existe outro setor cadastrado com este nome.' })
    }

    const updated = await DetranSector.query().patchAndFetchById(id, clean)

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_SECTOR_UPDATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranSector:${id}`,
      outcome: 'success',
      details: { name: updated.name, acronym: updated.acronym, isActive: updated.isActive }
    })

    return res.json({ ok: true, sector: serializeSector(updated) })
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Erro ao atualizar setor.' })
  }
})

/**
 * DELETE /api/detran/sectors/:id
 * Removes an institutional sector (manage:system only).
 */
router.delete('/:id', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária para gerenciar setores.' })
  }

  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ ok: false, error: 'ID inválido.' })
  }

  try {
    const existing = await DetranSector.query().findById(id)
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Setor não encontrado.' })
    }

    await DetranSector.query().deleteById(id)

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_SECTOR_DELETED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranSector:${id}`,
      outcome: 'success',
      details: { name: existing.name, acronym: existing.acronym }
    })

    return res.json({ ok: true, id })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao excluir setor.' })
  }
})

module.exports = router
