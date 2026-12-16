const _ = require('lodash')

/* global WIKI */

/**
 * Catálogo Padrão de Aplicações Satélites da Intranet Detran-MG
 * Todas autenticadas sob o mesmo Tenant Microsoft Entra ID (e5d3ae7c-9b38-48de-a087-f6734a287574).
 */
const DEFAULT_APPS = [
  {
    id: 'servicedesk',
    nome: 'Service Desk',
    icone: 'mdi-headset',
    descricao: 'Central de Chamados, Suporte de TI e Atendimento aos Servidores',
    ssoStartUrl: process.env.SERVICE_DESK_SSO_START_URL || 'https://detran-desk-epeveqghavdheva9.westus3-01.azurewebsites.net/api/auth/sso/start',
    allowedGroups: [] // Vazio = liberado para todos os utilizadores autenticados
  },
  {
    id: 'wikijs',
    nome: 'Intranet Wiki',
    icone: 'mdi-book-open-page-variant',
    descricao: 'Gestão de Conteúdo, Normativos e Base de Conhecimento Institucional',
    ssoStartUrl: '/',
    allowedGroups: []
  }
]

/**
 * Tenant ID corporativo da Intranet no Microsoft Entra ID
 */
const ENTRA_ID_TENANT_ID = 'e5d3ae7c-9b38-48de-a087-f6734a287574'

function hasControlChars(str) {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

function sanitizeTargetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string' || hasControlChars(rawUrl)) {
    return null
  }
  const url = rawUrl.trim()
  if (!url) {
    return null
  }
  const lower = url.toLowerCase()
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return null
  }
  if (url.startsWith('/')) {
    if (url.startsWith('//') || url.startsWith('/\\') || url.includes('\\')) {
      return null
    }
    return url
  }
  if (!/^https?:\/\//i.test(url)) {
    return null
  }
  try {
    const parsed = new URL(url)
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || !parsed.hostname || parsed.username || parsed.password) {
      return null
    }
    return url
  } catch (err) {
    return null
  }
}

class AppsCatalog {
  constructor(customApps = null) {
    this.customApps = customApps
    this.dbApps = null
    this._initPromise = null
  }

  /**
   * Atualiza o cache em memória com os registros persistidos em `detranApps`
   *
   * @param {Array<Object>|null} appsArray
   */
  setDbApps(appsArray) {
    if (!Array.isArray(appsArray)) {
      this.dbApps = null
      return
    }

    this.dbApps = appsArray.map(row => {
      const slug = String(row.slug || row.id || '').trim().toLowerCase()
      const targetUrl = String(row.url || row.ssoStartUrl || '/').trim() || '/'
      const isInternalRoot = targetUrl === '/'
      return {
        id: slug,
        dbId: typeof row.id === 'number' ? row.id : (row.dbId || null),
        slug,
        nome: row.nome,
        descricao: row.descricao || '',
        icone: row.icone || 'mdi-application',
        url: targetUrl,
        ssoStartUrl: targetUrl,
        authType: row.authType === 'direct' ? 'direct' : 'sso',
        openInNewTab: row.openInNewTab !== undefined && row.openInNewTab !== null ?
          Boolean(row.openInNewTab) :
          !isInternalRoot,
        allowedGroups: Array.isArray(row.allowedGroups) ? row.allowedGroups : [],
        sortOrder: Number.isFinite(Number(row.sortOrder)) ? Number(row.sortOrder) : 0,
        isActive: row.isActive !== undefined && row.isActive !== null ? Boolean(row.isActive) : true,
        isComingSoon: Boolean(row.isComingSoon)
      }
    })
  }

  /**
   * Inicializa o catálogo a partir do banco de dados de forma idempotente (com fallback seguro)
   *
   * @returns {Promise<Array<Object>>}
   */
  async ensureInitialized() {
    if (this.customApps && Array.isArray(this.customApps)) {
      return this.customApps
    }
    if (Array.isArray(this.dbApps)) {
      return this.dbApps
    }

    if (!this._initPromise) {
      this._initPromise = (async () => {
        try {
          const service = require('./service')
          await service.initCatalog()
        } catch (err) {
          // Fallback silencioso para config.yml / DEFAULT_APPS se DB estiver indisponível
        } finally {
          this._initPromise = null
        }
      })()
    }

    await this._initPromise
    return this.getCatalog()
  }

  /**
   * Obtém o catálogo ativo (DB, config.yml ou padrão)
   *
   * @returns {Array<Object>}
   */
  getCatalog() {
    if (this.customApps && Array.isArray(this.customApps)) {
      return this.customApps
    }

    if (Array.isArray(this.dbApps)) {
      return this.dbApps
    }

    if (typeof WIKI !== 'undefined' && WIKI.config) {
      if (Array.isArray(WIKI.config.internalApps) && WIKI.config.internalApps.length > 0) {
        return WIKI.config.internalApps
      }
      if (Array.isArray(WIKI.config.satellites) && WIKI.config.satellites.length > 0) {
        return WIKI.config.satellites
      }
    }

    return DEFAULT_APPS
  }

  /**
   * Busca uma aplicação pelo identificador único (id/slug)
   *
   * @param {string} appId
   * @param {Object} [opts]
   * @param {boolean} [opts.includeInactive]
   * @returns {Object|null}
   */
  getApp(appId, opts = {}) {
    if (!appId || typeof appId !== 'string') {
      return null
    }

    const cleanId = appId.trim().toLowerCase()
    const catalog = this.getCatalog()
    const found = catalog.find(app => String(app.id || app.slug || '').trim().toLowerCase() === cleanId) || null
    if (!found) {
      return null
    }

    if (!opts.includeInactive && found.isActive === false) {
      return null
    }

    return found
  }

