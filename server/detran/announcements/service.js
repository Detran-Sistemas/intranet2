const _ = require('lodash')
const { DateTime } = require('luxon')
const { checkWorkflowAccess } = require('../workflow/use-cases')
const { formatSectorLabel } = require('../sectors/service')

const ANNOUNCEMENT_CATEGORIES = {
  URGENT_MAX: 'urgent_max',
  URGENT: 'urgent',
  RH: 'rh',
  TI: 'ti',
  EVENT: 'event',
  INFO: 'info'
}

const VALID_CATEGORIES = Object.values(ANNOUNCEMENT_CATEGORIES)

const RECURRENCE_TYPES = {
  NONE: 'none',
  DAILY: 'daily',
  WEEKLY: 'weekly',
  MONTHLY: 'monthly'
}

const VALID_RECURRENCE_TYPES = Object.values(RECURRENCE_TYPES)

const ALLOWED_REACTIONS = ['👍', '👏', '👀']

const CATEGORY_PRIORITY = {
  urgent_max: 0,
  urgent: 1,
  ti: 2,
  rh: 3,
  info: 4,
  event: 5
}

/**
 * Determine whether the user can publish/manage institutional announcements.
 * Dedicated role: `publish:comunicados` (plus `manage:system` and superadmin #1).
 *
 * @param {Object|null} user
 * @returns {boolean}
 */
function canPublishAnnouncements(user) {
  return Boolean(checkWorkflowAccess(user, ['publish:comunicados', 'manage:system']))
}

/**
 * Parse JSON or object recurrenceConfig safely.
 *
 * @param {string|Object|null} rawConfig
 * @returns {Object}
 */
function parseRecurrenceConfig(rawConfig) {
  if (!rawConfig) return {}
  if (typeof rawConfig === 'object') return rawConfig
  try {
    const parsed = JSON.parse(rawConfig)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch (err) {
    return {}
  }
}

/**
 * Parse JSON or array pollOptions safely into normalized [{ id, text }].
 *
 * @param {string|Array|null} rawOptions
 * @returns {Array<{ id: string, text: string }>}
 */
function parsePollOptions(rawOptions) {
  if (!rawOptions) return []
  let arr = rawOptions
  if (typeof rawOptions === 'string') {
    try {
      arr = JSON.parse(rawOptions)
    } catch (err) {
      return []
    }
  }
  if (!Array.isArray(arr)) return []

  const normalized = []
  arr.forEach((entry, idx) => {
    const rawText = typeof entry === 'string' ? entry : (entry && entry.text)
    const text = typeof rawText === 'string' ? rawText.trim().slice(0, 180) : ''
    if (!text) return
    const rawId = entry && typeof entry === 'object' && typeof entry.id === 'string' ? entry.id.trim() : ''
    const id = (rawId || `opt-${idx + 1}`).slice(0, 40)
    normalized.push({ id, text })
  })
  return normalized.length >= 2 ? normalized.slice(0, 6) : []
}

/**
 * Check optional HH:mm time-of-day window against current DateTime.
 *
 * @param {DateTime} dt
 * @param {Object} config
 * @returns {boolean}
 */
function isWithinTimeWindow(dt, config) {
  const startStr = typeof config.startTime === 'string' ? config.startTime.trim() : ''
  const endStr = typeof config.endTime === 'string' ? config.endTime.trim() : ''
  if (!startStr && !endStr) return true

  const toMinutes = (hhmm) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm)
    if (!match) return null
    const h = Number(match[1])
    const m = Number(match[2])
    if (h < 0 || h > 23 || m < 0 || m > 59) return null
    return h * 60 + m
  }

  const currentMinutes = dt.hour * 60 + dt.minute
  const startMinutes = startStr ? toMinutes(startStr) : 0
  const endMinutes = endStr ? toMinutes(endStr) : 23 * 60 + 59

  if (startMinutes === null || endMinutes === null) return true
  if (startMinutes <= endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes <= endMinutes
  }
  return currentMinutes >= startMinutes || currentMinutes <= endMinutes
}

/**
 * Evaluate whether an announcement is currently active based on validity dates
 * and dynamic recurrence rules, returning its current `cycleKey`.
 *
 * @param {Object} announcement
 * @param {Date|string} [nowInput]
 * @returns {{ active: boolean, cycleKey: string }}
 */
