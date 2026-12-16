<template lang="pug">
  v-app.detran-app.detran-comunicados-app(:dark='false')

    //- Overlay mobile (fecha sidebar ao clicar fora)
    transition(name='detran-fade')
      .detran-mobile-overlay(
        v-if='mobileSidebarOpen'
        @click='mobileSidebarOpen = false'
        aria-hidden='true'
      )

    //- Layout principal Detran-MG: sidebar glassmorphism + área principal
    .detran-layout

      //- Blobs decorativos da sidebar
      .detran-sidebar-blobs(aria-hidden='true')
        .blob.blob--top
        .blob.blob--mid
        .blob.blob--bottom

      //- Sidebar Institucional Detran-MG
      nav-sidebar(
        v-if='navMode !== "NONE"'
        :items='sidebarDecoded'
        :nav-mode='navMode'
        current-path='comunicados'
        :locale='locale'
        :can-manage-system='canManageSystem'
        :class='{ "is-mobile-open": mobileSidebarOpen }'
        @close-mobile='mobileSidebarOpen = false'
        ref='sidebar'
      )

      //- Área Principal
      .detran-main

        //- Cabeçalho Flutuante Glassmorphism (padrão design_system.html)
        header.detran-header(aria-label='Barra de pesquisa e ações')
          .detran-header__inner

            button.detran-header__hamburger(
              v-if='navMode !== "NONE"'
              @click='mobileSidebarOpen = !mobileSidebarOpen'
              :aria-expanded='mobileSidebarOpen'
              aria-label='Abrir menu de navegação'
              type='button'
            )
              v-icon mdi-menu

            //- Barra de busca glassmorphism da Intranet
            .detran-search(
              role='search'
              :class='{ "is-focused": searchIsFocused, "is-collapsed": searchIsCollapsed }'
              :title='searchIsCollapsed ? "Pesquisar (clique para expandir)" : null'
              @click='onSearchClick'
            )
              v-icon.detran-search__icon(size='18' color='#94a3b8') mdi-magnify
              input.detran-search__input(
                ref='searchInput'
                v-model='search'
                type='search'
                placeholder='O que você precisa encontrar hoje? Busque manuais, rotinas, sistemas...'
                @focus='searchFocus'
                @blur='searchBlur'
                @keyup.enter='searchEnter'
                @keyup.esc='searchClose'
                aria-label='Campo de pesquisa global'
                autocomplete='off'
              )
              v-progress-circular(
                v-if='searchIsLoading'
                indeterminate
                color='#288b4a'
                size='18'
                width='2'
              )
              button.detran-search__clear-btn(
                v-else-if='search && search.length > 0'
                type='button'
                @click.stop='searchClose'
                aria-label='Limpar pesquisa'
              )
                v-icon(size='16' color='#94a3b8') mdi-close-circle
              kbd.detran-search__kbd(
                v-else-if='!searchIsCollapsed'
                aria-hidden='true'
              ) Ctrl+K

            //- Ações do Header
            .detran-header__actions
              a.detran-header__portal-pill(
                :href='`/${locale}/home`'
                title='Voltar ao Portal da Intranet'
              )
                v-icon(size='15' color='#288b4a') mdi-home-outline
                span Portal Intranet

              //- Central de Notificações ("Nossas Atualizações" + Comunicados)
              detran-notifications-menu(
                v-if='isAuthenticated'
                :can-view-authors='canViewAuthors'
                :has-mural-modal='false'
              )

              //- Hub de Aplicações Satélites
              v-menu(
                offset-y
                bottom
                left
                transition='slide-y-transition'
                content-class='detran-apps-popover-menu'
                max-width='340'
              )
                template(v-slot:activator='{ on }')
                  button.detran-header__action-btn(
                    v-on='on'
                    title='Aplicações e Sistemas Satélites'
                    type='button'
                    aria-label='Sistemas Satélites'
                  )
                    v-icon(size='20' color='#288b4a') mdi-apps
                v-card.detran-apps-popover(flat)
                  .detran-apps-popover__header(style='padding: 14px 16px; border-bottom: 1px solid #e2e8f0; background: #f8fafc;')
                    .overline(style='font-size: 10px; font-weight: 700; color: #288b4a;') SISTEMAS INTEGRADOS
                    .font-weight-bold(style='font-size: 14px; color: #1e293b;') Aplicações Satélites (Entra ID)
                  v-list(dense style='padding: 6px 0;')
                    v-list-item(
                      v-for='app in (internalApps && internalApps.length ? internalApps : [{ id: "servicedesk", nome: "Service Desk", icone: "mdi-headset", descricao: "Suporte e Chamados", resolvedSsoUrl: "/apps/servicedesk" }])'
                      :key='app.id'
                      :href='app.isComingSoon ? undefined : (app.resolvedSsoUrl || `/apps/${app.id}`)'
                      :disabled='Boolean(app.isComingSoon)'
                      style='border-radius: 8px; margin: 4px 8px;'
                    )
                      v-list-item-avatar(size='36' :color='app.isComingSoon ? "amber lighten-5" : "green lighten-5"')
                        v-icon(:color='app.isComingSoon ? "amber darken-2" : "primary"' size='20') {{ app.icone || 'mdi-application' }}
                      v-list-item-content
                        v-list-item-title.font-weight-bold(style='font-size: 13px; color: #1e293b;')
                          | {{ app.nome }}
                          span(v-if='app.isComingSoon' style='margin-left: 6px; font-size: 10px; font-weight: 700; color: #b45309; background: #fef3c7; padding: 1px 6px; border-radius: 999px;') Em breve
                        v-list-item-subtitle(style='font-size: 11px; color: #64748b;') {{ app.isComingSoon ? 'Em desenvolvimento • Acesso bloqueado' : (app.descricao || 'Single Sign-On') }}
                      v-list-item-action
                        v-icon(size='16' color='#94a3b8') {{ app.isComingSoon ? 'mdi-lock-outline' : 'mdi-chevron-right' }}
                  v-divider
                  .pa-2.text-center
                    v-btn(text x-small color='primary' href='/apps') Abrir Hub de Aplicações

              //- Avatar do Usuário com Dropdown Estilizado
              v-menu(
                v-if='isAuthenticated'
                offset-y
                bottom
                left
                transition='slide-y-transition'
                content-class='detran-user-dropdown-menu'
                min-width='300'
                max-width='330'
                :close-on-content-click='true'
              )
                template(v-slot:activator='{ on }')
                  button.detran-header__avatar-btn(
                    v-on='on'
                    :title='userName'
                    aria-label='Abrir menu do usuário'
                    type='button'
                  )
                    img.detran-header__user-avatar(
                      v-if='hasUserAvatar'
                      :src='userAvatar'
                      :alt='userName'
                      @error='avatarFailed = true'
                      loading='lazy'
                    )
                    .detran-header__user-initials(v-else) {{ userInitials }}

                v-card.detran-user-dropdown(flat)
                  .detran-user-dropdown__header
                    .detran-user-dropdown__avatar-wrap
                      img.detran-user-dropdown__avatar(
                        v-if='hasUserAvatar'
                        :src='userAvatar'
                        :alt='userName'
                      )
                      .detran-user-dropdown__avatar-initials(v-else) {{ userInitials }}
                    .detran-user-dropdown__info
                      h3.detran-user-dropdown__name {{ userName }}
                      p.detran-user-dropdown__email {{ userEmail }}

                  .detran-user-dropdown__body
                    a.detran-user-dropdown__item(href='/p')
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-account-circle-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Meu Perfil
                        span.detran-user-dropdown__item-desc Informações e preferências
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    a.detran-user-dropdown__item(href='/w')
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-clipboard-check-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Governança &amp; Revisões
                        span.detran-user-dropdown__item-desc Rascunhos e aprovações
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    a.detran-user-dropdown__item(href='/comunicados')
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-bullhorn-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Comunicados Internos
                        span.detran-user-dropdown__item-desc Avisos, alertas e enquetes
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    a.detran-user-dropdown__item(v-if='canManageSystem', href='/a')
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-cog-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Configurações
                        span.detran-user-dropdown__item-desc Administração e ajustes do sistema
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    hr.detran-user-dropdown__divider

                    button.detran-user-dropdown__item.detran-user-dropdown__item--logout(
                      type='button'
                      @click='doLogout'
                    )
                      .detran-user-dropdown__item-icon.detran-user-dropdown__item-icon--danger
                        v-icon(size='18' color='#ef4444') mdi-logout
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Sair
                        span.detran-user-dropdown__item-desc Encerrar sessão com segurança
                      v-icon(size='16' color='#ef4444') mdi-chevron-right

        search-results

        //- Conteúdo Principal Scrollável
        .detran-content(ref='scrollContainer', @scroll='onContentScroll')
          .detran-content__inner

            //- Faixa Vermelha de Comunicado Extremamente Urgente (conforme protótipo)
            urgent-banner(
              ref='urgentBanner'
              :show-acknowledged='true'
              @open='scrollToAnnouncement'
            )

            //- Cabeçalho da Página (padrão design_system.html)
            .detran-com-page-header
              div
                nav.detran-com-breadcrumb(aria-label='Trilha de navegação')
                  a.detran-com-breadcrumb__home(:href='`/${locale}/home`', title='Início')
                    v-icon(size='14' color='#64748b') mdi-home
                  span.detran-com-breadcrumb__sep /
                  span.detran-com-breadcrumb__current Mural de Comunicados
                .d-flex.align-center.flex-wrap(style='gap: 10px;')
                  h1.detran-com-page-title Mural de Comunicados
                  span.detran-com-header-badge(:class='pendingAckCount > 0 ? "is-pending" : "is-read"')
                    | {{ pendingAckCount > 0 ? (pendingAckCount + (pendingAckCount === 1 ? ' ciência pendente' : ' ciências pendentes')) : '✓ Tudo lido' }}
              button.detran-com-primary-btn(
                v-if='canPublish'
                type='button'
                @click='openCreateDialog'
              )
                v-icon(size='18' color='#ffffff') mdi-plus-circle-outline
                span Novo Comunicado

            //- Grade Principal em 2 Colunas (Feed + Aside Sticky como no design_system.html)
            .detran-com-grid

              //- Coluna Principal: Filtros enxutos + Cards do protótipo
              .detran-com-feed-col

                //- Barra de Filtros e Busca Local
                .detran-com-filter-card
                  .detran-com-filter-pills
                    button.detran-com-pill(
                      v-for='cat in filterOptions'
                      :key='cat.value'
                      type='button'
                      :class='pillClass(cat)'
                      @click='selectedFilter = cat.value'
                    )
                      span.detran-com-pill__dot(v-if='cat.dot', :style='{ backgroundColor: selectedFilter === cat.value ? "#ffffff" : cat.dot }')
                      span {{ cat.label }}
                      span.detran-com-pill__count {{ filterCount(cat.value) }}

                  .detran-com-filter-right
                    .detran-com-local-search
                      v-icon(size='16' color='#94a3b8') mdi-magnify
                      input.detran-com-local-search__input(
                        v-model='searchQuery'
                        type='search'
                        placeholder='Filtrar por título, texto ou emissor...'
                        aria-label='Filtrar comunicados'
                      )
                      button.detran-com-local-search__clear(
                        v-if='searchQuery'
                        type='button'
                        @click='searchQuery = ""'
                        aria-label='Limpar filtro'
                      )
                        v-icon(size='14' color='#94a3b8') mdi-close

                    label.detran-com-archive-toggle(v-if='canPublish')
                      input(type='checkbox', v-model='showArchived')
                      span Mostrar arquivados

                v-progress-linear(v-if='loading', indeterminate, color='#33a65b', rounded, height='3', class='mb-4')

                .detran-com-error(v-if='errorMsg')
                  v-icon(size='18' color='#ef4444') mdi-alert-circle-outline
                  span {{ errorMsg }}

                //- Estado Vazio
                .detran-com-empty(v-if='!loading && filteredAnnouncements.length === 0')
                  .detran-com-empty__icon
                    v-icon(size='28' color='#33a65b') mdi-bullhorn-variant-outline
                  h3.detran-com-empty__title Nenhum comunicado encontrado
                  p.detran-com-empty__desc Não há comunicados correspondentes aos filtros selecionados no momento.
                  button.detran-com-primary-btn.mt-4(
                    v-if='canPublish'
                    type='button'
                    @click='openCreateDialog'
                  )
                    v-icon(size='16' color='#ffffff') mdi-plus
                    span Publicar Comunicado

                //- Lista de Comunicados (reutilizando o mesmo AnnouncementCard do Modal)
                .detran-com-list(v-else)
                  announcement-card(
                    v-for='item in filteredAnnouncements'
                    :key='item.id'
                    :item='item'
                    :can-publish='canPublish'
                    :highlighted='highlightedId === item.id'
                    @ack='acknowledge'
                    @react='toggleReaction'
                    @vote='votePoll'
                    @edit='openEditDialog'
                    @engagement='openEngagementDialog'
                    @archive='archiveItem'
                    @reactivate='reactivateItem'
                  )

              //- Aside Direito Sticky (padrão design_system.html)
              aside.detran-com-aside
                .detran-com-aside-card
                  h4.detran-com-aside-card__heading Resumo do Mural
                  .detran-com-stats
                    .detran-com-stat
                      span.detran-com-stat__label Ativos agora
                      span.detran-com-stat__value.is-green {{ stats.active }}
                    .detran-com-stat
                      span.detran-com-stat__label Pendentes de ciência
                      span.detran-com-stat__value(:class='{ "is-danger": pendingAckCount > 0 }') {{ pendingAckCount }}
                    .detran-com-stat
                      span.detran-com-stat__label Recorrentes ativos
                      span.detran-com-stat__value {{ stats.recurring }}

                  hr.detran-com-aside-divider

                  h4.detran-com-aside-card__heading Filtros Rápidos
                  ul.detran-com-cat-nav
                    li(v-for='cat in filterOptions', :key='"nav-" + cat.value')
                      button.detran-com-cat-nav__btn(
                        type='button'
                        :class='{ "is-active": selectedFilter === cat.value }'
                        @click='selectedFilter = cat.value'
                      )
                        span.detran-com-cat-nav__dot(:style='{ backgroundColor: selectedFilter === cat.value ? (cat.dot || "#33a65b") : "#cbd5e1" }')
                        span.detran-com-cat-nav__label {{ cat.label }}
                        span.detran-com-cat-nav__num {{ filterCount(cat.value) }}

                  .detran-com-publisher-note(v-if='canPublish')
                    .detran-com-publisher-note__title
                      v-icon(size='15' color='#206e3b') mdi-shield-check-outline
                      span Perfil Publicador Ativo
                    p Publicações vão ao ar em 1 passo com suporte a ciência obrigatória, enquetes rápidas, recorrência dinâmica e log de auditoria.

            //- Rodapé Institucional
            nav-footer

    //- Modal Simplificado de Criação / Edição (reutilizado do protótipo)
    announcement-editor-modal(
      v-model='editorOpen'
      :editing-item='editingItem'
      @saved='onEditorSaved'
    )

    //- Modal de Relatório de Engajamento (Perfil Publicador)
    announcement-engagement-modal(
      v-model='engagementOpen'
      :announcement='engagementItem'
    )

    detran-onboarding-modal
    notify
