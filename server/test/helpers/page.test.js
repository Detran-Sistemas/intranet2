const { injectPageMetadata, isReservedPath, parsePath, getPagePath } = require('../../helpers/page')
const Page = require('../../models/pages')

describe('helpers/page/injectPageMetadata', () => {
  const page = {
    title: 'PAGE TITLE',
    description: 'A PAGE',
    isPublished: true,
    updatedAt: new Date(),
    content: 'TEST CONTENT',
    createdAt: new Date('2019-01-01')
  }

  it('returns the page content by default when content type is unknown', () => {
    const expected = 'TEST CONTENT'
    const result = injectPageMetadata(page)
    expect(result).toEqual(expected)
  })

  it('injects metadata for markdown contents', () => {
    const markdownPage = {
      ...page,
      contentType: 'markdown',
      editorKey: 'markdown'
    }

    const expected = `---
title: ${markdownPage.title}
description: ${markdownPage.description}
published: ${markdownPage.isPublished.toString()}
date: ${markdownPage.updatedAt}
tags:\x20
editor: ${markdownPage.editorKey}
dateCreated: ${markdownPage.createdAt}\n---

TEST CONTENT`

    const result = injectPageMetadata(markdownPage)
    expect(result).toEqual(expected)
  })

  it('injects metadata for html contents', () => {
    const htmlPage = {
      ...page,
      contentType: 'html',
      editorKey: 'html'
    }

    const expected = `<!--
title: ${htmlPage.title}
description: ${htmlPage.description}
published: ${htmlPage.isPublished.toString()}
date: ${htmlPage.updatedAt}
tags:\x20
editor: ${htmlPage.editorKey}
dateCreated: ${htmlPage.createdAt}\n-->

TEST CONTENT`

    const result = injectPageMetadata(htmlPage)
    expect(result).toEqual(expected)
  })
})

describe('helpers/page/isReservedPath & parsePath hardening', () => {
  let originalWiki

  beforeEach(() => {
    originalWiki = global.WIKI
    global.WIKI = {
      config: { lang: { code: 'pt-br' } },
      data: { reservedPaths: ['login', 'custom-reserved'] }
    }
  })

  afterEach(() => {
    global.WIKI = originalWiki
  })

  it('guards null, non-string, empty paths and missing WIKI.data.reservedPaths', () => {
    expect(isReservedPath(null)).toBe(true)
    expect(isReservedPath(undefined)).toBe(true)
    expect(isReservedPath(123)).toBe(true)
    expect(isReservedPath('')).toBe(true)
    expect(isReservedPath('   ')).toBe(true)
    expect(isReservedPath('///')).toBe(true)

    delete global.WIKI.data.reservedPaths
    expect(isReservedPath('admin/users')).toBe(true)
    expect(isReservedPath('normativos/portaria-1')).toBe(false)
  })

  it('checks reserved prefixes case-insensitively against WIKI.data.reservedPaths and RESERVED_PREFIXES', () => {
    for (const p of ['ADMIN/painel', 'Api/v1', 'GraphQL', 'SSO/login', 'Login-Reset', '_assets/logo.png', '.well-known/security.txt', 'Custom-Reserved/x', 'pt-br/guia', 'a/b']) {
      expect(isReservedPath(p)).toBe(true)
    }
    expect(isReservedPath('rascunhos/novo-123')).toBe(false)
    expect(isReservedPath('normativos/resolucao-01')).toBe(false)
  })

  it('parsePath safely handles empty pathParts without crashing', () => {
    expect(parsePath('///').path).toBe('')
    expect(parsePath('/a').path).toBe('')
    expect(parsePath('/..').path).toBe('')
    expect(parsePath('/pt-br/normativos/guia')).toEqual({
      locale: 'pt-br',
      path: 'normativos/guia',
      private: false,
      privateNS: '',
      explicitLocale: true
    })
  })

  it('escapes YAML frontmatter safely and preserves round-trip via parseMetadata', () => {
    const complexPage = {
      title: 'Manual: Procedimento #1 "CNH"',
      description: 'Linha 1: detalhes\nLinha 2: #notas',
      isPublished: true,
      contentType: 'markdown',
      editorKey: 'markdown',
      tags: [{ tag: 'cnh' }, { tag: 'manual' }],
      updatedAt: '2026-12-18T10:00:00.000Z',
      createdAt: '2026-12-01T10:00:00.000Z',
      content: '# Conteúdo\n\nTexto com CRLF\n'
    }

    const serialized = injectPageMetadata(complexPage)
    const parsed = Page.parseMetadata(serialized.replace(/\n/g, '\r\n'), 'markdown')

    expect(parsed.title).toBe(complexPage.title)
    expect(parsed.description).toBe(complexPage.description)
    expect(parsed.published).toBe(true)
    expect(parsed.tags).toBe('cnh, manual')
    expect(parsed.content).toContain('# Conteúdo')
  })

  it('getPagePath keeps dots in paths and avoids treating ti/rh folders as locales', () => {
    global.WIKI.config.lang = { code: 'pt-br', namespaces: ['pt-br', 'en'] }

    expect(getPagePath('ti/manual-sistemas.md')).toEqual({
      locale: 'pt-br',
      path: 'ti/manual-sistemas'
    })
    expect(getPagePath('rh/ferias/guia.v2.md')).toEqual({
      locale: 'pt-br',
      path: 'rh/ferias/guia.v2'
    })
    expect(getPagePath('en/manual.md')).toEqual({
      locale: 'en',
      path: 'manual'
    })
  })
})
