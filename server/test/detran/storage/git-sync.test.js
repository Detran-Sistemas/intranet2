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
  verifyWebhookAuthorization,
  buildGitRemoteConfig,
  computeThreeWayActions
} = require('../../../detran/storage/git-sync-helpers')
const { createGitWebhookRouter } = require('../../../detran/storage/git-webhook-router')
const Page = require('../../../models/pages')
const DetranWfDraft = require('../../../models/detranWfDraft')
const DetranGitSyncState = require('../../../models/detranGitSyncState')
const workflowMigrator = require('../../../detran/workflow/migrator')
const gitStorage = require('../../../modules/storage/git/storage')

jest.setTimeout(90000)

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

  it('normalizes SSH and HTTP/basic Git remote URIs cleanly without invalid credentials formatting', () => {
    // SCP-style SSH URL while authType='basic' converts cleanly to HTTPS without leaving `:Detran-Sistemas`
    expect(buildGitRemoteConfig({
      authType: 'basic',
      repoUrl: 'git@github.com:Detran-Sistemas/intraDetran.git',
      basicUsername: 'cezar',
      basicPassword: 'secret@token'
    })).toEqual({
      authType: 'basic',
      remoteUrl: 'https://cezar:secret%40token@github.com/Detran-Sistemas/intraDetran.git',
      redactedUrl: 'https://cezar:***@github.com/Detran-Sistemas/intraDetran.git'
    })

    // Empty username & password in basic mode never produces `undefined:undefined@` or `:@`
    expect(buildGitRemoteConfig({
      authType: 'basic',
      repoUrl: 'git@github.com:Detran-Sistemas/intraDetran.git',
      basicUsername: undefined,
      basicPassword: ''
    })).toEqual({
      authType: 'basic',
      remoteUrl: 'https://github.com/Detran-Sistemas/intraDetran.git',
      redactedUrl: 'https://github.com/Detran-Sistemas/intraDetran.git'
    })

    // PAT-only in basic mode maps to `x-access-token:<PAT>`
    expect(buildGitRemoteConfig({
      authType: 'basic',
      repoUrl: 'https://github.com/Detran-Sistemas/intraDetran.git',
      basicPassword: 'ghp_test123'
    })).toEqual({
      authType: 'basic',
      remoteUrl: 'https://x-access-token:ghp_test123@github.com/Detran-Sistemas/intraDetran.git',
      redactedUrl: 'https://x-access-token:***@github.com/Detran-Sistemas/intraDetran.git'
    })

    // SSH mode keeps SSH URL or converts HTTPS to SCP SSH format
    expect(buildGitRemoteConfig({
      authType: 'ssh',
      repoUrl: 'https://github.com/Detran-Sistemas/intraDetran.git'
    }).remoteUrl).toBe('git@github.com:Detran-Sistemas/intraDetran.git')
    expect(buildGitRemoteConfig({
      authType: 'ssh',
      repoUrl: 'git@github.com:Detran-Sistemas/intraDetran.git'
    }).remoteUrl).toBe('git@github.com:Detran-Sistemas/intraDetran.git')
  })

  it('computes deterministic 3-way actions for offline additions, edits, and deletions without resurrecting obsolete files', () => {
    const mirroredAt = '2026-12-18T12:00:00.000Z'
    const inventoryPages = {
      'home.md': 'digest-home-v1',
      'deleted-in-git.md': 'digest-git-del-v1',
      'deleted-in-db.md': 'digest-db-del-v1',
      'edited-in-db.md': 'digest-db-edit-v1',
      'edited-in-git.md': 'digest-git-edit-v1',
      'conflict.md': 'digest-conf-v1',
      'db-del-vs-git-edit.md': 'digest-race-v1'
    }

    const dbPages = new Map([
      ['home.md', { digest: 'digest-home-v1', updatedAt: '2026-12-18T11:00:00.000Z' }],
      // deleted-in-git.md still in DB, unchanged since checkpoint
      ['deleted-in-git.md', { digest: 'digest-git-del-v1', updatedAt: '2026-12-18T11:00:00.000Z' }],
      // deleted-in-db.md removed from DB
      ['edited-in-db.md', { digest: 'digest-db-edit-v2', updatedAt: '2026-12-18T13:00:00.000Z' }],
      ['edited-in-git.md', { digest: 'digest-git-edit-v1', updatedAt: '2026-12-18T11:00:00.000Z' }],
      ['conflict.md', { digest: 'digest-conf-db', updatedAt: '2026-12-18T12:30:00.000Z' }],
      // created offline in DB
      ['new-in-db.md', { digest: 'digest-new-db', updatedAt: '2026-12-18T13:10:00.000Z' }]
    ])

    const gitFiles = new Map([
      ['home.md', { digest: 'digest-home-v1', commitAt: '2026-12-18T11:00:00.000Z' }],
      // deleted-in-git.md removed from Git
      // deleted-in-db.md untouched in Git since checkpoint
      ['deleted-in-db.md', { digest: 'digest-db-del-v1', commitAt: '2026-12-18T11:00:00.000Z' }],
      ['edited-in-db.md', { digest: 'digest-db-edit-v1', commitAt: '2026-12-18T11:00:00.000Z' }],
      ['edited-in-git.md', { digest: 'digest-git-edit-v2', commitAt: '2026-12-18T13:05:00.000Z' }],
      // Git commit is newer than DB edit on conflict.md
      ['conflict.md', { digest: 'digest-conf-git', commitAt: '2026-12-18T14:00:00.000Z' }],
      // Deleted from DB offline, but edited in Git AFTER checkpoint -> keep newer Git edit
      ['db-del-vs-git-edit.md', { digest: 'digest-race-v2', commitAt: '2026-12-18T13:20:00.000Z' }],
      // New file created in Git
      ['new-in-git.md', { digest: 'digest-new-git', commitAt: '2026-12-18T13:15:00.000Z' }]
    ])

    const actions = computeThreeWayActions({
      inventoryPages,
      dbPages,
      gitFiles,
      gitDelta: [
        { kind: 'deleted', relPath: 'deleted-in-git.md' },
        { kind: 'modified', relPath: 'edited-in-git.md' },
        { kind: 'modified', relPath: 'conflict.md' },
        { kind: 'modified', relPath: 'db-del-vs-git-edit.md' },
        { kind: 'added', relPath: 'new-in-git.md' }
      ],
      mirroredAt,
      canPull: true,
      canPush: true
    })

    expect(actions.deleteInDb).toEqual(['deleted-in-git.md'])
    expect(actions.deleteInGit).toEqual(['deleted-in-db.md'])
    expect(actions.exportToGit.sort()).toEqual(['edited-in-db.md', 'new-in-db.md'])
    expect(actions.importFromGit.sort()).toEqual([
      'conflict.md',
      'db-del-vs-git-edit.md',
      'edited-in-git.md',
      'new-in-git.md'
    ])
    expect(actions.conflicts).toEqual(expect.arrayContaining([
      expect.objectContaining({ relPath: 'conflict.md', winner: 'remote' }),
      expect.objectContaining({ relPath: 'db-del-vs-git-edit.md', winner: 'remote', reason: 'db_delete_vs_git_edit' })
    ]))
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
              isPrivate: Boolean(opts.isPrivate),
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
              isPrivate: Object.prototype.hasOwnProperty.call(opts, 'isPrivate') ? Boolean(opts.isPrivate) : Boolean(existing.isPrivate),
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
            where: (filter) => ({
              withGraphJoined: () => ({
                modifyGraph: () => Array.from(dbPages.values()).filter(p => {
                  if (filter && Object.prototype.hasOwnProperty.call(filter, 'isPrivate')) {
                    return Boolean(p.isPrivate) === Boolean(filter.isPrivate)
                  }
                  return true
                })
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

  it('mirrors outdated Git repo 1:1 from DB, excludes private pages, and preserves deletions across offline restarts', async () => {
    await DetranGitSyncState.query().delete()

    const mirrorRepoPath = path.join(tmpBase, 'mirror-repo')
    await fs.ensureDir(mirrorRepoPath)
    const runMirrorGit = (...args) => execFileSync('git', args, { cwd: mirrorRepoPath, encoding: 'utf8' }).trim()
    runMirrorGit('init')
    runMirrorGit('config', 'user.name', 'Legacy Dev')
    runMirrorGit('config', 'user.email', 'legacy@detran.mg.gov.br')
    runMirrorGit('checkout', '-b', 'main')

    await fs.outputFile(path.join(mirrorRepoPath, 'home.md'), '# Home Antiga\n\nDesatualizada há meses.\n', 'utf8')
    await fs.outputFile(path.join(mirrorRepoPath, 'obsoleto-meses-atras.md'), '# Obsoleto\n\nDeve sumir no espelho 1:1.\n', 'utf8')
    await fs.outputFile(path.join(mirrorRepoPath, 'pasta-velha', 'descontinuado.md'), '# Descontinuado\n\nTambém obsoleto.\n', 'utf8')
    runMirrorGit('add', '.')
    runMirrorGit('commit', '-m', 'docs: outdated repo snapshot from months ago')
    runMirrorGit('update-ref', 'refs/remotes/origin/main', runMirrorGit('rev-parse', 'HEAD'))

    // Populate current Intranet DB state (home atualizado, novas páginas e uma página privada)
    await global.WIKI.models.pages.createPage({
      path: 'home',
      locale: 'pt-br',
      title: 'Portal Intranet Detran-MG',
      description: 'Versão oficial atual',
      content: 'Conteúdo vigente na intranet.',
      tags: ['portal'],
      isPublished: true
    })
    await global.WIKI.models.pages.createPage({
      path: 'manual/atendimento',
      locale: 'pt-br',
      title: 'Manual de Atendimento',
      description: 'Guia atualizado',
      content: 'Fluxo de atendimento vigente.',
      tags: ['manual'],
      isPublished: true
    })
    await global.WIKI.models.pages.createPage({
      path: 'faq/duvidas',
      locale: 'pt-br',
      title: 'Perguntas Frequentes',
      description: 'FAQ',
      content: 'Resposta padrão.',
      tags: ['faq'],
      isPublished: true
    })
    const secretPage = await global.WIKI.models.pages.createPage({
      path: 'interno/restrito',
      locale: 'pt-br',
      title: 'Documento Privado',
      description: 'Restrito',
      content: 'Não deve ir ao Git.',
      isPublished: true,
      isPrivate: true
    })
    expect(secretPage.isPrivate).toBe(true)

    const mirrorGit = sgit(mirrorRepoPath)
    mirrorGit.fetch = async () => {}
    mirrorGit.pull = async () => {
      await mirrorGit.raw(['rebase', '--autostash', 'origin/main'])
    }
    mirrorGit.push = async () => {
      await mirrorGit.raw(['update-ref', 'refs/remotes/origin/main', 'HEAD'])
    }

    gitStorage.config = {
      authType: 'ssh',
      repoUrl: 'local',
      branch: 'main',
      defaultName: 'Intranet Bot',
      defaultEmail: 'intranet@detran.mg.gov.br',
      localRepoPath: mirrorRepoPath,
      alwaysNamespace: false,
      autoPush: false,
      reconcileOnBoot: true,
      initialSyncStrategy: 'mirror_db'
    }
    gitStorage.mode = 'sync'
    gitStorage.git = mirrorGit
    gitStorage.repoPath = mirrorRepoPath

    // 1. Run 1:1 exact mirror baseline DB -> Git
    await gitStorage.mirrorDbToGit()

    const trackedAfterMirror = runMirrorGit('ls-tree', '-r', '--name-only', 'origin/main')
      .split(/\r?\n/)
      .filter(Boolean)
      .sort()
    expect(trackedAfterMirror).toEqual([
      'faq/duvidas.md',
      'home.md',
      'manual/atendimento.md'
    ])
    expect(runMirrorGit('show', 'origin/main:home.md')).toContain('Conteúdo vigente na intranet.')
    expect(dbPages.has('pt-br:obsoleto-meses-atras')).toBe(false)
    expect(dbPages.has('pt-br:pasta-velha/descontinuado')).toBe(false)

    const checkpoint = await DetranGitSyncState.query().first()
    expect(checkpoint).toBeTruthy()
    expect(checkpoint.mirroredAt).toBeTruthy()
    expect(checkpoint.lastSyncedCommit).toBe(runMirrorGit('rev-parse', 'origin/main'))

    // 2. Online toggle of an active page to private (`isPrivate: true`) removes it from Git
    const publicTemp = await global.WIKI.models.pages.createPage({
      path: 'normativos/temporario',
      locale: 'pt-br',
      title: 'Normativo Temporário',
      content: 'Visível inicialmente.',
      isPublished: true
    })
    await gitStorage.created(publicTemp)
    await gitStorage.sync()
    expect(runMirrorGit('ls-tree', '-r', '--name-only', 'origin/main')).toContain('normativos/temporario.md')

    publicTemp.isPrivate = true
    await gitStorage.updated(publicTemp)
    await gitStorage.sync()
    expect(runMirrorGit('ls-tree', '-r', '--name-only', 'origin/main')).not.toContain('normativos/temporario.md')

    // 3. Simulate offline divergence before restart:
    //    - DB deletes `manual/atendimento` and creates `rh/escala-offline`
    //    - Git deletes `faq/duvidas.md` and adds `ti/remoto-novo.md`
    dbPages.delete('pt-br:manual/atendimento')
    await global.WIKI.models.pages.createPage({
      path: 'rh/escala-offline',
      locale: 'pt-br',
      title: 'Escala Offline',
      content: 'Criada no front antes de sincronizar.',
      isPublished: true
    })

    const prevTip = runMirrorGit('rev-parse', 'origin/main')
    runMirrorGit('checkout', '-B', 'remote-work', prevTip)
    runMirrorGit('rm', 'faq/duvidas.md')
    await fs.outputFile(
      path.join(mirrorRepoPath, 'ti', 'remoto-novo.md'),
      '---\ntitle: Guia Remoto Novo\n---\n\nCriado diretamente no Git.\n',
      'utf8'
    )
    runMirrorGit('add', 'ti/remoto-novo.md')
    runMirrorGit('commit', '-m', 'docs: offline git delete and add')
    runMirrorGit('update-ref', 'refs/remotes/origin/main', runMirrorGit('rev-parse', 'HEAD'))
    runMirrorGit('checkout', 'main')

    // Boot 3-way reconciliation syncs everything 1:1 without resurrecting either side's deleted files
    await gitStorage.reconcileBootState()

    expect(dbPages.has('pt-br:faq/duvidas')).toBe(false)
    expect(dbPages.has('pt-br:manual/atendimento')).toBe(false)
    expect(dbPages.has('pt-br:rh/escala-offline')).toBe(true)
    expect(dbPages.get('pt-br:ti/remoto-novo')).toBeTruthy()
    expect(dbPages.get('pt-br:ti/remoto-novo').title).toBe('Guia Remoto Novo')

    const finalOriginFiles = runMirrorGit('ls-tree', '-r', '--name-only', 'origin/main')
      .split(/\r?\n/)
      .filter(Boolean)
      .sort()
    expect(finalOriginFiles).toEqual([
      'home.md',
      'rh/escala-offline.md',
      'ti/remoto-novo.md'
    ])
  })
})
