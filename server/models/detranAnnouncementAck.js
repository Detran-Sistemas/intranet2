const Model = require('objection').Model

/**
 * Detran Announcement Acknowledgments Model
 * Tracks per-user acknowledgment/dismissal per recurrence cycleKey.
 */
module.exports = class DetranAnnouncementAck extends Model {
  static get tableName() {
    return 'detranAnnouncementAcks'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['announcementId', 'userId', 'cycleKey'],
      properties: {
        id: { type: 'integer' },
        announcementId: { type: 'integer' },
        userId: { type: 'integer' },
        cycleKey: { type: 'string', minLength: 1, maxLength: 32 },
        acknowledgedAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    this.acknowledgedAt = new Date().toISOString()
  }
}
