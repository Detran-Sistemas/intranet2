const fs = require('fs')
const path = require('path')
const Knex = require('knex')
const { Model } = require('objection')
const migrator = require('../../../detran/workflow/migrator')
const workflowResolvers = require('../../../graph/resolvers/detran-workflow')
const pageResolvers = require('../../../graph/resolvers/page')
const stateMachine = require('../../../detran/workflow/state-machine')
const policiesService = require('../../../detran/workflow/policies')
const DetranWfDraft = require('../../../models/detranWfDraft')
const DetranWfComment = require('../../../models/detranWfComment')
const { ConcurrencyConflictError, FourEyesViolationError } = require('../../../detran/workflow/errors')
const uploadRouter = require('../../../controllers/upload')

jest.setTimeout(20000)

function findPostHandler (router, routePath) {
  const layer = router.stack.find(
    l => l.route && l.route.path === routePath && l.route.methods && l.route.methods.post
  )
  if (!layer) return null
  const stack = layer.route.stack.map(s => s.handle)
  return stack[stack.length - 1]
}

function createMockRes () {
  return {
    statusCode: 200,
    body: null,
    status (code) {
      this.statusCode = code
      return this
    },
    json (payload) {
      this.body = payload
      return this
    }
  }
}

describe('Business Logic Security Hardening (TDD)', () => {
  let knex
  let originalWiki
  let originalWfEnv

  const userReader = {
    id: 500,
    name: 'Leitor Comum',
    email: 'leitor@detran.mg.gov.br',
    permissions: ['read:pages']
  }
  const userAuthor = {
    id: 501,
    name: 'Autor Original',
    email: 'autor@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts', 'write:pages']
  }
  const userAuthorAltAccount = {
    id: 599,
    name: 'Autor Conta Secundária',
    email: 'AUTOR@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages', 'approve:pages']
  }
  const userCoEditor = {
    id: 502,
    name: 'Outro Editor',
    email: 'coeditor@detran.mg.gov.br',
    permissions: ['read:pages', 'write:drafts', 'write:pages']
  }
  const userReviewer = {
    id: 503,
    name: 'Revisor Técnico',
    email: 'revisor@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages']
  }
  const userApprover = {
    id: 504,
    name: 'Aprovador Final',
    email: 'aprovador@detran.mg.gov.br',
    permissions: ['read:pages', 'review:pages', 'approve:pages']
  }

  beforeAll(async () => {
    originalWfEnv = process.env.DETRAN_WF_ENABLED
    process.env.DETRAN_WF_ENABLED = 'true'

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
      { id: userReader.id, name: userReader.name, email: userReader.email },
      { id: userAuthorAltAccount.id, name: userAuthorAltAccount.name, email: userAuthorAltAccount.email },
      { id: userCoEditor.id, name: userCoEditor.name, email: userCoEditor.email },
      { id: userReviewer.id, name: userReviewer.name, email: userReviewer.email },
      { id: userApprover.id, name: userApprover.name, email: userApprover.email },
      { id: userAuthor.id, name: userAuthor.name, email: userAuthor.email }
    ])

    await migrator.up(knex)

    originalWiki = global.WIKI
    global.WIKI = {
      ROOTPATH: process.cwd(),
      config: {
        detranWorkflow: { enabled: true },
        dataPath: './data',
        uploads: { maxFileSize: 5 * 1024 * 1024 }
      },
      Error: {
        PageUpdateForbidden: class PageUpdateForbidden extends Error {},
        PageNotFound: class PageNotFound extends Error {},
        PageRestoreForbidden: class PageRestoreForbidden extends Error {}
      },
      auth: {
        checkAccess (user, perms) {
          if (!user || !Array.isArray(user.permissions)) return false
          return perms.some(p => user.permissions.includes(p))
        }
      },
      models: {
        users: {
          query () {
            const qb = knex('users')
            qb.findById = id => knex('users').where({ id }).first()
            return qb
          }
        },
        pages: {
          query () {
            const qb = knex('pages')
            qb.findById = id => knex('pages').where({ id }).first()
            return qb
          },
          createPage: jest.fn(async payload => ({ id: 901, ...payload })),
          updatePage: jest.fn(async payload => ({ id: payload.id || 901, ...payload }))
        },
        pageHistory: {
          getVersion: jest.fn(async () => ({ pageId: 77, content: 'versao antiga' }))
        },
        assets: {
          upload: jest.fn().mockResolvedValue(true)
        }
      },
      logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() }
    }
  })

  afterAll(async () => {
    process.env.DETRAN_WF_ENABLED = originalWfEnv
    global.WIKI = originalWiki
    if (knex) await knex.destroy()
  })

  beforeEach(async () => {
    jest.clearAllMocks()
    policiesService.setWorkflowEnabled(true)
    await knex('detranWfEvents').del()
    await knex('detranWfComments').del()
    await knex('detranWfDrafts').del()
    await knex('pages').del()
  })

  describe('1. Workflow Bypass em pages.create / pages.update / pages.restore', () => {
    test('bloqueia usuário apenas com write:pages ao tentar publicar via pages.create/update/restore com workflow ativo', async () => {
      await knex('pages').insert({
        id: 77,
        path: 'normativos/portaria-protegida',
        localeCode: 'pt-br',
        title: 'Portaria Protegida',
        content: 'Texto oficial',
        isPublished: true,
        hash: 'hash_77'
      })

      const createRes = await pageResolvers.PageMutation.create(
        {},
        {
          path: 'normativos/burla-workflow',
          locale: 'pt-br',
          title: 'Burla Workflow',
          content: 'Publicado sem aprovação',
          editor: 'markdown',
          isPublished: true,
          isPrivate: false,
          tags: []
        },
        { req: { user: userAuthor } }
      )
      expect(createRes.responseResult.succeeded).toBe(false)
      expect(global.WIKI.models.pages.createPage).not.toHaveBeenCalled()

      const updateRes = await pageResolvers.PageMutation.update(
        {},
        {
          id: 77,
          path: 'normativos/portaria-protegida',
          locale: 'pt-br',
          title: 'Alteração Direta Indevida',
          content: 'Sobrescreveu produção sem revisão',
          isPublished: true
        },
        { req: { user: userAuthor } }
      )
      expect(updateRes.responseResult.succeeded).toBe(false)
      expect(global.WIKI.models.pages.updatePage).not.toHaveBeenCalled()

      const restoreRes = await pageResolvers.PageMutation.restore(
        {},
        { pageId: 77, versionId: 1 },
        { req: { user: userAuthor } }
      )
      expect(restoreRes.responseResult.succeeded).toBe(false)
      expect(global.WIKI.models.pages.updatePage).not.toHaveBeenCalled()
    })

    test('permite que aprovador (approve:pages) execute pages.create diretamente', async () => {
      const createRes = await pageResolvers.PageMutation.create(
        {},
        {
          path: 'comunicados/oficial-aprovador',
          locale: 'pt-br',
          title: 'Comunicado Oficial',
          content: 'Conteúdo homologado',
          editor: 'markdown',
          isPublished: true,
          isPrivate: false,
          tags: []
        },
        { req: { user: userApprover } }
      )
      expect(createRes.responseResult.succeeded).toBe(true)
      expect(global.WIKI.models.pages.createPage).toHaveBeenCalledTimes(1)
    })
  })

  describe('2. IDOR & Enumeração em workflow.drafts', () => {
    test('impede que usuário comum ou outro editor enumere rascunhos privados de terceiros via authorId ou state', async () => {
      await DetranWfDraft.query().insert({
        path: 'sigilo/minuta-autor',
        title: 'Minuta Privada do Autor',
        content: 'Conteúdo não submetido',
        state: 'draft',
        authorId: userAuthor.id
      })
      await DetranWfDraft.query().insert({
        path: 'sigilo/minuta-em-revisao',
        title: 'Minuta Submetida',
        content: 'Conteúdo em revisão',
        state: 'in_review',
        authorId: userAuthor.id
      })

      // Leitor comum passando state: 'draft' e authorId do autor não pode ver rascunhos alheios
      const leakedToReader = await workflowResolvers.DetranWorkflowQuery.drafts(
        {},
        { state: 'draft', authorId: userAuthor.id },
        { req: { user: userReader } }
      )
      expect(leakedToReader).toEqual([])

      // Outro editor passando state: 'in_review' também não pode listar rascunhos que não são dele
      const leakedToCoEditor = await workflowResolvers.DetranWorkflowQuery.drafts(
        {},
        { state: 'in_review' },
        { req: { user: userCoEditor } }
      )
      expect(leakedToCoEditor).toEqual([])

      // Revisor pode visualizar rascunhos em seu escopo
      const reviewerDrafts = await workflowResolvers.DetranWorkflowQuery.drafts(
        {},
        {},
        { req: { user: userReviewer } }
      )
      expect(reviewerDrafts.some(d => d.path === 'sigilo/minuta-em-revisao')).toBe(true)
    })
  })

  describe('3. Ownership, Lock de Revisão e Prevenção de Path-Spoofing IDOR em saveDraft', () => {
    test('bloqueia outro editor de sobrescrever rascunho de terceiro, adulterar em revisão ou burlar path-scope via args.path', async () => {
      const created = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          path: 'pops/exclusivo-autor',
          title: 'POP do Autor',
          content: 'Texto original do autor'
        },
        { req: { user: userAuthor } }
      )
      expect(created.responseResult.succeeded).toBe(true)
      const draftId = created.draft.id

      const hijackSave = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: draftId,
          path: 'pops/exclusivo-autor',
          title: 'POP Adulterado',
          content: 'Sobrescrito por outro editor'
        },
        { req: { user: userCoEditor } }
      )
      expect(hijackSave.responseResult.succeeded).toBe(false)
      expect(hijackSave.responseResult.slug).toBe('PermissionDeniedError')

      // Submete o rascunho para in_review e verifica que co-editor NÃO pode mutar texto após submissão
      await workflowResolvers.DetranWorkflowMutation.submit(
        {},
        { id: draftId, comment: 'Submetido pelo autor' },
        { req: { user: userAuthor } }
      )
      const inReviewTamper = await workflowResolvers.DetranWorkflowMutation.saveDraft(
        {},
        {
          id: draftId,
          path: 'pops/exclusivo-autor',
          title: 'POP Adulterado Em Revisão',
          content: 'Alterado sem permissão de revisor'
        },
        { req: { user: userCoEditor } }
      )
      expect(inReviewTamper.responseResult.succeeded).toBe(false)
      expect(inReviewTamper.responseResult.slug).toBe('PermissionDeniedError')

      // Verifica que passar args.path falso não engana o checkAccess (sempre valida draft.path)
      const origCheckAccess = global.WIKI.auth.checkAccess
      const checkedPaths = []
      global.WIKI.auth.checkAccess = (user, perms, ctx) => {
        if (ctx && ctx.path) checkedPaths.push(ctx.path)
        return ctx && ctx.path === 'comunicados/publico'
      }
      try {
        const pathSpoofRes = await workflowResolvers.DetranWorkflowMutation.saveDraft(
          {},
          {
            id: draftId,
            path: 'comunicados/publico',
            title: 'Tentativa Path Spoof',
            content: 'Bypass'
          },
          { req: { user: userReviewer } }
        )
        expect(pathSpoofRes.responseResult.succeeded).toBe(false)
        expect(checkedPaths).toContain('pops/exclusivo-autor')
        expect(checkedPaths).not.toContain('comunicados/publico')
      } finally {
        global.WIKI.auth.checkAccess = origCheckAccess
      }

      const unchanged = await DetranWfDraft.query().findById(draftId)
      expect(unchanged.title).toBe('POP do Autor')
      expect(unchanged.state).toBe('in_review')
    })
  })

  describe('4. Escopo e Autoria em resolveComment', () => {
    test('bloqueia usuário terceiro sem vínculo ou perfil de revisão de resolver/reabrir comentário por ID', async () => {
      const draft = await DetranWfDraft.query().insert({
        path: 'pops/comentarios-privados',
        title: 'POP Comentários',
        content: 'Conteúdo base',
        state: 'in_review',
        authorId: userAuthor.id
      })
      const comment = await DetranWfComment.query().insert({
        draftId: draft.id,
        userId: userReviewer.id,
        body: 'Ajuste pendente',
        resolved: false
      })

      const unauthorizedResolve = await workflowResolvers.DetranWorkflowMutation.resolveComment(
        {},
        { id: comment.id, resolved: true },
        { req: { user: userCoEditor } }
      )
      expect(unauthorizedResolve.succeeded).toBe(false)
      expect(unauthorizedResolve.slug).toBe('PermissionDeniedError')

      const stillUnresolved = await DetranWfComment.query().findById(comment.id)
      expect(Boolean(stillUnresolved.resolved)).toBe(false)
    })
  })

  describe('5. Four-Eyes por E-mail e Guardião Atômico contra Race Condition na State Machine', () => {
    test('bloqueia Four-Eyes mesmo com outro user.id quando o e-mail coincide com o autor', async () => {
      const draft = await DetranWfDraft.query().insert({
        path: 'normativos/four-eyes-email',
        title: 'Normativo 4 Olhos Email',
        content: 'Minuta',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })
      draft.authorEmail = userAuthor.email

      await expect(
        stateMachine.executeTransition(draft, stateMachine.ACTIONS.PUBLISH, userAuthorAltAccount, { livePage: null })
      ).rejects.toThrow(FourEyesViolationError)
    })

    test('lança ConcurrencyConflictError em transição concorrente após mudança de estado no banco', async () => {
      const draftA = await DetranWfDraft.query().insert({
        path: 'comunicados/race-test',
        title: 'Race Test',
        content: 'Conteúdo',
        state: 'in_review',
        approvalMode: '1_level',
        authorId: userAuthor.id
      })
      const draftB = await DetranWfDraft.query().findById(draftA.id)

      // Primeira execução publica normalmente
      await stateMachine.executeTransition(draftA, stateMachine.ACTIONS.PUBLISH, userApprover, { livePage: null })

      // Segunda instância com snapshot antigo 'in_review' deve falhar atomicamente sem duplicar publicação
      draftB.state = 'in_review'
      await expect(
        stateMachine.executeTransition(draftB, stateMachine.ACTIONS.PUBLISH, userApprover, { livePage: null })
      ).rejects.toThrow(ConcurrencyConflictError)
    })
  })

  describe('6. Validação de Magic Bytes e Limpeza de Tempfile em POST /upload', () => {
    const uploadHandler = findPostHandler(uploadRouter, '/upload')

    test('rejeita arquivo HTML/texto disfarçado com extensão .png e mimetype image/png, removendo o tempfile', async () => {
      const uploadDir = path.resolve(process.cwd(), './data/uploads')
      fs.mkdirSync(uploadDir, { recursive: true })
      const fakePngPath = path.join(uploadDir, `fake_upload_${Date.now()}.tmp`)
      fs.writeFileSync(fakePngPath, '<html><script>alert(1)</script></html>', 'utf8')

      const resFake = createMockRes()
      await uploadHandler(
        {
          user: { id: 10, permissions: ['write:assets'] },
          files: [{ originalname: 'disguised.png', mimetype: 'image/png', size: 38, path: fakePngPath }]
        },
        resFake
      )

      expect(resFake.statusCode).toBe(400)
      expect(resFake.body.ok).toBe(false)
      expect(fs.existsSync(fakePngPath)).toBe(false)
      expect(global.WIKI.models.assets.upload).not.toHaveBeenCalled()
    })

    test('valida magic bytes reais para imagens raster (PNG, JPEG, GIF, WEBP, BMP) e bloqueia assinatura falsa', async () => {
      const { detectRasterImageMime } = require('../../../detran/upload/direct-upload')

      expect(detectRasterImageMime(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))).toBe('image/png')
      expect(detectRasterImageMime(Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]))).toBe('image/jpeg')
      expect(detectRasterImageMime(Buffer.from('GIF89a'))).toBe('image/gif')
      expect(detectRasterImageMime(Buffer.from('RIFF\x00\x00\x00\x00WEBP'))).toBe('image/webp')
      expect(detectRasterImageMime(Buffer.from([0x42, 0x4D, 0x00, 0x00]))).toBe('image/bmp')
      expect(detectRasterImageMime(Buffer.from('<svg onload="alert(1)"></svg>'))).toBeNull()

      // Spoofed base64 SVG disguised as image/png dataUrl must be rejected before creating files
      const fakeBase64 = Buffer.from('<script>alert(1)</script>').toString('base64')
      const resSpoofedDataUrl = createMockRes()
      await uploadHandler(
        {
          user: { id: 10, permissions: ['write:assets'] },
          body: { dataUrl: `data:image/png;base64,${fakeBase64}`, filename: 'evil.png' }
        },
        resSpoofedDataUrl
      )
      expect(resSpoofedDataUrl.statusCode).toBe(400)
      expect(resSpoofedDataUrl.body.ok).toBe(false)
      expect(global.WIKI.models.assets.upload).not.toHaveBeenCalled()
    })
  })
})
