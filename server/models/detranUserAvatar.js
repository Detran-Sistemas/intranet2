const Model = require('objection').Model

/**
 * Detran User Avatar Binary Model
 * Keeps a durable DB copy of uploaded raster avatars (JPG/PNG/WebP <= 2MB)
 * to complement local filesystem storage under `dataPath/avatars/`.
 */
module.exports = class DetranUserAvatar extends Model {
  static get tableName() {
    return 'detranUserAvatars'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['userId', 'filename', 'mimeType', 'fileSize'],
      properties: {
        id: { type: 'integer' },
        userId: { type: 'integer' },
        filename: { type: 'string', maxLength: 120 },
        mimeType: { type: 'string', maxLength: 40 },
        fileSize: { type: 'integer' },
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
