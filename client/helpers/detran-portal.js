export const DEFAULT_PORTAL_SUBTITLE = 'Acompanhe comunicados oficiais, acesse sistemas corporativos e consulte normativos e manuais atualizados em um só lugar.'

const ICON_MAP = {
  'fa-home': 'mdi-home',
  home: 'mdi-home',
  'mdi-home': 'mdi-home',
  'id-card': 'mdi-card-account-details-outline',
  'fa-id-card': 'mdi-card-account-details-outline',
  car: 'mdi-car-side',
  'fa-car': 'mdi-car-side',
  desktop: 'mdi-monitor',
  'fa-desktop': 'mdi-monitor',
  'file-text': 'mdi-file-document-outline',
  'fa-file-lines': 'mdi-file-document-outline',
  gear: 'mdi-cog',
  palette: 'mdi-palette',
  book: 'mdi-book-open-page-variant',
  folder: 'mdi-folder',
  shield: 'mdi-shield-check',
  users: 'mdi-account-group',
  bell: 'mdi-bell',
  search: 'mdi-magnify',
  clock: 'mdi-clock-outline',
  tag: 'mdi-tag',
  link: 'mdi-link',
  help: 'mdi-help-circle',
  print: 'mdi-printer'
}

/**
 * Retorna saudação institucional conforme a hora local.
 * 05–11: Bom dia | 12–17: Boa tarde | 18–04: Boa noite
 *
 * @param {Date|number|string} [dateOrHour]
 * @returns {string}
 */
export function getInstitutionalGreeting (dateOrHour) {
  let hour
  if (typeof dateOrHour === 'number' && Number.isFinite(dateOrHour)) {
    hour = ((Math.floor(dateOrHour) % 24) + 24) % 24
  } else if (dateOrHour instanceof Date && !Number.isNaN(dateOrHour.getTime())) {
    hour = dateOrHour.getHours()
  } else if (typeof dateOrHour === 'string' && dateOrHour.trim()) {
    const parsed = new Date(dateOrHour)
    hour = Number.isNaN(parsed.getTime()) ? new Date().getHours() : parsed.getHours()
  } else {
    hour = new Date().getHours()
  }

  if (hour >= 5 && hour <= 11) {
    return 'Bom dia'
  }
  if (hour >= 12 && hour <= 17) {
    return 'Boa tarde'
  }
  return 'Boa noite'
}

/**
 * Formata data por extenso em português brasileiro (PT-BR).
 *
 * @param {Date|string|number} [dateInput]
 * @returns {string}
 */
export function formatLongPtBrDate (dateInput = new Date()) {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(dt.getTime())) {
    return ''
  }
  const formatted = dt.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  })
  if (!formatted) return ''
  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

/**
 * Formata timestamp ISO em tempo relativo amigável em PT-BR.
 *
 * @param {string|Date|number} isoDate
 * @param {Date} [nowInput]
 * @returns {string}
 */