function evaluateRecurrenceWindow(announcement, nowInput = new Date()) {
  if (!announcement || !announcement.isActive) {
    return { active: false, cycleKey: 'inactive' }
  }

  const nowDt = nowInput instanceof Date ?
    DateTime.fromJSDate(nowInput) :
    DateTime.fromISO(String(nowInput))

  if (!nowDt.isValid) {
    return { active: false, cycleKey: 'invalid' }
  }

  if (announcement.startsAt) {
    const startDt = DateTime.fromISO(String(announcement.startsAt))
    if (startDt.isValid && nowDt.toMillis() < startDt.toMillis()) {
      return { active: false, cycleKey: 'scheduled' }
    }
  }

  if (announcement.endsAt) {
    const endDt = DateTime.fromISO(String(announcement.endsAt))
    if (endDt.isValid && nowDt.toMillis() > endDt.toMillis()) {
      return { active: false, cycleKey: 'expired' }
    }
  }

  const recurrenceType = VALID_RECURRENCE_TYPES.includes(announcement.recurrenceType) ?
    announcement.recurrenceType :
    RECURRENCE_TYPES.NONE

  const config = parseRecurrenceConfig(announcement.recurrenceConfig)

  if (recurrenceType === RECURRENCE_TYPES.NONE) {
    return { active: true, cycleKey: 'single' }
  }

  if (!isWithinTimeWindow(nowDt, config)) {
    return { active: false, cycleKey: nowDt.toFormat('yyyy-MM-dd') }
  }

  if (recurrenceType === RECURRENCE_TYPES.DAILY) {
    return { active: true, cycleKey: nowDt.toFormat('yyyy-MM-dd') }
  }

  if (recurrenceType === RECURRENCE_TYPES.WEEKLY) {
    const jsWeekday = nowDt.weekday === 7 ? 0 : nowDt.weekday
    const days = Array.isArray(config.daysOfWeek) ?
      config.daysOfWeek.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6) :
      []

    const cycleKey = `${nowDt.weekYear}-W${String(nowDt.weekNumber).padStart(2, '0')}`
    if (days.length > 0 && !days.includes(jsWeekday)) {
      return { active: false, cycleKey }
    }
    return { active: true, cycleKey }
  }

  if (recurrenceType === RECURRENCE_TYPES.MONTHLY) {
    const targetDayRaw = Number(config.dayOfMonth)
    const daysInMonth = nowDt.daysInMonth
    const effectiveDay = Number.isInteger(targetDayRaw) && targetDayRaw >= 1 ?
      Math.min(targetDayRaw, daysInMonth) :
      1
    const cycleKey = nowDt.toFormat('yyyy-MM')
    if (nowDt.day !== effectiveDay) {
      return { active: false, cycleKey }
    }
    return { active: true, cycleKey }
  }

  return { active: true, cycleKey: 'single' }
}

/**
 * Validate and normalize announcement payload for create/update.
 *
 * @param {Object} payload
 * @param {Object} [publisherUser]
 * @returns {Object}
 */
