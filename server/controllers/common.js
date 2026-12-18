const fs = require('fs')
const path = require('path')
const express = require('express')
const router = express.Router()
const pageHelper = require('../helpers/page')
const _ = require('lodash')
const CleanCSS = require('clean-css')
const moment = require('moment')
const qs = require('querystring')

/* global WIKI */

const tmplCreateRegex = /^[0-9]+(,[0-9]+)?$/
const appsCatalog = require('../detran/apps/catalog')
const appsRouter = require('../detran/apps/router')
const portalRouter = require('../detran/apps/portal-router')
const { isDraftAuthor, hydrateDraftAuthorEmail } = require('../detran/workflow/use-cases')
const { redactAuthorFields } = require('../detran/author-visibility')
const announcementsRouter = require('../detran/announcements/router')
const sectorsRouter = require('../detran/sectors/router')
const { profileRouter, birthdaysRouter } = require('../detran/profile/router')
const gitStorageRouter = require('../detran/storage/git-webhook-router')
const { canPublishAnnouncements } = require('../detran/announcements/service')
const { logUserActivity } = require('../helpers/user-activity-logger')

// -------------------------------------------------------------
// Interceptor Global de Redirecionamento Satélite (?returnApp=)
// -------------------------------------------------------------
router.use(async (req, res, next) => {
  // Evita reentrância em rotas de autenticação ou APIs
  if (req.path === '/login' || req.path.startsWith('/login/') || req.path.startsWith('/api/')) {
    return next()
  }
  try {
    if (req.query && req.query.returnApp) {
      await appsCatalog.ensureInitialized()
      if (appsCatalog.isValidAppId(req.query.returnApp)) {
        const app = appsCatalog.getApp(req.query.returnApp)
        if (app && app.isComingSoon) {
          logUserActivity({
            req,
            event: 'APP_LAUNCH_BLOCKED',
            category: 'apps',
            action: 'blocked',
            outcome: 'blocked',
            target: `app:${app.slug || app.id}`,
            details: {
              appSlug: app.slug || app.id,
              appName: app.nome,
              reason: 'coming_soon',
              source: 'returnApp'
            }
          })
          return next()
        }
        // Se o utilizador já estiver autenticado na Intranet, redireciona imediatamente com login_hint
        if (req.user && req.user.id !== 2 && appsCatalog.hasAccess(app, req.user)) {
          logUserActivity({
            req,
            event: 'APP_LAUNCHED',
            category: 'apps',
            action: 'launch',
            outcome: 'success',
            target: `app:${app.slug || app.id}`,
            details: {
              appSlug: app.slug || app.id,
              appName: app.nome,
              authType: app.authType,
              source: 'returnApp'
            }
          })
          return res.redirect(appsCatalog.buildSsoUrl(app, req.user))
        }
        // Caso não autenticado, armazena em cookie e redireciona para login
        if (!req.user || req.user.id === 2) {
          res.cookie('returnApp', req.query.returnApp.trim().toLowerCase(), {
            maxAge: 15 * 60 * 1000,
            path: '/',
            httpOnly: false,
            sameSite: 'lax',
            secure: req.secure || req.headers['x-forwarded-proto'] === 'https'
          })
          return res.redirect(`/login?returnApp=${encodeURIComponent(req.query.returnApp)}`)
        }
      }
    }
  } catch (err) {
    return next()
  }
  next()
})

/**
 * Catálogo de Aplicações Satélites - Launch / SSO Start
 */
router.get(['/apps/:appId', '/sso/:appId'], async (req, res, next) => {
  try {
    await appsCatalog.ensureInitialized()
  } catch (err) {
    // Fallback para catálogo em memória/config
  }
  const appId = req.params.appId
  if (!appsCatalog.isValidAppId(appId)) {
    logUserActivity({
      req,
      event: 'APP_LAUNCH_BLOCKED',
      category: 'apps',
      action: 'blocked',
      outcome: 'blocked',
      target: `app:${appId}`,
      details: { appSlug: appId, reason: 'invalid_app' }
    })
    return res.redirect('/apps')
  }
  const app = appsCatalog.getApp(appId)
  if (!req.user || req.user.id === 2) {
    res.cookie('returnApp', appId.trim().toLowerCase(), {
      maxAge: 15 * 60 * 1000,
      path: '/',
      httpOnly: false,
      sameSite: 'lax',
      secure: req.secure || req.headers['x-forwarded-proto'] === 'https'
    })
    return res.redirect(`/login?returnApp=${encodeURIComponent(appId)}`)
  }
  if (!appsCatalog.hasAccess(app, req.user)) {
    logUserActivity({
      req,
      event: 'APP_LAUNCH_BLOCKED',
      category: 'apps',
      action: 'blocked',
      outcome: 'blocked',
      statusCode: 403,
      target: `app:${app.slug || app.id}`,
      details: { appSlug: app.slug || app.id, appName: app.nome, reason: 'unauthorized' }
    })
    _.set(res.locals, 'pageMeta.title', 'Acesso Restrito')
    return res.status(403).render('unauthorized', { action: 'view' })
  }
  if (app.isComingSoon) {
    logUserActivity({
      req,
      event: 'APP_LAUNCH_BLOCKED',
      category: 'apps',
      action: 'blocked',
      outcome: 'blocked',
      target: `app:${app.slug || app.id}`,
      details: { appSlug: app.slug || app.id, appName: app.nome, reason: 'coming_soon' }
    })
    return res.redirect(`/apps?comingSoon=${encodeURIComponent(app.slug || app.id || appId)}`)
  }
  logUserActivity({
    req,
    event: 'APP_LAUNCHED',
    category: 'apps',
    action: 'launch',
    outcome: 'success',
    target: `app:${app.slug || app.id}`,
    details: {
      appSlug: app.slug || app.id,
      appName: app.nome,
      authType: app.authType,
      openInNewTab: Boolean(app.openInNewTab),
      source: 'hub_launch'
    }
  })
  return res.redirect(appsCatalog.buildSsoUrl(app, req.user))
})

