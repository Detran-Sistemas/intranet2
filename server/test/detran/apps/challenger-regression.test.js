const Knex = require('knex')
const { Model } = require('objection')
const coreAuth = require('../../../core/auth')
const DetranApp = require('../../../models/detranApp')
const DetranPortalSettings = require('../../../models/detranPortalSettings')
const appsMigration = require('../../../detran/migrations/20261214000000_create_detran_apps_and_portal_tables')
const comingSoonMigration = require('../../../detran/migrations/20261216100000_add_coming_soon_to_detran_apps')
const appsCatalog = require('../../../detran/apps/catalog')
const appsService = require('../../../detran/apps/service')
const appsRouter = require('../../../detran/apps/router')
const portalRouter = require('../../../detran/apps/portal-router')
const pageResolvers = require('../../../graph/resolvers/page')
const { canViewAuthors } = require('../../../detran/author-visibility')
const {
  buildKnowledgeAreas,
  resolveSidebarTarget
} = require('../../../../client/helpers/detran-portal')

jest.setTimeout(20000)

function findRouteHandlers(router, method, routePath) {
  const layer = router.stack.find(
    l => l.route && l.route.path === routePath && l.route.methods && l.route.methods[method.toLowerCase()]
  )
  if (!layer) return null
  return layer.route.stack[layer.route.stack.length - 1].handle
}

function createMockReq({ query = {}, params = {}, body = {}, user = null, headers = {} } = {}) {
  return {
    query,
    params,
    body,
    user,
    headers,
    ip: '127.0.0.1',
    get: jest.fn(h => headers[String(h).toLowerCase()] || '')
  }
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(payload) {
      this.body = payload
      return this
    }
  }
}

