const Knex = require('knex')
const { Model } = require('objection')
const migrator = require('../../../detran/workflow/migrator')
const coreAuth = require('../../../core/auth')
const commonRouter = require('../../../controllers/common')
const pageResolvers = require('../../../graph/resolvers/page')
const workflowResolvers = require('../../../graph/resolvers/detran-workflow')
const DetranWfDraft = require('../../../models/detranWfDraft')

jest.setTimeout(20000)

function findGetHandler(router, routePath) {
  const layer = router.stack.find(
    l => l.route && l.route.path === routePath && l.route.methods && l.route.methods.get
  )
  if (!layer) return null
  const stack = layer.route.stack.map(s => s.handle)
  return stack[stack.length - 1]
}

function createMockReq({ reqPath = '/rascunhos/novo-1', query = {}, user = null } = {}) {
  return {
    path: reqPath,
    query,
    cookies: {},
    user,
    i18n: {
      changeLanguage: jest.fn(),
      dir: () => 'ltr'
    },
    get: jest.fn(() => '')
  }
}

function createMockRes() {
  return {
    locals: {},
    statusCode: 200,
    rendered: null,
    redirected: null,
    status(code) {
      this.statusCode = code
      return this
    },
    render(view, data) {
      this.rendered = { view, data }
      return this
    },
    redirect(url) {
      this.redirected = url
      return this
    },
    cookie: jest.fn(),
    set: jest.fn()
  }
}

