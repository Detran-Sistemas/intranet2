const qs = require('querystring')
const _ = require('lodash')
const crypto = require('crypto')
const path = require('path')
const { RESERVED_PREFIXES } = require('../detran/workflow/path-validator')
const {
  formatYamlFrontmatterScalar,
  parseTagsList,
  normalizeRelPath
} = require('../detran/storage/git-sync-helpers')

const localeSegmentRegex = /^[A-Z]{2}(-[A-Z]{2})?$/i
const localeFolderRegex = /^([a-z]{2}(?:-[a-z]{2})?\/)?(.*)/i
// eslint-disable-next-line no-control-regex
const unsafeCharsRegex = /[\x00-\x1f\x80-\x9f\\"|<>:*?]/

const contentToExt = {
  markdown: 'md',
  asciidoc: 'adoc',
  html: 'html'
}
const extToContent = _.invert(contentToExt)

/* global WIKI */

module.exports = {
  /**
   * Parse raw url path and make it safe
   */
  parsePath (rawPath, opts = {}) {
    let pathObj = {
      locale: WIKI.config.lang.code,
      path: 'home',
      private: false,
      privateNS: '',
      explicitLocale: false
    }

    // Clean Path
    rawPath = _.trim(qs.unescape(rawPath))
    if (_.startsWith(rawPath, '/')) { rawPath = rawPath.substring(1) }
    rawPath = rawPath.replace(unsafeCharsRegex, '')
    if (rawPath === '') { rawPath = 'home' }

    rawPath = rawPath.replace(/\\/g, '').replace(/\/\//g, '').replace(/\.\.+/ig, '')

    // Extract Info
    let pathParts = _.filter(_.split(rawPath, '/'), p => {
      p = _.trim(p)
      return !_.isEmpty(p) && p !== '..' && p !== '.'
    })
    if (pathParts.length > 0 && pathParts[0].length === 1) {
      pathParts.shift()
    }
    if (pathParts.length > 0 && localeSegmentRegex.test(pathParts[0])) {
      pathObj.locale = pathParts[0]
      pathObj.explicitLocale = true
      pathParts.shift()
    }

    // Strip extension
    if (opts.stripExt && pathParts.length > 0) {
      const lastPart = _.last(pathParts)
      if (lastPart.indexOf('.') > 0) {
        pathParts.pop()
        const lastPartMeta = path.parse(lastPart)
        pathParts.push(lastPartMeta.name)
      }
    }

    pathObj.path = _.join(pathParts, '/')
    return pathObj
  },
  /**
   * Generate unique hash from page
   */
  generateHash(opts) {
    return crypto.createHash('sha1').update(`${opts.locale}|${opts.path}|${opts.privateNS}`).digest('hex')
  },
  /**
   * Inject Page Metadata
   */
  injectPageMetadata(page) {
    const isHtml = page.contentType === 'html'
    const normalizedTags = parseTagsList(page.tags) || []
    let meta = [
      ['title', page.title],
      ['description', page.description || ''],
      ['published', page.isPublished !== undefined && page.isPublished !== null ? page.isPublished.toString() : 'true'],
      ['date', page.updatedAt || ''],
      ['tags', normalizedTags.join(', ')],
      ['editor', page.editorKey || 'markdown'],
      ['dateCreated', page.createdAt || '']
    ]
    switch (page.contentType) {
      case 'markdown':
        return '---\n' + meta.map(mt => `${mt[0]}: ${formatYamlFrontmatterScalar(mt[1])}`).join('\n') + '\n---\n\n' + page.content
      case 'html':
        return '<!--\n' + meta.map(mt => `${mt[0]}: ${formatYamlFrontmatterScalar(mt[1], { htmlSafe: isHtml })}`).join('\n') + '\n-->\n\n' + page.content
      case 'json':
        return {
          ...page.content,
          _meta: _.fromPairs(meta)
        }
      default:
        return page.content
    }
  },
  /**
   * Check if path is a reserved path
   */
  isReservedPath(rawPath) {
    if (!rawPath || typeof rawPath !== 'string' || !rawPath.trim()) {
      return true
    }
    const cleaned = rawPath.trim().replace(/^\/+/, '')
    if (!cleaned) {
      return true
    }
    const firstSection = _.head(cleaned.split('/'))
    if (!firstSection || firstSection.length <= 1) {
      return true
    } else if (localeSegmentRegex.test(firstSection)) {
      return true
    } else if (
      RESERVED_PREFIXES.has(firstSection.toLowerCase()) ||
      _.some(_.get(global, 'WIKI.data.reservedPaths', []), p => {
        return String(p || '').toLowerCase() === firstSection.toLowerCase()
      })) {
      return true
    } else {
      return false
    }
  },
  /**
   * Get file extension from content type
   */
  getFileExtension(contentType) {
    return _.get(contentToExt, contentType, 'txt')
  },
  /**
   * Get content type from file extension
   */
  getContentType (filePath) {
    const ext = _.last(filePath.split('.'))
    return _.get(extToContent, ext, false)
  },
  /**
   * Get Page Meta object from disk path
   */
  getPagePath (filePath, opts = {}) {
    let fpath = normalizeRelPath(filePath)
    const lastSlash = fpath.lastIndexOf('/')
    const lastDot = fpath.lastIndexOf('.')
    if (lastDot > lastSlash) {
      fpath = fpath.slice(0, lastDot)
    }

    const defaultLocale = _.get(global, 'WIKI.config.lang.code', 'en')
    let meta = {
      locale: defaultLocale,
      path: fpath || 'home'
    }

    const result = localeFolderRegex.exec(meta.path)
    if (result && result[1]) {
      const candidateLocale = result[1].replace('/', '')
      let knownLocales = Array.isArray(opts.knownLocales) ?
        opts.knownLocales.map(l => String(l || '').toLowerCase()).filter(Boolean) :
        null

      if (!knownLocales) {
        const nsLocales = _.get(global, 'WIKI.config.lang.namespaces', null)
        if (Array.isArray(nsLocales) && nsLocales.length > 0) {
          knownLocales = _.uniq([...nsLocales, defaultLocale].map(l => String(l || '').toLowerCase()).filter(Boolean))
        }
      }

      if (!knownLocales || knownLocales.includes(candidateLocale.toLowerCase())) {
        const matchedLocale = knownLocales ?
          (knownLocales.find(l => l === candidateLocale.toLowerCase()) || candidateLocale) :
          candidateLocale
        meta = {
          locale: matchedLocale,
          path: result[2] || 'home'
        }
      }
    }
    return meta
  }
}