</template>

<script>
import { get, sync } from 'vuex-pathify'
import NavSidebar from '../themes/detran/components/nav-sidebar.vue'
import NavFooter from '../themes/detran/components/nav-footer.vue'
import UrgentBanner from './common/urgent-banner.vue'
import AnnouncementCard from './common/announcement-card.vue'
import AnnouncementEditorModal from './common/announcement-editor-modal.vue'
import AnnouncementEngagementModal from './common/announcement-engagement-modal.vue'
import DetranNotificationsMenu from './common/detran-notifications-menu.vue'
import DetranOnboardingModal from './common/detran-onboarding-modal.vue'
import { stripAnnouncementFormatting } from '../helpers/announcement-content'
import { getUserInitials } from '../helpers/detran-profile'

export default {
  name: 'Comunicados',
  components: {
    NavSidebar,
    NavFooter,
    UrgentBanner,
    AnnouncementCard,
    AnnouncementEditorModal,
    AnnouncementEngagementModal,
    DetranNotificationsMenu,
    DetranOnboardingModal
  },
  props: {
    locale: { type: String, default: 'pt-br' },
    sidebar: { type: String, default: '' },
    navMode: { type: String, default: 'SIDEBAR' },
    canPublish: { type: Boolean, default: false }
  },
  data () {
    return {
      mobileSidebarOpen: false,
      avatarFailed: false,
      internalApps: [],
      searchIsCollapsed: false,
      loading: false,
      errorMsg: '',
      announcements: [],
      pendingAckCount: 0,
      selectedFilter: 'all',
      searchQuery: '',
      showArchived: false,
      highlightedId: null,
      editorOpen: false,
      editingItem: null,
      engagementOpen: false,
      engagementItem: null,
      filterOptions: [
        { value: 'all', label: 'Todos', dot: '#33a65b' },
        { value: 'critico', label: 'Extremamente Urgente', dot: '#ef4444' },
        { value: 'urgente', label: 'Exigem Ciência', dot: '#f59e0b' },
        { value: 'eventos', label: 'Enquetes & RH', dot: '#33a65b' },
        { value: 'ti', label: 'TI & Sistemas', dot: '#3b82f6' }
      ]
    }
  },
  computed: {
    userId: get('user/id'),
    isAuthenticated: get('user/authenticated'),
    rawUserName: get('user/name'),
    rawUserEmail: get('user/email'),
    rawJobTitle: get('user/jobTitle'),
    rawPictureUrl: get('user/pictureUrl'),
    userPermissions: get('user/permissions'),
    search: sync('site/search'),
    searchIsFocused: sync('site/searchIsFocused'),
    searchIsLoading: sync('site/searchIsLoading'),

    userName () {
      if (this.rawUserName && this.rawUserName.trim().length > 0 && this.rawUserName !== 'Guest') {
        return this.rawUserName
      }
      return 'Servidor Detran-MG'
    },
    userEmail () {
      if (this.rawJobTitle && this.rawJobTitle.trim().length > 0) {
        return this.rawJobTitle
      }
      if (this.rawUserEmail && this.rawUserEmail.trim().length > 0 && !this.rawUserEmail.includes('guest')) {
        return this.rawUserEmail
      }
      return 'Intranet Corporativa'
    },
    userInitials () {
      return getUserInitials(this.userName, 'S')
    },
    hasUserAvatar () {
      if (this.avatarFailed) return false
      return !!(this.rawPictureUrl && this.rawPictureUrl.length > 1 && !this.rawPictureUrl.includes('pravatar.cc'))
    },
    userAvatar () {
      if (this.rawPictureUrl && this.rawPictureUrl.length > 1 && !this.rawPictureUrl.includes('pravatar.cc')) {
        return (this.rawPictureUrl === 'internal') ? `/_userav/${this.userId}` : this.rawPictureUrl
      }
      return ''
    },
    canManageSystem () {
      const perms = Array.isArray(this.userPermissions) ? this.userPermissions : []
      return Number(this.userId) === 1 || perms.includes('manage:system')
    },
    canViewAuthors () {
      if (Number(this.userId) === 1) return true
      const perms = Array.isArray(this.userPermissions) ? this.userPermissions : []
      return ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'].some(p => perms.includes(p))
    },
    sidebarDecoded () {
      if (!this.sidebar) return []
      try {
        return JSON.parse(Buffer.from(this.sidebar, 'base64').toString('utf8'))
      } catch (e) {
        try {
          return JSON.parse(decodeURIComponent(escape(atob(this.sidebar))))
        } catch (err) {
          return []
        }
      }
    },
    baseVisibleAnnouncements () {
      if (!this.canPublish || this.showArchived) {
        return this.announcements
      }
      return this.announcements.filter(item => item.isActive)
    },
    filteredAnnouncements () {
      const q = (this.searchQuery || '').trim().toLowerCase()
      return this.baseVisibleAnnouncements.filter(item => {
        if (!this.matchesFilter(item, this.selectedFilter)) return false
        if (q) {
          const cleanBody = stripAnnouncementFormatting(item.content)
          const hay = `${item.title} ${cleanBody} ${item.senderLabel} ${item.senderRole || ''}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
    },
    stats () {
      const activeList = this.announcements.filter(a => a.isActive && a.currentlyActive)
      const recurring = this.announcements.filter(a => a.isActive && a.recurrenceType && a.recurrenceType !== 'none').length
      return {
        active: activeList.length,
        recurring
      }
    }
  },
  mounted () {
    this.fetchInternalApps()
    this.loadAnnouncements().then(() => {
      this.handleDeepLink()
    })
    this.$root.$on('scroll-to-announcement', this.handleScrollToAnnouncementEvent)
    if (this.canPublish && window.location.search.includes('new=1')) {
      this.openCreateDialog()
    }
  },
  beforeDestroy () {
    this.$root.$off('scroll-to-announcement', this.handleScrollToAnnouncementEvent)
  },
  methods: {
    matchesFilter (item, filterVal) {
      if (filterVal === 'all') return true
      if (filterVal === 'critico') return item.category === 'urgent_max'
      if (filterVal === 'urgente') return Boolean(item.requireAck)
      if (filterVal === 'eventos') return item.category === 'event' || item.category === 'rh' || Boolean(item.poll)
      if (filterVal === 'ti') return item.category === 'ti'
      return true
    },
    filterCount (filterVal) {
      return this.baseVisibleAnnouncements.filter(item => this.matchesFilter(item, filterVal)).length
    },
    pillClass (cat) {
      if (this.selectedFilter === cat.value) {
        return cat.value === 'critico' ? 'is-active-critical' : 'is-active'
      }
      return cat.value === 'critico' ? 'is-critical-idle' : ''
    },
    fetchInternalApps () {
      fetch('/api/detran/apps')
        .then(r => r.json())
        .then(data => {
          if (data && Array.isArray(data.apps)) {
            this.internalApps = data.apps
          }
        })
        .catch(() => {})
    },
    onContentScroll () {
      const el = this.$refs.scrollContainer
      if (!el) return
      this.searchIsCollapsed = el.scrollTop > 40 && !this.searchIsFocused && !(this.search && this.search.length)
    },
    onSearchClick () {
      if (this.searchIsCollapsed) {
        this.searchIsCollapsed = false
        this.$nextTick(() => {
          if (this.$refs.searchInput) this.$refs.searchInput.focus()
        })
      }
    },
    searchFocus () {
      this.searchIsFocused = true
      this.searchIsCollapsed = false
    },
    searchBlur () {
      this.searchIsFocused = false
    },
    /* eslint-disable vue/custom-event-name-casing */
    searchEnter () {
      this.$root.$emit('searchEnter')
    },
    searchClose () {
      this.search = ''
      this.searchIsFocused = false
      this.$root.$emit('searchClose')
    },
    /* eslint-enable vue/custom-event-name-casing */
    doLogout () {
      if (this.$refs.sidebar && typeof this.$refs.sidebar.doLogout === 'function') {
        this.$refs.sidebar.doLogout()
        return
      }
      window.location.assign('/logout')
    },
    handleDeepLink () {
      const hash = window.location.hash || ''
      const match = /^#comunicado-(\d+)$/.exec(hash)
      if (!match) return
      this.scrollToAnnouncement({ id: Number(match[1]) })
    },
    handleScrollToAnnouncementEvent (id) {
      this.scrollToAnnouncement({ id: Number(id) })
    },
    scrollToAnnouncement (item) {
      if (!item || !item.id) return
      this.selectedFilter = 'all'
      this.highlightedId = item.id
      this.$nextTick(() => {
        const el = document.getElementById(`comunicado-${item.id}`)
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      })
    },
    async loadAnnouncements () {
      this.loading = true
      this.errorMsg = ''
      try {
        const suffix = this.canPublish ? '?includeInactive=1' : ''
        const resp = await fetch(`/api/detran/announcements${suffix}`, {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        const data = await resp.json()
        if (resp.ok && data.ok) {
          this.announcements = data.announcements || []
          this.pendingAckCount = Number(data.pendingAckCount || 0)
          this.$root.$emit('announcements-updated', data)
        } else {
          this.errorMsg = data.error || 'Falha ao carregar comunicados.'
        }
      } catch (err) {
        this.errorMsg = 'Erro de conexão ao carregar comunicados.'
      } finally {
        this.loading = false
      }
    },
    openCreateDialog () {
      this.editingItem = null
      this.editorOpen = true
    },
    openEditDialog (item) {
      this.editingItem = item
      this.editorOpen = true
    },
    openEngagementDialog (item) {
      this.engagementItem = item
      this.engagementOpen = true
    },
    async onEditorSaved () {
      this.selectedFilter = 'all'
      await this.loadAnnouncements()
    },
    async acknowledge (item) {
      try {
        const resp = await fetch(`/api/detran/announcements/${item.id}/ack`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({})
        })
        if (resp.ok) await this.loadAnnouncements()
      } catch (err) {
        this.errorMsg = 'Não foi possível registrar ciência.'
      }
    },
    async toggleReaction ({ id, emoji }) {
      try {
        const resp = await fetch(`/api/detran/announcements/${id}/react`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ emoji })
        })
        const data = await resp.json()
        if (resp.ok && data.ok) {
          const target = this.announcements.find(a => a.id === id)
          if (target) {
            target.reactions = data.reactions
            target.userReactions = data.userReactions
          }
        }
      } catch (err) {}
    },
    async votePoll ({ id, optionId }) {
      try {
        const resp = await fetch(`/api/detran/announcements/${id}/vote`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ optionId })
        })
        const data = await resp.json()
        if (resp.ok && data.ok) {
          const target = this.announcements.find(a => a.id === id)
          if (target) {
            target.poll = data.poll
          }
        }
      } catch (err) {}
    },
    async archiveItem (item) {
      try {
        const resp = await fetch(`/api/detran/announcements/${item.id}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (resp.ok) await this.loadAnnouncements()
      } catch (err) {
        this.errorMsg = 'Não foi possível arquivar o comunicado.'
      }
    },
    async reactivateItem (item) {
      try {
        const resp = await fetch(`/api/detran/announcements/${item.id}`, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            title: item.title,
            content: item.content,
            category: item.category,
            senderLabel: item.senderLabel,
            senderRole: item.senderRole,
            requireAck: item.requireAck,
            pollOptions: item.poll ? item.poll.options : [],
            isActive: true,
            startsAt: item.startsAt,
            endsAt: item.endsAt,
            recurrenceType: item.recurrenceType,
            recurrenceConfig: item.recurrenceConfig
          })
        })
        if (resp.ok) await this.loadAnnouncements()
      } catch (err) {
        this.errorMsg = 'Não foi possível reativar o comunicado.'
      }
    }
  }
}
</script>

