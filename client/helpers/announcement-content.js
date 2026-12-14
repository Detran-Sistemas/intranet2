import MarkdownIt from 'markdown-it'

const IMAGE_SIZES = ['sm', 'md', 'lg']
const IMAGE_ALIGNS = ['left', 'center', 'right']
const IMAGE_RADII = ['none', 'sm', 'md', 'lg']
const IMAGE_BORDERS = ['none', 'soft', 'card']

export const DEFAULT_IMAGE_META = Object.freeze({
  size: 'lg',
  align: 'center',
  radius: 'md',
  border: 'soft'
})

const IMAGE_META_RE = /\{\{([^}]+)\}\}\s*$/
const MARKDOWN_IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)\)/g

/**
 * Escapes HTML special characters for safe attribute and text interpolation.
 *
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Validates that a URL points to a safe relative path or http(s) origin.
 * Rejects protocol-relative URLs (//) and active schemes (javascript:, data:, vbscript:).
 *
 * @param {string} rawUrl
 * @returns {string|null}
 */
function hasUnsafeWhitespaceOrControl (str) {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code <= 32 || code === 127) {
      return true
    }
  }
  return false
}

export function sanitizeAnnouncementUrl(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url || hasUnsafeWhitespaceOrControl(url)) {
    return null
  }
  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.startsWith('/\\')) {
      return null
    }
    return url
  }
  if (/^https?:\/\//i.test(url)) {
    return url
  }
  return null
}

/**
 * Normalizes image styling metadata against explicit allowlists.
 *
 * @param {Object} rawMeta
 * @returns {{size: string, align: string, radius: string, border: string}}
 */
export function normalizeAnnouncementImageMeta(rawMeta = {}) {
  return {
    size: IMAGE_SIZES.includes(rawMeta.size) ? rawMeta.size : DEFAULT_IMAGE_META.size,
    align: IMAGE_ALIGNS.includes(rawMeta.align) ? rawMeta.align : DEFAULT_IMAGE_META.align,
    radius: IMAGE_RADII.includes(rawMeta.radius) ? rawMeta.radius : DEFAULT_IMAGE_META.radius,
    border: IMAGE_BORDERS.includes(rawMeta.border) ? rawMeta.border : DEFAULT_IMAGE_META.border
  }
}

/**
 * Parses caption and formatting metadata encoded in Markdown image alt text.
 * Format: "Legenda [[size=md|align=center|radius=md|border=card]]"
 *
 * @param {string} rawAlt
 * @returns {{caption: string, meta: {size: string, align: string, radius: string, border: string}}}
 */
export function parseAnnouncementImageAlt(rawAlt) {
  const text = String(rawAlt || '')
  const match = text.match(IMAGE_META_RE)
  if (!match) {
    return {
      caption: text.trim(),
      meta: { ...DEFAULT_IMAGE_META }
    }
  }

  const parsed = {}
  const pairs = match[1].split('|')
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=')
    if (eqIdx > 0) {
      const key = pair.slice(0, eqIdx).trim().toLowerCase()
      const val = pair.slice(eqIdx + 1).trim().toLowerCase()
      parsed[key] = val
    }
  }

  const caption = text.slice(0, match.index).trim()
  return {
    caption,
    meta: normalizeAnnouncementImageMeta(parsed)
  }
}

/**
 * Builds a clean Markdown image token carrying validated styling metadata.
 *
 * @param {Object} options
 * @returns {string}
 */
export function buildAnnouncementImageToken({ url, caption = '', size, align, radius, border } = {}) {
  const safeUrl = sanitizeAnnouncementUrl(url)
  if (!safeUrl) {
    return ''
  }
  const meta = normalizeAnnouncementImageMeta({ size, align, radius, border })
  const cleanCaption = String(caption || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[[\]{}]/g, ch => (ch === '[' || ch === '{' ? '(' : ')'))
    .trim()
  const metaTag = `{{size=${meta.size}|align=${meta.align}|radius=${meta.radius}|border=${meta.border}}}`
  const alt = cleanCaption ? `${cleanCaption} ${metaTag}` : metaTag
  return `![${alt}](${safeUrl})`
}

/**
 * Extracts all safe Markdown images in an announcement text along with their character offsets.
 *
 * @param {string} content
 * @returns {Array<Object>}
 */
