const express = require('express')
const DetranAnnouncement = require('../../models/detranAnnouncement')
const DetranAnnouncementAck = require('../../models/detranAnnouncementAck')
const DetranAnnouncementReaction = require('../../models/detranAnnouncementReaction')
const DetranAnnouncementVote = require('../../models/detranAnnouncementVote')
const DetranSector = require('../../models/detranSector')
const User = require('../../models/users')
const { logSecurityAuditEvent, extractClientIp } = require('../../helpers/security-audit-logger')
const { logUserActivity } = require('../../helpers/user-activity-logger')
const {
  ANNOUNCEMENT_CATEGORIES,
  ALLOWED_REACTIONS,
  canPublishAnnouncements,
  evaluateRecurrenceWindow,
  parseRecurrenceConfig,
  parsePollOptions,
  sanitizeAnnouncementInput,
  buildReactionsState,
  buildPollState,
  buildAnnouncementEngagementReport,
  buildSenderOptions,
  sortAnnouncements
} = require('./service')

const router = express.Router()

function getAuthenticatedUser(req) {
  if (!req || !req.user || Number(req.user.id) <= 0 || Number(req.user.id) === 2) {
    return null
  }
  return req.user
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

function serializeAnnouncement(row, evaluation, extras, canManage) {
  const { acknowledged, ackCount, reactions, userReactions, poll } = extras
  const base = {
    id: row.id,
    title: row.title,
    content: row.content,
    category: row.category,
    senderLabel: row.senderLabel || 'Comunicação Interna',
    senderRole: row.senderRole || '',
    requireAck: Boolean(row.requireAck || row.category === ANNOUNCEMENT_CATEGORIES.URGENT_MAX),
    isFeatured: Boolean(row.isFeatured),
    isActive: Boolean(row.isActive),
    startsAt: row.startsAt || null,
    endsAt: row.endsAt || null,
    recurrenceType: row.recurrenceType || 'none',
    recurrenceConfig: parseRecurrenceConfig(row.recurrenceConfig),
    cycleKey: evaluation.cycleKey,
    currentlyActive: evaluation.active,
    acknowledged: Boolean(acknowledged),
    ackCount: Number(ackCount || 0),
    reactions: reactions || { '👍': 0, '👏': 0, '👀': 0 },
    userReactions: userReactions || {},
    poll: poll || null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  }
  if (canManage) {
    base.authorId = row.authorId
  }
  return base
}

/**
 * GET /api/detran/announcements
 * Lists active announcements with acks, reactions, and poll votes.
 */
router.get('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  try {
    const canPublish = canPublishAnnouncements(user)
    const includeInactive = canPublish && (req.query.includeInactive === '1' || req.query.includeInactive === 'true')

    const rows = await DetranAnnouncement.query().orderBy('updatedAt', 'desc')
    const now = new Date()

    const evaluated = rows.map(row => ({
      row,
      evaluation: evaluateRecurrenceWindow(row, now)
    }))

    const visibleItems = includeInactive ?
      evaluated :
      evaluated.filter(item => item.evaluation.active)

    const announcementIds = visibleItems.map(item => item.row.id)

    const [allAcks, allReactions, allVotes] = announcementIds.length > 0 ?
      await Promise.all([
        DetranAnnouncementAck.query().whereIn('announcementId', announcementIds),
        DetranAnnouncementReaction.query().whereIn('announcementId', announcementIds),
        DetranAnnouncementVote.query().whereIn('announcementId', announcementIds)
      ]) :
      [[], [], []]

    const ackCountMap = new Map()
    const userAckSet = new Set()
    allAcks.forEach(a => {
      const key = `${a.announcementId}::${a.cycleKey}`
      ackCountMap.set(key, (ackCountMap.get(key) || 0) + 1)
      if (Number(a.userId) === Number(user.id)) {
        userAckSet.add(key)
      }
    })

    const reactionsByAnn = new Map()
    allReactions.forEach(r => {
      if (!reactionsByAnn.has(r.announcementId)) reactionsByAnn.set(r.announcementId, [])
      reactionsByAnn.get(r.announcementId).push(r)
    })

    const votesByAnn = new Map()
    allVotes.forEach(v => {
      if (!votesByAnn.has(v.announcementId)) votesByAnn.set(v.announcementId, [])
      votesByAnn.get(v.announcementId).push(v)
    })

    const serialized = sortAnnouncements(
      visibleItems.map(({ row, evaluation }) => {
        const ackKey = `${row.id}::${evaluation.cycleKey}`
        const isAcked = userAckSet.has(ackKey)
        const ackCount = ackCountMap.get(ackKey) || 0
        const { reactions, userReactions } = buildReactionsState(reactionsByAnn.get(row.id), user.id)
        const poll = buildPollState(row.pollOptions, votesByAnn.get(row.id), user.id)

        return serializeAnnouncement(
          row,
          evaluation,
          { acknowledged: isAcked, ackCount, reactions, userReactions, poll },
          canPublish
        )
      })
    )

    const activeList = serialized.filter(item => item.currentlyActive && item.isActive)
    const pendingAckCount = activeList.filter(item => item.requireAck && !item.acknowledged).length
    const urgentBanner = activeList.find(item => (
      item.category === ANNOUNCEMENT_CATEGORIES.URGENT_MAX && !item.acknowledged
    )) || null
    const activeUrgentMax = urgentBanner || activeList.find(item => (
      item.category === ANNOUNCEMENT_CATEGORIES.URGENT_MAX
    )) || null

    return res.json({
      ok: true,
      canPublish,
      pendingAckCount,
      urgentBanner,
      activeUrgentMax,
      announcements: serialized
    })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar comunicados.' })
  }
})