<style lang="scss">
@import '../themes/detran/scss/variables';

.detran-comunicados-app {
  &.v-application {
    background: $detran-900 !important;
    font-family: $font-family-base !important;

    .v-application--wrap {
      min-height: 100vh;
      display: block;
    }
  }

  .detran-mobile-overlay {
    position: fixed;
    inset: 0;
    background: rgba(15, 23, 42, 0.55);
    backdrop-filter: blur(4px);
    z-index: 35;
  }

  .detran-layout {
    display: flex;
    height: 100vh;
    height: 100dvh;
    max-height: 100vh;
    max-height: 100dvh;
    overflow: hidden;
    position: relative;
  }

  .detran-sidebar-blobs {
    position: absolute;
    top: 0;
    bottom: 0;
    left: 0;
    width: 320px;
    z-index: 0;
    overflow: hidden;
    pointer-events: none;

    .blob {
      position: absolute;
      border-radius: 50%;
      mix-blend-mode: screen;
      filter: blur(50px);

      &--top {
        width: 288px;
        height: 288px;
        background: rgba($detran-400, 0.40);
        top: -80px;
        left: -80px;
        opacity: 0.8;
      }

      &--mid {
        width: 256px;
        height: 256px;
        background: rgba($detran-300, 0.25);
        top: 50%;
        left: -40px;
        transform: translateY(-50%);
        opacity: 0.6;
        filter: blur(40px);
      }

      &--bottom {
        width: 320px;
        height: 320px;
        background: rgba($detran-500, 0.40);
        bottom: -80px;
        left: -80px;
        opacity: 0.8;
      }
    }
  }

  .detran-main {
    flex: 1;
    display: flex;
    flex-direction: column;
    position: relative;
    min-width: 0;
    height: 100vh;
    background: $color-surface;
    z-index: 20;
    border-top-left-radius: 1.25rem;
    border-bottom-left-radius: 1.25rem;
    box-shadow: -14px 0 36px rgba(0, 0, 0, 0.25), -4px 0 10px rgba(0, 0, 0, 0.12);
    overflow: hidden;

    @include mobile {
      border-top-left-radius: 0 !important;
      border-bottom-left-radius: 0 !important;
      box-shadow: none !important;
    }
  }

  .detran-header {
    position: absolute;
    top: 24px;
    left: 0;
    right: 0;
    z-index: 45;
    pointer-events: none;
    padding: 0 2rem;

    @include medium-screens {
      padding: 0 1.25rem;
      top: 16px;
    }

    @include mobile {
      top: 0;
      padding: 0.625rem 0.875rem;
      background: rgba(248, 250, 252, 0.94);
      backdrop-filter: blur(16px);
      border-bottom: 1px solid rgba(226, 232, 240, 0.9);
      pointer-events: auto;
    }

    &__inner {
      width: 100%;
      max-width: 1280px;
      margin: 0 auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 1rem;
      pointer-events: auto;
    }

    &__hamburger {
      display: none;
      width: 40px;
      height: 40px;
      border-radius: 0.625rem;
      background: #ffffff;
      border: 1px solid $slate-200;
      align-items: center;
      justify-content: center;
      cursor: pointer;

      @include mobile {
        display: flex;
      }
    }

    &__actions {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-shrink: 0;
    }

    &__action-btn {
      @include glass-panel;
      width: 42px;
      height: 42px;
      border-radius: $radius-lg;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: $shadow-float;
      border: 1px solid rgba(226, 232, 240, 0.85);
      cursor: pointer;
      transition: $transition-base;

      &:hover {
        background: rgba(255, 255, 255, 0.98);
        transform: translateY(-1px);
      }
    }

    &__portal-pill {
      @include glass-panel;
      padding: 0.55rem 1rem;
      border-radius: $radius-lg;
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.8125rem;
      font-weight: 600;
      color: $detran-700 !important;
      text-decoration: none !important;
      box-shadow: $shadow-float;
      border: 1px solid rgba(226, 232, 240, 0.85);
      transition: $transition-base;

      &:hover {
        background: $detran-50;
        border-color: $detran-200;
        color: $detran-800 !important;
      }

      @include mobile {
        display: none;
      }
    }

    &__avatar-btn {
      @include glass-panel;
      width: 42px;
      height: 42px;
      padding: 3px;
      border-radius: $radius-full !important;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      box-shadow: $shadow-float;
      border: 1px solid rgba(226, 232, 240, 0.9);
      cursor: pointer;
      transition: all 0.2s ease;

      &:hover {
        border-color: $detran-400;
        transform: translateY(-1px);
      }
    }

    &__user-avatar {
      width: 100%;
      height: 100%;
      border-radius: $radius-full;
      object-fit: cover;
    }

    &__user-initials {
      width: 100%;
      height: 100%;
      border-radius: $radius-full;
      background: linear-gradient(135deg, $detran-500, $detran-700);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 0.8125rem;
      font-weight: 700;
      color: #ffffff;
    }
  }

  .detran-search {
    @include glass-panel;
    flex: 1;
    max-width: 672px;
    min-width: 0;
    border-radius: 1rem;
    box-shadow: $shadow-float;
    display: flex;
    align-items: center;
    height: 46px;
    padding: 0 1rem;
    border: 1px solid rgba(226, 232, 240, 0.8);
    transition: all 0.25s ease;

    &.is-focused {
      background: #ffffff;
      border-color: $detran-500;
      box-shadow: 0 0 0 3px rgba($detran-500, 0.16), $shadow-float;
    }

    &.is-collapsed {
      margin-left: auto;
      max-width: 46px;
      width: 46px;
      padding: 0;
      justify-content: center;
      cursor: pointer;

      .detran-search__input,
      .detran-search__clear-btn,
      .detran-search__kbd {
        display: none;
      }
    }

    &__icon {
      margin-right: 0.65rem;
      flex-shrink: 0;
    }

    &__input {
      flex: 1;
      min-width: 0;
      background: transparent;
      border: none;
      outline: none;
      font-family: $font-family-base;
      font-size: 0.875rem;
      font-weight: 500;
      color: $slate-700;

      &::placeholder {
        color: $slate-400;
      }
    }

    &__kbd {
      flex-shrink: 0;
      margin-left: 8px;
      padding: 2px 7px;
      border-radius: 6px;
      background: $slate-100;
      border: 1px solid $slate-200;
      color: $slate-400;
      font-family: $font-family-base;
      font-size: 0.625rem;
      font-weight: 600;
      line-height: 1.5;

      @include mobile {
        display: none;
      }
    }

    &__clear-btn {
      background: transparent;
      border: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }
  }

  .detran-content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    padding-top: $header-height + 24px;
    padding-bottom: 2.5rem;
    padding-left: 2rem;
    padding-right: 2rem;
    scroll-behavior: smooth;

    @include medium-screens {
      padding-left: 1.25rem;
      padding-right: 1.25rem;
    }

    @include mobile {
      padding-top: 72px;
      padding-left: 0.875rem;
      padding-right: 0.875rem;
    }

    &__inner {
      width: 100%;
      max-width: 1280px;
      margin: 0 auto;
      display: flex;
      flex-direction: column;
    }
  }
}

