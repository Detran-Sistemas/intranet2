const {
  formatSectorLabel,
  validateAndSanitizeSectorInput,
  serializeSector
} = require('../../../detran/sectors/service')

describe('Detran Sectors Service (detranSectors)', () => {
  test('formatSectorLabel appends acronym when not already present', () => {
    expect(formatSectorLabel({ name: 'Assessoria de Comunicação', acronym: 'ASCOM' }))
      .toBe('Assessoria de Comunicação (ASCOM)')
    expect(formatSectorLabel({ name: 'Assessoria de Comunicação (ASCOM)', acronym: 'ASCOM' }))
      .toBe('Assessoria de Comunicação (ASCOM)')
    expect(formatSectorLabel({ name: 'Gabinete', acronym: '' }))
      .toBe('Gabinete')
  })

  test('validateAndSanitizeSectorInput validates name length and normalizes acronym', () => {
    expect(() => validateAndSanitizeSectorInput({ name: 'A' })).toThrow(/nome do setor/i)
    expect(() => validateAndSanitizeSectorInput({ name: 'Setor Válido', acronym: 'A'.repeat(33) })).toThrow(/sigla/i)

    const clean = validateAndSanitizeSectorInput({
      name: '  Diretoria de Operações  ',
      acronym: ' do ',
      description: '  Área operacional  ',
      sortOrder: 4,
      isActive: true
    })
    expect(clean).toEqual({
      name: 'Diretoria de Operações',
      acronym: 'DO',
      description: 'Área operacional',
      sortOrder: 4,
      isActive: true
    })
  })

  test('serializeSector returns normalized payload with displayName', () => {
    const out = serializeSector({
      id: 7,
      name: 'Diretoria de TI',
      acronym: 'DTI',
      description: 'Sistemas',
      isActive: 1,
      sortOrder: 3,
      createdAt: '2026-12-15T10:00:00.000Z',
      updatedAt: '2026-12-15T10:00:00.000Z'
    })
    expect(out).toMatchObject({
      id: 7,
      name: 'Diretoria de TI',
      acronym: 'DTI',
      displayName: 'Diretoria de TI (DTI)',
      isActive: true,
      sortOrder: 3
    })
  })
})
