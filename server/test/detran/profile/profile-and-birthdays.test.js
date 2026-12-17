const { EventEmitter } = require('events')
const path = require('path')
const os = require('os')
const fs = require('fs-extra')
const express = require('express')
const Knex = require('knex')
const { Model } = require('objection')

const sectorsMigration = require('../../../detran/migrations/20261215110000_create_detran_sectors_table')
const profilesMigration = require('../../../detran/migrations/20261215170000_create_detran_user_profiles_table')
const DetranSector = require('../../../models/detranSector')
const DetranUserProfile = require('../../../models/detranUserProfile')
const DetranUserAvatar = require('../../../models/detranUserAvatar')
const {
  AVATAR_MAX_BYTES,
  PRESET_AVATARS,
  detectAvatarMime,
  validateAvatarBinary,
  validateBirthDate,
  validateAvatarUrl,
  computeBirthdaysPayload,
  readAvatarBinary,
  saveUserAvatarUpload
} = require('../../../detran/profile/service')
const { profileRouter, birthdaysRouter } = require('../../../detran/profile/router')

jest.setTimeout(20000)

// Minimal valid magic-byte buffers for JPEG, PNG and WebP
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
  0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
])
const VALID_JPEG = Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01])
const VALID_WEBP = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii')
])
const FAKE_SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>', 'utf8')
const VALID_GIF = Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'binary')

function createTestApp (getUser) {
  const app = express()
  app.use(express.json({ limit: '4mb' }))
  app.use((req, res, next) => {
    req.user = typeof getUser === 'function' ? getUser(req) : null
    next()
  })
  app.use('/api/detran/profile', profileRouter)
  app.use('/api/detran/birthdays', birthdaysRouter)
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
      const rawBuf = Buffer.concat(chunks)
      const ct = String(responseHeaders['content-type'] || '')
      let parsedBody = rawBuf
      if (ct.includes('application/json') || ct.includes('text/')) {
        const rawText = rawBuf.toString('utf8')
        try {
          parsedBody = rawText ? JSON.parse(rawText) : null
        } catch (err) {
          parsedBody = rawText
        }
      }
      res.emit('finish')
      resolve({
        status: res.statusCode,
        headers: responseHeaders,
        body: parsedBody,
        rawBuffer: rawBuf
      })
    }

    app(req, res, err => {
      if (err) return reject(err)
      return resolve({
        status: res.statusCode || 404,
        headers: responseHeaders,
        body: null,
        rawBuffer: Buffer.alloc(0)
      })
    })
  })
}

