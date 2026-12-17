const crypto = require('crypto')
const path = require('path')
const fs = require('fs-extra')
const DetranUserProfile = require('../../models/detranUserProfile')
const DetranUserAvatar = require('../../models/detranUserAvatar')
const DetranSector = require('../../models/detranSector')
const { formatSectorLabel, serializeSector } = require('../sectors/service')

/* global WIKI */

const AVATAR_MAX_BYTES = 2 * 1024 * 1024 // 2 MB

const ALLOWED_AVATAR_MIMES = Object.freeze({
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
})

const EXT_TO_MIME = Object.freeze({
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp'
})

const AVATAR_FILENAME_REGEX = /^avatar_(\d+)_([0-9a-zA-Z_-]{6,64})\.(jpg|png|webp)$/

const PRESET_AVATARS = Object.freeze([
  { id: 'esmeralda', label: 'Esmeralda', url: '/_assets/svg/detran-avatars/avatar-esmeralda.svg', accent: '#33a65b' },
  { id: 'floresta', label: 'Floresta', url: '/_assets/svg/detran-avatars/avatar-floresta.svg', accent: '#10b981' },
  { id: 'serra', label: 'Serra', url: '/_assets/svg/detran-avatars/avatar-serra.svg', accent: '#0ea5e9' },
  { id: 'horizontes', label: 'Horizontes', url: '/_assets/svg/detran-avatars/avatar-horizontes.svg', accent: '#14b8a6' },
  { id: 'ouro', label: 'Ouro', url: '/_assets/svg/detran-avatars/avatar-ouro.svg', accent: '#f59e0b' },
  { id: 'safira', label: 'Safira', url: '/_assets/svg/detran-avatars/avatar-safira.svg', accent: '#6366f1' },
  { id: 'coral', label: 'Coral', url: '/_assets/svg/detran-avatars/avatar-coral.svg', accent: '#f43f5e' },
  { id: 'grafite', label: 'Grafite', url: '/_assets/svg/detran-avatars/avatar-grafite.svg', accent: '#475569' }
])

const PRESET_AVATAR_URL_SET = new Set(PRESET_AVATARS.map(item => item.url))

const DEFAULT_INTEREST_TOPICS = Object.freeze([
  'Habilitação (CNH)',
  'Veículos e Licenciamento',
  'Normativos e Portarias',
  'Tecnologia e Sistemas',
  'Gestão de Pessoas e RH',
  'Atendimento ao Cidadão',
  'Educação para o Trânsito',
  'Administrativo e Licitações',
  'Comunicação Interna',
  'Fiscalização e Operações'
])

const PT_BR_MONTHS = Object.freeze([
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro'
])

/**
 * Inspect binary magic bytes strictly for JPEG, PNG, or WebP.
 * Never trusts client-supplied Content-Type or filename extension.
 *
 * @param {Buffer} buf
 * @returns {string|null}
 */
function detectAvatarMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) {
    // JPEG minimum header is 3 bytes, PNG is 8 bytes, WebP is 12 bytes
    if (!Buffer.isBuffer(buf) || buf.length < 3) return null
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
    buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A
  ) {
    return 'image/png'
  }

  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
    return 'image/jpeg'
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }

  return null
}

/**
 * Validates raw avatar buffer size and real binary magic bytes.
 *
 * @param {Buffer} buffer
 * @returns {{ mimeType: string, ext: string, size: number }}
 */
function validateAvatarBinary(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new Error('Nenhum arquivo de imagem válido foi enviado.')
  }
  if (buffer.length > AVATAR_MAX_BYTES) {
    throw new Error('A foto de perfil deve ter no máximo 2 MB.')
  }
  const detectedMime = detectAvatarMime(buffer)
  if (!detectedMime || !ALLOWED_AVATAR_MIMES[detectedMime]) {
    throw new Error('Formato de imagem inválido. Envie apenas arquivos JPG, PNG ou WebP.')
  }
  return {
    mimeType: detectedMime,
    ext: ALLOWED_AVATAR_MIMES[detectedMime],
    size: buffer.length
  }
}

/**
 * Parses a base64 image dataUrl payload strictly for JPG/PNG/WebP.
 *
 * @param {string} dataUrl
 * @returns {Buffer}
 */
function decodeAvatarDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.trim()) {
    throw new Error('Dados da imagem ausentes.')
  }
  const match = dataUrl.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i)
  if (!match) {
    throw new Error('Formato de imagem inválido. Envie apenas arquivos JPG, PNG ou WebP.')
  }
  const base64Body = match[2].replace(/\s+/g, '')
  // Quick upper-bound check before allocating large buffers
  const estimatedBytes = Math.ceil((base64Body.length * 3) / 4)
  if (estimatedBytes > AVATAR_MAX_BYTES + 1024) {
    throw new Error('A foto de perfil deve ter no máximo 2 MB.')
  }
  return Buffer.from(base64Body, 'base64')
}

function stripControlChars(str, { allowNewlines = false } = {}) {
  let out = ''
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (allowNewlines && (code === 0x0a || code === 0x0d)) {
      out += str[i]
      continue
    }
    if (code < 0x20 || code === 0x7f) {
      continue
    }
    out += str[i]
  }
  return out
}

function parseBooleanValue(val, fallback) {
  if (val === undefined || val === null) {
    return fallback
  }
  if (typeof val === 'boolean') {
    return val
  }
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase()
    if (lower === 'false' || lower === '0' || lower === 'no' || lower === '') return false
    if (lower === 'true' || lower === '1' || lower === 'yes') return true
  }
  return Boolean(val)
}

/**
 * Validates full ISO birthDate (YYYY-MM-DD), rejecting impossible dates and future dates.
 *
 * @param {string|null|undefined} raw
 * @param {Date} [nowDate]
 * @returns {string|null}
 */
function validateBirthDate(raw, nowDate = new Date()) {
  if (raw === undefined || raw === null) {
    return null
  }
  const str = String(raw).trim()
  if (!str) {
    return null
  }
  const match = str.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) {
    throw new Error('Informe uma data de nascimento válida no formato AAAA-MM-DD.')
  }
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])

  const currentYear = nowDate.getUTCFullYear()
  if (year < 1900 || year > currentYear) {
    throw new Error(`O ano de nascimento deve estar entre 1900 e ${currentYear}.`)
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error('Data de nascimento inválida.')
  }

  // Calendar exactness check (rejects Feb 30, Apr 31, non-leap Feb 29, etc.)
  const probe = new Date(Date.UTC(year, month - 1, day))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error('Data de nascimento inválida no calendário.')
  }

  // Reject future dates (compare against today's date in UTC/Sao Paulo safely)
  const todayParts = getSaoPauloDateParts(nowDate)
  const candidateKey = year * 10000 + month * 100 + day
  const todayKey = todayParts.year * 10000 + todayParts.month * 100 + todayParts.day
  if (candidateKey > todayKey) {
    throw new Error('A data de nascimento não pode estar no futuro.')
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Validates avatarUrl against strict allowlist:
 * - empty string / null (initials mode)
 * - official preset SVG under /_assets/svg/detran-avatars/
 * - uploaded avatar belonging strictly to the authenticated userId
 *
 * @param {string|null|undefined} rawUrl
 * @param {number} userId
 * @returns {string}
 */
function validateAvatarUrl(rawUrl, userId) {
  if (rawUrl === undefined || rawUrl === null) {
    return ''
  }
  const trimmed = String(rawUrl).trim()
  if (!trimmed) {
    return ''
  }
  if (trimmed.length > 255) {
    throw new Error('URL de avatar inválida.')
  }
  if (PRESET_AVATAR_URL_SET.has(trimmed)) {
    return trimmed
  }
  const uploadedPrefix = '/api/detran/profile/avatars/'
  if (trimmed.startsWith(uploadedPrefix)) {
    const filename = trimmed.slice(uploadedPrefix.length)
    const match = filename.match(AVATAR_FILENAME_REGEX)
    if (match && Number(match[1]) === Number(userId)) {
      return trimmed
    }
  }
  throw new Error('Avatar selecionado não é permitido.')
}

function sanitizeStringArray(raw, { maxItems = 15, maxLen = 80, fieldLabel = 'lista' } = {}) {
  if (raw === undefined || raw === null) {
    return []
  }
  let list = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) return []
    if (trimmed.startsWith('[')) {
      try {
        list = JSON.parse(trimmed)
      } catch (err) {
        list = trimmed.split(',')
      }
    } else {
      list = trimmed.split(',')
    }
  }
  if (!Array.isArray(list)) {
    throw new Error(`Formato inválido para ${fieldLabel}.`)
  }
  const seen = new Set()
  const result = []
  for (const entry of list) {
    const clean = stripControlChars(String(entry || '')).trim().slice(0, maxLen)
    if (!clean) continue
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(clean)
    }
    if (result.length >= maxItems) break
  }
  return result
}