export function formatRelativePtBrTime (isoDate, nowInput = new Date()) {
  if (!isoDate) return ''
  const dt = isoDate instanceof Date ? isoDate : new Date(isoDate)
  if (Number.isNaN(dt.getTime())) return ''

  const now = nowInput instanceof Date && !Number.isNaN(nowInput.getTime()) ? nowInput : new Date()
  const diffMs = now.getTime() - dt.getTime()
  if (diffMs < 0) {
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'Agora mesmo'
  if (diffMin < 60) return `Há ${diffMin} min`

  const hhmm = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (dt.toDateString() === now.toDateString()) {
    return `Hoje às ${hhmm}`
  }

  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (dt.toDateString() === yesterday.toDateString()) {
    return `Ontem às ${hhmm}`
  }

  const diffDays = Math.floor(diffMs / 86400000)
  if (diffDays < 7) {
    return `Há ${diffDays} ${diffDays === 1 ? 'dia' : 'dias'}`
  }

  return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/**
 * Resolve ícone MDI equivalente ao utilizado na nav-sidebar.
 *
 * @param {string} icon
 * @returns {string}
 */
export function resolvePortalIcon (icon) {
  if (!icon) return 'mdi-folder-outline'
  if (ICON_MAP[icon]) return ICON_MAP[icon]
  if (typeof icon === 'string' && (icon.startsWith('mdi-') || icon.startsWith('fa-') || icon.startsWith('fas ') || icon.startsWith('fab '))) {
    return icon
  }
  if (typeof icon === 'string') {
    const lower = icon.toLowerCase()
    if (lower.includes('habilita') || lower.includes('cnh')) return 'mdi-card-account-details-outline'
    if (lower.includes('veículo') || lower.includes('veiculo') || lower.includes('carro') || lower.includes('frota')) return 'mdi-car-side'
    if (lower.includes('sistema') || lower.includes('software') || lower.includes('ti') || lower.includes('computador')) return 'mdi-monitor'
    if (lower.includes('normativo') || lower.includes('lei') || lower.includes('resolu') || lower.includes('portaria') || lower.includes('document')) return 'mdi-file-document-outline'
    if (lower.includes('infraç') || lower.includes('infrac') || lower.includes('multa')) return 'mdi-alert-octagon-outline'
    if (lower.includes('atend') || lower.includes('cidad') || lower.includes('usuario')) return 'mdi-account-group'
    if (lower.includes('relat') || lower.includes('estat')) return 'mdi-chart-bar'
    if (lower.includes('seguran') || lower.includes('polici')) return 'mdi-shield-check'
  }
  return 'mdi-folder-outline'
}

function hasAsciiControlChar (str) {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code <= 31 || code === 127) {
      return true
    }
  }
  return false
}

function sanitizeExternalSidebarUrl (rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url || hasAsciiControlChar(url)) {
    return '#'
  }
  if (/^(?:javascript|data|vbscript):/i.test(url)) {
    return '#'
  }
  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.startsWith('/\\')) {
      return '#'
    }
    return url
  }
  if (/^https?:\/\//i.test(url)) {
    return url
  }
  return '#'
}

/**
 * Resolve a URL de destino de um item da sidebar preservando o locale atual.
 *
 * @param {Object} item
 * @param {string} [locale='pt-br']
 * @param {Array} [locales=[]]
 * @returns {string}
 */
export function resolveSidebarTarget (item, locale = 'pt-br', locales = []) {
  if (!item) return '#'
  const safeLocale = String(locale || 'pt-br').trim() || 'pt-br'
  if (item.y === 'home') return `/${safeLocale}/home`
  if (item.y === 'external' || item.y === 'externalblank') {
    return sanitizeExternalSidebarUrl(item.t)
  }

  const raw = String(item.t || '').trim()
  if (!raw || hasAsciiControlChar(raw)) return '#'
  if (/^(?:javascript|data|vbscript):/i.test(raw) || raw.startsWith('//') || raw.startsWith('/\\')) {
    return '#'
  }

  if (/^https?:\/\//i.test(raw) || raw.startsWith('mailto:') || raw.startsWith('tel:')) {
    return raw
  }

  let clean = raw.replace(/^\/+/, '')
  const locPrefix = `${safeLocale.toLowerCase()}/`
  while (clean.toLowerCase().startsWith(locPrefix)) {
    clean = clean.substring(locPrefix.length).replace(/^\/+/, '')
  }

  const hasOtherLocale = (Array.isArray(locales) ? locales : []).some(lc => {
    const code = String(typeof lc === 'string' ? lc : (lc && lc.code) || '').toLowerCase()
    return code && code !== safeLocale.toLowerCase() && clean.toLowerCase().startsWith(`${code}/`)
  })

  if (hasOtherLocale) {
    return `/${clean}`
  }

  return `/${safeLocale}/${clean}`
}

/**
 * Constrói cards clicáveis das Áreas Principais a partir de sidebarItems (nav-sidebar.vue),
 * excluindo 'home', cabeçalhos de seção e divisores.
 *
 * @param {Array} sidebarItems
 * @param {Function} [resolveIconFn]
 * @param {Object} [options]
 * @returns {Array<Object>}
 */
