jest.mock('node:buffer', () => require('buffer'), { virtual: true })
jest.mock('node:events', () => require('events'), { virtual: true })
jest.mock('node:path', () => require('path'), { virtual: true })
jest.mock('node:stream', () => require('stream'), { virtual: true })
jest.mock('node:stream/promises', () => require('stream/promises'), { virtual: true })

const { EventEmitter } = require('events')
const { Readable } = require('stream')
const { execFileSync } = require('child_process')
const crypto = require('crypto')
const path = require('path')
const os = require('os')
const fs = require('fs-extra')
const express = require('express')
const sgit = require('simple-git')
const Knex = require('knex')
const { Model } = require('objection')

const {
  normalizeRelPath,
  shouldIgnoreRepoFile,
  parseTagsList,
  extractMarkdownTitleFallback,
  resolveImportWorkflowAction,
  sanitizeGitAuthor,
  formatYamlFrontmatterScalar,
  parseGitNameStatusZ,
  buildContentDigest,
  resolveConflictWinner,
  verifyWebhookAuthorization
} = require('../../../detran/storage/git-sync-helpers')
const { createGitWebhookRouter } = require('../../../detran/storage/git-webhook-router')
const Page = require('../../../models/pages')
const DetranWfDraft = require('../../../models/detranWfDraft')
const workflowMigrator = require('../../../detran/workflow/migrator')
const gitStorage = require('../../../modules/storage/git/storage')

jest.setTimeout(30000)

function createWebhookTestApp(router) {
  const app = express()
  app.use(express.json({
    verify: (req, res, buf) => {
      if (buf && buf.length > 0) req.rawBody = buf
    }
  }))
  app.use('/api/detran/storage/git', router)
  return app
}

function dispatchJson(app, { method = 'POST', url = '/', body = {}, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const rawStr = typeof body === 'string' ? body : JSON.stringify(body)
    const rawBuf = Buffer.from(rawStr, 'utf8')
    const req = new Readable({ read () {} })
    req.method = method.toUpperCase()
    req.url = url
    req.originalUrl = url
    req.headers = {
      'content-type': 'application/json',
      'content-length': String(rawBuf.length),
      ...headers
    }
    req.connection = { remoteAddress: '127.0.0.1', destroy: () => {} }
    req.socket = req.connection
    req.destroy = () => {}
    req.ip = '127.0.0.1'

    const chunks = []
    const res = new EventEmitter()
    res.statusCode = 200
    res.locals = {}
    res._headers = {}
    res.setHeader = (k, v) => { res._headers[String(k).toLowerCase()] = v }
    res.getHeader = (k) => res._headers[String(k).toLowerCase()]
    res.removeHeader = (k) => { delete res._headers[String(k).toLowerCase()] }
    res.set = res.setHeader
    res.status = (code) => { res.statusCode = code; return res }
    res.write = (chunk) => { chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))) }
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
      const rawBody = Buffer.concat(chunks).toString('utf8')
      let parsed = rawBody
      try { parsed = rawBody ? JSON.parse(rawBody) : null } catch {}
      resolve({ status: res.statusCode, body: parsed })
    }
    res.json = (obj) => {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(obj))
      return res
    }
    res.send = (val) => res.end(val)

    app.handle(req, res, (err) => {
      if (err) reject(err)
      else resolve({ status: 404, body: null })
    })

    req.push(rawBuf)
    req.push(null)
  })
}