describe('Detran User Profile, First-Login Onboarding & Birthdays (LGPD)', () => {
  let knex
  let originalWiki
  let tmpDataRoot
  let consoleLogSpy

  const userAlice = {
    id: 10,
    name: 'Alice Ferreira',
    email: 'alice@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [3]
  }

  const userBruno = {
    id: 11,
    name: 'Bruno Mendes',
    email: 'bruno@detran.mg.gov.br',
    permissions: ['read:pages'],
    groups: [3]
  }

  const userGuest = {
    id: 2,
    name: 'Guest',
    email: 'guest@example.com',
    permissions: ['read:pages'],
    groups: [2]
  }

  beforeAll(async () => {
    originalWiki = global.WIKI
    consoleLogSpy = jest.spyOn(console, 'log').mockImplementation(() => {})
    tmpDataRoot = path.join(os.tmpdir(), `detran-profile-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`)
    await fs.ensureDir(tmpDataRoot)

    knex = Knex({
      client: 'sqlite3',
      connection: { filename: ':memory:' },
      useNullAsDefault: true
    })
    Model.knex(knex)
    DetranSector.knex(knex)
    DetranUserProfile.knex(knex)
    DetranUserAvatar.knex(knex)

    await knex.schema.createTable('users', table => {
      table.increments('id').primary()
      table.string('name').notNullable()
      table.string('email').notNullable()
      table.string('jobTitle').defaultTo('')
      table.string('location').defaultTo('')
      table.string('pictureUrl').defaultTo('')
      table.boolean('isActive').defaultTo(true)
    })

    await sectorsMigration.up(knex)
    await profilesMigration.up(knex)
  })

  afterAll(async () => {
    global.WIKI = originalWiki
    if (consoleLogSpy) consoleLogSpy.mockRestore()
    if (knex) await knex.destroy()
  })

  beforeEach(async () => {
    await knex('detranUserAvatars').del()
    await knex('detranUserProfiles').del()
    await knex('users').del()

    await knex('users').insert([
      { id: 2, name: 'Guest', email: 'guest@example.com', isActive: true },
      { id: 10, name: 'Alice Ferreira', email: 'alice@detran.mg.gov.br', jobTitle: '', location: '', pictureUrl: '', isActive: true },
      { id: 11, name: 'Bruno Mendes', email: 'bruno@detran.mg.gov.br', jobTitle: '', location: '', pictureUrl: '', isActive: true },
      { id: 12, name: 'Carla Inativa', email: 'carla@detran.mg.gov.br', jobTitle: '', location: '', pictureUrl: '', isActive: false }
    ])

    global.WIKI = {
      ROOTPATH: tmpDataRoot,
      config: { dataPath: 'data' },
      models: {
        knex,
        users: {
          query: () => ({
            select: (...cols) => ({
              findById: id => knex('users').select(cols).where('id', id).first()
            }),
            patch: data => ({
              where: (col, val) => knex('users').where(col, val).update(data)
            })
          }),
          refreshToken: async uid => ({ token: `refreshed-jwt-for-${uid}` })
        }
      }
    }
  })

  describe('1. Pure validation helpers (birthDate, avatar magic bytes, avatarUrl allowlist)', () => {
    test('validateBirthDate accepts real calendar dates and rejects invalid/future/pre-1900 dates', () => {
      const refNow = new Date('2026-12-15T15:00:00Z')
      expect(validateBirthDate('1990-08-25', refNow)).toBe('1990-08-25')
      expect(validateBirthDate('1992-02-29', refNow)).toBe('1992-02-29')
      expect(validateBirthDate('', refNow)).toBeNull()
      expect(validateBirthDate(null, refNow)).toBeNull()

      expect(() => validateBirthDate('2025-02-29', refNow)).toThrow(/inválida/i)
      expect(() => validateBirthDate('2026-02-30', refNow)).toThrow(/inválida/i)
      expect(() => validateBirthDate('2026-12-20', refNow)).toThrow(/futuro/i)
      expect(() => validateBirthDate('1899-01-01', refNow)).toThrow(/1900/i)
      expect(() => validateBirthDate('25/08/1990', refNow)).toThrow(/AAAA-MM-DD/i)
    })

    test('detectAvatarMime & validateAvatarBinary accept strictly JPG/PNG/WebP <= 2MB and block SVG/GIF/oversized', () => {
      expect(detectAvatarMime(VALID_PNG)).toBe('image/png')
      expect(detectAvatarMime(VALID_JPEG)).toBe('image/jpeg')
      expect(detectAvatarMime(VALID_WEBP)).toBe('image/webp')
      expect(detectAvatarMime(FAKE_SVG)).toBeNull()
      expect(detectAvatarMime(VALID_GIF)).toBeNull()

      expect(validateAvatarBinary(VALID_PNG).ext).toBe('.png')
      expect(validateAvatarBinary(VALID_JPEG).ext).toBe('.jpg')
      expect(validateAvatarBinary(VALID_WEBP).ext).toBe('.webp')

      expect(() => validateAvatarBinary(FAKE_SVG)).toThrow(/JPG, PNG ou WebP/i)
      expect(() => validateAvatarBinary(VALID_GIF)).toThrow(/JPG, PNG ou WebP/i)
      expect(() => validateAvatarBinary(Buffer.alloc(0))).toThrow()

      const tooBig = Buffer.concat([VALID_PNG, Buffer.alloc(AVATAR_MAX_BYTES + 10)])
      expect(() => validateAvatarBinary(tooBig)).toThrow(/2 MB/i)
    })

    test('validateAvatarUrl allows only empty, official presets, or own uploaded avatar', () => {
      expect(validateAvatarUrl('', 10)).toBe('')
      expect(validateAvatarUrl(PRESET_AVATARS[0].url, 10)).toBe(PRESET_AVATARS[0].url)
      expect(validateAvatarUrl('/api/detran/profile/avatars/avatar_10_17000000_abcdef.png', 10))
        .toBe('/api/detran/profile/avatars/avatar_10_17000000_abcdef.png')

      // Cannot spoof another user's avatar or external/XSS URLs
      expect(() => validateAvatarUrl('/api/detran/profile/avatars/avatar_11_17000000_abcdef.png', 10)).toThrow()
      expect(() => validateAvatarUrl('https://evil.example/avatar.png', 10)).toThrow()
      expect(() => validateAvatarUrl('javascript:alert(1)', 10)).toThrow()
      expect(() => validateAvatarUrl('/api/detran/profile/avatars/../../etc/passwd', 10)).toThrow()
    })
  })

  describe('2. LGPD Birthdays Computation (no birthYear/birthDate leak, respects opt-out & active users)', () => {
    test('computeBirthdaysPayload strips birthDate/birthYear/email, honors showBirthday=false, sorts and marks today', () => {
      const refDate = new Date('2026-12-15T15:00:00Z')
      const payload = computeBirthdaysPayload([
        {
          userId: 10,
          name: 'Alice Ferreira',
          email: 'alice@detran.mg.gov.br',
          phoneExtension: '3100',
          birthDate: '1988-12-15',
          showBirthday: true,
          isActive: true,
          department: 'Diretoria de TI (DTI)',
          jobTitle: 'Analista',
          avatarUrl: PRESET_AVATARS[0].url
        },
        {
          userId: 11,
          name: 'Bruno Mendes',
          email: 'bruno@detran.mg.gov.br',
          birthDate: '1991-12-03',
          showBirthday: true,
          isActive: true,
          department: 'ASCOM'
        },
        {
          userId: 12,
          name: 'Privado Silva',
          birthDate: '1990-12-15',
          showBirthday: false,
          isActive: true
        },
        {
          userId: 13,
          name: 'Inativo Souza',
          birthDate: '1985-12-15',
          showBirthday: true,
          isActive: false
        },
        {
          userId: 14,
          name: 'Outro Mês',
          birthDate: '1993-05-10',
          showBirthday: true,
          isActive: true
        }
      ], { referenceDate: refDate })

      expect(payload.month).toBe(12)
      expect(payload.monthLabel).toBe('Dezembro')
      expect(payload.totalMonth).toBe(2)
      expect(payload.totalToday).toBe(1)

      // Ordered by birthDay ascending: day 3 before day 15
      expect(payload.monthList.map(i => i.userId)).toEqual([11, 10])
      expect(payload.today.map(i => i.userId)).toEqual([10])
      expect(payload.today[0].displayDate).toBe('15/12')
      expect(payload.today[0].isToday).toBe(true)

      // Strict LGPD check: NO birthYear, NO birthDate, NO age, NO email, NO phoneExtension
      for (const item of payload.monthList) {
        expect(item).not.toHaveProperty('birthDate')
        expect(item).not.toHaveProperty('birthYear')
        expect(item).not.toHaveProperty('age')
        expect(item).not.toHaveProperty('email')
        expect(item).not.toHaveProperty('phoneExtension')
      }
    })
  })

  describe('3. Onboarding State Machine & Profile REST APIs', () => {
    test('rejects unauthenticated and guest users with 401 across all endpoints', async () => {
      const appGuest = createTestApp(() => userGuest)
      expect((await dispatchRequest(appGuest, { method: 'GET', url: '/api/detran/profile/me' })).status).toBe(401)
      expect((await dispatchRequest(appGuest, { method: 'PUT', url: '/api/detran/profile/me', body: {} })).status).toBe(401)
      expect((await dispatchRequest(appGuest, { method: 'POST', url: '/api/detran/profile/onboarding/skip' })).status).toBe(401)
      expect((await dispatchRequest(appGuest, { method: 'GET', url: '/api/detran/birthdays' })).status).toBe(401)
    })

    test('new user starts pending, can skip without re-opening, then complete onboarding and sync core users table', async () => {
      const app = createTestApp(() => userAlice)

      // 1. Initial GET returns pending + sectors + presets
      const initial = await dispatchRequest(app, { method: 'GET', url: '/api/detran/profile/me' })
      expect(initial.status).toBe(200)
      expect(initial.body.ok).toBe(true)
      expect(initial.body.profile.onboardingStatus).toBe('pending')
      expect(initial.body.profile.shouldShowOnboarding).toBe(true)
      expect(initial.body.sectors.length).toBeGreaterThanOrEqual(1)
      expect(initial.body.presetAvatars.length).toBe(PRESET_AVATARS.length)

      // 2. Skip onboarding (must still require onboarding on next login until fully completed)
      const skipped = await dispatchRequest(app, { method: 'POST', url: '/api/detran/profile/onboarding/skip' })
      expect(skipped.status).toBe(200)
      expect(skipped.body.profile.onboardingStatus).toBe('skipped')
      expect(skipped.body.profile.shouldShowOnboarding).toBe(true)

      // 3. Complete onboarding with sectorId, birthday, preferences, and preset avatar
      const firstSector = initial.body.sectors[0]
      const saved = await dispatchRequest(app, {
        method: 'PUT',
        url: '/api/detran/profile/me',
        body: {
          birthDate: '1992-07-18',
          showBirthday: true,
          sectorId: firstSector.id,
          jobTitle: 'Analista de Trânsito',
          phoneExtension: '(31) 3915-2040',
          bio: 'Atuação em projetos da intranet.',
          avatarUrl: PRESET_AVATARS[1].url,
          interests: ['Habilitação (CNH)', 'Tecnologia e Sistemas'],
          preferredUnits: [firstSector.displayName],
          completeOnboarding: true
        }
      })
      expect(saved.status).toBe(200)
      expect(saved.body.ok).toBe(true)
      expect(saved.body.profile.onboardingStatus).toBe('completed')
      expect(saved.body.profile.shouldShowOnboarding).toBe(false)
      expect(saved.body.profile.department).toBe(firstSector.displayName)
      expect(saved.body.profile.interests).toEqual(['Habilitação (CNH)', 'Tecnologia e Sistemas'])
      expect(saved.body.jwt).toBe('refreshed-jwt-for-10')

      // Core `users` table synced
      const dbUser = await knex('users').where('id', 10).first()
      expect(dbUser.jobTitle).toBe('Analista de Trânsito')
      expect(dbUser.location).toBe(firstSector.displayName)
      expect(dbUser.pictureUrl).toBe(PRESET_AVATARS[1].url)

      // 4. Calling skip again after completion does NOT downgrade completed status
      const skipAfterComplete = await dispatchRequest(app, { method: 'POST', url: '/api/detran/profile/onboarding/skip' })
      expect(skipAfterComplete.status).toBe(200)
      expect(skipAfterComplete.body.profile.onboardingStatus).toBe('completed')

      // 5. Public birthdays endpoint returns Alice in month 7 WITHOUT leaking year
      const bdayRes = await dispatchRequest(app, { method: 'GET', url: '/api/detran/birthdays?month=7' })
      expect(bdayRes.status).toBe(200)
      expect(bdayRes.body.ok).toBe(true)
      expect(bdayRes.body.month).toBe(7)
      expect(bdayRes.body.totalMonth).toBe(1)
      expect(bdayRes.body.monthList[0]).toMatchObject({
        userId: 10,
        name: 'Alice Ferreira',
        displayDate: '18/07',
        birthDay: 18,
        birthMonth: 7
      })
      expect(bdayRes.body.monthList[0]).not.toHaveProperty('birthDate')
      expect(bdayRes.body.monthList[0]).not.toHaveProperty('birthYear')

      // 6. When Alice opts out (showBirthday=false), she disappears from /api/detran/birthdays
      const optOut = await dispatchRequest(app, {
        method: 'PUT',
        url: '/api/detran/profile/me',
        body: { showBirthday: false }
      })
      expect(optOut.status).toBe(200)
      expect(optOut.body.profile.showBirthday).toBe(false)

      const bdayAfterOptOut = await dispatchRequest(app, { method: 'GET', url: '/api/detran/birthdays?month=7' })
      expect(bdayAfterOptOut.status).toBe(200)
      expect(bdayAfterOptOut.body.totalMonth).toBe(0)
    })

    test('supports custom department ("Outro") when sectorId is null', async () => {
      const app = createTestApp(() => userBruno)
      const res = await dispatchRequest(app, {
        method: 'PUT',
        url: '/api/detran/profile/me',
        body: {
          sectorId: null,
          department: 'CIRETRAN Uberlândia',
          jobTitle: 'Coordenador Regional',
          completeOnboarding: true
        }
      })
      expect(res.status).toBe(200)
      expect(res.body.profile.sectorId).toBeNull()
      expect(res.body.profile.department).toBe('CIRETRAN Uberlândia')
    })
  })

  describe('4. Avatar Upload, Serving Security & DB Fallback', () => {
    test('uploads valid PNG dataUrl, blocks SVG/spoofed dataUrl, serves with nosniff and recovers from DB fallback', async () => {
      const app = createTestApp(() => userAlice)

      // Block SVG payload masquerading as image/png
      const spoofedSvg = `data:image/png;base64,${FAKE_SVG.toString('base64')}`
      const blockedRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/api/detran/profile/avatar',
        body: { dataUrl: spoofedSvg }
      })
      expect(blockedRes.status).toBe(400)
      expect(blockedRes.body.ok).toBe(false)

      // Upload valid PNG
      const validDataUrl = `data:image/png;base64,${VALID_PNG.toString('base64')}`
      const uploadRes = await dispatchRequest(app, {
        method: 'POST',
        url: '/api/detran/profile/avatar',
        body: { dataUrl: validDataUrl }
      })
      expect(uploadRes.status).toBe(200)
      expect(uploadRes.body.ok).toBe(true)
      expect(uploadRes.body.avatarUrl).toMatch(/^\/api\/detran\/profile\/avatars\/avatar_10_.+\.png$/)
      expect(uploadRes.body.jwt).toBe('refreshed-jwt-for-10')

      // Serve uploaded avatar
      const serveRes = await dispatchRequest(app, {
        method: 'GET',
        url: uploadRes.body.avatarUrl
      })
      expect(serveRes.status).toBe(200)
      expect(serveRes.headers['content-type']).toBe('image/png')
      expect(serveRes.headers['x-content-type-options']).toBe('nosniff')
      expect(Buffer.compare(serveRes.rawBuffer, VALID_PNG)).toBe(0)

      // Verify path traversal rejection
      const travRes = await dispatchRequest(app, {
        method: 'GET',
        url: '/api/detran/profile/avatars/..%2F..%2Fpackage.json'
      })
      expect(travRes.status).toBe(404)

      // Verify DB fallback when local directory is empty (e.g. fresh container disk)
      const emptyDir = path.join(tmpDataRoot, 'empty-fallback-dir')
      await fs.ensureDir(emptyDir)
      const filename = uploadRes.body.avatarUrl.split('/').pop()
      const recovered = await readAvatarBinary(filename, { avatarsDir: emptyDir })
      expect(recovered).not.toBeNull()
      expect(recovered.mimeType).toBe('image/png')
      expect(Buffer.compare(recovered.buffer, VALID_PNG)).toBe(0)
    })

    test('saveUserAvatarUpload works cleanly with WebP and JPEG buffers', async () => {
      const resJpg = await saveUserAvatarUpload(userBruno, { buffer: VALID_JPEG })
      expect(resJpg.mimeType).toBe('image/jpeg')
      expect(resJpg.avatarUrl).toMatch(/\.jpg$/)

      const resWebp = await saveUserAvatarUpload(userBruno, { buffer: VALID_WEBP })
      expect(resWebp.mimeType).toBe('image/webp')
      expect(resWebp.avatarUrl).toMatch(/\.webp$/)
    })
  })
})