describe('Area 1: Permissions, Draft Synthesis & PageQuery.single/singleByPath (TDD)', () => {
  let knex
  let originalWiki
  const wildcardHandler = findGetHandler(commonRouter, '/*')

  const draftWriterUser = {
    id: 11,
    name: 'Servidor Redator',
    email: 'redator@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts'],
    groups: [3]
  }
  const draftWriterAltEmail = {
    id: 12,
    name: 'Servidor Redator Alt',
    email: 'REDATOR@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts'],
    groups: [3]
  }
  const coEditorUser = {
    id: 13,
    name: 'Outro Editor',
    email: 'coeditor@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts'],
    groups: [3]
  }
  const reviewerUser = {
    id: 14,
    name: 'Revisor Técnico',
    email: 'revisor@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages'],
    groups: [4]
  }
  const approverUser = {
    id: 15,
    name: 'Aprovador',
    email: 'aprovador@detran.mg.gov.br',
    permissions: ['read:pages', 'approve:pages'],
    groups: [5]
  }
  const readerOnlyUser = {
    id: 16,
    name: 'Leitor Comum',
    email: 'leitor@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [6]
  }
  const pagesWriterUser = {
    id: 17,
    name: 'Editor Páginas',
    email: 'editor@detran.mg.gov.br',
    permissions: ['read:pages', 'write:pages'],
    groups: [7]
  }
  const guestUser = {
    id: 2,
    name: 'Guest',
    email: 'guest@example.com',
    permissions: ['read:pages', 'write:drafts'],
    groups: [2]
  }

  beforeAll(async () => {
    knex = Knex({
      client: 'sqlite3',
      useNullAsDefault: true,
      connection: { filename: ':memory:' },
      pool: {
        afterCreate: (conn, cb) => conn.run('PRAGMA foreign_keys = ON', cb)
      }
    })
    Model.knex(knex)

    await knex.schema.createTable('users', table => {
      table.increments('id').primary()
      table.string('name').notNullable()
      table.string('email').notNullable()
    })
    await knex.schema.createTable('pages', table => {
      table.increments('id').primary()
      table.string('path').notNullable()
      table.string('localeCode').defaultTo('pt-br')
      table.string('title').defaultTo('Live')
      table.text('content').defaultTo('Live')
      table.boolean('isPublished').defaultTo(true)
      table.string('hash').defaultTo('h1')
    })

    await knex('users').insert([
      { id: draftWriterUser.id, name: draftWriterUser.name, email: draftWriterUser.email },
      { id: draftWriterAltEmail.id, name: draftWriterAltEmail.name, email: draftWriterAltEmail.email },
      { id: coEditorUser.id, name: coEditorUser.name, email: coEditorUser.email },
      { id: reviewerUser.id, name: reviewerUser.name, email: reviewerUser.email },
      { id: approverUser.id, name: approverUser.name, email: approverUser.email },
      { id: readerOnlyUser.id, name: readerOnlyUser.name, email: readerOnlyUser.email },
      { id: pagesWriterUser.id, name: pagesWriterUser.name, email: pagesWriterUser.email }
    ])

    await migrator.up(knex)

    originalWiki = global.WIKI
  })

  beforeEach(async () => {
    await knex('detranWfEvents').del()
    await knex('detranWfComments').del()
    await knex('detranWfDrafts').del()
    await knex('pages').del()

    const defaultAllowRule = { id: 'allow-all', deny: false, match: 'START', roles: ['read:pages'], path: '', locales: [] }
    const writeAllowRule = { id: 'allow-write', deny: false, match: 'START', roles: ['read:pages', 'write:pages'], path: '', locales: [] }
    const denySigiloRule = { id: 'deny-sigilo', deny: true, match: 'START', roles: ['read:pages', 'write:pages'], path: 'sigilo', locales: [] }

    global.WIKI = {
      config: {
        host: 'http://localhost',
        pageExtensions: ['md', 'html'],
        lang: { code: 'pt-br', namespacing: false },
        theming: { injectCSS: '', injectHead: '', injectBody: '' },
        features: { featurePageComments: false },
        detranWorkflow: { enabled: true }
      },
      data: {
        reservedPaths: ['login', 'logout', 'register', 'verify', 'admin'],
        commentProvider: { codeTemplate: '', head: '', body: '', main: '' }
      },
      Error: {
        PageViewForbidden: class PageViewForbidden extends Error {},
        PageNotFound: class PageNotFound extends Error {},
        PageUpdateForbidden: class PageUpdateForbidden extends Error {},
        PageRestoreForbidden: class PageRestoreForbidden extends Error {}
      },
      auth: {
        groups: {
          2: { id: 2, permissions: ['read:pages'], pageRules: [defaultAllowRule] },
          3: { id: 3, permissions: ['read:pages', 'write:drafts'], pageRules: [defaultAllowRule, denySigiloRule] },
          4: { id: 4, permissions: ['read:pages', 'review:pages'], pageRules: [defaultAllowRule, denySigiloRule] },
          5: { id: 5, permissions: ['read:pages', 'approve:pages'], pageRules: [defaultAllowRule] },
          6: { id: 6, permissions: ['read:pages'], pageRules: [defaultAllowRule] },
          7: { id: 7, permissions: ['read:pages', 'write:pages'], pageRules: [writeAllowRule, denySigiloRule] }
        },
        checkAccess: coreAuth.checkAccess,
        _applyPageRuleSpecificity: coreAuth._applyPageRuleSpecificity,
        _checkDraftPermission: coreAuth._checkDraftPermission,
        getEffectivePermissions: coreAuth.getEffectivePermissions
      },
      models: {
        users: {
          query() {
            const qb = knex('users')
            qb.findById = id => knex('users').where({ id }).first()
            return qb
          }
        },
        navigation: {
          getTree: jest.fn().mockResolvedValue([])
        },
        pages: {
          query() {
            const qb = knex('pages')
            qb.findById = id => knex('pages').where({ id }).first()
            return qb
          },
          getPage: jest.fn().mockResolvedValue(null),
          getPageFromDb: jest.fn().mockResolvedValue(null)
        }
      },
      logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() }
    }
  })

  afterAll(async () => {
    global.WIKI = originalWiki
    if (knex) await knex.destroy()
  })

  describe('1. server/core/auth.js getEffectivePermissions', () => {
    test('keeps pages.write strict while evaluating drafts.{write,review,approve} with pageRules and DENY rules', () => {
      const pageCtx = { path: 'rascunhos/novo-1', locale: 'pt-br', tags: [] }
      const perms = coreAuth.getEffectivePermissions({ user: draftWriterUser }, pageCtx)

      expect(perms.pages.read).toBe(true)
      expect(perms.pages.write).toBe(false)
      expect(perms.drafts).toEqual({
        write: true,
        review: false,
        approve: false
      })

      const deniedCtx = { path: 'sigilo/minuta', locale: 'pt-br', tags: [] }
      const deniedPerms = coreAuth.getEffectivePermissions({ user: draftWriterUser }, deniedCtx)
      expect(deniedPerms.pages.read).toBe(false)
      expect(deniedPerms.drafts.write).toBe(false)

      const revPerms = coreAuth.getEffectivePermissions({ user: reviewerUser }, pageCtx)
      expect(revPerms.drafts).toEqual({ write: false, review: true, approve: false })

      const appPerms = coreAuth.getEffectivePermissions({ user: approverUser }, pageCtx)
      expect(appPerms.drafts).toEqual({ write: false, review: false, approve: true })
    })

    test('rejects unauthenticated and guest users even if guest carries permissions', () => {
      const pageCtx = { path: 'rascunhos/novo-1', locale: 'pt-br', tags: [] }
      expect(coreAuth.getEffectivePermissions({ user: guestUser }, pageCtx).drafts).toEqual({
        write: false,
        review: false,
        approve: false
      })
      expect(coreAuth.getEffectivePermissions({ user: null }, pageCtx).drafts).toEqual({
        write: false,
        review: false,
        approve: false
      })
    })

    test('falls back directly to WIKI.auth.checkAccess for minimal mock users without permissions/getGlobalPermissions', () => {
      const checkSpy = jest.fn((u, perms) => perms.includes('write:drafts'))
      global.WIKI.auth.checkAccess = checkSpy
      const minimalUser = { id: 88, name: 'Mock Minimal' }
      const pageCtx = { path: 'comunicados/teste', locale: 'pt-br' }

      const perms = coreAuth.getEffectivePermissions({ user: minimalUser }, pageCtx)
      expect(perms.drafts).toEqual({ write: true, review: false, approve: false })
      expect(checkSpy).toHaveBeenCalledWith(minimalUser, ['write:drafts'], pageCtx)
    })

    test('never grants drafts.{write,review,approve} when pages.read is false (DENY read:pages + EXACT ALLOW write:pages or missing read:pages)', () => {
      global.WIKI.auth.groups[8] = {
        id: 8,
        permissions: ['read:pages', 'write:pages', 'write:drafts', 'review:pages', 'approve:pages'],
        pageRules: [
          { id: 'allow-root', deny: false, match: 'START', roles: ['read:pages', 'write:pages'], path: '', locales: [] },
          { id: 'deny-restrito-read', deny: true, match: 'START', roles: ['read:pages'], path: 'restrito', locales: [] },
          { id: 'exact-allow-write', deny: false, match: 'EXACT', roles: ['write:pages'], path: 'restrito/doc', locales: [] }
        ]
      }
      const mixedRuleUser = {
        id: 18,
        name: 'Mixed Rule User',
        permissions: ['read:pages', 'write:pages', 'write:drafts', 'review:pages', 'approve:pages'],
        groups: [8]
      }
      const restrictedDocCtx = { path: 'restrito/doc', locale: 'pt-br', tags: [] }
      const mixedPerms = coreAuth.getEffectivePermissions({ user: mixedRuleUser }, restrictedDocCtx)
      expect(mixedPerms.pages.read).toBe(false)
      expect(mixedPerms.pages.write).toBe(true)
      expect(mixedPerms.drafts).toEqual({ write: false, review: false, approve: false })

      global.WIKI.auth.groups[9] = {
        id: 9,
        permissions: ['write:drafts', 'review:pages', 'approve:pages'],
        pageRules: [
          { id: 'allow-all-read', deny: false, match: 'START', roles: ['read:pages'], path: '', locales: [] }
        ]
      }
      const noReadUser = {
        id: 19,
        name: 'No Global Read User',
        permissions: ['write:drafts', 'review:pages', 'approve:pages'],
        groups: [9]
      }
      const normalCtx = { path: 'comunicados/aviso', locale: 'pt-br', tags: [] }
      const noReadPerms = coreAuth.getEffectivePermissions({ user: noReadUser }, normalCtx)
      expect(noReadPerms.pages.read).toBe(false)
      expect(noReadPerms.drafts).toEqual({ write: false, review: false, approve: false })
      expect(coreAuth.getEffectivePermissions({ user: noReadUser }).drafts).toEqual({
        write: false,
        review: false,
        approve: false
      })
    })
  })

  describe('2. server/controllers/common.js router.get("/*") draft synthesis & isolation', () => {
    test('synthesizes blank title for rascunhos/novo-* on ?edit=1 for write:drafts without 403', async () => {
      const req = createMockReq({
        reqPath: '/rascunhos/novo-1732700001',
        query: { edit: '1' },
        user: draftWriterUser
      })
      const res = createMockRes()
      const next = jest.fn()

      await wildcardHandler(req, res, next)
      expect(next).not.toHaveBeenCalled()
      expect(res.statusCode).toBe(200)
      expect(res.rendered.view).toBe('page')
      expect(res.rendered.data.page.title).toBe('')
      expect(res.rendered.data.page.isPublished).toBe(false)
      expect(res.rendered.data.page.path).toBe('rascunhos/novo-1732700001')
      expect(res.rendered.data.effectivePermissions.drafts.write).toBe(true)
    })

    test('renders new view for write:drafts on missing non-reserved path, and notfound on reserved path or without edit perm', async () => {
      const reqNew = createMockReq({ reqPath: '/comunicados/nova-pagina', user: draftWriterUser })
      const resNew = createMockRes()
      await wildcardHandler(reqNew, resNew, jest.fn())
      expect(resNew.statusCode).toBe(404)
      expect(resNew.rendered.view).toBe('new')

      const reqReserved = createMockReq({ reqPath: '/admin/pwn', query: { edit: '1' }, user: draftWriterUser })
      const resReserved = createMockRes()
      await wildcardHandler(reqReserved, resReserved, jest.fn())
      expect(resReserved.statusCode).toBe(404)
      expect(resReserved.rendered.view).toBe('notfound')

      const reqReader = createMockReq({ reqPath: '/comunicados/nova-pagina', user: readerOnlyUser })
      const resReader = createMockRes()
      await wildcardHandler(reqReader, resReader, jest.fn())
      expect(resReader.statusCode).toBe(404)
      expect(resReader.rendered.view).toBe('notfound')

      // Bare locale URL (/pt-br?edit=1 and /pt-br) must NOT synthesize path: "" or render 'new'
      const reqBareLocaleEdit = createMockReq({ reqPath: '/pt-br', query: { edit: '1' }, user: draftWriterUser })
      const resBareLocaleEdit = createMockRes()
      await wildcardHandler(reqBareLocaleEdit, resBareLocaleEdit, jest.fn())
      expect(resBareLocaleEdit.statusCode).toBe(404)
      expect(resBareLocaleEdit.rendered.view).toBe('notfound')

      const reqBareLocale = createMockReq({ reqPath: '/pt-br', user: draftWriterUser })
      const resBareLocale = createMockRes()
      await wildcardHandler(reqBareLocale, resBareLocale, jest.fn())
      expect(resBareLocale.statusCode).toBe(404)
      expect(resBareLocale.rendered.view).toBe('notfound')
    })

    test('isolates private drafts between co-editors, prevents newer draft shadowing, matches by email, and allows reviewers', async () => {
      // Author creates older draft
      await DetranWfDraft.query().insert({
        path: 'pops/manual-atendimento',
        locale: 'pt-br',
        title: 'Rascunho do Autor Original',
        content: 'Conteudo privado do autor',
        state: 'draft',
        authorId: draftWriterUser.id,
        createdAt: '2026-01-01T10:00:00.000Z',
        updatedAt: '2026-01-01T10:00:00.000Z'
      })
      // Co-editor creates a newer draft at the same path (ensure updatedAt is strictly newer)
      await knex('detranWfDrafts').insert({
        path: 'pops/manual-atendimento',
        locale: 'pt-br',
        title: 'Rascunho do Co-Editor',
        content: 'Conteudo do co-editor',
        state: 'draft',
        authorId: coEditorUser.id,
        createdAt: '2026-01-02T10:00:00.000Z',
        updatedAt: '2026-01-02T10:00:00.000Z'
      })

      // Author still sees THEIR own draft (not shadowed by co-editor's newer draft)
      const resAuthor = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/pops/manual-atendimento', user: draftWriterUser }),
        resAuthor,
        jest.fn()
      )
      expect(resAuthor.statusCode).toBe(200)
      expect(resAuthor.rendered.view).toBe('page')
      expect(resAuthor.rendered.data.page.title).toBe('Rascunho do Autor Original')

      // Secondary account with matching email can also see author's draft
      const resAltEmail = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/pops/manual-atendimento', user: draftWriterAltEmail }),
        resAltEmail,
        jest.fn()
      )
      expect(resAltEmail.statusCode).toBe(200)
      expect(resAltEmail.rendered.view).toBe('page')

      // Reviewer can view active draft (including with ?edit=1)
      const resReviewer = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/pops/manual-atendimento', query: { edit: '1' }, user: reviewerUser }),
        resReviewer,
        jest.fn()
      )
      expect(resReviewer.statusCode).toBe(200)
      expect(resReviewer.rendered.view).toBe('page')

      // Another co-editor who has NO draft on 'pops/exclusivo' cannot see draftWriterUser's draft
      await DetranWfDraft.query().insert({
        path: 'pops/exclusivo',
        locale: 'pt-br',
        title: 'Segredo do Autor',
        content: 'Texto privado',
        state: 'draft',
        authorId: draftWriterUser.id
      })
      const resCoEditorBlocked = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/pops/exclusivo', user: coEditorUser }),
        resCoEditorBlocked,
        jest.fn()
      )
      expect(resCoEditorBlocked.statusCode).toBe(404)
      expect(resCoEditorBlocked.rendered.view).toBe('new')
    })

    test('blocks synthesis on DENY read:pages and blocks write:drafts-only from non-synthesized unpublished DB pages', async () => {
      await DetranWfDraft.query().insert({
        path: 'sigilo/minuta',
        locale: 'pt-br',
        title: 'Sigilo',
        content: 'Confidencial',
        state: 'draft',
        authorId: draftWriterUser.id
      })

      const resDenied = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/sigilo/minuta', query: { edit: '1' }, user: draftWriterUser }),
        resDenied,
        jest.fn()
      )
      expect(resDenied.statusCode).toBe(403)
      expect(resDenied.rendered.view).toBe('unauthorized')

      // Non-synthesized unpublished DB page returned by getPage
      global.WIKI.models.pages.getPage.mockResolvedValueOnce({
        id: 500,
        path: 'comunicados/nao-publicada',
        localeCode: 'pt-br',
        title: 'Privada DB',
        description: '',
        isPublished: false,
        content: 'Segredo DB',
        tags: [],
        toc: '[]',
        contentType: 'markdown'
      })
      const resDbPrivate = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/comunicados/nao-publicada', user: draftWriterUser }),
        resDbPrivate,
        jest.fn()
      )
      expect(resDbPrivate.statusCode).toBe(403)
      expect(resDbPrivate.rendered.view).toBe('unauthorized')
    })
  })

  describe('3. server/graph/resolvers/page.js PageQuery.single & singleByPath', () => {
    test('allows read:pages + write:drafts/write:pages while blocking read:pages-only and DENY read:pages, and guards missing extra', async () => {
      const samplePage = {
        id: 42,
        path: 'normativos/portaria-42',
        localeCode: 'pt-br',
        title: 'Portaria 42',
        content: 'Conteúdo',
        editorKey: 'markdown',
        tags: []
        // extra intentionally omitted
      }
      global.WIKI.models.pages.getPageFromDb.mockResolvedValue(samplePage)

      // 1. write:drafts + read:pages -> allowed
      const resDraftWriter = await pageResolvers.PageQuery.single({}, { id: 42 }, { req: { user: draftWriterUser } })
      expect(resDraftWriter.id).toBe(42)
      expect(resDraftWriter.scriptJs).toBe('')
      expect(resDraftWriter.scriptCss).toBe('')

      const resByPath = await pageResolvers.PageQuery.singleByPath(
        {},
        { path: 'normativos/portaria-42', locale: 'pt-br' },
        { req: { user: pagesWriterUser } }
      )
      expect(resByPath.id).toBe(42)

      // 2. read:pages-only -> forbidden
      await expect(
        pageResolvers.PageQuery.single({}, { id: 42 }, { req: { user: readerOnlyUser } })
      ).rejects.toThrow(global.WIKI.Error.PageViewForbidden)

      await expect(
        pageResolvers.PageQuery.singleByPath({}, { path: 'normativos/portaria-42', locale: 'pt-br' }, { req: { user: readerOnlyUser } })
      ).rejects.toThrow(global.WIKI.Error.PageViewForbidden)

      // 3. DENY read:pages on sigilo/* blocks even with write:drafts
      global.WIKI.models.pages.getPageFromDb.mockResolvedValue({
        ...samplePage,
        path: 'sigilo/portaria-secreta'
      })
      await expect(
        pageResolvers.PageQuery.single({}, { id: 42 }, { req: { user: draftWriterUser } })
      ).rejects.toThrow(global.WIKI.Error.PageViewForbidden)
    })
  })

  describe('4. DetranWorkflowQuery.draftByPath & saveDraft Co-Editor Isolation & Locale Matching', () => {
    test('isolates private drafts between co-editors on shared non-temp paths in draftByPath and saveDraft (without id)', async () => {
      const sharedPath = 'pops/atendimento-compartilhado'

      // 1. Co-Editor A (write:drafts) saves a draft on shared non-temp path (new-page.vue ?edit=1 flow)
      const saveA1 = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: sharedPath,
          locale: 'pt-br',
          title: 'Minuta A',
          content: 'Conteúdo privado de A'
        },
        { req: { user: draftWriterUser } }
      )
      expect(saveA1.responseResult.succeeded).toBe(true)
      expect(saveA1.draft.authorId).toBe(draftWriterUser.id)

      // 2. Co-Editor B (write:drafts) calling draftByPath on the same path MUST get null (never A's draft)
      const byPathBInitial = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: sharedPath, locale: 'pt-br' },
        { req: { user: coEditorUser } }
      )
      expect(byPathBInitial).toBeNull()

      // Co-editor with write:pages (without review/approve/manage) also MUST NOT see A's draft
      const byPathPagesWriter = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: sharedPath, locale: 'pt-br' },
        { req: { user: pagesWriterUser } }
      )
      expect(byPathPagesWriter).toBeNull()

      // 3. Co-Editor B calling saveDraft without id creates B's own draft instead of colliding with A -> PermissionDeniedError
      const saveB1 = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: sharedPath,
          locale: 'pt-br',
          title: 'Minuta B',
          content: 'Conteúdo privado de B'
        },
        { req: { user: coEditorUser } }
      )
      expect(saveB1.responseResult.succeeded).toBe(true)
      expect(saveB1.draft.id).not.toBe(saveA1.draft.id)
      expect(saveB1.draft.authorId).toBe(coEditorUser.id)

      // Ensure B's updatedAt is strictly newer than A's so candidate ordering tests isolation in both directions
      await knex('detranWfDrafts').where({ id: saveA1.draft.id }).update({ updatedAt: '2026-01-01T10:00:00.000Z' })
      await knex('detranWfDrafts').where({ id: saveB1.draft.id }).update({ updatedAt: '2026-01-02T10:00:00.000Z' })

      // 4. A calling draftByPath still gets A's draft (not shadowed by B's newer draft), and B gets B's draft
      const byPathA = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: sharedPath, locale: 'pt-br' },
        { req: { user: draftWriterUser } }
      )
      expect(byPathA).not.toBeNull()
      expect(byPathA.id).toBe(saveA1.draft.id)
      expect(byPathA.title).toBe('Minuta A')

      const byPathB = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: sharedPath, locale: 'pt-br' },
        { req: { user: coEditorUser } }
      )
      expect(byPathB).not.toBeNull()
      expect(byPathB.id).toBe(saveB1.draft.id)
      expect(byPathB.title).toBe('Minuta B')

      // 5. Secondary account with matching email (hydrated authorEmail) resolves A's draft in both draftByPath and saveDraft
      const byPathAltEmail = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: sharedPath, locale: 'pt-br' },
        { req: { user: draftWriterAltEmail } }
      )
      expect(byPathAltEmail).not.toBeNull()
      expect(byPathAltEmail.id).toBe(saveA1.draft.id)

      const saveA2 = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: sharedPath,
          locale: 'pt-br',
          title: 'Minuta A Atualizada',
          content: 'Conteúdo atualizado de A'
        },
        { req: { user: draftWriterUser } }
      )
      expect(saveA2.responseResult.succeeded).toBe(true)
      expect(saveA2.draft.id).toBe(saveA1.draft.id)

      // B saving again without id updates B's own draft (no duplicate rows created)
      const saveB2 = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: sharedPath,
          locale: 'pt-br',
          title: 'Minuta B Atualizada',
          content: 'Conteúdo atualizado de B'
        },
        { req: { user: coEditorUser } }
      )
      expect(saveB2.responseResult.succeeded).toBe(true)
      expect(saveB2.draft.id).toBe(saveB1.draft.id)

      const allDrafts = await DetranWfDraft.query().where({ path: sharedPath })
      expect(allDrafts).toHaveLength(2)
    })

    test('grants draftByPath visibility to reviewer, approver, and manager while respecting DENY pageRules and terminal states', async () => {
      const targetPath = 'pops/visibilidade-revisao'
      const saveRes = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: targetPath,
          locale: 'pt-br',
          title: 'Minuta para Revisão',
          content: 'Conteúdo inicial'
        },
        { req: { user: draftWriterUser } }
      )
      expect(saveRes.responseResult.succeeded).toBe(true)
      const draftId = saveRes.draft.id

      const managerUser = {
        id: 20,
        name: 'Gestor Páginas',
        email: 'gestor@detran.mg.gov.br',
        permissions: ['read:pages', 'manage:pages'],
        groups: [10]
      }
      global.WIKI.auth.groups[10] = {
        id: 10,
        permissions: ['read:pages', 'manage:pages'],
        pageRules: [{ id: 'allow-manage', deny: false, match: 'START', roles: ['read:pages', 'manage:pages'], path: '', locales: [] }]
      }

      for (const privilegedUser of [reviewerUser, approverUser, managerUser]) {
        const res = await workflowResolvers.DetranWorkflowQuery.draftByPath(
          {},
          { path: targetPath, locale: 'pt-br' },
          { req: { user: privilegedUser } }
        )
        expect(res).not.toBeNull()
        expect(res.id).toBe(draftId)
      }

      // Reader-only user must NOT see the draft
      const resReader = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: targetPath, locale: 'pt-br' },
        { req: { user: readerOnlyUser } }
      )
      expect(resReader).toBeNull()

      // Reviewer with DENY rule on sigilo/* must NOT see sigilo draft
      await DetranWfDraft.query().insert({
        path: 'sigilo/restrito-revisor',
        locale: 'pt-br',
        title: 'Sigilo',
        content: 'Restrito',
        state: 'in_review',
        authorId: approverUser.id
      })
      const resReviewerDenied = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: 'sigilo/restrito-revisor', locale: 'pt-br' },
        { req: { user: reviewerUser } }
      )
      expect(resReviewerDenied).toBeNull()

      // Published / archived drafts are not returned by draftByPath even for author or reviewer
      await DetranWfDraft.query().findById(draftId).patch({ state: 'published' })
      expect(
        await workflowResolvers.DetranWorkflowQuery.draftByPath({}, { path: targetPath, locale: 'pt-br' }, { req: { user: draftWriterUser } })
      ).toBeNull()
      expect(
        await workflowResolvers.DetranWorkflowQuery.draftByPath({}, { path: targetPath, locale: 'pt-br' }, { req: { user: reviewerUser } })
      ).toBeNull()
    })

    test('matches locale case-insensitively on draftByPath and saveDraft (PT-BR / pt-BR / pt-br)', async () => {
      const targetPath = 'comunicados/locale-case'

      // Save with uppercase locale 'PT-BR'
      const firstSave = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: targetPath,
          locale: 'PT-BR',
          title: 'Título PT-BR',
          content: 'Versão 1'
        },
        { req: { user: draftWriterUser } }
      )
      expect(firstSave.responseResult.succeeded).toBe(true)

      // Query draftByPath with mixed case 'pt-BR' and lowercase 'pt-br'
      const foundMixed = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: targetPath, locale: 'pt-BR' },
        { req: { user: draftWriterUser } }
      )
      expect(foundMixed).not.toBeNull()
      expect(foundMixed.id).toBe(firstSave.draft.id)

      const foundLower = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: targetPath, locale: 'pt-br' },
        { req: { user: reviewerUser } }
      )
      expect(foundLower).not.toBeNull()
      expect(foundLower.id).toBe(firstSave.draft.id)

      // Save again without id using lowercase 'pt-br' -> updates the same draft instead of creating a duplicate
      const secondSave = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: targetPath,
          locale: 'pt-br',
          title: 'Título Atualizado',
          content: 'Versão 2'
        },
        { req: { user: draftWriterUser } }
      )
      expect(secondSave.responseResult.succeeded).toBe(true)
      expect(secondSave.draft.id).toBe(firstSave.draft.id)
      expect(secondSave.draft.title).toBe('Título Atualizado')

      // Different locale ('en') remains isolated
      const otherLocale = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: targetPath, locale: 'en' },
        { req: { user: draftWriterUser } }
      )
      expect(otherLocale).toBeNull()

      // Stored locale is normalized to lowercase ('pt-br'), and drafts(locale) matches case-insensitively
      expect(firstSave.draft.locale).toBe('pt-br')
      const listedDrafts = await workflowResolvers.DetranWorkflowQuery.drafts(
        {},
        { locale: 'PT-BR' },
        { req: { user: reviewerUser } }
      )
      expect(listedDrafts.some(d => d.id === firstSave.draft.id)).toBe(true)
    })

    test('blocks isAuthor with DENY read:pages (sigilo/*) and revoked write:drafts in draftByPath & draft(id)', async () => {
      const sigiloDraft = await DetranWfDraft.query().insert({
        path: 'sigilo/minuta-autor',
        locale: 'pt-br',
        title: 'Minuta Sigilosa',
        content: 'Conteúdo restrito',
        state: 'draft',
        authorId: draftWriterUser.id
      })

      // Author subject to DENY read:pages on sigilo/* MUST get null from draftByPath and PermissionDeniedError from draft(id)
      const byPathAuthorDenied = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: 'sigilo/minuta-autor', locale: 'pt-br' },
        { req: { user: draftWriterUser } }
      )
      expect(byPathAuthorDenied).toBeNull()

      await expect(
        workflowResolvers.DetranWorkflowQuery.draft(
          {},
          { id: sigiloDraft.id },
          { req: { user: draftWriterUser } }
        )
      ).rejects.toThrow('Permissão insuficiente')

      // Author whose write:drafts capability was revoked (now only read:pages) also loses draftByPath access
      const normalDraft = await DetranWfDraft.query().insert({
        path: 'comunicados/permissao-revogada',
        locale: 'pt-br',
        title: 'Permissão Revogada',
        content: 'Texto',
        state: 'draft',
        authorId: readerOnlyUser.id
      })
      expect(
        await workflowResolvers.DetranWorkflowQuery.draftByPath(
          {},
          { path: 'comunicados/permissao-revogada', locale: 'pt-br' },
          { req: { user: readerOnlyUser } }
        )
      ).toBeNull()
      await expect(
        workflowResolvers.DetranWorkflowQuery.draft(
          {},
          { id: normalDraft.id },
          { req: { user: readerOnlyUser } }
        )
      ).rejects.toThrow('Permissão insuficiente')
    })

    test('enforces independent read:pages in checkWorkflowAccess against DENY read:pages + ALLOW EXACT write:pages (mixedRuleUser)', async () => {
      global.WIKI.auth.groups[8] = {
        id: 8,
        permissions: ['read:pages', 'write:pages', 'write:drafts', 'review:pages', 'approve:pages'],
        pageRules: [
          { id: 'allow-root', deny: false, match: 'START', roles: ['read:pages', 'write:pages'], path: '', locales: [] },
          { id: 'deny-restrito-read', deny: true, match: 'START', roles: ['read:pages'], path: 'restrito', locales: [] },
          { id: 'exact-allow-write', deny: false, match: 'EXACT', roles: ['write:pages'], path: 'restrito/doc', locales: [] }
        ]
      }
      const mixedRuleUser = {
        id: 18,
        name: 'Mixed Rule User',
        email: 'mixed@detran.mg.gov.br',
        permissions: ['read:pages', 'write:pages', 'write:drafts', 'review:pages', 'approve:pages'],
        groups: [8]
      }
      await knex('users').insert({ id: mixedRuleUser.id, name: mixedRuleUser.name, email: mixedRuleUser.email })

      const restritoDraft = await DetranWfDraft.query().insert({
        path: 'restrito/doc',
        locale: 'pt-br',
        title: 'Documento Restrito',
        content: 'Conteúdo confidencial',
        state: 'in_review',
        authorId: approverUser.id
      })

      // mixedRuleUser has DENY read:pages on restrito/* even though ALLOW EXACT write:pages exists on restrito/doc
      const byPathMixed = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: 'restrito/doc', locale: 'pt-br' },
        { req: { user: mixedRuleUser } }
      )
      expect(byPathMixed).toBeNull()

      await expect(
        workflowResolvers.DetranWorkflowQuery.draft(
          {},
          { id: restritoDraft.id },
          { req: { user: mixedRuleUser } }
        )
      ).rejects.toThrow('Permissão insuficiente')

      const saveMixed = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: restritoDraft.id,
          path: 'restrito/doc',
          locale: 'pt-br',
          title: 'Tentativa Bypass',
          content: 'Adulterado'
        },
        { req: { user: mixedRuleUser } }
      )
      expect(saveMixed.responseResult.succeeded).toBe(false)
      expect(saveMixed.responseResult.slug).toBe('PermissionDeniedError')

      // Even if mixedRuleUser is the author of their own draft under restrito/doc, draftByPath & saveDraft must block
      await DetranWfDraft.query().insert({
        path: 'restrito/doc',
        locale: 'pt-br',
        title: 'Próprio Restrito',
        content: 'Texto',
        state: 'draft',
        authorId: mixedRuleUser.id
      })
      expect(
        await workflowResolvers.DetranWorkflowQuery.draftByPath(
          {},
          { path: 'restrito/doc', locale: 'pt-br' },
          { req: { user: mixedRuleUser } }
        )
      ).toBeNull()
    })

    test('blocks secondary account (same email with review:pages) from mutating in_review or awaiting_approval draft via saveDraft without retracting', async () => {
      const altReviewerAccount = {
        ...draftWriterAltEmail,
        permissions: ['read:pages', 'write:drafts', 'review:pages'],
        groups: [4]
      }

      const inReviewDraft = await DetranWfDraft.query().insert({
        path: 'pops/trava-conta-secundaria',
        locale: 'pt-br',
        title: 'Original Submetido',
        content: 'Conteúdo em análise',
        state: 'in_review',
        authorId: draftWriterUser.id
      })

      const attemptInReview = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: inReviewDraft.id,
          path: 'pops/trava-conta-secundaria',
          title: 'Bypass Edição Em Revisão',
          content: 'Alterado sem retratar'
        },
        { req: { user: altReviewerAccount } }
      )
      expect(attemptInReview.responseResult.succeeded).toBe(false)
      expect(attemptInReview.responseResult.slug).toBe('PermissionDeniedError')
      expect(attemptInReview.responseResult.message).toContain('Puxar de Volta')

      await DetranWfDraft.query().findById(inReviewDraft.id).patch({ state: 'awaiting_approval' })
      const attemptAwaiting = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: inReviewDraft.id,
          path: 'pops/trava-conta-secundaria',
          title: 'Bypass Awaiting Approval',
          content: 'Alterado sem retratar'
        },
        { req: { user: altReviewerAccount } }
      )
      expect(attemptAwaiting.responseResult.succeeded).toBe(false)
      expect(attemptAwaiting.responseResult.slug).toBe('PermissionDeniedError')

      const unchanged = await DetranWfDraft.query().findById(inReviewDraft.id)
      expect(unchanged.title).toBe('Original Submetido')
    })

    test('resolves omitted/whitespace locale from WIKI.config.lang.code (pt) consistently with common.js SSR', async () => {
      global.WIKI.config.lang.code = 'pt'

      // 1. saveDraft with omitted locale stores 'pt', and both draftByPath and common.js find it
      const savedPt = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: 'comunicados/locale-config-pt',
          title: 'Comunicado PT',
          content: 'Texto em pt'
        },
        { req: { user: draftWriterUser } }
      )
      expect(savedPt.responseResult.succeeded).toBe(true)
      expect(savedPt.draft.locale).toBe('pt')

      const foundOmitted = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: 'comunicados/locale-config-pt' },
        { req: { user: draftWriterUser } }
      )
      expect(foundOmitted).not.toBeNull()
      expect(foundOmitted.id).toBe(savedPt.draft.id)

      const resCommon = createMockRes()
      await wildcardHandler(
        createMockReq({ reqPath: '/comunicados/locale-config-pt', user: draftWriterUser }),
        resCommon,
        jest.fn()
      )
      expect(resCommon.statusCode).toBe(200)
      expect(resCommon.rendered.data.page.title).toBe('Comunicado PT')

      // 2. Whitespace-only locale also falls back to 'pt' and updates existing draft without duplication
      const savedWhitespace = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: 'comunicados/locale-config-pt',
          locale: '   ',
          title: 'Comunicado PT Atualizado',
          content: 'Texto atualizado em pt'
        },
        { req: { user: draftWriterUser } }
      )
      expect(savedWhitespace.responseResult.succeeded).toBe(true)
      expect(savedWhitespace.draft.id).toBe(savedPt.draft.id)
      expect(savedWhitespace.draft.locale).toBe('pt')
    })

    test('isolates co-editor B saveDraft without id across in_review and changes_requested states and blocks draft(id) enumeration', async () => {
      const sharedPath = 'pops/isolamento-estados-ativos'

      const draftA = await DetranWfDraft.query().insert({
        path: sharedPath,
        locale: 'pt-br',
        title: 'Minuta A Em Revisão',
        content: 'Texto A',
        state: 'in_review',
        authorId: draftWriterUser.id
      })

      // Co-editor B cannot enumerate A's draft via draft(id)
      await expect(
        workflowResolvers.DetranWorkflowQuery.draft(
          {},
          { id: draftA.id },
          { req: { user: coEditorUser } }
        )
      ).rejects.toThrow('Permissão insuficiente')

      // Co-editor B calling saveDraft without id creates B's own draft even while A is in_review
      const saveBInReview = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: sharedPath,
          locale: 'pt-br',
          title: 'Minuta B Independente',
          content: 'Texto B'
        },
        { req: { user: coEditorUser } }
      )
      expect(saveBInReview.responseResult.succeeded).toBe(true)
      expect(saveBInReview.draft.id).not.toBe(draftA.id)

      // Transition A to changes_requested and B still remains isolated on saveDraft without id
      await DetranWfDraft.query().findById(draftA.id).patch({ state: 'changes_requested' })
      const saveBChangesReq = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: sharedPath,
          locale: 'pt-br',
          title: 'Minuta B Atualizada',
          content: 'Texto B 2'
        },
        { req: { user: coEditorUser } }
      )
      expect(saveBChangesReq.responseResult.succeeded).toBe(true)
      expect(saveBChangesReq.draft.id).toBe(saveBInReview.draft.id)

      const reloadedA = await DetranWfDraft.query().findById(draftA.id)
      expect(reloadedA.title).toBe('Minuta A Em Revisão')
      expect(reloadedA.state).toBe('changes_requested')
    })

    test('matches paths case-insensitively across draftByPath and saveDraft livePage linking', async () => {
      await knex('pages').insert({
        id: 505,
        path: 'docs/live-lower',
        localeCode: 'pt-br',
        title: 'Live Lower',
        content: 'Conteúdo publicado',
        isPublished: true,
        hash: 'h505'
      })

      const savedUpper = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: 'Docs/Live-Lower',
          locale: 'pt-br',
          title: 'Edição Case-Insensitive',
          content: 'Novo conteúdo'
        },
        { req: { user: draftWriterUser } }
      )
      expect(savedUpper.responseResult.succeeded).toBe(true)
      expect(savedUpper.draft.pageId).toBe(505)

      const foundLower = await workflowResolvers.DetranWorkflowQuery.draftByPath(
        {},
        { path: 'docs/live-lower', locale: 'pt-br' },
        { req: { user: draftWriterUser } }
      )
      expect(foundLower).not.toBeNull()
      expect(foundLower.id).toBe(savedUpper.draft.id)
    })
  })
})