describe('detran/storage/git-sync-helpers', () => {
  it('filters repository boilerplate and dotfiles while keeping valid subdirectories', () => {
    expect(normalizeRelPath('.\\ti\\manual.md')).toBe('ti/manual.md')
    expect(shouldIgnoreRepoFile('.git/config')).toBe(true)
    expect(shouldIgnoreRepoFile('.github/workflows/deploy.yml')).toBe(true)
    expect(shouldIgnoreRepoFile('README.md')).toBe(true)
    expect(shouldIgnoreRepoFile('LICENSE')).toBe(true)
    expect(shouldIgnoreRepoFile('node_modules/pkg/index.md')).toBe(true)
    expect(shouldIgnoreRepoFile('ti/manual.md')).toBe(false)
    expect(shouldIgnoreRepoFile('normativos/README.md')).toBe(false)
  })

  it('parses flexible YAML tag arrays and comma strings', () => {
    expect(parseTagsList(undefined)).toBeNull()
    expect(parseTagsList(null)).toBeNull()
    expect(parseTagsList(['cnh', 'manual', 'cnh'])).toEqual(['cnh', 'manual'])
    expect(parseTagsList([{ tag: 'rh' }, { title: 'folha' }])).toEqual(['rh', 'folha'])
    expect(parseTagsList('detran, mg, detran')).toEqual(['detran', 'mg'])
    expect(parseTagsList('')).toEqual([])
  })

  it('infers title from first Markdown H1 outside code fences or falls back to path slug', () => {
    const mdWithCode = '```bash\n# comment\n```\n\n# Guia Oficial {#intro}\nTexto'
    expect(extractMarkdownTitleFallback(mdWithCode, { path: 'ti/guia' })).toBe('Guia Oficial')
    expect(extractMarkdownTitleFallback('Sem cabeçalho', { path: 'normativos/portaria-01' })).toBe('portaria-01')
  })

  it('resolves workflow import mode (publish by default, draft when opted-in)', () => {
    expect(resolveImportWorkflowAction({})).toEqual({ mode: 'publish', isPublished: true })
    expect(resolveImportWorkflowAction({ published: true })).toEqual({ mode: 'publish', isPublished: true })
    expect(resolveImportWorkflowAction({ published: false })).toEqual({ mode: 'draft', isPublished: false })
    expect(resolveImportWorkflowAction({ workflow: 'draft' })).toEqual({ mode: 'draft', isPublished: false })
  })

  it('sanitizes invalid or incomplete Git author fields safely', () => {
    expect(sanitizeGitAuthor({ name: '"Maria"\nSilva', email: '' })).toEqual({
      name: 'Maria Silva',
      email: 'intranet@detran.mg.gov.br',
      formatted: 'Maria Silva <intranet@detran.mg.gov.br>'
    })
    expect(sanitizeGitAuthor({ name: 'Cézar', email: 'cezar@detran.mg.gov.br' })).toEqual({
      name: 'Cézar',
      email: 'cezar@detran.mg.gov.br',
      formatted: 'Cézar <cezar@detran.mg.gov.br>'
    })
  })

  it('formats simple YAML values plainly and quotes special YAML values cleanly', () => {
    expect(formatYamlFrontmatterScalar('PAGE TITLE')).toBe('PAGE TITLE')
    expect(formatYamlFrontmatterScalar('Manual: CNH #2')).toBe('"Manual: CNH #2"')
    expect(formatYamlFrontmatterScalar('Test --> break', { htmlSafe: true })).toBe('"Test --\\u003e break"')
  })

  it('parses NUL-delimited git diff --name-status -M -z including renames and spaces', () => {
    const rawZ = 'A\0ti/novo guia.md\0R100\0antigo/doc.md\0novo/doc.md\0D\0obsoleto.md\0M\0home.md\0'
    expect(parseGitNameStatusZ(rawZ)).toEqual([
      { status: 'A', kind: 'added', oldPath: 'ti/novo guia.md', relPath: 'ti/novo guia.md' },
      { status: 'R100', kind: 'renamed', oldPath: 'antigo/doc.md', relPath: 'novo/doc.md' },
      { status: 'D', kind: 'deleted', oldPath: 'obsoleto.md', relPath: 'obsoleto.md' },
      { status: 'M', kind: 'modified', oldPath: 'home.md', relPath: 'home.md' }
    ])
  })

  it('resolves conflicts deterministically by digest and timestamps', () => {
    const d1 = buildContentDigest({ title: 'Doc', content: 'Texto 1\r\n', tags: ['b', 'a'] })
    const d2 = buildContentDigest({ title: 'Doc', content: 'Texto 1\n', tags: ['a', 'b'] })
    expect(d1).toBe(d2)

    expect(resolveConflictWinner({ localDigest: d1, remoteDigest: d2 }).winner).toBe('identical')
    expect(resolveConflictWinner({
      localDigest: 'aaa',
      remoteDigest: 'bbb',
      localUpdatedAt: '2026-12-18T12:00:00Z',
      remoteCommitAt: '2026-12-18T10:00:00Z'
    }).winner).toBe('local')
    expect(resolveConflictWinner({
      localDigest: 'aaa',
      remoteDigest: 'bbb',
      localUpdatedAt: '2026-12-18T10:00:00Z',
      remoteCommitAt: '2026-12-18T12:00:00Z'
    }).winner).toBe('remote')
  })

  it('enforces HMAC-SHA256 / token verification on webhook payloads', () => {
    const secret = 'detran-super-secret-2026'
    const payload = Buffer.from(JSON.stringify({ ref: 'refs/heads/main' }), 'utf8')
    const validSig = `sha256=${crypto.createHmac('sha256', secret).update(payload).digest('hex')}`

    expect(verifyWebhookAuthorization({ rawBody: payload, headers: {}, configuredSecret: '' })).toEqual({
      ok: false,
      status: 403,
      reason: 'webhook_not_configured'
    })
    expect(verifyWebhookAuthorization({
      rawBody: payload,
      headers: { 'x-hub-signature-256': validSig },
      configuredSecret: secret
    })).toEqual({
      ok: true,
      status: 200,
      reason: 'hmac_sha256_verified'
    })
    expect(verifyWebhookAuthorization({
      rawBody: payload,
      headers: { 'x-hub-signature-256': 'sha256=deadbeef' },
      configuredSecret: secret
    }).ok).toBe(false)
    expect(verifyWebhookAuthorization({
      rawBody: payload,
      headers: { 'x-webhook-token': secret },
      configuredSecret: secret
    }).ok).toBe(true)
  })
})

