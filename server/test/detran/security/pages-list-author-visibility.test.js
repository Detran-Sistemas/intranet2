const Knex = require('knex')
const { Model } = require('objection')
const coreAuth = require('../../../core/auth')
const Page = require('../../../models/pages')
const pageResolvers = require('../../../graph/resolvers/page')

jest.setTimeout(20000)

describe('GraphQL PageQuery.list Author Visibility & TAG PageRules (M4)', () => {
  let knex
  let originalWiki

  const userReader = {
    id: 10,
    name: 'Leitor Padrão',
    email: 'leitor@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [3]
  }

  const userEditor = {
    id: 11,
    name: 'Editor Padrão',
    email: 'editor@detran.mg.gov.br',
    permissions: ['read:pages', 'write:pages', 'write:drafts'],
    groups: [4]
  }

  const userReviewer = {
    id: 12,
    name: 'Revisor Técnico',
    email: 'revisor@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages'],
    groups: [5]
  }

  const userApprover = {
    id: 13,
    name: 'Aprovador Institucional',
    email: 'aprovador@detran.mg.gov.br',
    permissions: ['read:pages', 'approve:pages'],
    groups: [6]
  }

  const userPageManager = {
    id: 14,
    name: 'Gestor de Páginas',
    email: 'gestor@detran.mg.gov.br',
    permissions: ['read:pages', 'manage:pages'],
    groups: [7]
  }

  const userSystemAdmin = {
    id: 15,
    name: 'Admin Sistema',
    email: 'admin@detran.mg.gov.br',
    permissions: ['manage:system'],
    groups: [1]
  }

  beforeAll(async () => {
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
    })

    await knex.schema.createTable('pages', table => {
      table.increments('id').primary()
      table.string('path').notNullable()
      table.string('localeCode').notNullable().defaultTo('pt-br')
      table.string('title').notNullable()
      table.string('description').defaultTo('')
      table.boolean('isPublished').notNullable().defaultTo(true)
      table.boolean('isPrivate').notNullable().defaultTo(false)
      table.string('privateNS').nullable()
      table.string('contentType').notNullable().defaultTo('markdown')
      table.integer('authorId').nullable()
      table.string('createdAt').notNullable()
      table.string('updatedAt').notNullable()
    })

    await knex.schema.createTable('tags', table => {
      table.increments('id').primary()
      table.string('tag').notNullable()
      table.string('title').notNullable()
    })

    await knex.schema.createTable('pageTags', table => {
      table.integer('pageId').notNullable()
      table.integer('tagId').notNullable()
    })

    await knex('users').insert([
      { id: 100, name: 'Helena Vasconcelos', email: 'helena@detran.mg.gov.br' },
      { id: 101, name: 'Carlos Eduardo', email: 'carlos@detran.mg.gov.br' }
    ])

    await knex('pages').insert([
      {
        id: 1,
        path: 'normativos/portaria-01',
        localeCode: 'pt-br',
        title: 'Portaria 01 Publicada',
        description: 'Manual geral',
        isPublished: true,
        isPrivate: false,
        contentType: 'markdown',
        authorId: 100,
        createdAt: '2026-12-01T10:00:00.000Z',
        updatedAt: '2026-12-10T10:00:00.000Z'
      },
      {
        id: 2,
        path: 'normativos/minuta-interna',
        localeCode: 'pt-br',
        title: 'Minuta Não Publicada',
        description: 'Rascunho',
        isPublished: false,
        isPrivate: false,
        contentType: 'markdown',
        authorId: 101,
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-11T10:00:00.000Z'
      },
      {
        id: 3,
        path: 'processos/documento-restrito-tag',
        localeCode: 'pt-br',
        title: 'Documento Restrito por Tag',
        description: 'Sigilo por tag',
        isPublished: true,
        isPrivate: false,
        contentType: 'markdown',
        authorId: 101,
        createdAt: '2026-12-03T10:00:00.000Z',
        updatedAt: '2026-12-12T10:00:00.000Z'
      }
    ])

    await knex('tags').insert([
      { id: 1, tag: 'normativo', title: 'Normativo' },
      { id: 2, tag: 'restrito-tag', title: 'Restrito Tag' }
    ])

    await knex('pageTags').insert([
      { pageId: 1, tagId: 1 },
      { pageId: 3, tagId: 2 }
    ])

    originalWiki = global.WIKI
  })

  beforeEach(() => {
    const allowAllRead = { id: 'allow-read', deny: false, match: 'START', roles: ['read:pages'], path: '', locales: [] }
    const allowAllWrite = { id: 'allow-write', deny: false, match: 'START', roles: ['read:pages', 'write:pages'], path: '', locales: [] }
    const allowAllManage = { id: 'allow-manage', deny: false, match: 'START', roles: ['read:pages', 'manage:pages'], path: '', locales: [] }
    const denyTagRead = { id: 'deny-tag-read', deny: true, match: 'TAG', roles: ['read:pages'], path: 'restrito-tag', locales: [] }
    const denyTagManage = { id: 'deny-tag-manage', deny: true, match: 'TAG', roles: ['manage:pages'], path: 'restrito-tag', locales: [] }

    global.WIKI = {
      config: {
        db: { type: 'sqlite' },
        lang: { code: 'pt-br' }
      },
      auth: {
        groups: {
          1: { id: 1, permissions: ['manage:system'], pageRules: [] },
          3: { id: 3, permissions: ['read:pages'], pageRules: [allowAllRead, denyTagRead] },
          4: { id: 4, permissions: ['read:pages', 'write:pages', 'write:drafts'], pageRules: [allowAllWrite, denyTagRead] },
          5: { id: 5, permissions: ['read:pages', 'review:pages'], pageRules: [allowAllRead] },
          6: { id: 6, permissions: ['read:pages', 'approve:pages'], pageRules: [allowAllRead] },
          7: { id: 7, permissions: ['read:pages', 'manage:pages'], pageRules: [allowAllManage, denyTagManage] }
        },
        checkAccess: coreAuth.checkAccess,
        _applyPageRuleSpecificity: coreAuth._applyPageRuleSpecificity
      },
      models: {
        pages: Page
      }
    }
  })

  afterAll(async () => {
    global.WIKI = originalWiki
    if (knex) await knex.destroy()
  })

  test('redacts authorId and authorName for standard reader and standard editor while filtering isPublished', async () => {
    for (const actor of [userReader, userEditor]) {
      const items = await pageResolvers.PageQuery.list(
        {},
        { locale: 'pt-br', isPublished: true, orderBy: 'UPDATED', orderByDirection: 'DESC' },
        { req: { user: actor } }
      )

      // Page 3 has tag 'restrito-tag' denied by TAG pageRule; Page 2 is isPublished=false
      expect(items.map(i => i.path)).toEqual(['normativos/portaria-01'])
      expect(items[0].authorId).toBe(0)
      expect(items[0].authorName).toBe('')
      expect(items[0].tags).toEqual(['normativo'])
    }
  })

  test('preserves hydrated authorId and authorName for reviewer, approver, page manager, and manage:system', async () => {
    for (const privileged of [userReviewer, userApprover, userSystemAdmin]) {
      const items = await pageResolvers.PageQuery.list(
        {},
        { locale: 'pt-br', isPublished: true, orderBy: 'UPDATED', orderByDirection: 'DESC' },
        { req: { user: privileged } }
      )

      expect(items).toHaveLength(2)
      const doc3 = items.find(i => i.path === 'processos/documento-restrito-tag')
      const doc1 = items.find(i => i.path === 'normativos/portaria-01')

      expect(doc1.authorId).toBe(100)
      expect(doc1.authorName).toBe('Helena Vasconcelos')
      expect(doc1.tags).toEqual(['normativo'])

      expect(doc3.authorId).toBe(101)
      expect(doc3.authorName).toBe('Carlos Eduardo')
      expect(doc3.tags).toEqual(['restrito-tag'])
    }

    // Page manager has manage:pages on normal pages, but TAG-based DENY on manage:pages for 'restrito-tag'
    // verifies TAG-based pageRules are evaluated before mapping r.tags to string[]
    const mgrItems = await pageResolvers.PageQuery.list(
      {},
      { locale: 'pt-br', isPublished: true, orderBy: 'UPDATED', orderByDirection: 'DESC' },
      { req: { user: userPageManager } }
    )
    const mgrDoc1 = mgrItems.find(i => i.path === 'normativos/portaria-01')
    const mgrDoc3 = mgrItems.find(i => i.path === 'processos/documento-restrito-tag')

    expect(mgrDoc1.authorId).toBe(100)
    expect(mgrDoc1.authorName).toBe('Helena Vasconcelos')
    expect(mgrDoc1.tags).toEqual(['normativo'])

    expect(mgrDoc3.authorId).toBe(0)
    expect(mgrDoc3.authorName).toBe('')
    expect(mgrDoc3.tags).toEqual(['restrito-tag'])
  })

  test('supports isPublished: false filter without ambiguous column errors', async () => {
    const drafts = await pageResolvers.PageQuery.list(
      {},
      { locale: 'pt-br', isPublished: false },
      { req: { user: userReviewer } }
    )
    expect(drafts.map(i => i.path)).toEqual(['normativos/minuta-interna'])
    expect(drafts[0].authorId).toBe(101)
    expect(drafts[0].authorName).toBe('Carlos Eduardo')
  })
})