/**
 * GET /api/detran/announcements/sender-options
 * Lists active users holding publisher permission (`publish:comunicados` / `manage:system`)
 * and active sectors from `detranSectors` for strict selection in the announcement editor.
 */
router.get('/sender-options', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!canPublishAnnouncements(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão publish:comunicados necessária.' })
  }

  try {
    const [users, sectors] = await Promise.all([
      User.query()
        .select('id', 'name', 'email', 'jobTitle', 'location', 'isActive')
        .where('isActive', true)
        .whereNot('id', 2)
        .withGraphFetched('groups'),
      DetranSector.query()
        .where('isActive', true)
        .orderBy('sortOrder', 'asc')
        .orderBy('name', 'asc')
    ])

    const { senders, sectors: normalizedSectors, roles } = buildSenderOptions({ users, sectors })
    return res.json({ ok: true, senders, sectors: normalizedSectors, roles })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar publicadores e setores cadastrados.' })
  }
})

/**
 * GET /api/detran/announcements/:id/engagement
 * Returns engagement details (acks, reactions, and strictly anonymous poll results/participants)
 * for users with `publish:comunicados` or `manage:system`.
 */
router.get('/:id/engagement', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!canPublishAnnouncements(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão publish:comunicados necessária para consultar engajamento.' })
  }

  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ ok: false, error: 'ID inválido.' })
  }

  try {
    const row = await DetranAnnouncement.query().findById(id)
    if (!row) {
      return res.status(404).json({ ok: false, error: 'Comunicado não encontrado.' })
    }

    const evaluation = evaluateRecurrenceWindow(row, new Date())
    const [ackRows, reactionRows, voteRows] = await Promise.all([
      DetranAnnouncementAck.query().where({ announcementId: id }),
      DetranAnnouncementReaction.query().where({ announcementId: id }),
      DetranAnnouncementVote.query().where({ announcementId: id })
    ])

    const userIdSet = new Set()
    ackRows.forEach(a => userIdSet.add(Number(a.userId)))
    reactionRows.forEach(r => userIdSet.add(Number(r.userId)))
    voteRows.forEach(v => userIdSet.add(Number(v.userId)))
    const userIds = Array.from(userIdSet).filter(uid => Number.isInteger(uid) && uid > 0)

    const usersById = new Map()
    if (userIds.length > 0) {
      const userRows = await User.query()
        .select('id', 'name', 'email', 'jobTitle')
        .whereIn('id', userIds)
      userRows.forEach(u => {
        usersById.set(Number(u.id), u)
      })
    }

    const report = buildAnnouncementEngagementReport({
      announcement: row,
      evaluation,
      ackRows,
      reactionRows,
      voteRows,
      usersById
    })

    logSecurityAuditEvent({
      req,
      event: 'ANNOUNCEMENT_ENGAGEMENT_VIEWED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `announcement:${id}`,
      outcome: 'success',
      details: {
        ackCount: report.summary.ackCountTotal,
        reactionCount: report.summary.reactionCount,
        pollVoteCount: report.summary.pollVoteCount
      }
    })

    return res.json({ ok: true, report })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao carregar relatório de engajamento.' })
  }
})

/**
 * POST /api/detran/announcements/:id/ack
 * Acknowledge an announcement for its current recurrence cycle.
 */
