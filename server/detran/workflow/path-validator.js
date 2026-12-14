/**
 * Shared Path Validation & Normalization for Detran-MG Workflow
 * Pure module without dependency on global WIKI object.
 */

const RESERVED_PREFIXES = new Set([
  'login',
  'logout',
  'register',
  'verify',
  'login-reset',
  'admin',
  'apps',
  'sso',
  'api',
  'upload',
  'graphql',
  'graphql-subscriptions',
  'favicons',
  'fonts',
  'img',
  'js',
  'svg',
  'healthz',
  'robots.txt',
  '_assets',
  '_userav',
  '.well-known'
])

const LOCALE_SEGMENT_REGEX = /^[A-Z]{2}(-[A-Z]{2})?$/i
const TEMPORARY_DRAFT_REGEX = /^rascunhos\/novo-/i
// eslint-disable-next-line no-control-regex
const INVALID_CHARS_REGEX = /[\\#$^=*;:&?()[\]{}"'><,@!%`~|\s\x00-\x1f\x7f-\x9f]/

/**
 * Normalize a page path by trimming outer whitespace without hiding leading/trailing slashes.
 *
 * @param {string} rawPath
 * @returns {string}
 */
function normalizePath(rawPath) {
  if (typeof rawPath !== 'string') {
    return ''
  }
  return rawPath.trim()
}

/**
 * Strip leading/trailing slashes and collapse repeated slashes for policy prefix comparisons.
 *
 * @param {string} rawPrefix
 * @returns {string}
 */
function normalizePolicyPrefix(rawPrefix) {
  if (typeof rawPrefix !== 'string') {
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

/**
 * Check whether a path points to a temporary draft namespace (rascunhos/novo-*).
 *
 * @param {string} rawPath
 * @returns {boolean}
 */
function isTemporaryDraftPath(rawPath) {
  if (typeof rawPath !== 'string') {
    return false
  }
  const cleaned = rawPath.trim().replace(/^\/+/, '')
  return TEMPORARY_DRAFT_REGEX.test(cleaned)
}

/**
 * Check whether a path starts with a reserved system prefix, single-char prefix, or locale code.
 *
 * @param {string} rawPath
 * @returns {boolean}
 */
function isReservedPath(rawPath) {
  if (typeof rawPath !== 'string') {
    return false
  }
  const cleaned = rawPath.trim().replace(/^\/+/, '')
  if (!cleaned) {
    return false
  }
  const firstSection = cleaned.split('/')[0]
  if (!firstSection || firstSection.length <= 1) {
    return true
  }
  if (LOCALE_SEGMENT_REGEX.test(firstSection)) {
    return true
  }
  return RESERVED_PREFIXES.has(firstSection.toLowerCase())
}

/**
 * Validate a Wiki.js / Detran workflow path.
 *
 * @param {string} rawPath
 * @returns {{
 *   valid: boolean,
 *   normalizedPath: string,
 *   isTemporary: boolean,
 *   isReserved: boolean,
 *   reason: string|null,
 *   code: string|null
 * }}
 */
function validatePath(rawPath) {
  if (typeof rawPath !== 'string') {
    return {
      valid: false,
      normalizedPath: '',
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho deve ser uma string.',
      code: 'INVALID_TYPE'
    }
  }

  const normalizedPath = normalizePath(rawPath)
  if (!normalizedPath) {
    return {
      valid: false,
      normalizedPath: '',
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho do documento não pode ser vazio.',
      code: 'EMPTY_PATH'
    }
  }

  if (normalizedPath.startsWith('/') || normalizedPath.endsWith('/')) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho não pode começar ou terminar com "/".',
      code: 'OUTER_SLASH'
    }
  }

  if (normalizedPath.includes('//')) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho não pode conter barras duplicadas ("//").',
      code: 'DOUBLE_SLASH'
    }
  }

  if (INVALID_CHARS_REGEX.test(normalizedPath)) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho contém espaços, barras invertidas ou caracteres inválidos.',
      code: 'INVALID_CHARS'
    }
  }

  const segments = normalizedPath.split('/')
  if (normalizedPath.includes('..') || segments.some(seg => seg === '.' || seg === '..' || seg.length === 0)) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho não pode conter segmentos "." ou "..".',
      code: 'PATH_TRAVERSAL'
    }
  }

  const firstSection = segments[0]
  if (firstSection.length <= 1) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: true,
      reason: 'O primeiro segmento do caminho deve possuir mais de 1 caractere.',
      code: 'SINGLE_CHAR_PREFIX'
    }
  }

  if (RESERVED_PREFIXES.has(firstSection.toLowerCase())) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: true,
      reason: `O prefixo "${firstSection}" é reservado pelo sistema.`,
      code: 'RESERVED_PREFIX'
    }
  }

  if (LOCALE_SEGMENT_REGEX.test(firstSection)) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: true,
      reason: `O prefixo "${firstSection}" é reservado para código de idioma.`,
      code: 'LOCALE_PREFIX'
    }
  }

  if (normalizedPath.includes('.')) {
    return {
      valid: false,
      normalizedPath,
      isTemporary: false,
      isReserved: false,
      reason: 'O caminho do documento não pode conter ponto (".").',
      code: 'DOT_NOT_ALLOWED'
    }
  }

  return {
    valid: true,
    normalizedPath,
    isTemporary: isTemporaryDraftPath(normalizedPath),
    isReserved: false,
    reason: null,
    code: null
  }
}

module.exports = {
  RESERVED_PREFIXES,
  LOCALE_SEGMENT_REGEX,
  TEMPORARY_DRAFT_REGEX,
  INVALID_CHARS_REGEX,
  normalizePath,
  normalizePolicyPrefix,
  isReservedPath,
  isTemporaryDraftPath,
  validatePath
}