/**
 * Validates and sanitizes profile/onboarding payload.
 *
 * @param {Object} payload
 * @param {{ userId: number, existing?: Object|null, nowDate?: Date }} options
 */
function validateAndSanitizeProfileInput(payload = {}, { userId, existing = null, nowDate = new Date() } = {}) {
  const src = payload && typeof payload === 'object' ? payload : {}

  const birthDate = src.birthDate !== undefined ?
    validateBirthDate(src.birthDate, nowDate) :
    (existing ? existing.birthDate || null : null)

  const showBirthday = src.showBirthday !== undefined ?
    parseBooleanValue(src.showBirthday, true) :
    (existing && existing.showBirthday !== undefined ? Boolean(existing.showBirthday) : true)

  let sectorId = existing ? (existing.sectorId || null) : null
  if (src.sectorId !== undefined) {
    if (src.sectorId === null || src.sectorId === '' || src.sectorId === 'other') {
      sectorId = null
    } else {
      const parsedSector = Number(src.sectorId)
      if (!Number.isInteger(parsedSector) || parsedSector <= 0) {
        throw new Error('Setor/unidade selecionado é inválido.')
      }
      sectorId = parsedSector
    }
  }

  let department = existing ? (existing.department || null) : null
  if (src.department !== undefined) {
    const cleanDept = stripControlChars(String(src.department || '')).trim()
    if (cleanDept.length > 160) {
      throw new Error('A lotação/unidade deve ter no máximo 160 caracteres.')
    }
    department = cleanDept || null
  }

  let jobTitle = existing ? (existing.jobTitle || null) : null
  if (src.jobTitle !== undefined) {
    const cleanJob = stripControlChars(String(src.jobTitle || '')).trim()
    if (cleanJob.length > 160) {
      throw new Error('O cargo/função deve ter no máximo 160 caracteres.')
    }
    jobTitle = cleanJob || null
  }

  let phoneExtension = existing ? (existing.phoneExtension || null) : null
  if (src.phoneExtension !== undefined) {
    const cleanPhone = stripControlChars(String(src.phoneExtension || '')).trim()
    if (cleanPhone.length > 40) {
      throw new Error('O ramal/telefone deve ter no máximo 40 caracteres.')
    }
    phoneExtension = cleanPhone || null
  }

  let bio = existing ? (existing.bio || null) : null
  if (src.bio !== undefined) {
    const cleanBio = stripControlChars(String(src.bio || ''), { allowNewlines: true }).trim()
    if (cleanBio.length > 400) {
      throw new Error('A bio curta deve ter no máximo 400 caracteres.')
    }
    bio = cleanBio || null
  }

  let avatarUrl = existing ? (existing.avatarUrl || '') : ''
  if (src.avatarUrl !== undefined) {
    avatarUrl = validateAvatarUrl(src.avatarUrl, userId)
  }

  const interests = src.interests !== undefined ?
    sanitizeStringArray(src.interests, { maxItems: 15, maxLen: 60, fieldLabel: 'interesses' }) :
    (existing && Array.isArray(existing.interests) ? existing.interests : [])

  const preferredUnits = src.preferredUnits !== undefined ?
    sanitizeStringArray(src.preferredUnits, { maxItems: 15, maxLen: 160, fieldLabel: 'unidades de interesse' }) :
    (existing && Array.isArray(existing.preferredUnits) ? existing.preferredUnits : [])

  const completeOnboarding = parseBooleanValue(src.completeOnboarding, false)

  return {
    birthDate,
    showBirthday,
    sectorId,
    department,
    jobTitle,
    phoneExtension,
    bio,
    avatarUrl: avatarUrl || null,
    interests,
    preferredUnits,
    completeOnboarding
  }
}