router.post('/:id/ack', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ ok: false, error: 'ID inválido.' })
  }

  try {
    const row = await DetranAnnouncement.query().findById(id)
    if (!row) {
      return res.status(404).json({ ok: false, error: 'Comunicado não encontrado.' })
    }

    const evaluation = evaluateRecurrenceWindow(row, new Date())
    const cycleKey = evaluation.cycleKey || 'single'

    const { alreadyAcked, totalAcks } = await DetranAnnouncement.transaction(async trx => {
      const existing = await DetranAnnouncementAck.query(trx)
        .where({
          announcementId: id,
          userId: Number(user.id),
          cycleKey
        })
        .first()

      let existed = Boolean(existing)
      if (!existing) {
        try {
          await DetranAnnouncementAck.query(trx).insert({
            announcementId: id,
            userId: Number(user.id),
            cycleKey
          })
        } catch (err) {
          if (!isUniqueConstraintError(err)) throw err
          existed = true
        }
      }

      const count = await DetranAnnouncementAck.query(trx)
        .where({ announcementId: id, cycleKey })
        .resultSize()

      return { alreadyAcked: existed, totalAcks: count }
    })

    logUserActivity({
      req,
      user,
      event: 'ANNOUNCEMENT_ACKNOWLEDGED',
      category: 'announcement',
      action: 'ack',
      outcome: 'success',
      target: `announcement:${id}`,
      details: {
        announcementId: id,
        title: row.title,
        category: row.category,
        cycleKey,
        alreadyAcked
      }
    })

    return res.json({ ok: true, id, cycleKey, ackCount: totalAcks })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao registrar ciência do comunicado.' })
  }
})

/**
 * POST /api/detran/announcements/:id/react
 * Toggle emoji reaction (👍, 👏, 👀) for authenticated user.
 */
router.post('/:id/react', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  const id = Number(req.params.id)
  const emoji = req.body && typeof req.body.emoji === 'string' ? req.body.emoji.trim() : ''
  if (!Number.isInteger(id) || id <= 0 || !ALLOWED_REACTIONS.includes(emoji)) {
    return res.status(400).json({ ok: false, error: 'Reação inválida.' })
  }

  try {
    const row = await DetranAnnouncement.query().findById(id)
    if (!row) {
      return res.status(404).json({ ok: false, error: 'Comunicado não encontrado.' })
    }

    const { toggle, rows } = await DetranAnnouncement.transaction(async trx => {
      const existing = await DetranAnnouncementReaction.query(trx)
        .where({ announcementId: id, userId: Number(user.id), emoji })
        .first()

      let nextToggle
      if (existing) {
        await DetranAnnouncementReaction.query(trx).deleteById(existing.id)
        nextToggle = 'removed'
      } else {
        try {
          await DetranAnnouncementReaction.query(trx).insert({
            announcementId: id,
            userId: Number(user.id),
            emoji
          })
          nextToggle = 'added'
        } catch (err) {
          if (!isUniqueConstraintError(err)) throw err
          nextToggle = 'added'
        }
      }

      const nextRows = await DetranAnnouncementReaction.query(trx).where({ announcementId: id })
      return { toggle: nextToggle, rows: nextRows }
    })

    const { reactions, userReactions } = buildReactionsState(rows, user.id)

    logUserActivity({
      req,
      user,
      event: 'ANNOUNCEMENT_REACTED',
      category: 'announcement',
      action: 'react',
      outcome: 'success',
      target: `announcement:${id}`,
      details: {
        announcementId: id,
        title: row.title,
        category: row.category,
        emoji,
        toggle
      }
    })

    return res.json({ ok: true, id, reactions, userReactions })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao atualizar reação.' })
  }
})

/**
 * POST /api/detran/announcements/:id/vote
 * Cast or change vote in an announcement poll.
 */
router.post('/:id/vote', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }

  const id = Number(req.params.id)
  const optionId = req.body && typeof req.body.optionId === 'string' ? req.body.optionId.trim() : ''
  if (!Number.isInteger(id) || id <= 0 || !optionId) {
    return res.status(400).json({ ok: false, error: 'Opção de voto inválida.' })
  }

  try {
    const row = await DetranAnnouncement.query().findById(id)
    if (!row) {
      return res.status(404).json({ ok: false, error: 'Comunicado não encontrado.' })
    }

    const options = parsePollOptions(row.pollOptions)
    if (!options.some(o => o.id === optionId)) {
      return res.status(400).json({ ok: false, error: 'Opção de enquete inexistente.' })
    }

    const { changedVote, votes } = await DetranAnnouncement.transaction(async trx => {
      const existing = await DetranAnnouncementVote.query(trx)
        .where({ announcementId: id, userId: Number(user.id) })
        .first()

      let wasUpdate = Boolean(existing)
      if (existing) {
        await DetranAnnouncementVote.query(trx).patchAndFetchById(existing.id, {
          optionId,
          votedAt: new Date().toISOString()
        })
      } else {
        try {
          await DetranAnnouncementVote.query(trx).insert({
            announcementId: id,
            userId: Number(user.id),
            optionId
          })
        } catch (err) {
          if (!isUniqueConstraintError(err)) throw err
          const raced = await DetranAnnouncementVote.query(trx)
            .where({ announcementId: id, userId: Number(user.id) })
            .first()
          if (!raced) throw err
          await DetranAnnouncementVote.query(trx).patchAndFetchById(raced.id, {
            optionId,
            votedAt: new Date().toISOString()
          })
          wasUpdate = true
        }
      }

      const nextVotes = await DetranAnnouncementVote.query(trx).where({ announcementId: id })
      return { changedVote: wasUpdate, votes: nextVotes }
    })

    const poll = buildPollState(row.pollOptions, votes, user.id)

    logUserActivity({
      req,
      user,
      event: 'ANNOUNCEMENT_POLL_VOTED',
      category: 'announcement',
      action: 'vote',
      outcome: 'success',
      target: `announcement:${id}`,
      details: {
        announcementId: id,
        title: row.title,
        category: row.category,
        optionId,
        changedVote
      }
    })

    return res.json({ ok: true, id, poll })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao computar voto.' })
  }
})

