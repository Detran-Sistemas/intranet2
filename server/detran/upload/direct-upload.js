const _ = require('lodash')
const multer = require('multer')
const path = require('path')
const fs = require('fs-extra')
const sanitize = require('sanitize-filename')
const { logSecurityAuditEvent, extractClientIp } = require('../../helpers/security-audit-logger')

/* global WIKI */

const ALLOWED_RASTER_MIME_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/bmp': '.bmp'
}

const ALLOWED_RASTER_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.bmp'])

/**
 * Inspect actual binary magic bytes to identify raster image format without trusting
 * client-supplied MIME types or file extensions.
 *
 * @param {Buffer} buf
 * @returns {string|null} Detected MIME type or null if invalid/non-raster
 */
function detectRasterImageMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 2) return null

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47 &&
    buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A
  ) {
    return 'image/png'
  }

  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
    return 'image/jpeg'
  }

  // GIF: GIF87a or GIF89a
  if (
    buf.length >= 6 &&
    buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) && buf[5] === 0x61
  ) {
    return 'image/gif'
  }

  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp'
  }

  // BMP: BM
  if (buf[0] === 0x42 && buf[1] === 0x4D) {
    return 'image/bmp'
  }

  return null
}

/**
 * Read up to maxBytes from file path safely for magic-byte verification.
 */
async function readFileHeaderBytes(filePath, maxBytes = 16) {
  let fd
  try {
    fd = await fs.open(filePath, 'r')
    const buf = Buffer.alloc(maxBytes)
    const { bytesRead } = await fs.read(fd, buf, 0, maxBytes, 0)
    return buf.slice(0, bytesRead)
  } finally {
    if (fd !== undefined) {
      await fs.close(fd).catch(() => {})
    }
  }
}

/**
 * Remove rejected upload tempfiles only when strictly confined to uploadDir.
 */
async function safeCleanupTempFile(filePath, uploadDir) {
  if (!filePath || !uploadDir) return
  try {
    const resolvedUploadDir = path.resolve(uploadDir)
    const resolvedTarget = path.resolve(filePath)
    if (resolvedTarget.startsWith(resolvedUploadDir + path.sep)) {
      await fs.remove(resolvedTarget)
    }
  } catch {
    // Ignore cleanup errors
  }
}

/**
 * Middleware de preparação multipart para o endpoint /upload do Editor Transparente
 */
function directUploadMultipartMiddleware(req, res, next) {
  const contentType = String((req.headers && req.headers['content-type']) || '').toLowerCase()
  if (contentType.includes('multipart/form-data')) {
    const uploadDir = path.resolve(WIKI.ROOTPATH, WIKI.config.dataPath, 'uploads')
    fs.ensureDirSync(uploadDir)
    return multer({
      dest: uploadDir,
      limits: {
        fileSize: _.get(WIKI, 'config.uploads.maxFileSize', 10 * 1024 * 1024),
        files: 1
      }
    }).any()(req, res, next)
  }
  next()
}

/**
 * Handler seguro (fail-closed + allowlist raster) para POST /upload
 */