/**
 * Painel / Hub de Aplicações Satélites
 */
router.get(['/apps', '/apps/'], async (req, res, next) => {
  if (!req.user || req.user.id === 2) {
    return res.redirect('/login')
  }
  try {
    await appsCatalog.ensureInitialized()
  } catch (err) {
    // Fallback para catálogo em memória/config
  }
  _.set(res.locals, 'pageMeta.title', 'Painel de Aplicações Corporativas')
  const userApps = appsCatalog.listUserApps(req.user)
  const canManageApps = Boolean(req.user && (Number(req.user.id) === 1 || WIKI.auth.checkAccess(req.user, ['manage:system'])))
  const comingSoonBlocked = req.query && typeof req.query.comingSoon === 'string' ? req.query.comingSoon.trim() : ''
  logUserActivity({
    req,
    event: 'APPS_HUB_VIEWED',
    category: 'apps',
    action: 'view',
    outcome: 'success',
    statusCode: 200,
    target: 'apps_hub',
    details: {
      appsCount: userApps.length,
      comingSoonBlocked: comingSoonBlocked || null
    }
  })
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.render('apps', {
    apps: userApps,
    tenantId: appsCatalog.getTenantId(),
    canManageApps,
    comingSoonBlocked
  })
})

/**
 * API REST para Catálogo de Aplicações e Configurações do Portal
 */
router.use('/api/detran/apps', appsRouter)
router.use('/api/detran/portal', portalRouter)

/**
 * API REST para Módulo de Comunicados Detran-MG
 */
router.use('/api/detran/announcements', announcementsRouter)
router.use('/api/detran/sectors', sectorsRouter)
router.use('/api/detran/profile', profileRouter)
router.use('/api/detran/birthdays', birthdaysRouter)
router.use('/api/detran/storage/git', gitStorageRouter)

/**
 * Endpoint de CDN para o SDK Corporativo @detran/sso-client (Browser IIFE Bundle)
 */
router.get('/detran-sso.js', (req, res) => {
  const localPkgBundle = path.join(WIKI.ROOTPATH, 'packages', 'detran-sso-client', 'dist', 'detran-sso.bundle.js')
  const serverBundle = path.join(WIKI.SERVERPATH, 'detran', 'assets', 'detran-sso.bundle.js')
  const bundlePath = fs.existsSync(serverBundle) ? serverBundle : localPkgBundle

  if (!fs.existsSync(bundlePath)) {
    return res.status(404).type('text/plain').send('/* Detran SSO client bundle not available */')
  }

  res.set('Cache-Control', 'public, max-age=3600')
  res.type('application/javascript')
  res.sendFile(bundlePath)
})

/**
 * Robots.txt
 */
router.get('/robots.txt', (req, res, next) => {
  res.type('text/plain')
  if (_.includes(WIKI.config.seo.robots, 'noindex')) {
    res.send('User-agent: *\nDisallow: /')
  } else {
    res.status(200).end()
  }
})

/**
 * Health Endpoint
 */
router.get('/healthz', (req, res, next) => {
  if (WIKI.models.knex.client.pool.numFree() < 1 && WIKI.models.knex.client.pool.numUsed() < 1) {
    res.status(503).json({ ok: false }).end()
  } else {
    res.status(200).json({ ok: true }).end()
  }
})

/**
 * Administration
 */
router.get(['/a', '/a/*'], (req, res, next) => {
  if (!WIKI.auth.checkAccess(req.user, [
    'manage:system',
    'write:users',
    'manage:users',
    'write:groups',
    'manage:groups',
    'manage:navigation',
    'manage:theme',
    'manage:api'
  ])) {
    _.set(res.locals, 'pageMeta.title', 'Unauthorized')
    return res.status(403).render('unauthorized', { action: 'view' })
  }

  logUserActivity({
    req,
    event: 'ADMIN_PANEL_VIEWED',
    category: 'admin',
    action: 'view',
    outcome: 'success',
    statusCode: 200,
    target: req.path || '/a'
  })

  _.set(res.locals, 'pageMeta.title', 'Admin')
  res.render('admin')
})

