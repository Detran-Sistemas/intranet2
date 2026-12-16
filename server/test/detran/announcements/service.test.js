const {
  canPublishAnnouncements,
  isUserAnnouncementPublisher,
  evaluateRecurrenceWindow,
  sanitizeAnnouncementInput,
  buildReactionsState,
  buildPollState,
  buildAnnouncementEngagementReport,
  buildSenderOptions,
  sortAnnouncements
} = require('../../../detran/announcements/service')

describe('Announcements Service & Recurrence Engine (Phase 2)', () => {
  test('enforces dedicated publish:comunicados permission', () => {
    expect(canPublishAnnouncements(null)).toBe(false)
    expect(canPublishAnnouncements({ id: 2, permissions: ['read:pages'] })).toBe(false)
    expect(canPublishAnnouncements({ id: 10, permissions: ['write:pages', 'review:pages'] })).toBe(false)
    expect(canPublishAnnouncements({ id: 11, permissions: ['publish:comunicados'] })).toBe(true)
    expect(canPublishAnnouncements({ id: 12, permissions: ['manage:system'] })).toBe(true)
    expect(canPublishAnnouncements({ id: 1, permissions: [] })).toBe(true)
  })

  test('evaluates single-shot announcement within validity window', () => {
    const item = {
      isActive: true,
      recurrenceType: 'none',
      startsAt: '2026-12-09T08:00:00.000Z',
      endsAt: '2026-12-10T18:00:00.000Z'
    }

    expect(evaluateRecurrenceWindow(item, '2026-12-09T07:59:00.000Z').active).toBe(false)
    expect(evaluateRecurrenceWindow(item, '2026-12-09T12:00:00.000Z')).toEqual({
      active: true,
      cycleKey: 'single'
    })
    expect(evaluateRecurrenceWindow(item, '2026-12-10T19:00:00.000Z').active).toBe(false)
  })

  test('evaluates daily recurrence with unique YYYY-MM-DD cycleKey and optional time window', () => {
    const item = {
      isActive: true,
      recurrenceType: 'daily',
      recurrenceConfig: JSON.stringify({ startTime: '08:00', endTime: '12:00' })
    }

    const morning = evaluateRecurrenceWindow(item, new Date(2026, 11, 9, 9, 30))
    expect(morning).toEqual({ active: true, cycleKey: '2026-12-09' })

    const afternoon = evaluateRecurrenceWindow(item, new Date(2026, 11, 9, 14, 0))
    expect(afternoon.active).toBe(false)
  })

  test('evaluates weekly recurrence by daysOfWeek and ISO week cycleKey', () => {
    const item = {
      isActive: true,
      recurrenceType: 'weekly',
      recurrenceConfig: JSON.stringify({ daysOfWeek: [1, 3, 5] })
    }

    const wed = evaluateRecurrenceWindow(item, new Date(2026, 11, 9, 10, 0))
    expect(wed.active).toBe(true)
    expect(wed.cycleKey).toMatch(/^2026-W\d{2}$/)

    const thu = evaluateRecurrenceWindow(item, new Date(2026, 11, 10, 10, 0))
    expect(thu.active).toBe(false)
  })

  test('evaluates monthly recurrence and clamps dayOfMonth > daysInMonth', () => {
    const item = {
      isActive: true,
      recurrenceType: 'monthly',
      recurrenceConfig: JSON.stringify({ dayOfMonth: 31 })
    }

    const feb28 = evaluateRecurrenceWindow(item, new Date(2026, 1, 28, 10, 0))
    expect(feb28).toEqual({ active: true, cycleKey: '2026-02' })

    const feb27 = evaluateRecurrenceWindow(item, new Date(2026, 1, 27, 10, 0))
    expect(feb27.active).toBe(false)
  })

  test('sanitizes input, forces requireAck for urgent_max, and normalizes pollOptions', () => {
    const clean = sanitizeAnnouncementInput(
      {
        title: '  Suspensão temporária  ',
        content: '  Atendimento encerrado às 15h.  ',
        category: 'urgent_max',
        senderRole: 'Diretoria de Comunicação (ASCOM)',
        requireAck: false,
        pollOptions: ['Opção A', 'Opção B', '   '],
        recurrenceType: 'weekly',
        recurrenceConfig: { daysOfWeek: [1, 3, 99], startTime: '08:00' }
      },
      { id: 5, name: 'Helena Vasconcelos' }
    )

    expect(clean.title).toBe('Suspensão temporária')
    expect(clean.category).toBe('urgent_max')
    expect(clean.senderLabel).toBe('Helena Vasconcelos')
    expect(clean.senderRole).toBe('Diretoria de Comunicação (ASCOM)')
    expect(clean.requireAck).toBe(true)
    expect(JSON.parse(clean.pollOptions)).toEqual([
      { id: 'opt-1', text: 'Opção A' },
      { id: 'opt-2', text: 'Opção B' }
    ])
    expect(JSON.parse(clean.recurrenceConfig)).toEqual({ daysOfWeek: [1, 3], startTime: '08:00' })
  })

  test('aggregates reactions and poll votes per user', () => {
    const reactState = buildReactionsState([
      { userId: 10, emoji: '👍' },
      { userId: 11, emoji: '👍' },
      { userId: 10, emoji: '👀' },
      { userId: 12, emoji: 'INVALID' }
    ], 10)
    expect(reactState.reactions).toEqual({ '👍': 2, '👏': 0, '👀': 1 })
    expect(reactState.userReactions).toEqual({ '👍': true, '👀': true })

    const pollState = buildPollState(
      [{ id: 'opt-1', text: 'Saúde Mental' }, { id: 'opt-2', text: 'IA Prática' }],
      [{ userId: 10, optionId: 'opt-1' }, { userId: 11, optionId: 'opt-1' }, { userId: 12, optionId: 'opt-2' }],
      10
    )
    expect(pollState).toEqual({
      totalVotes: 3,
      userVotedOption: 'opt-1',
      options: [
        { id: 'opt-1', text: 'Saúde Mental', votes: 2 },
        { id: 'opt-2', text: 'IA Prática', votes: 1 }
      ]
    })
  })

  test('sorts urgent_max first, then urgent, ti, rh, info, event', () => {
    const sorted = sortAnnouncements([
      { id: 1, category: 'info', updatedAt: '2026-12-09T12:00:00Z' },
      { id: 2, category: 'urgent_max', updatedAt: '2026-12-08T12:00:00Z' },
      { id: 3, category: 'ti', updatedAt: '2026-12-09T15:00:00Z' },
      { id: 4, category: 'urgent', updatedAt: '2026-12-09T11:00:00Z' }
    ])
    expect(sorted.map(x => x.id)).toEqual([2, 4, 3, 1])
  })

  test('sanitizeAnnouncementInput sets isFeatured true by default for urgent_max, false for regular, and respects explicit values', () => {
    const featured = sanitizeAnnouncementInput(
      { title: 'Destaque', content: 'Mensagem', isFeatured: true },
      { id: 1, name: 'ASCOM' }
    )
    expect(featured.isFeatured).toBe(true)

    const regular = sanitizeAnnouncementInput(
      { title: 'Regular', content: 'Mensagem' },
      { id: 1, name: 'ASCOM' }
    )
    expect(regular.isFeatured).toBe(false)

    const urgentMaxDefault = sanitizeAnnouncementInput(
      { title: 'Urgência Máxima', content: 'Mensagem crítica', category: 'urgent_max' },
      { id: 1, name: 'ASCOM' }
    )
    expect(urgentMaxDefault.isFeatured).toBe(true)

    const urgentMaxExplicitFalse = sanitizeAnnouncementInput(
      { title: 'Urgência Sem Slide', content: 'Mensagem', category: 'urgent_max', isFeatured: false },
      { id: 1, name: 'ASCOM' }
    )
    expect(urgentMaxExplicitFalse.isFeatured).toBe(false)
  })

  test('buildAnnouncementEngagementReport aggregates acks, reactions, and keeps poll votes strictly anonymous', () => {
    const usersById = new Map([
      [10, { id: 10, name: 'Zélia Souza', email: 'zelia@detran.mg.gov.br', jobTitle: 'Analista' }],
      [11, { id: 11, name: 'Ana Beatriz', email: 'ana@detran.mg.gov.br', jobTitle: 'Coordenadora' }],
      [12, { id: 12, name: 'Carlos Lima', email: 'carlos@detran.mg.gov.br', jobTitle: 'Técnico' }]
    ])

    const report = buildAnnouncementEngagementReport({
      announcement: {
        id: 7,
        title: 'Pesquisa de Clima',
        category: 'rh',
        requireAck: true,
        recurrenceType: 'monthly',
        pollOptions: JSON.stringify([
          { id: 'opt-1', text: 'Presencial' },
          { id: 'opt-2', text: 'Híbrido' }
        ])
      },
      evaluation: { active: true, cycleKey: '2026-12' },
      ackRows: [
        { userId: 10, cycleKey: '2026-11', acknowledgedAt: '2026-11-15T10:00:00.000Z' },
        { userId: 11, cycleKey: '2026-12', acknowledgedAt: '2026-12-15T09:00:00.000Z' }
      ],
      reactionRows: [
        { userId: 10, emoji: '👍', createdAt: '2026-12-15T09:10:00.000Z' },
        { userId: 12, emoji: '👏', createdAt: '2026-12-15T09:20:00.000Z' },
        { userId: 12, emoji: 'INVALID', createdAt: '2026-12-15T09:25:00.000Z' }
      ],
      voteRows: [
        { userId: 10, optionId: 'opt-2', votedAt: '2026-12-15T08:00:00.000Z' },
        { userId: 11, optionId: 'opt-1', votedAt: '2026-12-15T08:05:00.000Z' },
        { userId: 12, optionId: 'opt-2', votedAt: '2026-12-15T08:10:00.000Z' }
      ],
      usersById
    })

    expect(report.summary).toEqual({
      ackCountCurrentCycle: 1,
      ackCountTotal: 2,
      reactionCount: 2,
      pollVoteCount: 3,
      uniqueEngagedUsers: 3
    })

    expect(report.acks.cycles).toEqual(['2026-12', '2026-11'])
    expect(report.acks.entries[0]).toMatchObject({
      userId: 11,
      name: 'Ana Beatriz',
      cycleKey: '2026-12'
    })

    expect(report.reactions.counts).toEqual({ '👍': 1, '👏': 1, '👀': 0 })
    expect(report.reactions.entries).toHaveLength(2)

    // Strict anonymity checks on poll
    expect(report.poll.anonymous).toBe(true)
    expect(report.poll.totalVotes).toBe(3)
    expect(report.poll.options).toEqual([
      { id: 'opt-1', text: 'Presencial', votes: 1, percent: 33 },
      { id: 'opt-2', text: 'Híbrido', votes: 2, percent: 67 }
    ])
    // Sorted alphabetically by name, with zero link to chosen option or vote timestamp
    expect(report.poll.participants.map(p => p.name)).toEqual([
      'Ana Beatriz',
      'Carlos Lima',
      'Zélia Souza'
    ])
    report.poll.participants.forEach(p => {
      expect(p).not.toHaveProperty('optionId')
      expect(p).not.toHaveProperty('optionText')
      expect(p).not.toHaveProperty('votedAt')
    })
  })

  test('isUserAnnouncementPublisher & buildSenderOptions list only publishers and active detranSectors', () => {
    expect(isUserAnnouncementPublisher({ id: 1, name: 'Admin', isActive: true, groups: [] })).toBe(true)
    expect(isUserAnnouncementPublisher({ id: 2, name: 'Guest', isActive: true, groups: [{ permissions: ['publish:comunicados'] }] })).toBe(false)
    expect(isUserAnnouncementPublisher({ id: 10, name: 'Comum', isActive: true, groups: [{ permissions: ['read:pages', 'write:pages'] }] })).toBe(false)
    expect(isUserAnnouncementPublisher({ id: 11, name: 'Inativo', isActive: false, groups: [{ permissions: ['publish:comunicados'] }] })).toBe(false)
    expect(isUserAnnouncementPublisher({ id: 12, name: 'Publicador', isActive: true, groups: [{ permissions: ['publish:comunicados'] }] })).toBe(true)
    expect(isUserAnnouncementPublisher({ id: 13, name: 'Gestor', isActive: true, groups: [{ permissions: JSON.stringify(['manage:system']) }] })).toBe(true)

    const result = buildSenderOptions({
      users: [
        { id: 1, name: 'Administrator', email: 'admin@detran.mg.gov.br', jobTitle: 'DTI', isActive: true, groups: [] },
        { id: 2, name: 'Guest', email: 'guest@example.com', jobTitle: 'ASCOM', isActive: true, groups: [{ permissions: ['publish:comunicados'] }] },
        { id: 10, name: 'Servidor Comum', email: 'comum@detran.mg.gov.br', jobTitle: 'Analista', isActive: true, groups: [{ permissions: ['read:pages'] }] },
        { id: 11, name: 'Carla Comunicadora', email: 'carla@detran.mg.gov.br', jobTitle: 'ASCOM', isActive: true, groups: [{ permissions: ['publish:comunicados'] }] },
        { id: 12, name: 'Ex-Publicador', email: 'old@detran.mg.gov.br', jobTitle: 'ASCOM', isActive: false, groups: [{ permissions: ['publish:comunicados'] }] }
      ],
      sectors: [
        { id: 2, name: 'Diretoria de Tecnologia da Informação', acronym: 'DTI', isActive: true, sortOrder: 2 },
        { id: 1, name: 'Assessoria de Comunicação', acronym: 'ASCOM', isActive: true, sortOrder: 1 },
        { id: 3, name: 'Setor Extinto', acronym: 'EXT', isActive: false, sortOrder: 3 }
      ]
    })

    expect(result.senders.map(s => s.label)).toEqual(['Administrator', 'Carla Comunicadora'])
    const carla = result.senders.find(s => s.label === 'Carla Comunicadora')
    expect(carla.matchedSector).toBe('Assessoria de Comunicação (ASCOM)')

    expect(result.roles).toEqual([
      'Assessoria de Comunicação (ASCOM)',
      'Diretoria de Tecnologia da Informação (DTI)'
    ])
    expect(result.sectors.map(s => s.id)).toEqual([1, 2])
  })
})
