const {
  canPublishAnnouncements,
  evaluateRecurrenceWindow,
  sanitizeAnnouncementInput,
  buildReactionsState,
  buildPollState,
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
})