/**
 * Download Page / Version
 */
router.get(['/d', '/d/*'], async (req, res, next) => {
  const pageArgs = pageHelper.parsePath(req.path, { stripExt: true })

  const versionId = (req.query.v) ? _.toSafeInteger(req.query.v) : 0

  const page = await WIKI.models.pages.getPageFromDb({
    path: pageArgs.path,
    locale: pageArgs.locale,
    userId: req.user.id,
    isPrivate: false
  })

  pageArgs.tags = _.get(page, 'tags', [])

  if (versionId > 0) {
    if (!WIKI.auth.checkAccess(req.user, ['read:history'], pageArgs)) {
      _.set(res.locals, 'pageMeta.title', 'Unauthorized')
      return res.status(403).render('unauthorized', { action: 'downloadVersion' })
    }
  } else {
    if (!WIKI.auth.checkAccess(req.user, ['read:source'], pageArgs)) {
      _.set(res.locals, 'pageMeta.title', 'Unauthorized')
      return res.status(403).render('unauthorized', { action: 'download' })
    }
  }

  if (page) {
    const fileName = _.last(page.path.split('/')) + '.' + pageHelper.getFileExtension(page.contentType)
    logUserActivity({
      req,
      event: 'PAGE_DOWNLOAD',
      category: 'navigation',
      action: 'download',
      outcome: 'success',
      statusCode: 200,
      locale: pageArgs.locale,
      target: `page:${page.id || page.path}`,
      details: {
        path: page.path,
        versionId: versionId || null,
        fileName
      }
    })
    res.attachment(fileName)
    if (versionId > 0) {
      const pageVersion = await WIKI.models.pageHistory.getVersion({ pageId: page.id, versionId })
      res.send(pageHelper.injectPageMetadata(pageVersion))
    } else {
      res.send(pageHelper.injectPageMetadata(page))
    }
  } else {
    res.status(404).end()
  }
})

/**
 * Create/Edit document
 */
router.get(['/e', '/e/*'], async (req, res, next) => {
  const pageArgs = pageHelper.parsePath(req.path, { stripExt: true })

  if (WIKI.config.lang.namespacing && !pageArgs.explicitLocale) {
    return res.redirect(`/e/${pageArgs.locale}/${pageArgs.path}`)
  }

  req.i18n.changeLanguage(pageArgs.locale)

  // -> Set Editor Lang
  _.set(res, 'locals.siteConfig.lang', pageArgs.locale)
  _.set(res, 'locals.siteConfig.rtl', req.i18n.dir() === 'rtl')

  // -> Check for reserved path
  if (pageHelper.isReservedPath(pageArgs.path)) {
    return next(new Error('Cannot create this page because it starts with a system reserved path.'))
  }

  // -> Get page data from DB
  let page = await WIKI.models.pages.getPageFromDb({
    path: pageArgs.path,
    locale: pageArgs.locale,
    userId: req.user.id,
    isPrivate: false
  })

  pageArgs.tags = _.get(page, 'tags', [])

  // -> Effective Permissions
  const effectivePermissions = WIKI.auth.getEffectivePermissions(req, pageArgs)

  const injectCode = {
    css: WIKI.config.theming.injectCSS,
    head: WIKI.config.theming.injectHead,
    body: WIKI.config.theming.injectBody
  }

  if (page) {
    // -> EDIT MODE
    if (!(effectivePermissions.pages.write || effectivePermissions.pages.manage)) {
      _.set(res.locals, 'pageMeta.title', 'Unauthorized')
      return res.status(403).render('unauthorized', { action: 'edit' })
    }

    // -> Get page tags
    await page.$relatedQuery('tags')
    page.tags = _.map(page.tags, 'tag')

    // Handle missing extra field
    page.extra = page.extra || { css: '', js: '' }

    // -> Beautify Script CSS
    if (!_.isEmpty(page.extra.css)) {
      page.extra.css = new CleanCSS({ format: 'beautify' }).minify(page.extra.css).styles
    }

    _.set(res.locals, 'pageMeta.title', `Edit ${page.title}`)
    _.set(res.locals, 'pageMeta.description', page.description)
    page.mode = 'update'
    page.isPublished = (page.isPublished === true || page.isPublished === 1) ? 'true' : 'false'
    page.content = Buffer.from(page.content).toString('base64')
  } else {
    // -> CREATE MODE
    if (!effectivePermissions.pages.write) {
      _.set(res.locals, 'pageMeta.title', 'Unauthorized')
      return res.status(403).render('unauthorized', { action: 'create' })
    }

    _.set(res.locals, 'pageMeta.title', `New Page`)
    page = {
      path: pageArgs.path,
      localeCode: pageArgs.locale,
      editorKey: null,
      mode: 'create',
      content: null,
      title: null,
      description: null,
      updatedAt: new Date().toISOString(),
      extra: {
        css: '',
        js: ''
      }
    }

    // -> From Template
    if (req.query.from && tmplCreateRegex.test(req.query.from)) {
      let tmplPageId = 0
      let tmplVersionId = 0
      if (req.query.from.indexOf(',')) {
        const q = req.query.from.split(',')
        tmplPageId = _.toSafeInteger(q[0])
        tmplVersionId = _.toSafeInteger(q[1])
      } else {
        tmplPageId = _.toSafeInteger(req.query.from)
      }

      if (tmplVersionId > 0) {
        // -> From Page Version
        const pageVersion = await WIKI.models.pageHistory.getVersion({ pageId: tmplPageId, versionId: tmplVersionId })
        if (!pageVersion) {
          _.set(res.locals, 'pageMeta.title', 'Page Not Found')
          return res.status(404).render('notfound', { action: 'template' })
        }
        if (!WIKI.auth.checkAccess(req.user, ['read:history'], { path: pageVersion.path, locale: pageVersion.locale })) {
          _.set(res.locals, 'pageMeta.title', 'Unauthorized')
          return res.status(403).render('unauthorized', { action: 'sourceVersion' })
        }
        page.content = Buffer.from(pageVersion.content).toString('base64')
        page.editorKey = pageVersion.editor
        page.title = pageVersion.title
        page.description = pageVersion.description
      } else {
        // -> From Page Live
        const pageOriginal = await WIKI.models.pages.query().findById(tmplPageId)
        if (!pageOriginal) {
          _.set(res.locals, 'pageMeta.title', 'Page Not Found')
          return res.status(404).render('notfound', { action: 'template' })
        }
        if (!WIKI.auth.checkAccess(req.user, ['read:source'], { path: pageOriginal.path, locale: pageOriginal.locale })) {
          _.set(res.locals, 'pageMeta.title', 'Unauthorized')
          return res.status(403).render('unauthorized', { action: 'source' })
        }
        page.content = Buffer.from(pageOriginal.content).toString('base64')
        page.editorKey = pageOriginal.editorKey
        page.title = pageOriginal.title
        page.description = pageOriginal.description
      }
    }
  }

  logUserActivity({
    req,
    event: 'EDITOR_OPENED',
    category: 'workflow',
    action: 'edit',
    outcome: 'success',
    statusCode: 200,
    locale: pageArgs.locale,
    target: `page:${page.id || pageArgs.path}`,
    details: {
      path: pageArgs.path,
      mode: page.mode,
      fromTemplate: Boolean(req.query && req.query.from)
    }
  })

  res.render('editor', { page, injectCode, effectivePermissions })
})