describe('detran/storage/git-webhook-router', () => {
  it('verifies GitHub HMAC, skips non-matching branches, and triggers serialized sync on push', async () => {
    const syncMock = jest.fn().mockResolvedValue({ beforeHead: 'aaa', afterHead: 'bbb' })
    const statusMock = jest.fn().mockResolvedValue()
    const secret = 'webhook-hmac-secret-123'

    const router = createGitWebhookRouter({
      getGitTarget: () => ({
        key: 'git',
        isEnabled: true,
        fn: {
          config: { branch: 'main', webhookSecret: secret },
          sync: syncMock
        }
      }),
      updateStorageStatus: statusMock
    })
    const app = createWebhookTestApp(router)

    // Invalid signature -> 401
    const denied = await dispatchJson(app, {
      url: '/api/detran/storage/git/webhook',
      body: { ref: 'refs/heads/main' },
      headers: { 'x-hub-signature-256': 'sha256=0000' }
    })
    expect(denied.status).toBe(401)
    expect(syncMock).not.toHaveBeenCalled()

    // Valid HMAC on different branch -> skipped cleanly
    const otherPayload = JSON.stringify({ ref: 'refs/heads/dev' })
    const otherSig = `sha256=${crypto.createHmac('sha256', secret).update(otherPayload).digest('hex')}`
    const skipped = await dispatchJson(app, {
      url: '/api/detran/storage/git/webhook',
      body: otherPayload,
      headers: { 'x-hub-signature-256': otherSig, 'x-github-event': 'push' }
    })
    expect(skipped.status).toBe(200)
    expect(skipped.body.skipped).toBe(true)
    expect(syncMock).not.toHaveBeenCalled()

    // Valid HMAC on main -> executes sync
    const mainPayload = JSON.stringify({ ref: 'refs/heads/main' })
    const mainSig = `sha256=${crypto.createHmac('sha256', secret).update(mainPayload).digest('hex')}`
    const synced = await dispatchJson(app, {
      url: '/api/detran/storage/git/webhook',
      body: mainPayload,
      headers: { 'x-hub-signature-256': mainSig, 'x-github-event': 'push' }
    })
    expect(synced.status).toBe(200)
    expect(synced.body.synced).toBe(true)
    expect(syncMock).toHaveBeenCalledTimes(1)
    expect(statusMock).toHaveBeenCalledWith('operational', '')

    // Manual /sync blocks anonymous/non-admin callers
    const manualDenied = await dispatchJson(app, {
      url: '/api/detran/storage/git/sync',
      body: {}
    })
    expect(manualDenied.status).toBe(403)
  })
})

