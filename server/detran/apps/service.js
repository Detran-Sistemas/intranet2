const DetranApp = require('../../models/detranApp')
const DetranPortalSettings = require('../../models/detranPortalSettings')
const appsCatalog = require('./catalog')

/* global WIKI */

const DEFAULT_WELCOME_SUBTITLE = 'Acompanhe comunicados oficiais, acesse sistemas corporativos e consulte normativos e manuais atualizados em um só lugar.'

const DEFAULT_HOME_LAYOUT = [
  'featured_slide',
  'apps_hub',
  'capabilities',
  'birthdays',
  'knowledge_areas',
  'recent_pages',
  'profile_panel'
]

const VALID_HOME_CARD_SPANS = ['sm', 'md', 'lg', 'full']
const VALID_HOME_CARD_HEIGHTS = ['compact', 'normal', 'tall']

function normalizeHomeLayout(rawLayout) {
  let parsed = rawLayout
  if (typeof rawLayout === 'string' && rawLayout.trim()) {
    try {
      parsed = JSON.parse(rawLayout)
    } catch (err) {
      parsed = null
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.order)) {
    parsed = parsed.order
  }
  if (!Array.isArray(parsed)) {
    return [...DEFAULT_HOME_LAYOUT]
  }
  const seen = new Set()
  const ordered = []
  parsed.forEach(item => {
    const key = String(item || '').trim()
    if (DEFAULT_HOME_LAYOUT.includes(key) && !seen.has(key)) {
      seen.add(key)
      ordered.push(key)
    }
  })
  DEFAULT_HOME_LAYOUT.forEach(key => {
    if (!seen.has(key)) {
      ordered.push(key)
    }
  })
  return ordered
}

function normalizeHomeCardSizes(rawSizes) {
  let parsed = rawSizes
  if (typeof rawSizes === 'string' && rawSizes.trim()) {
    try {
      parsed = JSON.parse(rawSizes)
    } catch (err) {
      parsed = null
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.sizes && typeof parsed.sizes === 'object') {
    parsed = parsed.sizes
  }
  const source = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  const normalized = {}
  DEFAULT_HOME_LAYOUT.forEach(key => {
    const entry = source[key] && typeof source[key] === 'object' ? source[key] : {}
    const span = VALID_HOME_CARD_SPANS.includes(entry.span) ? entry.span : 'full'
    const height = VALID_HOME_CARD_HEIGHTS.includes(entry.height) ? entry.height : 'normal'
    normalized[key] = { span, height }
  })
  return normalized
}

function parseHomeLayoutRecord(rawDbValue) {
  return {
    homeLayout: normalizeHomeLayout(rawDbValue),
    homeCardSizes: normalizeHomeCardSizes(rawDbValue)
  }
}

const ICON_PATTERN = /^(mdi-[a-z0-9-]+|fa[srbl]?\s+fa-[a-z0-9-]+)$/i
const SLUG_PATTERN = /^[a-z0-9-]{2,80}$/

let seedPromise = null

function slugify(value) {
  if (typeof value !== 'string') {
    return ''
  }
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '')
}

function parseBooleanValue(val, fallback) {
  if (val === undefined || val === null) {
    return fallback
  }
  if (typeof val === 'boolean') {
    return val
  }
  if (typeof val === 'string') {
    const clean = val.trim().toLowerCase()
    if (clean === 'false' || clean === '0' || clean === 'no' || clean === '') {
      return false
    }
    if (clean === 'true' || clean === '1' || clean === 'yes') {
      return true
    }
  }
  return Boolean(val)
}

function normalizeAllowedGroupsInput(raw) {
  if (raw === undefined || raw === null) {
    return []
  }

  let items = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (!trimmed) {
      return []
    }
    if (trimmed.startsWith('[')) {
      try {
        items = JSON.parse(trimmed)
      } catch (err) {
        items = trimmed.split(',')
      }
    } else {
      items = trimmed.split(',')
    }
  }

  if (!Array.isArray(items)) {
    throw new Error('allowedGroups deve ser uma lista de grupos.')
  }

  const seen = new Set()
  const result = []
  for (const entry of items) {
    const clean = typeof entry === 'string' ?
      entry.trim() :
      (entry && typeof entry === 'object' ? String(entry.name || entry.text || entry.id || '').trim() : String(entry || '').trim())
    if (!clean) continue
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      result.push(clean.slice(0, 120))
    }
    if (result.length >= 50) break
  }
  return result
}

