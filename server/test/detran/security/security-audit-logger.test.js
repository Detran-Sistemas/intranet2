const { EventEmitter } = require('events')
const { ApolloServer } = require('apollo-server-express')
const {
  sanitizeAuditValue,
  extractGraphQLOperationMeta,
  extractResponseResultErrors,
  createGraphQLAuditPlugin,
  securityAuditHttpMiddleware,
  logSecurityAuditEvent
} = require('../../../helpers/security-audit-logger')
const { getGraphQLSecurityOptions } = require('../../../helpers/graphql-security')

describe('Security Audit Logger (Structured JSON for Azure Log Analytics / App Insights)', () => {
  describe('sanitizeAuditValue (Proteção de Segredos e LGPD)', () => {
    test('mascara campos sensíveis recursivamente e omite conteúdos longos de documento', () => {
      const input = {
        id: 42,
        path: 'normativos/portaria-01',
        password: 'SuperSecretPassword123',
        authToken: 'eyJhbGciOiJSUzI1NiJ9.secret',
        dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==',
        content: '# Documento Interno Confidencial com mais de 80 caracteres ' + 'x'.repeat(120),
        nested: {
          clientSecret: 'abc-123',
          approvalMode: '2_levels'
        }
      }

      const sanitized = sanitizeAuditValue(input)
      expect(sanitized.id).toBe(42)
      expect(sanitized.path).toBe('normativos/portaria-01')
      expect(sanitized.password).toBe('[REDACTED]')
      expect(sanitized.authToken).toBe('[REDACTED]')
      expect(sanitized.dataUrl).toBe('[REDACTED]')
      expect(sanitized.content).toBe('[OMITTED_CONTENT]')
      expect(sanitized.nested.clientSecret).toBe('[REDACTED]')
      expect(sanitized.nested.approvalMode).toBe('2_levels')
    })
  })

  describe('createGraphQLAuditPlugin (Integração real com ApolloServer 2.x)', () => {
    function buildTestApolloServer (sink) {
      const typeDefs = `
        type ResponseStatus {
          succeeded: Boolean!
          errorCode: Int
          slug: String
          message: String
        }
        type PageResult {
          id: Int
          title: String
        }
        type PageNs {
          single(id: Int!): PageResult
        }
        type UsersNs {
          list: [String]
        }
        type WorkflowMutationResult {
          responseResult: ResponseStatus
        }
        type WorkflowNs {
          saveDraft(id: Int, path: String!, content: String, password: String): WorkflowMutationResult
        }
        type Query {
          pages: PageNs
          users: UsersNs
        }
        type Mutation {
          workflow: WorkflowNs
        }
      `
      const resolvers = {
        Query: {
          pages: () => ({
            single: ({ id }) => ({ id, title: 'Página Pública' })
          }),
          users: () => ({
            list: () => ['admin@detran.mg.gov.br']
          })
        },
        Mutation: {
          workflow: () => ({
            saveDraft: ({ path }) => {
              if (path === 'proibido') {
                return {
                  responseResult: {
                    succeeded: false,
                    errorCode: 403,
                    slug: 'PermissionDeniedError',
                    message: 'Permissão insuficiente para editar rascunho.'
                  }
                }
              }
              return {
                responseResult: {
                  succeeded: true,
                  errorCode: 0,
                  slug: 'ok',
                  message: 'Salvo'
                }
              }
            }
          })
        }
      }

      const secOpts = getGraphQLSecurityOptions({ NODE_ENV: 'production' }, false)
      return new ApolloServer({
        typeDefs,
        resolvers,
        ...secOpts,
        plugins: [createGraphQLAuditPlugin({ sink })],
        context: () => ({
          req: {
            ip: '10.20.30.40',
            headers: {
              'x-forwarded-for': '177.12.34.56, 10.0.0.1',
              'user-agent': 'Mozilla/5.0 DetranBrowser'
            },
            user: {
              id: 101,
              email: 'servidor@detran.mg.gov.br'
            }
          },
          res: { locals: {} }
        })
      })
    }

    test('registra tentativa bloqueada de introspecção (__schema) com querySnippet e ip real', async () => {
      const logs = []
      const server = buildTestApolloServer(line => logs.push(JSON.parse(line)))

      const res = await server.executeOperation({
        query: 'query IntrospectAttempt { __schema { types { name } } }'
      })

      expect(res.errors).toBeDefined()
      expect(logs).toHaveLength(1)
      expect(logs[0].event).toBe('SECURITY_AUDIT')
      expect(logs[0].category).toBe('graphql')
      expect(logs[0].outcome).toBe('blocked')
      expect(logs[0].ip).toBe('177.12.34.56')
      expect(logs[0].userId).toBe(101)
      expect(logs[0].querySnippet).toContain('__schema')
    })

    test('registra mutation com falha lógica encapsulada em responseResult (HTTP 200 soft error)', async () => {
      const logs = []
      const server = buildTestApolloServer(line => logs.push(JSON.parse(line)))

      const res = await server.executeOperation({
        query: `
          mutation SaveDraftOp($path: String!, $content: String, $password: String) {
            workflow {
              saveDraft(path: $path, content: $content, password: $password) {
                responseResult { succeeded errorCode slug message }
              }
            }
          }
        `,
        variables: {
          path: 'proibido',
          content: 'Texto confidencial do documento que nao deve vazar completo nos logs ' + 'a'.repeat(80),
          password: 'secret-value'
        }
      })

      expect(res.data.workflow.saveDraft.responseResult.succeeded).toBe(false)
      expect(logs).toHaveLength(1)
      expect(logs[0].outcome).toBe('blocked')
      expect(logs[0].operationType).toBe('mutation')
      expect(logs[0].operationName).toBe('SaveDraftOp')
      expect(logs[0].rootFields).toContain('workflow.saveDraft')
      expect(logs[0].errorCodes).toContain('PermissionDeniedError')
      expect(logs[0].sanitizedVariables.password).toBe('[REDACTED]')
      expect(logs[0].sanitizedVariables.content).toBe('[OMITTED_CONTENT]')
    })

    test('registra mutations bem-sucedidas e queries sensíveis (users.list), mas ignora leitura rotineira (pages.single)', async () => {
      const logs = []
      const server = buildTestApolloServer(line => logs.push(JSON.parse(line)))

      // 1. Leitura rotineira deve ser omitida para evitar ruído
      const pageRes = await server.executeOperation({
        query: 'query ReadPage { pages { single(id: 1) { id title } } }'
      })
      expect(pageRes.data.pages.single.id).toBe(1)
      expect(logs).toHaveLength(0)

      // 2. Query sensível deve ser registrada
      const usersRes = await server.executeOperation({
        query: 'query AdminUsers { users { list } }'
      })
      expect(usersRes.data.users.list).toEqual(['admin@detran.mg.gov.br'])
      expect(logs).toHaveLength(1)
      expect(logs[0].outcome).toBe('allowed')
      expect(logs[0].rootFields).toContain('users.list')

      // 3. Mutation bem-sucedida deve ser registrada (sem querySnippet por economia/LGPD)
      const mutRes = await server.executeOperation({
        query: 'mutation NormalSave { workflow { saveDraft(path: "ok", content: "oi") { responseResult { succeeded } } } }'
      })
      expect(mutRes.data.workflow.saveDraft.responseResult.succeeded).toBe(true)
      expect(logs).toHaveLength(2)
      expect(logs[1].operationType).toBe('mutation')
      expect(logs[1].outcome).toBe('allowed')
      expect(logs[1].querySnippet).toBeUndefined()
    })
  })

  describe('securityAuditHttpMiddleware & Helpers', () => {
    test('captura respostas 401/403 e rotas de auth/upload, ignorando assets e páginas comuns 200', () => {
      const logs = []
      const mw = securityAuditHttpMiddleware({ sink: line => logs.push(JSON.parse(line)) })

      function runReq (reqProps, statusCode, locals = {}) {
        const res = new EventEmitter()
        res.statusCode = statusCode
        res.locals = locals
        const req = {
          method: 'GET',
          path: '/home',
          ip: '10.1.2.3',
          headers: { 'user-agent': 'Scanner/1.0' },
          ...reqProps
        }
        mw(req, res, () => {})
        res.emit('finish')
      }

      // 1. Asset estático e rota comum 200 -> ignorados
      runReq({ path: '/_assets/js/app.js' }, 200)
      runReq({ path: '/pt-br/home' }, 200)
      expect(logs).toHaveLength(0)

      // 2. HTTP 403 -> registrado como blocked
      runReq({ method: 'POST', path: '/upload', user: { id: 2, email: 'guest@local' } }, 403)
      expect(logs).toHaveLength(1)
      expect(logs[0].category).toBe('upload')
      expect(logs[0].outcome).toBe('blocked')
      expect(logs[0].statusCode).toBe(403)

      // 3. POST /login -> registrado na categoria auth
      runReq({ method: 'POST', path: '/login' }, 401)
      expect(logs).toHaveLength(2)
      expect(logs[1].category).toBe('auth')
      expect(logs[1].outcome).toBe('blocked')

      // 4. Rota /graphql já auditada pelo Apollo Plugin (res.locals.__gqlAudited = true) com status 200 -> não duplica
      runReq({ method: 'POST', path: '/graphql' }, 200, { __gqlAudited: true })
      expect(logs).toHaveLength(2)
    })

    test('extractGraphQLOperationMeta e extractResponseResultErrors cobrem casos nulos com segurança', () => {
      expect(extractGraphQLOperationMeta(null)).toEqual({
        operationType: 'unknown',
        operationName: null,
        rootFields: [],
        variableKeys: []
      })
      expect(extractResponseResultErrors(null)).toEqual([])
      expect(() => logSecurityAuditEvent({ category: 'auth', outcome: 'allowed' }, () => { throw new Error('boom') })).not.toThrow()
    })
  })
})