describe('detran/storage/git-integration (real Git repo + conflict resolution + draft workflow)', () => {
  let tmpBase
  let serverRepoPath
  let knex
  let originalWiki
  let dbPages

  beforeAll(async () => {
    tmpBase = await fs.mkdtemp(path.join(os.tmpdir(), 'detran-git-sync-'))
    serverRepoPath = path.join(tmpBase, 'server-repo')
    await fs.ensureDir(serverRepoPath)

    // Initialize real local repository + simulated remote tracking branch `refs/remotes/origin/main`
    const runGit = (...args) => execFileSync('git', args, { cwd: serverRepoPath, encoding: 'utf8' }).trim()
    runGit('init')
    runGit('config', 'user.name', 'Dev Tester')
    runGit('config', 'user.email', 'dev@detran.mg.gov.br')
    runGit('checkout', '-b', 'main')

    await fs.outputFile(path.join(serverRepoPath, 'home.md'), '# Portal Inicial\n\nConteúdo inicial do Git.\n', 'utf8')
    runGit('add', 'home.md')
    runGit('commit', '-m', 'docs: initial home')
    runGit('update-ref', 'refs/remotes/origin/main', runGit('rev-parse', 'HEAD'))

    knex = Knex({
      client: 'sqlite3',
      connection: { filename: ':memory:' },
      useNullAsDefault: true
    })
    Model.knex(knex)
    await workflowMigrator.up(knex)
  })

  beforeEach(() => {
    originalWiki = global.WIKI
    dbPages = new Map()

    const pageHelper = require('../../../helpers/page')
    global.WIKI = {
      ROOTPATH: tmpBase,
      SERVERPATH: path.resolve(__dirname, '../../..'),
      config: {
        dataPath: path.relative(tmpBase, tmpBase) || '.',
        lang: { code: 'pt-br', namespaces: ['pt-br'], namespacing: false }
      },
      logger: {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn()
      },
      models: {
        knex,
        users: {
          getRootUser: async () => ({ id: 1, name: 'Root', email: 'root@detran.mg.gov.br' })
        },
        editors: {
          getDefaultEditor: async () => 'markdown'
        },
        storage: {
          query: () => ({ patch: () => ({ where: async () => 1 }) })
        },
        pages: {
          parseMetadata: Page.parseMetadata,
          getPageFromDb: async ({ path: pPath, locale }) => {
            return dbPages.get(`${locale}:${pPath}`) || null
          },
          createPage: async (opts) => {
            const pObj = {
              id: dbPages.size + 1,
              path: opts.path,
              localeCode: opts.locale,
              title: opts.title,
              description: opts.description || '',
              content: opts.content,
              contentType: 'markdown',
              editorKey: opts.editor || 'markdown',
              isPublished: opts.isPublished !== false,
              tags: (opts.tags || []).map(t => ({ tag: t })),
              hash: `h_${opts.path}`,
              updatedAt: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              injectMetadata() {
                return pageHelper.injectPageMetadata(this)
              }
            }
            dbPages.set(`${opts.locale}:${opts.path}`, pObj)
            return pObj
          },
          updatePage: async (opts) => {
            const existing = Array.from(dbPages.values()).find(p => p.id === opts.id)
            if (!existing) throw new Error('Not found')
            Object.assign(existing, {
              title: opts.title,
              description: opts.description,
              content: opts.content,
              isPublished: opts.isPublished !== false,
              tags: (opts.tags || []).map(t => ({ tag: t })),
              updatedAt: new Date().toISOString()
            })
            return existing
          },
          deletePage: async ({ path: pPath, locale }) => {
            if (!dbPages.has(`${locale}:${pPath}`)) {
              const err = new Error('Not found')
              err.name = 'PageNotFound'
              throw err
            }
            dbPages.delete(`${locale}:${pPath}`)
          },
          movePage: async () => {},
          query: () => ({
            where: () => ({
              withGraphJoined: () => ({
                modifyGraph: () => Array.from(dbPages.values())
              })
            })
          })
        }
      }
    }

    gitStorage.unscheduleBackgroundPush()
    gitStorage._opQueue = Promise.resolve()
    gitStorage.git = null
  })

  afterEach(() => {
    if (gitStorage && typeof gitStorage.unscheduleBackgroundPush === 'function') {
      gitStorage.unscheduleBackgroundPush()
    }
    global.WIKI = originalWiki
  })

  afterAll(async () => {
    if (knex) await knex.destroy()
    const trashDest = path.join(path.resolve(__dirname, '../../../../.trash'), `jest-git-sync-${Date.now()}`)
    await fs.ensureDir(path.dirname(trashDest))
    await fs.move(tmpBase, trashDest, { overwrite: true }).catch(() => {})
  })

  it('reconciles boot state, imports plain/YAML-array/draft Markdown, handles empty author/missing delete, and auto-resolves rebase conflicts', async () => {
    const runGit = (...args) => execFileSync('git', args, { cwd: serverRepoPath, encoding: 'utf8' }).trim()
    const serverGit = sgit(serverRepoPath)

    // Wire local-transport shims so `simple-git` fetch/pull/push run real `git rebase` against `refs/remotes/origin/main` without spawning MSYS sh.exe
    serverGit.fetch = async () => {}
    serverGit.pull = async () => {
      await serverGit.raw(['rebase', '--autostash', 'origin/main'])
    }
    serverGit.push = async () => {
      await serverGit.raw(['update-ref', 'refs/remotes/origin/main', 'HEAD'])
    }

    gitStorage.config = {
      authType: 'ssh',
      repoUrl: 'local',
      branch: 'main',
      defaultName: 'Intranet Bot',
      defaultEmail: 'intranet@detran.mg.gov.br',
      localRepoPath: serverRepoPath,
      alwaysNamespace: false,
      autoPush: false,
      reconcileOnBoot: true
    }
    gitStorage.mode = 'sync'
    gitStorage.git = serverGit
    gitStorage.repoPath = serverRepoPath

    // 1. Boot reconciliation imports remote home.md without frontmatter
    const bootRes = await gitStorage.reconcileBootState()
    expect(bootRes.imported).toBe(1)
    expect(dbPages.get('pt-br:home').title).toBe('Portal Inicial')

    // 2. Simulate remote commits on `origin/main` (2-letter `ti/` folder, YAML tag array, `workflow: draft`)
    const baseTip = runGit('rev-parse', 'origin/main')
    runGit('checkout', '-B', 'remote-work', baseTip)
    await fs.outputFile(
      path.join(serverRepoPath, 'ti', 'manual-vpn.md'),
      '---\ntitle: "Manual: Acesso VPN"\ntags:\n  - ti\n  - vpn\n---\n\nPasso 1: Conectar.\n',
      'utf8'
    )
    await fs.outputFile(
      path.join(serverRepoPath, 'normativos', 'rascunho-portaria.md'),
      '---\ntitle: Portaria em Revisão\nworkflow: draft\ntags: [normativo, portaria]\n---\n\nTexto provisório.\n',
      'utf8'
    )
    runGit('add', 'ti/manual-vpn.md', 'normativos/rascunho-portaria.md')
    runGit('commit', '-m', 'docs: batch create ti manual and draft normativo')
    runGit('update-ref', 'refs/remotes/origin/main', runGit('rev-parse', 'HEAD'))
    runGit('checkout', 'main')

    await gitStorage.sync()

    expect(dbPages.get('pt-br:ti/manual-vpn')).toBeTruthy()
    expect(dbPages.get('pt-br:ti/manual-vpn').title).toBe('Manual: Acesso VPN')
    expect(dbPages.get('pt-br:ti/manual-vpn').tags.map(t => t.tag)).toEqual(['ti', 'vpn'])

    // `workflow: draft` creates a DetranWfDraft and leaves published `pages` clean
    expect(dbPages.get('pt-br:normativos/rascunho-portaria')).toBeUndefined()
    const createdDraft = await DetranWfDraft.query().where({ path: 'normativos/rascunho-portaria', locale: 'pt-br' }).first()
    expect(createdDraft).toBeTruthy()
    expect(createdDraft.state).toBe('draft')
    expect(createdDraft.title).toBe('Portaria em Revisão')

    // 3. Frontend creates a page with empty author email and colon in title
    const frontPage = await global.WIKI.models.pages.createPage({
      path: 'rh/ferias',
      locale: 'pt-br',
      title: 'RH: Férias 2026',
      description: 'Regras gerais',
      content: 'Solicite com 30 dias.',
      tags: ['rh'],
      isPublished: true
    })
    frontPage.authorName = 'Servidor Sem Email'
    frontPage.authorEmail = ''
    await gitStorage.created(frontPage)

    // Deleting an untracked file from front safely does not throw
    await gitStorage.deleted({
      path: 'nao/existe',
      localeCode: 'pt-br',
      contentType: 'markdown',
      authorName: 'Tester',
      authorEmail: ''
    })

    // 4. Create divergent conflicting commits: Front updates home.md with older timestamp, remote updates home.md LATER
    const liveHome = dbPages.get('pt-br:home')
    liveHome.content = 'Edição antiga do Front'
    liveHome.updatedAt = new Date(Date.now() - 60000).toISOString()
    await gitStorage.updated(liveHome)

    await new Promise(resolve => setTimeout(resolve, 1100))
    const remoteBase = runGit('rev-parse', 'origin/main')
    runGit('checkout', '-B', 'remote-work', remoteBase)
    await fs.outputFile(path.join(serverRepoPath, 'home.md'), '# Portal Inicial\n\nEdição mais recente no Git.\n', 'utf8')
    runGit('add', 'home.md')
    runGit('commit', '-m', 'docs: update home from Git newer')
    runGit('update-ref', 'refs/remotes/origin/main', runGit('rev-parse', 'HEAD'))
    runGit('checkout', 'main')

    // Sync resolves conflict deterministically (remote newer wins) without throwing and updates both DB and origin/main
    await expect(gitStorage.sync()).resolves.toBeTruthy()
    expect(dbPages.get('pt-br:home').content).toContain('Edição mais recente no Git.')
    expect(runGit('show', 'origin/main:rh/ferias.md')).toContain('RH: Férias 2026')
  })
})
