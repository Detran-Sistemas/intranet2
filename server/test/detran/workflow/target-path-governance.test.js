const fs = require('fs')
const path = require('path')
const { parse } = require('graphql')
const Knex = require('knex')
const { Model } = require('objection')
const migrator = require('../../../detran/workflow/migrator')
const resolvers = require('../../../graph/resolvers/detran-workflow')
const policiesService = require('../../../detran/workflow/policies')
const DetranWfDraft = require('../../../models/detranWfDraft')
const DetranWfEvent = require('../../../models/detranWfEvent')
const DetranWfPolicy = require('../../../models/detranWfPolicy')

jest.setTimeout(20000)

describe('Area 3: Target Path Governance, Policy Re-evaluation & Security (TDD)', () => {
  let knex
  let originalWiki
  let createdPages = []

  const userAuthor = {
    id: 201,
    name: 'Autor',
    email: 'autor@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts', 'write:pages']
  }
  const userAuthorWithReview = {
    id: 202,
    name: 'Autor Revisor',
    email: 'autor_rev@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts', 'review:pages']
  }
  const userReviewer = {
    id: 203,
    name: 'Revisor',
    email: 'revisor@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages']
  }
  const userApprover = {
    id: 204,
    name: 'Aprovador',
    email: 'aprovador@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages', 'approve:pages']
  }
  const userAdmin = {
    id: 1,
    name: 'Superadmin',
    email: 'admin@detran.mg.gov.br',
    permissions: ['manage:system']
  }
  const userGuest = {
    id: 2,
    name: 'Guest',
    email: 'guest@example.com',
    permissions: ['read:pages']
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
      table.string('title').defaultTo('Live Page')
      table.text('content').defaultTo('Live')
      table.boolean('isPublished').defaultTo(true)
      table.string('hash').notNullable()
    })

    await knex('users').insert([
      { id: userAdmin.id, name: userAdmin.name, email: userAdmin.email },
      { id: userAuthor.id, name: userAuthor.name, email: userAuthor.email },
      { id: userAuthorWithReview.id, name: userAuthorWithReview.name, email: userAuthorWithReview.email },
      { id: userReviewer.id, name: userReviewer.name, email: userReviewer.email },
      { id: userApprover.id, name: userApprover.name, email: userApprover.email }
    ])

    await migrator.up(knex)
    originalWiki = global.WIKI
  })

  beforeEach(async () => {
    createdPages = []
    policiesService.setWorkflowEnabled(true)
    await knex('detranWfEvents').del()
    await knex('detranWfComments').del()
    await knex('detranWfDrafts').del()
    await knex('detranWfPolicies').del()
    await knex('pages').del()

    global.WIKI = {
      config: {
        detranWorkflow: { enabled: true },
        lang: { code: 'pt-br' }
      },
      auth: {
        checkAccess(user, perms) {
          if (!user || !Array.isArray(user.permissions)) return false
          return perms.some(p => user.permissions.includes(p))
        }
      },
      models: {
        users: {
          query() {
            const qb = knex('users')
            qb.findById = id => knex('users').where({ id }).first()
            return qb
          }
        },
        pages: {
          query() {
            const qb = knex('pages')
            qb.findById = id => knex('pages').where({ id }).first()
            return qb
          },
          async createPage(payload) {
            if (payload.title === 'FORCE_CREATE_FAIL') {
              throw new Error('Falha forçada na criação da página')
            }
            const [id] = await knex('pages').insert({
              path: payload.path,
              localeCode: payload.locale || 'pt-br',
              title: payload.title,
              content: payload.content,
              isPublished: true,
              hash: `hash_${Date.now()}`
            })
            const rec = { id, ...payload }
            createdPages.push(rec)
            return rec
          },
          async updatePage(payload) {
            return { ...payload }
          }
        }
      },
      logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() }
    }
  })

  afterAll(async () => {
    global.WIKI = originalWiki
    if (knex) await knex.destroy()
  })

  test('GraphQL schema detran-workflow.graphql parses cleanly with new path governance types & fields', () => {
    const schemaSrc = fs.readFileSync(
      path.join(__dirname, '../../../graph/schemas/detran-workflow.graphql'),
      'utf8'
    )
    const ast = parse(schemaSrc)
    expect(ast.kind).toBe('Document')
    expect(schemaSrc).toContain('type DetranWorkflowPathCheck')
    expect(schemaSrc).toContain('checkPathAvailability(')
    expect(schemaSrc).toContain('setTargetPath(')
    expect(schemaSrc).toMatch(/setTargetPath\([^)]*\):\s*DetranWorkflowDraftResponse!/)
  })

  describe('1. checkPathAvailability Query', () => {
    test('rejects unauthenticated and guest requests', async () => {
      await expect(
        resolvers.DetranWorkflowQuery.checkPathAvailability({}, { path: 'comunicados/teste' }, { req: {} })
      ).rejects.toThrow()

      await expect(
        resolvers.DetranWorkflowQuery.checkPathAvailability({}, { path: 'comunicados/teste' }, { req: { user: userGuest } })
      ).rejects.toThrow()
    })

    test('evaluates validity, reserved prefixes, temporary paths, collisions (case-insensitive locale), excludeDraftId, and resolvedPolicy', async () => {
      await DetranWfPolicy.query().insert({
        pathPrefix: '/normativos',
        approvalLevels: 2,
        reviewIntervalDays: 180
      })

      await knex('pages').insert({
        id: 50,
        path: 'normativos/portaria-50',
        localeCode: 'PT-BR',
        title: 'Portaria 50',
        content: 'Existente',
        isPublished: true,
        hash: 'h50'
      })

      const draftLinked = await DetranWfDraft.query().insert({
        pageId: 50,
        path: 'normativos/portaria-50',
        locale: 'pt-br',
        title: 'Portaria 50 Edit',
        content: 'Editado',
        authorId: userAuthor.id
      })

      // 1. Available valid path under 2-level policy
      const okRes = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'normativos/portaria-51', locale: 'pt-br' },
        { req: { user: userAuthor } }
      )
      expect(okRes.valid).toBe(true)
      expect(okRes.available).toBe(true)
      expect(okRes.isTemporary).toBe(false)
      expect(okRes.isReserved).toBe(false)
      expect(okRes.hasCollision).toBe(false)
      expect(okRes.resolvedPolicy.approvalLevels).toBe(2)

      // 2. Temporary path is valid for draft, NOT available for final publication
      const tempRes = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'rascunhos/novo-999' },
        { req: { user: userAuthor } }
      )
      expect(tempRes.valid).toBe(true)
      expect(tempRes.isTemporary).toBe(true)
      expect(tempRes.available).toBe(false)

      // 3. Reserved path
      const reservedRes = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'admin/painel' },
        { req: { user: userAuthor } }
      )
      expect(reservedRes.valid).toBe(false)
      expect(reservedRes.isReserved).toBe(true)
      expect(reservedRes.available).toBe(false)

      // 4. Same-locale collision (case-insensitive locale & path)
      const collisionRes = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'normativos/portaria-50', locale: 'pt-br' },
        { req: { user: userAuthor } }
      )
      expect(collisionRes.valid).toBe(true)
      expect(collisionRes.hasCollision).toBe(true)
      expect(collisionRes.available).toBe(false)
      expect(collisionRes.conflictingPageId).toBe(50)

      const caseInsensitivePathCollision = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'Normativos/Portaria-50', locale: 'pt-br' },
        { req: { user: userAuthor } }
      )
      expect(caseInsensitivePathCollision.hasCollision).toBe(true)
      expect(caseInsensitivePathCollision.available).toBe(false)
      expect(caseInsensitivePathCollision.conflictingPageId).toBe(50)

      // 5. Different locale does not collide
      const otherLocaleRes = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'normativos/portaria-50', locale: 'en' },
        { req: { user: userAuthor } }
      )
      expect(otherLocaleRes.hasCollision).toBe(false)
      expect(otherLocaleRes.available).toBe(true)

      // 6. excludeDraftId excludes own pageId
      const excludedRes = await resolvers.DetranWorkflowQuery.checkPathAvailability(
        {},
        { path: 'normativos/portaria-50', locale: 'pt-br', excludeDraftId: draftLinked.id },
        { req: { user: userAuthor } }
      )
      expect(excludedRes.hasCollision).toBe(false)
      expect(excludedRes.available).toBe(true)
    })
  })

  describe('2. saveDraft Anti-Path-Spoofing, Path Validation & Cross-Page pageId IDOR', () => {
    test('allows temporary rascunhos/novo-* path on saveDraft while rejecting invalid/reserved paths', async () => {
      const tempSave = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        { path: 'rascunhos/novo-1234', title: '', content: '' },
        { req: { user: userAuthor } }
      )
      expect(tempSave.responseResult.succeeded).toBe(true)
      expect(tempSave.draft.path).toBe('rascunhos/novo-1234')

      const badSave = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        { path: 'admin/hacker', title: 'Teste', content: 'Texto' },
        { req: { user: userAuthor } }
      )
      expect(badSave.responseResult.succeeded).toBe(false)
    })

    test('blocks cross-page pageId IDOR on new and existing drafts and matches livePage locale case-insensitively', async () => {
      await knex('pages').insert([
        { id: 70, path: 'normativos/pagina-a', localeCode: 'PT-BR', title: 'A', content: 'A', isPublished: true, hash: 'h70' },
        { id: 71, path: 'normativos/pagina-b', localeCode: 'pt-br', title: 'B', content: 'B', isPublished: true, hash: 'h71' }
      ])

      // Passing pageId of pagina-b while claiming path pagina-a -> blocked
      const crossPageCreate = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          pageId: 71,
          path: 'normativos/pagina-a',
          locale: 'pt-br',
          title: 'IDOR',
          content: 'Tentativa'
        },
        { req: { user: userAuthor } }
      )
      expect(crossPageCreate.responseResult.succeeded).toBe(false)
      expect(crossPageCreate.responseResult.slug).toBe('PermissionDeniedError')

      // Valid edit draft matched by path + case-insensitive localeCode
      const validEdit = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: 'normativos/pagina-a',
          locale: 'pt-br',
          title: 'Edição A',
          content: 'Novo texto'
        },
        { req: { user: userAuthor } }
      )
      expect(validEdit.responseResult.succeeded).toBe(true)
      expect(validEdit.draft.pageId).toBe(70)
      expect(validEdit.draft.baseHash).toBe('h70')

      // Attempting to mutate draft.pageId to 71 on existing draft -> blocked
      const hijackPageId = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: validEdit.draft.id,
          pageId: 71,
          path: 'normativos/pagina-a',
          title: 'Edição A',
          content: 'Hijack'
        },
        { req: { user: userAuthor } }
      )
      expect(hijackPageId.responseResult.succeeded).toBe(false)
      expect(hijackPageId.responseResult.slug).toBe('PermissionDeniedError')
    })

    test('saveDraft anti-path-spoofing preserves original draft.path and blocks approvalMode downgrade in in_review/awaiting_approval', async () => {
      const origDraft = await DetranWfDraft.query().insert({
        path: 'comunicados/aviso-original',
        locale: 'pt-br',
        title: 'Aviso Original',
        content: 'Conteúdo original',
        state: 'draft',
        approvalMode: '2_levels',
        authorId: userAuthor.id
      })

      // Spoofing path on existing draft by id must preserve original persisted draft.path
      const spoofRes = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: origDraft.id,
          path: 'admin/spoof',
          title: 'Título Atualizado',
          content: 'Conteúdo atualizado'
        },
        { req: { user: userAuthor } }
      )
      expect(spoofRes.responseResult.succeeded).toBe(true)
      expect(spoofRes.draft.path).toBe('comunicados/aviso-original')

      // Transition to in_review with 2_levels under a 1_level policy path
      await DetranWfDraft.query().findById(origDraft.id).patch({ state: 'in_review', approvalMode: '2_levels' })
      const downgradeInReview = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: origDraft.id,
          path: 'comunicados/aviso-original',
          title: 'Edição na revisão',
          content: 'Conteúdo revisado',
          approvalMode: '1_level'
        },
        { req: { user: userReviewer } }
      )
      expect(downgradeInReview.responseResult.succeeded).toBe(true)
      expect(downgradeInReview.draft.approvalMode).toBe('2_levels')

      // Transition to awaiting_approval with 2_levels
      await DetranWfDraft.query().findById(origDraft.id).patch({ state: 'awaiting_approval', approvalMode: '2_levels' })
      const downgradeAwaiting = await resolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: origDraft.id,
          path: 'comunicados/aviso-original',
          title: 'Edição na aprovação',
          content: 'Conteúdo aprovado nível 1',
          approvalMode: '1_level'
        },
        { req: { user: userApprover } }
      )
      expect(downgradeAwaiting.responseResult.succeeded).toBe(true)
      expect(downgradeAwaiting.draft.approvalMode).toBe('2_levels')
    })
  })

  describe('3. submitDraftUseCase Validation & Automatic Policy Enforcement', () => {
    test('enforces non-empty title and content and applies 2_levels policy even when approvalMode is omitted', async () => {
      await DetranWfPolicy.query().insert({
        pathPrefix: '/normativos',
        approvalLevels: 2,
        reviewIntervalDays: 365
      })

      const emptyTitleDraft = await DetranWfDraft.query().insert({
        path: 'normativos/sem-titulo',
        locale: 'pt-br',
        title: '   ',
        content: 'Conteúdo válido',
        authorId: userAuthor.id
      })
      const failTitle = await resolvers.DetranWorkflowMutation.submit(
        {},
        { id: emptyTitleDraft.id },
        { req: { user: userAuthor } }
      )
      expect(failTitle.responseResult.succeeded).toBe(false)

      const emptyContentDraft = await DetranWfDraft.query().insert({
        path: 'normativos/sem-conteudo',
        locale: 'pt-br',
        title: 'Título Válido',
        content: '  ',
        authorId: userAuthor.id
      })
      const failContent = await resolvers.DetranWorkflowMutation.submit(
        {},
        { id: emptyContentDraft.id },
        { req: { user: userAuthor } }
      )
      expect(failContent.responseResult.succeeded).toBe(false)

      // Draft saved with 1_level before policy or with approvalMode omitted on submit -> promoted to 2_levels
      const validDraft = await DetranWfDraft.query().insert({
        path: 'normativos/promovido-submit',
        locale: 'pt-br',
        title: 'Normativo Promovido',
        content: 'Texto normativo completo',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })
      const okSubmit = await resolvers.DetranWorkflowMutation.submit(
        {},
        { id: validDraft.id },
        { req: { user: userAuthor } }
      )
      expect(okSubmit.responseResult.succeeded).toBe(true)
      expect(okSubmit.draft.approvalMode).toBe('2_levels')
      expect(okSubmit.draft.state).toBe('in_review')
    })
  })

  describe('4. setTargetPath, approveStep & publish Governance & Pre-Publish Blockers', () => {
    test('setTargetPath enforces new-doc-only, Four-Eyes, destination perms, validation, collision, logs event, and promotes 2_levels', async () => {
      await DetranWfPolicy.query().insert({
        pathPrefix: '/normativos',
        approvalLevels: 2,
        reviewIntervalDays: 365
      })
      await knex('pages').insert({
        id: 80,
        path: 'normativos/ocupado',
        localeCode: 'pt-br',
        title: 'Ocupado',
        content: 'Live',
        isPublished: true,
        hash: 'h80'
      })

      // Draft already linked to pageId -> cannot alter path
      const existingPageDraft = await DetranWfDraft.query().insert({
        pageId: 80,
        path: 'normativos/ocupado',
        locale: 'pt-br',
        title: 'Editando',
        content: 'Conteúdo',
        state: 'in_review',
        authorId: userAuthor.id
      })
      const rejectPublishedMove = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: existingPageDraft.id, targetPath: 'normativos/outro-lugar' },
        { req: { user: userReviewer } }
      )
      expect(rejectPublishedMove.responseResult.succeeded).toBe(false)
      expect(rejectPublishedMove.responseResult.slug).toBe('PermissionDeniedError')
      expect(rejectPublishedMove.responseResult.message).toContain('Cannot alter path of an already published page')

      // New temporary draft
      const tempDraft = await DetranWfDraft.query().insert({
        path: 'rascunhos/novo-555',
        locale: 'pt-br',
        title: 'Nova Portaria',
        content: 'Conteúdo da portaria',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthorWithReview.id
      })

      // Author (even with review:pages) blocked by Four-Eyes
      const fourEyesBlocked = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: tempDraft.id, targetPath: 'normativos/portaria-555' },
        { req: { user: userAuthorWithReview } }
      )
      expect(fourEyesBlocked.responseResult.succeeded).toBe(false)
      expect(fourEyesBlocked.responseResult.slug).toBe('FourEyesViolationError')

      // Rejects temporary, reserved, and colliding targetPaths
      const tempTarget = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: tempDraft.id, targetPath: 'rascunhos/novo-outro' },
        { req: { user: userReviewer } }
      )
      expect(tempTarget.responseResult.succeeded).toBe(false)

      const reservedTarget = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: tempDraft.id, targetPath: 'graphql/pwn' },
        { req: { user: userReviewer } }
      )
      expect(reservedTarget.responseResult.succeeded).toBe(false)

      const collisionTarget = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: tempDraft.id, targetPath: 'normativos/ocupado' },
        { req: { user: userReviewer } }
      )
      expect(collisionTarget.responseResult.succeeded).toBe(false)
      expect(collisionTarget.responseResult.slug).toBe('ConcurrencyConflictError')

      // Destination permission check
      const origCheckAccess = global.WIKI.auth.checkAccess
      global.WIKI.auth.checkAccess = (u, perms, ctx) => {
        if (ctx && ctx.path === 'normativos/restrito') return false
        return origCheckAccess(u, perms, ctx)
      }
      const destPermDenied = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: tempDraft.id, targetPath: 'normativos/restrito' },
        { req: { user: userReviewer } }
      )
      expect(destPermDenied.responseResult.succeeded).toBe(false)
      expect(destPermDenied.responseResult.slug).toBe('PermissionDeniedError')
      global.WIKI.auth.checkAccess = origCheckAccess

      // Valid setTargetPath promotes 1_level -> 2_levels and logs event
      const okTarget = await resolvers.DetranWorkflowMutation.setTargetPath(
        {},
        { id: tempDraft.id, targetPath: 'normativos/portaria-555' },
        { req: { user: userReviewer } }
      )
      expect(okTarget.responseResult.succeeded).toBe(true)
      expect(okTarget.draft.path).toBe('normativos/portaria-555')
      expect(okTarget.draft.approvalMode).toBe('2_levels')

      const events = await DetranWfEvent.query().where({ draftId: tempDraft.id, action: 'set_target_path' })
      expect(events).toHaveLength(1)
    })

    test('blocks publish on temporary, reserved, colliding paths and enforces dynamic 2_levels promotion before publish', async () => {
      await DetranWfPolicy.query().insert({
        pathPrefix: '/normativos',
        approvalLevels: 2,
        reviewIntervalDays: 365
      })

      // 1. Temporary path cannot be published without targetPath
      const tempDraft = await DetranWfDraft.query().insert({
        path: 'rascunhos/novo-777',
        locale: 'pt-br',
        title: 'Temp',
        content: 'Conteúdo',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })
      const pubTempFail = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: tempDraft.id },
        { req: { user: userApprover } }
      )
      expect(pubTempFail.responseResult.succeeded).toBe(false)
      expect(createdPages).toHaveLength(0)

      // 2. Normal approver calling publish with targetPath under 2_levels while in_review is blocked (must go through approveStep)
      const pubTwoLevelBlocked = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: tempDraft.id, targetPath: 'normativos/portaria-777' },
        { req: { user: userApprover } }
      )
      expect(pubTwoLevelBlocked.responseResult.succeeded).toBe(false)
      expect(pubTwoLevelBlocked.responseResult.slug).toBe('InvalidTransitionError')
      expect(createdPages).toHaveLength(0)

      // 3. Reviewer approves step 1 with targetPath -> moves to awaiting_approval + 2_levels
      const stepRes = await resolvers.DetranWorkflowMutation.approveStep(
        {},
        { id: tempDraft.id, targetPath: 'normativos/portaria-777', comment: 'Nível 1 ok' },
        { req: { user: userReviewer } }
      )
      expect(stepRes.responseResult.succeeded).toBe(true)
      expect(stepRes.draft.path).toBe('normativos/portaria-777')
      expect(stepRes.draft.approvalMode).toBe('2_levels')
      expect(stepRes.draft.state).toBe('awaiting_approval')

      // 4. Now Approver publishes successfully at target path
      const pubSuccess = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: tempDraft.id, comment: 'Homologado' },
        { req: { user: userApprover } }
      )
      expect(pubSuccess.responseResult.succeeded).toBe(true)
      expect(createdPages).toHaveLength(1)
      expect(createdPages[0].path).toBe('normativos/portaria-777')

      // 5. Policy added AFTER submit: draft at comunicados/virou-norma submitted as 1_level, then policy added for /comunicados/virou-norma -> publish promotes & blocks
      const latePolicyDraft = await DetranWfDraft.query().insert({
        path: 'comunicados/virou-norma',
        locale: 'pt-br',
        title: 'Virou Norma',
        content: 'Conteúdo',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })
      await DetranWfPolicy.query().insert({
        pathPrefix: '/comunicados/virou-norma',
        approvalLevels: 2,
        reviewIntervalDays: 365
      })
      const lateBlocked = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: latePolicyDraft.id },
        { req: { user: userApprover } }
      )
      expect(lateBlocked.responseResult.succeeded).toBe(false)
      expect(lateBlocked.responseResult.slug).toBe('InvalidTransitionError')
      const reloadedLate = await DetranWfDraft.query().findById(latePolicyDraft.id)
      expect(reloadedLate.approvalMode).toBe('2_levels')

      // 6. New draft (pageId: null) colliding with existing page in same locale -> blocked
      const collidingDraft = await DetranWfDraft.query().insert({
        path: 'normativos/portaria-777',
        locale: 'PT-BR',
        title: 'Duplicada',
        content: 'Conteúdo',
        state: 'awaiting_approval',
        approvalMode: '2_levels',
        authorId: userAuthor.id
      })
      const pubCollision = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: collidingDraft.id },
        { req: { user: userApprover } }
      )
      expect(pubCollision.responseResult.succeeded).toBe(false)
      expect(pubCollision.responseResult.slug).toBe('ConcurrencyConflictError')

      // 7. Reserved path directly in DB draft -> blocked on publish
      const reservedDraft = await DetranWfDraft.query().insert({
        path: 'api/exploit',
        locale: 'pt-br',
        title: 'Reserved',
        content: 'Conteúdo',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })
      const pubReserved = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: reservedDraft.id },
        { req: { user: userApprover } }
      )
      expect(pubReserved.responseResult.succeeded).toBe(false)
    })

    test('publish with targetPath rolls back path and state if createPage fails', async () => {
      const tempDraft = await DetranWfDraft.query().insert({
        path: 'rascunhos/novo-rollback',
        locale: 'pt-br',
        title: 'FORCE_CREATE_FAIL',
        content: 'Conteúdo',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })

      const pubFail = await resolvers.DetranWorkflowMutation.publish(
        {},
        { id: tempDraft.id, targetPath: 'comunicados/rollback-alvo' },
        { req: { user: userApprover } }
      )
      expect(pubFail.responseResult.succeeded).toBe(false)

      const reloaded = await DetranWfDraft.query().findById(tempDraft.id)
      expect(reloaded.state).toBe('in_review')
      expect(reloaded.path).toBe('rascunhos/novo-rollback')
    })
  })
})
