const Model = require('objection').Model

function parseJsonArrayField(val) {
  if (Array.isArray(val)) return val
  if (typeof val === 'string' && val.trim()) {
    try {
      const parsed = JSON.parse(val)
      return Array.isArray(parsed) ? parsed : []
    } catch (err) {
      return []
    }
  }
  return []
}

/**
 * Detran User Profile Model
 * Stores extended institutional profile, birthday (with LGPD privacy flag),
 * content preferences, avatar URL, and first-login onboarding state.
 */
module.exports = class DetranUserProfile extends Model {
  static get tableName() {
    return 'detranUserProfiles'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['userId'],
      properties: {
        id: { type: 'integer' },
        userId: { type: 'integer' },
        birthDate: { type: ['string', 'null'], maxLength: 10 },
        showBirthday: { type: 'boolean', default: true },
        sectorId: { type: ['integer', 'null'] },
        department: { type: ['string', 'null'], maxLength: 160 },
        jobTitle: { type: ['string', 'null'], maxLength: 160 },
        phoneExtension: { type: ['string', 'null'], maxLength: 40 },
        bio: { type: ['string', 'null'], maxLength: 400 },
        avatarUrl: { type: ['string', 'null'], maxLength: 255 },
        interests: { type: ['string', 'array', 'null'] },
        preferredUnits: { type: ['string', 'array', 'null'] },
        onboardingStatus: { type: 'string', enum: ['pending', 'completed', 'skipped'], default: 'pending' },
        onboardingCompletedAt: { type: ['string', 'null'], maxLength: 40 },
        onboardingSkippedAt: { type: ['string', 'null'], maxLength: 40 },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    const now = new Date().toISOString()
    this.createdAt = now
    this.updatedAt = now
    if (!this.onboardingStatus) {
      this.onboardingStatus = 'pending'
    }
    if (this.showBirthday === undefined || this.showBirthday === null) {
      this.showBirthday = true
    }
  }

  $beforeUpdate() {
    this.updatedAt = new Date().toISOString()
  }

  $formatDatabaseJson(json) {
    const formatted = super.$formatDatabaseJson(json)
    if (formatted.interests !== undefined && Array.isArray(formatted.interests)) {
      formatted.interests = JSON.stringify(formatted.interests)
    }
    if (formatted.preferredUnits !== undefined && Array.isArray(formatted.preferredUnits)) {
      formatted.preferredUnits = JSON.stringify(formatted.preferredUnits)
    }
    return formatted
  }

  $parseDatabaseJson(json) {
    const parsed = super.$parseDatabaseJson(json)
    if (!parsed || typeof parsed !== 'object') {
      return parsed
    }
    if (parsed.showBirthday !== undefined && parsed.showBirthday !== null) {
      parsed.showBirthday = Boolean(parsed.showBirthday)
    }
    if (parsed.interests !== undefined) {
      parsed.interests = parseJsonArrayField(parsed.interests)
    }
    if (parsed.preferredUnits !== undefined) {
      parsed.preferredUnits = parseJsonArrayField(parsed.preferredUnits)
    }
    return parsed
  }
}
