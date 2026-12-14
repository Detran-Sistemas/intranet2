const Model = require('objection').Model

/**
 * Detran Workflow Policies Model
 * Defines workflow policies (approval levels, review intervals) per path prefix.
 */
module.exports = class DetranWfPolicy extends Model {
  static get tableName() {
    return 'detranWfPolicies'
  }

  static get jsonSchema() {
    return {
      type: 'object',
      required: ['pathPrefix'],

      properties: {
        id: { type: 'integer' },
        pathPrefix: { type: 'string' },
        approvalLevels: { type: 'integer', default: 1 },
        reviewIntervalDays: { type: 'integer', default: 365 },
        autoArchiveOnExpire: { type: 'boolean', default: false },
        createdAt: { type: 'string' },
        updatedAt: { type: 'string' }
      }
    }
  }

  /**
   * Normalize a path or policy prefix:
   * trims, lowercases, collapses //, ensures leading /, strips trailing / unless '/'.
   *
   * @param {string} rawPrefix
   * @returns {string}
   */
  static normalizePrefix(rawPrefix) {
    if (!rawPrefix || typeof rawPrefix !== 'string') {
      return '/'
    }
    let normalized = rawPrefix.trim().toLowerCase().replace(/\/+/g, '/')
    if (!normalized) {
      return '/'
    }
    if (!normalized.startsWith('/')) {
      normalized = `/${normalized}`
    }
    if (normalized.length > 1 && normalized.endsWith('/')) {
      normalized = normalized.replace(/\/+$/, '')
    }
    return normalized || '/'
  }

  $beforeInsert() {
    const now = new Date().toISOString()
    this.createdAt = now
    this.updatedAt = now
    if (this.pathPrefix !== undefined && this.pathPrefix !== null) {
      this.pathPrefix = this.constructor.normalizePrefix(this.pathPrefix)
    }
    if (this.approvalLevels === undefined || this.approvalLevels === null) {
      this.approvalLevels = 1
    }
    if (this.reviewIntervalDays === undefined || this.reviewIntervalDays === null) {
      this.reviewIntervalDays = 365
    }
    if (this.autoArchiveOnExpire === undefined || this.autoArchiveOnExpire === null) {
      this.autoArchiveOnExpire = false
    }
  }

  $beforeUpdate() {
    this.updatedAt = new Date().toISOString()
    if (this.pathPrefix !== undefined && this.pathPrefix !== null) {
      this.pathPrefix = this.constructor.normalizePrefix(this.pathPrefix)
    }
  }

  $parseDatabaseJson(json) {
    json = super.$parseDatabaseJson(json)
    if (json.autoArchiveOnExpire !== undefined) {
      json.autoArchiveOnExpire = Boolean(json.autoArchiveOnExpire)
    }
    return json
  }

  /**
   * Find matching policy for a given path by longest prefix match
   * @param {string} path
   * @returns {Promise<DetranWfPolicy|null>}
   */
  static async getMatchingPolicy(path) {
    if (!path || typeof path !== 'string') {
      return null
    }
    const cleanPath = this.normalizePrefix(path)
    const policies = await this.query()
    const sorted = [...policies].sort((a, b) => {
      const normA = this.normalizePrefix(a.pathPrefix)
      const normB = this.normalizePrefix(b.pathPrefix)
      if (normB.length !== normA.length) {
        return normB.length - normA.length
      }
      const cmp = normA.localeCompare(normB)
      if (cmp !== 0) {
        return cmp
      }
      return (Number(b.id) || 0) - (Number(a.id) || 0)
    })
    for (const policy of sorted) {
      const normPrefix = this.normalizePrefix(policy.pathPrefix)
      const matches = normPrefix === '/' ?
        cleanPath.startsWith('/') :
        (cleanPath === normPrefix || cleanPath.startsWith(`${normPrefix}/`))
      if (matches) {
        return policy
      }
    }
    return null
  }
}
