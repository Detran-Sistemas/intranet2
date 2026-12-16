import fs from 'fs'
import path from 'path'
import {
  DEFAULT_HOME_LAYOUT,
  DEFAULT_HOME_CARD_SIZE,
  DEFAULT_PORTAL_SUBTITLE,
  HOME_CARD_SPAN_OPTIONS,
  HOME_CARD_HEIGHT_OPTIONS,
  getInstitutionalGreeting,
  formatLongPtBrDate,
  formatRelativePtBrTime,
  resolvePortalIcon,
  resolveSidebarTarget,
  buildKnowledgeAreas,
  buildOneClickNewDraftUrl,
  filterPortalApps,
  moveHomeLayoutItem,
  normalizeHomeLayout,
  normalizeHomeCardSizes,
  snapRatioToCardSpan,
  getResponsiveSpanSummary,
  selectFeaturedAnnouncements,
  truncateAnnouncementExcerpt
} from '../../../../client/helpers/detran-portal'
import {
  mergeNotificationItems,
  filterMergedNotifications,
  isNotificationItemRead,
  countUnreadNotifications,
  countUnreadAnnouncements
} from '../../../../client/helpers/detran-notifications'

const ROOT = path.resolve(__dirname, '../../../..')

describe('Detran Home Portal Helpers & Component Contracts (M4)', () => {
  describe('1. getInstitutionalGreeting', () => {
    test('returns Bom dia for hours 5..11', () => {
      for (const h of [5, 8, 11]) {
        expect(getInstitutionalGreeting(h)).toBe('Bom dia')
      }
      expect(getInstitutionalGreeting(new Date(2026, 11, 14, 9, 30))).toBe('Bom dia')
    })

    test('returns Boa tarde for hours 12..17', () => {
      for (const h of [12, 15, 17]) {
        expect(getInstitutionalGreeting(h)).toBe('Boa tarde')
      }
      expect(getInstitutionalGreeting(new Date(2026, 11, 14, 14, 0))).toBe('Boa tarde')
    })

    test('returns Boa noite for hours 18..23 and 0..4', () => {
      for (const h of [18, 21, 23, 0, 2, 4]) {
        expect(getInstitutionalGreeting(h)).toBe('Boa noite')
      }
      expect(getInstitutionalGreeting(new Date(2026, 11, 14, 22, 15))).toBe('Boa noite')
    })
  })

  describe('2. formatLongPtBrDate & formatRelativePtBrTime', () => {
    test('formats PT-BR long date with capitalized weekday and year', () => {
      const formatted = formatLongPtBrDate(new Date(2026, 11, 14, 10, 0, 0))
      expect(typeof formatted).toBe('string')
      expect(formatted).toContain('2026')
      expect(formatted.charAt(0)).toBe(formatted.charAt(0).toUpperCase())
      expect(formatLongPtBrDate('invalid-date')).toBe('')
    })

    test('formats relative PT-BR timestamps across seconds, minutes, same day, yesterday, and days', () => {
      const now = new Date(2026, 11, 14, 15, 30, 0)

      expect(formatRelativePtBrTime(new Date(2026, 11, 14, 15, 29, 45), now)).toBe('Agora mesmo')
      expect(formatRelativePtBrTime(new Date(2026, 11, 14, 15, 10, 0), now)).toBe('Há 20 min')
      expect(formatRelativePtBrTime(new Date(2026, 11, 14, 10, 15, 0), now)).toMatch(/^Hoje às /)
      expect(formatRelativePtBrTime(new Date(2026, 11, 13, 10, 15, 0), now)).toMatch(/^Ontem às /)
      expect(formatRelativePtBrTime(new Date(2026, 11, 11, 10, 15, 0), now)).toBe('Há 3 dias')
      expect(formatRelativePtBrTime(new Date(2026, 10, 1, 10, 15, 0), now)).toMatch(/\d{2}\/\d{2}\/2026/)
      expect(formatRelativePtBrTime('', now)).toBe('')
      expect(formatRelativePtBrTime('not-a-date', now)).toBe('')
    })
  })

  describe('3. buildKnowledgeAreas (sidebarItems parsing)', () => {
    const sampleSidebar = [
      { k: 'link', i: 'home-item', l: 'Início', y: 'home', t: 'home', c: 'mdi-home' },
      { k: 'header', i: 'sec-1', l: 'NAVEGAÇÃO INSTITUCIONAL', c: 'mdi-format-title' },
      { k: 'divider' },
      { k: 'header', i: 'grp-habilitacao', l: 'Habilitação', c: 'id-card' },
      { k: 'link', i: 'hab-1', l: 'Primeira CNH', y: 'page', t: '/habilitacao/primeira-cnh', c: 'mdi-card-account-details' },
      { k: 'link', i: 'hab-2', l: 'Renovação', y: 'page', t: 'pt-br/habilitacao/renovacao', c: 'mdi-refresh' },
      { k: 'link', i: 'hab-3', l: 'Exames Médicos', y: 'page', t: 'habilitacao/exames', c: 'mdi-stethoscope' },
      { k: 'link', i: 'hab-4', l: 'Reciclagem', y: 'page', t: 'habilitacao/reciclagem', c: 'mdi-book' },
      { k: 'link', i: 'hab-5', l: 'Item Excedente', y: 'page', t: 'habilitacao/excedente', c: 'mdi-file' },
      { k: 'divider' },
      { k: 'link', i: 'normativos', l: 'Normativos Gerais', y: 'page', t: 'normativos/portarias', c: 'file-text' },
      { k: 'link', i: 'portal-ext', l: 'Portal Externo', y: 'externalblank', t: 'https://detran.mg.gov.br', c: 'mdi-open-in-new' },
      { k: 'header', i: 'grp-vazio', l: 'Grupo Vazio', c: 'mdi-folder' }
    ]

    test('excludes y=home, section headers, dividers, and empty groups while preserving group icons and max 4 sublinks', () => {
      const areas = buildKnowledgeAreas(sampleSidebar, resolvePortalIcon, {
        locale: 'pt-br',
        locales: [{ code: 'pt-br' }, { code: 'en' }],
        maxSubitems: 4
      })

      expect(areas).toHaveLength(3)

      const habGroup = areas[0]
      expect(habGroup.isGroup).toBe(true)
      expect(habGroup.title).toBe('Habilitação')
      expect(habGroup.icon).toBe('mdi-card-account-details-outline')
      expect(habGroup.totalItems).toBe(5)
      expect(habGroup.items).toHaveLength(4)
      expect(habGroup.items[0].href).toBe('/pt-br/habilitacao/primeira-cnh')
      expect(habGroup.items[1].href).toBe('/pt-br/habilitacao/renovacao')
      expect(habGroup.items.map(s => s.title)).not.toContain('Item Excedente')

      const standalonePage = areas[1]
      expect(standalonePage.isGroup).toBe(false)
      expect(standalonePage.title).toBe('Normativos Gerais')
      expect(standalonePage.icon).toBe('mdi-file-document-outline')
      expect(standalonePage.href).toBe('/pt-br/normativos/portarias')
      expect(standalonePage.external).toBe(false)

      const externalLink = areas[2]
      expect(externalLink.isGroup).toBe(false)
      expect(externalLink.title).toBe('Portal Externo')
      expect(externalLink.href).toBe('https://detran.mg.gov.br')
      expect(externalLink.external).toBe(true)
      expect(externalLink.openInNewTab).toBe(true)
    })

    test('handles empty or invalid sidebarItems safely', () => {
      expect(buildKnowledgeAreas([])).toEqual([])
      expect(buildKnowledgeAreas(null)).toEqual([])
      expect(resolveSidebarTarget({ y: 'home' }, 'pt-br')).toBe('/pt-br/home')
      expect(DEFAULT_PORTAL_SUBTITLE.length).toBeGreaterThan(20)
    })
  })

  describe('4. buildOneClickNewDraftUrl', () => {
    test('builds deterministic 1-click draft creation URL', () => {
      expect(buildOneClickNewDraftUrl('pt-br', 1734200000)).toBe('/pt-br/rascunhos/novo-1734200000?edit=1')
      expect(buildOneClickNewDraftUrl('en', 12345)).toBe('/en/rascunhos/novo-12345?edit=1')
    })
  })

  describe('5. Vue Component Contracts (page.vue & detran-home-portal.vue)', () => {
    const pageVueSrc = fs.readFileSync(
      path.join(ROOT, 'client/themes/detran/components/page.vue'),
      'utf8'
    )
    const homePortalSrc = fs.readFileSync(
      path.join(ROOT, 'client/themes/detran/components/detran-home-portal.vue'),
      'utf8'
    )

    test('page.vue renders detran-home-portal on isHomePortal using default light surface while preserving shell and hiding speed dial', () => {
      expect(pageVueSrc).toContain('isHomePortal ()')
      expect(pageVueSrc).toMatch(/return String\(this\.path \|\| ''\)\.trim\(\)\.toLowerCase\(\) === 'home'/)
      expect(pageVueSrc).not.toContain('is-home-glass')
      expect(pageVueSrc).not.toContain('detran-home-glass-bg')
      expect(pageVueSrc).toContain('detran-home-portal(')
      expect(pageVueSrc).toContain("v-if='isHomePortal'")
      expect(pageVueSrc).toContain('nav-sidebar(')
      expect(pageVueSrc).toContain("urgent-banner(v-if='!isHomePortal', :show-acknowledged='true')")
      const workflowSrc = fs.readFileSync(path.join(ROOT, 'client/components/workflow.vue'), 'utf8')
      expect(workflowSrc).toContain("urgent-banner(:show-acknowledged='true')")
      expect(pageVueSrc).toContain('nav-footer')
      expect(pageVueSrc).toContain('if (this.isHomePortal) return false')
      expect(pageVueSrc).toContain('if (this.isAuthenticated)')
    })

    test('detran-home-portal.vue integrates birthdays card and omits duplicate search/mural/urgent card, shows everything in slides and white cards', () => {
      expect(homePortalSrc).toContain('aniversariantes-card')
      expect(DEFAULT_HOME_LAYOUT).toContain('birthdays')
      expect(homePortalSrc).not.toContain('Mural Vivo de Comunicados Recentes')
      expect(homePortalSrc).not.toContain('detran-portal-hero__search')
      expect(homePortalSrc).not.toContain('detran-urgent-full-card')
      expect(homePortalSrc).not.toContain('urgent-banner(')
      expect(DEFAULT_HOME_LAYOUT).not.toContain('urgent_full')

      expect(homePortalSrc).toContain('detran-portal-hero')
      expect(homePortalSrc).not.toContain('detran-portal-hero__subtitle')
      expect(homePortalSrc).not.toContain('detran-portal-hero__eyebrow')
      expect(homePortalSrc).toContain('$card-surface: #ffffff')
      expect(homePortalSrc).toContain('O que você encontra e faz na Intranet')
      expect(homePortalSrc).toContain('Normativos &amp; Manuais')
      expect(homePortalSrc).toContain('Comunicados &amp; Enquetes')
      expect(homePortalSrc).toContain('Sistemas &amp; Aplicações')
      expect(homePortalSrc).toContain('Colaboração &amp; Revisão')
      expect(homePortalSrc).toContain('Áreas Principais')
      expect(homePortalSrc).toContain('Aplicações &amp; Sistemas Corporativos')
      expect(homePortalSrc).toContain('SSO Integrado')
      expect(homePortalSrc).toContain('Acesso Direto')
      expect(homePortalSrc).toContain('Atualizados Recentemente')
      expect(homePortalSrc).toContain('canViewAuthors && doc.authorName')
      expect(homePortalSrc).toContain('Painel do Perfil')
      expect(homePortalSrc).toContain('Comunicados em Destaque')
      expect(homePortalSrc).toContain('detran-featured-carousel')
      expect(homePortalSrc).toContain('margin-top: auto;')
      expect(homePortalSrc).toContain('align-items: stretch;')
      expect(homePortalSrc).toContain('detran-apps-hub')
      expect(homePortalSrc).toContain('Expandir Hub')
      expect(homePortalSrc).toContain('Recolher Hub')
      expect(homePortalSrc).toContain('Organizar Home')
      expect(homePortalSrc).toContain('saveHomeLayout')
      expect(homePortalSrc).toContain('setBlockSpan')
      expect(homePortalSrc).toContain('setBlockHeight')
      expect(homePortalSrc).toContain('startCardResize')
      expect(homePortalSrc).toContain('previewViewport')
      expect(homePortalSrc).toContain('is-preview-tablet')
      expect(homePortalSrc).toContain('is-preview-mobile')
      expect(homePortalSrc).toContain('detran-portal-slot__resize-handle')
      expect(homePortalSrc).toContain('homeCardSizes')
    })

    test('announcement-editor-modal.vue defaults isFeatured to true for urgent_max', () => {
      const editorSrc = fs.readFileSync(
        path.join(ROOT, 'client/components/common/announcement-editor-modal.vue'),
        'utf8'
      )
      expect(editorSrc).toContain("category: 'urgent_max'")
      expect(editorSrc).toContain('isFeatured: true')
      expect(editorSrc).toContain("'form.category'")
    })

    test('announcements-modal.vue auto-opens on every route while urgent_max ack is pending and is mounted on all authenticated shells', () => {
      const modalSrc = fs.readFileSync(
        path.join(ROOT, 'client/components/common/announcements-modal.vue'),
        'utf8'
      )
      expect(modalSrc).not.toContain('detran_mural_auto_shown')
      expect(modalSrc).not.toContain('sessionStorage')
      expect(modalSrc).toContain("'$route.fullPath'")
      expect(modalSrc).toContain('const hasUnackedUrgentMax = Boolean(data.urgentBanner)')
      expect(modalSrc).toContain('if (allowAutoOpen && hasUnackedUrgentMax)')

      const shellFiles = [
        'client/themes/detran/components/page.vue',
        'client/components/workflow.vue',
        'client/components/admin.vue',
        'client/components/profile.vue',
        'client/components/history.vue',
        'client/components/tags.vue'
      ]
      for (const rel of shellFiles) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8')
        expect(src).toContain('announcements-modal')
      }

      const notifShells = [
        'client/themes/detran/components/page.vue',
        'client/components/workflow.vue',
        'client/components/admin.vue',
        'client/components/common/nav-header.vue',
        'client/components/comunicados.vue'
      ]
      for (const rel of notifShells) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8')
        expect(src).toContain('detran-notifications-menu')
      }
    })

    test('Brasao MG PNG exists in static assets and is rendered across institutional footers', () => {
      expect(fs.existsSync(path.join(ROOT, 'client/static/img/brasao-mg.png'))).toBe(true)
      const footerFiles = [
        'client/themes/detran/components/nav-footer.vue',
        'client/components/login.vue',
        'client/components/not-found.vue',
        'client/components/unauthorized.vue',
        'client/components/new-page.vue'
      ]
      for (const rel of footerFiles) {
        const src = fs.readFileSync(path.join(ROOT, rel), 'utf8')
        expect(src).toContain('/_assets/img/brasao-mg.png')
      }
    })
  })

  describe('10. Detran Notifications Helpers (announcements + workflow merge)', () => {
    test('merges active announcements with workflow tasks, prioritizes unacked urgent_max, filters by tabs, and tracks read state', () => {
      const items = mergeNotificationItems({
        pendingTasks: [
          { id: 10, title: 'Norma de Atendimento', path: 'norma', state: 'in_review', updatedAt: '2026-12-15T12:00:00Z' }
        ],
        recentTasks: [
          { id: 11, title: 'Portaria Publicada', path: 'portaria', state: 'published', updatedAt: '2026-12-15T11:00:00Z' }
        ],
        announcements: [
          { id: 5, title: 'Aviso TI', category: 'ti', isActive: true, currentlyActive: true, requireAck: false, acknowledged: false, cycleKey: 'single', updatedAt: '2026-12-15T13:00:00Z' },
          { id: 6, title: 'Alerta Crítico', category: 'urgent_max', isActive: true, currentlyActive: true, requireAck: true, acknowledged: false, cycleKey: '2026-12-15', updatedAt: '2026-12-15T09:00:00Z' },
          { id: 7, title: 'Arquivado', category: 'info', isActive: false, currentlyActive: false, cycleKey: 'single', updatedAt: '2026-12-15T14:00:00Z' }
        ]
      })

      expect(items).toHaveLength(4)
      expect(items[0].id).toBe('ann-6-2026-12-15')
      expect(items[1].id).toBe('ann-5-single')
      expect(items.find(i => i.announcementId === 7)).toBeUndefined()

      expect(filterMergedNotifications(items, 0)).toHaveLength(4)
      expect(filterMergedNotifications(items, 1).map(i => i.announcementId)).toEqual([6, 5])
      expect(filterMergedNotifications(items, 2).map(i => i.id)).toEqual([10])
      expect(filterMergedNotifications(items, 3).map(i => i.id)).toEqual([11])

      const readMap = { 'ann-5-single': '2026-12-15T13:05:00Z' }
      expect(isNotificationItemRead(items[1], readMap)).toBe(true)
      expect(isNotificationItemRead(items[0], readMap)).toBe(false)
      expect(countUnreadAnnouncements(items, readMap)).toBe(1)
      expect(countUnreadNotifications(items, readMap)).toBe(2)

      const ackedItems = items.map(i => (i.announcementId === 6 ? { ...i, acknowledged: true } : i))
      expect(isNotificationItemRead(ackedItems[0], readMap)).toBe(true)
      expect(countUnreadAnnouncements(ackedItems, readMap)).toBe(0)
    })
  })

  describe('9. Admin Home layout ordering & responsive card sizing helpers', () => {
    test('normalizeHomeLayout filters invalid keys, removes duplicates, supports { order, sizes } envelopes, and preserves all blocks', () => {
      const normalized = normalizeHomeLayout(['apps_hub', 'urgent_full', 'invalid_key', 'apps_hub', 'featured_slide'])
      expect(normalized[0]).toBe('apps_hub')
      expect(normalized[1]).toBe('featured_slide')
      expect(normalized).not.toContain('urgent_full')
      expect(normalized).toHaveLength(DEFAULT_HOME_LAYOUT.length)
      expect(new Set(normalized).size).toBe(DEFAULT_HOME_LAYOUT.length)

      const fromEnvelope = normalizeHomeLayout(JSON.stringify({
        order: ['birthdays', 'apps_hub'],
        sizes: { birthdays: { span: 'sm', height: 'compact' } }
      }))
      expect(fromEnvelope[0]).toBe('birthdays')
      expect(fromEnvelope[1]).toBe('apps_hub')
      expect(fromEnvelope).toHaveLength(DEFAULT_HOME_LAYOUT.length)
    })

    test('normalizeHomeCardSizes validates spans/heights, ignores unknown keys, and parses envelopes safely', () => {
      const defaults = normalizeHomeCardSizes(null)
      expect(Object.keys(defaults)).toEqual(DEFAULT_HOME_LAYOUT)
      expect(defaults.featured_slide).toEqual(DEFAULT_HOME_CARD_SIZE)

      const parsed = normalizeHomeCardSizes({
        featured_slide: { span: 'lg', height: 'tall' },
        birthdays: { span: 'sm', height: 'compact' },
        apps_hub: { span: 'invalid', height: 'giant' },
        unknown_block: { span: 'md', height: 'compact' }
      })
      expect(parsed.featured_slide).toEqual({ span: 'lg', height: 'tall' })
      expect(parsed.birthdays).toEqual({ span: 'sm', height: 'compact' })
      expect(parsed.apps_hub).toEqual({ span: 'full', height: 'normal' })
      expect(parsed.unknown_block).toBeUndefined()

      const fromEnvelope = normalizeHomeCardSizes(JSON.stringify({
        order: DEFAULT_HOME_LAYOUT,
        sizes: { profile_panel: { span: 'md', height: 'compact' } }
      }))
      expect(fromEnvelope.profile_panel).toEqual({ span: 'md', height: 'compact' })
      expect(fromEnvelope.recent_pages).toEqual({ span: 'full', height: 'normal' })
    })

    test('snapRatioToCardSpan and getResponsiveSpanSummary map drag ratios and descriptions consistently', () => {
      expect(HOME_CARD_SPAN_OPTIONS.map(o => o.value)).toEqual(['sm', 'md', 'lg', 'full'])
      expect(HOME_CARD_HEIGHT_OPTIONS.map(o => o.value)).toEqual(['compact', 'normal', 'tall'])

      expect(snapRatioToCardSpan(0.30)).toBe('sm')
      expect(snapRatioToCardSpan(0.50)).toBe('md')
      expect(snapRatioToCardSpan(0.70)).toBe('lg')
      expect(snapRatioToCardSpan(0.92)).toBe('full')
      expect(snapRatioToCardSpan(NaN)).toBe('full')

      expect(getResponsiveSpanSummary('sm')).toContain('1/3')
      expect(getResponsiveSpanSummary('md')).toContain('1/2')
      expect(getResponsiveSpanSummary('lg')).toContain('2/3')
      expect(getResponsiveSpanSummary('full')).toContain('100%')
      expect(getResponsiveSpanSummary('nonexistent')).toContain('100%')
    })

    test('moveHomeLayoutItem moves block safely to target index', () => {
      const moved = moveHomeLayoutItem(DEFAULT_HOME_LAYOUT, 2, 0)
      expect(moved[0]).toBe('capabilities')
      expect(moved[1]).toBe('featured_slide')
      expect(moved).toHaveLength(DEFAULT_HOME_LAYOUT.length)
    })
  })

  describe('8. Expandable Apps Hub filter helper & Em breve contract', () => {
    test('filterPortalApps filters by authType (sso/direct/coming_soon) and search query', () => {
      const apps = [
        { id: 'servicedesk', nome: 'Service Desk', descricao: 'Chamados TI', authType: 'sso', isActive: true, isComingSoon: false },
        { id: 'sei', nome: 'SEI Minas', descricao: 'Processos eletrônicos', authType: 'direct', isActive: true, isComingSoon: false },
        { id: 'novo-bi', nome: 'BI Detran', descricao: 'Indicadores', authType: 'sso', isActive: true, isComingSoon: true },
        { id: 'inativo', nome: 'Legado', descricao: 'Desativado', authType: 'direct', isActive: false }
      ]
      expect(filterPortalApps(apps, { authFilter: 'all' }).map(a => a.id)).toEqual(['servicedesk', 'sei', 'novo-bi'])
      expect(filterPortalApps(apps, { authFilter: 'sso' }).map(a => a.id)).toEqual(['servicedesk'])
      expect(filterPortalApps(apps, { authFilter: 'direct' }).map(a => a.id)).toEqual(['sei'])
      expect(filterPortalApps(apps, { authFilter: 'coming_soon' }).map(a => a.id)).toEqual(['novo-bi'])
      expect(filterPortalApps(apps, { query: 'processos' }).map(a => a.id)).toEqual(['sei'])
    })

    test('admin-apps.vue fixes Vuetify row index bug and supports isComingSoon across Home, /apps, and launch routes', () => {
      const adminAppsSrc = fs.readFileSync(path.join(ROOT, 'client/components/admin/admin-apps.vue'), 'utf8')
      expect(adminAppsSrc).toContain('getAppIndex(item)')
      expect(adminAppsSrc).not.toContain('{ item, index }')
      expect(adminAppsSrc).toContain('toggleAppComingSoon')
      expect(adminAppsSrc).toContain('isComingSoon')

      const homePortalSrc = fs.readFileSync(path.join(ROOT, 'client/themes/detran/components/detran-home-portal.vue'), 'utf8')
      expect(homePortalSrc).toContain('app.isComingSoon')
      expect(homePortalSrc).toContain('Em desenvolvimento • Bloqueado')

      const appsPugSrc = fs.readFileSync(path.join(ROOT, 'server/views/apps.pug'), 'utf8')
      expect(appsPugSrc).toContain('app.isComingSoon')
      expect(appsPugSrc).toContain('/a/apps')

      const commonSrc = fs.readFileSync(path.join(ROOT, 'server/controllers/common.js'), 'utf8')
      expect(commonSrc).toContain('if (app.isComingSoon)')
    })
  })

  describe('7. Featured announcements slide helpers', () => {
    test('selectFeaturedAnnouncements prioritizes explicit isFeatured + urgent_max and excludes inactive', () => {
      const sample = [
        { id: 1, title: 'Comum', category: 'info', isActive: true, currentlyActive: true, isFeatured: false },
        { id: 2, title: 'Destaque RH', category: 'rh', isActive: true, currentlyActive: true, isFeatured: true },
        { id: 3, title: 'Urgente Max', category: 'urgent_max', isActive: true, currentlyActive: true, isFeatured: false },
        { id: 4, title: 'Arquivado', category: 'ti', isActive: false, currentlyActive: true, isFeatured: true }
      ]
      const res = selectFeaturedAnnouncements(sample, 6)
      expect(res.hasExplicitFeatured).toBe(true)
      expect(res.items.map(i => i.id)).toEqual([2, 3])
    })

    test('selectFeaturedAnnouncements falls back to active items when none is explicitly featured', () => {
      const sample = [
        { id: 10, title: 'Aviso 1', category: 'urgent', isActive: true, currentlyActive: true, isFeatured: false },
        { id: 11, title: 'Aviso 2', category: 'info', isActive: true, currentlyActive: true, isFeatured: false },
        { id: 12, title: 'Inativo', category: 'info', isActive: true, currentlyActive: false, isFeatured: false }
      ]
      const res = selectFeaturedAnnouncements(sample, 2)
      expect(res.hasExplicitFeatured).toBe(false)
      expect(res.items.map(i => i.id)).toEqual([10, 11])
    })

    test('truncateAnnouncementExcerpt truncates cleanly on word boundary', () => {
      const longText = 'Comunicado importante sobre o novo sistema de atendimento aos servidores do Detran-MG em todas as regionais.'
      const excerpt = truncateAnnouncementExcerpt(longText, 50)
      expect(excerpt.endsWith('…')).toBe(true)
      expect(excerpt.length).toBeLessThanOrEqual(50)
      expect(truncateAnnouncementExcerpt('Curto', 50)).toBe('Curto')
    })
  })
})