function hasControlChars(str) {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

function validateAndSanitizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    throw new Error('A URL da aplicação é obrigatória.')
  }
  if (hasControlChars(rawUrl)) {
    throw new Error('A URL contém caracteres inválidos.')
  }

  const url = rawUrl.trim()
  if (!url) {
    throw new Error('A URL da aplicação é obrigatória.')
  }
  if (url.length > 500) {
    throw new Error('A URL da aplicação deve ter no máximo 500 caracteres.')
  }

  const lower = url.toLowerCase()
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    throw new Error('Esquema de URL não permitido.')
  }

  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.startsWith('/\\') || url.includes('\\')) {
      throw new Error('URL relativa inválida.')
    }
    return url
  }

  if (!/^https?:\/\//i.test(url)) {
    throw new Error('A URL deve iniciar com https://, http:// ou /.')
  }

  let parsed
  try {
    parsed = new URL(url)
  } catch (err) {
    throw new Error('A URL deve iniciar com https://, http:// ou /.')
  }

  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname) {
    throw new Error('A URL deve iniciar com https://, http:// ou /.')
  }

  if (parsed.username || parsed.password) {
    throw new Error('A URL não pode conter credenciais (userinfo).')
  }

  return url
}

function validateAndSanitizeAppInput(payload = {}, { isUpdate = false, existing = null } = {}) {
  const source = payload && typeof payload === 'object' ? payload : {}

  const rawNome = source.nome !== undefined ?
    source.nome :
    (isUpdate && existing ? existing.nome : '')
  const nome = typeof rawNome === 'string' ? rawNome.trim() : ''
  if (!nome) {
    throw new Error('O nome da aplicação é obrigatório.')
  }
  if (nome.length > 120) {
    throw new Error('O nome da aplicação deve ter no máximo 120 caracteres.')
  }

  let slug
  if (source.slug !== undefined && String(source.slug).trim() !== '') {
    slug = String(source.slug).trim().toLowerCase()
  } else if (!isUpdate && source.id !== undefined && String(source.id).trim() !== '') {
    slug = String(source.id).trim().toLowerCase()
  } else if (isUpdate && existing) {
    slug = String(existing.slug).trim().toLowerCase()
  } else {
    slug = slugify(nome)
  }
  if (!SLUG_PATTERN.test(slug)) {
    throw new Error('O slug deve conter apenas letras minúsculas, números e hífens (2 a 80 caracteres).')
  }

  const rawDescricao = source.descricao !== undefined ?
    source.descricao :
    (isUpdate && existing ? existing.descricao : '')
  const descricao = typeof rawDescricao === 'string' ? rawDescricao.trim().slice(0, 255) : ''

  const rawIcone = source.icone !== undefined ?
    source.icone :
    (isUpdate && existing ? existing.icone : 'mdi-application')
  const candidateIcon = typeof rawIcone === 'string' ? rawIcone.trim().slice(0, 80) : ''
  const icone = ICON_PATTERN.test(candidateIcon) ? candidateIcon : 'mdi-application'

  const rawIsComingSoon = source.isComingSoon !== undefined ?
    source.isComingSoon :
    (isUpdate && existing ? existing.isComingSoon : false)
  const isComingSoon = parseBooleanValue(rawIsComingSoon, false)

  const rawUrl = source.url !== undefined ?
    source.url :
    (source.ssoStartUrl !== undefined ?
      source.ssoStartUrl :
      (isUpdate && existing ? (existing.url || existing.ssoStartUrl) : ''))
  const trimmedRawUrl = typeof rawUrl === 'string' ? rawUrl.trim() : ''
  const url = (isComingSoon && !trimmedRawUrl) ? '/apps' : validateAndSanitizeUrl(rawUrl)

  const rawAuthType = source.authType !== undefined ?
    source.authType :
    (isUpdate && existing ? existing.authType : 'sso')
  const authType = typeof rawAuthType === 'string' ? rawAuthType.trim().toLowerCase() : 'sso'
  if (authType !== 'sso' && authType !== 'direct') {
    throw new Error('Tipo de autenticação inválido. Valores permitidos: sso, direct.')
  }

  const defaultOpenInNewTab = url !== '/'
  const rawOpenInNewTab = source.openInNewTab !== undefined ?
    source.openInNewTab :
    (isUpdate && existing ? existing.openInNewTab : undefined)
  const openInNewTab = parseBooleanValue(rawOpenInNewTab, defaultOpenInNewTab)

  const rawAllowedGroups = source.allowedGroups !== undefined ?
    source.allowedGroups :
    (isUpdate && existing ? existing.allowedGroups : [])
  const allowedGroups = normalizeAllowedGroupsInput(rawAllowedGroups)

  let sortOrder
  if (source.sortOrder !== undefined && source.sortOrder !== null && source.sortOrder !== '') {
    const parsedOrder = Number(source.sortOrder)
    if (!Number.isFinite(parsedOrder)) {
      throw new Error('sortOrder deve ser um número inteiro.')
    }
    sortOrder = Math.trunc(parsedOrder)
  } else if (isUpdate && existing && existing.sortOrder !== undefined && existing.sortOrder !== null) {
    sortOrder = Math.trunc(Number(existing.sortOrder))
  } else {
    sortOrder = null
  }

  const rawIsActive = source.isActive !== undefined ?
    source.isActive :
    (isUpdate && existing ? existing.isActive : true)
  const isActive = parseBooleanValue(rawIsActive, true)

  return {
    slug,
    nome,
    descricao,
    icone,
    url,
    authType,
    openInNewTab,
    allowedGroups,
    sortOrder,
    isActive,
    isComingSoon
  }
}