function sanitizeAnnouncementInput(payload, publisherUser = null) {
  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  const content = typeof payload.content === 'string' ? payload.content.trim() : ''

  if (!title) {
    throw new Error('O título do comunicado é obrigatório.')
  }
  if (!content) {
    throw new Error('A mensagem do comunicado é obrigatória.')
  }

  const category = VALID_CATEGORIES.includes(payload.category) ?
    payload.category :
    ANNOUNCEMENT_CATEGORIES.INFO

  const recurrenceType = VALID_RECURRENCE_TYPES.includes(payload.recurrenceType) ?
    payload.recurrenceType :
    RECURRENCE_TYPES.NONE

  const rawLabel = typeof payload.senderLabel === 'string' ? payload.senderLabel.trim() : ''
  const defaultLabel = publisherUser && publisherUser.name ? String(publisherUser.name).trim() : 'Comunicação Interna'
  const senderLabel = (rawLabel || defaultLabel).slice(0, 120)

  const rawRole = typeof payload.senderRole === 'string' ? payload.senderRole.trim() : ''
  const defaultRole = publisherUser && publisherUser.jobTitle ? String(publisherUser.jobTitle).trim() : ''
  const senderRole = (rawRole || defaultRole).slice(0, 140) || null

  const requireAck = category === ANNOUNCEMENT_CATEGORIES.URGENT_MAX ? true : Boolean(payload.requireAck)
  const isFeatured = payload.isFeatured === undefined ?
    (category === ANNOUNCEMENT_CATEGORIES.URGENT_MAX) :
    Boolean(payload.isFeatured)

  const parsedPoll = parsePollOptions(payload.pollOptions)
  const pollOptions = parsedPoll.length >= 2 ? JSON.stringify(parsedPoll) : null

  const configObj = parseRecurrenceConfig(payload.recurrenceConfig)
  const cleanConfig = {}
  if (Array.isArray(configObj.daysOfWeek)) {
    cleanConfig.daysOfWeek = _.uniq(
      configObj.daysOfWeek.map(Number).filter(d => Number.isInteger(d) && d >= 0 && d <= 6)
    )
  }
  if (configObj.dayOfMonth !== undefined && configObj.dayOfMonth !== null && configObj.dayOfMonth !== '') {
    const dom = Number(configObj.dayOfMonth)
    if (Number.isInteger(dom) && dom >= 1 && dom <= 31) {
      cleanConfig.dayOfMonth = dom
    }
  }
  if (typeof configObj.startTime === 'string' && /^\d{1,2}:\d{2}$/.test(configObj.startTime.trim())) {
    cleanConfig.startTime = configObj.startTime.trim()
  }
  if (typeof configObj.endTime === 'string' && /^\d{1,2}:\d{2}$/.test(configObj.endTime.trim())) {
    cleanConfig.endTime = configObj.endTime.trim()
  }

  const normalizeIso = (val) => {
    if (!val) return null
    const dt = DateTime.fromISO(String(val).trim())
    return dt.isValid ? dt.toISO() : null
  }

  return {
    title: title.slice(0, 255),
    content,
    category,
    senderLabel,
    senderRole,
    requireAck,
    isFeatured,
    pollOptions,
    isActive: payload.isActive === undefined ? true : Boolean(payload.isActive),
    startsAt: normalizeIso(payload.startsAt),
    endsAt: normalizeIso(payload.endsAt),
    recurrenceType,
    recurrenceConfig: JSON.stringify(cleanConfig)
  }
}

/**
 * Aggregate reactions for a single announcement.
 *
 * @param {Array<Object>} reactionRows
 * @param {number} currentUserId
 * @returns {{ reactions: Object, userReactions: Object }}
 */
function buildReactionsState(reactionRows, currentUserId) {
  const reactions = {}
  const userReactions = {}
  ALLOWED_REACTIONS.forEach(emoji => {
    reactions[emoji] = 0
  })

  ;(reactionRows || []).forEach(r => {
    if (!ALLOWED_REACTIONS.includes(r.emoji)) return
    reactions[r.emoji] = (reactions[r.emoji] || 0) + 1
    if (Number(r.userId) === Number(currentUserId)) {
      userReactions[r.emoji] = true
    }
  })

  return { reactions, userReactions }
}

/**
 * Aggregate poll votes for a single announcement.
 *
 * @param {string|Array|null} rawPollOptions
 * @param {Array<Object>} voteRows
 * @param {number} currentUserId
 * @returns {Object|null}
 */
function buildPollState(rawPollOptions, voteRows, currentUserId) {
  const options = parsePollOptions(rawPollOptions)
  if (options.length < 2) return null

  const counts = {}
  let userVotedOption = null
  let totalVotes = 0

  ;(voteRows || []).forEach(v => {
    counts[v.optionId] = (counts[v.optionId] || 0) + 1
    totalVotes += 1
    if (Number(v.userId) === Number(currentUserId)) {
      userVotedOption = v.optionId
    }
  })

  return {
    totalVotes,
    userVotedOption,
    options: options.map(o => ({
      id: o.id,
      text: o.text,
      votes: counts[o.id] || 0
    }))
  }
}

/**
 * Sort announcements by urgency priority then updatedAt descending.
 *
 * @param {Array<Object>} items
 * @returns {Array<Object>}
 */
function sortAnnouncements(items) {
  return [...items].sort((a, b) => {
    const pa = CATEGORY_PRIORITY[a.category] ?? 99
    const pb = CATEGORY_PRIORITY[b.category] ?? 99
    if (pa !== pb) return pa - pb
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  })
}

/**
 * Build an engagement report for publishers (`publish:comunicados` / `manage:system`).
 * Preserves strict poll vote anonymity: poll options contain only aggregate counts/percents,
 * and participants are listed alphabetically without optionId/choice or vote timestamps.
 *
 * @param {Object} params
 * @returns {Object}
 */