/**
 * History
 */
router.get(['/h', '/h/*'], async (req, res, next) => {
  const pageArgs = pageHelper.parsePath(req.path, { stripExt: true })

  if (WIKI.config.lang.namespacing && !pageArgs.explicitLocale) {
    return res.redirect(`/h/${pageArgs.locale}/${pageArgs.path}`)
  }

  req.i18n.changeLanguage(pageArgs.locale)

  _.set(res, 'locals.siteConfig.lang', pageArgs.locale)
  _.set(res, 'locals.siteConfig.rtl', req.i18n.dir() === 'rtl')

  const page = await WIKI.models.pages.getPageFromDb({
    path: pageArgs.path,
    locale: pageArgs.locale,
    userId: req.user.id,
    isPrivate: false
  })

  if (!page) {
    _.set(res.locals, 'pageMeta.title', 'Page Not Found')
    return res.status(404).render('notfound', { action: 'history' })
  }

  pageArgs.tags = _.get(page, 'tags', [])

  const effectivePermissions = WIKI.auth.getEffectivePermissions(req, pageArgs)

  if (!effectivePermissions.history.read) {
    _.set(res.locals, 'pageMeta.title', 'Unauthorized')
    return res.render('unauthorized', { action: 'history' })
  }

  if (page) {
    _.set(res.locals, 'pageMeta.title', page.title)
    _.set(res.locals, 'pageMeta.description', page.description)

    const safePage = redactAuthorFields(page, Boolean(effectivePermissions.authors && effectivePermissions.authors.view))
    logUserActivity({
      req,
      event: 'PAGE_HISTORY_VIEWED',
      category: 'navigation',
      action: 'view',
      outcome: 'success',
      statusCode: 200,
      locale: pageArgs.locale,
      target: `page:${page.id || page.path}`,
      details: { path: page.path }
    })
    res.render('history', { page: safePage, effectivePermissions })
  } else {
    res.redirect(`/${pageArgs.path}`)
  }
})

/**
 * Page ID redirection
 */
