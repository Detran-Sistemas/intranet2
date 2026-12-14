const path = require('path')

jest.mock('fs-extra', () => {
  const actual = jest.requireActual('fs-extra')
  const pngMagic = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
  return {
    ...actual,
    ensureDir: jest.fn().mockResolvedValue(true),
    ensureDirSync: jest.fn(),
    writeFile: jest.fn().mockResolvedValue(true),
    open: jest.fn().mockResolvedValue(99),
    read: jest.fn(async (_fd, buf) => {
      pngMagic.copy(buf, 0)
      return { bytesRead: pngMagic.length }
    }),
    close: jest.fn().mockResolvedValue(true),
    remove: jest.fn().mockResolvedValue(true)
  }
})

const { directUploadHandler } = require(path.join(__dirname, '../../../detran/upload/direct-upload'))
const {
  DEFAULT_IMAGE_META,
  sanitizeAnnouncementUrl,
  parseAnnouncementImageAlt,
  buildAnnouncementImageToken,
  extractAnnouncementImages,
  replaceAnnouncementImageAt,
  removeAnnouncementImageAt,
  renderAnnouncementHtml,
  stripAnnouncementFormatting
} = require(path.join(__dirname, '../../../../client/helpers/announcement-content'))

// PNG 1x1 transparente válido em base64
const VALID_PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='

function createMockRes () {
  const res = {
    statusCode: 200,
    payload: null,
    status: jest.fn(code => {
      res.statusCode = code
      return res
    }),
    json: jest.fn(body => {
      res.payload = body
      return res
    })
  }
  return res
}

describe('Permissão de upload direto para Comunicados', () => {
  let prevWiki

  beforeEach(() => {
    prevWiki = global.WIKI
    global.WIKI = {
      ROOTPATH: path.resolve(__dirname, '../../../..'),
      config: {
        dataPath: 'data',
        uploads: {
          maxFileSize: 10 * 1024 * 1024
        }
      },
      models: {
        assets: {
          upload: jest.fn().mockResolvedValue(true)
        }
      },
      logger: {
        warn: jest.fn()
      }
    }
  })

  afterEach(() => {
    global.WIKI = prevWiki
  })

  test('permite upload de imagem colada para usuário com publish:comunicados', async () => {
    const req = {
      user: {
        id: 42,
        permissions: ['read:pages', 'publish:comunicados']
      },
      body: {
        dataUrl: VALID_PNG_DATA_URL,
        filename: 'print_comunicado.png'
      },
      files: []
    }
    const res = createMockRes()

    await directUploadHandler(req, res)

    expect(res.statusCode).toBe(200)
    expect(res.payload).toMatchObject({
      ok: true,
      succeeded: true
    })
    expect(res.payload.url).toMatch(/^\/print_comunicado_\d+\.png$/)
    expect(global.WIKI.models.assets.upload).toHaveBeenCalledTimes(1)
  })

  test('nega upload com HTTP 403 para usuário sem permissão de publicação ou escrita', async () => {
    const req = {
      user: {
        id: 77,
        permissions: ['read:pages']
      },
      body: {
        dataUrl: VALID_PNG_DATA_URL,
        filename: 'tentativa.png'
      },
      files: []
    }
    const res = createMockRes()

    await directUploadHandler(req, res)

    expect(res.statusCode).toBe(403)
    expect(res.payload.ok).toBe(false)
    expect(global.WIKI.models.assets.upload).not.toHaveBeenCalled()
  })
})

