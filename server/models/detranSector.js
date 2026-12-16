const Model = require('objection').Model

/**
 * Detran Institutional Sectors Model
 * Stores official sectors/units used across Announcements and first-login onboarding.
 */
module.exports = class DetranSector extends Model {
  static get tableName() {
    return 'detranSectors'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['name'],
      properties: {
        id: { type: 'integer' },
        name: { type: 'string', minLength: 2, maxLength: 140 },
        acronym: { type: ['string', 'null'], maxLength: 32 },
        description: { type: ['string', 'null'], maxLength: 255 },
        isActive: { type: 'boolean', default: true },
        sortOrder: { type: 'integer', default: 0 },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    const now = new Date().toISOString()
    this.createdAt = now
    this.updatedAt = now
  }

  $beforeUpdate() {
    this.updatedAt = new Date().toISOString()
  }
}