/* Cabeçalho da Página */
.detran-com-page-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.5rem;
}

.detran-com-breadcrumb {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8125rem;
  color: $slate-500;
  margin-bottom: 0.35rem;

  &__home {
    display: inline-flex;
    align-items: center;
  }

  &__sep {
    color: $slate-300;
  }

  &__current {
    font-weight: 500;
    color: $slate-800;
  }
}

.detran-com-page-title {
  margin: 0;
  font-size: 1.875rem;
  font-weight: 700;
  color: $slate-800;
  letter-spacing: -0.025em;
  line-height: 1.2;
}

.detran-com-header-badge {
  padding: 2px 9px;
  border-radius: $radius-sm;
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;

  &.is-pending {
    background: #fef2f2;
    color: #b91c1c;
    border: 1px solid #fecaca;
  }
  &.is-read {
    background: $detran-50;
    color: $detran-700;
    border: 1px solid $detran-200;
  }
}

.detran-com-primary-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.55rem 1.05rem;
  border-radius: $radius-md;
  background: $detran-600;
  color: #ffffff;
  border: none;
  font-family: $font-family-base;
  font-size: 0.875rem;
  font-weight: 500;
  cursor: pointer;
  box-shadow: $shadow-soft;
  transition: all 0.2s ease;

  &:hover:not(:disabled) {
    background: $detran-700;
    box-shadow: $shadow-float;
    transform: translateY(-1px);
  }
}