describe('Helper de conteúdo rico, formatação e sanitização de imagens', () => {
  test('gera e lê token de imagem com legenda e metadados normalizados', () => {
    const token = buildAnnouncementImageToken({
      url: '/banner_detran.png',
      caption: 'Fluxo [atualizado]',
      size: 'md',
      align: 'right',
      radius: 'lg',
      border: 'card'
    })

    expect(token).toBe('![Fluxo (atualizado) {{size=md|align=right|radius=lg|border=card}}](/banner_detran.png)')

    const parsed = parseAnnouncementImageAlt('Fluxo (atualizado) {{size=md|align=right|radius=lg|border=card}}')
    expect(parsed).toEqual({
      caption: 'Fluxo (atualizado)',
      meta: {
        size: 'md',
        align: 'right',
        radius: 'lg',
        border: 'card'
      }
    })
  })

  test('normaliza metadados inválidos para os valores padrão', () => {
    const parsed = parseAnnouncementImageAlt('Aviso {{size=gigante|align=topo|border=neon}}')
    expect(parsed.caption).toBe('Aviso')
    expect(parsed.meta).toEqual(DEFAULT_IMAGE_META)
  })

  test('extrai, substitui e remove imagens preservando o restante do texto', () => {
    const first = buildAnnouncementImageToken({ url: '/img1.png', caption: 'Print 1', size: 'sm', align: 'left', radius: 'sm', border: 'soft' })
    const second = buildAnnouncementImageToken({ url: '/img2.png', caption: 'Print 2', size: 'lg', align: 'center', radius: 'md', border: 'card' })
    const content = `Introdução\n\n${first}\n\nTexto do meio\n\n${second}\n\nConclusão`

    const images = extractAnnouncementImages(content)
    expect(images).toHaveLength(2)
    expect(images[0].url).toBe('/img1.png')
    expect(images[1].caption).toBe('Print 2')

    const updatedToken = buildAnnouncementImageToken({ url: '/img1_crop.png', caption: 'Print 1 editado', size: 'md', align: 'center', radius: 'lg', border: 'card' })
    const replaced = replaceAnnouncementImageAt(content, 0, updatedToken)
    expect(replaced).toContain('/img1_crop.png')
    expect(replaced).toContain('/img2.png')
    expect(replaced).toContain('Texto do meio')

    const removed = removeAnnouncementImageAt(replaced, 0)
    expect(removed).not.toContain('/img1_crop.png')
    expect(removed).toContain('/img2.png')
    expect(removed).toContain('Introdução')
  })

  test('renderiza HTML formatado seguro e bloqueia URLs e tags XSS', () => {
    const token = buildAnnouncementImageToken({
      url: '/foto_oficial.png',
      caption: 'Atendimento "Urgente"',
      size: 'sm',
      align: 'left',
      radius: 'lg',
      border: 'card'
    })
    const html = renderAnnouncementHtml([
      '**Comunicado importante** com *destaque* e [portal](https://detran.mg.gov.br)',
      '- Item 1',
      '<script>alert("xss")</script>',
      '![XSS](javascript:alert(1))',
      '![Proto](//evil.example/img.png)',
      token
    ].join('\n\n'))

    expect(html).toContain('<strong>Comunicado importante</strong>')
    expect(html).toContain('<em>destaque</em>')
    expect(html).toContain('target="_blank" rel="noopener noreferrer"')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toMatch(/<(img|a)\b[^>]*(javascript:|\/\/evil\.example)/i)
    expect(html).toContain('[Imagem: Proto]')
    expect(html).toContain('class="detran-ann-media is-size-sm is-align-left is-radius-lg is-border-card"')
    expect(html).toContain('data-zoom-src="/foto_oficial.png"')
    expect(html).toContain('Atendimento &quot;Urgente&quot;')
  })

  test('sanitizeAnnouncementUrl aceita caminhos relativos seguros e https/http', () => {
    expect(sanitizeAnnouncementUrl('/upload/teste.png')).toBe('/upload/teste.png')
    expect(sanitizeAnnouncementUrl('https://detran.mg.gov.br/doc')).toBe('https://detran.mg.gov.br/doc')
    expect(sanitizeAnnouncementUrl('//evil.com/a.png')).toBeNull()
    expect(sanitizeAnnouncementUrl('javascript:alert(1)')).toBeNull()
    expect(sanitizeAnnouncementUrl('data:text/html,<script>')).toBeNull()
  })

  test('stripAnnouncementFormatting remove marcações preservando legenda e conteúdo pesquisável', () => {
    const token = buildAnnouncementImageToken({
      url: '/organograma_v2.png',
      caption: 'Organograma Regional',
      size: 'md',
      align: 'center',
      radius: 'md',
      border: 'soft'
    })
    const plain = stripAnnouncementFormatting(`**Aviso**: confira [o portal](/portal) e ${token}`)
    expect(plain).toContain('Aviso')
    expect(plain).toContain('o portal')
    expect(plain).toContain('Organograma Regional')
    expect(plain).not.toContain('/organograma_v2.png')
    expect(plain).not.toContain('size=md')
  })
})
