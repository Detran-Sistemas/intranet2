import fs from 'fs'
import path from 'path'
import {
  AVATAR_MAX_BYTES,
  getUserInitials,
  extractNameTokensForInitials,
  validateAvatarFileClient,
  formatPublicBirthdayDayMonth,
  formatOwnerBirthDatePtBr,
  computeProfileCompletion,
  buildSectorSelectOptions
} from '../../../../client/helpers/detran-profile'
import { getInitials } from '../../../../client/helpers/announcements'
import { DEFAULT_HOME_LAYOUT, HOME_BLOCK_META } from '../../../../client/helpers/detran-portal'

const ROOT = path.resolve(__dirname, '../../../..')

describe('Detran Onboarding, Profile & Birthdays Frontend Helpers & Contracts', () => {
  test('getUserInitials formats single, compound, AD-flagged, and empty names', () => {
    expect(getUserInitials('Alice Ferreira')).toBe('AF')
    expect(getUserInitials('Maria Clara de Souza')).toBe('MS')
    expect(getUserInitials('Carlos')).toBe('C')
    expect(getUserInitials('')).toBe('D')

    // Active Directory flags in parentheses or brackets must be ignored
    expect(getUserInitials('Cezar Azevedo (DETRAN)')).toBe('CA')
    expect(getUserInitials('Cezar Augusto Silva (DETRAN-MG)')).toBe('CS')
    expect(getUserInitials('Carlos (DETRAN)')).toBe('C')
    expect(getUserInitials('Maria Souza [TERCEIRIZADO]')).toBe('MS')
    expect(getUserInitials('(DETRAN) João Oliveira')).toBe('JO')
    expect(getUserInitials('Cezar Azevedo (DETRAN')).toBe('CA')
    expect(extractNameTokensForInitials('Cezar Azevedo (DETRAN)')).toEqual(['Cezar', 'Azevedo'])

    expect(getInitials('Cezar Azevedo (DETRAN)')).toBe('CA')
    expect(getInitials('ASCOM (DETRAN)')).toBe('AS')
    expect(getInitials('')).toBe('AS')
  })

  test('validateAvatarFileClient validates JPG/PNG/WebP and rejects SVG/oversized files', () => {
    expect(validateAvatarFileClient({ name: 'foto.png', type: 'image/png', size: 1024 }).valid).toBe(true)
    expect(validateAvatarFileClient({ name: 'foto.jpg', type: 'image/jpeg', size: 50000 }).valid).toBe(true)
    expect(validateAvatarFileClient({ name: 'foto.webp', type: 'image/webp', size: 12000 }).valid).toBe(true)

    expect(validateAvatarFileClient({ name: 'xss.svg', type: 'image/svg+xml', size: 500 }).valid).toBe(false)
    expect(validateAvatarFileClient({ name: 'anim.gif', type: 'image/gif', size: 500 }).valid).toBe(false)
    expect(validateAvatarFileClient({ name: 'huge.png', type: 'image/png', size: AVATAR_MAX_BYTES + 1 }).valid).toBe(false)
    expect(validateAvatarFileClient(null).valid).toBe(false)
  })

  test('birthday date formatting exposes only DD/MM publicly and DD/MM/AAAA for owner', () => {
    expect(formatPublicBirthdayDayMonth('1990-08-25')).toBe('25/08')
    expect(formatPublicBirthdayDayMonth('')).toBe('')
    expect(formatOwnerBirthDatePtBr('1990-08-25')).toBe('25/08/1990')
  })

  test('computeProfileCompletion tracks filled sections accurately', () => {
    const empty = computeProfileCompletion({})
    expect(empty.percent).toBe(0)
    expect(empty.filled).toBe(0)
    expect(empty.total).toBe(6)

    const full = computeProfileCompletion({
      avatarUrl: '/_assets/svg/detran-avatars/avatar-esmeralda.svg',
      birthDate: '1992-07-18',
      sectorId: 1,
      department: 'Diretoria Geral (DG)',
      jobTitle: 'Analista',
      phoneExtension: '2045',
      interests: ['Habilitação (CNH)']
    })
    expect(full.percent).toBe(100)
    expect(full.missing).toEqual([])
  })

  test('buildSectorSelectOptions filters inactive sectors and appends "Outro" choice', () => {
    const opts = buildSectorSelectOptions([
      { id: 1, name: 'Diretoria Geral', acronym: 'DG', displayName: 'Diretoria Geral (DG)', isActive: true },
      { id: 2, name: 'Inativo', acronym: 'IN', displayName: 'Inativo (IN)', isActive: false }
    ])
    expect(opts).toHaveLength(2)
    expect(opts[0]).toMatchObject({ value: 1, text: 'Diretoria Geral (DG)' })
    expect(opts[1]).toMatchObject({ value: 'other', text: 'Outro (informar manualmente)' })
  })

  test('all preset avatar SVG files exist on disk under client/static/svg/detran-avatars/', () => {
    const { PRESET_AVATARS } = require('../../../detran/profile/service')
    for (const preset of PRESET_AVATARS) {
      const relPath = preset.url.replace(/^\/_assets\//, 'client/static/')
      const fullPath = path.join(ROOT, relPath)
      expect(fs.existsSync(fullPath)).toBe(true)
    }
  })

  test('detran-onboarding-modal is mounted on all authenticated shells, profile customization is wired, and birthdays block is integrated on Home', () => {
    const shells = [
      'client/themes/detran/components/page.vue',
      'client/components/profile.vue',
      'client/components/workflow.vue',
      'client/components/admin.vue',
      'client/components/comunicados.vue',
      'client/components/history.vue',
      'client/components/tags.vue'
    ]
    for (const rel of shells) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8')
      expect(src).toContain('detran-onboarding-modal')
    }

    const profileSubSrc = fs.readFileSync(path.join(ROOT, 'client/components/profile/profile.vue'), 'utf8')
    expect(profileSubSrc).toContain('detran-profile-customization')
    expect(profileSubSrc).toContain('saveIfDirty')

    const customSrc = fs.readFileSync(path.join(ROOT, 'client/components/profile/detran-profile-customization.vue'), 'utf8')
    expect(customSrc).toContain('saveIfDirty')

    expect(DEFAULT_HOME_LAYOUT).toContain('birthdays')
    expect(HOME_BLOCK_META.birthdays).toBeDefined()

    const homePortalSrc = fs.readFileSync(path.join(ROOT, 'client/themes/detran/components/detran-home-portal.vue'), 'utf8')
    expect(homePortalSrc).toContain('blockKey === "birthdays"')
    expect(homePortalSrc).toContain('aniversariantes-card')

    const bdayCardSrc = fs.readFileSync(path.join(ROOT, 'client/themes/detran/components/aniversariantes-card.vue'), 'utf8')
    expect(bdayCardSrc).toContain('/api/detran/birthdays')
    expect(bdayCardSrc).toContain("open-detran-onboarding', { step: 1 }")
    expect(bdayCardSrc).not.toContain('birthYear')
    expect(bdayCardSrc).not.toContain('person.birthDate')
  })
})