describe('Gate 2 Empirical Challenger Regression Probes (M1/M2/M3)', () => {
  let knex
  let originalWiki

  const getAppsHandler = findRouteHandlers(appsRouter, 'get', '/')
  const postAppsHandler = findRouteHandlers(appsRouter, 'post', '/')
  const patchAppHandler = findRouteHandlers(appsRouter, 'patch', '/:id')
  const putAppHandler = findRouteHandlers(appsRouter, 'put', '/:id')
  const deleteAppHandler = findRouteHandlers(appsRouter, 'delete', '/:id')
  const putReorderHandler = findRouteHandlers(appsRouter, 'put', '/reorder')
  const getPortalHandler = findRouteHandlers(portalRouter, 'get', '/')
  const putPortalHandler = findRouteHandlers(portalRouter, 'put', '/')

  const adminUser = {
    id: 100,
    email: 'admin@detran.mg.gov.br',
    name: 'Admin Sistema',
    permissions: ['manage:system'],
    groups: [1]
  }
  const readerUser = {
    id: 101,
    email: 'leitor@detran.mg.gov.br',
    name: 'Leitor Comum',
    permissions: ['read:pages'],
    groups: [20]
  }
  const guestUser = {
    id: 2,
    email: 'guest@example.com',
    name: 'Guest',
    permissions: ['read:pages'],
    groups: [2]
  }

  beforeAll(async () => {
    knex = Knex({
      client: 'sqlite3',
      useNullAsDefault: true,
      connection: { filename: ':memory:' }
    })
    Model.knex(knex)
    await appsMigration.up(knex)
    await comingSoonMigration.up(knex)

    await knex.schema.createTable('users', table => {
      table.increments('id').primary()
      table.string('name')
      table.string('email')
      table.string('jobTitle')
    })
    await knex('users').insert([
      { id: 100, name: 'Admin Sistema', email: 'admin@detran.mg.gov.br', jobTitle: 'Administrador' },
      { id: 101, name: 'Leitor Comum', email: 'leitor@detran.mg.gov.br', jobTitle: 'Analista' }
    ])

    originalWiki = global.WIKI
  })

  beforeEach(async () => {
    await knex('detranApps').del()
    await knex('detranPortalSettings').del()
    appsCatalog.setDbApps(null)

    global.WIKI = {
      config: {
        lang: { code: 'pt-br' },
        internalApps: [
          {
            id: 'sei',
            nome: 'SEI Minas',
            url: 'https://sei.mg.gov.br/sso',
            authType: 'sso',
            allowedGroups: []
          },
          {
            id: 'ti-tool',
            nome: 'Ferramenta TI',
            url: 'https://ti.detran.mg.gov.br',
            authType: 'direct',
            allowedGroups: ['TI'],
            isActive: true
          }
        ]
      },
      models: {
        users: {
          query() {
            const qb = knex('users')
            qb.findById = id => knex('users').where({ id }).first()
            return qb
          }
        }
      },
      auth: {
        groups: {
          1: { id: 1, name: 'Administrators', permissions: ['manage:system'], pageRules: [] },
          2: { id: 2, name: 'Guests', permissions: ['read:pages'], pageRules: [] },
          20: { id: 20, name: 'Servidores', permissions: ['read:pages'], pageRules: [] }
        },
        checkAccess: coreAuth.checkAccess.bind(coreAuth),
        _applyPageRuleSpecificity: coreAuth._applyPageRuleSpecificity.bind(coreAuth)
      }
    }
  })

  afterAll(async () => {
    global.WIKI = originalWiki
    appsCatalog.setDbApps(null)
    if (knex) await knex.destroy()
  })

  describe('1. URL & Open-Redirect / XSS Bypass Probes', () => {
    test('rejects protocol-relative, backslash, and dangerous scheme URLs in validateAndSanitizeAppInput', () => {
      const dangerousUrls = [
        '///evil.com',
        '/\\evil.com',
        'javascript:alert(1)',
        '  javascript:alert(1)',
        'java\tscript:alert(1)',
        '\x01javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox(1)',
        'https://evil.com\r\nSet-Cookie: a=b'
      ]
      for (const url of dangerousUrls) {
        expect(() => appsService.validateAndSanitizeAppInput({ nome: 'Teste App', url })).toThrow()
      }
    })

    test('BUG-1: rejects tab-obfuscated protocol-relative open redirect "/\\t/evil.com" in validateAndSanitizeAppInput', () => {
      // Browser WHATWG URL parser strips ASCII tab (\t), resolving "/\t/evil.com" to "https://evil.com/"
      expect(() =>
        appsService.validateAndSanitizeAppInput({ nome: 'Teste Tab Redirect', url: '/\t/evil.com' })
      ).toThrow()
    })

    test('BUG-2a: buildSsoUrl places login_hint in query string BEFORE #fragment (not inside fragment)', () => {
      const appNoQueryWithFrag = {
        id: 'spa',
        url: 'https://app.detran.mg.gov.br/sso#dashboard',
        authType: 'sso'
      }
      const res1 = appsCatalog.buildSsoUrl(appNoQueryWithFrag, { email: 'user@detran.mg.gov.br' })
      expect(res1).toBe('https://app.detran.mg.gov.br/sso?login_hint=user%40detran.mg.gov.br#dashboard')

      const appQueryWithFrag = {
        id: 'spa2',
        url: 'https://app.detran.mg.gov.br/sso?tenant=1#dashboard',
        authType: 'sso'
      }
      const res2 = appsCatalog.buildSsoUrl(appQueryWithFrag, { email: 'user@detran.mg.gov.br' })
      expect(res2).toBe('https://app.detran.mg.gov.br/sso?tenant=1&login_hint=user%40detran.mg.gov.br#dashboard')
    })

    test('BUG-2b: buildSsoUrl sanitizes unsafe URLs (///evil.com, /\\evil.com, javascript:) even if called directly', () => {
      const user = { email: 'user@detran.mg.gov.br' }
      expect(appsCatalog.buildSsoUrl({ url: '///evil.com', authType: 'sso' }, user)).toBe('/')
      expect(appsCatalog.buildSsoUrl({ url: '/\\evil.com', authType: 'sso' }, user)).toBe('/')
      expect(appsCatalog.buildSsoUrl({ url: 'javascript:alert(1)', authType: 'sso' }, user)).toBe('/')
      expect(appsCatalog.buildSsoUrl({ url: 'javascript:alert(1)', authType: 'direct' }, user)).toBe('/')
    })

    test('direct authType preserves valid URL without injecting login_hint', () => {
      const url = 'https://app.detran.mg.gov.br/home?tab=1'
      expect(appsCatalog.buildSsoUrl({ url, authType: 'direct' }, { email: 'user@detran.mg.gov.br' })).toBe(url)
    })
  })

  describe('2. RBAC & Auth Boundary Probes', () => {
    test('rejects null user and Guest (id: 2) on all /api/detran/apps and /api/detran/portal routes with 401', async () => {
      for (const badUser of [null, guestUser]) {
        const resGet = createMockRes()
        await getAppsHandler(createMockReq({ query: { includeInactive: '1' }, user: badUser }), resGet)
        expect(resGet.statusCode).toBe(401)

        const resPortal = createMockRes()
        await getPortalHandler(createMockReq({ user: badUser }), resPortal)
        expect(resPortal.statusCode).toBe(401)

        const resPost = createMockRes()
        await postAppsHandler(createMockReq({ body: { nome: 'X', url: 'https://x.com' }, user: badUser }), resPost)
        expect(resPost.statusCode).toBe(401)
      }
    })

    test('BUG-4: rejects malformed user objects lacking valid positive numeric id (e.g. {} or { id: "NaN" }) with 401/403', async () => {
      const resGetEmpty = createMockRes()
      await getAppsHandler(createMockReq({ user: {} }), resGetEmpty)
      expect(resGetEmpty.statusCode).toBe(401)

      const resPortalEmpty = createMockRes()
      await getPortalHandler(createMockReq({ user: {} }), resPortalEmpty)
      expect(resPortalEmpty.statusCode).toBe(401)

      const resSpoofAdmin = createMockRes()
      await postAppsHandler(
        createMockReq({ body: { nome: 'Bypass', url: 'https://evil.com' }, user: { id: 'not-a-number', permissions: ['manage:system'] } }),
        resSpoofAdmin
      )
      expect([401, 403]).toContain(resSpoofAdmin.statusCode)
    })

    test('non-admin with read:pages only cannot use ?includeInactive=1 or mutate catalog (403)', async () => {
      await appsService.initCatalog()
      await DetranApp.query().insert({
        slug: 'inativo',
        nome: 'Sistema Inativo',
        url: 'https://inativo.detran.mg.gov.br',
        isActive: false,
        sortOrder: 99
      })

      const resGet = createMockRes()
      await getAppsHandler(createMockReq({ query: { includeInactive: '1' }, user: readerUser }), resGet)
      expect(resGet.statusCode).toBe(200)
      expect(resGet.body.apps.map(a => a.slug)).toEqual(['sei'])

      for (const [handler, body] of [
        [postAppsHandler, { nome: 'Hack', url: 'https://hack.com' }],
        [putAppHandler, { nome: 'Hack' }],
        [patchAppHandler, { isActive: false }],
        [deleteAppHandler, {}],
        [putReorderHandler, { orderedIds: ['sei'] }],
        [putPortalHandler, { welcomeTitle: 'Hacked' }]
      ]) {
        const res = createMockRes()
        await handler(createMockReq({ params: { id: 'sei' }, body, user: readerUser }), res)
        expect(res.statusCode).toBe(403)
      }
    })

    test('admin receives inactive and group-restricted apps only when ?includeInactive=1', async () => {
      await appsService.initCatalog()
      await DetranApp.query().insert({
        slug: 'inativo',
        nome: 'Sistema Inativo',
        url: 'https://inativo.detran.mg.gov.br',
        isActive: false,
        sortOrder: 99
      })

      const resAdminInactive = createMockRes()
      await getAppsHandler(createMockReq({ query: { includeInactive: '1' }, user: adminUser }), resAdminInactive)
      expect(resAdminInactive.statusCode).toBe(200)
      expect(resAdminInactive.body.apps.map(a => a.slug)).toEqual(['sei', 'ti-tool', 'inativo'])
    })

    test('when admin deletes ALL apps (appsSeeded: true, count: 0), catalog stays [] and never falls back to DEFAULT_APPS', async () => {
      await appsService.initCatalog()
      const allRows = await DetranApp.query()
      expect(allRows.length).toBe(2)

      for (const row of allRows) {
        const resDel = createMockRes()
        await deleteAppHandler(createMockReq({ params: { id: String(row.id) }, user: adminUser }), resDel)
        expect(resDel.statusCode).toBe(200)
      }

      const settings = await DetranPortalSettings.query().where('key', 'home').first()
      expect(settings.appsSeeded).toBe(true)
      expect(await DetranApp.query().resultSize()).toBe(0)

      // Cold-start simulation (clear in-memory cache and re-initialize)
      appsCatalog.setDbApps(null)
      await appsCatalog.ensureInitialized()
      expect(appsCatalog.getCatalog()).toEqual([])
      expect(appsCatalog.listUserApps(adminUser)).toEqual([])

      const resGet = createMockRes()
      await getAppsHandler(createMockReq({ user: adminUser }), resGet)
      expect(resGet.statusCode).toBe(200)
      expect(resGet.body.apps).toEqual([])
    })
  })

  describe('3. Seed, Partial PATCH & Reorder Edge Cases', () => {
    test('deduplicates duplicate slugs in WIKI.config.internalApps during seed', async () => {
      global.WIKI.config.internalApps = [
        { id: 'portal-rh', nome: 'Portal RH 1', url: 'https://rh1.detran.mg.gov.br' },
        { id: 'PORTAL-RH', nome: 'Portal RH Duplicado', url: 'https://rh2.detran.mg.gov.br' },
        { id: 'Portal RH!', nome: 'Portal RH Slugify Colisão', url: 'https://rh3.detran.mg.gov.br' },
        { id: 'invalid-first', nome: 'Inválida', url: 'javascript:alert(1)' },
        { id: 'invalid-first', nome: 'Recuperada Válida', url: 'https://valid.detran.mg.gov.br' }
      ]

      const rows = await appsService.initCatalog()
      expect(rows.map(r => r.slug)).toEqual(['portal-rh', 'invalid-first'])
      expect(rows[0].nome).toBe('Portal RH 1')
      expect(rows[1].nome).toBe('Recuperada Válida')
    })

    test('partial PATCH updates ({ isActive: false } or { nome: "X" } without url) preserve other fields', async () => {
      await appsService.initCatalog()

      const resPatchActive = createMockRes()
      await patchAppHandler(
        createMockReq({ params: { id: 'ti-tool' }, body: { isActive: false }, user: adminUser }),
        resPatchActive
      )
      expect(resPatchActive.statusCode).toBe(200)
      expect(resPatchActive.body.app.isActive).toBe(false)
      expect(resPatchActive.body.app.nome).toBe('Ferramenta TI')
      expect(resPatchActive.body.app.url).toBe('https://ti.detran.mg.gov.br')
      expect(resPatchActive.body.app.authType).toBe('direct')
      expect(resPatchActive.body.app.allowedGroups).toEqual(['TI'])

      const resPatchName = createMockRes()
      await patchAppHandler(
        createMockReq({ params: { id: 'ti-tool' }, body: { nome: 'Novo Nome TI' }, user: adminUser }),
        resPatchName
      )
      expect(resPatchName.statusCode).toBe(200)
      expect(resPatchName.body.app.nome).toBe('Novo Nome TI')
      expect(resPatchName.body.app.isActive).toBe(false)
      expect(resPatchName.body.app.url).toBe('https://ti.detran.mg.gov.br')
    })

    test('reorder rejects unknown, empty, and duplicate IDs (including id+slug alias) and appends omitted apps on partial reorder', async () => {
      await appsService.initCatalog()
      await DetranApp.query().insert({
        slug: 'extra-app',
        nome: 'Extra',
        url: 'https://extra.detran.mg.gov.br',
        sortOrder: 30
      })

      const resEmpty = createMockRes()
      await putReorderHandler(createMockReq({ body: { orderedIds: [] }, user: adminUser }), resEmpty)
      expect(resEmpty.statusCode).toBe(400)

      const resUnknown = createMockRes()
      await putReorderHandler(createMockReq({ body: { orderedIds: ['sei', 'nao-existe'] }, user: adminUser }), resUnknown)
      expect(resUnknown.statusCode).toBe(400)

      const seiRow = await DetranApp.query().where('slug', 'sei').first()
      const resDupAlias = createMockRes()
      await putReorderHandler(createMockReq({ body: { orderedIds: [seiRow.id, 'sei'] }, user: adminUser }), resDupAlias)
      expect(resDupAlias.statusCode).toBe(400)

      // Partial reorder: put 'extra-app' first; 'sei' and 'ti-tool' must follow in prior relative order
      const resPartial = createMockRes()
      await putReorderHandler(createMockReq({ body: { orderedIds: ['extra-app'] }, user: adminUser }), resPartial)
      expect(resPartial.statusCode).toBe(200)
      expect(resPartial.body.apps.map(a => a.slug)).toEqual(['extra-app', 'sei', 'ti-tool'])
      expect(resPartial.body.apps.map(a => a.sortOrder)).toEqual([0, 10, 20])
    })
  })

  describe('4. GraphQL pages.list Author Redaction & TAG Rules', () => {
    function buildMockPagesQuery(mockRows) {
      const chain = {
        column: () => chain,
        withGraphJoined: () => chain,
        modifyGraph: () => chain,
        modify: () => Promise.resolve(mockRows)
      }
      return chain
    }

    test('pages.list redacts authorId/authorName for unauthorized readers on published and unpublished pages and honors TAG DENY', async () => {
      global.WIKI.auth.groups[30] = {
        id: 30,
        name: 'ReadersWithTagDeny',
        permissions: ['read:pages'],
        pageRules: [
          { id: 'allow-all', deny: false, match: 'START', roles: ['read:pages'], path: '', locales: [] },
          { id: 'deny-secret-tag', deny: true, match: 'TAG', roles: ['read:pages'], path: 'sigilo', locales: [] }
        ]
      }
      const taggedReader = { id: 201, permissions: ['read:pages'], groups: [30] }

      global.WIKI.models.pages = {
        query: () => buildMockPagesQuery([
          {
            id: 1,
            path: 'publico/manual',
            locale: 'pt-br',
            title: 'Manual Público',
            isPublished: true,
            authorId: 77,
            author: { id: 77, name: 'Autor Secreto' },
            tags: [{ tag: 'manual' }]
          },
          {
            id: 2,
            path: 'publico/rascunho',
            locale: 'pt-br',
            title: 'Não Publicado',
            isPublished: false,
            authorId: 88,
            author: { id: 88, name: 'Outro Autor' },
            tags: []
          },
          {
            id: 3,
            path: 'publico/restrito',
            locale: 'pt-br',
            title: 'Restrito por Tag',
            isPublished: true,
            authorId: 99,
            author: { id: 99, name: 'Autor Sigilo' },
            tags: [{ tag: 'sigilo' }]
          }
        ])
      }

      const result = await pageResolvers.PageQuery.list({}, {}, { req: { user: taggedReader } })
      expect(result.map(p => p.id)).toEqual([1, 2])
      expect(result[0].authorId).toBe(0)
      expect(result[0].authorName).toBe('')
      expect(result[1].authorId).toBe(0)
      expect(result[1].authorName).toBe('')
    })

    test('BUG-3: pages.list / canViewAuthors MUST redact author metadata when user only has read:pages (not review:pages) on a page without matching TAG rule', async () => {
      // User has global review:pages, but pageRules only grant review:pages on TAG 'revisavel'
      // and only read:pages on all other pages.
      global.WIKI.auth.groups[31] = {
        id: 31,
        name: 'TagScopedReviewer',
        permissions: ['read:pages', 'review:pages'],
        pageRules: [
          { id: 'allow-read', deny: false, match: 'START', roles: ['read:pages'], path: '', locales: [] },
          { id: 'allow-review-tag', deny: false, match: 'TAG', roles: ['review:pages'], path: 'revisavel', locales: [] }
        ]
      }
      const scopedReviewer = { id: 202, permissions: ['read:pages', 'review:pages'], groups: [31] }

      global.WIKI.models.pages = {
        query: () => buildMockPagesQuery([
          {
            id: 10,
            path: 'rh/ferias',
            locale: 'pt-br',
            title: 'Férias RH',
            isPublished: true,
            authorId: 55,
            author: { id: 55, name: 'Autor Privado' },
            tags: [{ tag: 'rh' }]
          },
          {
            id: 11,
            path: 'normativos/revisao',
            locale: 'pt-br',
            title: 'Normativo Revisável',
            isPublished: true,
            authorId: 66,
            author: { id: 66, name: 'Autor Revisável' },
            tags: [{ tag: 'revisavel' }]
          }
        ])
      }

      expect(canViewAuthors(scopedReviewer, { path: 'rh/ferias', locale: 'pt-br', tags: [{ tag: 'rh' }] })).toBe(false)
      expect(canViewAuthors(scopedReviewer, { path: 'normativos/revisao', locale: 'pt-br', tags: [{ tag: 'revisavel' }] })).toBe(true)

      const list = await pageResolvers.PageQuery.list({}, {}, { req: { user: scopedReviewer } })
      const rhPage = list.find(p => p.id === 10)
      const revPage = list.find(p => p.id === 11)
      expect(rhPage.authorId).toBe(0)
      expect(rhPage.authorName).toBe('')
      expect(revPage.authorId).toBe(66)
      expect(revPage.authorName).toBe('Autor Revisável')
    })
  })

  describe('5. Frontend Helper Edge Cases (client/helpers/detran-portal.js)', () => {
    test('handles empty, null, headers-only, only-home, nested without y, and external link items safely', () => {
      expect(buildKnowledgeAreas([])).toEqual([])
      expect(buildKnowledgeAreas(null)).toEqual([])
      expect(buildKnowledgeAreas(undefined)).toEqual([])
      expect(buildKnowledgeAreas([null, undefined, 'invalid'])).toEqual([])

      expect(buildKnowledgeAreas([
        { k: 'header', l: 'SEÇÃO' },
        { k: 'header', l: 'Grupo Vazio', c: 'mdi-book' },
        { k: 'divider' }
      ])).toEqual([])

      expect(buildKnowledgeAreas([
        { k: 'link', y: 'home', l: 'Início', t: 'home' }
      ])).toEqual([])

      const areas = buildKnowledgeAreas([
        { k: 'header', l: 'Normativos', c: 'book' },
        { k: 'link', l: 'Sem Tipo Y', t: 'normativos/manual-1' },
        { k: 'link', y: 'external', l: 'Site Detran', t: 'https://www.detran.mg.gov.br' },
        { k: 'link', y: 'externalblank', l: 'Portal MG', t: 'https://www.mg.gov.br' },
        { k: 'link', l: 'Link Sem Target' }
      ], undefined, { locale: 'pt-br', locales: ['pt-br', 'en'] })

      expect(areas).toHaveLength(1)
      expect(areas[0].isGroup).toBe(true)
      expect(areas[0].items.map(i => ({ href: i.href, external: i.external, openInNewTab: i.openInNewTab }))).toEqual([
        { href: '/pt-br/normativos/manual-1', external: false, openInNewTab: false },
        { href: 'https://www.detran.mg.gov.br', external: true, openInNewTab: false },
        { href: 'https://www.mg.gov.br', external: true, openInNewTab: true },
        { href: '#', external: false, openInNewTab: false }
      ])
    })

    test('BUG-5: buildKnowledgeAreas does not crash when header item.l is non-string (e.g. number)', () => {
      expect(() =>
        buildKnowledgeAreas([
          { k: 'header', l: 123 },
          { k: 'link', l: 'Item', t: 'doc' }
        ])
      ).not.toThrow()
    })

    test('resolveSidebarTarget blocks javascript: scheme on external items', () => {
      expect(resolveSidebarTarget({ k: 'link', y: 'external', t: 'javascript:alert(1)' })).toBe('#')
    })
  })
})
