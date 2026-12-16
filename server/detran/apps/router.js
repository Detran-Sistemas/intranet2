const express = require('express')
const DetranApp = require('../../models/detranApp')
const { checkWorkflowAccess } = require('../workflow/use-cases')
const { logSecurityAuditEvent, extractClientIp } = require('../../helpers/security-audit-logger')
const appsCatalog = require('./catalog')
const {
  validateAndSanitizeAppInput,
  serializeApp,
  ensureSeeded,
  refreshCatalogCache,
  getNextSortOrder
} = require('./service')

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

function isUniqueConstraintError(err) {
  if (!err) return false
  if (err.name === 'UniqueViolationError') return true
  if (err.code === 'SQLITE_CONSTRAINT' || err.code === '23505') return true
  if (err.nativeError && (err.nativeError.code === 'SQLITE_CONSTRAINT' || err.nativeError.code === '23505')) {
    return true
  }
  if (typeof err.message === 'string' && /UNIQUE constraint failed|duplicate key value violates unique constraint/i.test(err.message)) {
    return true
  }
  return false
}

async function findAppByParam(idParam) {
  const raw = String(idParam || '').trim()
  if (!raw) {
    return null
  }
  if (/^\d+$/.test(raw)) {
    const byId = await DetranApp.query().findById(Number(raw))
    if (byId) {
      return byId
    }
  }
  return DetranApp.query().whereRaw('LOWER(slug) = ?', [raw.toLowerCase()]).first()
}

/**
 * GET /api/detran/apps
 * Lists authorized active applications for authenticated users,
 * or all applications (including inactive) for manage:system when ?includeInactive=1.
 */
router.get('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    await ensureSeeded()
    const rows = await refreshCatalogCache()
    const isAdmin = isSystemAdmin(user)
    const includeInactive = isAdmin && (req.query.includeInactive === '1' || req.query.includeInactive === 'true')

    const apps = includeInactive ?
      rows.map(row => serializeApp(row, user, { isAdminView: true })) :
      rows
        .filter(row => row.isActive && appsCatalog.hasAccess(row, user))
        .map(row => serializeApp(row, user, { isAdminView: false }))

    return res.json({
      ok: true,
      tenantId: appsCatalog.getTenantId(),
      apps
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar catálogo de aplicações.' })
  }
})

/**
 * POST /api/detran/apps
 * Create a new application in the corporate catalog.
 */
