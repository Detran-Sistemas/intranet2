const Model = require('objection').Model

/**
 * Detran Git Sync Checkpoint Model
 */
module.exports = class DetranGitSyncState extends Model {
  static get tableName() {
    return 'detranGitSyncState'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['key'],
      properties: {
        id: { type: 'integer' },
        key: { type: 'string', minLength: 1, maxLength: 120 },
        branch: { type: 'string', maxLength: 120 },
        lastSyncedCommit: { type: ['string', 'null'], maxLength: 64 },
        mirroredAt: { type: ['string', 'null'], maxLength: 40 },
        inventoryJson: { type: ['string', 'null'] },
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
