const { EventEmitter } = require('events')
const express = require('express')
const Knex = require('knex')
const { Model } = require('objection')
const migration = require('../../../detran/migrations/20261214000000_create_detran_apps_and_portal_tables')
const homeLayoutMigration = require('../../../detran/migrations/20261215120000_add_home_layout_to_detran_portal_settings')
const comingSoonMigration = require('../../../detran/migrations/20261216100000_add_coming_soon_to_detran_apps')
const DetranApp = require('../../../models/detranApp')
const DetranPortalSettings = require('../../../models/detranPortalSettings')
const appsCatalog = require('../../../detran/apps/catalog')
const appsService = require('../../../detran/apps/service')
const appsRouter = require('../../../detran/apps/router')
const portalRouter = require('../../../detran/apps/portal-router')

jest.setTimeout(20000)

function createTestApp (getUser) {
  const app = express()
  app.use(express.json())
  app.use((req, res, next) => {
    req.user = typeof getUser === 'function' ? getUser(req) : null
    next()
  })
  app.use('/api/detran/apps', appsRouter)
  app.use('/api/detran/portal', portalRouter)
  return app
}

function dispatchRequest (app, { method = 'GET', url = '/', body = undefined, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter()
    req.method = method.toUpperCase()
    req.url = url
    req.originalUrl = url
    req.headers = {
      'content-type': 'application/json',
      ...headers
    }
    req.socket = { remoteAddress: '127.0.0.1' }
    req.connection = req.socket
    if (body !== undefined) {
      req.body = body
      req._body = true
    }

    const res = new EventEmitter()
    res.statusCode = 200
    res.locals = {}
    const responseHeaders = {}
    const chunks = []

    res.setHeader = (name, value) => {
      responseHeaders[String(name).toLowerCase()] = value
    }
    res.getHeader = name => responseHeaders[String(name).toLowerCase()]
    res.removeHeader = name => {
      delete responseHeaders[String(name).toLowerCase()]
    }
    res.writeHead = (code, hdrs) => {
      res.statusCode = code
      if (hdrs && typeof hdrs === 'object') {
        Object.entries(hdrs).forEach(([k, v]) => res.setHeader(k, v))
      }
      return res
    }
    res.write = chunk => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      return true
    }
    res.end = chunk => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      const rawText = Buffer.concat(chunks).toString('utf8')
      let parsedBody = rawText
      try {
        parsedBody = rawText ? JSON.parse(rawText) : null
      } catch (err) {
        // Keep rawText if non-JSON
      }
      res.emit('finish')
      resolve({
        status: res.statusCode,
        headers: responseHeaders,
        body: parsedBody
      })
    }

    app(req, res, err => {
      if (err) return reject(err)
      return resolve({
        status: res.statusCode || 404,
        headers: responseHeaders,
        body: null
      })
    })
  })
}

