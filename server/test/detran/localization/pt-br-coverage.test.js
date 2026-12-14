const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '../../../..')

function flattenLocaleObject(obj) {
  const out = {}
  Object.entries(obj).forEach(([ns, tree]) => {
    const walk = (node, prefix) => {
      Object.entries(node).forEach(([k, v]) => {
        const keyPath = prefix ? `${prefix}.${k}` : k
        if (v && typeof v === 'object') {
          walk(v, keyPath)
        } else {
          out[`${ns}:${keyPath}`] = v
        }
      })
    }
    walk(tree, '')
  })
  return out
}

function walkClientFiles(dir) {
  const files = []
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (fs.statSync(full).isDirectory()) {
      files.push(...walkClientFiles(full))
    } else if (/\.(vue|js)$/.test(entry) && !/\.test\.js$/.test(entry)) {
      files.push(full)
    }
  }
  return files
}

describe('PT-BR interface and admin localization coverage', () => {
  const ptBrPath = path.join(ROOT, 'server/locales/pt-br.json')
  const ptBr = JSON.parse(fs.readFileSync(ptBrPath, 'utf8'))
  const ptFlat = flattenLocaleObject(ptBr)

  test('covers all required client namespaces and custom keys', () => {
    expect(Object.keys(ptBr)).toEqual(
      expect.arrayContaining(['common', 'auth', 'admin', 'editor', 'tags', 'history', 'profile'])
    )

    const clientFiles = walkClientFiles(path.join(ROOT, 'client'))
    const missing = []
    clientFiles.forEach(file => {
      const content = fs.readFileSync(file, 'utf8')
      for (const match of content.matchAll(/\$t\(\s*['"`]([^'"`]+)['"`]/g)) {
        const rawKey = match[1]
        if (rawKey.includes('${') || rawKey.endsWith('.')) continue
        const fullKey = rawKey.includes(':') ? rawKey : `common:${rawKey}`
        if (!(fullKey in ptFlat)) {
          missing.push(`${path.relative(ROOT, file)} -> ${fullKey}`)
        }
      }
    })

    expect(missing).toEqual([])
  })

  test('configures Vuetify pt locale and cache-busting i18n version on client', () => {
    const clientAppSrc = fs.readFileSync(path.join(ROOT, 'client/client-app.js'), 'utf8')
    expect(clientAppSrc).toContain('vuetify/es5/locale/pt')
    expect(clientAppSrc).toContain("current: 'pt'")

    const locSrc = fs.readFileSync(path.join(ROOT, 'client/modules/localization.js'), 'utf8')
    expect(locSrc).toContain('defaultVersion:')
  })

  test('loads bundled pt-br.json into i18next in server localization module', async () => {
    const localization = require('../../../../server/core/localization')
    global.WIKI = {
      SERVERPATH: path.join(ROOT, 'server'),
      IS_DEBUG: false,
      config: {
        lang: {
          code: 'en',
          namespacing: false,
          namespaces: []
        }
      },
      data: {
        localeNamespaces: ['common', 'auth', 'admin', 'editor', 'tags', 'history', 'profile']
      },
      models: {
        locales: {
          query: () => ({
            findOne: async () => null
          })
        }
      },
      logger: {
        info: jest.fn(),
        warn: jest.fn(),
        error: jest.fn()
      }
    }

    localization.init()
    await localization.refreshNamespaces(true)

    const adminDashboardTitle = localization.engine.getFixedT('en', 'admin')('dashboard.title')
    const ptBrAdminTitle = localization.engine.getFixedT('pt-br', 'admin')('dashboard.title')
    const adminTags = await localization.getByNamespace('en', 'admin')

    expect(adminDashboardTitle).toBe('Painel Geral')
    expect(ptBrAdminTitle).toBe('Painel Geral')
    expect(adminTags.some(e => e.key === 'navigation.title' && e.value === 'Navegação')).toBe(true)
    expect(adminTags.some(e => e.key === 'users.userDeleteSuccess')).toBe(true)
  })
})