router.get(['/i', '/i/:id'], async (req, res, next) => {
  const pageId = _.toSafeInteger(req.params.id)
  if (pageId <= 0) {
    return res.redirect('/')
  }

  const page = await WIKI.models.pages.query().column(['path', 'localeCode', 'isPrivate', 'privateNS']).findById(pageId)
  if (!page) {
    _.set(res.locals, 'pageMeta.title', 'Page Not Found')
    return res.status(404).render('notfound', { action: 'view' })
  }

  if (!WIKI.auth.checkAccess(req.user, ['read:pages'], {
    locale: page.localeCode,
    path: page.path,
    private: page.isPrivate,
    privateNS: page.privateNS,
    explicitLocale: false,
    tags: page.tags
  })) {
    _.set(res.locals, 'pageMeta.title', 'Unauthorized')
    return res.status(403).render('unauthorized', { action: 'view' })
  }

  if (WIKI.config.lang.namespacing) {
    return res.redirect(`/${page.localeCode}/${page.path}`)
  } else {
    return res.redirect(`/${page.path}`)
  }
})

/**
 * Profile
 */
router.get(['/p', '/p/*'], (req, res, next) => {
  if (!req.user || req.user.id < 1 || req.user.id === 2) {
    return res.status(403).render('unauthorized', { action: 'view' })
  }

  logUserActivity({
    req,
    event: 'PROFILE_VIEWED',
    category: 'profile',
    action: 'view',
    outcome: 'success',
    statusCode: 200,
    target: `user:${req.user.id}`
  })

  _.set(res.locals, 'pageMeta.title', 'User Profile')
  res.render('profile')
})

/**
 * Detran Workflow Alias Redirect (/workflow -> /w)
 */
router.get(['/workflow', '/workflow/*'], (req, res) => {
  const subPath = req.path.replace(/^\/workflow/i, '')
  const target = `/w${subPath === '/' ? '' : subPath}`
  const query = !_.isEmpty(req.query) ? `?${qs.stringify(req.query)}` : ''
  return res.redirect(`${target}${query}`)
})

/**
 * Detran Workflow & Review (Painel de Governança)
 */
router.get(['/w', '/w/*'], async (req, res, next) => {
  if (!req.user || req.user.id < 1 || req.user.id === 2) {
    return res.redirect('/login')
  }

  const locale = req.cookies.locale || WIKI.config.lang.code || 'pt-br'
  let sdi = 1
  let sidebar = []
  try {
    let rawItems = await WIKI.models.navigation.getTree({ cache: true, locale, groups: req.user.groups })
    if (!rawItems || rawItems.length === 0) {
      rawItems = await WIKI.models.navigation.getTree({ cache: true, locale: WIKI.config.lang.code || 'en', groups: req.user.groups })
    }
    sidebar = (rawItems || []).map(n => ({
      i: 'sdi-' + (sdi++),
      k: n.kind,
      l: n.label,
      c: n.icon,
      y: n.targetType,
      t: n.target
    }))
  } catch (err) {
    sidebar = []
  }

  logUserActivity({
    req,
    event: 'WORKFLOW_PANEL_VIEWED',
    category: 'workflow',
    action: 'view',
    outcome: 'success',
    statusCode: 200,
    locale,
    target: req.path || '/w'
  })

  _.set(res.locals, 'pageMeta.title', 'Governança & Workflow')
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.render('workflow', {
    sidebar,
    locale
  })
})

/**
 * Detran Comunicados (Módulo de Comunicados & Máxima Urgência)
 */
router.get(['/comunicados', '/comunicados/*'], async (req, res, next) => {
  if (!req.user || req.user.id < 1 || req.user.id === 2) {
    return res.redirect('/login')
  }

  const locale = req.cookies.locale || WIKI.config.lang.code || 'pt-br'
  let sdi = 1
  let sidebar = []
  try {
    let rawItems = await WIKI.models.navigation.getTree({ cache: true, locale, groups: req.user.groups })
    if (!rawItems || rawItems.length === 0) {
      rawItems = await WIKI.models.navigation.getTree({ cache: true, locale: WIKI.config.lang.code || 'en', groups: req.user.groups })
    }
    sidebar = (rawItems || []).map(n => ({
      i: 'sdi-' + (sdi++),
      k: n.kind,
      l: n.label,
      c: n.icon,
      y: n.targetType,
      t: n.target
    }))
  } catch (err) {
    sidebar = []
  }

  logUserActivity({
    req,
    event: 'COMUNICADOS_VIEWED',
    category: 'announcement',
    action: 'view',
    outcome: 'success',
    statusCode: 200,
    locale,
    target: req.path || '/comunicados'
  })

  _.set(res.locals, 'pageMeta.title', 'Comunicados')
  res.set('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.render('comunicados', {
    sidebar,
    locale,
    canPublish: canPublishAnnouncements(req.user)
  })
})

/**
 * Source
 */