/* Grade em 2 Colunas (alinhada ao gap 2.5rem de design_system.html) */
.detran-com-grid {
  display: flex;
  align-items: flex-start;
  gap: 2.5rem;

  @media (max-width: 1024px) {
    flex-direction: column;
    gap: 1.5rem;
  }
}

.detran-com-feed-col {
  flex: 1;
  min-width: 0;
  width: 100%;
}

.detran-com-aside {
  width: 320px;
  flex-shrink: 0;

  @media (max-width: 1024px) {
    width: 100%;
  }
}

/* Barra de Filtros */
.detran-com-filter-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.875rem;
  padding: 1rem 1.25rem;
  margin-bottom: 1.5rem;
  background: $color-white;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  border: 1px solid rgba(0, 0, 0, 0.05);
}

.detran-com-filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.detran-com-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0.4rem 0.75rem;
  border-radius: $radius-md;
  background: $slate-100;
  color: $slate-600;
  border: none;
  font-family: $font-family-base;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover {
    background: $slate-200;
    color: $slate-800;
  }

  &.is-critical-idle {
    background: #fef2f2;
    color: #b91c1c;
    &:hover {
      background: #fee2e2;
    }
  }

  &.is-active {
    background: $detran-600;
    color: #ffffff;
    box-shadow: $shadow-soft;

    .detran-com-pill__count {
      background: rgba(255, 255, 255, 0.22);
      color: #ffffff;
    }
  }

  &.is-active-critical {
    background: #ef4444;
    color: #ffffff;
    box-shadow: $shadow-soft;

    .detran-com-pill__count {
      background: rgba(255, 255, 255, 0.22);
      color: #ffffff;
    }
  }

  &__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  &__count {
    padding: 1px 6px;
    border-radius: $radius-full;
    background: rgba(15, 23, 42, 0.08);
    font-size: 10px;
    font-weight: 700;
  }
}