/**
 * POST /api/detran/announcements
 * Direct 1-step announcement creation (requires `publish:comunicados` or `manage:system`).
 */
router.post('/', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!canPublishAnnouncements(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão publish:comunicados necessária para publicar.' })
  }

  try {
    const clean = sanitizeAnnouncementInput(req.body || {}, user)
    const created = await DetranAnnouncement.query().insert({
      ...clean,
      authorId: Number(user.id)
    })

    logSecurityAuditEvent({
      req,
      event: 'ANNOUNCEMENT_CREATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `announcement:${created.id}`,
      outcome: 'success',
      details: {
        category: created.category,
        requireAck: created.requireAck,
        isFeatured: Boolean(created.isFeatured),
        recurrenceType: created.recurrenceType,
        senderLabel: created.senderLabel
      }
    })

    const evaluation = evaluateRecurrenceWindow(created, new Date())
    const poll = buildPollState(created.pollOptions, [], user.id)
    return res.status(201).json({
      ok: true,
      announcement: serializeAnnouncement(
        created,
        evaluation,
        { acknowledged: false, ackCount: 0, reactions: { '👍': 0, '👏': 0, '👀': 0 }, userReactions: {}, poll },
        true
      )
    })
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Dados inválidos.' })
  }
})

/**
 * PUT /api/detran/announcements/:id
 * Update an existing announcement.
 */
router.put('/:id', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!canPublishAnnouncements(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão publish:comunicados necessária para publicar.' })
  }

  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ ok: false, error: 'ID inválido.' })
  }

  try {
    const existing = await DetranAnnouncement.query().findById(id)
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Comunicado não encontrado.' })
    }

    const clean = sanitizeAnnouncementInput(req.body || {}, user)
    const updated = await DetranAnnouncement.query().patchAndFetchById(id, clean)

    logSecurityAuditEvent({
      req,
      event: 'ANNOUNCEMENT_UPDATED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `announcement:${id}`,
      outcome: 'success',
      details: {
        category: updated.category,
        isActive: updated.isActive,
        isFeatured: Boolean(updated.isFeatured),
        recurrenceType: updated.recurrenceType
      }
    })

    const evaluation = evaluateRecurrenceWindow(updated, new Date())
    const poll = buildPollState(updated.pollOptions, [], user.id)
    return res.json({
      ok: true,
      announcement: serializeAnnouncement(
        updated,
        evaluation,
        { acknowledged: false, ackCount: 0, reactions: { '👍': 0, '👏': 0, '👀': 0 }, userReactions: {}, poll },
        true
      )
    })
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message || 'Erro ao atualizar comunicado.' })
  }
})

/**
 * DELETE /api/detran/announcements/:id
 * Archive (deactivate) an announcement.
 */
router.delete('/:id', async (req, res) => {
  const user = getAuthenticatedUser(req)
  if (!user) {
    return res.status(401).json({ ok: false, error: 'Autenticação necessária.' })
  }
  if (!canPublishAnnouncements(user)) {
    return res.status(403).json({ ok: false, error: 'Permissão publish:comunicados necessária para publicar.' })
  }

  const id = Number(req.params.id)
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ ok: false, error: 'ID inválido.' })
  }

  try {
    const existing = await DetranAnnouncement.query().findById(id)
    if (!existing) {
      return res.status(404).json({ ok: false, error: 'Comunicado não encontrado.' })
    }

    await DetranAnnouncement.query().patchAndFetchById(id, { isActive: false })

    logSecurityAuditEvent({
      req,
      event: 'ANNOUNCEMENT_ARCHIVED',
      actorId: user.id,
      actorEmail: user.email,
      ip: extractClientIp(req),
      target: `announcement:${id}`,
      outcome: 'success'
    })

    return res.json({ ok: true, id })
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'Erro ao arquivar comunicado.' })
  }
})

module.exports = router
