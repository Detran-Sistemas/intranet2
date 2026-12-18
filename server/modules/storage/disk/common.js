const fs = require('fs-extra')
const path = require('path')
const { pipeline } = require('stream/promises')
const { Transform } = require('stream')
const klaw = require('klaw')
const mime = require('mime-types').lookup
const _ = require('lodash')

const pageHelper = require('../../../helpers/page.js')
const DetranWfDraft = require('../../../models/detranWfDraft')
const {
  normalizeRelPath,
  shouldIgnoreRepoFile,
  parseTagsList,
  extractMarkdownTitleFallback,
  resolveImportWorkflowAction
} = require('../../../detran/storage/git-sync-helpers')

/* global WIKI */

module.exports = {
  assetFolders: null,
  async importFromDisk ({ fullPath, moduleName }) {
    const rootUser = await WIKI.models.users.getRootUser()

    await pipeline(
      klaw(fullPath, {
        filter: (f) => {
          return !_.includes(f, '.git')
        }
      }),
      new Transform({
        objectMode: true,
        transform: async (file, enc, cb) => {
          const normalizedRelPath = normalizeRelPath(file.path.substr(fullPath.length + 1))
          if (file.stats.isDirectory() || file.stats.size < 1 || shouldIgnoreRepoFile(normalizedRelPath)) {
            // Skip directories, zero-byte files, and non-content repository files
            return cb()
          } else if (normalizedRelPath && normalizedRelPath.length > 3) {
            WIKI.logger.info(`(STORAGE/${moduleName}) Processing ${normalizedRelPath}...`)
            const contentType = pageHelper.getContentType(normalizedRelPath)
            if (contentType) {
              // -> Page

              try {
                await this.processPage({
                  user: rootUser,
                  relPath: normalizedRelPath,
                  fullPath: fullPath,
                  contentType: contentType,
                  moduleName: moduleName
                })
              } catch (err) {
                WIKI.logger.warn(`(STORAGE/${moduleName}) Failed to process page ${normalizedRelPath}`)
                WIKI.logger.warn(err)
              }
            } else {
              // -> Asset

              try {
                await this.processAsset({
                  user: rootUser,
                  relPath: normalizedRelPath,
                  file: file,
                  contentType: contentType,
                  moduleName: moduleName
                })
              } catch (err) {
                WIKI.logger.warn(`(STORAGE/${moduleName}) Failed to process asset ${normalizedRelPath}`)
                WIKI.logger.warn(err)
              }
            }
          }
          cb()
        }
      })
    )
    this.clearFolderCache()
  },

  async upsertWorkflowDraftFromImport ({
    user,
    currentPage,
    contentPath,
    pageData,
    contentType,
    parsedTags,
    moduleName
  }) {
    const targetTitle = String(
      _.get(pageData, 'title') ||
      (currentPage && currentPage.title) ||
      extractMarkdownTitleFallback(pageData.content, contentPath)
    ).trim()
    const targetDescription = _.get(pageData, 'description', currentPage ? currentPage.description : '') || ''
    const resolvedEditor = _.get(pageData, 'editor') ||
      (currentPage && currentPage.editorKey) ||
      (await WIKI.models.editors.getDefaultEditor(contentType)) ||
      'markdown'
    const normalizedTags = parsedTags !== null ?
      parsedTags :
      (currentPage && Array.isArray(currentPage.tags) ? currentPage.tags.map(t => t.tag) : [])

    const existingDraft = await DetranWfDraft.query()
      .where({
        path: contentPath.path,
        locale: contentPath.locale
      })
      .whereNotIn('state', ['published', 'archived'])
      .orderBy('id', 'desc')
      .first()

    if (existingDraft) {
      await existingDraft.$query().patch({
        pageId: currentPage ? currentPage.id : existingDraft.pageId,
        baseHash: currentPage ? currentPage.hash : existingDraft.baseHash,
        title: targetTitle,
        description: targetDescription,
        content: pageData.content,
        contentType,
        editorKey: resolvedEditor,
        tags: normalizedTags
      })
      WIKI.logger.info(`(STORAGE/${moduleName}) Updated workflow draft #${existingDraft.id} for [${contentPath.locale}] ${contentPath.path}`)
      return { status: 'draft', draftId: existingDraft.id, path: contentPath.path, locale: contentPath.locale }
    }

    const inserted = await DetranWfDraft.query().insert({
      pageId: currentPage ? currentPage.id : null,
      baseHash: currentPage ? currentPage.hash : null,
      path: contentPath.path,
      locale: contentPath.locale,
      title: targetTitle,
      description: targetDescription,
      content: pageData.content,
      contentType,
      editorKey: resolvedEditor,
      tags: normalizedTags,
      decisions: '{}',
      state: 'draft',
      approvalMode: '1_level',
      currentLevel: 1,
      authorId: user && user.id ? Number(user.id) : 1
    })
    WIKI.logger.info(`(STORAGE/${moduleName}) Created workflow draft #${inserted.id} for [${contentPath.locale}] ${contentPath.path}`)
    return { status: 'draft', draftId: inserted.id, path: contentPath.path, locale: contentPath.locale }
  },

  async processPage ({ user, fullPath, relPath, contentType, moduleName }) {
    const normalizedRelPath = normalizeRelPath(relPath)
    if (shouldIgnoreRepoFile(normalizedRelPath)) {
      return { status: 'skipped', reason: 'ignored_repo_file', relPath: normalizedRelPath }
    }

    const contentPath = pageHelper.getPagePath(normalizedRelPath)
    const itemContents = await fs.readFile(path.join(fullPath, normalizedRelPath), 'utf8')
    const pageData = WIKI.models.pages.parseMetadata(itemContents, contentType)

    if (!pageData || !String(pageData.content || '').trim()) {
      WIKI.logger.warn(`(STORAGE/${moduleName}) Skipping empty page content: ${normalizedRelPath}`)
      return { status: 'skipped', reason: 'empty_content', path: contentPath.path, locale: contentPath.locale }
    }

    const currentPage = await WIKI.models.pages.getPageFromDb({
      path: contentPath.path,
      locale: contentPath.locale
    })
    const parsedTags = parseTagsList(pageData.tags)
    const wfAction = resolveImportWorkflowAction(pageData)

    if (wfAction.mode === 'draft') {
      try {
        return await this.upsertWorkflowDraftFromImport({
          user,
          currentPage,
          contentPath,
          pageData,
          contentType,
          parsedTags,
          moduleName
        })
      } catch (draftErr) {
        WIKI.logger.warn(`(STORAGE/${moduleName}) Failed to route ${normalizedRelPath} into workflow draft, skipping direct publish: ${draftErr.message}`)
        return { status: 'error', path: contentPath.path, locale: contentPath.locale, error: draftErr.message }
      }
    }

    const resolvedTitle = String(
      _.get(pageData, 'title') ||
      (currentPage ? currentPage.title : extractMarkdownTitleFallback(pageData.content, contentPath))
    ).trim()
    const resolvedDescription = String(
      _.get(pageData, 'description', currentPage ? currentPage.description : '') || ''
    )

    if (currentPage) {
      // Already in the DB, mark as modified
      WIKI.logger.info(`(STORAGE/${moduleName}) Page marked as modified: ${normalizedRelPath}`)
      await WIKI.models.pages.updatePage({
        id: currentPage.id,
        title: resolvedTitle || currentPage.title,
        description: resolvedDescription,
        tags: parsedTags !== null ? parsedTags : (currentPage.tags || []).map(t => t.tag),
        isPublished: true,
        isPrivate: false,
        content: pageData.content,
        user: user,
        skipStorage: true,
        skipAccessCheck: true
      })
      return { status: 'updated', path: contentPath.path, locale: contentPath.locale }
    } else {
      // Not in the DB, mark as new
      WIKI.logger.info(`(STORAGE/${moduleName}) Page marked as new: ${normalizedRelPath}`)
      const defaultEditor = await WIKI.models.editors.getDefaultEditor(contentType)
      const resolvedEditor = _.get(pageData, 'editor') || defaultEditor
      await WIKI.models.pages.createPage({
        path: contentPath.path,
        locale: contentPath.locale,
        title: resolvedTitle,
        description: resolvedDescription,
        tags: parsedTags || [],
        isPublished: true,
        isPrivate: false,
        content: pageData.content,
        user: user,
        editor: resolvedEditor,
        skipStorage: true,
        skipAccessCheck: true
      })
      return { status: 'created', path: contentPath.path, locale: contentPath.locale }
    }
  },

  async processAsset ({ user, relPath, file, moduleName }) {
    WIKI.logger.info(`(STORAGE/${moduleName}) Asset marked for import: ${relPath}`)

    // -> Get all folder paths
    if (!this.assetFolders) {
      this.assetFolders = await WIKI.models.assetFolders.getAllPaths()
    }

    // -> Find existing folder
    const filePathInfo = path.parse(file.path)
    const folderPath = path.dirname(relPath).replace(/\\/g, '/')
    let folderId = _.toInteger(_.findKey(this.assetFolders, fld => { return fld === folderPath })) || null

    // -> Create missing folder structure
    if (!folderId && folderPath !== '.') {
      const folderParts = folderPath.split('/')
      let currentFolderPath = []
      let currentFolderParentId = null
      for (const folderPart of folderParts) {
        currentFolderPath.push(folderPart)
        const existingFolderId = _.findKey(this.assetFolders, fld => { return fld === currentFolderPath.join('/') })
        if (!existingFolderId) {
          const newFolderObj = await WIKI.models.assetFolders.query().insert({
            slug: folderPart,
            name: folderPart,
            parentId: currentFolderParentId
          })
          _.set(this.assetFolders, newFolderObj.id, currentFolderPath.join('/'))
          currentFolderParentId = newFolderObj.id
        } else {
          currentFolderParentId = _.toInteger(existingFolderId)
        }
      }
      folderId = currentFolderParentId
    }

    // -> Import asset
    await WIKI.models.assets.upload({
      mode: 'import',
      originalname: filePathInfo.base,
      ext: filePathInfo.ext,
      mimetype: mime(filePathInfo.base) || 'application/octet-stream',
      size: file.stats.size,
      folderId: folderId,
      path: file.path,
      assetPath: relPath,
      user: user,
      skipStorage: true
    })
  },

  clearFolderCache () {
    this.assetFolders = null
  }
}