function serializeApp(row, user = null, { isAdminView = false } = {}) {
  const slug = String(row.slug || row.id || '').trim().toLowerCase()
  const url = row.url || row.ssoStartUrl || '/'
  const authType = row.authType === 'direct' ? 'direct' : 'sso'
  const isComingSoon = Boolean(row.isComingSoon)
  const normalizedForUrl = {
    slug,
    id: slug,
    url,
    ssoStartUrl: url,
    authType,
    isComingSoon
  }

  const serialized = {
    id: slug,
    dbId: row.id !== undefined ? Number(row.id) : (row.dbId || null),
    slug,
    nome: row.nome,
    descricao: row.descricao || '',
    icone: row.icone || 'mdi-application',
    url,
    ssoStartUrl: url,
    authType,
    openInNewTab: Boolean(row.openInNewTab),
    allowedGroups: Array.isArray(row.allowedGroups) ? row.allowedGroups : [],
    sortOrder: Number.isFinite(Number(row.sortOrder)) ? Number(row.sortOrder) : 0,
    isActive: row.isActive !== undefined ? Boolean(row.isActive) : true,
    isComingSoon,
    resolvedSsoUrl: isComingSoon ? null : appsCatalog.buildSsoUrl(normalizedForUrl, user)
  }

  if (!isAdminView && !serialized.isActive) {
    return null
  }

  return serialized
}

function getSeedSourceApps() {
  if (typeof WIKI !== 'undefined' && WIKI.config) {
    if (Array.isArray(WIKI.config.internalApps) && WIKI.config.internalApps.length > 0) {
      return WIKI.config.internalApps
    }
    if (Array.isArray(WIKI.config.satellites) && WIKI.config.satellites.length > 0) {
      return WIKI.config.satellites
    }
  }
  return appsCatalog.DEFAULT_APPS
}