export function buildKnowledgeAreas (sidebarItems, resolveIconFn = resolvePortalIcon, options = {}) {
  if (!Array.isArray(sidebarItems) || sidebarItems.length === 0) {
    return []
  }

  const resolveIcon = typeof resolveIconFn === 'function' ? resolveIconFn : resolvePortalIcon
  const locale = options.locale || 'pt-br'
  const locales = Array.isArray(options.locales) ? options.locales : []
  const maxSubitems = Number.isInteger(options.maxSubitems) && options.maxSubitems > 0 ? options.maxSubitems : 4

  const cards = []
  let currentGroup = null

  for (let i = 0; i < sidebarItems.length; i++) {
    const item = sidebarItems[i]
    if (!item || typeof item !== 'object') continue

    if (item.k === 'divider') {
      currentGroup = null
      continue
    }

    if (item.k === 'header') {
      const icon = item.c || item.icon
      const labelStr = String(item.l || '').trim()
      const isSection = Boolean(labelStr && labelStr === labelStr.toUpperCase()) && (!icon || icon === 'mdi-format-title')
      if (isSection) {
        currentGroup = null
      } else {
        currentGroup = {
          id: item.i || `group-${i}`,
          title: labelStr || 'Área',
          icon: resolveIcon(icon || labelStr),
          isGroup: true,
          href: null,
          external: false,
          openInNewTab: false,
          items: [],
          totalItems: 0
        }
        cards.push(currentGroup)
      }
      continue
    }

    if (item.k === 'link') {
      if (item.y === 'home') {
        continue
      }

      const href = resolveSidebarTarget(item, locale, locales)
      const isExternal = item.y === 'external' || item.y === 'externalblank'
      const openInNewTab = item.y === 'externalblank'
      const subIcon = item.c && item.c !== 'mdi-chevron-right' && item.c !== 'link' ?
        resolveIcon(item.c) :
        'mdi-arrow-right-thin'

      if (currentGroup) {
        currentGroup.totalItems += 1
        if (currentGroup.items.length < maxSubitems) {
          currentGroup.items.push({
            id: item.i || `${currentGroup.id}-item-${i}`,
            title: item.l || href,
            href,
            icon: subIcon,
            external: isExternal,
            openInNewTab
          })
        }
      } else {
        cards.push({
          id: item.i || `link-${i}`,
          title: item.l || href,
          icon: resolveIcon(item.c || item.l),
          isGroup: false,
          href,
          external: isExternal,
          openInNewTab,
          items: [],
          totalItems: 1
        })
      }
    }
  }

  return cards.filter(card => !card.isGroup || card.items.length > 0)
}

/**
 * Constrói a URL direta (1-clique) para criação de novo rascunho no editor transparente.
 *
 * @param {string} [locale='pt-br']
 * @param {number} [timestamp=Date.now()]
 * @returns {string}
 */
export function buildOneClickNewDraftUrl (locale = 'pt-br', timestamp = Date.now()) {
  const cleanLocale = String(locale || 'pt-br').trim() || 'pt-br'
  const cleanTs = Number.isFinite(Number(timestamp)) ? Number(timestamp) : Date.now()
  return `/${cleanLocale}/rascunhos/novo-${cleanTs}?edit=1`
}

/**
 * Seleciona comunicados ativos para o Slide de Comunicados em Destaque da Home.
 * Prioriza comunicados marcados explicitamente como `isFeatured` ou de categoria `urgent_max`.
 * Caso nenhum esteja marcado ainda, utiliza fallback inteligente com os comunicados ativos mais relevantes.
 *
 * @param {Array<Object>} announcements
 * @param {number} [maxItems=6]
 * @returns {{ items: Array<Object>, hasExplicitFeatured: boolean }}
 */
export function selectFeaturedAnnouncements (announcements = [], maxItems = 6) {
  const limit = Math.max(1, Number(maxItems) || 6)
  const active = (Array.isArray(announcements) ? announcements : []).filter(item => (
    item && item.isActive !== false && item.currentlyActive !== false
  ))

  if (active.length === 0) {
    return { items: [], hasExplicitFeatured: false }
  }

  const explicit = active.filter(item => Boolean(item.isFeatured))
  if (explicit.length > 0) {
    const urgentExtras = active.filter(item => !item.isFeatured && item.category === 'urgent_max')
    const combined = [...explicit, ...urgentExtras]
    return {
      items: combined.slice(0, limit),
      hasExplicitFeatured: true
    }
  }

  return {
    items: active.slice(0, limit),
    hasExplicitFeatured: false
  }
}

