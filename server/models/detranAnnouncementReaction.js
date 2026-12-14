const Model = require('objection').Model

/**
 * Detran Announcement Reactions Model
 * Tracks per-user emoji reactions (👍, 👏, 👀) on announcements.
 */
module.exports = class DetranAnnouncementReaction extends Model {
  static get tableName() {
    return 'detranAnnouncementReactions'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['announcementId', 'userId', 'emoji'],
      properties: {
        id: { type: 'integer' },
        announcementId: { type: 'integer' },
        userId: { type: 'integer' },
        emoji: { type: 'string', minLength: 1, maxLength: 16 },
        createdAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    this.createdAt = new Date().toISOString()
  }
}
