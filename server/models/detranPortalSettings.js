const Model = require('objection').Model

/**
 * Detran Institutional Portal Settings Model
 */
module.exports = class DetranPortalSettings extends Model {
  static get tableName() {
    return 'detranPortalSettings'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['key'],
      properties: {
        id: { type: 'integer' },
        key: { type: 'string', minLength: 1, maxLength: 64 },
        welcomeTitle: { type: ['string', 'null'], maxLength: 200 },
        welcomeSubtitle: { type: ['string', 'null'] },
        homeLayout: { type: ['string', 'array', 'null'] },
        appsSeeded: { type: 'boolean', default: false },
        updatedBy: { type: ['integer', 'null'] },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    const now = new Date().toISOString()
    this.createdAt = now
    this.updatedAt = now
    if (!this.key) {
      this.key = 'home'
    }
  }

  $beforeUpdate() {
    this.updatedAt = new Date().toISOString()
  }

  $parseDatabaseJson(json) {
    const parsed = super.$parseDatabaseJson(json)
    if (!parsed || typeof parsed !== 'object') {
      return parsed
    }

    if (parsed.appsSeeded !== undefined && parsed.appsSeeded !== null) {
      parsed.appsSeeded = Boolean(parsed.appsSeeded)
    }

    return parsed
  }
}