function buildSeedRows() {
  const sourceApps = getSeedSourceApps()
  const seenSlugs = new Set()
  const rows = []

  sourceApps.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return
    try {
      const candidateSlug = slugify(String(entry.slug || entry.id || entry.nome || `app-${idx + 1}`))
      if (!candidateSlug || seenSlugs.has(candidateSlug)) return

      const clean = validateAndSanitizeAppInput({
        slug: candidateSlug,
        nome: entry.nome || candidateSlug,
        descricao: entry.descricao || '',
        icone: entry.icone || 'mdi-application',
        url: entry.url || entry.ssoStartUrl || '/',
        authType: entry.authType || 'sso',
        openInNewTab: entry.openInNewTab,
        allowedGroups: Array.isArray(entry.allowedGroups) ? entry.allowedGroups : [],
        sortOrder: entry.sortOrder !== undefined ? entry.sortOrder : idx * 10,
        isActive: entry.isActive !== undefined ? entry.isActive : true
      })

      seenSlugs.add(clean.slug)
      rows.push({
        ...clean,
        sortOrder: clean.sortOrder !== null ? clean.sortOrder : idx * 10
      })
    } catch (err) {
      // Ignora entradas inválidas legadas no config.yml durante seed automático
    }
  })

  return rows
}

async function ensurePortalSettingsRow() {
  let settings = await DetranPortalSettings.query().where('key', 'home').first()
  if (!settings) {
    try {
      settings = await DetranPortalSettings.query().insert({
        key: 'home',
        welcomeTitle: null,
        welcomeSubtitle: DEFAULT_WELCOME_SUBTITLE,
        appsSeeded: false
      })
    } catch (err) {
      settings = await DetranPortalSettings.query().where('key', 'home').first()
    }
  }
  return settings
}

async function runEnsureSeeded() {
  const settings = await ensurePortalSettingsRow()
  if (!settings) {
    return null
  }

  if (!settings.appsSeeded) {
    const countResult = await DetranApp.query().resultSize()
    const totalApps = Number(countResult || 0)

    if (totalApps === 0) {
      const seedRows = buildSeedRows()
      if (seedRows.length > 0) {
        await DetranApp.transaction(async trx => {
          const existingRows = await DetranApp.query(trx).select('slug')
          const existingSlugs = new Set(existingRows.map(r => String(r.slug || '').toLowerCase()))

          for (const row of seedRows) {
            if (!existingSlugs.has(row.slug)) {
              await DetranApp.query(trx).insert(row)
              existingSlugs.add(row.slug)
            }
          }
        })
      }
    }

    await DetranPortalSettings.query()
      .patch({ appsSeeded: true })
      .where('key', 'home')
  }

  return DetranPortalSettings.query().where('key', 'home').first()
}

async function ensureSeeded() {
  if (!seedPromise) {
    seedPromise = runEnsureSeeded().finally(() => {
      seedPromise = null
    })
  }
  return seedPromise
}

async function refreshCatalogCache() {
  const rows = await DetranApp.query()
    .orderBy('sortOrder', 'asc')
    .orderBy('id', 'asc')
  appsCatalog.setDbApps(rows)
  return rows
}

async function initCatalog() {
  await ensureSeeded()
  const rows = await refreshCatalogCache()
  return rows
}

async function getNextSortOrder() {
  const lastRow = await DetranApp.query()
    .orderBy('sortOrder', 'desc')
    .orderBy('id', 'desc')
    .first()
  if (!lastRow || !Number.isFinite(Number(lastRow.sortOrder))) {
    return 0
  }
  return Math.trunc(Number(lastRow.sortOrder)) + 10
}

async function getPortalSettings() {
  await ensureSeeded()
  const row = await ensurePortalSettingsRow()
  const parsed = parseHomeLayoutRecord(row && row.homeLayout)
  return {
    welcomeTitle: (row && row.welcomeTitle) ? row.welcomeTitle : '',
    welcomeSubtitle: (row && row.welcomeSubtitle) ? row.welcomeSubtitle : DEFAULT_WELCOME_SUBTITLE,
    homeLayout: parsed.homeLayout,
    homeCardSizes: parsed.homeCardSizes,
    updatedAt: (row && row.updatedAt) ? row.updatedAt : null
  }
}