function buildAnnouncementEngagementReport({
  announcement,
  evaluation,
  ackRows = [],
  reactionRows = [],
  voteRows = [],
  usersById = new Map()
}) {
  const resolveUser = userId => {
    const numId = Number(userId)
    const user = usersById instanceof Map ? usersById.get(numId) : (usersById && usersById[numId])
    return {
      userId: numId,
      name: (user && user.name && String(user.name).trim()) || `Servidor #${numId}`,
      email: (user && user.email && String(user.email).trim()) || '',
      jobTitle: (user && user.jobTitle && String(user.jobTitle).trim()) || ''
    }
  }

  const currentCycleKey = (evaluation && evaluation.cycleKey) || 'single'

  const ackEntries = (ackRows || [])
    .map(row => {
      const info = resolveUser(row.userId)
      return {
        ...info,
        cycleKey: row.cycleKey || 'single',
        acknowledgedAt: row.acknowledgedAt || null
      }
    })
    .sort((a, b) => String(b.acknowledgedAt || '').localeCompare(String(a.acknowledgedAt || '')))

  const cycleSet = new Set([currentCycleKey])
  ackEntries.forEach(entry => {
    if (entry.cycleKey) cycleSet.add(entry.cycleKey)
  })
  const cycles = Array.from(cycleSet).sort((a, b) => String(b).localeCompare(String(a)))
  const currentCycleCount = ackEntries.filter(entry => entry.cycleKey === currentCycleKey).length

  const reactionCounts = {}
  ALLOWED_REACTIONS.forEach(emoji => {
    reactionCounts[emoji] = 0
  })

  const reactionEntries = (reactionRows || [])
    .filter(row => ALLOWED_REACTIONS.includes(row.emoji))
    .map(row => {
      reactionCounts[row.emoji] = (reactionCounts[row.emoji] || 0) + 1
      const info = resolveUser(row.userId)
      return {
        ...info,
        emoji: row.emoji,
        createdAt: row.createdAt || null
      }
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))

  const parsedPollOptions = parsePollOptions(announcement && announcement.pollOptions)
  let poll = null
  if (parsedPollOptions.length >= 2) {
    const optionCounts = {}
    const validOptionIds = new Set(parsedPollOptions.map(opt => opt.id))
    const participantIds = new Set()
    let totalVotes = 0

    ;(voteRows || []).forEach(v => {
      if (!validOptionIds.has(v.optionId)) return
      optionCounts[v.optionId] = (optionCounts[v.optionId] || 0) + 1
      totalVotes += 1
      participantIds.add(Number(v.userId))
    })

    const options = parsedPollOptions.map(opt => {
      const votes = optionCounts[opt.id] || 0
      const percent = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0
      return {
        id: opt.id,
        text: opt.text,
        votes,
        percent
      }
    })

    // Strictly anonymous: alphabetically sorted participant list with NO optionId/choice and NO timestamp correlation
    const participants = Array.from(participantIds)
      .map(uid => resolveUser(uid))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))

    poll = {
      anonymous: true,
      totalVotes,
      options,
      participants
    }
  }

  const uniqueUsers = new Set()
  ackEntries.forEach(e => uniqueUsers.add(e.userId))
  reactionEntries.forEach(e => uniqueUsers.add(e.userId))
  if (poll) {
    poll.participants.forEach(p => uniqueUsers.add(p.userId))
  }

  return {
    announcement: {
      id: announcement.id,
      title: announcement.title,
      category: announcement.category,
      requireAck: Boolean(announcement.requireAck || announcement.category === ANNOUNCEMENT_CATEGORIES.URGENT_MAX),
      recurrenceType: announcement.recurrenceType || 'none',
      currentCycleKey
    },
    summary: {
      ackCountCurrentCycle: currentCycleCount,
      ackCountTotal: ackEntries.length,
      reactionCount: reactionEntries.length,
      pollVoteCount: poll ? poll.totalVotes : 0,
      uniqueEngagedUsers: uniqueUsers.size
    },
    acks: {
      currentCycleKey,
      currentCycleCount,
      totalAllCycles: ackEntries.length,
      cycles,
      entries: ackEntries
    },
    reactions: {
      counts: reactionCounts,
      total: reactionEntries.length,
      entries: reactionEntries
    },
    poll
  }
}

/**
 * Parse a group/user permissions value safely into an array of strings.
 *
 * @param {Array<string>|string|null} rawPerms
 * @returns {Array<string>}
 */
function parsePermissionsList(rawPerms) {
  if (Array.isArray(rawPerms)) return rawPerms
  if (typeof rawPerms === 'string' && rawPerms.trim()) {
    try {
      const parsed = JSON.parse(rawPerms)
      return Array.isArray(parsed) ? parsed : []
    } catch (err) {
      return []
    }
  }
  return []
}

