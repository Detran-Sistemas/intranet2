const Model = require('objection').Model

function normalizeAllowedGroups(val) {
  if (val === undefined) {
    return undefined
  }
  if (val === null) {
    return []
  }

  let items = val
  if (typeof val === 'string') {
    const trimmed = val.trim()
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
    return []
  }

  const seen = new Set()
  const out = []
  for (const item of items) {
    const clean = typeof item === 'string' ?
      item.trim() :
      (item && typeof item === 'object' ? String(item.name || item.text || item.id || '').trim() : String(item || '').trim())
    if (!clean) continue
    const key = clean.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      out.push(clean)
    }
  }
  return out
}

/**
 * Detran Corporate Applications Catalog Model
 */
module.exports = class DetranApp extends Model {
  static get tableName() {
    return 'detranApps'
  }

  static get jsonAttributes() {
    return ['allowedGroups']
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['slug', 'nome', 'url'],
      properties: {
        id: { type: 'integer' },
        slug: { type: 'string', minLength: 2, maxLength: 80 },
        nome: { type: 'string', minLength: 1, maxLength: 120 },
        descricao: { type: ['string', 'null'], maxLength: 255 },
        icone: { type: 'string', maxLength: 80, default: 'mdi-application' },
        url: { type: 'string', minLength: 1, maxLength: 500 },
        authType: { type: 'string', enum: ['sso', 'direct'], default: 'sso' },
        openInNewTab: { type: 'boolean', default: true },
        allowedGroups: { type: ['array', 'string', 'null'] },
        sortOrder: { type: 'integer', default: 0 },
        isActive: { type: 'boolean', default: true },
        isComingSoon: { type: 'boolean', default: false },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    const now = new Date().toISOString()
    this.createdAt = now
    this.updatedAt = now
    if (typeof this.slug === 'string') {
      this.slug = this.slug.trim().toLowerCase()
    }
    this.allowedGroups = this.allowedGroups !== undefined ?
      normalizeAllowedGroups(this.allowedGroups) :
      []
  }

  $beforeUpdate() {
    this.updatedAt = new Date().toISOString()
    if (typeof this.slug === 'string') {
      this.slug = this.slug.trim().toLowerCase()
    }
    if (this.allowedGroups !== undefined) {
      this.allowedGroups = normalizeAllowedGroups(this.allowedGroups)
    }
  }

  $parseDatabaseJson(json) {
    const parsed = super.$parseDatabaseJson(json)
    if (!parsed || typeof parsed !== 'object') {
      return parsed
    }

    if (parsed.openInNewTab !== undefined && parsed.openInNewTab !== null) {
      parsed.openInNewTab = Boolean(parsed.openInNewTab)
    }
    if (parsed.isActive !== undefined && parsed.isActive !== null) {
      parsed.isActive = Boolean(parsed.isActive)
    }
    if (parsed.isComingSoon !== undefined && parsed.isComingSoon !== null) {
      parsed.isComingSoon = Boolean(parsed.isComingSoon)
    }
    if (Object.prototype.hasOwnProperty.call(parsed, 'allowedGroups')) {
      if (typeof parsed.allowedGroups === 'string') {
        try {
          const decoded = JSON.parse(parsed.allowedGroups)
          parsed.allowedGroups = Array.isArray(decoded) ?
            decoded.map(g => String(g).trim()).filter(Boolean) :
            []
        } catch (err) {
          parsed.allowedGroups = []
        }
      } else if (Array.isArray(parsed.allowedGroups)) {
        parsed.allowedGroups = parsed.allowedGroups.map(g => String(g).trim()).filter(Boolean)
      } else {
        parsed.allowedGroups = []
      }
    }

    return parsed
  }
}