async function updatePortalSettings(payload = {}, user = null) {
  await ensureSeeded()
  const existing = await ensurePortalSettingsRow()

  let welcomeTitle = existing ? existing.welcomeTitle : null
  if (Object.prototype.hasOwnProperty.call(payload, 'welcomeTitle')) {
    const rawTitle = payload.welcomeTitle === null ? '' : String(payload.welcomeTitle || '')
    const trimmed = rawTitle.trim()
    if (trimmed.length > 200) {
      throw new Error('O título institucional deve ter no máximo 200 caracteres.')
    }
    welcomeTitle = trimmed || null
  }

  let welcomeSubtitle = existing ? existing.welcomeSubtitle : DEFAULT_WELCOME_SUBTITLE
  if (Object.prototype.hasOwnProperty.call(payload, 'welcomeSubtitle')) {
    const rawSub = payload.welcomeSubtitle === null ? '' : String(payload.welcomeSubtitle || '')
    const trimmed = rawSub.trim()
    if (trimmed.length > 500) {
      throw new Error('O subtítulo de boas-vindas deve ter no máximo 500 caracteres.')
    }
    welcomeSubtitle = trimmed || DEFAULT_WELCOME_SUBTITLE
  }

  const hasHomeLayout = Object.prototype.hasOwnProperty.call(payload, 'homeLayout')
  const hasHomeCardSizes = Object.prototype.hasOwnProperty.call(payload, 'homeCardSizes')
  const currentRecord = parseHomeLayoutRecord(existing && existing.homeLayout)

  let nextOrder = currentRecord.homeLayout
  let nextSizes = currentRecord.homeCardSizes

  if (hasHomeLayout) {
    if (payload.homeLayout === null) {
      nextOrder = [...DEFAULT_HOME_LAYOUT]
    } else if (Array.isArray(payload.homeLayout)) {
      nextOrder = normalizeHomeLayout(payload.homeLayout)
    } else if (
      payload.homeLayout &&
      typeof payload.homeLayout === 'object' &&
      Array.isArray(payload.homeLayout.order)
    ) {
      nextOrder = normalizeHomeLayout(payload.homeLayout.order)
      if (payload.homeLayout.sizes && typeof payload.homeLayout.sizes === 'object' && !Array.isArray(payload.homeLayout.sizes)) {
        nextSizes = normalizeHomeCardSizes(payload.homeLayout.sizes)
      }
    } else {
      throw new Error('O layout da Home deve ser uma lista ordenada de blocos válidos.')
    }
  }

  if (hasHomeCardSizes) {
    if (payload.homeCardSizes === null) {
      nextSizes = normalizeHomeCardSizes(null)
    } else if (payload.homeCardSizes && typeof payload.homeCardSizes === 'object' && !Array.isArray(payload.homeCardSizes)) {
      nextSizes = normalizeHomeCardSizes(payload.homeCardSizes)
    } else {
      throw new Error('Os tamanhos dos cards da Home devem ser um objeto válido.')
    }
  }

  const patchPayload = {
    welcomeTitle,
    welcomeSubtitle,
    updatedBy: user && user.id ? Number(user.id) : null
  }
  if (hasHomeLayout || hasHomeCardSizes) {
    patchPayload.homeLayout = JSON.stringify({
      order: nextOrder,
      sizes: nextSizes
    })
  }

  const updated = await DetranPortalSettings.query().patchAndFetchById(existing.id, patchPayload)
  const parsedUpdated = parseHomeLayoutRecord(updated.homeLayout)

  return {
    welcomeTitle: updated.welcomeTitle || '',
    welcomeSubtitle: updated.welcomeSubtitle || DEFAULT_WELCOME_SUBTITLE,
    homeLayout: parsedUpdated.homeLayout,
    homeCardSizes: parsedUpdated.homeCardSizes,
    updatedAt: updated.updatedAt
  }
}

module.exports = {
  DEFAULT_WELCOME_SUBTITLE,
  DEFAULT_HOME_LAYOUT,
  VALID_HOME_CARD_SPANS,
  VALID_HOME_CARD_HEIGHTS,
  normalizeHomeLayout,
  normalizeHomeCardSizes,
  parseHomeLayoutRecord,
  slugify,
  validateAndSanitizeUrl,
  validateAndSanitizeAppInput,
  serializeApp,
  ensureSeeded,
  refreshCatalogCache,
  initCatalog,
  getNextSortOrder,
  getPortalSettings,
  updatePortalSettings
}
