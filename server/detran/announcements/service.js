const _ = require('lodash')
const { DateTime } = require('luxon')
const { checkWorkflowAccess } = require('../workflow/use-cases')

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

module.exports = {
  ANNOUNCEMENT_CATEGORIES,
  VALID_CATEGORIES,
  RECURRENCE_TYPES,
  VALID_RECURRENCE_TYPES,
  ALLOWED_REACTIONS,
  CATEGORY_PRIORITY,
  canPublishAnnouncements,
  parseRecurrenceConfig,
  parsePollOptions,
  evaluateRecurrenceWindow,
  sanitizeAnnouncementInput,
  buildReactionsState,
  buildPollState,
  sortAnnouncements
}