router.get(['/s', '/s/*'], async (req, res, next) => {
  const pageArgs = pageHelper.parsePath(req.path, { stripExt: true })
  const versionId = (req.query.v) ? _.toSafeInteger(req.query.v) : 0

  const page = await WIKI.models.pages.getPageFromDb({
    path: pageArgs.path,
    locale: pageArgs.locale,
    userId: req.user.id,
    isPrivate: false
  })

  pageArgs.tags = _.get(page, 'tags', [])

  if (WIKI.config.lang.namespacing && !pageArgs.explicitLocale) {
    return res.redirect(`/s/${pageArgs.locale}/${pageArgs.path}`)
  }

  // -> Effective Permissions
  const effectivePermissions = WIKI.auth.getEffectivePermissions(req, pageArgs)

  _.set(res, 'locals.siteConfig.lang', pageArgs.locale)
  _.set(res, 'locals.siteConfig.rtl', req.i18n.dir() === 'rtl')

  if (versionId > 0) {
    if (!effectivePermissions.history.read) {
      _.set(res.locals, 'pageMeta.title', 'Unauthorized')
      return res.status(403).render('unauthorized', { action: 'sourceVersion' })
    }
  } else {
    if (!effectivePermissions.source.read) {
      _.set(res.locals, 'pageMeta.title', 'Unauthorized')
      return res.status(403).render('unauthorized', { action: 'source' })
    }
  }

  if (page) {
    logUserActivity({
      req,
      event: 'PAGE_SOURCE_VIEWED',
      category: 'navigation',
      action: 'view',
      outcome: 'success',
      statusCode: 200,
      locale: pageArgs.locale,
      target: `page:${page.id || page.path}`,
      details: { path: page.path, versionId: versionId || null }
    })
    if (versionId > 0) {
      const pageVersion = await WIKI.models.pageHistory.getVersion({ pageId: page.id, versionId })
      _.set(res.locals, 'pageMeta.title', pageVersion.title)
      _.set(res.locals, 'pageMeta.description', pageVersion.description)
      res.render('source', {
        page: {
          ...page,
          ...pageVersion
        },
        effectivePermissions
      })
    } else {
      _.set(res.locals, 'pageMeta.title', page.title)
      _.set(res.locals, 'pageMeta.description', page.description)

      res.render('source', { page, effectivePermissions })
    }
  } else {
    res.redirect(`/${pageArgs.path}`)
  }
})

/**
 * Tags
 */
router.get(['/t', '/t/*'], (req, res, next) => {
  _.set(res.locals, 'pageMeta.title', 'Tags')
  res.render('tags')
})

/**
 * User Avatar
 */
router.get('/_userav/:uid', async (req, res, next) => {
  if (!WIKI.auth.checkAccess(req.user, ['read:pages'])) {
    return res.sendStatus(403)
  }
  const av = await WIKI.models.users.getUserAvatarData(req.params.uid)
  if (av) {
    res.set('Content-Type', 'image/jpeg')
    res.send(av)
  }

  return res.sendStatus(404)
})

/**
 * View document / asset
 */