/**
 * Extracts year/month/day in America/Sao_Paulo timezone (with safe UTC fallback).
 *
 * @param {Date} [dateInput]
 * @returns {{ year: number, month: number, day: number }}
 */
function getSaoPauloDateParts(dateInput = new Date()) {
  const dt = dateInput instanceof Date && !Number.isNaN(dateInput.getTime()) ? dateInput : new Date()
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    })
    const formatted = formatter.format(dt) // YYYY-MM-DD
    const m = formatted.match(/^(\d{4})-(\d{2})-(\d{2})$/)
    if (m) {
      return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
    }
  } catch (err) {
    // Fallback to local/UTC parts if ICU timezone data is missing
  }
  return {
    year: dt.getFullYear(),
    month: dt.getMonth() + 1,
    day: dt.getDate()
  }
}

function parseBirthMonthDay(birthDate) {
  if (typeof birthDate !== 'string') return null
  const m = birthDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return { month, day }
}

/**
 * Serializes a single public birthday entry under strict LGPD rules:
 * NEVER exposes birthDate, birthYear, age, email, or phoneExtension.
 *
 * @param {Object} row
 * @param {{ month: number, day: number }} todayParts
 */
function serializePublicBirthdayItem(row, todayParts) {
  if (!row || !row.showBirthday) return null
  const md = parseBirthMonthDay(row.birthDate)
  if (!md) return null

  const dayStr = String(md.day).padStart(2, '0')
  const monthStr = String(md.month).padStart(2, '0')

  return {
    userId: Number(row.userId),
    name: String(row.name || '').trim() || 'Servidor(a)',
    avatarUrl: row.avatarUrl ? String(row.avatarUrl).trim() : '',
    department: row.department ? String(row.department).trim() : '',
    jobTitle: row.jobTitle ? String(row.jobTitle).trim() : '',
    birthDay: md.day,
    birthMonth: md.month,
    displayDate: `${dayStr}/${monthStr}`,
    isToday: md.month === todayParts.month && md.day === todayParts.day
  }
}

/**
 * Filters and formats today's and month's birthdays from joined profile+user rows.
 *
 * @param {Array<Object>} rows
 * @param {{ referenceDate?: Date, requestedMonth?: number|string|null }} [options]
 */
function computeBirthdaysPayload(rows = [], { referenceDate = new Date(), requestedMonth = null } = {}) {
  const todayParts = getSaoPauloDateParts(referenceDate)
  const parsedRequested = requestedMonth !== null && requestedMonth !== undefined && requestedMonth !== '' ?
    Number(requestedMonth) :
    todayParts.month
  const targetMonth = Number.isInteger(parsedRequested) && parsedRequested >= 1 && parsedRequested <= 12 ?
    parsedRequested :
    todayParts.month

  const monthList = []
  for (const row of (Array.isArray(rows) ? rows : [])) {
    if (!row) continue
    if (Number(row.userId) <= 0 || Number(row.userId) === 2) continue
    if (row.isActive === false || row.isActive === 0) continue
    if (!row.showBirthday) continue

    const item = serializePublicBirthdayItem(row, todayParts)
    if (!item) continue
    if (item.birthMonth === targetMonth) {
      monthList.push(item)
    }
  }

  monthList.sort((a, b) => {
    if (a.birthDay !== b.birthDay) return a.birthDay - b.birthDay
    return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
  })

  const today = monthList.filter(item => item.isToday)

  return {
    month: targetMonth,
    monthLabel: PT_BR_MONTHS[targetMonth - 1] || '',
    todayDay: todayParts.day,
    todayMonth: todayParts.month,
    today,
    monthList,
    totalToday: today.length,
    totalMonth: monthList.length
  }
}

