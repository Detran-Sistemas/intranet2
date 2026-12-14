const Model = require('objection').Model

/**
 * Detran Announcement Poll Votes Model
 * Tracks single-choice poll votes per user on announcements with polls.
 */
module.exports = class DetranAnnouncementVote extends Model {
  static get tableName() {
    return 'detranAnnouncementVotes'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['announcementId', 'userId', 'optionId'],
      properties: {
        id: { type: 'integer' },
        announcementId: { type: 'integer' },
        userId: { type: 'integer' },
        optionId: { type: 'string', minLength: 1, maxLength: 40 },
        votedAt: { type: 'string' }
      }
    }
  }

  $beforeInsert() {
    this.votedAt = new Date().toISOString()
  }
}