describe('Detran Apps & Portal Persistence, Seeding, Catalog & REST APIs (M4)', () => {
  let knex
  let originalWiki
  let consoleLogSpy

  const userStandard = {
    id: 10,
    name: 'Servidor Padrão',
    email: 'servidor@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [3]
  }

  const userTIObjectGroup = {
    id: 11,
    name: 'Analista TI Obj',
    email: 'ti.obj@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [{ name: 'TI' }]
  }

  const userTIStringGroup = {
    id: 12,
    name: 'Analista TI Str',
    email: 'ti.str@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: ['TI']
  }

  const userTINumericGroup = {
    id: 13,
    name: 'Analista TI JWT',
    email: 'ti.jwt@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [4]
  }

  const userAdmin = {
    id: 20,
    name: 'Administrador Sistema',
    email: 'admin@detran.mg.gov.br',
    permissions: ['read:pages', 'manage:system'],
    groups: [1]
  }

  const userGuest = {
    id: 2,
    name: 'Guest',
    email: 'guest@example.com',
    permissions: ['read:pages'],
    groups: [2]
  }

  beforeAll(async () => {
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    knex = Knex({
      client: 'sqlite3',
      useNullAsDefault: true,
      connection: { filename: ':memory:' }
    })
    Model.knex(knex)

    await knex.schema.createTable('users', table => {
      table.increments('id').primary()
      table.string('name').notNullable()
      table.string('email').notNullable()
      table.string('jobTitle').nullable()
    })

    await knex('users').insert([
      { id: userStandard.id, name: userStandard.name, email: userStandard.email, jobTitle: 'Agente de Trânsito' },
      { id: userTIObjectGroup.id, name: userTIObjectGroup.name, email: userTIObjectGroup.email, jobTitle: 'Analista de Sistemas' },
      { id: userAdmin.id, name: userAdmin.name, email: userAdmin.email, jobTitle: 'Gestor de TI' }
    ])

    originalWiki = global.WIKI
  })

  afterAll(async () => {
    appsCatalog.setDbApps(null)
    global.WIKI = originalWiki
    if (consoleLogSpy) consoleLogSpy.mockRestore()
    if (knex) await knex.destroy()
  })

  beforeEach(async () => {
    appsCatalog.setDbApps(null)
    await migration.down(knex)
    await migration.up(knex)
    await homeLayoutMigration.up(knex)
    await comingSoonMigration.up(knex)

    global.WIKI = {
      config: {
        internalApps: [
          {
            id: 'servicedesk',
            nome: 'Service Desk',
            descricao: 'Central de Chamados',
            icone: 'mdi-headset',
            ssoStartUrl: 'https://desk.detran.mg.gov.br/sso',
            allowedGroups: []
          },
          {
            id: 'painel-ti',
            nome: 'Painel TI',
            descricao: 'Monitoramento Interno',
            icone: 'mdi-monitor-dashboard',
            url: 'https://ti.detran.mg.gov.br/portal',
            authType: 'direct',
            openInNewTab: true,
            allowedGroups: ['TI']
          }
        ]
      },
      auth: {
        groups: {
          1: { id: 1, name: 'Administrators', permissions: ['manage:system'] },
          2: { id: 2, name: 'Guests', permissions: ['read:pages'] },
          3: { id: 3, name: 'Colaboradores', permissions: ['read:pages'] },
          4: { id: 4, name: 'TI', permissions: ['read:pages'] }
        }
      },
      models: {
        users: {
          query () {
            const qb = knex('users')
            const origSelect = qb.select.bind(qb)
            qb.select = (...cols) => {
              const selected = origSelect(...cols)
              selected.findById = id => selected.where({ id }).first()
              return selected
            }
            qb.findById = id => knex('users').where({ id }).first()
            return qb
          }
        }
      }
    }
  })

  describe('1. Knex Migration (up / down / idempotency)', () => {
    test('creates detranApps and detranPortalSettings, is idempotent on repeated up(), and drops cleanly on down()', async () => {
      expect(await knex.schema.hasTable('detranApps')).toBe(true)
      expect(await knex.schema.hasTable('detranPortalSettings')).toBe(true)

      // Calling up() a second time must be idempotent without errors
      await expect(migration.up(knex)).resolves.toBeUndefined()
      expect(await knex.schema.hasTable('detranApps')).toBe(true)
      expect(await knex.schema.hasTable('detranPortalSettings')).toBe(true)

      await migration.down(knex)
      expect(await knex.schema.hasTable('detranApps')).toBe(false)
      expect(await knex.schema.hasTable('detranPortalSettings')).toBe(false)

      // Restore tables for following tests
      await migration.up(knex)
      expect(await knex.schema.hasTable('detranApps')).toBe(true)
    })
  })

  describe('2. Objection Models (DetranApp & DetranPortalSettings)', () => {
    test('DetranApp normalizes slug, round-trips allowedGroups array, coerces booleans, and sets timestamps', async () => {
      const inserted = await DetranApp.query().insert({
        slug: '  Meu-Sistema  ',
        nome: 'Meu Sistema',
        url: 'https://sistema.detran.mg.gov.br',
        authType: 'direct',
        openInNewTab: false,
        allowedGroups: ['TI', { name: 'Diretoria' }, 'ti'],
        sortOrder: 5,
        isActive: true
      })

      expect(inserted.slug).toBe('meu-sistema')
      expect(inserted.createdAt).toBeTruthy()
      expect(inserted.updatedAt).toBeTruthy()

      const fetched = await DetranApp.query().findById(inserted.id)
      expect(Array.isArray(fetched.allowedGroups)).toBe(true)
      expect(fetched.allowedGroups).toEqual(['TI', 'Diretoria'])
      expect(fetched.openInNewTab).toBe(false)
      expect(fetched.isActive).toBe(true)

      const partialSlugOnly = await DetranApp.query().select('id', 'slug').findById(inserted.id)
      expect(partialSlugOnly.slug).toBe('meu-sistema')
      expect(partialSlugOnly.isActive).toBeUndefined()

      await new Promise(resolve => setTimeout(resolve, 10))
      const patched = await DetranApp.query().patchAndFetchById(inserted.id, {
        isActive: false,
        allowedGroups: ['RH', 'Financeiro']
      })
      expect(patched.isActive).toBe(false)
      expect(patched.allowedGroups).toEqual(['RH', 'Financeiro'])
      expect(patched.updatedAt >= inserted.updatedAt).toBe(true)
    })

    test('DetranPortalSettings coerces appsSeeded boolean and manages timestamps', async () => {
      const row = await DetranPortalSettings.query().insert({
        key: 'home',
        welcomeTitle: 'Portal Oficial',
        welcomeSubtitle: 'Bem-vindo',
        appsSeeded: false,
        updatedBy: userAdmin.id
      })

      expect(row.appsSeeded).toBe(false)
      expect(row.createdAt).toBeTruthy()

      const fetched = await DetranPortalSettings.query().where('key', 'home').first()
      expect(fetched.appsSeeded).toBe(false)

      const updated = await DetranPortalSettings.query().patchAndFetchById(row.id, { appsSeeded: true })
      expect(updated.appsSeeded).toBe(true)
    })
  })

  describe('3. Idempotent & Concurrent ensureSeeded()', () => {
    test('seeds from WIKI.config.internalApps once and does NOT re-seed after admin deletes all apps', async () => {
      const settingsAfterSeed = await appsService.ensureSeeded()
      expect(settingsAfterSeed.appsSeeded).toBe(true)

      const seededRows = await DetranApp.query().orderBy('sortOrder', 'asc')
      expect(seededRows.map(r => r.slug)).toEqual(['servicedesk', 'painel-ti'])

      // Admin deletes all applications intentionally
      await DetranApp.query().delete()
      expect(Number(await DetranApp.query().resultSize())).toBe(0)

      // Subsequent ensureSeeded() calls MUST NOT re-seed
      const settingsSecond = await appsService.ensureSeeded()
      expect(settingsSecond.appsSeeded).toBe(true)
      expect(Number(await DetranApp.query().resultSize())).toBe(0)
    })

    test('concurrent ensureSeeded() calls do not duplicate rows', async () => {
      await Promise.all([
        appsService.ensureSeeded(),
        appsService.ensureSeeded(),
        appsService.ensureSeeded()
      ])

      const rows = await DetranApp.query()
      expect(rows).toHaveLength(2)
      expect(rows.map(r => r.slug).sort()).toEqual(['painel-ti', 'servicedesk'])
    })
  })

  describe('4. REST APIs (/api/detran/apps & /api/detran/portal)', () => {
    test('returns 401 for unauthenticated and Guest (id: 2) on both routers', async () => {
      let currentUser = null
      const app = createTestApp(() => currentUser)

      for (const actor of [null, userGuest]) {
        currentUser = actor
        const appsRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/apps' })
        expect(appsRes.status).toBe(401)
        expect(appsRes.body.ok).toBe(false)

        const portalRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/portal' })
        expect(portalRes.status).toBe(401)
        expect(portalRes.body.ok).toBe(false)
      }
    })

    test('GET /api/detran/apps filters inactive, matches numeric/string/object groups, and distinguishes sso vs direct URLs', async () => {
      let currentUser = userAdmin
      const app = createTestApp(() => currentUser)

      // Seed initial apps and add an inactive app
      await appsService.ensureSeeded()
      await DetranApp.query().insert({
        slug: 'sistema-inativo',
        nome: 'Sistema Inativo',
        url: 'https://inativo.detran.mg.gov.br',
        authType: 'sso',
        isActive: false,
        allowedGroups: [],
        sortOrder: 30
      })

      // Standard user (group 3 = Colaboradores): sees only active public 'servicedesk' with login_hint
      currentUser = userStandard
      const stdRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/apps' })
      expect(stdRes.status).toBe(200)
      expect(stdRes.body.ok).toBe(true)
      expect(stdRes.body.apps.map(a => a.slug)).toEqual(['servicedesk'])
      expect(stdRes.body.apps[0].resolvedSsoUrl).toBe(
        'https://desk.detran.mg.gov.br/sso?login_hint=servidor%40detran.mg.gov.br'
      )

      // Even if standard user passes ?includeInactive=1, inactive apps remain hidden
      const stdIncRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/apps?includeInactive=1' })
      expect(stdIncRes.status).toBe(200)
      expect(stdIncRes.body.apps.map(a => a.slug)).toEqual(['servicedesk'])

      // TI users via numeric ID [4], string ['TI'], and object [{ name: 'TI' }] all see 'painel-ti' (direct URL without login_hint)
      for (const tiActor of [userTINumericGroup, userTIStringGroup, userTIObjectGroup]) {
        currentUser = tiActor
        const tiRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/apps' })
        expect(tiRes.status).toBe(200)
        expect(tiRes.body.apps.map(a => a.slug)).toEqual(['servicedesk', 'painel-ti'])
        const directApp = tiRes.body.apps.find(a => a.slug === 'painel-ti')
        expect(directApp.authType).toBe('direct')
        expect(directApp.resolvedSsoUrl).toBe('https://ti.detran.mg.gov.br/portal')
        expect(directApp.resolvedSsoUrl).not.toContain('login_hint')
      }

      // Admin with ?includeInactive=1 sees all apps including inactive
      currentUser = userAdmin
      const adminIncRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/apps?includeInactive=1' })
      expect(adminIncRes.status).toBe(200)
      expect(adminIncRes.body.apps.map(a => a.slug)).toEqual(['servicedesk', 'painel-ti', 'sistema-inativo'])
    })

    test('enforces manage:system (403 for non-admin, 200/201 for admin) on write/reorder/portal endpoints', async () => {
      let currentUser = userStandard
      const app = createTestApp(() => currentUser)
      await appsService.ensureSeeded()

      const forbiddenCalls = [
        { method: 'POST', url: '/api/detran/apps', body: { nome: 'Novo', url: 'https://novo.detran.mg.gov.br' } },
        { method: 'PUT', url: '/api/detran/apps/servicedesk', body: { nome: 'X', url: 'https://x.detran.mg.gov.br' } },
        { method: 'PATCH', url: '/api/detran/apps/servicedesk', body: { isActive: false } },
        { method: 'DELETE', url: '/api/detran/apps/servicedesk' },
        { method: 'PUT', url: '/api/detran/apps/reorder', body: { orderedIds: ['painel-ti', 'servicedesk'] } },
        { method: 'PUT', url: '/api/detran/portal', body: { welcomeTitle: 'Hack' } },
        { method: 'PATCH', url: '/api/detran/portal', body: { welcomeSubtitle: 'Hack' } }
      ]

      for (const reqSpec of forbiddenCalls) {
        const res = await dispatchRequest(app, reqSpec)
        expect(res.status).toBe(403)
        expect(res.body.ok).toBe(false)
      }

      currentUser = userAdmin
      const createRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/api/detran/apps',
        body: {
          nome: 'Portal RH',
          slug: 'portal-rh',
          url: 'https://rh.detran.mg.gov.br',
          authType: 'direct',
          openInNewTab: true
        }
      })
      expect(createRes.status).toBe(201)
      expect(createRes.body.ok).toBe(true)
      expect(createRes.body.app.slug).toBe('portal-rh')

      const portalPutRes = await dispatchRequest(app, {
        method: 'PUT',
        url: '/api/detran/portal',
        body: {
          welcomeTitle: 'Novo Título Institucional',
          welcomeSubtitle: 'Subtítulo atualizado',
          homeLayout: ['apps_hub', 'capabilities', 'featured_slide'],
          homeCardSizes: {
            featured_slide: { span: 'lg', height: 'tall' },
            birthdays: { span: 'sm', height: 'compact' }
          }
        }
      })
      expect(portalPutRes.status).toBe(200)
      expect(portalPutRes.body.portal.welcomeTitle).toBe('Novo Título Institucional')
      expect(portalPutRes.body.portal.homeLayout[0]).toBe('apps_hub')
      expect(portalPutRes.body.portal.homeLayout[1]).toBe('capabilities')
      expect(portalPutRes.body.portal.homeCardSizes.featured_slide).toEqual({ span: 'lg', height: 'tall' })
      expect(portalPutRes.body.portal.homeCardSizes.birthdays).toEqual({ span: 'sm', height: 'compact' })
      expect(portalPutRes.body.portal.homeCardSizes.apps_hub).toEqual({ span: 'full', height: 'normal' })

      const portalGetRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/portal' })
      expect(portalGetRes.status).toBe(200)
      expect(portalGetRes.body.portal.welcomeTitle).toBe('Novo Título Institucional')
      expect(portalGetRes.body.portal.homeLayout[0]).toBe('apps_hub')
      expect(portalGetRes.body.portal.homeCardSizes.featured_slide).toEqual({ span: 'lg', height: 'tall' })
      expect(portalGetRes.body.portal.homeCardSizes.birthdays).toEqual({ span: 'sm', height: 'compact' })
      expect(portalGetRes.body.user.jobTitle).toBe('Gestor de TI')

      // Partial PATCH updating only homeCardSizes preserves homeLayout order
      const sizesOnlyPatch = await dispatchRequest(app, {
        method: 'PATCH',
        url: '/api/detran/portal',
        body: {
          homeCardSizes: {
            apps_hub: { span: 'md', height: 'compact' }
          }
        }
      })
      expect(sizesOnlyPatch.status).toBe(200)
      expect(sizesOnlyPatch.body.portal.homeLayout[0]).toBe('apps_hub')
      expect(sizesOnlyPatch.body.portal.homeCardSizes.apps_hub).toEqual({ span: 'md', height: 'compact' })
      expect(sizesOnlyPatch.body.portal.homeCardSizes.featured_slide).toEqual({ span: 'full', height: 'normal' })

      // Partial PATCH updating only homeLayout preserves existing homeCardSizes
      const orderOnlyPatch = await dispatchRequest(app, {
        method: 'PATCH',
        url: '/api/detran/portal',
        body: {
          homeLayout: ['birthdays', 'apps_hub']
        }
      })
      expect(orderOnlyPatch.status).toBe(200)
      expect(orderOnlyPatch.body.portal.homeLayout[0]).toBe('birthdays')
      expect(orderOnlyPatch.body.portal.homeCardSizes.apps_hub).toEqual({ span: 'md', height: 'compact' })

      // Invalid homeCardSizes returns 400
      const invalidSizesRes = await dispatchRequest(app, {
        method: 'PUT',
        url: '/api/detran/portal',
        body: { homeCardSizes: ['sm'] }
      })
      expect(invalidSizesRes.status).toBe(400)
      expect(invalidSizesRes.body.ok).toBe(false)

      // Legacy raw JSON array stored in DB remains backward compatible
      await DetranPortalSettings.query()
        .patch({ homeLayout: JSON.stringify(['recent_pages', 'featured_slide']) })
        .where('key', 'home')
      const legacyGetRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/portal' })
      expect(legacyGetRes.status).toBe(200)
      expect(legacyGetRes.body.portal.homeLayout[0]).toBe('recent_pages')
      expect(legacyGetRes.body.portal.homeCardSizes.recent_pages).toEqual({ span: 'full', height: 'normal' })
    })

    test('rejects dangerous URLs, returns 409 on duplicate slug, supports partial PATCH & reorder preservation', async () => {
      const app = createTestApp(() => userAdmin)
      await appsService.ensureSeeded()

      for (const badUrl of ['javascript:alert(1)', 'data:text/html,<script>alert(1)</script>', '//evil.com/phish']) {
        const res = await dispatchRequest(app, {
          method: 'POST',
          url: '/api/detran/apps',
          body: { nome: 'Maliciosa', slug: 'bad-url', url: badUrl }
        })
        expect(res.status).toBe(400)
        expect(res.body.ok).toBe(false)
      }

      // Duplicate slug returns 409
      const dupRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/api/detran/apps',
        body: { nome: 'Duplicada', slug: 'servicedesk', url: 'https://dup.detran.mg.gov.br' }
      })
      expect(dupRes.status).toBe(409)
      expect(dupRes.body.ok).toBe(false)

      // Add a 3rd app to test partial reorder preservation
      const thirdRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/api/detran/apps',
        body: { nome: 'BI Trânsito', slug: 'bi-transito', url: 'https://bi.detran.mg.gov.br', authType: 'sso' }
      })
      expect(thirdRes.status).toBe(201)

      // PATCH partial toggle isActive: false preserves nome/url and updates appsCatalog cache
      const patchRes = await dispatchRequest(app, {
        method: 'PATCH',
        url: '/api/detran/apps/painel-ti',
        body: { isActive: false }
      })
      expect(patchRes.status).toBe(200)
      expect(patchRes.body.app.isActive).toBe(false)
      expect(patchRes.body.app.nome).toBe('Painel TI')
      expect(patchRes.body.app.url).toBe('https://ti.detran.mg.gov.br/portal')
      expect(appsCatalog.getApp('painel-ti')).toBeNull()
      expect(appsCatalog.getApp('painel-ti', { includeInactive: true })).not.toBeNull()

      // Reorder omitting 'painel-ti': persists explicit sortOrder and preserves omitted app after ordered ones
      const reorderRes = await dispatchRequest(app, {
        method: 'PUT',
        url: '/api/detran/apps/reorder',
        body: { orderedIds: ['bi-transito', 'servicedesk'] }
      })
      expect(reorderRes.status).toBe(200)
      expect(reorderRes.body.apps.map(a => a.slug)).toEqual(['bi-transito', 'servicedesk', 'painel-ti'])
      expect(reorderRes.body.apps.map(a => a.sortOrder)).toEqual([0, 10, 20])

      // DELETE removes app cleanly
      const delRes = await dispatchRequest(app, {
        method: 'DELETE',
        url: '/api/detran/apps/bi-transito'
      })
      expect(delRes.status).toBe(200)
      expect(delRes.body.id).toBe('bi-transito')
      expect(appsCatalog.getApp('bi-transito')).toBeNull()
    })

    test('supports isComingSoon (Em breve) flag: optional URL, null resolvedSsoUrl, and PATCH toggle', async () => {
      const app = createTestApp(() => userAdmin)
      await appsService.ensureSeeded()

      const createSoonRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/api/detran/apps',
        body: {
          nome: 'Portal CNH Digital',
          slug: 'cnh-digital',
          descricao: 'Em desenvolvimento pela DTI',
          url: '',
          isActive: true,
          isComingSoon: true
        }
      })
      expect(createSoonRes.status).toBe(201)
      expect(createSoonRes.body.app.isComingSoon).toBe(true)
      expect(createSoonRes.body.app.url).toBe('/apps')
      expect(createSoonRes.body.app.resolvedSsoUrl).toBeNull()

      const listRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/apps' })
      expect(listRes.status).toBe(200)
      const listed = listRes.body.apps.find(a => a.slug === 'cnh-digital')
      expect(listed).toBeDefined()
      expect(listed.isComingSoon).toBe(true)
      expect(listed.resolvedSsoUrl).toBeNull()

      const toggleOffRes = await dispatchRequest(app, {
        method: 'PATCH',
        url: '/api/detran/apps/cnh-digital',
        body: { isComingSoon: false, url: 'https://cnh.detran.mg.gov.br' }
      })
      expect(toggleOffRes.status).toBe(200)
      expect(toggleOffRes.body.app.isComingSoon).toBe(false)
      expect(toggleOffRes.body.app.resolvedSsoUrl).toContain('https://cnh.detran.mg.gov.br')
    })
  })
})
