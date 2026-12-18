const crypto = require('crypto')
const _ = require('lodash')

const ROOT_BOILERPLATE_FILES = new Set([
  'readme.md',
  'license',
  'license.md',
  'license.txt',
  'changelog.md',
  'contributing.md',
  'code_of_conduct.md',
  'security.md',
  'package.json',
  'package-lock.json',
  'yarn.lock'
])

/**
 * Normalize relative repository paths to forward-slash POSIX format without leading slashes or './'.
 *
 * @param {string} rawPath
 * @returns {string}
 */
function normalizeRelPath(rawPath = '') {
  return String(rawPath || '')
    .replace(/\\/g, '/')
    .replace(/^\.\/+/, '')
    .replace(/^\/+/, '')
    .replace(/\/{2,}/g, '/')
    .trim()
}

/**
 * Determine whether a repository path is non-content/boilerplate and should be skipped by Git sync.
 *
 * @param {string} rawPath
 * @returns {boolean}
 */
function shouldIgnoreRepoFile(rawPath = '') {
  const norm = normalizeRelPath(rawPath)
  if (!norm || norm === '.') return true

  const segments = norm.split('/').filter(Boolean)
  if (segments.length === 0) return true

  for (const seg of segments) {
    if (seg.startsWith('.')) return true
    const lower = seg.toLowerCase()
    if (lower === 'node_modules' || lower === '_daily' || lower === '_manual') {
      return true
    }
  }

  if (segments.length === 1 && ROOT_BOILERPLATE_FILES.has(segments[0].toLowerCase())) {
    return true
  }

  return false
}

/**
 * Parse page tags flexibly from either YAML arrays or comma-separated strings.
 * Returns null when tags metadata is absent so callers can distinguish omitted vs empty.
 *
 * @param {Array|string|null|undefined} rawTags
 * @returns {Array<string>|null}
 */
function parseTagsList(rawTags) {
  if (rawTags === undefined || rawTags === null) return null
  if (Array.isArray(rawTags)) {
    return _.uniq(
      rawTags
        .map(item => {
          if (item && typeof item === 'object') {
            return String(item.tag || item.title || '').trim()
          }
          return String(item || '').trim()
        })
        .filter(Boolean)
    )
  }
  if (typeof rawTags === 'string') {
    const trimmed = rawTags.trim()
    if (!trimmed) return []
    return _.uniq(
      trimmed
        .split(',')
        .map(t => t.trim())
        .filter(Boolean)
    )
  }
  return []
}

/**
 * Infer a human-friendly page title from the first Markdown H1 heading or the file path slug.
 *
 * @param {string} content
 * @param {Object} [contentPath]
 * @returns {string}
 */