function serializeOwnProfile(profileRow, baseUser = {}) {
  const status = (profileRow && profileRow.onboardingStatus) || 'pending'
  const birthDate = (profileRow && profileRow.birthDate) || null
  const md = parseBirthMonthDay(birthDate)

  const avatarUrl = (profileRow && profileRow.avatarUrl) ||
    (baseUser && baseUser.pictureUrl && baseUser.pictureUrl !== 'internal' ? baseUser.pictureUrl : '') ||
    ''

  return {
    userId: Number(baseUser.id || (profileRow && profileRow.userId) || 0),
    name: String(baseUser.name || '').trim(),
    email: String(baseUser.email || '').trim(),
    birthDate,
    birthDay: md ? md.day : null,
    birthMonth: md ? md.month : null,
    showBirthday: profileRow && profileRow.showBirthday !== undefined ? Boolean(profileRow.showBirthday) : true,
    sectorId: profileRow && profileRow.sectorId ? Number(profileRow.sectorId) : null,
    department: (profileRow && profileRow.department) || (baseUser && baseUser.location) || '',
    jobTitle: (profileRow && profileRow.jobTitle) || (baseUser && baseUser.jobTitle) || '',
    phoneExtension: (profileRow && profileRow.phoneExtension) || '',
    bio: (profileRow && profileRow.bio) || '',
    avatarUrl,
    interests: profileRow && Array.isArray(profileRow.interests) ? profileRow.interests : [],
    preferredUnits: profileRow && Array.isArray(profileRow.preferredUnits) ? profileRow.preferredUnits : [],
    onboardingStatus: status,
    shouldShowOnboarding: status !== 'completed',
    onboardingCompletedAt: (profileRow && profileRow.onboardingCompletedAt) || null,
    onboardingSkippedAt: (profileRow && profileRow.onboardingSkippedAt) || null,
    createdAt: (profileRow && profileRow.createdAt) || null,
    updatedAt: (profileRow && profileRow.updatedAt) || null
  }
}

function resolveAvatarsDir(customDir = null) {
  if (customDir) {
    return path.resolve(customDir)
  }
  const rootPath = (typeof WIKI !== 'undefined' && WIKI && WIKI.ROOTPATH) ? WIKI.ROOTPATH : process.cwd()
  const dataPath = (typeof WIKI !== 'undefined' && WIKI && WIKI.config && WIKI.config.dataPath) ? WIKI.config.dataPath : 'data'
  return path.resolve(rootPath, dataPath, 'avatars')
}