.detran-com-filter-right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem;
  flex: 1 1 200px;
  justify-content: flex-end;
}

.detran-com-local-search {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0.4rem 0.75rem;
  border-radius: $radius-md;
  background: $slate-50;
  border: 1px solid $slate-200;
  min-width: 200px;
  flex: 0 1 250px;

  &:focus-within {
    background: #ffffff;
    border-color: $detran-500;
    box-shadow: 0 0 0 2px rgba($detran-500, 0.14);
  }

  &__input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    font-size: 0.8125rem;
    color: $slate-700;
  }

  &__clear {
    background: transparent;
    border: none;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
  }
}

.detran-com-archive-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 600;
  color: $slate-600;
  cursor: pointer;

  input {
    accent-color: $detran-500;
  }
}

.detran-com-error {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0.875rem 1rem;
  margin-bottom: 1rem;
  border-radius: $radius-lg;
  background: #fef2f2;
  border-left: 4px solid #ef4444;
  color: #b91c1c;
  font-size: 0.875rem;
  font-weight: 500;
}

.detran-com-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 3rem 2rem;
  background: $color-white;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  border: 1px dashed $slate-300;

  &__icon {
    width: 56px;
    height: 56px;
    border-radius: $radius-xl;
    background: $detran-50;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 1rem;
  }

  &__title {
    margin: 0 0 0.35rem;
    font-size: 1.0625rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__desc {
    margin: 0;
    font-size: 0.8125rem;
    color: $slate-500;
  }
}