/**
 * Determine whether a database user record (with optional `groups` relation)
 * holds announcement publishing capability (`publish:comunicados` or `manage:system`).
 *
 * @param {Object|null} userRow
 * @returns {boolean}
 */
function isUserAnnouncementPublisher(userRow) {
  if (!userRow) return false
  const id = Number(userRow.id)
  if (!Number.isInteger(id) || id <= 0 || id === 2) return false
  if (userRow.isActive === false) return false
  const name = String(userRow.name || '').trim()
  if (!name || name.toLowerCase() === 'guest') return false
  if (id === 1) return true

  const directPerms = parsePermissionsList(userRow.permissions)
  if (directPerms.includes('publish:comunicados') || directPerms.includes('manage:system')) {
    return true
  }

  const groups = Array.isArray(userRow.groups) ? userRow.groups : []
  return groups.some(grp => {
    const perms = parsePermissionsList(grp && grp.permissions)
    return perms.includes('publish:comunicados') || perms.includes('manage:system')
  })
}

/**
 * Build strict, deduplicated, sorted lists of:
 * 1) Active users with publisher permission (`publish:comunicados` / `manage:system`), and
 * 2) Active institutional sectors from the `detranSectors` table.
 *
 * @param {Object} params
 * @returns {{
 *   senders: Array<{ id: number, label: string, email: string, jobTitle: string, matchedSector: string }>,
 *   sectors: Array<{ id: number, name: string, acronym: string, label: string }>,
 *   roles: Array<string>
 * }}
 */
function buildSenderOptions({ users = [], sectors = [] } = {}) {
  const ptSort = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })

  // 1. Active sectors from `detranSectors`
  const sectorMap = new Map()
  const activeSectors = (sectors || [])
    .filter(s => s && s.isActive !== false && String(s.name || '').trim())
    .sort((a, b) => {
      const orderDiff = Number(a.sortOrder || 0) - Number(b.sortOrder || 0)
      if (orderDiff !== 0) return orderDiff
      return ptSort(String(a.name || ''), String(b.name || ''))
    })

  activeSectors.forEach(s => {
    const label = formatSectorLabel(s)
    if (!label) return
    const key = label.toLowerCase()
    if (!sectorMap.has(key)) {
      sectorMap.set(key, {
        id: Number(s.id || 0),
        name: String(s.name || '').trim(),
        acronym: s.acronym ? String(s.acronym).trim() : '',
        label
      })
    }
  })

  const normalizedSectors = Array.from(sectorMap.values())
  const roles = normalizedSectors.map(s => s.label)

  const matchUserSector = userRow => {
    const hints = [userRow.jobTitle, userRow.location]
      .map(v => String(v || '').trim().toLowerCase())
      .filter(Boolean)
    if (hints.length === 0) return ''
    const matched = normalizedSectors.find(sec => {
      const n = sec.name.toLowerCase()
      const l = sec.label.toLowerCase()
      const a = sec.acronym.toLowerCase()
      return hints.some(h => h === l || h === n || (a && (h === a || h.includes(`(${a})`))))
    })
    return matched ? matched.label : ''
  }

  // 2. Active users carrying `publish:comunicados` or `manage:system`
  const senderMap = new Map()
  ;(users || []).forEach(u => {
    if (!isUserAnnouncementPublisher(u)) return
    const label = String(u.name || '').trim()
    const key = label.toLowerCase()
    if (!senderMap.has(key)) {
      senderMap.set(key, {
        id: Number(u.id),
        label,
        email: String(u.email || '').trim(),
        jobTitle: String(u.jobTitle || '').trim(),
        matchedSector: matchUserSector(u)
      })
    }
  })

  const senders = Array.from(senderMap.values()).sort((a, b) => ptSort(a.label, b.label))

  return { senders, sectors: normalizedSectors, roles }
}

module.exports = {
  ANNOUNCEMENT_CATEGORIES,
  VALID_CATEGORIES,
  RECURRENCE_TYPES,
  VALID_RECURRENCE_TYPES,
  ALLOWED_REACTIONS,
  CATEGORY_PRIORITY,
  canPublishAnnouncements,
  isUserAnnouncementPublisher,
  parseRecurrenceConfig,
  parsePollOptions,
  evaluateRecurrenceWindow,
  sanitizeAnnouncementInput,
  buildReactionsState,
  buildPollState,
  buildAnnouncementEngagementReport,
  buildSenderOptions,
  sortAnnouncements
}
