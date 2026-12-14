const {
  RESERVED_PREFIXES,
  LOCALE_SEGMENT_REGEX,
  TEMPORARY_DRAFT_REGEX,
  INVALID_CHARS_REGEX,
  normalizePath,
  normalizePolicyPrefix,
  isReservedPath,
  isTemporaryDraftPath,
  validatePath
} = require('../../../detran/workflow/path-validator')

describe('Detran Workflow - Shared Path Validator (TDD)', () => {
  test('exports expected constants and 22 reserved prefixes', () => {
    expect(RESERVED_PREFIXES instanceof Set).toBe(true)
    expect(RESERVED_PREFIXES.size).toBe(22)
    expect(LOCALE_SEGMENT_REGEX).toBeInstanceOf(RegExp)
    expect(TEMPORARY_DRAFT_REGEX).toBeInstanceOf(RegExp)
    expect(INVALID_CHARS_REGEX).toBeInstanceOf(RegExp)
  })

  test('normalizePath trims outer whitespace without hiding leading or trailing slashes', () => {
    expect(normalizePath('  normativos/portaria-01  ')).toBe('normativos/portaria-01')
    expect(normalizePath('  /normativos/  ')).toBe('/normativos/')
    expect(normalizePath(null)).toBe('')
    expect(normalizePolicyPrefix('  /Normativos//Portarias/ ')).toBe('/normativos/portarias')
    expect(normalizePolicyPrefix('/')).toBe('/')
  })

  test('accepts valid paths and detects temporary rascunhos/novo-* drafts', () => {
    const regular = validatePath('normativos/portaria-01_v2')
    expect(regular).toEqual({
      valid: true,
      normalizedPath: 'normativos/portaria-01_v2',
      isTemporary: false,
      isReserved: false,
      reason: null,
      code: null
    })

    const temp = validatePath('  rascunhos/novo-1732700000  ')
    expect(temp).toEqual({
      valid: true,
      normalizedPath: 'rascunhos/novo-1732700000',
      isTemporary: true,
      isReserved: false,
      reason: null,
      code: null
    })

    expect(isTemporaryDraftPath('rascunhos/novo-abc')).toBe(true)
    expect(isTemporaryDraftPath('/RASCUNHOS/NOVO-XYZ')).toBe(true)
    expect(isTemporaryDraftPath('rascunhos/oficial')).toBe(false)
  })

  test('rejects non-string, empty, whitespace-only, and leading/trailing slash paths', () => {
    for (const bad of [null, undefined, 123, '', '   ', '/', '/normas', 'normas/', ' /normas/ ']) {
      const res = validatePath(bad)
      expect(res.valid).toBe(false)
      expect(res.reason).toBeTruthy()
    }
  })

  test('rejects traversal, double slashes, backslash, spaces, control chars, and all invalid symbols', () => {
    const structuralBad = [
      '.',
      '..',
      './normas',
      'normas/./sub',
      'normas/../sub',
      'normas..sub',
      'normas//sub',
      'normas\\sub',
      'normas com espaco',
      'normas\ttab',
      'normas\nline',
      'normas\x00null'
    ]
    for (const p of structuralBad) {
      const res = validatePath(p)
      expect(res.valid).toBe(false)
    }

    const forbiddenChars = ['#', '$', '^', '=', '*', ';', ':', '&', '?', '(', ')', '[', ']', '{', '}', '"', "'", '>', '<', ',', '@', '!', '%', '`', '~', '|']
    for (const ch of forbiddenChars) {
      const res = validatePath(`normas/doc${ch}1`)
      expect(res.valid).toBe(false)
      expect(res.code).toBe('INVALID_CHARS')
    }

    const singleDotRes = validatePath('normativos/portaria-1.0')
    expect(singleDotRes.valid).toBe(false)
    expect(singleDotRes.isReserved).toBe(false)
    expect(singleDotRes.code).toBe('DOT_NOT_ALLOWED')
  })

  test('rejects single-character prefixes and locale prefixes', () => {
    for (const p of ['a', 'x/doc', '1/pagina', 'pt-br/normas', 'en/guia', 'PT/doc', 'en-US/help']) {
      const res = validatePath(p)
      expect(res.valid).toBe(false)
      expect(res.isReserved).toBe(true)
      expect(isReservedPath(p)).toBe(true)
    }
  })

  test('rejects all 22 reserved prefixes case-insensitively', () => {
    const all22 = [
      'login',
      'logout',
      'register',
      'verify',
      'login-reset',
      'admin',
      'apps',
      'sso',
      'api',
      'upload',
      'graphql',
      'graphql-subscriptions',
      'favicons',
      'fonts',
      'img',
      'js',
      'svg',
      'healthz',
      'robots.txt',
      '_assets',
      '_userav',
      '.well-known'
    ]
    expect(all22).toHaveLength(22)

    for (const prefix of all22) {
      const lowerRes = validatePath(`${prefix}/subpage`)
      expect(lowerRes.valid).toBe(false)
      expect(lowerRes.isReserved).toBe(true)
      expect(lowerRes.code).toBe('RESERVED_PREFIX')

      const upperRes = validatePath(prefix.toUpperCase())
      expect(upperRes.valid).toBe(false)
      expect(upperRes.isReserved).toBe(true)
      expect(isReservedPath(prefix.toUpperCase())).toBe(true)
    }

    for (const dottedReserved of ['robots.txt', '.well-known', '.well-known/security.txt']) {
      const res = validatePath(dottedReserved)
      expect(res.valid).toBe(false)
      expect(res.isReserved).toBe(true)
      expect(res.code).toBe('RESERVED_PREFIX')
      expect(isReservedPath(dottedReserved)).toBe(true)
    }
  })
})
