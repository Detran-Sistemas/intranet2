const path = require('path')
const sgit = require('simple-git')
const fs = require('fs-extra')
const _ = require('lodash')
const { pipeline } = require('stream/promises')
const { Transform } = require('stream')
const klaw = require('klaw')
const os = require('os')

const pageHelper = require('../../../helpers/page')
const assetHelper = require('../../../helpers/asset')
const commonDisk = require('../disk/common')
const DetranGitSyncState = require('../../../models/detranGitSyncState')
const { logSecurityAuditEvent } = require('../../../helpers/security-audit-logger')
const {
  normalizeRelPath,
  shouldIgnoreRepoFile,
  sanitizeGitAuthor,
  parseGitNameStatusZ,
  buildContentDigest,
  resolveConflictWinner,
  parseTagsList,
  buildGitRemoteConfig,
  computeThreeWayActions
} = require('../../../detran/storage/git-sync-helpers')

/* global WIKI */

const AUTO_PUSH_DEBOUNCE_MS = 2000

module.exports = {
  git: null,
  repoPath: (typeof WIKI !== 'undefined' && WIKI.ROOTPATH && WIKI.config && WIKI.config.dataPath) ?
    path.resolve(WIKI.ROOTPATH, WIKI.config.dataPath, 'repo') :
    path.resolve(process.cwd(), 'data', 'repo'),
  _opQueue: Promise.resolve(),
  _pushTimer: null,

  enqueueOp(opName, fn) {
    const run = async () => {
      return fn()
    }
    const next = this._opQueue.then(run, run)
    this._opQueue = next.catch(() => {})
    return next
  },

  unscheduleBackgroundPush() {
    if (this._pushTimer) {
      clearTimeout(this._pushTimer)
      this._pushTimer = null
    }
  },

  scheduleBackgroundPush(delayMs = AUTO_PUSH_DEBOUNCE_MS) {
    const autoPushEnabled = !this.config || this.config.autoPush !== false
    const canPushMode = _.includes(['sync', 'push'], this.mode)
    if (!autoPushEnabled || !canPushMode || !this.git) {
      return
    }
    this.unscheduleBackgroundPush()
    this._pushTimer = setTimeout(() => {
      this._pushTimer = null
      this.enqueueOp('autoPush', async () => {
        try {
          await this._performSyncInternal({ skipImport: false, source: 'auto_push' })
          if (WIKI.models && WIKI.models.storage) {
            await WIKI.models.storage.query().patch({
              state: {
                status: 'operational',
                message: '',
                lastAttempt: new Date().toISOString()
              }
            }).where('key', 'git')
          }
        } catch (err) {
          WIKI.logger.warn(`(STORAGE/GIT) Background auto-push deferred: ${err.message}`)
        }
      }).catch(() => {})
    }, Math.max(100, Number(delayMs) || AUTO_PUSH_DEBOUNCE_MS))
    if (typeof this._pushTimer.unref === 'function') {
      this._pushTimer.unref()
    }
  },

  getCheckpointKey() {
    const branch = String((this.config && this.config.branch) || 'main').trim()
    return `git:${branch}`
  },

  async loadCheckpoint() {
    try {
      if (!DetranGitSyncState || typeof DetranGitSyncState.query !== 'function' || !DetranGitSyncState.knex()) {
        return null
      }
      const row = await DetranGitSyncState.query().where('key', this.getCheckpointKey()).first()
      if (!row) return null
      let inventory = { pages: {}, assets: [] }
      if (row.inventoryJson) {
        try {
          const parsed = JSON.parse(row.inventoryJson)
          if (parsed && typeof parsed === 'object') {
            inventory = {
              pages: parsed.pages && typeof parsed.pages === 'object' ? parsed.pages : {},
              assets: Array.isArray(parsed.assets) ? parsed.assets : []
            }
          }
        } catch {}
      }
      return {
        ...row,
        inventory
      }
    } catch {
      return null
    }
  },

  async collectDbPagesSnapshot() {
    const dbPages = await WIKI.models.pages.query()
      .where({ isPrivate: false })
      .withGraphJoined('tags')
      .modifyGraph('tags', builder => builder.select('tag', 'title'))

    const dbMap = new Map()
    const inventoryPages = {}
    for (const p of (Array.isArray(dbPages) ? dbPages : [])) {
      if (!p) continue
      const rel = this.resolvePageFileName(p)
      const digest = buildContentDigest({
        title: p.title,
        description: p.description,
        content: p.content,
        tags: (p.tags || []).map(t => t.tag),
        isPublished: p.isPublished
      })
      dbMap.set(rel, {
        relPath: rel,
        digest,
        updatedAt: p.updatedAt,
        page: p
      })
      inventoryPages[rel] = digest
    }
    return { dbMap, inventoryPages }
  },

  async persistCheckpoint({ commitHash = null, mirroredAt = null, inventoryPages = null } = {}) {
    try {
      if (!DetranGitSyncState || typeof DetranGitSyncState.query !== 'function' || !DetranGitSyncState.knex()) {
        return null
      }
      const branch = String((this.config && this.config.branch) || 'main').trim()
      const key = this.getCheckpointKey()
      const resolvedCommit = commitHash || (await this.getHeadCommitHash())
      let pagesObj = inventoryPages
      if (!pagesObj && typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.pages) {
        const snap = await this.collectDbPagesSnapshot()
        pagesObj = snap.inventoryPages
      }
      const existing = await DetranGitSyncState.query().where('key', key).first()
      const inventoryJson = JSON.stringify({
        pages: pagesObj || (existing && existing.inventoryJson ? (JSON.parse(existing.inventoryJson).pages || {}) : {}),
        assets: []
      })
      const payload = {
        branch,
        lastSyncedCommit: resolvedCommit || (existing && existing.lastSyncedCommit) || null,
        mirroredAt: mirroredAt || (existing && existing.mirroredAt) || new Date().toISOString(),
        inventoryJson
      }
      if (existing) {
        return DetranGitSyncState.query().patchAndFetchById(existing.id, payload)
      }
      return DetranGitSyncState.query().insertAndFetch({
        key,
        ...payload
      })
    } catch (err) {
      if (typeof WIKI !== 'undefined' && WIKI.logger) {
        WIKI.logger.warn(`(STORAGE/GIT) Could not persist sync checkpoint: ${err.message}`)
      }
      return null
    }
  },

  async isAncestorCommit(ancestorSha, headSha) {
    if (!ancestorSha || !headSha || !this.git) return false
    try {
      await this.git.raw(['merge-base', '--is-ancestor', ancestorSha, headSha])
      return true
    } catch {
      return false
    }
  },

  async getLocalRepoFileDatesAndDigests() {
    const repoFiles = []
    await pipeline(
      klaw(this.repoPath, {
        filter: f => !_.includes(f, `${path.sep}.git`) && !_.endsWith(f, '.git')
      }),
      new Transform({
        objectMode: true,
        transform: (file, enc, cb) => {
          const relPath = normalizeRelPath(file.path.substr(this.repoPath.length + 1))
          if (!file.stats.isDirectory() && file.stats.size > 0 && !shouldIgnoreRepoFile(relPath)) {
            repoFiles.push({ relPath, fullPath: file.path })
          }
          cb()
        }
      })
    )

    const gitFiles = new Map()
    const nonPageFiles = []
    for (const item of repoFiles) {
      const contentType = pageHelper.getContentType(item.relPath)
      if (!contentType) {
        nonPageFiles.push(item)
        continue
      }
      try {
        const raw = await fs.readFile(item.fullPath, 'utf8')
        const pageData = WIKI.models.pages.parseMetadata(raw, contentType)
        const contentPath = pageHelper.getPagePath(item.relPath)
        const commitAt = await this.getRemoteFileCommitTimestamp(item.relPath)
        const parsedTags = parseTagsList(pageData.tags)
        const digest = buildContentDigest({
          title: pageData.title || '',
          description: pageData.description || '',
          content: pageData.content || '',
          tags: parsedTags || [],
          isPublished: pageData.published !== undefined ? pageData.published : true
        })
        gitFiles.set(item.relPath, {
          relPath: item.relPath,
          fullPath: item.fullPath,
          raw,
          contentType,
          contentPath,
          pageData,
          digest,
          commitAt
        })
      } catch (err) {
        if (typeof WIKI !== 'undefined' && WIKI.logger) {
          WIKI.logger.warn(`(STORAGE/GIT) Failed scanning ${item.relPath}: ${err.message}`)
        }
      }
    }
    return { gitFiles, nonPageFiles }
  },

  async commitAndPushReconciled(commitMsg) {
    if (await this.hasPendingChanges()) {
      const author = this.resolveAuthor(this.config.defaultName, this.config.defaultEmail)
      await this.git.raw(['add', '-A'])
      if (await this.hasPendingChanges()) {
        await this.git.commit(commitMsg, undefined, {
          '--author': author.formatted
        })
        if (_.includes(['sync', 'push'], this.mode)) {
          await this.pushToOrigin()
        }
      }
    }
  },

  async _executeMirrorDbToGitInternal({ source = 'manual' } = {}) {
    if (!this.git) {
      throw new Error('Git storage is not initialized.')
    }
    if (!_.includes(['sync', 'push'], this.mode)) {
      throw new Error('Mirror Intranet -> Git requires mode sync or push.')
    }
    if (typeof WIKI === 'undefined' || !WIKI.models || !WIKI.models.pages) {
      return { exported: 0, removedObsolete: 0, assetsExported: 0 }
    }

    WIKI.logger.info(`(STORAGE/GIT) Executing exact 1:1 mirror Intranet -> Git (${source})...`)

    // Fetch latest remote refs and cleanly rebase/align working branch so push never conflicts
    const rootUser = await WIKI.models.users.getRootUser()
    await this.pullWithSafeRebase(rootUser).catch(() => {})

    const { dbMap, inventoryPages } = await this.collectDbPagesSnapshot()
    const validDbPaths = new Set(dbMap.keys())

    // Collect DB assets if available
    const assetPayloads = new Map()
    if (WIKI.models.assetFolders && typeof WIKI.models.assetFolders.getAllPaths === 'function' && WIKI.models.knex) {
      try {
        const assetFolders = await WIKI.models.assetFolders.getAllPaths()
        await pipeline(
          WIKI.models.knex.column('filename', 'folderId', 'data').select().from('assets').join('assetData', 'assets.id', '=', 'assetData.id').stream(),
          new Transform({
            objectMode: true,
            transform: (asset, enc, cb) => {
              const rawName = (asset.folderId && asset.folderId > 0) ?
                `${_.get(assetFolders, asset.folderId)}/${asset.filename}` :
                asset.filename
              const cleanRel = normalizeRelPath(rawName)
              if (cleanRel && !shouldIgnoreRepoFile(cleanRel)) {
                assetPayloads.set(cleanRel, asset.data)
                validDbPaths.add(cleanRel)
              }
              cb()
            }
          })
        )
      } catch (assetErr) {
        WIKI.logger.warn(`(STORAGE/GIT) Asset mirror step skipped: ${assetErr.message}`)
      }
    }

    // Remove obsolete content/asset files in Git that no longer exist in DB
    const { gitFiles, nonPageFiles } = await this.getLocalRepoFileDatesAndDigests()
    const obsoletePaths = [
      ...Array.from(gitFiles.keys()),
      ...nonPageFiles.map(f => f.relPath)
    ].filter(rel => !validDbPaths.has(rel))

    let removedObsolete = 0
    for (const staleRel of obsoletePaths) {
      const staleFull = path.join(this.repoPath, staleRel)
      if (await this.isTrackedInGit(staleRel)) {
        await this.git.rm(['--ignore-unmatch', '-f', '--', staleRel])
        removedObsolete++
      } else if (await fs.pathExists(staleFull)) {
        const quarantinePath = path.join(this.repoPath, '.git', 'detran-obsolete-backup', staleRel)
        await fs.ensureDir(path.dirname(quarantinePath))
        await fs.move(staleFull, quarantinePath, { overwrite: true })
        removedObsolete++
      }
    }

    // Write/update all live DB pages into repo
    let exportedCount = 0
    for (const [relPath, entry] of dbMap.entries()) {
      const diskEntry = gitFiles.get(relPath)
      const needsWrite = !diskEntry ||
        diskEntry.digest !== entry.digest ||
        (entry.page.contentType === 'markdown' && !String(diskEntry.raw || '').trimStart().startsWith('---'))
      if (needsWrite) {
        const targetPath = path.join(this.repoPath, relPath)
        const serialized = typeof entry.page.injectMetadata === 'function' ?
          entry.page.injectMetadata() :
          pageHelper.injectPageMetadata(entry.page)
        await fs.outputFile(targetPath, serialized, 'utf8')
        await this.git.add(['--', relPath])
        exportedCount++
      }
    }

    // Write DB assets into repo
    let assetsExported = 0
    for (const [assetRel, dataBuf] of assetPayloads.entries()) {
      const targetPath = path.join(this.repoPath, assetRel)
      await fs.outputFile(targetPath, dataBuf)
      await this.git.add(['--', assetRel])
      assetsExported++
    }

    await this.commitAndPushReconciled('docs: mirror intranet baseline to Git (1:1 sync)')
    const headCommit = await this.getHeadCommitHash()
    const nowIso = new Date().toISOString()
    await this.persistCheckpoint({
      commitHash: headCommit,
      mirroredAt: nowIso,
      inventoryPages
    })

    if (WIKI.models.storage && typeof WIKI.models.storage.query === 'function') {
      await WIKI.models.storage.query().patch({
        state: {
          status: 'operational',
          message: '',
          lastAttempt: nowIso
        }
      }).where('key', 'git').catch(() => {})
    }

    logSecurityAuditEvent({
      event: 'GIT_MIRROR_BASELINE_COMPLETED',
      user: rootUser,
      target: 'storage:git',
      outcome: 'success',
      details: {
        source,
        exportedPages: exportedCount,
        removedObsolete,
        assetsExported,
        commitHash: headCommit
      }
    })

    WIKI.logger.info(`(STORAGE/GIT) 1:1 Mirror completed (exported: ${exportedCount}, removedObsolete: ${removedObsolete}, assets: ${assetsExported}).`)
    return { exported: exportedCount, removedObsolete, assetsExported, commitHash: headCommit }
  },

  async mirrorDbToGit() {
    return this.enqueueOp('mirrorDbToGit', async () => {
      return this._executeMirrorDbToGitInternal({ source: 'manual_action' })
    })
  },

  resolvePageFileName(page) {
    let fileName = `${page.path}.${pageHelper.getFileExtension(page.contentType)}`
    if (this.config && (this.config.alwaysNamespace || (WIKI.config.lang.namespacing && WIKI.config.lang.code !== page.localeCode))) {
      fileName = `${page.localeCode}/${fileName}`
    }
    return normalizeRelPath(fileName)
  },

  resolveAuthor(name, email) {
    return sanitizeGitAuthor({
      name,
      email,
      defaultName: this.config && this.config.defaultName,
      defaultEmail: this.config && this.config.defaultEmail
    })
  },

  async hasPendingChanges(relPath) {
    if (!this.git) return false
    const statusArgs = ['status', '--porcelain']
    if (relPath) {
      statusArgs.push('--', normalizeRelPath(relPath))
    }
    const out = await this.git.raw(statusArgs)
    return Boolean(String(out || '').trim())
  },

  async isTrackedInGit(relPath) {
    if (!this.git) return false
    try {
      const out = await this.git.raw(['ls-files', '--', normalizeRelPath(relPath)])
      return Boolean(String(out || '').trim())
    } catch {
      return false
    }
  },

  async getHeadCommitHash() {
    try {
      const hash = await this.git.revparse(['HEAD'])
      return String(hash || '').trim() || null
    } catch {
      return null
    }
  },

  async getRemoteFileCommitTimestamp(relPath) {
    try {
      const out = await this.git.raw([
        'log',
        '-1',
        '--format=%cI',
        `origin/${this.config.branch}`,
        '--',
        normalizeRelPath(relPath)
      ])
      return String(out || '').trim() || null
    } catch {
      return null
    }
  },

  async getRemoteFileContent(relPath) {
    try {
      return await this.git.raw(['show', `origin/${this.config.branch}:${normalizeRelPath(relPath)}`])
    } catch {
      return null
    }
  },

  async commitPathIfChanged({ relPath, message, author }) {
    const cleanRel = normalizeRelPath(relPath)
    if (!(await this.hasPendingChanges(cleanRel))) {
      return false
    }
    const fullPath = path.join(this.repoPath, cleanRel)
    if (await fs.pathExists(fullPath)) {
      await this.git.add(['--', cleanRel])
    } else if (await this.isTrackedInGit(cleanRel)) {
      await this.git.rm(['--ignore-unmatch', '--', cleanRel])
    }
    if (!(await this.hasPendingChanges(cleanRel))) {
      return false
    }
    await this.git.commit(message, cleanRel, {
      '--author': author.formatted
    })
    return true
  },

  async activated() {
    // not used
  },

  async deactivated() {
    this.unscheduleBackgroundPush()
  },

  /**
   * INIT
   */
  async init() {
    return this.enqueueOp('init', async () => {
      WIKI.logger.info('(STORAGE/GIT) Initializing...')
      this.repoPath = path.resolve(WIKI.ROOTPATH, this.config.localRepoPath)
      await fs.ensureDir(this.repoPath)
      this.git = sgit(this.repoPath, { maxConcurrentProcesses: 1 })

      if (!_.isEmpty(this.config.gitBinaryPath)) {
        this.git.customBinary(this.config.gitBinaryPath)
      }

      WIKI.logger.info('(STORAGE/GIT) Checking repository state...')
      const isRepo = await this.git.checkIsRepo()
      if (!isRepo) {
        WIKI.logger.info('(STORAGE/GIT) Initializing local repository...')
        await this.git.init()
      }

      await this.git.raw(['config', '--local', 'core.quotepath', 'false'])
      await this.git.raw(['config', '--local', 'color.ui', 'false'])

      const defaultAuthor = this.resolveAuthor(this.config.defaultName, this.config.defaultEmail)
      await this.git.raw(['config', '--local', 'user.email', defaultAuthor.email])
      await this.git.raw(['config', '--local', 'user.name', defaultAuthor.name])

      // Purge stale lock if left over from an unexpected process crash on restart
      const indexLockPath = path.join(this.repoPath, '.git', 'index.lock')
      if (await fs.pathExists(indexLockPath)) {
        WIKI.logger.warn('(STORAGE/GIT) Removing stale .git/index.lock from previous crash...')
        await fs.remove(indexLockPath).catch(() => {})
      }

      WIKI.logger.info('(STORAGE/GIT) Listing existing remotes...')
      const remotes = await this.git.getRemotes()
      if (remotes.length > 0) {
        WIKI.logger.info('(STORAGE/GIT) Purging existing remotes...')
        for (const remote of remotes) {
          await this.git.removeRemote(remote.name)
        }
      }

      const remoteCfg = buildGitRemoteConfig(this.config)
      const activeBranch = String(this.config.branch || 'master').trim()
      this.config.branch = activeBranch

      WIKI.logger.info('(STORAGE/GIT) Setting SSL Verification config...')
      await this.git.raw(['config', '--local', '--bool', 'http.sslVerify', _.toString(this.config.verifySSL)])
      if (remoteCfg.authType === 'ssh') {
        WIKI.logger.info('(STORAGE/GIT) Setting SSH Command config...')
        if (this.config.sshPrivateKeyMode === 'contents') {
          try {
            this.config.sshPrivateKeyPath = path.resolve(WIKI.ROOTPATH, WIKI.config.dataPath, 'secure/git-ssh.pem')
            await fs.outputFile(this.config.sshPrivateKeyPath, String(this.config.sshPrivateKeyContent || '') + os.EOL, {
              encoding: 'utf8',
              mode: 0o600
            })
          } catch (err) {
            WIKI.logger.error(err)
            throw err
          }
        }
        const keyPath = String(this.config.sshPrivateKeyPath || '').trim().replace(/\\/g, '/')
        const sshCmd = keyPath ?
          `ssh -i "${keyPath}" -o StrictHostKeyChecking=no` :
          'ssh -o StrictHostKeyChecking=no'
        await this.git.addConfig('core.sshCommand', sshCmd)
        WIKI.logger.info(`(STORAGE/GIT) Adding origin remote via SSH (${remoteCfg.redactedUrl})...`)
        await this.git.addRemote('origin', remoteCfg.remoteUrl)
      } else {
        WIKI.logger.info(`(STORAGE/GIT) Adding origin remote via HTTP/S (${remoteCfg.redactedUrl})...`)
        await this.git.addRemote('origin', remoteCfg.remoteUrl)
      }

      WIKI.logger.info('(STORAGE/GIT) Fetch updates from remote...')
      await this.git.raw(['remote', 'update', 'origin'])

      const branches = await this.git.branch(['-a'])
      if (!_.includes(branches.all, this.config.branch) && !_.includes(branches.all, `remotes/origin/${this.config.branch}`)) {
        throw new Error('Invalid branch! Make sure it exists on the remote first.')
      }
      WIKI.logger.info(`(STORAGE/GIT) Checking out branch ${this.config.branch}...`)
      await this.git.checkout(this.config.branch)

      const checkpoint = await this.loadCheckpoint()
      const initialStrategy = String((this.config && this.config.initialSyncStrategy) || 'mirror_db').trim().toLowerCase()
      if ((!checkpoint || !checkpoint.mirroredAt) && initialStrategy === 'mirror_db' && _.includes(['sync', 'push'], this.mode)) {
        await this._executeMirrorDbToGitInternal({ source: 'init_baseline' })
      } else if (!this.config || this.config.reconcileOnBoot !== false) {
        await this.reconcileBootState()
      } else {
        await this._performSyncInternal({ skipImport: false, source: 'init' })
      }

      WIKI.logger.info('(STORAGE/GIT) Initialization completed.')
    })
  },

  /**
   * Reconcile DB pages and Git repo state deterministically on startup/container restart using 3-way checkpoint.
   */
  async reconcileBootState() {
    if (!this.git || (this.config && this.config.reconcileOnBoot === false)) {
      return { imported: 0, exported: 0, deletedInDb: 0, deletedInGit: 0 }
    }
    if (typeof WIKI === 'undefined' || !WIKI.models || !WIKI.models.pages || !WIKI.models.users) {
      return { imported: 0, exported: 0, deletedInDb: 0, deletedInGit: 0 }
    }

    const rootUser = await WIKI.models.users.getRootUser()
    const canPull = _.includes(['sync', 'pull'], this.mode)
    const canPush = _.includes(['sync', 'push'], this.mode)

    const checkpoint = await this.loadCheckpoint()
    if (canPull) {
      await this.pullWithSafeRebase(rootUser)
    }

    const { dbMap } = await this.collectDbPagesSnapshot()
    const { gitFiles } = await this.getLocalRepoFileDatesAndDigests()
    const currentHead = await this.getHeadCommitHash()

    let gitDelta = []
    if (checkpoint && checkpoint.lastSyncedCommit && currentHead && checkpoint.lastSyncedCommit !== currentHead) {
      const validAncestor = await this.isAncestorCommit(checkpoint.lastSyncedCommit, currentHead)
      if (validAncestor) {
        const rawDiff = await this.git.raw(['diff', '--name-status', '-M', '-z', checkpoint.lastSyncedCommit, currentHead]).catch(() => '')
        gitDelta = parseGitNameStatusZ(rawDiff).filter(ch => !shouldIgnoreRepoFile(ch.relPath))
      }
    }

    const plan = computeThreeWayActions({
      inventoryPages: checkpoint && checkpoint.inventory ? checkpoint.inventory.pages : {},
      dbPages: dbMap,
      gitFiles,
      gitDelta,
      mirroredAt: checkpoint ? checkpoint.mirroredAt : null,
      canPull,
      canPush
    })

    for (const conflict of plan.conflicts) {
      WIKI.logger.warn(`(STORAGE/GIT) 3-way boot conflict on ${conflict.relPath} resolved (${conflict.winner}: ${conflict.reason})`)
      logSecurityAuditEvent({
        event: 'GIT_SYNC_CONFLICT_RESOLVED',
        user: rootUser,
        target: `git:${conflict.relPath}`,
        outcome: 'success',
        details: {
          file: conflict.relPath,
          winner: conflict.winner,
          reason: conflict.reason
        }
      })
    }

    let importedCount = 0
    let exportedCount = 0
    let deletedInDbCount = 0
    let deletedInGitCount = 0

    for (const relPath of plan.deleteInDb) {
      try {
        const dbEntry = dbMap.get(relPath)
        const target = dbEntry ? dbEntry.page : null
        const contentPath = target ? { path: target.path, locale: target.localeCode } : pageHelper.getPagePath(relPath)
        await WIKI.models.pages.deletePage({
          user: rootUser,
          path: contentPath.path,
          locale: contentPath.locale,
          skipStorage: true
        })
        deletedInDbCount++
      } catch (err) {
        if (!err || err.name !== 'PageNotFound') {
          WIKI.logger.warn(`(STORAGE/GIT) Boot DB delete failed for ${relPath}: ${err.message}`)
        }
      }
    }

    for (const relPath of plan.importFromGit) {
      const gitEntry = gitFiles.get(relPath)
      if (!gitEntry) continue
      try {
        await commonDisk.processPage({
          user: rootUser,
          relPath,
          fullPath: this.repoPath,
          contentType: gitEntry.contentType,
          moduleName: 'GIT'
        })
        importedCount++
      } catch (err) {
        WIKI.logger.warn(`(STORAGE/GIT) Boot import skipped ${relPath}: ${err.message}`)
      }
    }

    for (const relPath of plan.deleteInGit) {
      try {
        const fullPath = path.join(this.repoPath, relPath)
        if (await this.isTrackedInGit(relPath)) {
          await this.git.rm(['--ignore-unmatch', '-f', '--', relPath])
          deletedInGitCount++
        } else if (await fs.pathExists(fullPath)) {
          const quarantinePath = path.join(this.repoPath, '.git', 'detran-obsolete-backup', relPath)
          await fs.ensureDir(path.dirname(quarantinePath))
          await fs.move(fullPath, quarantinePath, { overwrite: true })
          deletedInGitCount++
        }
      } catch (err) {
        WIKI.logger.warn(`(STORAGE/GIT) Boot Git delete failed for ${relPath}: ${err.message}`)
      }
    }

    for (const relPath of plan.exportToGit) {
      const dbEntry = dbMap.get(relPath)
      if (!dbEntry) continue
      try {
        const targetPath = path.join(this.repoPath, relPath)
        const serialized = typeof dbEntry.page.injectMetadata === 'function' ?
          dbEntry.page.injectMetadata() :
          pageHelper.injectPageMetadata(dbEntry.page)
        await fs.outputFile(targetPath, serialized, 'utf8')
        await this.git.add(['--', relPath])
        exportedCount++
      } catch (err) {
        WIKI.logger.warn(`(STORAGE/GIT) Boot export skipped ${relPath}: ${err.message}`)
      }
    }

    if (canPush) {
      await this.commitAndPushReconciled('docs: 3-way boot reconciliation between intranet DB and Git')
    }

    const updatedSnapshot = await this.collectDbPagesSnapshot()
    await this.persistCheckpoint({
      commitHash: await this.getHeadCommitHash(),
      inventoryPages: updatedSnapshot.inventoryPages
    })

    if (importedCount > 0 || exportedCount > 0 || deletedInDbCount > 0 || deletedInGitCount > 0) {
      WIKI.logger.info(`(STORAGE/GIT) Boot reconciliation completed (imported: ${importedCount}, exported: ${exportedCount}, deletedInDb: ${deletedInDbCount}, deletedInGit: ${deletedInGitCount}).`)
    }
    return {
      imported: importedCount,
      exported: exportedCount,
      deletedInDb: deletedInDbCount,
      deletedInGit: deletedInGitCount
    }
  },

  async pushToOrigin() {
    const pushOpts = []
    if (this.mode === 'push') {
      pushOpts.push('--force')
    }
    await this.git.push('origin', this.config.branch, pushOpts)
  },

  async commitPendingDirtyFiles() {
    if (!(await this.hasPendingChanges())) return false
    const author = this.resolveAuthor(this.config.defaultName, this.config.defaultEmail)
    await this.git.raw(['add', '-A'])
    if (!(await this.hasPendingChanges())) return false
    await this.git.commit('docs: auto-commit pending intranet working tree changes', undefined, {
      '--author': author.formatted
    })
    return true
  },

  async resolveRebaseConflictDeterministically(rootUser) {
    const conflictedRaw = await this.git.raw(['diff', '--name-only', '--diff-filter=U']).catch(() => '')
    const conflictedFiles = String(conflictedRaw || '')
      .split(/\r?\n/)
      .map(normalizeRelPath)
      .filter(Boolean)

    if (conflictedFiles.length === 0) {
      return false
    }

    for (const conflictRel of conflictedFiles) {
      try {
        let winner = 'remote'
        let reason = 'deterministic_remote_fallback'

        const contentType = pageHelper.getContentType(conflictRel)
        if (contentType && typeof WIKI !== 'undefined' && WIKI.models && WIKI.models.pages) {
          const contentPath = pageHelper.getPagePath(conflictRel)
          const dbPage = await WIKI.models.pages.getPageFromDb({
            path: contentPath.path,
            locale: contentPath.locale
          })
          const remoteRaw = await this.getRemoteFileContent(conflictRel)
          const remoteCommitAt = await this.getRemoteFileCommitTimestamp(conflictRel)

          let localDigest = null
          let remoteDigest = null
          if (dbPage) {
            localDigest = buildContentDigest({
              title: dbPage.title,
              description: dbPage.description,
              content: dbPage.content,
              tags: (dbPage.tags || []).map(t => t.tag),
              isPublished: dbPage.isPublished
            })
          }
          if (remoteRaw !== null) {
            const parsedRemote = WIKI.models.pages.parseMetadata(remoteRaw, contentType)
            remoteDigest = buildContentDigest({
              title: parsedRemote.title || (dbPage && dbPage.title) || '',
              description: parsedRemote.description || '',
              content: parsedRemote.content || '',
              tags: parseTagsList(parsedRemote.tags) || [],
              isPublished: parsedRemote.published !== false
            })
          }

          const res = resolveConflictWinner({
            localUpdatedAt: dbPage && dbPage.updatedAt,
            remoteCommitAt,
            localDigest,
            remoteDigest
          })
          winner = res.winner
          reason = res.reason
        }

        // During `git pull --rebase`, upstream (origin) is `--ours` and replayed local commit is `--theirs`
        const checkoutSide = winner === 'local' ? '--theirs' : '--ours'
        await this.git.raw(['checkout', checkoutSide, '--', conflictRel])
        await this.git.add(['--', conflictRel])

        WIKI.logger.warn(`(STORAGE/GIT) Conflict auto-resolved for ${conflictRel} (winner=${winner}, reason=${reason})`)
        logSecurityAuditEvent({
          event: 'GIT_SYNC_CONFLICT_RESOLVED',
          user: rootUser,
          target: `git:${conflictRel}`,
          outcome: 'success',
          details: {
            file: conflictRel,
            winner,
            reason
          }
        })
      } catch (fileErr) {
        WIKI.logger.warn(`(STORAGE/GIT) Failed resolving conflict on ${conflictRel}, favoring remote: ${fileErr.message}`)
        await this.git.raw(['checkout', '--ours', '--', conflictRel]).catch(() => {})
        await this.git.add(['--', conflictRel]).catch(() => {})
      }
    }

    return true
  },

  async pullWithSafeRebase(rootUser) {
    await this.git.fetch('origin', this.config.branch)

    const remoteExists = await this.git.raw(['rev-parse', '--verify', `origin/${this.config.branch}`]).catch(() => '')
    if (!String(remoteExists || '').trim()) {
      return
    }

    const countsRaw = await this.git.raw(['rev-list', '--left-right', '--count', `HEAD...origin/${this.config.branch}`]).catch(() => '0\t0')
    const parts = String(countsRaw || '').trim().split(/\s+/)
    const behindCount = Number(parts[1] || 0)
    if (behindCount === 0) {
      return
    }

    await this.commitPendingDirtyFiles()

    WIKI.logger.info(`(STORAGE/GIT) Performing pull rebase from origin on branch ${this.config.branch}...`)
    try {
      await this.git.pull('origin', this.config.branch, ['--rebase', '--autostash'])
    } catch (pullErr) {
      WIKI.logger.warn(`(STORAGE/GIT) Rebase conflict encountered, attempting deterministic resolution: ${pullErr.message}`)
      let stepGuard = 0
      let completed = false

      while (stepGuard < 25) {
        stepGuard++
        const resolvedAny = await this.resolveRebaseConflictDeterministically(rootUser)
        if (!resolvedAny) {
          break
        }
        try {
          await this.git.raw(['-c', 'core.editor=true', 'rebase', '--continue'])
          completed = true
          break
        } catch {
          // Another commit in rebase sequence also conflicted; loop continues
        }
      }

      if (!completed) {
        WIKI.logger.warn('(STORAGE/GIT) Aborting complex rebase and fast-forwarding cleanly to origin...')
        await this.git.raw(['rebase', '--abort']).catch(() => {})
        await this.git.raw(['reset', '--mixed', `origin/${this.config.branch}`]).catch(() => {})
        await this.commitPendingDirtyFiles().catch(() => {})
      }
    }
  },

  async _performSyncInternal({ skipImport = false, source = 'scheduled' } = {}) {
    if (!this.git) {
      throw new Error('Git storage is not initialized.')
    }
    const rootUser = await WIKI.models.users.getRootUser()
    const checkpoint = await this.loadCheckpoint()
    const beforeHead = await this.getHeadCommitHash()

    if (_.includes(['sync', 'pull'], this.mode)) {
      await this.pullWithSafeRebase(rootUser)
    }

    if (_.includes(['sync', 'push'], this.mode)) {
      await this.commitPendingDirtyFiles()
      WIKI.logger.info(`(STORAGE/GIT) Performing push to origin on branch ${this.config.branch} (${source})...`)
      await this.pushToOrigin()
    }

    const afterHead = await this.getHeadCommitHash()
    let diffBaseCommit = beforeHead
    if (
      checkpoint &&
      checkpoint.lastSyncedCommit &&
      afterHead &&
      checkpoint.lastSyncedCommit !== afterHead &&
      (await this.isAncestorCommit(checkpoint.lastSyncedCommit, afterHead))
    ) {
      diffBaseCommit = checkpoint.lastSyncedCommit
    }

    if (!skipImport && _.includes(['sync', 'pull'], this.mode) && diffBaseCommit && afterHead && diffBaseCommit !== afterHead) {
      const rawDiff = await this.git.raw(['diff', '--name-status', '-M', '-z', diffBaseCommit, afterHead])
      const changes = parseGitNameStatusZ(rawDiff).filter(ch => !shouldIgnoreRepoFile(ch.relPath))

      if (changes.length > 0) {
        const filesToProcess = []
        for (const ch of changes) {
          const fullPath = path.join(this.repoPath, ch.relPath)
          let fStats = { size: 0 }
          try {
            fStats = await fs.stat(fullPath)
          } catch (err) {
            if (err.code !== 'ENOENT') {
              WIKI.logger.warn(`(STORAGE/GIT) Failed to access file ${ch.relPath}! Skipping...`)
              continue
            }
          }

          filesToProcess.push({
            kind: ch.kind,
            oldPath: ch.oldPath,
            relPath: ch.relPath,
            file: {
              path: fullPath,
              stats: fStats
            }
          })
        }
        await this.processFiles(filesToProcess, rootUser)
      }
    }

    await this.persistCheckpoint({ commitHash: afterHead })

    return { beforeHead: diffBaseCommit, afterHead, source }
  },

  /**
   * SYNC
   */
  async sync() {
    return this.enqueueOp('sync', async () => {
      return this._performSyncInternal({ skipImport: false, source: 'sync' })
    })
  },

  /**
   * Process Files
   *
   * @param {Array<Object>} files Array of files to process
   */
  async processFiles(files, user) {
    for (const item of files) {
      const relPath = normalizeRelPath(item.relPath)
      const oldPath = normalizeRelPath(item.oldPath || item.relPath)
      if (shouldIgnoreRepoFile(relPath)) {
        continue
      }

      const contentType = pageHelper.getContentType(relPath)
      const fileExists = await fs.pathExists(item.file.path)

      if (contentType) {
        try {
          if (item.kind === 'deleted' || (!fileExists && !item.importAll)) {
            WIKI.logger.info(`(STORAGE/GIT) Page marked as deleted: ${relPath}`)
            const contentPath = pageHelper.getPagePath(relPath)
            try {
              await WIKI.models.pages.deletePage({
                user,
                path: contentPath.path,
                locale: contentPath.locale,
                skipStorage: true
              })
            } catch (delErr) {
              if (!delErr || delErr.name !== 'PageNotFound') {
                WIKI.logger.warn(`(STORAGE/GIT) Delete skipped for ${relPath}: ${delErr.message}`)
              }
            }
            continue
          }

          if (fileExists && !item.importAll && item.kind === 'renamed' && relPath !== oldPath) {
            WIKI.logger.info(`(STORAGE/GIT) Page marked as renamed: from ${oldPath} to ${relPath}`)
            const contentPath = pageHelper.getPagePath(oldPath)
            const contentDestinationPath = pageHelper.getPagePath(relPath)
            try {
              await WIKI.models.pages.movePage({
                user,
                path: contentPath.path,
                destinationPath: contentDestinationPath.path,
                locale: contentPath.locale,
                destinationLocale: contentDestinationPath.locale,
                skipStorage: true
              })
            } catch (moveErr) {
              WIKI.logger.warn(`(STORAGE/GIT) Move fallback to upsert for ${oldPath} -> ${relPath}: ${moveErr.message}`)
            }
          }

          if (fileExists) {
            await commonDisk.processPage({
              user,
              relPath,
              fullPath: this.repoPath,
              contentType,
              moduleName: 'GIT'
            })
          }
        } catch (err) {
          WIKI.logger.warn(`(STORAGE/GIT) Failed to process ${relPath}: ${err.message}`)
        }
      } else {
        try {
          if (item.kind === 'deleted' || (!fileExists && !item.importAll)) {
            WIKI.logger.info(`(STORAGE/GIT) Asset marked as deleted: ${relPath}`)
            const fileHash = assetHelper.generateHash(relPath)
            const assetToDelete = await WIKI.models.assets.query().findOne({ hash: fileHash })
            if (assetToDelete) {
              await WIKI.models.knex('assetData').where('id', assetToDelete.id).del()
              await WIKI.models.assets.query().deleteById(assetToDelete.id)
              await assetToDelete.deleteAssetCache()
            }
            continue
          }

          if (fileExists && !item.importAll && item.kind === 'renamed' && relPath !== oldPath) {
            WIKI.logger.info(`(STORAGE/GIT) Asset marked as renamed: from ${oldPath} to ${relPath}`)
            const oldHash = assetHelper.generateHash(oldPath)
            const newHash = assetHelper.generateHash(relPath)
            const assetToRename = await WIKI.models.assets.query().findOne({ hash: oldHash })
            if (assetToRename) {
              await WIKI.models.assets.query().patch({
                filename: path.posix.basename(relPath),
                hash: newHash
              }).findById(assetToRename.id)
              await assetToRename.deleteAssetCache()
              continue
            }
          }

          if (fileExists) {
            await commonDisk.processAsset({
              user,
              relPath,
              file: item.file,
              contentType,
              moduleName: 'GIT'
            })
          }
        } catch (err) {
          WIKI.logger.warn(`(STORAGE/GIT) Failed to process asset ${relPath}: ${err.message}`)
        }
      }
    }
  },

  /**
   * CREATE
   *
   * @param {Object} page Page to create
   */
  async created(page) {
    return this.enqueueOp(`created:${page.path}`, async () => {
      if (page.isPrivate === true || page.isPrivate === 1) {
        return
      }
      const fileName = this.resolvePageFileName(page)
      WIKI.logger.info(`(STORAGE/GIT) Committing new file [${page.localeCode}] ${page.path}...`)
      const filePath = path.join(this.repoPath, fileName)
      await fs.outputFile(filePath, page.injectMetadata(), 'utf8')

      if ((await this.git.checkIgnore(fileName)).length === 0) {
        const author = this.resolveAuthor(page.authorName, page.authorEmail)
        await this.commitPathIfChanged({
          relPath: fileName,
          message: `docs: create ${page.path}`,
          author
        })
        this.scheduleBackgroundPush()
      }
    })
  },

  /**
   * UPDATE
   *
   * @param {Object} page Page to update
   */
  async updated(page) {
    return this.enqueueOp(`updated:${page.path}`, async () => {
      const fileName = this.resolvePageFileName(page)
      if (page.isPrivate === true || page.isPrivate === 1) {
        if (await this.isTrackedInGit(fileName)) {
          await this.git.rm(['--ignore-unmatch', '--', fileName])
          const author = this.resolveAuthor(page.authorName, page.authorEmail)
          await this.commitPathIfChanged({
            relPath: fileName,
            message: `docs: remove private page ${page.path}`,
            author
          })
          this.scheduleBackgroundPush()
        }
        return
      }
      WIKI.logger.info(`(STORAGE/GIT) Committing updated file [${page.localeCode}] ${page.path}...`)
      const filePath = path.join(this.repoPath, fileName)
      await fs.outputFile(filePath, page.injectMetadata(), 'utf8')

      if ((await this.git.checkIgnore(fileName)).length === 0) {
        const author = this.resolveAuthor(page.authorName, page.authorEmail)
        await this.commitPathIfChanged({
          relPath: fileName,
          message: `docs: update ${page.path}`,
          author
        })
        this.scheduleBackgroundPush()
      }
    })
  },

  /**
   * DELETE
   *
   * @param {Object} page Page to delete
   */
  async deleted(page) {
    return this.enqueueOp(`deleted:${page.path}`, async () => {
      const fileName = this.resolvePageFileName(page)
      WIKI.logger.info(`(STORAGE/GIT) Committing removed file [${page.localeCode}] ${page.path}...`)

      if ((await this.git.checkIgnore(fileName)).length === 0) {
        const filePath = path.join(this.repoPath, fileName)
        const tracked = await this.isTrackedInGit(fileName)
        if (tracked) {
          await this.git.rm(['--ignore-unmatch', '--', fileName])
          const author = this.resolveAuthor(page.authorName, page.authorEmail)
          await this.commitPathIfChanged({
            relPath: fileName,
            message: `docs: delete ${page.path}`,
            author
          })
          this.scheduleBackgroundPush()
        } else if (await fs.pathExists(filePath)) {
          await fs.remove(filePath)
        }
      }
    })
  },

  /**
   * RENAME
   *
   * @param {Object} page Page to rename
   */
  async renamed(page) {
    return this.enqueueOp(`renamed:${page.path}`, async () => {
      WIKI.logger.info(`(STORAGE/GIT) Committing file move from [${page.localeCode}] ${page.path} to [${page.destinationLocaleCode}] ${page.destinationPath}...`)
      let sourceFileName = `${page.path}.${pageHelper.getFileExtension(page.contentType)}`
      let destinationFileName = `${page.destinationPath}.${pageHelper.getFileExtension(page.contentType)}`

      if (this.config.alwaysNamespace || WIKI.config.lang.namespacing) {
        if (this.config.alwaysNamespace || WIKI.config.lang.code !== page.localeCode) {
          sourceFileName = `${page.localeCode}/${sourceFileName}`
        }
        if (this.config.alwaysNamespace || WIKI.config.lang.code !== page.destinationLocaleCode) {
          destinationFileName = `${page.destinationLocaleCode}/${destinationFileName}`
        }
      }

      sourceFileName = normalizeRelPath(sourceFileName)
      destinationFileName = normalizeRelPath(destinationFileName)

      const sourceFilePath = path.join(this.repoPath, sourceFileName)
      const destinationFilePath = path.join(this.repoPath, destinationFileName)

      if (await fs.pathExists(sourceFilePath)) {
        await fs.move(sourceFilePath, destinationFilePath, { overwrite: true })
      } else {
        await fs.outputFile(destinationFilePath, page.injectMetadata(), 'utf8')
      }

      if (await this.isTrackedInGit(sourceFileName)) {
        await this.git.rm(['--ignore-unmatch', '--', sourceFileName])
      }
      await this.git.add(['--', destinationFileName])

      const author = this.resolveAuthor(page.moveAuthorName || page.authorName, page.moveAuthorEmail || page.authorEmail)
      await this.git.commit(`docs: rename ${page.path} to ${page.destinationPath}`, [sourceFileName, destinationFileName], {
        '--author': author.formatted
      })
      this.scheduleBackgroundPush()
    })
  },

  /**
   * ASSET UPLOAD
   *
   * @param {Object} asset Asset to upload
   */
  async assetUploaded(asset) {
    return this.enqueueOp(`assetUploaded:${asset.path}`, async () => {
      const cleanRel = normalizeRelPath(asset.path)
      WIKI.logger.info(`(STORAGE/GIT) Committing new file ${cleanRel}...`)
      const filePath = path.join(this.repoPath, cleanRel)
      await fs.outputFile(filePath, asset.data, 'utf8')

      const author = this.resolveAuthor(asset.authorName, asset.authorEmail)
      await this.commitPathIfChanged({
        relPath: cleanRel,
        message: `docs: upload ${cleanRel}`,
        author
      })
      this.scheduleBackgroundPush()
    })
  },

  /**
   * ASSET DELETE
   *
   * @param {Object} asset Asset to delete
   */
  async assetDeleted(asset) {
    return this.enqueueOp(`assetDeleted:${asset.path}`, async () => {
      const cleanRel = normalizeRelPath(asset.path)
      WIKI.logger.info(`(STORAGE/GIT) Committing removed file ${cleanRel}...`)
      const tracked = await this.isTrackedInGit(cleanRel)
      if (tracked) {
        await this.git.rm(['--ignore-unmatch', '--', cleanRel])
        const author = this.resolveAuthor(asset.authorName, asset.authorEmail)
        await this.commitPathIfChanged({
          relPath: cleanRel,
          message: `docs: delete ${cleanRel}`,
          author
        })
        this.scheduleBackgroundPush()
      }
    })
  },

  /**
   * ASSET RENAME
   *
   * @param {Object} asset Asset to rename
   */
  async assetRenamed(asset) {
    return this.enqueueOp(`assetRenamed:${asset.path}`, async () => {
      const oldRel = normalizeRelPath(asset.path)
      const destRel = normalizeRelPath(asset.destinationPath)
      WIKI.logger.info(`(STORAGE/GIT) Committing file move from ${oldRel} to ${destRel}...`)

      if (await this.isTrackedInGit(oldRel)) {
        await fs.ensureDir(path.dirname(path.join(this.repoPath, destRel)))
        await this.git.mv(oldRel, destRel)
        const author = this.resolveAuthor(asset.moveAuthorName || asset.authorName, asset.moveAuthorEmail || asset.authorEmail)
        await this.git.commit(`docs: rename ${oldRel} to ${destRel}`, [oldRel, destRel], {
          '--author': author.formatted
        })
        this.scheduleBackgroundPush()
      }
    })
  },

  async getLocalLocation(asset) {
    return path.join(this.repoPath, normalizeRelPath(asset.path))
  },

  /**
   * HANDLERS
   */
  async importAll() {
    return this.enqueueOp('importAll', async () => {
      WIKI.logger.info(`(STORAGE/GIT) Importing all content from local Git repo to the DB...`)
      const rootUser = await WIKI.models.users.getRootUser()

      await pipeline(
        klaw(this.repoPath, {
          filter: f => !_.includes(f, `${path.sep}.git`) && !_.endsWith(f, '.git')
        }),
        new Transform({
          objectMode: true,
          transform: async (file, enc, cb) => {
            const relPath = normalizeRelPath(file.path.substr(this.repoPath.length + 1))
            if (file.stats.isDirectory() || file.stats.size < 1 || shouldIgnoreRepoFile(relPath)) {
              return cb()
            } else if (relPath && relPath.length > 3) {
              WIKI.logger.info(`(STORAGE/GIT) Processing ${relPath}...`)
              await this.processFiles([{
                user: rootUser,
                relPath,
                file,
                kind: 'modified',
                importAll: true
              }], rootUser)
            }
            cb()
          }
        })
      )

      commonDisk.clearFolderCache()
      WIKI.logger.info('(STORAGE/GIT) Import completed.')
    })
  },

  async syncUntracked() {
    return this.enqueueOp('syncUntracked', async () => {
      WIKI.logger.info(`(STORAGE/GIT) Adding all untracked content...`)

      await pipeline(
        WIKI.models.knex.column('id', 'path', 'localeCode', 'title', 'description', 'contentType', 'content', 'isPublished', 'updatedAt', 'createdAt', 'editorKey').select().from('pages').where({
          isPrivate: false
        }).stream(),
        new Transform({
          objectMode: true,
          transform: async (page, enc, cb) => {
            const pageObject = await WIKI.models.pages.query().findById(page.id)
            page.tags = pageObject ? await pageObject.$relatedQuery('tags') : []

            const fileName = this.resolvePageFileName(page)
            WIKI.logger.info(`(STORAGE/GIT) Adding page ${fileName}...`)
            const filePath = path.join(this.repoPath, fileName)
            await fs.outputFile(filePath, pageHelper.injectPageMetadata(page), 'utf8')
            await this.git.add(['--', fileName])
            cb()
          }
        })
      )

      const assetFolders = await WIKI.models.assetFolders.getAllPaths()
      await pipeline(
        WIKI.models.knex.column('filename', 'folderId', 'data').select().from('assets').join('assetData', 'assets.id', '=', 'assetData.id').stream(),
        new Transform({
          objectMode: true,
          transform: async (asset, enc, cb) => {
            const rawName = (asset.folderId && asset.folderId > 0) ? `${_.get(assetFolders, asset.folderId)}/${asset.filename}` : asset.filename
            const filename = normalizeRelPath(rawName)
            WIKI.logger.info(`(STORAGE/GIT) Adding asset ${filename}...`)
            await fs.outputFile(path.join(this.repoPath, filename), asset.data)
            await this.git.add(['--', filename])
            cb()
          }
        })
      )

      if (await this.hasPendingChanges()) {
        const author = this.resolveAuthor(this.config.defaultName, this.config.defaultEmail)
        await this.git.commit('docs: add all untracked content', undefined, {
          '--author': author.formatted
        })
        if (_.includes(['sync', 'push'], this.mode)) {
          await this.pushToOrigin()
        }
      }
      WIKI.logger.info('(STORAGE/GIT) All content is now tracked.')
    })
  },

  async purge() {
    this.unscheduleBackgroundPush()
    await this.enqueueOp('purge', async () => {
      WIKI.logger.info(`(STORAGE/GIT) Purging local repository...`)
      await fs.emptyDir(this.repoPath)
    })
    WIKI.logger.info('(STORAGE/GIT) Local repository is now empty. Reinitializing...')
    await this.init()
  }
}