export function extractAnnouncementImages(content) {
  const source = String(content || '')
  const list = []
  let match
  MARKDOWN_IMAGE_RE.lastIndex = 0
  while ((match = MARKDOWN_IMAGE_RE.exec(source)) !== null) {
    const safeUrl = sanitizeAnnouncementUrl(match[2])
    if (!safeUrl) {
      continue
    }
    const { caption, meta } = parseAnnouncementImageAlt(match[1])
    list.push({
      index: list.length,
      start: match.index,
      end: match.index + match[0].length,
      raw: match[0],
      url: safeUrl,
      caption,
      meta
    })
  }
  return list
}

/**
 * Replaces the N-th extracted image token in announcement content with a new token.
 *
 * @param {string} content
 * @param {number} targetIndex
 * @param {string} newToken
 * @returns {string}
 */
export function replaceAnnouncementImageAt(content, targetIndex, newToken) {
  const source = String(content || '')
  const images = extractAnnouncementImages(source)
  const target = images[targetIndex]
  if (!target) {
    return source
  }
  return `${source.slice(0, target.start)}${newToken}${source.slice(target.end)}`
}

/**
 * Removes the N-th extracted image token from announcement content and tidies blank lines.
 *
 * @param {string} content
 * @param {number} targetIndex
 * @returns {string}
 */
export function removeAnnouncementImageAt(content, targetIndex) {
  const source = String(content || '')
  const images = extractAnnouncementImages(source)
  const target = images[targetIndex]
  if (!target) {
    return source
  }
  const combined = `${source.slice(0, target.start)}${source.slice(target.end)}`
  return combined.replace(/\n{3,}/g, '\n\n').trim()
}

function createAnnouncementRenderer() {
  const md = new MarkdownIt({
    html: false,
    breaks: true,
    linkify: true
  })

  const defaultLinkOpen = md.renderer.rules.link_open || ((tokens, idx, options, env, self) => (
    self.renderToken(tokens, idx, options)
  ))

  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const href = token.attrGet('href')
    const safeHref = sanitizeAnnouncementUrl(href)
    if (!safeHref) {
      token.attrSet('href', '#')
    } else {
      token.attrSet('href', safeHref)
    }
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
    return defaultLinkOpen(tokens, idx, options, env, self)
  }

  md.renderer.rules.image = (tokens, idx) => {
    const token = tokens[idx]
    const src = sanitizeAnnouncementUrl(token.attrGet('src'))
    const rawAlt = token.content || ''
    const { caption, meta } = parseAnnouncementImageAlt(rawAlt)

    if (!src) {
      return caption ? escapeHtml(`[Imagem: ${caption}]`) : ''
    }

    const classes = [
      'detran-ann-media',
      `is-size-${meta.size}`,
      `is-align-${meta.align}`,
      `is-radius-${meta.radius}`,
      `is-border-${meta.border}`
    ].join(' ')

    const safeSrc = escapeHtml(src)
    const safeCaption = escapeHtml(caption)
    const altText = safeCaption || 'Imagem do comunicado'

    const captionHtml = safeCaption ?
      `<span class="detran-ann-media__caption">${safeCaption}</span>` :
      ''

    return [
      `<span class="${classes}">`,
      `<button type="button" class="detran-ann-media__btn" data-zoom-src="${safeSrc}" data-zoom-caption="${safeCaption}" title="Clique para ampliar" aria-label="Ampliar imagem">`,
      `<img class="detran-ann-media__img" src="${safeSrc}" alt="${altText}" loading="lazy" />`,
      '</button>',
      captionHtml,
      '</span>'
    ].join('')
  }

  return md
}

const announcementMd = createAnnouncementRenderer()

/**
 * Renders announcement Markdown + formatted images into sanitized HTML.
 *
 * @param {string} rawContent
 * @returns {string}
 */
export function renderAnnouncementHtml(rawContent) {
  const source = String(rawContent || '').trim()
  if (!source) {
    return ''
  }
  return announcementMd.render(source)
}

/**
 * Extracts plain searchable text from announcement content (strips Markdown and image tokens).
 *
 * @param {string} rawContent
 * @returns {string}
 */
export function stripAnnouncementFormatting(rawContent) {
  const source = String(rawContent || '')
  if (!source) {
    return ''
  }
  return source
    .replace(MARKDOWN_IMAGE_RE, (_full, rawAlt) => {
      const { caption } = parseAnnouncementImageAlt(rawAlt)
      return caption ? ` ${caption} ` : ' '
    })
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*`~#>]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