router.post('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária.' })
  }

  try {
    await ensureSeeded()
    const clean = validateAndSanitizeAppInput(req.body || {}, { isUpdate: false })
    if (clean.sortOrder === null) {
      clean.sortOrder = await getNextSortOrder()
    }

    const existingSlug = await DetranApp.query()
      .whereRaw('LOWER(slug) = ?', [clean.slug])
      .first()
    if (existingSlug) {
      return res.status(409).json({ ok: false, error: `Já existe uma aplicação com o slug "${clean.slug}".` })
    }

    const created = await DetranApp.query().insert(clean)
    await refreshCatalogCache()

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_APP_CREATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranApp:${created.id}`,
      outcome: 'success',
      details: {
        slug: created.slug,
        authType: created.authType,
        openInNewTab: created.openInNewTab,
        isActive: created.isActive,
        isComingSoon: Boolean(created.isComingSoon)
      }
    })

    return res.status(201).json({
      ok: true,
      app: serializeApp(created, user, { isAdminView: true })
    })
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return res.status(409).json({ ok: false, error: 'Já existe uma aplicação com este slug.' })
    }
    return res.status(400).json({ ok: false, error: err.message || 'Dados inválidos.' })
  }
})

async function handleReorder(req, res) {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária.' })
  }

  const orderedIds = req.body && req.body.orderedIds
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    return res.status(400).json({ ok: false, error: 'orderedIds deve ser uma lista não vazia.' })
  }

  try {
    await ensureSeeded()
    const allRows = await DetranApp.query().orderBy('sortOrder', 'asc').orderBy('id', 'asc')
    const byId = new Map()
    const bySlug = new Map()
    allRows.forEach(row => {
      byId.set(Number(row.id), row)
      bySlug.set(String(row.slug || '').toLowerCase(), row)
    })

    const orderedRows = []
    const seenRowIds = new Set()

    for (const token of orderedIds) {
      let matched = null
      if (typeof token === 'number' && Number.isInteger(token)) {
        matched = byId.get(token) || null
      } else if (typeof token === 'string') {
        const clean = token.trim()
        if (/^\d+$/.test(clean)) {
          matched = byId.get(Number(clean)) || bySlug.get(clean.toLowerCase()) || null
        } else {
          matched = bySlug.get(clean.toLowerCase()) || null
        }
      }

      if (!matched) {
        return res.status(400).json({ ok: false, error: `Aplicação inválida na ordenação: ${token}` })
      }
      if (seenRowIds.has(Number(matched.id))) {
        return res.status(400).json({ ok: false, error: 'orderedIds não pode conter itens duplicados.' })
      }

      seenRowIds.add(Number(matched.id))
      orderedRows.push(matched)
    }

    for (const row of allRows) {
      if (!seenRowIds.has(Number(row.id))) {
        orderedRows.push(row)
      }
    }

    await DetranApp.transaction(async trx => {
      for (let idx = 0; idx < orderedRows.length; idx++) {
        await DetranApp.query(trx)
          .patch({ sortOrder: idx * 10 })
          .where('id', orderedRows[idx].id)
      }
    })

    const updatedRows = await refreshCatalogCache()

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_APPS_REORDERED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: 'detranApps',
      outcome: 'success',
      details: {
        orderedSlugs: updatedRows.map(r => r.slug)
      }
    })

    return res.json({
      ok: true,
      apps: updatedRows.map(r => serializeApp(r, user, { isAdminView: true }))
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao reordenar aplicações.' })
  }
}

router.put('/reorder', handleReorder)
router.patch('/reorder', handleReorder)

async function handleUpdate(req, res) {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária.' })
  }

  try {
    await ensureSeeded()
    const existing = await findAppByParam(req.params.id)
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Aplicação não encontrada.' })
    }

    const clean = validateAndSanitizeAppInput(req.body || {}, { isUpdate: true, existing })

    const conflict = await DetranApp.query()
      .whereRaw('LOWER(slug) = ?', [clean.slug])
      .whereNot('id', existing.id)
      .first()
    if (conflict) {
      return res.status(409).json({ ok: false, error: `Já existe outra aplicação com o slug "${clean.slug}".` })
    }

    const updated = await DetranApp.query().patchAndFetchById(existing.id, clean)
    await refreshCatalogCache()

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_APP_UPDATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranApp:${updated.id}`,
      outcome: 'success',
      details: {
        slug: updated.slug,
        authType: updated.authType,
        openInNewTab: updated.openInNewTab,
        isActive: updated.isActive,
        isComingSoon: Boolean(updated.isComingSoon)
      }
    })

    return res.json({
      ok: true,
      app: serializeApp(updated, user, { isAdminView: true })
    })
  } catch (err) {
    if (isUniqueConstraintError(err)) {
      return res.status(409).json({ ok: false, error: 'Já existe uma aplicação com este slug.' })
    }
    return res.status(400).json({ ok: false, error: err.message || 'Erro ao atualizar aplicação.' })
  }
}

router.put('/:id', handleUpdate)
router.patch('/:id', handleUpdate)

/**
 * DELETE /api/detran/apps/:id
 * Remove an application from the corporate catalog.
 */
router.delete('/:id', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!isSystemAdmin(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão manage:system necessária.' })
  }

  try {
    await ensureSeeded()
    const existing = await findAppByParam(req.params.id)
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Aplicação não encontrada.' })
    }

    await DetranApp.query().deleteById(existing.id)
    await refreshCatalogCache()

    logSecurityAuditEvent({
      req,
      user,
      event: 'DETRAN_APP_DELETED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `detranApp:${existing.id}`,
      outcome: 'success',
      details: {
        slug: existing.slug
      }
    })

    return res.json({
      ok: true,
      id: existing.slug,
      dbId: existing.id
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao excluir aplicação.' })
  }
})

module.exports = router