.detran-com-list {
  display: flex;
  flex-direction: column;
  gap: 1.125rem;
}

/* Aside Sticky (fiel ao card de Índice do design_system.html) */
.detran-com-aside-card {
  position: sticky;
  top: 24px;
  background: $color-white;
  border-radius: $radius-xl;
  padding: 1.5rem;
  box-shadow: $shadow-soft;
  border: 1px solid rgba(0, 0, 0, 0.05);

  &__heading {
    margin: 0 0 0.875rem;
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: $slate-400;
  }
}

.detran-com-stats {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.detran-com-stat {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.8125rem;

  &__label {
    color: $slate-600;
    font-weight: 500;
  }

  &__value {
    font-weight: 700;
    color: $slate-800;
    background: $slate-100;
    padding: 2px 9px;
    border-radius: $radius-full;
    font-size: 0.75rem;

    &.is-green {
      background: $detran-50;
      color: $detran-700;
    }

    &.is-danger {
      background: #fef2f2;
      color: #b91c1c;
    }
  }
}

.detran-com-aside-divider {
  border: none;
  border-top: 1px solid $slate-100;
  margin: 1.25rem 0;
}

.detran-com-cat-nav {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;

  &__btn {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0.45rem 0.6rem;
    border-radius: $radius-md;
    background: transparent;
    border: none;
    font-family: $font-family-base;
    font-size: 0.875rem;
    color: $slate-500;
    cursor: pointer;
    transition: all 0.2s ease;

    &:hover {
      color: $slate-800;
      background: $slate-50;
      transform: translateX(4px);
    }

    &.is-active {
      color: $detran-700;
      font-weight: 600;
      background: $detran-50;

      .detran-com-cat-nav__dot {
        transform: scale(1.25);
        box-shadow: 0 0 8px rgba($detran-500, 0.5);
      }
    }
  }

  &__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
    transition: all 0.2s ease;
  }

  &__label {
    flex: 1;
    text-align: left;
  }

  &__num {
    font-size: 0.75rem;
    color: $slate-400;
    font-weight: 600;
  }
}

