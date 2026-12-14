<template lang='pug'>
  v-app-bar.nav-header(dark, app, :clipped-left='!$vuetify.rtl', :clipped-right='$vuetify.rtl', fixed, flat, :extended='searchIsShown && $vuetify.breakpoint.smAndDown')
    v-toolbar(color='primary', flat, slot='extension', v-if='searchIsShown && $vuetify.breakpoint.smAndDown')
      v-text-field(
        ref='searchFieldMobile'
        v-model='search'
        clearable
        background-color='primary'
        color='white'
        :label='$t(`common:header.search`)'
        single-line
        solo
        flat
        hide-details
        prepend-inner-icon='mdi-magnify'
        :loading='searchIsLoading'
        @keyup.enter='searchEnter'
        autocomplete='off'
      )
    v-layout(row)
      v-flex(xs5, md4)
        v-toolbar.nav-header-inner(color='transparent', dark, flat, :class='$vuetify.rtl ? `pr-3` : `pl-3`')
          template(v-if='effectiveMode === "admin"')
            .d-flex.align-center.cursor-pointer(@click='goHome')
              .admin-header-car-icon.mr-3
                v-icon(color='white', size='20') mdi-car-estate
              .admin-header-brand
                span.font-weight-bold.white--text(style='font-size: 1.125rem; letter-spacing: -0.01em;') Detran
                span.font-weight-light.white--text(style='font-size: 1.125rem;') MG
                span.caption.ml-2.white--text(style='opacity: 0.75; font-size: 11px !important; letter-spacing: 0.05em;') • PAINEL ADMINISTRATIVO
          template(v-else)
            v-avatar(tile, size='34', @click='goHome')
              v-img.org-logo(:src='logoUrl')
            v-toolbar-title(:class='{ "mx-3": $vuetify.breakpoint.mdAndUp, "mx-1": $vuetify.breakpoint.smAndDown }')
              span.subheading.font-weight-bold {{ title }}
      v-flex(md4, v-if='$vuetify.breakpoint.mdAndUp')
        v-toolbar.nav-header-inner(color='transparent', dark, flat)
          slot(name='mid')
            v-btn(
              v-if='!searchIsShown && !hideSearch'
              icon
              @click='searchToggle'
              :aria-label='$t(`common:header.search`)'
            )
              v-icon(color='grey') mdi-magnify
            transition(name='navHeaderSearch')
              v-text-field(
                ref='searchField',
                v-if='searchIsShown && $vuetify.breakpoint.mdAndUp',
                v-model='search',
                color='white',
                :label='$t(`common:header.search`)',
                single-line,
                solo
                flat
                rounded
                hide-details,
                prepend-inner-icon='mdi-magnify',
                :loading='searchIsLoading',
                @keyup.enter='searchEnter'
                @keyup.esc='searchClose'
                @focus='searchFocus'
                @blur='searchBlur'
                @keyup.down='searchMove(`down`)'
                @keyup.up='searchMove(`up`)'
                autocomplete='off'
              )
            v-tooltip(bottom)
              template(v-slot:activator='{ on }')
                v-btn.ml-2.mr-0(icon, v-on='on', href='/t', :aria-label='$t(`common:header.browseTags`)')
                  v-icon(color='grey') mdi-tag-multiple
              span {{$t('common:header.browseTags')}}
      v-flex(xs7, md4)
        v-toolbar.nav-header-inner.pr-4(color='transparent', dark, flat)
          v-spacer
          .navHeaderLoading.mr-3
            v-progress-circular(indeterminate, color='primary', :size='22', :width='2' v-show='isLoading')

          slot(name='actions')

          //- (mobile) SEARCH TOGGLE

          v-btn(
            v-if='!hideSearch && $vuetify.breakpoint.smAndDown'
            @click='searchToggle'
            icon
            )
            v-icon(color='grey') mdi-magnify

          //- LANGUAGES

          template(v-if='mode === `view` && locales.length > 0')
            v-menu(offset-y, bottom, transition='slide-y-transition', max-height='320px', min-width='210px', left)
              template(v-slot:activator='{ on: menu, attrs }')
                v-tooltip(bottom)
                  template(v-slot:activator='{ on: tooltip }')
                    v-btn(
                      icon
                      v-bind='attrs'
                      v-on='{ ...menu, ...tooltip }'
                      :class='$vuetify.rtl ? `ml-3` : ``'
                      tile
                      height='64'
                      :aria-label='$t(`common:header.language`)'
                      )
                      v-icon(color='grey') mdi-web
                  span {{$t('common:header.language')}}
              v-list(nav)
                template(v-for='(lc, idx) of locales')
                  v-list-item(@click='changeLocale(lc)')
                    v-list-item-action(style='min-width:auto;'): v-chip(:color='lc.code === locale ? `blue` : `grey`', small, label, dark) {{lc.code.toUpperCase()}}
                    v-list-item-title {{lc.name}}
            v-divider(vertical)

          //- PAGE ACTIONS

          template(v-if='hasAnyPagePermissions && path && mode !== `edit`')
            v-menu(offset-y, bottom, transition='slide-y-transition', left)
              template(v-slot:activator='{ on: menu, attrs }')
                v-tooltip(bottom)
                  template(v-slot:activator='{ on: tooltip }')
                    v-btn(
                      icon
                      v-bind='attrs'
                      v-on='{ ...menu, ...tooltip }'
                      :class='$vuetify.rtl ? `ml-3` : ``'
                      tile
                      height='64'
                      :aria-label='$t(`common:header.pageActions`)'
                      )
                      v-icon(color='grey') mdi-file-document-edit-outline
                  span {{$t('common:header.pageActions')}}
              v-list(nav, :light='!$vuetify.theme.dark', :dark='$vuetify.theme.dark', :class='$vuetify.theme.dark ? `grey darken-4` : ``')
                .overline.pa-4.grey--text {{$t('common:header.currentPage')}}
                v-list-item.pl-4(@click='pageView', v-if='mode !== `view`')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-file-document-outline
                  v-list-item-title.body-2 {{$t('common:header.view')}}
                v-list-item.pl-4(@click='pageEdit', v-if='mode !== `edit` && hasWritePagesPermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-file-document-edit-outline
                  v-list-item-title.body-2 {{$t('common:header.edit')}}
                v-list-item.pl-4(@click='pageHistory', v-if='mode !== `history` && hasReadHistoryPermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-history
                  v-list-item-content
                    v-list-item-title.body-2 {{$t('common:header.history')}}
                v-list-item.pl-4(@click='pageSource', v-if='mode !== `source` && hasReadSourcePermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-code-tags
                  v-list-item-title.body-2 {{$t('common:header.viewSource')}}
                v-list-item.pl-4(@click='pageConvert', v-if='hasWritePagesPermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-lightning-bolt
                  v-list-item-title.body-2 {{$t('common:header.convert')}}
                v-list-item.pl-4(@click='pageDuplicate', v-if='hasWritePagesPermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-content-duplicate
                  v-list-item-title.body-2 {{$t('common:header.duplicate')}}
                v-list-item.pl-4(@click='pageMove', v-if='hasManagePagesPermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='indigo') mdi-content-save-move-outline
                  v-list-item-content
                    v-list-item-title.body-2 {{$t('common:header.move')}}
                v-list-item.pl-4(@click='pageDelete', v-if='hasDeletePagesPermission')
                  v-list-item-avatar(size='24', tile): v-icon(color='red darken-2') mdi-trash-can-outline
                  v-list-item-title.body-2 {{$t('common:header.delete')}}
            v-divider(vertical)

          //- NEW PAGE

          template(v-if='hasNewPagePermission && path && mode !== `edit`')
            v-tooltip(bottom)
              template(v-slot:activator='{ on }')
                v-btn(icon, tile, height='64', v-on='on', @click='pageNew', :aria-label='$t(`common:header.newPage`)')
                  v-icon(color='grey') mdi-text-box-plus-outline
              span {{$t('common:header.newPage')}}
            v-divider(vertical)

          //- ADMIN

          template(v-if='isAuthenticated && isAdmin')
            v-tooltip(bottom, v-if='effectiveMode !== `admin`')
              template(v-slot:activator='{ on }')
                v-btn(icon, tile, height='64', v-on='on', href='/a', :aria-label='$t(`common:header.admin`)')
                  v-icon(color='grey') mdi-cog
              span {{$t('common:header.admin')}}
            v-btn.admin-exit-btn(v-else, text, height='38', rounded, href='/', :aria-label='$t(`common:actions.exit`)')
              v-icon(left, size='18', color='white') mdi-arrow-left
              span.white--text.font-weight-medium Voltar ao Portal
            v-divider(vertical)

          //- DETRAN WORKFLOW NOTIFIER (Central de Tarefas)

          template(v-if='isAuthenticated')
            v-menu(offset-y, bottom, transition='slide-y-transition', min-width='380', max-width='420', left, :close-on-content-click='false')
              template(v-slot:activator='{ on: menu, attrs }')
                v-tooltip(bottom)
                  template(v-slot:activator='{ on: tooltip }')
                    v-btn(
                      icon
                      tile
                      height='64'
                      v-bind='attrs'
                      v-on='{ ...menu, ...tooltip }'
                      :aria-label='workflowTooltip'
                      class='detran-nav-workflow-btn'
                    )
                      v-badge(
                        v-if='workflowPendingCount > 0'
                        color='#e11d48'
                        :content='workflowPendingCount'
                        overlap
                        offset-x='10'
                        offset-y='10'
                      )
                        v-icon(color='#fcd34d') mdi-bell-ring
                      v-icon(v-else, color='grey lighten-1') mdi-bell-outline
                  span {{ workflowTooltip }}
              v-card.rounded-xl.overflow-hidden.elevation-12
                .pa-4.white--text.d-flex.align-center.justify-space-between(style='background: linear-gradient(135deg, #185a30 0%, #103d20 100%);')
                  .d-flex.align-center
                    v-icon.mr-2(color='#fcd34d', size='20') mdi-sparkles
                    div
                      .text-subtitle-2.font-weight-bold Novidades da Intranet
                      .caption(style='color: #a7f3d0;') Atualizações e tramitações de validação
                  v-btn(x-small, text, dark, class='caption text-none', @click='markAllNotificationsRead') Marcar lidas
                v-tabs(v-model='notifTab', grow, height='36', color='#1b6535')
                  v-tab.caption Todas ({{ workflowPendingCount }})
                  v-tab.caption Validações
                  v-tab.caption Publicações
                v-card-text.pa-0(style='max-height: 320px; overflow-y: auto;')
                  template(v-if='workflowPendingTasks.length > 0')
                    v-list.py-0.dense
                      v-list-item(
                        v-for='task in filteredNotificationTasks'
                        :key='task.id'
                        :href='"/w/review/" + task.id + (task.state === "changes_requested" ? "?edit=1" : "")'
                        class='py-2 px-3 border-b'
                      )
                        v-list-item-avatar.mr-3(size='32', :color='task.state === "changes_requested" ? "#fff7ed" : "#eff6ff"')
                          v-icon(size='18', :color='task.state === "changes_requested" ? "#d97706" : "#2563eb"') {{ task.state === "changes_requested" ? "mdi-undo-variant" : "mdi-shield-check" }}
                        v-list-item-content
                          .d-flex.align-center.justify-space-between
                            span.text-caption.font-weight-bold.text-uppercase(:class='task.state === "changes_requested" ? "amber--text text--darken-4" : "blue--text text--darken-3"') {{ task.state === "changes_requested" ? "Devolvido para Ajustes" : "Validação Pendente" }}
                            span.text-caption(:class='task.state === "changes_requested" ? "amber--text text--darken-4 font-weight-bold" : "grey--text"') {{ task.state === "changes_requested" ? "Ajustar" : "Pendente" }}
                          .caption.font-weight-bold.text-truncate {{ task.title || task.path }}
                          .text-caption.grey--text.text--darken-1.text-truncate {{ task.state === "changes_requested" ? (task.lastComment ? "Motivo: " + task.lastComment : "Revisor solicitou ajustes") : (canViewAuthors ? ("Autor: " + (task.authorName || "Servidor")) : "Validação em andamento") }}
                  template(v-else)
                    .pa-6.text-center.grey--text
                      v-icon.mb-2(size='36', color='grey lighten-2') mdi-bell-check-outline
                      .caption Nenhuma validação pendente no momento
                v-divider
                v-card-actions.pa-2.grey.lighten-4.d-flex.justify-center
                  v-btn(text, small, color='#1b6535', href='/w', class='caption font-weight-bold text-none')
                    span Ver painel completo de governança
                    v-icon(x-small, right) mdi-arrow-right
            v-divider(vertical)

          //- ACCOUNT

          v-menu(v-if='isAuthenticated', offset-y, bottom, min-width='300', transition='slide-y-transition', left)
            template(v-slot:activator='{ on: menu, attrs }')
              v-tooltip(bottom)
                template(v-slot:activator='{ on: tooltip }')
                  v-btn(
                    icon
                    v-bind='attrs'
                    v-on='{ ...menu, ...tooltip }'
                    :class='$vuetify.rtl ? `ml-0` : ``'
                    tile
                    height='64'
                    :aria-label='$t(`common:header.account`)'
                    )
                    v-icon(v-if='picture.kind === `initials`', color='grey') mdi-account-circle
                    v-avatar(v-else-if='picture.kind === `image`', :size='34')
                      v-img(:src='picture.url')
                span {{$t('common:header.account')}}
            v-list(nav)
              v-list-item.py-3.grey(:class='$vuetify.theme.dark ? `darken-4-l5` : `lighten-5`')
                v-list-item-avatar
                  v-avatar.blue(v-if='picture.kind === `initials`', :size='40')
                    span.white--text.subheading {{picture.initials}}
                  v-avatar(v-else-if='picture.kind === `image`', :size='40')
                    v-img(:src='picture.url')
                v-list-item-content
                  v-list-item-title {{name}}
                  v-list-item-subtitle {{email}}
              //- v-list-item(href='/w', disabled)
              //-   v-list-item-action: v-icon(color='blue') mdi-view-compact-outline
              //-   v-list-item-content
              //-     v-list-item-title {{$t('common:header.myWiki')}}
              //-     v-list-item-subtitle.overline Coming soon
              v-list-item(href='/p')
                v-list-item-action: v-icon(color='blue-grey') mdi-face-profile
                v-list-item-content
                  v-list-item-title(:class='$vuetify.theme.dark ? `blue-grey--text text--lighten-3` : `blue-grey--text`') {{$t('common:header.profile')}}
              v-list-item(@click='logout')
                v-list-item-action: v-icon(color='red') mdi-logout
                v-list-item-title.red--text {{$t('common:header.logout')}}

          v-tooltip(v-else, left)
            template(v-slot:activator='{ on }')
              v-btn(icon, v-on='on', color='grey darken-3', href='/login', :aria-label='$t(`common:header.login`)')
                v-icon(color='grey') mdi-account-circle
            span {{$t('common:header.login')}}

    page-selector(mode='create', v-model='newPageModal', :open-handler='pageNewCreate', :locale='locale')
    page-selector(mode='move', v-model='movePageModal', :open-handler='pageMoveRename', :path='path', :locale='locale')
    page-selector(mode='create', v-model='duplicateOpts.modal', :open-handler='pageDuplicateHandle', :path='duplicateOpts.path', :locale='duplicateOpts.locale')
    page-delete(v-model='deletePageModal', v-if='path && path.length')
    page-convert(v-model='convertPageModal', v-if='path && path.length')

    .nav-header-dev(v-if='isDevMode && effectiveMode !== `admin`')
      v-icon mdi-alert
      div
        .overline DEVELOPMENT VERSION
        .overline This code base is NOT for production use!
</template>

<script>
import { get, sync } from 'vuex-pathify'
import _ from 'lodash'
import gql from 'graphql-tag'

import movePageMutation from 'gql/common/common-pages-mutation-move.gql'
import { filterNotificationTasks } from '../../themes/default/components/transparent-editor/utils/editor-controller'
import { broadcastLogout } from '../../modules/auth-sync'

/* global siteConfig, siteLangs */

export default {
  components: {
    PageDelete: () => import('./page-delete.vue'),
    PageConvert: () => import('./page-convert.vue')
  },
  props: {
    dense: {
      type: Boolean,
      default: false
    },
    hideSearch: {
      type: Boolean,
      default: false
    },
    mode: {
      type: String,
      default: ''
    }
  },
  data() {
    return {
      menuIsShown: true,
      searchIsShown: true,
      lastScrollY: 0,
      searchAdvMenuShown: false,
      newPageModal: false,
      movePageModal: false,
      convertPageModal: false,
      deletePageModal: false,
      locales: siteLangs,
      isDevMode: false,
      workflowPendingCount: 0,
      workflowPendingTasks: [],
      notifTab: 0,
      duplicateOpts: {
        locale: 'en',
        path: 'new-page',
        modal: false
      }
    }
  },
  computed: {
    search: sync('site/search'),
    searchIsFocused: sync('site/searchIsFocused'),
    searchIsLoading: sync('site/searchIsLoading'),
    searchRestrictLocale: sync('site/searchRestrictLocale'),
    searchRestrictPath: sync('site/searchRestrictPath'),
    isLoading: get('isLoading'),
    title: get('site/title'),
    logoUrl: get('site/logoUrl'),
    path: get('page/path'),
    locale: get('page/locale'),
    pageMode: get('page/mode'),
    effectiveMode () {
      if (this.mode) return this.mode
      if (this.$route && this.$route.path && this.$route.path.startsWith('/a')) return 'admin'
      return this.pageMode || ''
    },
    name: get('user/name'),
    email: get('user/email'),
    pictureUrl: get('user/pictureUrl'),
    isAuthenticated: get('user/authenticated'),
    permissions: get('user/permissions'),
    canViewAuthors () {
      const uid = this.$store && typeof this.$store.get === 'function' ? this.$store.get('user/id') : 0
      if (Number(uid) === 1) return true
      const perms = Array.isArray(this.permissions) ? this.permissions : []
      return ['review:pages', 'approve:pages', 'manage:pages', 'manage:system'].some(p => perms.includes(p))
    },
    picture () {
      if (this.pictureUrl && this.pictureUrl.length > 1) {
        return {
          kind: 'image',
          url: (this.pictureUrl === 'internal') ? `/_userav/${this.$store.get('user/id')}` : this.pictureUrl
        }
      } else {
        const nameParts = this.name.toUpperCase().split(' ')
        let initials = _.head(nameParts).charAt(0)
        if (nameParts.length > 1) {
          initials += _.last(nameParts).charAt(0)
        }
        return {
          kind: 'initials',
          initials
        }
      }
    },
    isAdmin () {
      return _.intersection(this.permissions, ['manage:system', 'write:users', 'manage:users', 'write:groups', 'manage:groups', 'manage:navigation', 'manage:theme', 'manage:api']).length > 0
    },
    hasNewPagePermission () {
      return this.hasAdminPermission || _.intersection(this.permissions, ['write:pages']).length > 0
    },
    hasAdminPermission: get('page/effectivePermissions@system.manage'),
    hasWritePagesPermission: get('page/effectivePermissions@pages.write'),
    hasManagePagesPermission: get('page/effectivePermissions@pages.manage'),
    hasDeletePagesPermission: get('page/effectivePermissions@pages.delete'),
    hasReadSourcePermission: get('page/effectivePermissions@source.read'),
    hasReadHistoryPermission: get('page/effectivePermissions@history.read'),
    hasAnyPagePermissions () {
      return this.hasAdminPermission || this.hasWritePagesPermission || this.hasManagePagesPermission ||
        this.hasDeletePagesPermission || this.hasReadSourcePermission || this.hasReadHistoryPermission
    },
    workflowTooltip () {
      if (this.workflowPendingCount > 0) {
        return `Central de Tarefas (${this.workflowPendingCount} pendência${this.workflowPendingCount > 1 ? 's' : ''})`
      }
      return 'Central de Novidades & Validações'
    },
    filteredNotificationTasks () {
      if (this.notifTab === 2) {
        return []
      }
      return filterNotificationTasks(this.workflowPendingTasks, this.notifTab)
    }
  },
  created () {
    if (this.hideSearch || this.dense || this.$vuetify.breakpoint.smAndDown) {
      this.searchIsShown = false
    }
  },
  mounted () {
    this.$root.$on('pageEdit', () => {
      this.pageEdit()
    })
    this.$root.$on('pageHistory', () => {
      this.pageHistory()
    })
    this.$root.$on('pageSource', () => {
      this.pageSource()
    })
    this.$root.$on('pageMove', () => {
      this.pageMove()
    })
    this.$root.$on('pageConvert', () => {
      this.pageConvert()
    })
    this.$root.$on('pageDuplicate', () => {
      this.pageDuplicate()
    })
    this.$root.$on('pageDelete', () => {
      this.pageDelete()
    })
    this.isDevMode = siteConfig.devMode === true
    if (this.isAuthenticated) {
      this.fetchWorkflowPendingCount()
    }
    this.$root.$on('workflowRefreshTasks', () => {
      this.fetchWorkflowPendingCount()
    })
    window.addEventListener('scroll', this.handleScroll, { passive: true, capture: true })
  },
  beforeDestroy () {
    window.removeEventListener('scroll', this.handleScroll, { capture: true })
  },
  methods: {
    handleScroll (event) {
      const target = (event && event.target && event.target.scrollTop !== undefined && event.target !== document && event.target !== document.body)
        ? event.target
        : null
      const currentY = target ? target.scrollTop : (window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0)

      // Não recolhe caso o campo de busca esteja em foco ou contenha texto digitado
      if (this.searchIsFocused || (this.search && this.search.trim().length > 0)) {
        this.lastScrollY = currentY
        return
      }

      // Ao rolar para baixo além de 40px: recolhe a barra de pesquisa
      if (currentY > 40 && currentY > this.lastScrollY + 5) {
        if (this.searchIsShown) {
          this.searchIsShown = false
        }
      } else if (currentY < this.lastScrollY - 10 || currentY <= 25) {
        // Ao rolar para cima ou retornar ao topo: expande a barra de pesquisa no desktop
        if (!this.searchIsShown && !this.hideSearch && !this.dense && this.$vuetify.breakpoint.mdAndUp) {
          this.searchIsShown = true
        }
      }
      this.lastScrollY = currentY
    },
    searchFocus () {
      this.searchIsFocused = true
    },
    searchBlur () {
      this.searchIsFocused = false
    },
    searchClose () {
      this.search = ''
      this.searchBlur()
    },
    searchToggle () {
      this.searchIsShown = !this.searchIsShown
      if (this.searchIsShown) {
        this.$nextTick(() => {
          if (this.$refs.searchField) {
            this.$refs.searchField.focus()
          } else if (this.$refs.searchFieldMobile) {
            this.$refs.searchFieldMobile.focus()
          }
        })
      }
    },
    /* eslint-disable vue/custom-event-name-casing */
    searchEnter () {
      this.$root.$emit('searchEnter', true)
    },
    searchMove(dir) {
      this.$root.$emit('searchMove', dir)
    },
    pageNew () {
      this.newPageModal = true
    },
    pageNewCreate ({ path, locale }) {
      window.location.assign(`/e/${locale}/${path}`)
    },
    pageView () {
      window.location.assign(`/${this.locale}/${this.path}`)
    },
    pageEdit () {
      if (this.mode === 'view') {
        this.$root.$emit('triggerTransparentEdit')
        return
      }
      window.location.assign(`/e/${this.locale}/${this.path}`)
    },
    /* eslint-enable vue/custom-event-name-casing */
    pageHistory () {
      window.location.assign(`/h/${this.locale}/${this.path}`)
    },
    pageSource () {
      window.location.assign(`/s/${this.locale}/${this.path}`)
    },
    pageDuplicate () {
      const pathParts = this.path.split('/')
      this.duplicateOpts = {
        locale: this.locale,
        path: (pathParts.length > 1) ? _.initial(pathParts).join('/') + `/new-page` : `new-page`,
        modal: true
      }
    },
    pageDuplicateHandle ({ locale, path }) {
      window.location.assign(`/e/${locale}/${path}?from=${this.$store.get('page/id')}`)
    },
    pageConvert () {
      this.convertPageModal = true
    },
    pageMove () {
      this.movePageModal = true
    },
    async pageMoveRename ({ path, locale }) {
      this.$store.commit(`loadingStart`, 'page-move')
      try {
        const resp = await this.$apollo.mutate({
          mutation: movePageMutation,
          variables: {
            id: this.$store.get('page/id'),
            destinationLocale: locale,
            destinationPath: path
          }
        })
        if (_.get(resp, 'data.pages.move.responseResult.succeeded', false)) {
          window.location.replace(`/${locale}/${path}`)
        } else {
          throw new Error(_.get(resp, 'data.pages.move.responseResult.message', this.$t('common:error.unexpected')))
        }
      } catch (err) {
        this.$store.commit('pushGraphError', err)
        this.$store.commit(`loadingStop`, 'page-move')
      }
    },
    pageDelete () {
      this.deletePageModal = true
    },
    assets () {
      // window.location.assign(`/f`)
      this.$store.commit('showNotification', {
        style: 'indigo',
        message: `Em breve...`,
        icon: 'ferry'
      })
    },
    async changeLocale (locale) {
      await this.$i18n.i18next.changeLanguage(locale.code)
      switch (this.mode) {
        case 'view':
        case 'history':
          window.location.assign(`/${locale.code}/${this.path}`)
          break
      }
    },
    logout () {
      const uid = (this.$store && this.$store.state && this.$store.state.user) ? this.$store.state.user.id : 0
      broadcastLogout(uid)
      if (this.$store) {
        this.$store.commit('user/CLEAR_AUTH')
      }
      window.location.assign('/logout')
    },
    goHome () {
      if (this.locales && this.locales.length > 0) {
        window.location.assign(`/${this.locale}/home`)
      } else {
        window.location.assign('/')
      }
    },
    markAllNotificationsRead () {
      this.workflowPendingCount = 0
    },
    async fetchWorkflowPendingCount () {
      try {
        const result = await this.$apollo.query({
          query: gql`
            query {
              workflow {
                pendingTasks {
                  id
                  title
                  path
                  state
                  authorName
                  lastComment
                  createdAt
                  updatedAt
                }
              }
            }
          `,
          fetchPolicy: 'network-only'
        })
        const tasks = _.get(result, 'data.workflow.pendingTasks', [])
        this.workflowPendingCount = tasks.length
        this.workflowPendingTasks = tasks
      } catch {
        // Silently continue if query fails
      }
    }
  }
}
</script>

<style lang='scss'>
@import '../../themes/detran/scss/variables';

.nav-header {
  background: linear-gradient(135deg, $detran-900 0%, $detran-800 100%) !important;
  border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
  box-shadow: 0 4px 20px -2px rgba(0, 0, 0, 0.15) !important;
  font-family: $font-family-base;

  .v-toolbar__extension {
    padding: 0;
    background: $detran-800 !important;
    border-top: 1px solid rgba(255, 255, 255, 0.08);

    .v-toolbar__content {
      padding: 0;
    }
    .v-text-field .v-input__prepend-inner {
      padding: 0 14px 0 5px;
      padding-right: 14px;
    }
  }

  .org-logo {
    cursor: pointer;
    filter: brightness(1.05);
    transition: transform 0.2s cubic-bezier(0.4, 0, 0.2, 1);

    &:hover {
      transform: scale(1.06);
    }
  }

  &-inner {
    background-color: transparent !important;

    .v-toolbar__content {
      padding: 0;
    }
  }

  .v-text-field--solo {
    .v-input__control > .v-input__slot {
      background: rgba(255, 255, 255, 0.12) !important;
      border: 1px solid rgba(255, 255, 255, 0.16) !important;
      border-radius: $radius-full !important;
      box-shadow: none !important;
      transition: background-color 0.2s ease, border-color 0.2s ease;

      &:hover, &:focus-within {
        background: rgba(255, 255, 255, 0.18) !important;
        border-color: rgba(255, 255, 255, 0.35) !important;
      }
    }
  }

  .v-btn--icon {
    border-radius: $radius-md !important;
    transition: background-color 0.15s ease, transform 0.15s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.10) !important;
      transform: translateY(-1px);
    }
  }

  .admin-exit-btn {
    background: rgba(255, 255, 255, 0.12) !important;
    border: 1px solid rgba(255, 255, 255, 0.20) !important;
    font-weight: 600 !important;
    font-size: 0.8125rem !important;
    letter-spacing: 0 !important;
    text-transform: none !important;
    margin: 0 8px;
    transition: all 0.2s ease !important;

    &:hover {
      background: rgba(255, 255, 255, 0.22) !important;
      border-color: rgba(255, 255, 255, 0.35) !important;
      transform: translateY(-1px);
    }
  }

  .v-divider--vertical {
    border-color: rgba(255, 255, 255, 0.12) !important;
  }

  &-search-adv {
    position: absolute;
    top: 7px;
    right: 12px;
    border-radius: $radius-sm !important;

    @at-root .v-application--is-rtl & {
      right: initial;
      left: 12px;
    }

    &::before {
      border-radius: $radius-sm !important;
    }

    &:hover, &:focus {
      position: absolute !important;
      &::before {
        border-radius: $radius-sm;
      }
    }
  }

  &-dev {
    background-color: $color-error;
    position: absolute;
    top: 11px;
    left: 255px;
    padding: 5px 15px;
    border-radius: $radius-md;
    display: flex;
    box-shadow: 0 2px 8px rgba(239, 68, 68, 0.4);

    .v-icon {
      margin-right: 15px;
    }

    .overline:nth-child(2) {
      text-transform: none;
    }
  }
}

.admin-header-car-icon {
  width: 34px;
  height: 34px;
  background: rgba(255, 255, 255, 0.16);
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  backdrop-filter: blur(8px);
}

.admin-exit-btn {
  background: rgba(255, 255, 255, 0.12) !important;
  border: 1px solid rgba(255, 255, 255, 0.22) !important;
  border-radius: 20px !important;
  padding: 0 16px !important;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1) !important;

  &:hover {
    background: rgba(255, 255, 255, 0.22) !important;
    border-color: rgba(255, 255, 255, 0.4) !important;
    transform: translateX(-2px);
  }
}

.navHeaderSearch {
  &-enter-active, &-leave-active {
    transition: opacity .25s ease, transform .25s ease;
    opacity: 1;
  }
  &-enter-active {
    transition-delay: .25s;
  }
  &-enter, &-leave-to {
    opacity: 0;
    transform: scale(.7, .7);
  }
}
.navHeaderLoading { // To avoid search bar jumping
  width: 22px;
}

</style>