/**
 * Gera resumo limpo e truncado de texto plano para exibição nos cards do slide.
 *
 * @param {string} plainText
 * @param {number} [maxLength=240]
 * @returns {string}
 */
export function truncateAnnouncementExcerpt (plainText, maxLength = 240) {
  const text = String(plainText || '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  if (text.length <= maxLength) return text
  const cut = text.slice(0, maxLength - 1).trimEnd()
  const lastSpace = cut.lastIndexOf(' ')
  return `${lastSpace > maxLength * 0.6 ? cut.slice(0, lastSpace) : cut}…`
}

/**
 * Filtra aplicações do Hub por tipo de autenticação ('all' | 'sso' | 'direct' | 'coming_soon') e termo de busca.
 *
 * @param {Array<Object>} apps
 * @param {{ authFilter?: string, query?: string }} [options]
 * @returns {Array<Object>}
 */
export function filterPortalApps (apps = [], options = {}) {
  const list = Array.isArray(apps) ? apps.filter(app => app && app.isActive !== false) : []
  const authFilter = String(options.authFilter || 'all').toLowerCase()
  const query = String(options.query || '').trim().toLowerCase()

  return list.filter(app => {
    const isComingSoon = Boolean(app.isComingSoon)
    const appAuthType = app.authType === 'direct' ? 'direct' : 'sso'
    if (authFilter === 'coming_soon' && !isComingSoon) return false
    if (authFilter === 'sso' && (isComingSoon || appAuthType !== 'sso')) return false
    if (authFilter === 'direct' && (isComingSoon || appAuthType !== 'direct')) return false
    if (query) {
      const hay = `${app.nome || ''} ${app.descricao || ''} ${app.id || ''} ${app.slug || ''}`.toLowerCase()
      if (!hay.includes(query)) return false
    }
    return true
  })
}

export const DEFAULT_HOME_LAYOUT = Object.freeze([
  'featured_slide',
  'apps_hub',
  'capabilities',
  'birthdays',
  'knowledge_areas',
  'recent_pages',
  'profile_panel'
])

export const HOME_BLOCK_META = Object.freeze({
  featured_slide: {
    label: 'Slide de Comunicados em Destaque',
    icon: 'mdi-star-four-points'
  },
  apps_hub: {
    label: 'Hub de Aplicativos e Sistemas',
    icon: 'mdi-apps'
  },
  capabilities: {
    label: 'Recursos da Plataforma (Capacidades)',
    icon: 'mdi-view-dashboard-outline'
  },
  birthdays: {
    label: 'Aniversariantes do Dia e do Mês',
    icon: 'mdi-cake-variant-outline'
  },
  knowledge_areas: {
    label: 'Áreas Principais (Base de Conhecimento)',
    icon: 'mdi-sitemap-outline'
  },
  recent_pages: {
    label: 'Documentos Atualizados Recentemente',
    icon: 'mdi-history'
  },
  profile_panel: {
    label: 'Painel do Perfil (Governança & Administração)',
    icon: 'mdi-shield-account-outline'
  }
})

export const VALID_HOME_CARD_SPANS = Object.freeze(['sm', 'md', 'lg', 'full'])

export const VALID_HOME_CARD_HEIGHTS = Object.freeze(['compact', 'normal', 'tall'])

export const DEFAULT_HOME_CARD_SIZE = Object.freeze({
  span: 'full',
  height: 'normal'
})

export const HOME_CARD_SPAN_OPTIONS = Object.freeze([
  {
    value: 'sm',
    label: '1/3',
    colsDesktop: 4,
    colsTablet: 6,
    colsMobile: 12,
    description: 'Desktop: 1/3 • Tablet: 1/2 • Mobile: 100%'
  },
  {
    value: 'md',
    label: '1/2',
    colsDesktop: 6,
    colsTablet: 6,
    colsMobile: 12,
    description: 'Desktop: 1/2 • Tablet: 1/2 • Mobile: 100%'
  },
  {
    value: 'lg',
    label: '2/3',
    colsDesktop: 8,
    colsTablet: 12,
    colsMobile: 12,
    description: 'Desktop: 2/3 • Tablet: 100% • Mobile: 100%'
  },
  {
    value: 'full',
    label: '100%',
    colsDesktop: 12,
    colsTablet: 12,
    colsMobile: 12,
    description: 'Largura total em todas as telas (100%)'
  }
])

export const HOME_CARD_HEIGHT_OPTIONS = Object.freeze([
  { value: 'compact', shortLabel: 'P', label: 'Compacto' },
  { value: 'normal', shortLabel: 'M', label: 'Padrão' },
  { value: 'tall', shortLabel: 'G', label: 'Expandido' }
])

/**
 * Normaliza a ordem de blocos da Home garantindo apenas chaves válidas,
 * sem duplicatas e preservando todos os blocos disponíveis.
 *
 * @param {Array<string>|Object|string|null} rawLayout
 * @returns {Array<string>}
 */
export function normalizeHomeLayout (rawLayout) {
  let parsed = rawLayout
  if (typeof rawLayout === 'string' && rawLayout.trim()) {
    try {
      parsed = JSON.parse(rawLayout)
    } catch (err) {
      parsed = null
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.order)) {
    parsed = parsed.order
  }
  if (!Array.isArray(parsed)) {
    return [...DEFAULT_HOME_LAYOUT]
  }
  const seen = new Set()
  const ordered = []
  parsed.forEach(item => {
    const key = String(item || '').trim()
    if (DEFAULT_HOME_LAYOUT.includes(key) && !seen.has(key)) {
      seen.add(key)
      ordered.push(key)
    }
  })
  DEFAULT_HOME_LAYOUT.forEach(key => {
    if (!seen.has(key)) {
      ordered.push(key)
    }
  })
  return ordered
}

/**
 * Normaliza o mapa de tamanhos responsivos (`span` e `height`) para cada bloco da Home.
 *
 * @param {Object|string|null} rawSizes
 * @returns {Object<string, { span: string, height: string }>}
 */
export function normalizeHomeCardSizes (rawSizes) {
  let parsed = rawSizes
  if (typeof rawSizes === 'string' && rawSizes.trim()) {
    try {
      parsed = JSON.parse(rawSizes)
    } catch (err) {
      parsed = null
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.sizes && typeof parsed.sizes === 'object') {
    parsed = parsed.sizes
  }
  const source = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  const normalized = {}
  DEFAULT_HOME_LAYOUT.forEach(key => {
    const entry = source[key] && typeof source[key] === 'object' ? source[key] : {}
    const span = VALID_HOME_CARD_SPANS.includes(entry.span) ? entry.span : DEFAULT_HOME_CARD_SIZE.span
    const height = VALID_HOME_CARD_HEIGHTS.includes(entry.height) ? entry.height : DEFAULT_HOME_CARD_SIZE.height
    normalized[key] = { span, height }
  })
  return normalized
}

/**
 * Converte a proporção arrastada (0..1) em um preset responsivo de largura do card.
 *
 * @param {number} ratio
 * @returns {'sm'|'md'|'lg'|'full'}
 */
export function snapRatioToCardSpan (ratio) {
  const value = Number(ratio)
  if (!Number.isFinite(value)) return 'full'
  if (value <= 0.41) return 'sm'
  if (value <= 0.60) return 'md'
  if (value <= 0.82) return 'lg'
  return 'full'
}

/**
 * Retorna a descrição de comportamento responsivo para um preset de largura.
 *
 * @param {string} span
 * @returns {string}
 */
export function getResponsiveSpanSummary (span) {
  const match = HOME_CARD_SPAN_OPTIONS.find(opt => opt.value === span)
  return match ? match.description : HOME_CARD_SPAN_OPTIONS[HOME_CARD_SPAN_OPTIONS.length - 1].description
}

/**
 * Move um bloco de uma posição para outra retornando um novo array ordenado.
 *
 * @param {Array<string>} layout
 * @param {number} fromIndex
 * @param {number} toIndex
 * @returns {Array<string>}
 */
export function moveHomeLayoutItem (layout, fromIndex, toIndex) {
  const next = normalizeHomeLayout(layout)
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= next.length ||
    toIndex >= next.length ||
    fromIndex === toIndex
  ) {
    return next
  }
  const [moved] = next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}