function extractMarkdownTitleFallback(content = '', contentPath = {}) {
  const lines = String(content || '').replace(/\r\n?/g, '\n').split('\n')
  let inFence = false
  for (const line of lines) {
    const trimmed = line.trim()
    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const h1 = trimmed.match(/^#\s+(.+?)\s*$/)
    if (h1 && h1[1]) {
      const cleaned = h1[1].replace(/\s*\{#[^}\s]+\}\s*$/, '').trim()
      if (cleaned) return cleaned
    }
  }
  const slug = _.last(String((contentPath && contentPath.path) || '').split('/').filter(Boolean))
  return slug || 'Documento'
}

/**
 * Resolve how a synced Markdown page should be ingested regarding Detran workflow governance.
 * Defaults to direct publish unless frontmatter explicitly sets `published: false` or `workflow: draft`.
 *
 * @param {Object} [meta]
 * @returns {{ mode: 'publish'|'draft', isPublished: boolean }}
 */
function resolveImportWorkflowAction(meta = {}) {
  const workflowFlag = String((meta && meta.workflow) || '').trim().toLowerCase()
  const rawPublished = meta && meta.published !== undefined ? meta.published : (meta && meta.isPublished)
  const explicitlyUnpublished = rawPublished === false || String(rawPublished).trim().toLowerCase() === 'false'

  if (workflowFlag === 'draft' || workflowFlag === 'rascunho' || explicitlyUnpublished) {
    return {
      mode: 'draft',
      isPublished: false
    }
  }

  return {
    mode: 'publish',
    isPublished: true
  }
}

/**
 * Sanitize Git commit author name/email to guarantee `git commit --author` never rejects control chars or empty email.
 *
 * @param {Object} [opts]
 * @returns {{ name: string, email: string, formatted: string }}
 */
function sanitizeGitAuthor({ name, email, defaultName, defaultEmail } = {}) {
  const cleanField = (val) => String(val || '')
    .replace(/[\r\n"<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  const safeName = cleanField(name) || cleanField(defaultName) || 'Intranet Detran-MG'
  const candidateEmail = cleanField(email)
  const fallbackEmail = cleanField(defaultEmail)
  let safeEmail = candidateEmail.includes('@') ? candidateEmail : (fallbackEmail.includes('@') ? fallbackEmail : 'intranet@detran.mg.gov.br')
  if (!safeEmail || /\s/.test(safeEmail)) {
    safeEmail = 'intranet@detran.mg.gov.br'
  }

  return {
    name: safeName,
    email: safeEmail,
    formatted: `${safeName} <${safeEmail}>`
  }
}

/**
 * Safely format a YAML scalar value, preserving plain readability for simple strings
 * while quoting strings containing YAML control characters (e.g. `: `, `#`, quotes, newlines).
 *
 * @param {*} value
 * @param {Object} [opts]
 * @returns {string}
 */
function formatYamlFrontmatterScalar(value, opts = {}) {
  if (value === null || value === undefined) return ''
  const str = String(value)
  if (str === '') return ''

  const hasControlOrSpecial = /[\r\n"]|^\s|\s$|: | #|---/.test(str) ||
    /^[-?:,[\]{}#&*!|>'"%@`~]/.test(str) ||
    (opts.htmlSafe && str.includes('-->'))

  if (!hasControlOrSpecial) {
    return str
  }

  let escaped = JSON.stringify(str)
  if (opts.htmlSafe) {
    escaped = escaped.replace(/-->/g, '--\\u003e')
  }
  return escaped
}

/**
 * Parse NUL-delimited `git diff --name-status -M -z` output into structured change records.
 * Avoids Wiki.js upstream regex bugs on renames with braces or special characters.
 *
 * @param {string} rawOutput
 * @returns {Array<{ status: string, kind: 'added'|'modified'|'deleted'|'renamed', oldPath: string, relPath: string }>}
 */
function parseGitNameStatusZ(rawOutput = '') {
  if (!rawOutput) return []
  const str = String(rawOutput)
  const tokens = str.includes('\0') ?
    str.split('\0').filter(t => t.length > 0) :
    str.split(/\r?\n/).flatMap(line => line.trim() ? line.trim().split('\t') : [])

  const changes = []
  let i = 0
  while (i < tokens.length) {
    const status = tokens[i++]
    if (!status) continue
    const code = status.charAt(0).toUpperCase()
    if ((code === 'R' || code === 'C') && i + 1 < tokens.length) {
      const oldPath = normalizeRelPath(tokens[i++])
      const newPath = normalizeRelPath(tokens[i++])
      if (newPath) {
        changes.push({
          status,
          kind: code === 'R' ? 'renamed' : 'added',
          oldPath: oldPath || newPath,
          relPath: newPath
        })
      }
    } else if (i < tokens.length) {
      const filePath = normalizeRelPath(tokens[i++])
      if (filePath) {
        changes.push({
          status,
          kind: code === 'D' ? 'deleted' : (code === 'A' ? 'added' : 'modified'),
          oldPath: filePath,
          relPath: filePath
        })
      }
    }
  }

  return changes
}

/**
 * Build a deterministic content digest ignoring volatile timestamp metadata (`updatedAt` / `date`).
 *
 * @param {Object} [entry]
 * @returns {string}
 */
function buildContentDigest({ title = '', description = '', content = '', tags = [], isPublished = true } = {}) {
  const normalizedTags = (parseTagsList(tags) || [])
    .map(t => t.toLowerCase())
    .sort()

  const canonical = JSON.stringify({
    title: String(title || '').trim(),
    description: String(description || '').trim(),
    content: String(content || '').replace(/\r\n?/g, '\n').trim(),
    tags: normalizedTags,
    isPublished: isPublished !== false && isPublished !== 0
  })

  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex')
}

/**
 * Resolve conflict deterministically between local DB/commit state and remote Git commit.
 *
 * @param {Object} [opts]
 * @returns {{ winner: 'identical'|'local'|'remote', reason: string }}
 */
function resolveConflictWinner({ localUpdatedAt, remoteCommitAt, localDigest, remoteDigest } = {}) {
  if (localDigest && remoteDigest && localDigest === remoteDigest) {
    return { winner: 'identical', reason: 'same_content_digest' }
  }

  const localMs = localUpdatedAt ? Date.parse(localUpdatedAt) : NaN
  const remoteMs = remoteCommitAt ? Date.parse(remoteCommitAt) : NaN
  const localValid = Number.isFinite(localMs)
  const remoteValid = Number.isFinite(remoteMs)

  if (localValid && remoteValid) {
    if (localMs > remoteMs) {
      return { winner: 'local', reason: 'local_newer_timestamp' }
    }
    return { winner: 'remote', reason: 'remote_newer_or_equal_timestamp' }
  }
  if (remoteValid) {
    return { winner: 'remote', reason: 'remote_timestamp_only' }
  }
  if (localValid) {
    return { winner: 'local', reason: 'local_timestamp_only' }
  }
  return { winner: 'remote', reason: 'deterministic_remote_fallback' }
}

/**
 * Perform constant-time string comparison.
 *
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function timingSafeStringEqual(a = '', b = '') {
  const bufA = Buffer.from(String(a), 'utf8')
  const bufB = Buffer.from(String(b), 'utf8')
  if (bufA.length !== bufB.length || bufA.length === 0) {
    return false
  }
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Verify GitHub HMAC SHA-256 webhook signature or shared webhook token using constant-time equality.
 *
 * @param {Object} opts
 * @returns {{ ok: boolean, status: number, reason: string }}
 */
function verifyWebhookAuthorization({ rawBody, headers = {}, configuredSecret = '' } = {}) {
  const secret = String(configuredSecret || '').trim()
  if (!secret) {
    return { ok: false, status: 403, reason: 'webhook_not_configured' }
  }

  const normHeaders = {}
  for (const [k, v] of Object.entries(headers || {})) {
    normHeaders[String(k).toLowerCase()] = Array.isArray(v) ? v[0] : v
  }

  const sigHeader = String(normHeaders['x-hub-signature-256'] || '').trim()
  if (sigHeader) {
    if (!sigHeader.startsWith('sha256=')) {
      return { ok: false, status: 401, reason: 'invalid_signature_prefix' }
    }
    const bodyBuf = Buffer.isBuffer(rawBody) ?
      rawBody :
      Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody || {}), 'utf8')
    const expected = `sha256=${crypto.createHmac('sha256', secret).update(bodyBuf).digest('hex')}`
    if (timingSafeStringEqual(sigHeader, expected)) {
      return { ok: true, status: 200, reason: 'hmac_sha256_verified' }
    }
    return { ok: false, status: 401, reason: 'hmac_mismatch' }
  }

  const directToken = String(normHeaders['x-webhook-token'] || normHeaders['x-gitlab-token'] || '').trim()
  if (directToken && timingSafeStringEqual(directToken, secret)) {
    return { ok: true, status: 200, reason: 'token_header_verified' }
  }

  const authHeader = String(normHeaders.authorization || '').trim()
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim()
    if (timingSafeStringEqual(bearer, secret)) {
      return { ok: true, status: 200, reason: 'bearer_verified' }
    }
  }

  return { ok: false, status: 401, reason: 'missing_or_invalid_credentials' }
}

/**
 * Normalize SCP-style SSH (`git@host:org/repo.git`), `ssh://`, HTTP/HTTPS, and local repository URIs
 * and inject HTTP Basic/PAT credentials safely without malformed `undefined` or `:@` URLs.
 *
 * @param {Object} [config]
 * @returns {{ authType: 'ssh'|'basic', remoteUrl: string, redactedUrl: string }}
 */
function buildGitRemoteConfig(config = {}) {
  const authType = String(config.authType || 'ssh').trim().toLowerCase() === 'basic' ? 'basic' : 'ssh'
  const rawUrl = String(config.repoUrl || '').replace(/[\r\n\0]/g, '').trim()
  if (!rawUrl) {
    throw new Error('Repository URI is required for Git storage.')
  }

  const isLocalFs = /^[a-zA-Z]:[\\/]/.test(rawUrl) || rawUrl.startsWith('/') || rawUrl.startsWith('./') || rawUrl.startsWith('../') || rawUrl.startsWith('file://')
  if (isLocalFs) {
    return {
      authType,
      remoteUrl: rawUrl,
      redactedUrl: rawUrl
    }
  }

  const scpMatch = rawUrl.match(/^([a-zA-Z0-9._-]+)@([a-zA-Z0-9.-]+):([^/].*)$/)

  if (authType === 'ssh') {
    if (scpMatch || rawUrl.startsWith('ssh://')) {
      return {
        authType: 'ssh',
        remoteUrl: rawUrl,
        redactedUrl: rawUrl
      }
    }
    if (/^https?:\/\//i.test(rawUrl)) {
      const parsed = new URL(rawUrl)
      const cleanPath = parsed.pathname.replace(/^\/+/, '')
      const sshUrl = `git@${parsed.hostname}:${cleanPath}`
      return {
        authType: 'ssh',
        remoteUrl: sshUrl,
        redactedUrl: sshUrl
      }
    }
    return {
      authType: 'ssh',
      remoteUrl: rawUrl,
      redactedUrl: rawUrl
    }
  }

  // HTTP / HTTPS (`basic` mode)
  let httpCandidate = rawUrl
  if (scpMatch) {
    httpCandidate = `https://${scpMatch[2]}/${scpMatch[3].replace(/^\/+/, '')}`
  } else if (/^ssh:\/\//i.test(rawUrl)) {
    const parsedSsh = new URL(rawUrl)
    httpCandidate = `https://${parsedSsh.hostname}${parsedSsh.port ? `:${parsedSsh.port}` : ''}${parsedSsh.pathname}`
  } else if (!/^https?:\/\//i.test(rawUrl)) {
    httpCandidate = `https://${rawUrl.replace(/^\/+/, '')}`
  }

  const urlObj = new URL(httpCandidate)
  const username = config.basicUsername !== undefined && config.basicUsername !== null ? String(config.basicUsername).trim() : ''
  const password = config.basicPassword !== undefined && config.basicPassword !== null ? String(config.basicPassword).trim() : ''

  // Reset any embedded stale userinfo cleanly before applying configured credentials
  urlObj.username = ''
  urlObj.password = ''

  if (username && password) {
    urlObj.username = username
    urlObj.password = password
  } else if (!username && password) {
    // GitHub / Azure PAT works smoothly with `x-access-token:<PAT>` when username is blank
    urlObj.username = 'x-access-token'
    urlObj.password = password
  } else if (username) {
    urlObj.username = username
  }

  const finalUrl = urlObj.toString()
  const redacted = new URL(httpCandidate)
  if (username && password) {
    redacted.username = username
    redacted.password = '***'
  } else if (!username && password) {
    redacted.username = 'x-access-token'
    redacted.password = '***'
  } else if (username) {
    redacted.username = username
  }

  return {
    authType: 'basic',
    remoteUrl: finalUrl,
    redactedUrl: redacted.toString()
  }
}

/**
 * Compute deterministic 3-way bidirectional sync actions between Intranet DB, Git working files,
 * persisted checkpoint inventory, and Git commit delta (`checkpoint.lastSyncedCommit -> origin`).
 *
 * @param {Object} [opts]
 * @returns {{
 *   importFromGit: string[],
 *   deleteInDb: string[],
 *   exportToGit: string[],
 *   deleteInGit: string[],
 *   conflicts: Array<{ relPath: string, winner: string, reason: string }>
 * }}
 */
function computeThreeWayActions({
  inventoryPages = {},
  dbPages = new Map(),
  gitFiles = new Map(),
  gitDelta = [],
  mirroredAt = null,
  canPull = true,
  canPush = true
} = {}) {
  const safeInventory = inventoryPages && typeof inventoryPages === 'object' ? inventoryPages : {}
  const safeDb = dbPages instanceof Map ? dbPages : new Map(Object.entries(dbPages || {}))
  const safeGit = gitFiles instanceof Map ? gitFiles : new Map(Object.entries(gitFiles || {}))

  const deletedInGitSet = new Set()
  const changedInGitSet = new Set()
  for (const ch of (Array.isArray(gitDelta) ? gitDelta : [])) {
    if (!ch) continue
    if (ch.kind === 'deleted' && ch.relPath) {
      deletedInGitSet.add(ch.relPath)
    } else {
      if (ch.kind === 'renamed' && ch.oldPath && ch.oldPath !== ch.relPath) {
        deletedInGitSet.add(ch.oldPath)
      }
      if (ch.relPath) {
        changedInGitSet.add(ch.relPath)
      }
    }
  }

  const allPaths = new Set([
    ...safeDb.keys(),
    ...safeGit.keys(),
    ...Object.keys(safeInventory),
    ...deletedInGitSet
  ])

  const importFromGit = []
  const deleteInDb = []
  const exportToGit = []
  const deleteInGit = []
  const conflicts = []
  const mirroredMs = mirroredAt ? Date.parse(mirroredAt) : NaN

  for (const relPath of allPaths) {
    const inDb = safeDb.has(relPath)
    const inGit = safeGit.has(relPath)
    const inInv = Object.prototype.hasOwnProperty.call(safeInventory, relPath)
    const invDigest = inInv ? safeInventory[relPath] : null
    const dbEntry = inDb ? safeDb.get(relPath) : null
    const gitEntry = inGit ? safeGit.get(relPath) : null

    if (inDb && inGit) {
      if (dbEntry.digest === gitEntry.digest) {
        continue
      }
      if (inInv) {
        const dbUnchanged = dbEntry.digest === invDigest
        const gitUnchanged = gitEntry.digest === invDigest
        if (dbUnchanged && !gitUnchanged) {
          if (canPull) importFromGit.push(relPath)
          continue
        }
        if (gitUnchanged && !dbUnchanged) {
          if (canPush) exportToGit.push(relPath)
          continue
        }
      }

      const res = resolveConflictWinner({
        localUpdatedAt: dbEntry.updatedAt,
        remoteCommitAt: gitEntry.commitAt,
        localDigest: dbEntry.digest,
        remoteDigest: gitEntry.digest
      })
      conflicts.push({ relPath, winner: res.winner, reason: res.reason })
      if (res.winner === 'local') {
        if (canPush) exportToGit.push(relPath)
      } else if (res.winner === 'remote') {
        if (canPull) importFromGit.push(relPath)
      }
      continue
    }

    if (inDb && !inGit) {
      if (deletedInGitSet.has(relPath)) {
        // File explicitly deleted in Git since checkpoint
        if (inInv && dbEntry.digest !== invDigest) {
          const res = resolveConflictWinner({
            localUpdatedAt: dbEntry.updatedAt,
            remoteCommitAt: mirroredAt,
            localDigest: dbEntry.digest,
            remoteDigest: '__DELETED__'
          })
          conflicts.push({ relPath, winner: res.winner, reason: `git_delete_vs_db_edit:${res.reason}` })
          if (res.winner === 'local' && canPush) {
            exportToGit.push(relPath)
          } else if (canPull) {
            deleteInDb.push(relPath)
          }
        } else if (canPull) {
          deleteInDb.push(relPath)
        }
      } else if (canPush) {
        // Created in DB offline (not deleted in Git)
        exportToGit.push(relPath)
      }
      continue
    }

    if (!inDb && inGit) {
      if (inInv) {
        // Existed at checkpoint, deleted from DB while offline -> propagate delete to Git unless Git edited more recently
        const gitCommitMs = gitEntry.commitAt ? Date.parse(gitEntry.commitAt) : NaN
        const gitModifiedAfterCheckpoint = changedInGitSet.has(relPath) ||
          (Number.isFinite(gitCommitMs) && Number.isFinite(mirroredMs) && gitCommitMs > mirroredMs)
        if (gitModifiedAfterCheckpoint) {
          conflicts.push({ relPath, winner: 'remote', reason: 'db_delete_vs_git_edit' })
          if (canPull) importFromGit.push(relPath)
        } else if (canPush) {
          deleteInGit.push(relPath)
        }
      } else if (canPull) {
        // New file added in Git
        importFromGit.push(relPath)
      }
    }
  }

  return {
    importFromGit,
    deleteInDb,
    exportToGit,
    deleteInGit,
    conflicts
  }
}

module.exports = {
  ROOT_BOILERPLATE_FILES,
  normalizeRelPath,
  shouldIgnoreRepoFile,
  parseTagsList,
  extractMarkdownTitleFallback,
  resolveImportWorkflowAction,
  sanitizeGitAuthor,
  formatYamlFrontmatterScalar,
  parseGitNameStatusZ,
  buildContentDigest,
  resolveConflictWinner,
  verifyWebhookAuthorization,
  buildGitRemoteConfig,
  computeThreeWayActions
}
