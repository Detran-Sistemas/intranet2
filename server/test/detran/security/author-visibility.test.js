const { canViewAuthors, redactAuthorFields } = require('../../../detran/author-visibility')

describe('Author Visibility Governance (Phase 1)', () => {
  test('denies author visibility for guests, readers, and standard editors', () => {
    expect(canViewAuthors(null)).toBe(false)
    expect(canViewAuthors({ id: 2, permissions: ['read:pages'] })).toBe(false)
    expect(canViewAuthors({ id: 10, permissions: ['read:pages', 'read:history'] })).toBe(false)
    expect(canViewAuthors({ id: 11, permissions: ['read:pages', 'write:pages', 'write:drafts'] })).toBe(false)
  })

  test('allows author visibility for reviewers, approvers, page managers, and system admins', () => {
    expect(canViewAuthors({ id: 1, permissions: [] })).toBe(true)
    expect(canViewAuthors({ id: 20, permissions: ['read:pages', 'review:pages'] })).toBe(true)
    expect(canViewAuthors({ id: 21, permissions: ['read:pages', 'approve:pages'] })).toBe(true)
    expect(canViewAuthors({ id: 22, permissions: ['read:pages', 'manage:pages'] })).toBe(true)
    expect(canViewAuthors({ id: 23, permissions: ['manage:system'] })).toBe(true)
  })

  test('redacts author and creator fields while preserving GraphQL non-null types', () => {
    const page = {
      id: 42,
      title: 'Manual',
      authorId: 7,
      authorName: 'Maria Silva',
      authorEmail: 'maria@detran.mg.gov.br',
      creatorId: 3,
      creatorName: 'Joao Souza',
      creatorEmail: 'joao@detran.mg.gov.br'
    }

    const redacted = redactAuthorFields(page, false)
    expect(redacted).not.toBe(page)
    expect(redacted.title).toBe('Manual')
    expect(redacted.authorId).toBe(0)
    expect(redacted.authorName).toBe('')
    expect(redacted.authorEmail).toBe('')
    expect(redacted.creatorId).toBe(0)
    expect(redacted.creatorName).toBe('')
    expect(redacted.creatorEmail).toBe('')
    // Original object must not be mutated
    expect(page.authorName).toBe('Maria Silva')
  })

  test('redacts array trail entries with string authorId preserving string type', () => {
    const history = {
      trail: [
        { versionId: 1, authorId: '7', authorName: 'Maria Silva', actionType: 'edit' }
      ]
    }
    const redacted = redactAuthorFields(history, false)
    expect(redacted.trail[0].authorId).toBe('')
    expect(redacted.trail[0].authorName).toBe('')
    expect(redacted.trail[0].actionType).toBe('edit')
  })

  test('preserves author metadata when canView is true', () => {
    const page = { id: 1, authorId: 7, authorName: 'Maria Silva' }
    expect(redactAuthorFields(page, true)).toBe(page)
  })
})