async function fetchBaseUserFromDb(user) {
  const fallback = {
    id: Number(user.id),
    name: user.name || '',
    email: user.email || '',
    jobTitle: user.jobTitle || '',
    location: user.location || '',
    pictureUrl: user.pictureUrl || ''
  }
  if (typeof WIKI !== 'undefined' && WIKI && WIKI.models && WIKI.models.users && typeof WIKI.models.users.query === 'function') {
    try {
      const dbUser = await WIKI.models.users.query()
        .select('id', 'name', 'email', 'jobTitle', 'location', 'pictureUrl')
        .findById(Number(user.id))
      if (dbUser) {
        return {
          ...fallback,
          name: dbUser.name || fallback.name,
          email: dbUser.email || fallback.email,
          jobTitle: dbUser.jobTitle || '',
          location: dbUser.location || '',
          pictureUrl: dbUser.pictureUrl || ''
        }
      }
    } catch (err) {
      // Fallback safely to req.user
    }
  }
  return fallback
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

async function syncCoreUserDbPatch(userId, fields = {}, trx = null) {
  try {
    const patch = {}
    if (fields.jobTitle !== undefined) {
      patch.jobTitle = String(fields.jobTitle || '').slice(0, 255)
    }
    if (fields.location !== undefined) {
      patch.location = String(fields.location || '').slice(0, 255)
    }
    if (fields.pictureUrl !== undefined) {
      patch.pictureUrl = String(fields.pictureUrl || '').slice(0, 255)
    }
    if (Object.keys(patch).length === 0) {
      return
    }
    // Use the active Knex transaction directly so SQLite/Postgres never acquires a second pool connection inside a transaction
    if (typeof trx === 'function') {
      await trx('users').where('id', Number(userId)).update(patch)
      return
    }
    if (typeof WIKI !== 'undefined' && WIKI && WIKI.models && WIKI.models.users && typeof WIKI.models.users.query === 'function') {
      await WIKI.models.users.query().patch(patch).where('id', Number(userId))
    }
  } catch (err) {
    // Non-fatal: extended profile remains authoritative
  }
}

async function refreshCoreUserJwt(userId) {
  let refreshedJwt = null
  if (typeof WIKI === 'undefined' || !WIKI || !WIKI.models || !WIKI.models.users) {
    return { jwt: null }
  }
  try {
    if (typeof WIKI.models.users.refreshToken === 'function') {
      const tokenObj = await WIKI.models.users.refreshToken(Number(userId))
      if (tokenObj && tokenObj.token) {
        refreshedJwt = tokenObj.token
      }
    }
  } catch (err) {
    // Non-fatal: JWT will refresh naturally on next request
  }
  return { jwt: refreshedJwt }
}

async function listActiveSectors() {
  try {
    const rows = await DetranSector.query()
      .where('isActive', true)
      .orderBy('sortOrder', 'asc')
      .orderBy('name', 'asc')
    return rows.map(serializeSector)
  } catch (err) {
    return []
  }
}

async function getMyProfilePayload(user) {
  const userId = Number(user.id)
  const [profileRow, baseUser, sectors] = await Promise.all([
    DetranUserProfile.query().where('userId', userId).first(),
    fetchBaseUserFromDb(user),
    listActiveSectors()
  ])

  return {
    profile: serializeOwnProfile(profileRow, baseUser),
    sectors,
    presetAvatars: PRESET_AVATARS,
    suggestedInterests: DEFAULT_INTEREST_TOPICS
  }
}

async function saveUserProfile(user, payload = {}) {
  const userId = Number(user.id)

  const saved = await DetranUserProfile.transaction(async trx => {
    const existing = await DetranUserProfile.query(trx).where('userId', userId).first()
    const cleanInput = validateAndSanitizeProfileInput(payload, { userId, existing })

    let nextDept = cleanInput.department
    const nextSectorId = cleanInput.sectorId
    if (nextSectorId !== null) {
      const sector = await DetranSector.query(trx).findById(nextSectorId)
      if (!sector) {
        throw new Error('O setor/unidade selecionado não foi encontrado.')
      }
      if (!nextDept) {
        nextDept = formatSectorLabel(sector)
      }
    }

    const now = new Date().toISOString()
    let nextStatus = existing ? existing.onboardingStatus : 'pending'
    let completedAt = existing ? existing.onboardingCompletedAt : null
    const skippedAt = existing ? existing.onboardingSkippedAt : null

    if (cleanInput.completeOnboarding) {
      nextStatus = 'completed'
      completedAt = completedAt || now
    }

    const recordData = {
      birthDate: cleanInput.birthDate,
      showBirthday: cleanInput.showBirthday,
      sectorId: nextSectorId,
      department: nextDept,
      jobTitle: cleanInput.jobTitle,
      phoneExtension: cleanInput.phoneExtension,
      bio: cleanInput.bio,
      avatarUrl: cleanInput.avatarUrl,
      interests: cleanInput.interests,
      preferredUnits: cleanInput.preferredUnits,
      onboardingStatus: nextStatus,
      onboardingCompletedAt: completedAt,
      onboardingSkippedAt: skippedAt
    }

    let upserted
    if (existing) {
      upserted = await DetranUserProfile.query(trx).patchAndFetchById(existing.id, recordData)
    } else {
      try {
        upserted = await DetranUserProfile.query(trx).insertAndFetch({
          userId,
          ...recordData
        })
      } catch (err) {
        if (!isUniqueConstraintError(err)) throw err
        const raced = await DetranUserProfile.query(trx).where('userId', userId).first()
        if (!raced) throw err
        upserted = await DetranUserProfile.query(trx).patchAndFetchById(raced.id, recordData)
      }
    }

    const syncFields = {}
    if (payload.jobTitle !== undefined) {
      syncFields.jobTitle = resolvedOrEmpty(cleanInput.jobTitle)
    }
    if (payload.department !== undefined || payload.sectorId !== undefined) {
      syncFields.location = resolvedOrEmpty(nextDept)
    }
    if (payload.avatarUrl !== undefined) {
      syncFields.pictureUrl = resolvedOrEmpty(cleanInput.avatarUrl)
    }
    await syncCoreUserDbPatch(userId, syncFields, trx)

    return upserted
  })

  // Refresh JWT post-commit only when core fields mirrored in JWT changed
  const shouldRefreshJwt = payload.jobTitle !== undefined ||
    payload.department !== undefined ||
    payload.sectorId !== undefined ||
    payload.avatarUrl !== undefined
  const { jwt } = shouldRefreshJwt ? await refreshCoreUserJwt(userId) : { jwt: null }
  const baseUser = await fetchBaseUserFromDb(user)

  return {
    profile: serializeOwnProfile(saved, baseUser),
    jwt
  }
}

function resolvedOrEmpty(val) {
  return val ? String(val) : ''
}

async function skipUserOnboarding(user) {
  const userId = Number(user.id)
  const saved = await DetranUserProfile.transaction(async trx => {
    const existing = await DetranUserProfile.query(trx).where('userId', userId).first()
    const now = new Date().toISOString()

    if (existing) {
      if (existing.onboardingStatus === 'completed') {
        return existing
      }
      return DetranUserProfile.query(trx).patchAndFetchById(existing.id, {
        onboardingStatus: 'skipped',
        onboardingSkippedAt: existing.onboardingSkippedAt || now
      })
    }

    try {
      return await DetranUserProfile.query(trx).insertAndFetch({
        userId,
        showBirthday: true,
        onboardingStatus: 'skipped',
        onboardingSkippedAt: now
      })
    } catch (err) {
      if (!isUniqueConstraintError(err)) throw err
      const raced = await DetranUserProfile.query(trx).where('userId', userId).first()
      if (!raced) throw err
      if (raced.onboardingStatus === 'completed') return raced
      return DetranUserProfile.query(trx).patchAndFetchById(raced.id, {
        onboardingStatus: 'skipped',
        onboardingSkippedAt: raced.onboardingSkippedAt || now
      })
    }
  })

  const baseUser = await fetchBaseUserFromDb(user)
  return {
    profile: serializeOwnProfile(saved, baseUser)
  }
}

async function saveUserAvatarUpload(user, { buffer, avatarsDir = null } = {}) {
  const userId = Number(user.id)
  const validated = validateAvatarBinary(buffer)

  const rand = crypto.randomBytes(6).toString('hex')
  const filename = `avatar_${userId}_${Date.now()}_${rand}${validated.ext}`
  const targetDir = resolveAvatarsDir(avatarsDir)
  const fullPath = path.resolve(targetDir, filename)
  if (!fullPath.startsWith(targetDir + path.sep)) {
    throw new Error('Caminho de armazenamento de avatar inválido.')
  }

  const avatarUrl = `/api/detran/profile/avatars/${filename}`

  // Persist avatar binary, profile link, and core user record atomically in DB first
  await DetranUserAvatar.transaction(async trx => {
    const existingAvatar = await DetranUserAvatar.query(trx).where('userId', userId).first()
    if (existingAvatar) {
      await DetranUserAvatar.query(trx).patchAndFetchById(existingAvatar.id, {
        filename,
        mimeType: validated.mimeType,
        fileSize: validated.size,
        data: buffer
      })
    } else {
      try {
        await DetranUserAvatar.query(trx).insert({
          userId,
          filename,
          mimeType: validated.mimeType,
          fileSize: validated.size,
          data: buffer
        })
      } catch (err) {
        if (!isUniqueConstraintError(err)) throw err
        const raced = await DetranUserAvatar.query(trx).where('userId', userId).first()
        if (!raced) throw err
        await DetranUserAvatar.query(trx).patchAndFetchById(raced.id, {
          filename,
          mimeType: validated.mimeType,
          fileSize: validated.size,
          data: buffer
        })
      }
    }

    const existingProfile = await DetranUserProfile.query(trx).where('userId', userId).first()
    if (existingProfile) {
      await DetranUserProfile.query(trx).patchAndFetchById(existingProfile.id, { avatarUrl })
    } else {
      try {
        await DetranUserProfile.query(trx).insert({
          userId,
          showBirthday: true,
          avatarUrl,
          onboardingStatus: 'pending'
        })
      } catch (err) {
        if (!isUniqueConstraintError(err)) throw err
        const racedProfile = await DetranUserProfile.query(trx).where('userId', userId).first()
        if (!racedProfile) throw err
        await DetranUserProfile.query(trx).patchAndFetchById(racedProfile.id, { avatarUrl })
      }
    }

    await syncCoreUserDbPatch(userId, { pictureUrl: avatarUrl }, trx)
  })

  // Write filesystem cache post-commit (DB holds durable copy if disk is ephemeral)
  try {
    await fs.ensureDir(targetDir)
    await fs.writeFile(fullPath, buffer)
  } catch (err) {
    // Non-fatal: readAvatarBinary falls back to durable DB binary in DetranUserAvatar
  }

  const { jwt } = await refreshCoreUserJwt(userId)

  return {
    avatarUrl,
    filename,
    mimeType: validated.mimeType,
    size: validated.size,
    jwt
  }
}

async function readAvatarBinary(filename, { avatarsDir = null } = {}) {
  const cleanName = String(filename || '').trim()
  if (!AVATAR_FILENAME_REGEX.test(cleanName)) {
    return null
  }

  const targetDir = resolveAvatarsDir(avatarsDir)
  const fullPath = path.resolve(targetDir, cleanName)
  if (!fullPath.startsWith(targetDir + path.sep)) {
    return null
  }

  // 1. Try fast local filesystem read
  if (await fs.pathExists(fullPath)) {
    const buf = await fs.readFile(fullPath)
    const detected = detectAvatarMime(buf)
    if (detected) {
      return {
        buffer: buf,
        mimeType: detected
      }
    }
  }

  // 2. Fallback to durable DB binary copy (e.g. after container restart)
  const dbAvatar = await DetranUserAvatar.query().where('filename', cleanName).first()
  if (dbAvatar && dbAvatar.data) {
    const buf = Buffer.isBuffer(dbAvatar.data) ? dbAvatar.data : Buffer.from(dbAvatar.data)
    const ext = path.extname(cleanName).toLowerCase()
    const mimeType = detectAvatarMime(buf) || dbAvatar.mimeType || EXT_TO_MIME[ext]
    if (mimeType) {
      try {
        await fs.ensureDir(targetDir)
        await fs.writeFile(fullPath, buf)
      } catch (err) {
        // Non-fatal if disk is read-only
      }
      return {
        buffer: buf,
        mimeType
      }
    }
  }

  return null
}

async function fetchPublicBirthdays({ requestedMonth = null, referenceDate = new Date() } = {}) {
  const knex = DetranUserProfile.knex()
  const rows = await knex('detranUserProfiles as p')
    .innerJoin('users as u', 'p.userId', 'u.id')
    .select(
      'p.userId',
      'p.birthDate',
      'p.showBirthday',
      'p.department',
      'p.jobTitle',
      'p.avatarUrl',
      'u.name',
      'u.isActive',
      'u.pictureUrl',
      'u.location',
      'u.jobTitle as userJobTitle'
    )
    .where('p.showBirthday', true)
    .whereNotNull('p.birthDate')
    .where('u.isActive', true)
    .whereNot('u.id', 2)

  const normalized = rows.map(row => ({
    userId: row.userId,
    name: row.name,
    isActive: Boolean(row.isActive),
    birthDate: row.birthDate,
    showBirthday: Boolean(row.showBirthday),
    department: row.department || row.location || '',
    jobTitle: row.jobTitle || row.userJobTitle || '',
    avatarUrl: row.avatarUrl || (row.pictureUrl && row.pictureUrl !== 'internal' ? row.pictureUrl : '')
  }))

  return computeBirthdaysPayload(normalized, { referenceDate, requestedMonth })
}

module.exports = {
  AVATAR_MAX_BYTES,
  ALLOWED_AVATAR_MIMES,
  AVATAR_FILENAME_REGEX,
  PRESET_AVATARS,
  DEFAULT_INTEREST_TOPICS,
  PT_BR_MONTHS,
  detectAvatarMime,
  validateAvatarBinary,
  decodeAvatarDataUrl,
  validateBirthDate,
  validateAvatarUrl,
  validateAndSanitizeProfileInput,
  getSaoPauloDateParts,
  serializePublicBirthdayItem,
  computeBirthdaysPayload,
  serializeOwnProfile,
  resolveAvatarsDir,
  getMyProfilePayload,
  saveUserProfile,
  skipUserOnboarding,
  saveUserAvatarUpload,
  readAvatarBinary,
  fetchPublicBirthdays
}