router.get('/*', async (req, res, next) => {
  const stripExt = _.some(WIKI.config.pageExtensions, ext => _.endsWith(req.path, `.${ext}`))
  const pageArgs = pageHelper.parsePath(req.path, { stripExt })
  const isPage = (stripExt || pageArgs.path.indexOf('.') === -1)

  if (isPage) {
    const pageViewStartedAt = Date.now()
    if (WIKI.config.lang.namespacing && !pageArgs.explicitLocale) {
      const query = !_.isEmpty(req.query) ? `?${qs.stringify(req.query)}` : ''
      return res.redirect(`/${pageArgs.locale}/${pageArgs.path}${query}`)
    }

    req.i18n.changeLanguage(pageArgs.locale)

    try {
      // -> Get Page from cache
      let page = await WIKI.models.pages.getPage({
        path: pageArgs.path,
        locale: pageArgs.locale,
        userId: req.user.id,
        isPrivate: false
      })
      pageArgs.tags = _.get(page, 'tags', [])

      // -> Effective Permissions
      const effectivePermissions = WIKI.auth.getEffectivePermissions(req, pageArgs)
      const canWriteDraft = Boolean(effectivePermissions.pages.write || (effectivePermissions.drafts && effectivePermissions.drafts.write))
      const canReviewOrManage = Boolean(effectivePermissions.pages.manage || effectivePermissions.system.manage || (effectivePermissions.drafts && (effectivePermissions.drafts.review || effectivePermissions.drafts.approve)))
      let isSynthesizedDraft = false

      // -> Synthesize draft page view when unpublished page has an active workflow draft or ?edit=1
      if (!page && effectivePermissions.pages.read && Boolean(pageArgs.path) && !pageHelper.isReservedPath(pageArgs.path) && (canWriteDraft || canReviewOrManage)) {
        try {
          const DetranWfDraft = require('../models/detranWfDraft')
          const defaultLocale = (WIKI.config && WIKI.config.lang && WIKI.config.lang.code) || 'pt-br'
          const draftCandidates = await DetranWfDraft.query()
            .where('path', pageArgs.path)
            .whereRaw('LOWER(locale) = ?', [String(pageArgs.locale || defaultLocale).toLowerCase()])
            .whereIn('state', ['draft', 'changes_requested', 'in_review', 'awaiting_approval'])
            .orderBy('updatedAt', 'desc')

          let activeDraft = null
          for (const candidate of draftCandidates) {
            await hydrateDraftAuthorEmail(candidate)
            const canViewCandidate = canReviewOrManage || (req.user && Number(req.user.id) !== 2 && isDraftAuthor(candidate, req.user))
            if (canViewCandidate) {
              activeDraft = candidate
              break
            }
          }

          if (activeDraft || (canWriteDraft && (req.query.edit === '1' || req.query.edit === 'true'))) {
            const nowIso = new Date().toISOString()
            const isTempDraftPath = /^rascunhos\/novo-/i.test(pageArgs.path)
            const fallbackTitle = isTempDraftPath ? '' : _.startCase(_.last(pageArgs.path.split('/')) || pageArgs.path)
            isSynthesizedDraft = true
            page = {
              id: (activeDraft && activeDraft.pageId) || 0,
              path: pageArgs.path,
              localeCode: pageArgs.locale,
              title: (activeDraft && activeDraft.title) ? activeDraft.title : fallbackTitle,
              description: (activeDraft && activeDraft.description) || '',
              isPublished: false,
              isPrivate: false,
              publishStartDate: '',
              publishEndDate: '',
              tags: (activeDraft && Array.isArray(activeDraft.tags)) ? activeDraft.tags : [],
              content: (activeDraft && activeDraft.content) || '',
              render: '',
              toc: '[]',
              contentType: (activeDraft && activeDraft.contentType) || 'markdown',
              editorKey: (activeDraft && activeDraft.editorKey) || 'markdown',
              createdAt: (activeDraft && activeDraft.createdAt) || nowIso,
              updatedAt: (activeDraft && activeDraft.updatedAt) || nowIso,
              authorId: (activeDraft && activeDraft.authorId) || req.user.id,
              authorName: req.user.name || 'Servidor',
              extra: { css: '', js: '' }
            }
          }
        } catch (draftErr) {}
      }

      // -> Check User Access
      if (!effectivePermissions.pages.read) {
        if (req.user.id === 2) {
          res.cookie('loginRedirect', req.path, {
            maxAge: 15 * 60 * 1000
          })
        }
        if (pageArgs.path === 'home' && req.user.id === 2) {
          return res.redirect('/login')
        }
        _.set(res.locals, 'pageMeta.title', 'Unauthorized')
        return res.status(403).render('unauthorized', {
          action: 'view'
        })
      }

      _.set(res, 'locals.siteConfig.lang', pageArgs.locale)
      _.set(res, 'locals.siteConfig.rtl', req.i18n.dir() === 'rtl')

      if (page) {
        _.set(res.locals, 'pageMeta.title', page.title)
        _.set(res.locals, 'pageMeta.description', page.description)

        // -> Check Publishing State
        let pageIsPublished = page.isPublished
        if (pageIsPublished && !_.isEmpty(page.publishStartDate)) {
          pageIsPublished = moment(page.publishStartDate).isSameOrBefore()
        }
        if (pageIsPublished && !_.isEmpty(page.publishEndDate)) {
          pageIsPublished = moment(page.publishEndDate).isSameOrAfter()
        }
        const canViewUnpublished = isSynthesizedDraft ?
          (canWriteDraft || canReviewOrManage) :
          (effectivePermissions.pages.write || effectivePermissions.pages.manage || effectivePermissions.system.manage)
        if (!pageIsPublished && !canViewUnpublished) {
          _.set(res.locals, 'pageMeta.title', 'Unauthorized')
          return res.status(403).render('unauthorized', {
            action: 'view'
          })
        }

        // -> Build sidebar navigation
        let sdi = 1
        const sidebar = (await WIKI.models.navigation.getTree({ cache: true, locale: pageArgs.locale, groups: req.user.groups })).map(n => ({
          i: `sdi-${sdi++}`,
          k: n.kind,
          l: n.label,
          c: n.icon,
          y: n.targetType,
          t: n.target
        }))

        // -> Build theme code injection
        const injectCode = {
          css: WIKI.config.theming.injectCSS,
          head: WIKI.config.theming.injectHead,
          body: WIKI.config.theming.injectBody
        }

        // Handle missing extra field
        page.extra = page.extra || { css: '', js: '' }

        if (!_.isEmpty(page.extra.css)) {
          injectCode.css = `${injectCode.css}\n${page.extra.css}`
        }

        if (!_.isEmpty(page.extra.js)) {
          injectCode.body = `${injectCode.body}\n${page.extra.js}`
        }

        if (req.query.legacy || (req.get('user-agent') && req.get('user-agent').indexOf('Trident') >= 0)) {
          // -> Convert page TOC
          if (_.isString(page.toc)) {
            page.toc = JSON.parse(page.toc)
          }

          // -> Render legacy view
          logUserActivity({
            req,
            event: 'PAGE_VIEW',
            category: 'navigation',
            action: 'view',
            outcome: 'success',
            statusCode: 200,
            locale: page.localeCode,
            durationMs: Date.now() - pageViewStartedAt,
            target: `page:${page.id || page.path}`,
            details: {
              path: page.path,
              pageTitle: page.title || '',
              isHome: page.path === 'home',
              isDraftPreview: isSynthesizedDraft,
              isLegacy: true,
              tags: Array.isArray(page.tags) ? page.tags : []
            }
          })
          res.render('legacy/page', {
            page,
            sidebar,
            injectCode,
            isAuthenticated: req.user && req.user.id !== 2
          })
        } else {
          // -> Convert page TOC
          if (!_.isString(page.toc)) {
            page.toc = JSON.stringify(page.toc)
          }

          // -> Inject comments variables
          const commentTmpl = {
            codeTemplate: WIKI.data.commentProvider.codeTemplate,
            head: WIKI.data.commentProvider.head,
            body: WIKI.data.commentProvider.body,
            main: WIKI.data.commentProvider.main
          }
          if (WIKI.config.features.featurePageComments && WIKI.data.commentProvider.codeTemplate) {
            [
              { key: 'pageUrl', value: `${WIKI.config.host}/i/${page.id}` },
              { key: 'pageId', value: page.id }
            ].forEach((cfg) => {
              commentTmpl.head = _.replace(commentTmpl.head, new RegExp(`{{${cfg.key}}}`, 'g'), cfg.value)
              commentTmpl.body = _.replace(commentTmpl.body, new RegExp(`{{${cfg.key}}}`, 'g'), cfg.value)
              commentTmpl.main = _.replace(commentTmpl.main, new RegExp(`{{${cfg.key}}}`, 'g'), cfg.value)
            })
          }

          // -> Page Filename (for edit on external repo button)
          let pageFilename = WIKI.config.lang.namespacing ? `${pageArgs.locale}/${page.path}` : page.path
          pageFilename += page.contentType === 'markdown' ? '.md' : '.html'

          // -> Check existing ancestor pages for breadcrumbs
          const pathParts = (page.path || '').split('/').filter(Boolean)
          const intermediatePaths = []
          let acc = ''
          for (let i = 0; i < pathParts.length - 1; i++) {
            acc = acc ? `${acc}/${pathParts[i]}` : pathParts[i]
            intermediatePaths.push(acc)
          }
          let existingAncestors = []
          if (intermediatePaths.length > 0) {
            const found = await WIKI.models.pages.query()
              .select('path')
              .where('localeCode', page.localeCode)
              .whereIn('path', intermediatePaths)
            existingAncestors = found.map(p => p.path)
          }

          // -> Render view
          const safePage = redactAuthorFields(page, Boolean(effectivePermissions.authors && effectivePermissions.authors.view))
          logUserActivity({
            req,
            event: 'PAGE_VIEW',
            category: 'navigation',
            action: 'view',
            outcome: 'success',
            statusCode: 200,
            locale: page.localeCode,
            durationMs: Date.now() - pageViewStartedAt,
            target: `page:${page.id || page.path}`,
            details: {
              path: page.path,
              pageTitle: page.title || '',
              isHome: page.path === 'home',
              isDraftPreview: isSynthesizedDraft,
              isLegacy: false,
              tags: Array.isArray(page.tags) ? page.tags : []
            }
          })
          res.set('Cache-Control', 'no-cache, no-store, must-revalidate')
          res.render('page', {
            page: safePage,
            sidebar,
            injectCode,
            comments: commentTmpl,
            effectivePermissions,
            pageFilename,
            existingAncestors
          })
        }
      } else if (pageArgs.path === 'home') {
        logUserActivity({
          req,
          event: 'PAGE_VIEW',
          category: 'navigation',
          action: 'view',
          outcome: 'success',
          statusCode: 200,
          locale: pageArgs.locale,
          durationMs: Date.now() - pageViewStartedAt,
          target: 'page:home',
          details: {
            path: 'home',
            pageTitle: 'Welcome',
            isHome: true
          }
        })
        _.set(res.locals, 'pageMeta.title', 'Welcome')
        res.render('welcome', { locale: pageArgs.locale })
      } else {
        logUserActivity({
          req,
          event: 'PAGE_NOT_FOUND',
          category: 'navigation',
          action: 'view',
          outcome: 'blocked',
          statusCode: 404,
          locale: pageArgs.locale,
          durationMs: Date.now() - pageViewStartedAt,
          target: `page:${pageArgs.path}`,
          details: {
            path: pageArgs.path,
            canCreate: Boolean(canWriteDraft && Boolean(pageArgs.path) && !pageHelper.isReservedPath(pageArgs.path))
          }
        })
        _.set(res.locals, 'pageMeta.title', 'Page Not Found')
        if (canWriteDraft && Boolean(pageArgs.path) && !pageHelper.isReservedPath(pageArgs.path)) {
          res.status(404).render('new', { path: pageArgs.path, locale: pageArgs.locale })
        } else {
          res.status(404).render('notfound', { action: 'view' })
        }
      }
    } catch (err) {
      next(err)
    }
  } else {
    if (!WIKI.auth.checkAccess(req.user, ['read:assets'], pageArgs)) {
      return res.sendStatus(403)
    }

    await WIKI.models.assets.getAsset(pageArgs.path, res)
  }
})

module.exports = router
