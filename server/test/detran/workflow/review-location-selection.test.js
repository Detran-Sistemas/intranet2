const fs = require('fs')
const path = require('path')
const pathValidator = require('../../../detran/workflow/path-validator')
const reviewHelper = require('../../../../client/store/detran-workflow-review')

const {
  RESERVED_PREFIXES,
  LOCALE_SEGMENT_REGEX,
  TEMPORARY_DRAFT_REGEX,
  INVALID_CHARS_REGEX,
  isTemporaryDraftPath,
  slugifyPathSegment,
  splitPathToFolderAndSlug,
  composeTargetPath,
  validateClientTargetPath,
  canUserDefineTargetPath
} = reviewHelper

describe('R3/R4 Frontend Location Selection, Policy Re-evaluation & Security', () => {
  describe('1. Pure Helpers Parity with server/detran/workflow/path-validator.js', () => {
    it('exports all 22 reserved prefixes and regex constants matching backend path-validator.js', () => {
      expect(RESERVED_PREFIXES).toBeInstanceOf(Set)
      expect(RESERVED_PREFIXES.size).toBe(pathValidator.RESERVED_PREFIXES.size)
      for (const prefix of pathValidator.RESERVED_PREFIXES) {
        expect(RESERVED_PREFIXES.has(prefix)).toBe(true)
      }
      expect(LOCALE_SEGMENT_REGEX.source).toBe(pathValidator.LOCALE_SEGMENT_REGEX.source)
      expect(TEMPORARY_DRAFT_REGEX.source).toBe(pathValidator.TEMPORARY_DRAFT_REGEX.source)
      expect(INVALID_CHARS_REGEX.source).toBe(pathValidator.INVALID_CHARS_REGEX.source)
    })

    it('isTemporaryDraftPath identifies temporary rascunhos/novo-* paths reliably', () => {
      expect(isTemporaryDraftPath('rascunhos/novo-1733145600000')).toBe(true)
      expect(isTemporaryDraftPath('/rascunhos/novo-abc')).toBe(true)
      expect(isTemporaryDraftPath('RASCUNHOS/NOVO-42')).toBe(true)
      expect(isTemporaryDraftPath('rascunhos/outro-doc')).toBe(false)
      expect(isTemporaryDraftPath('normativos/portaria-01')).toBe(false)
      expect(isTemporaryDraftPath('')).toBe(false)
      expect(isTemporaryDraftPath(null)).toBe(false)
    })

    it('slugifyPathSegment performs accent folding, lowercase conversion, underscore preservation, and clean hyphenation', () => {
      expect(slugifyPathSegment('Manual de Atendimento ao Cidadão')).toBe('manual-de-atendimento-ao-cidadao')
      expect(slugifyPathSegment('  Portaria nº 123/2026 — DETRAN-MG!  ')).toBe('portaria-n-1232026-detran-mg')
      expect(slugifyPathSegment('Portaria_01 v2')).toBe('portaria_01-v2')
      expect(slugifyPathSegment('--- Ação   Rápida ---')).toBe('acao-rapida')
      expect(slugifyPathSegment('')).toBe('')
      expect(slugifyPathSegment(null)).toBe('')
    })

    it('splitPathToFolderAndSlug splits non-temp paths and clears temporary/empty paths', () => {
      expect(splitPathToFolderAndSlug('')).toEqual({ folderPath: '', slug: '' })
      expect(splitPathToFolderAndSlug(null)).toEqual({ folderPath: '', slug: '' })
      expect(splitPathToFolderAndSlug('rascunhos/novo-12345')).toEqual({ folderPath: '', slug: '' })
      expect(splitPathToFolderAndSlug('/rascunhos/novo-12345/')).toEqual({ folderPath: '', slug: '' })
      expect(splitPathToFolderAndSlug('manual-atendimento')).toEqual({
        folderPath: '',
        slug: 'manual-atendimento'
      })
      expect(splitPathToFolderAndSlug('/normativos/portarias/portaria-01/')).toEqual({
        folderPath: 'normativos/portarias',
        slug: 'portaria-01'
      })
    })

    it('splitPathToFolderAndSlug + composeTargetPath round-trip preserves underscores and valid mixed case', () => {
      const roundTripCases = [
        'normativos/portaria-01_v2',
        'diretoria_ti/sistema_2026',
        'Normativos/Portaria-01',
        'area_rh/Manual_Ferias_2026'
      ]
      for (const samplePath of roundTripCases) {
        const parsed = splitPathToFolderAndSlug(samplePath)
        expect(composeTargetPath({
          baseFolder: parsed.folderPath,
          slug: parsed.slug
        })).toBe(samplePath)
      }
    })

    it('composeTargetPath normalizes slashes, ignores traversal dots in baseFolder, and slugifies newSubfolder/slug', () => {
      expect(composeTargetPath({
        baseFolder: '/',
        newSubfolder: '',
        slug: 'Manual Novo'
      })).toBe('manual-novo')

      expect(composeTargetPath({
        baseFolder: '/normativos/portarias/',
        newSubfolder: '2026 / Diretoria Técnica',
        slug: 'Portaria nº 15'
      })).toBe('normativos/portarias/2026/diretoria-tecnica/portaria-n-15')

      expect(composeTargetPath({
        baseFolder: '../normativos/./rh',
        newSubfolder: '///férias///',
        slug: ' /Procedimento Geral/ '
      })).toBe('normativos/rh/ferias/procedimento-geral')

      expect(composeTargetPath({
        baseFolder: '',
        newSubfolder: '',
        slug: ''
      })).toBe('')
    })

    it('validateClientTargetPath blocks empty, temporary rascunhos/novo-*, all 22 reserved prefixes, single-char, locale, dots, and invalid chars', () => {
      // Empty & non-string
      expect(validateClientTargetPath(null).valid).toBe(false)
      expect(validateClientTargetPath('').valid).toBe(false)
      expect(validateClientTargetPath('   ').valid).toBe(false)

      // Temporary draft path blocked as target/publish path
      const tempCheck = validateClientTargetPath('rascunhos/novo-1733145600000')
      expect(tempCheck.valid).toBe(false)
      expect(tempCheck.isTemporary).toBe(true)
      expect(tempCheck.code).toBe('TEMPORARY_PATH_NOT_ALLOWED')

      // All 22 reserved prefixes
      for (const prefix of pathValidator.RESERVED_PREFIXES) {
        const resExact = validateClientTargetPath(prefix)
        expect(resExact.valid).toBe(false)
        const resNested = validateClientTargetPath(`${prefix}/subpagina`)
        expect(resNested.valid).toBe(false)
        if (!prefix.includes('.')) {
          expect(resExact.isReserved).toBe(true)
          expect(resNested.isReserved).toBe(true)
        }
        // Backend pathValidator also rejects all of them
        expect(pathValidator.validatePath(prefix).valid).toBe(false)
      }

      // Single-char prefixes (e.g. w, e)
      for (const single of ['w', 'e', 'w/revisao', 'e/pagina']) {
        const res = validateClientTargetPath(single)
        expect(res.valid).toBe(false)
        expect(res.isReserved).toBe(true)
        expect(res.code).toBe('SINGLE_CHAR_PREFIX')
        expect(pathValidator.validatePath(single).valid).toBe(false)
      }

      // Locale prefixes
      for (const loc of ['pt', 'pt-br', 'en', 'en-us', 'PT-BR/pagina']) {
        const res = validateClientTargetPath(loc)
        expect(res.valid).toBe(false)
        expect(res.isReserved).toBe(true)
        expect(res.code).toBe('LOCALE_PREFIX')
        expect(pathValidator.validatePath(loc).valid).toBe(false)
      }

      // Dots, traversal, slashes, spaces, backslashes, invalid chars
      const invalidCases = [
        '/leading-slash',
        'trailing-slash/',
        'normativos//duplo',
        'normativos/../admin',
        'normativos/./doc',
        'normativos/arquivo.pdf',
        'com espaco',
        'pasta\\invertida',
        'pagina?query=1',
        'pagina#ancora'
      ]
      for (const bad of invalidCases) {
        expect(validateClientTargetPath(bad).valid).toBe(false)
        expect(pathValidator.validatePath(bad).valid).toBe(false)
      }

      // Valid paths
      for (const ok of ['manual-cidadao', 'normativos/portaria-01', 'diretoria_ti/sistema-2026']) {
        const res = validateClientTargetPath(ok)
        expect(res.valid).toBe(true)
        expect(res.isTemporary).toBe(false)
        expect(res.isReserved).toBe(false)
        expect(res.normalizedPath).toBe(ok)
        expect(pathValidator.validatePath(ok).valid).toBe(true)
      }
    })

    it('canUserDefineTargetPath enforces !pageId, state lock, RBAC, and Four-Eyes unless Superadmin', () => {
      // Allowed for Reviewer/Approver on new draft in active states
      expect(canUserDefineTargetPath({
        state: 'in_review',
        pageId: null,
        isAuthor: false,
        canReviewOrApprove: true,
        isSuperAdmin: false
      })).toBe(true)

      expect(canUserDefineTargetPath({
        state: 'awaiting_approval',
        pageId: null,
        isAuthor: false,
        canReviewOrApprove: true,
        isSuperAdmin: false
      })).toBe(true)

      // Blocked when pageId is set (existing page)
      expect(canUserDefineTargetPath({
        state: 'in_review',
        pageId: 42,
        isAuthor: false,
        canReviewOrApprove: true,
        isSuperAdmin: true
      })).toBe(false)

      // Blocked in published / archived / periodic_review
      for (const lockedState of ['published', 'archived', 'periodic_review', 'revisao_periodica']) {
        expect(canUserDefineTargetPath({
          state: lockedState,
          pageId: null,
          isAuthor: false,
          canReviewOrApprove: true,
          isSuperAdmin: true
        })).toBe(false)
      }

      // Blocked for author (Four-Eyes) unless Superadmin
      expect(canUserDefineTargetPath({
        state: 'in_review',
        pageId: null,
        isAuthor: true,
        canReviewOrApprove: true,
        isSuperAdmin: false
      })).toBe(false)

      expect(canUserDefineTargetPath({
        state: 'in_review',
        pageId: null,
        isAuthor: true,
        canReviewOrApprove: true,
        isSuperAdmin: true
      })).toBe(true)

      // Blocked for readers without review/approve permissions
      expect(canUserDefineTargetPath({
        state: 'in_review',
        pageId: null,
        isAuthor: false,
        canReviewOrApprove: false,
        isSuperAdmin: false
      })).toBe(false)

      // Allowed for Wiki.js Superadmin (userId === 1) even without explicit review/approve permission flags
      expect(canUserDefineTargetPath({
        state: 'in_review',
        pageId: null,
        isAuthor: false,
        canReviewOrApprove: false,
        isSuperAdmin: true
      })).toBe(true)

      expect(canUserDefineTargetPath({
        state: 'awaiting_approval',
        pageId: null,
        isAuthor: true,
        canReviewOrApprove: false,
        isSuperAdmin: true
      })).toBe(true)
    })
  })

  describe('2. review.vue R3/R4 Integration & Preservation Contracts', () => {
    const reviewSrc = fs.readFileSync(
      path.resolve(__dirname, '../../../../client/components/workflow/review.vue'),
      'utf8'
    )

    it('fixes loadLivePageByPath pageId mutation bug and guards portal link on temporary drafts', () => {
      // Skips loadLivePageByPath when path is temporary
      expect(reviewSrc).toContain('!isTemporaryDraftPath(draftData.path)')
      // Must NOT mutate this.draft.pageId inside loadLivePageByPath
      const loadByPathBlock = reviewSrc.slice(
        reviewSrc.indexOf('async loadLivePageByPath'),
        reviewSrc.indexOf('async loadLivePageContent')
      )
      expect(loadByPathBlock).not.toContain('this.draft.pageId =')
      // Guards Ver Página no Portal link
      expect(reviewSrc).toContain("v-if='draft.path && (draft.pageId || draft.state === \"published\")'")
    })

    it('integrates pages.tree(FOLDERS), checkPathAvailability, setTargetPath, and updated approveStep/publish selections', () => {
      expect(reviewSrc).toContain('tree(parent: $parent, mode: $mode, locale: $locale)')
      expect(reviewSrc).toContain("mode: 'FOLDERS'")
      expect(reviewSrc).toContain('checkPathAvailability(path: $path, locale: $locale, excludeDraftId: $excludeDraftId)')
      expect(reviewSrc).toContain('resolvedPolicy {')
      expect(reviewSrc).toContain('setTargetPath(id: $id, targetPath: $targetPath, targetLocale: $targetLocale)')
      expect(reviewSrc).toContain('approveStep(id: $id, comment: $comment, targetPath: $targetPath)')
      expect(reviewSrc).toContain('publish(id: $id, comment: $comment, targetPath: $targetPath)')
      expect(reviewSrc).toContain("case 'set_target_path':")
      expect(reviewSrc).toContain("return 'Local de publicação definido'")
      expect(reviewSrc).toContain("case 'retract':")
      expect(reviewSrc).toContain("return 'Retirado para edição'")
    })

    it('enforces role-aware location selector, modal confirmation, and 2-level policy promotion guard', () => {
      expect(reviewSrc).toContain('canUserDefineTargetPath(')
      expect(reviewSrc).toContain('Aguardando definição de pasta e endereço definitivo pelo Revisor ou Aprovador')
      expect(reviewSrc).toContain('isPublishModalPromotionBlocked')
      expect(reviewSrc).toContain('Salvar Local e Encaminhar (Nível 1)')
      expect(reviewSrc).toContain(':disabled=\'isModalConfirmDisabled\'')
      expect(reviewSrc).toContain('Local de Publicação (Obrigatório)')
    })

    it('guards 300ms debounce stale-cache race, temporary banner policy, and modal folder picker states', () => {
      const scheduleBlock = reviewSrc.slice(
        reviewSrc.indexOf('schedulePathAvailabilityCheck (immediate = false)'),
        reviewSrc.indexOf('async runCheckPathAvailability ()')
      )
      expect(scheduleBlock).toContain('this.locationCheckSeq += 1')
      expect(scheduleBlock).toContain('this.locationState.checkResult = null')
      expect(scheduleBlock).toContain('this.locationState.checkError = \'\'')
      expect(scheduleBlock).toContain('this.locationState.checking = true')

      const policyBlock = reviewSrc.slice(
        reviewSrc.indexOf('resolvedDestinationPolicy ()'),
        reviewSrc.indexOf('willPromoteToTwoLevels ()')
      )
      expect(policyBlock).toContain('if (!this.clientPathValidation.valid) return null')
      expect(policyBlock).toContain('res.normalizedPath !== this.composedTargetPath')
      expect(policyBlock).toContain('readonlyLocationPolicyIsTwoLevel')

      const statusBlock = reviewSrc.slice(
        reviewSrc.indexOf('targetPathStatus ()'),
        reviewSrc.indexOf('isPublishModalPromotionBlocked ()')
      )
      expect(statusBlock).toContain('res.normalizedPath === this.composedTargetPath')

      const modalDropdownStart = reviewSrc.indexOf('v-if=\'locationState.modalTreeOpen\'')
      const modalDropdownBlock = reviewSrc.slice(
        modalDropdownStart,
        reviewSrc.indexOf('v-for=\'row in visibleFolderTreeRows\'', modalDropdownStart)
      )
      expect(modalDropdownBlock).toContain('.detran-folder-picker__empty')
      expect(modalDropdownBlock).toContain('Carregando pastas...')
      expect(modalDropdownBlock).toContain('Nenhuma pasta publicada encontrada')
    })

    it('preserves all prior review UI improvements (.detran-review-sync-pill, toast, mermaid, diff source)', () => {
      expect(reviewSrc).toContain('.detran-review-sync-pill')
      expect(reviewSrc).toContain('showReviewSyncPill')
      expect(reviewSrc).toContain('syncPillPrimaryAction')
      expect(reviewSrc).toContain('reviewEditCount')
      expect(reviewSrc).toContain('saveDraftNow')
      expect(reviewSrc).toContain('triggerSyncPillPrimaryAction')
      expect(reviewSrc).toContain('reviewDiffSourceContent')
      expect(reviewSrc).toContain('.detran-review-toast')
      expect(reviewSrc).toContain('renderMermaidDiagrams')
    })
  })
})