async function directUploadHandler(req, res) {
  try {
    const user = req && req.user ? req.user : null
    const userId = user && user.id ? Number(user.id) : 0
    const hasPerm = Boolean(
      user && (
        userId === 1 ||
        _.some(user.permissions, pm => _.includes(['write:assets', 'write:pages', 'manage:system', 'publish:comunicados'], pm))
      )
    )

    if (!user || userId <= 0 || userId === 2 || !hasPerm) {
      return res.status(403).json({
        ok: false,
        succeeded: false,
        message: 'Sem permissão para enviar arquivos de mídia.'
      })
    }

    const uploadDir = path.resolve(WIKI.ROOTPATH, WIKI.config.dataPath, 'uploads')
    await fs.ensureDir(uploadDir)

    let fileMeta = _.get(req, 'files[0]', null)

    // Support base64 dataUrl payload from Smart Paste (strictly raster images)
    if (!fileMeta && req.body && req.body.dataUrl) {
      const match = String(req.body.dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/)
      if (!match) {
        return res.status(400).json({
          ok: false,
          succeeded: false,
          message: 'Formato de imagem em base64 inválido.'
        })
      }
      const mimeType = match[1].toLowerCase()
      const allowedExt = ALLOWED_RASTER_MIME_EXT[mimeType]
      if (!allowedExt) {
        return res.status(400).json({
          ok: false,
          succeeded: false,
          message: 'Tipo de imagem não permitido. Envie apenas imagens raster (PNG, JPG, GIF, WEBP ou BMP).'
        })
      }

      const buffer = Buffer.from(match[2], 'base64')
      const detectedDataUrlMime = detectRasterImageMime(buffer)
      if (!detectedDataUrlMime) {
        return res.status(400).json({
          ok: false,
          succeeded: false,
          message: 'Conteúdo binário inválido: o arquivo não é uma imagem raster autêntica (PNG, JPG, GIF, WEBP ou BMP).'
        })
      }
      const tempName = `paste_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      const tempPath = path.join(uploadDir, tempName)
      await fs.writeFile(tempPath, buffer)

      fileMeta = {
        originalname: req.body.filename || `${tempName}${ALLOWED_RASTER_MIME_EXT[detectedDataUrlMime] || allowedExt}`,
        mimetype: detectedDataUrlMime,
        size: buffer.length,
        path: tempPath
      }
    }

    if (!fileMeta) {
      return res.status(400).json({
        ok: false,
        succeeded: false,
        message: 'Nenhum arquivo de imagem recebido no upload.'
      })
    }

    const mimeType = String(fileMeta.mimetype || '').toLowerCase()
    const parsed = path.parse(fileMeta.originalname || '')
    const rawExt = (parsed.ext || '').toLowerCase()
    const mimeExt = ALLOWED_RASTER_MIME_EXT[mimeType] || ''

    if (!mimeExt || (rawExt && !ALLOWED_RASTER_EXTS.has(rawExt))) {
      await safeCleanupTempFile(fileMeta.path, uploadDir)
      logSecurityAuditEvent({
        category: 'upload',
        outcome: 'blocked',
        reason: 'disallowed_extension_or_mime',
        filename: fileMeta.originalname || null,
        userId,
        ip: extractClientIp(req)
      })
      return res.status(400).json({
        ok: false,
        succeeded: false,
        message: 'Extensão ou formato não permitido. Envie apenas imagens raster (PNG, JPG, GIF, WEBP ou BMP).'
      })
    }

    if (fileMeta.path) {
      const headerBuf = await readFileHeaderBytes(fileMeta.path, 16)
      const detectedMime = detectRasterImageMime(headerBuf)
      if (!detectedMime) {
        await safeCleanupTempFile(fileMeta.path, uploadDir)
        logSecurityAuditEvent({
          category: 'upload',
          outcome: 'blocked',
          reason: 'invalid_magic_bytes',
          filename: fileMeta.originalname || null,
          userId,
          ip: extractClientIp(req)
        })
        return res.status(400).json({
          ok: false,
          succeeded: false,
          message: 'Assinatura binária inválida: o arquivo enviado não corresponde a uma imagem raster válida.'
        })
      }
    }

    const ext = rawExt && ALLOWED_RASTER_EXTS.has(rawExt) ? rawExt : mimeExt
    let baseName = sanitize((parsed.name || 'imagem').toLowerCase().replace(/[\s,;#]+/g, '_'))
    if (!baseName || ['image', 'clipboard', 'paste', 'blob', 'upload', 'captura'].includes(baseName)) {
      baseName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    } else {
      baseName = `${baseName}_${Date.now()}`
    }

    const safeFilename = sanitize(`${baseName}${ext}`)
    fileMeta.originalname = safeFilename

    await WIKI.models.assets.upload({
      ...fileMeta,
      mode: 'upload',
      folderId: null,
      assetPath: safeFilename,
      user
    })

    const publicUrl = `/${safeFilename}`
    return res.status(200).json({
      ok: true,
      succeeded: true,
      path: publicUrl,
      url: publicUrl,
      filename: safeFilename
    })
  } catch (err) {
    if (typeof WIKI !== 'undefined' && WIKI && WIKI.logger) {
      WIKI.logger.warn(err)
    }
    return res.status(500).json({
      ok: false,
      succeeded: false,
      message: err.message || 'Falha interna ao processar upload de mídia.'
    })
  }
}

function registerDirectUpload(router) {
  router.post('/upload', directUploadMultipartMiddleware, directUploadHandler)
}

module.exports = {
  ALLOWED_RASTER_MIME_EXT,
  ALLOWED_RASTER_EXTS,
  detectRasterImageMime,
  safeCleanupTempFile,
  directUploadMultipartMiddleware,
  directUploadHandler,
  registerDirectUpload
}
