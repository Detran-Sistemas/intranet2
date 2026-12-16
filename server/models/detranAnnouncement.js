const Model = require('objection').Model

/**
 * Detran Announcements Model
 * Represents institutional announcements (including Extremely Urgent, polls, acks & recurring items).
 */
module.exports = class DetranAnnouncement extends Model {
  static get tableName() {
    return 'detranAnnouncements'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['title', 'content', 'authorId'],
      properties: {
        id: { type: 'integer' },
        title: { type: 'string', minLength: 1, maxLength: 255 },
        content: { type: 'string', minLength: 1 },
        category: {
          type: 'string',
          enum: ['urgent_max', 'urgent', 'rh', 'ti', 'event', 'info'],
          default: 'info'
        },
        senderLabel: { type: ['string', 'null'], maxLength: 120 },
        senderRole: { type: ['string', 'null'], maxLength: 140 },
        authorId: { type: 'integer' },
        isActive: { type: 'boolean', default: true },
        isFeatured: { type: 'boolean', default: false },
        requireAck: { type: 'boolean', default: false },
        pollOptions: { type: ['string', 'array', 'null'] },
        startsAt: { type: ['string', 'null'] },
        endsAt: { type: ['string', 'null'] },
        recurrenceType: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly'], default: 'none' },
        recurrenceConfig: { type: ['string', 'object', 'null'] },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' }
      }
    }
  }

  static get relationMappings() {
    return {
      author: {
        relation: Model.BelongsToOneRelation,
        modelClass: require('./users'),
        join: {
          from: 'detranAnnouncements.authorId',
          to: 'users.id'
        }
      },
      acks: {
        relation: Model.HasManyRelation,
        modelClass: require('./detranAnnouncementAck'),
        join: {
          from: 'detranAnnouncements.id',
          to: 'detranAnnouncementAcks.announcementId'
        }
      },
      reactions: {
        relation: Model.HasManyRelation,
        modelClass: require('./detranAnnouncementReaction'),
        join: {
          from: 'detranAnnouncements.id',
          to: 'detranAnnouncementReactions.announcementId'
        }
      },
      votes: {
        relation: Model.HasManyRelation,
        modelClass: require('./detranAnnouncementVote'),
        join: {
          from: 'detranAnnouncements.id',
          to: 'detranAnnouncementVotes.announcementId'
        }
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