.detran-com-publisher-note {
  margin-top: 1.25rem;
  padding: 0.875rem 1rem;
  border-radius: $radius-lg;
  background: $detran-50;
  border-left: 4px solid $detran-500;

  &__title {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.75rem;
    font-weight: 700;
    color: $detran-700;
    margin-bottom: 4px;
  }

  p {
    margin: 0;
    font-size: 0.75rem;
    color: $slate-600;
    line-height: 1.45;
  }
}

/* Dropdown de usuário reutilizado */
.detran-user-dropdown-menu {
  border-radius: 1rem !important;
  box-shadow: 0 18px 40px -10px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.08) !important;
  border: 1px solid rgba(226, 232, 240, 0.9);
  overflow: hidden !important;
  margin-top: 8px;
}

.detran-user-dropdown {
  background: #ffffff !important;
  border-radius: 1rem !important;
  overflow: hidden;
  font-family: $font-family-base;

  &__header {
    background: linear-gradient(135deg, $detran-600 0%, $detran-800 100%);
    padding: 1rem 1.125rem;
    display: flex;
    align-items: center;
    gap: 0.875rem;
  }

  &__avatar-wrap {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.3);
    overflow: hidden;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.14);
  }

  &__avatar {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__avatar-initials {
    font-size: 1rem;
    font-weight: 700;
    color: #ffffff;
  }

  &__info {
    flex: 1;
    min-width: 0;
  }

  &__name {
    font-size: 0.9375rem;
    font-weight: 700;
    color: #ffffff;
    margin: 0;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__email {
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.8);
    margin: 0.2rem 0 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__body {
    padding: 0.625rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  &__divider {
    border: none;
    border-top: 1px solid $slate-200;
    margin: 0.25rem 0.375rem;
  }

  &__item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.625rem 0.75rem;
    border-radius: 0.625rem;
    text-decoration: none !important;
    background: transparent;
    border: 1px solid transparent;
    transition: all 0.18s ease;
    cursor: pointer;
    text-align: left;
    width: 100%;

    &:hover {
      background: $slate-50;
      border-color: $slate-200;
    }

    &--logout:hover {
      background: #fef2f2;
      border-color: #fecaca;
    }
  }

  &__item-icon {
    width: 34px;
    height: 34px;
    border-radius: 0.5rem;
    background: rgba($detran-500, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &--danger {
      background: #fee2e2;
    }
  }

  &__item-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__item-title {
    font-size: 0.8125rem;
    font-weight: 600;
    color: $slate-800;
    line-height: 1.2;
  }

  &__item-desc {
    font-size: 0.6875rem;
    color: $slate-500;
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}
</style>
