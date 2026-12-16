export const AVATAR_MAX_BYTES = 2 * 1024 * 1024 // 2 MB

export const ALLOWED_AVATAR_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp'
])

export const ALLOWED_AVATAR_EXTENSIONS = Object.freeze(['.jpg', '.jpeg', '.png', '.webp'])

/**
 * Extracts clean alphabetic word tokens from a display name, removing
 * corporate/AD flags in parentheses or brackets (e.g. "(DETRAN)", "[TI]").
 *
 * @param {string} name
 * @returns {Array<string>}
 */
export function extractNameTokensForInitials (name) {
  const withoutTags = String(name || '')
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[([][^)\]]*$/g, ' ')
    .trim()
  return withoutTags
    .split(/\s+/)
    .map(token => token.replace(/^[^A-Za-zÀ-ÖØ-öø-ÿ]+|[^A-Za-zÀ-ÖØ-öø-ÿ]+$/g, ''))
    .filter(token => /^[A-Za-zÀ-ÖØ-öø-ÿ]/.test(token))
}

/**
 * Generates clean 1-2 character uppercase initials from a full display name.
 *
 * @param {string} name
 * @param {string} [fallback='D']
 * @param {number} [singleWordLength=1]
 * @returns {string}
 */
export function getUserInitials (name, fallback = 'D', singleWordLength = 1) {
  const words = extractNameTokensForInitials(name)
  if (words.length === 0) {
    const anyAlpha = String(name || '').match(/[A-Za-zÀ-ÖØ-öø-ÿ]/)
    return anyAlpha ? anyAlpha[0].toUpperCase() : fallback
  }
  if (words.length === 1) {
    return words[0].slice(0, singleWordLength).toUpperCase()
  }
  return (words[0].charAt(0) + words[words.length - 1].charAt(0)).toUpperCase()
}

/**
 * Validates an avatar File object on the client before uploading.
 *
 * @param {{ name?: string, type?: string, size?: number }|null} file
 * @returns {{ valid: boolean, error: string }}
 */
export function validateAvatarFileClient (file) {
  if (!file) {
    return { valid: false, error: 'Selecione um arquivo de imagem.' }
  }
  const size = Number(file.size || 0)
  if (size <= 0) {
    return { valid: false, error: 'Arquivo de imagem vazio.' }
  }
  if (size > AVATAR_MAX_BYTES) {
    return { valid: false, error: 'A imagem deve ter no máximo 2 MB.' }
  }
  const mime = String(file.type || '').toLowerCase().trim()
  const name = String(file.name || '').toLowerCase().trim()
  const extMatch = name.match(/(\.[a-z0-9]+)$/)
  const ext = extMatch ? extMatch[1] : ''

  const mimeOk = mime ? ALLOWED_AVATAR_MIME_TYPES.includes(mime) : false
  const extOk = ext ? ALLOWED_AVATAR_EXTENSIONS.includes(ext) : false

  if (!mimeOk && !extOk) {
    return { valid: false, error: 'Formato inválido. Use apenas JPG, PNG ou WebP.' }
  }
  if (mime && !mimeOk) {
    return { valid: false, error: 'Formato inválido. Use apenas JPG, PNG ou WebP.' }
  }
  return { valid: true, error: '' }
}

/**
 * Formats ISO birthDate (YYYY-MM-DD) as public DD/MM (NEVER exposing year).
 *
 * @param {string|null} isoDate
 * @returns {string}
 */
export function formatPublicBirthdayDayMonth (isoDate) {
  if (typeof isoDate !== 'string') return ''
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  return `${m[3]}/${m[2]}`
}

/**
 * Formats ISO birthDate (YYYY-MM-DD) as DD/MM/AAAA for the owner's own form view.
 *
 * @param {string|null} isoDate
 * @returns {string}
 */
export function formatOwnerBirthDatePtBr (isoDate) {
  if (typeof isoDate !== 'string') return ''
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  return `${m[3]}/${m[2]}/${m[1]}`
}

/**
 * Computes user profile completion percentage (0..100) across key onboarding items.
 *
 * @param {Object} profile
 * @returns {{ percent: number, filled: number, total: number, missing: Array<string> }}
 */
export function computeProfileCompletion (profile = {}) {
  const checks = [
    { label: 'Foto ou avatar', done: Boolean(profile && profile.avatarUrl) },
    { label: 'Data de aniversário', done: Boolean(profile && profile.birthDate) },
    { label: 'Lotação / Unidade', done: Boolean(profile && (profile.department || profile.sectorId)) },
    { label: 'Cargo / Função', done: Boolean(profile && profile.jobTitle) },
    { label: 'Ramal ou Bio', done: Boolean(profile && (profile.phoneExtension || profile.bio)) },
    {
      label: 'Preferências de conteúdo',
      done: Boolean(
        profile && (
          (Array.isArray(profile.interests) && profile.interests.length > 0) ||
          (Array.isArray(profile.preferredUnits) && profile.preferredUnits.length > 0)
        )
      )
    }
  ]

  const filled = checks.filter(c => c.done).length
  const total = checks.length
  const percent = Math.round((filled / total) * 100)
  const missing = checks.filter(c => !c.done).map(c => c.label)

  return { percent, filled, total, missing }
}

/**
 * Builds autocomplete options for Detran sectors including the explicit "Outro" choice.
 *
 * @param {Array<Object>} sectors
 * @returns {Array<Object>}
 */
export function buildSectorSelectOptions (sectors = []) {
  const list = Array.isArray(sectors) ? sectors : []
  const items = list
    .filter(s => s && s.isActive !== false)
    .map(s => ({
      value: Number(s.id),
      text: s.displayName || (s.acronym ? `${s.name} (${s.acronym})` : s.name),
      name: s.name,
      acronym: s.acronym || ''
    }))
  items.push({
    value: 'other',
    text: 'Outro (informar manualmente)',
    name: 'Outro',
    acronym: ''
  })
  return items
}