  /**
   * Verifica se o identificador pertence a uma aplicação válida e ativa
   *
   * @param {string} appId
   * @param {Object} [opts]
   * @returns {boolean}
   */
  isValidAppId(appId, opts = {}) {
    return this.getApp(appId, opts) !== null
  }

  /**
   * Valida se o utilizador possui permissão para acessar a aplicação satélite
   *
   * @param {Object} app
   * @param {Object} user
   * @param {Object} [opts]
   * @param {boolean} [opts.ignoreActive]
   * @returns {boolean}
   */
  hasAccess(app, user, opts = {}) {
    if (!app) {
      return false
    }

    if (app.isActive === false && !opts.ignoreActive) {
      return false
    }

    // Apenas utilizadores autenticados (id != 2 / guest)
    if (!user || !user.id || Number(user.id) <= 0 || Number(user.id) === 2) {
      return false
    }

    // Administradores globais têm acesso irrestrito
    const userPermissions = Array.isArray(user.permissions) ?
      user.permissions :
      (typeof user.getGlobalPermissions === 'function' ? user.getGlobalPermissions() : [])

    if (Number(user.id) === 1 || (Array.isArray(userPermissions) && userPermissions.includes('manage:system'))) {
      return true
    }

    // Se allowedGroups não foi definido ou está vazio, acesso liberado a todos autenticados
    if (!app.allowedGroups || !Array.isArray(app.allowedGroups) || app.allowedGroups.length === 0) {
      return true
    }

    // Extrai nomes e IDs dos grupos associados ao utilizador (inclui JWT numérico e Objection User)
    const wikiGroups = (typeof WIKI !== 'undefined' && WIKI.auth && WIKI.auth.groups) ? WIKI.auth.groups : null
    const userGroupTokens = []

    if (Array.isArray(user.groups)) {
      for (const g of user.groups) {
        if (typeof g === 'string') {
          const clean = g.trim()
          if (clean) {
            userGroupTokens.push(clean.toLowerCase())
            if (/^\d+$/.test(clean) && wikiGroups && wikiGroups[clean] && wikiGroups[clean].name) {
              userGroupTokens.push(String(wikiGroups[clean].name).trim().toLowerCase())
            }
          }
        } else if (typeof g === 'number') {
          const idStr = String(g)
          userGroupTokens.push(idStr)
          if (wikiGroups && wikiGroups[g] && wikiGroups[g].name) {
            userGroupTokens.push(String(wikiGroups[g].name).trim().toLowerCase())
          }
        } else if (g && typeof g === 'object') {
          if (g.name) {
            userGroupTokens.push(String(g.name).trim().toLowerCase())
          }
          if (g.id !== undefined && g.id !== null) {
            const idStr = String(g.id).trim()
            if (idStr) {
              userGroupTokens.push(idStr.toLowerCase())
              if (!g.name && wikiGroups && wikiGroups[g.id] && wikiGroups[g.id].name) {
                userGroupTokens.push(String(wikiGroups[g.id].name).trim().toLowerCase())
              }
            }
          }
        }
      }
    }

    const allowedNormalized = app.allowedGroups
      .map(g => String(g || '').trim().toLowerCase())
      .filter(Boolean)

    if (allowedNormalized.length === 0) {
      return true
    }

    return _.intersection(userGroupTokens, allowedNormalized).length > 0
  }

  /**
   * Lista todas as aplicações permitidas para o utilizador
   *
   * @param {Object} user
   * @returns {Array<Object>}
   */
  listUserApps(user) {
    const catalog = this.getCatalog()
    return catalog
      .filter(app => this.hasAccess(app, user))
      .map(app => ({
        ...app,
        isComingSoon: Boolean(app.isComingSoon),
        resolvedSsoUrl: app.isComingSoon ? null : this.buildSsoUrl(app, user)
      }))
  }

  /**
   * Constrói a URL de redirecionamento SSO adicionando a dica de login do utilizador
   * Formato: ?login_hint=${encodeURIComponent(user.email)}
   * Quando authType === 'direct', retorna a URL exatamente como cadastrada.
   *
   * @param {Object} app
   * @param {Object} user
   * @returns {string}
   */
  buildSsoUrl(app, user) {
    if (!app || app.isComingSoon) {
      return app && app.isComingSoon ? null : '/'
    }

    const rawUrl = app.url || app.ssoStartUrl
    const url = sanitizeTargetUrl(rawUrl)
    if (!url) {
      return '/'
    }

    // Se a aplicação é a própria intranet wiki ('/' ou URL local)
    if (url === '/' || url.startsWith('/')) {
      return url
    }

    // Acesso direto não injeta login_hint
    if (app.authType === 'direct') {
      return url
    }

    // Se possuir usuário autenticado com email, anexa login_hint antes do #fragment
    const email = user && user.email ? String(user.email).trim() : null
    if (email) {
      const hashIdx = url.indexOf('#')
      const base = hashIdx >= 0 ? url.slice(0, hashIdx) : url
      const fragment = hashIdx >= 0 ? url.slice(hashIdx) : ''
      const separator = base.includes('?') ? '&' : '?'
      return `${base}${separator}login_hint=${encodeURIComponent(email)}${fragment}`
    }

    return url
  }

  /**
   * Retorna o Tenant ID do Entra ID configurado
   */
  getTenantId() {
    return ENTRA_ID_TENANT_ID
  }
}

module.exports = new AppsCatalog()
module.exports.AppsCatalog = AppsCatalog
module.exports.DEFAULT_APPS = DEFAULT_APPS
module.exports.ENTRA_ID_TENANT_ID = ENTRA_ID_TENANT_ID
