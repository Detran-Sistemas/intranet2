<template lang='pug'>
  v-app.tags.detran-tags-app(:dark='false')
    //- Overlay mobile para fechar sidebar
    transition(name='detran-fade')
      .detran-tags-mobile-overlay(
        v-if='mobileSidebarOpen'
        @click='mobileSidebarOpen = false'
        aria-hidden='true'
      )

    .detran-tags-layout
      //- ================================================================
      //- SIDEBAR LATERAL (Padrão Detran-MG Design System)
      //- ================================================================
      aside.detran-tags-sidebar(
        :class='{ "is-mobile-open": mobileSidebarOpen }'
        role='navigation'
        aria-label='Navegação de etiquetas'
      )
        .detran-tags-sidebar__brand-row
          a.detran-tags-sidebar__logo(href='/' title='Ir para o Início')
            img.detran-tags-sidebar__logo-img(
              src='/_assets/img/detran-logo-white.png'
              alt='Detran-MG'
            )
          button.detran-tags-sidebar__close-mobile(
            type='button'
            @click='mobileSidebarOpen = false'
            aria-label='Fechar menu lateral'
          )
            v-icon(size='20' color='#ffffff') mdi-close

        .detran-tags-sidebar__controls
          a.detran-tags-sidebar__home(href='/')
            v-icon(size='18' color='#5fc381') mdi-home-outline
            span Voltar ao Início

          .detran-tags-sidebar__filter
            v-icon(size='16' color='rgba(255,255,255,0.68)') mdi-magnify
            input.detran-tags-sidebar__filter-input(
              v-model='tagFilter'
              type='search'
              placeholder='Filtrar etiquetas...'
              aria-label='Filtrar etiquetas na barra lateral'
            )
            button.detran-tags-sidebar__clear(
              v-if='tagFilter'
              type='button'
              @click='tagFilter = ""'
              aria-label='Limpar filtro de etiquetas'
            )
              v-icon(size='14' color='rgba(255,255,255,0.75)') mdi-close

        nav.detran-tags-sidebar__nav(aria-label='Lista de etiquetas')
          .detran-tags-sidebar__empty(v-if='Object.keys(tagsGrouped).length === 0')
            span Nenhuma etiqueta encontrada.
          template(v-for='(groupTags, groupName) in tagsGrouped')
            .detran-tags-sidebar__group(:key='`tagGroup-` + groupName')
              .detran-tags-sidebar__group-label {{ groupName }}
              button.detran-tags-sidebar__item(
                v-for='tag of groupTags'
                :key='`tag-` + tag.tag'
                type='button'
                :class='{ "is-selected": isSelected(tag.tag) }'
                @click='toggleTag(tag.tag)'
              )
                v-icon.detran-tags-sidebar__item-icon(
                  size='17'
                  :color='isSelected(tag.tag) ? "#5fc381" : "rgba(255,255,255,0.58)"'
                ) {{ isSelected(tag.tag) ? 'mdi-checkbox-marked-circle' : 'mdi-checkbox-blank-circle-outline' }}
                span.detran-tags-sidebar__item-label {{ '#' + tag.title }}

      //- ================================================================
      //- COLUNA PRINCIPAL (Topbar + Conteúdo + Rodapé)
      //- ================================================================
      .detran-tags-main-col
        //- Header glassmorphism padrão Detran-MG
        header.detran-tags-topbar(aria-label='Barra de pesquisa e ações')
          .detran-tags-topbar__inner
            button.detran-tags-topbar__hamburger(
              type='button'
              @click='mobileSidebarOpen = !mobileSidebarOpen'
              :aria-expanded='mobileSidebarOpen'
              aria-label='Abrir menu de etiquetas'
            )
              v-icon(size='22' color='#334155') mdi-menu

            //- Campo de busca global (abre modal de busca)
            button.detran-tags-global-search(
              type='button'
              @click='openGlobalSearch'
              aria-label='Abrir pesquisa global na Intranet'
            )
              v-icon(size='18' color='#94a3b8') mdi-magnify
              span.detran-tags-global-search__text
                | {{ search && search.length > 0 ? search : 'Pesquisar manuais, rotinas e normativos...' }}
              kbd.detran-tags-global-search__kbd(aria-hidden='true') Ctrl+K

            //- Ações do header
            .detran-tags-topbar__actions
              announcements-trigger-btn(v-if='isAuthenticated')

              detran-notifications-menu(
                v-if='isAuthenticated'
                :can-view-authors='canViewAuthors'
              )

              a.detran-tags-topbar__icon-btn(
                v-if='isAuthenticated && isAdmin'
                href='/a'
                title='Painel Administrativo'
                aria-label='Painel Administrativo'
              )
                v-icon(size='20' color='#475569') mdi-cog-outline

              a.detran-tags-topbar__avatar-btn.is-login(
                v-if='!isAuthenticated'
                href='/login'
                title='Entrar'
                aria-label='Entrar'
              )
                v-icon(size='20' color='#288b4a') mdi-login

              v-menu(
                v-else
                offset-y
                bottom
                left
                transition='slide-y-transition'
                min-width='260'
              )
                template(v-slot:activator='{ on }')
                  button.detran-tags-topbar__avatar-btn(
                    v-on='on'
                    type='button'
                    :title='userName'
                    aria-label='Abrir menu do usuário'
                  )
                    img.detran-tags-topbar__avatar-img(
                      v-if='userAvatarUrl'
                      :src='userAvatarUrl'
                      :alt='userName'
                    )
                    span.detran-tags-topbar__avatar-initials(v-else) {{ userInitials }}
                v-card.detran-tags-user-card(flat)
                  .detran-tags-user-card__head
                    .detran-tags-user-card__name {{ userName }}
                    .detran-tags-user-card__email(v-if='userEmail') {{ userEmail }}
                  v-divider
                  v-list(dense nav)
                    v-list-item(href='/p')
                      v-list-item-icon.mr-3
                        v-icon(size='18' color='#288b4a') mdi-account-outline
                      v-list-item-title Meu Perfil
                    v-list-item(v-if='isAdmin' href='/a')
                      v-list-item-icon.mr-3
                        v-icon(size='18' color='#475569') mdi-cog-outline
                      v-list-item-title Administração
                    v-list-item(@click='logout')
                      v-list-item-icon.mr-3
                        v-icon(size='18' color='#dc2626') mdi-logout
                      v-list-item-title.red--text Sair

        //- Conteúdo principal
        main.detran-tags-content
          .detran-tags-container
            //- Cabeçalho / Seleção Atual
            section.detran-tags-hero
              .detran-tags-hero__top
                .detran-tags-hero__title-wrap
                  .detran-tags-hero__icon
                    v-icon(size='24' color='#206e3b') mdi-tag-multiple-outline
                  div
                    span.detran-tags-hero__kicker TAXONOMIA E ORGANIZAÇÃO • DETRAN-MG
                    h1.detran-tags-hero__title Explorar por Etiquetas (Tags)
                    p.detran-tags-hero__subtitle
                      span(v-if='selection.length > 0')
                        | {{ isLoading ? "Carregando documentos..." : `${pages.length} documento(s) encontrado(s) para a seleção atual.` }}
                      span(v-else)
                        | Selecione uma ou mais etiquetas para descobrir manuais, rotinas e normativos relacionados.
                .detran-tags-hero__actions(v-if='selection.length > 0')
                  button.detran-tags-clear-btn(
                    type='button'
                    @click='selection = []; rebuildURL()'
                  )
                    v-icon(size='16' color='#475569') mdi-close-circle-outline
                    span {{ $t('tags:clearSelection') }}

              .detran-tags-selected-row(v-if='selection.length > 0')
                span.detran-tags-selected-row__label {{ $t('tags:currentSelection') }}:
                .detran-tags-selected-row__chips
                  button.detran-tag-chip.is-active(
                    v-for='tag of tagsSelected'
                    :key='`tagSelected-` + tag.tag'
                    type='button'
                    @click='toggleTag(tag.tag)'
                    :title='`Remover etiqueta ${tag.title}`'
                  )
                    span {{ '#' + tag.title }}
                    v-icon(size='14' color='#206e3b') mdi-close

            //- Barra de filtros e ordenação
            section.detran-tags-toolbar
              .detran-tags-toolbar__search
                v-icon(size='18' color='#94a3b8') mdi-magnify
                input.detran-tags-toolbar__input(
                  v-model='innerSearch'
                  type='search'
                  :placeholder='$t(`tags:searchWithinResultsPlaceholder`)'
                  aria-label='Filtrar nos resultados'
                )
                button.detran-tags-toolbar__clear(
                  v-if='innerSearch'
                  type='button'
                  @click='innerSearch = ""'
                  aria-label='Limpar pesquisa'
                )
                  v-icon(size='16' color='#94a3b8') mdi-close-circle

              .detran-tags-toolbar__controls
                template(v-if='locales.length > 1')
                  .detran-tags-toolbar__control-group
                    span.detran-tags-toolbar__label {{ $t('tags:locale') }}
                    v-select(
                      :items='locales'
                      v-model='locale'
                      outlined
                      dense
                      hide-details
                      item-text='name'
                      item-value='code'
                      style='min-width: 155px; max-width: 185px;'
                    )
                .detran-tags-toolbar__control-group
                  span.detran-tags-toolbar__label {{ $t('tags:orderBy') }}
                  v-select(
                    :items='orderByItems'
                    v-model='orderBy'
                    outlined
                    dense
                    hide-details
                    style='min-width: 185px; max-width: 230px;'
                  )
                  .detran-tags-dir-toggle(role='group', aria-label='Direção da ordenação')
                    button.detran-tags-dir-btn(
                      type='button'
                      :class='{ "is-active": orderByDirection === 0 }'
                      title='Ordem crescente'
                      @click='orderByDirection = 0'
                    )
                      v-icon(size='18') mdi-sort-ascending
                    button.detran-tags-dir-btn(
                      type='button'
                      :class='{ "is-active": orderByDirection === 1 }'
                      title='Ordem decrescente'
                      @click='orderByDirection = 1'
                    )
                      v-icon(size='18') mdi-sort-descending

            //- Estado Inicial (Nenhuma tag selecionada)
            section.detran-tags-empty(v-if='selection.length < 1')
              .detran-tags-empty__icon
                v-icon(size='34' color='#288b4a') mdi-tag-search-outline
              h2.detran-tags-empty__title {{ $t('tags:selectOneMoreTags') }}
              p.detran-tags-empty__desc {{ $t('tags:selectOneMoreTagsHint') }}
              .detran-tags-empty__quick(v-if='tags && tags.length > 0')
                span.detran-tags-empty__quick-label Acesso rápido às etiquetas:
                .detran-tags-empty__quick-list
                  button.detran-tag-chip(
                    v-for='tag of tags.slice(0, 24)'
                    :key='`quick-` + tag.tag'
                    type='button'
                    @click='toggleTag(tag.tag)'
                  )
                    span {{ '#' + tag.title }}

            //- Resultados
            section.detran-tags-results(v-else)
              v-data-iterator(
                :items='pages'
                :items-per-page='pagination.itemsPerPage'
                :search='innerSearch'
                :loading='isLoading'
                :options.sync='pagination'
                @page-count='pageTotal = $event'
                hide-default-footer
                ref='dude'
              )
                template(v-slot:loading)
                  .detran-tags-empty
                    v-progress-circular(
                      indeterminate
                      color='#33a65b'
                      size='48'
                      width='3'
                    )
                    h3.detran-tags-empty__title.mt-4 {{ $t('tags:retrievingResultsLoading') }}

                template(v-slot:no-data)
                  .detran-tags-empty
                    .detran-tags-empty__icon.is-muted
                      v-icon(size='30' color='#64748b') mdi-file-document-remove-outline
                    h3.detran-tags-empty__title {{ $t('tags:noResults') }}
                    p.detran-tags-empty__desc Tente combinar outras etiquetas ou alterar o filtro de idioma.

                template(v-slot:no-results)
                  .detran-tags-empty
                    .detran-tags-empty__icon.is-muted
                      v-icon(size='30' color='#64748b') mdi-filter-remove-outline
                    h3.detran-tags-empty__title {{ $t('tags:noResultsWithFilter') }}
                    p.detran-tags-empty__desc Limpe o campo de pesquisa acima para visualizar todos os resultados desta etiqueta.

                template(v-slot:default='props')
                  .detran-tags-grid
                    article.detran-tags-doc-card(
                      v-for='item of props.items'
                      :key='`page-` + item.id'
                      tabindex='0'
                      @click='goTo(item)'
                      @keyup.enter='goTo(item)'
                    )
                      .detran-tags-doc-card__head
                        .detran-tags-doc-card__icon
                          v-icon(size='20' color='#288b4a') mdi-file-document-outline
                        .detran-tags-doc-card__title-block
                          h3.detran-tags-doc-card__title {{ item.title }}
                          span.detran-tags-doc-card__date
                            v-icon(size='12' color='#94a3b8') mdi-clock-outline
                            span {{ item.updatedAt | moment('from') }}
                      p.detran-tags-doc-card__desc {{ item.description || 'Documento publicado na Intranet Corporativa Detran-MG.' }}
                      .detran-tags-doc-card__foot
                        .detran-tags-doc-card__meta
                          span.detran-tags-doc-card__locale {{ (item.locale || 'pt-br').toUpperCase() }}
                          span.detran-tags-doc-card__path /{{ item.path }}
                        span.detran-tags-doc-card__cta
                          span Ler página
                          v-icon(size='15' color='#206e3b') mdi-arrow-right

              .detran-tags-pagination(v-if='pageTotal > 1')
                v-pagination(
                  v-model='pagination.page'
                  :length='pageTotal'
                  color='#33a65b'
                  circle
                )

        //- Rodapé institucional contido na coluna principal (nunca sobreposto pela sidebar)
        detran-nav-footer

    announcements-modal(v-if='isAuthenticated')
    detran-onboarding-modal(v-if='isAuthenticated')
    notify
    search-results
</template>

<script>
import VueRouter from 'vue-router'
import _ from 'lodash'
import { get, sync } from 'vuex-pathify'

import tagsQuery from 'gql/common/common-pages-query-tags.gql'
import pagesQuery from 'gql/common/common-pages-query-list.gql'
import DetranNavFooter from '../themes/detran/components/nav-footer.vue'
import AnnouncementsTriggerBtn from './common/announcements-trigger-btn.vue'
import AnnouncementsModal from './common/announcements-modal.vue'
import DetranOnboardingModal from './common/detran-onboarding-modal.vue'
import DetranNotificationsMenu from './common/detran-notifications-menu.vue'
import { getUserInitials } from '../helpers/detran-profile'

/* global siteLangs */

const router = new VueRouter({
  mode: 'history',
  base: '/t'
})

export default {
  i18nOptions: { namespaces: 'tags' },
  components: {
    DetranNavFooter,
    AnnouncementsTriggerBtn,
    AnnouncementsModal,
    DetranOnboardingModal,
    DetranNotificationsMenu
  },
  data () {
    return {
      mobileSidebarOpen: false,
      tags: [],
      tagFilter: '',
      selection: [],
      innerSearch: '',
      locale: 'any',
      locales: [],
      orderBy: 'title',
      orderByDirection: 0,
      pagination: {
        page: 1,
        itemsPerPage: 12,
        mustSort: true,
        sortBy: ['title'],
        sortDesc: [false]
      },
      pages: [],
      pageTotal: 0,
      isLoading: true
    }
  },
  computed: {
    isAuthenticated: get('user/authenticated'),
    userName: get('user/name'),
    userEmail: get('user/email'),
    userPicture: get('user/picture'),
    search: sync('site/search'),
    searchIsFocused: sync('site/searchIsFocused'),
    isAdmin () {
      const permissions = this.$store && this.$store.state && this.$store.state.user ? this.$store.state.user.permissions : []
      return _.some(permissions, p => _.startsWith(p, 'manage:') || _.startsWith(p, 'write:groups') || _.startsWith(p, 'write:users'))
    },
    canViewAuthors () {
      const permissions = this.$store && this.$store.state && this.$store.state.user ? this.$store.state.user.permissions : []
      return _.some(permissions, p => p === 'manage:system' || p === 'manage:pages' || p === 'approve:pages')
    },
    userAvatarUrl () {
      if (!this.userPicture) return ''
      if (typeof this.userPicture === 'string') return this.userPicture
      if (this.userPicture.kind === 'image' && this.userPicture.url) return this.userPicture.url
      return ''
    },
    userInitials () {
      return getUserInitials(this.userName || 'Servidor')
    },
    filteredSidebarTags () {
      const q = String(this.tagFilter || '').trim().toLowerCase()
      if (!q) return this.tags
      return _.filter(this.tags, t => (
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.tag || '').toLowerCase().includes(q)
      ))
    },
    tagsGrouped () {
      return _.groupBy(this.filteredSidebarTags, t => t.title.charAt(0).toUpperCase())
    },
    tagsSelected () {
      return _.filter(this.tags, t => _.includes(this.selection, t.tag))
    },
    orderByItems () {
      return [
        { text: this.$t('tags:orderByField.creationDate'), value: 'createdAt' },
        { text: this.$t('tags:orderByField.ID'), value: 'id' },
        { text: this.$t('tags:orderByField.lastModified'), value: 'updatedAt' },
        { text: this.$t('tags:orderByField.path'), value: 'path' },
        { text: this.$t('tags:orderByField.title'), value: 'title' }
      ]
    }
  },
  watch: {
    locale () {
      this.rebuildURL()
    },
    orderBy (newValue) {
      this.rebuildURL()
      this.pagination.sortBy = [newValue]
    },
    orderByDirection (newValue) {
      this.rebuildURL()
      this.pagination.sortDesc = [newValue === 1]
    }
  },
  router,
  created () {
    this.$store.commit('page/SET_MODE', 'tags')
    this.selection = _.compact(decodeURI(this.$route.path).split('/'))
  },
  mounted () {
    this.locales = _.concat(
      [{ name: this.$t('tags:localeAny'), code: 'any' }],
      (siteLangs.length > 0 ? siteLangs : [])
    )
    if (this.$route.query.lang) {
      this.locale = this.$route.query.lang
    }
    if (this.$route.query.sort) {
      this.orderBy = this.$route.query.sort.toLowerCase()
      switch (this.orderBy) {
        case 'updatedat':
          this.orderBy = 'updatedAt'
          break
      }
      this.pagination.sortBy = [this.orderBy]
    }
    if (this.$route.query.dir) {
      this.orderByDirection = this.$route.query.dir === 'asc' ? 0 : 1
      this.pagination.sortDesc = [this.orderByDirection === 1]
    }
    window.addEventListener('keydown', this.onKeyDown)
  },
  beforeDestroy () {
    window.removeEventListener('keydown', this.onKeyDown)
  },
  methods: {
    onKeyDown (e) {
      if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'k') {
        e.preventDefault()
        this.openGlobalSearch()
      }
    },
    openGlobalSearch () {
      this.searchIsFocused = true
      this.$root.$emit('search-open')
    },
    logout () {
      window.location.assign('/logout')
    },
    toggleTag (tag) {
      if (_.includes(this.selection, tag)) {
        this.selection = _.without(this.selection, tag)
      } else {
        this.selection.push(tag)
      }
      this.rebuildURL()
    },
    isSelected (tag) {
      return _.includes(this.selection, tag)
    },
    rebuildURL () {
      const urlObj = {
        path: '/' + this.selection.join('/')
      }
      if (this.locale !== `any`) {
        _.set(urlObj, 'query.lang', this.locale)
      }
      if (this.orderBy !== `TITLE`) {
        _.set(urlObj, 'query.sort', this.orderBy.toLowerCase())
      }
      if (this.orderByDirection !== 0) {
        _.set(urlObj, 'query.dir', this.orderByDirection === 0 ? `asc` : `desc`)
      }
      this.$router.push(urlObj).catch(() => {})
    },
    goTo (page) {
      window.location.assign(`/${page.locale}/${page.path}`)
    }
  },
  apollo: {
    tags: {
      query: tagsQuery,
      fetchPolicy: 'cache-and-network',
      update: (data) => _.cloneDeep(data.pages.tags),
      watchLoading (isLoading) {
        this.$store.commit(`loading${isLoading ? 'Start' : 'Stop'}`, 'tags-refresh')
      }
    },
    pages: {
      query: pagesQuery,
      fetchPolicy: 'cache-and-network',
      update: (data) => _.cloneDeep(data.pages.list),
      watchLoading (isLoading) {
        this.isLoading = isLoading
        this.$store.commit(`loading${isLoading ? 'Start' : 'Stop'}`, 'pages-refresh')
      },
      variables () {
        return {
          locale: this.locale === 'any' ? null : this.locale,
          tags: this.selection
        }
      },
      skip () {
        return this.selection.length < 1
      }
    }
  }
}
</script>

<style lang='scss'>
@import '../themes/detran/scss/variables';

.detran-tags-app {
  font-family: $font-family-base !important;
  background: $slate-50 !important;
  min-height: 100vh;
}

.detran-tags-mobile-overlay {
  position: fixed;
  inset: 0;
  z-index: 65;
  background: rgba(15, 23, 42, 0.45);
  backdrop-filter: blur(4px);
}

.detran-tags-layout {
  display: flex;
  min-height: 100vh;
  width: 100%;
  background: $slate-50;
}

/* ================================================================
   SIDEBAR LATERAL DETRAN-MG
   ================================================================ */
.detran-tags-sidebar {
  width: 280px;
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: linear-gradient(175deg, $detran-800 0%, $detran-900 100%);
  box-shadow: 4px 0 24px rgba(15, 23, 42, 0.14);
  color: $color-white;
  z-index: 70;
  overflow: hidden;

  @include tablet {
    position: fixed;
    left: 0;
    top: 0;
    bottom: 0;
    transform: translateX(-100%);
    transition: transform 0.28s cubic-bezier(0.16, 1, 0.3, 1);

    &.is-mobile-open {
      transform: translateX(0);
    }
  }

  &__brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 18px 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.10);
    flex-shrink: 0;
  }

  &__logo {
    display: inline-flex;
    align-items: center;
    text-decoration: none !important;
  }

  &__logo-img {
    height: 36px;
    width: auto;
    object-fit: contain;
    display: block;
  }

  &__close-mobile {
    display: none;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    background: rgba(255, 255, 255, 0.08);
    align-items: center;
    justify-content: center;
    cursor: pointer;

    @include tablet {
      display: inline-flex;
    }
  }

  &__controls {
    padding: 14px 14px 12px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.10);
    display: flex;
    flex-direction: column;
    gap: 10px;
    flex-shrink: 0;
  }

  &__home {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.10);
    border: 1px solid rgba(255, 255, 255, 0.10);
    color: $color-white !important;
    font-size: 0.875rem;
    font-weight: 600;
    text-decoration: none !important;
    transition: background 0.18s ease, border-color 0.18s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.18);
      border-color: rgba(255, 255, 255, 0.22);
    }
  }

  &__filter {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 11px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.10);
    border: 1px solid rgba(255, 255, 255, 0.16);
    transition: background 0.18s ease, border-color 0.18s ease;

    &:focus-within {
      background: rgba(255, 255, 255, 0.16);
      border-color: $detran-400;
    }
  }

  &__filter-input {
    flex: 1;
    min-width: 0;
    background: transparent;
    border: none;
    outline: none;
    color: $color-white !important;
    font-family: $font-family-base;
    font-size: 0.8125rem;
    font-weight: 500;

    &::placeholder {
      color: rgba(255, 255, 255, 0.60);
    }
  }

  &__clear {
    background: transparent;
    border: none;
    cursor: pointer;
    padding: 0;
    display: flex;
    align-items: center;
  }

  &__nav {
    flex: 1;
    overflow-y: auto;
    padding: 10px 10px 20px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__empty {
    padding: 20px 12px;
    font-size: 0.8125rem;
    color: rgba(255, 255, 255, 0.65);
    text-align: center;
  }

  &__group {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__group-label {
    padding: 8px 12px 4px;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: rgba(255, 255, 255, 0.56);
  }

  &__item {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 10px;
    border: 1px solid transparent;
    background: transparent;
    color: rgba(255, 255, 255, 0.88);
    font-family: $font-family-base;
    font-size: 0.8125rem;
    font-weight: 500;
    text-align: left;
    cursor: pointer;
    transition: background-color 0.18s ease, color 0.18s ease, border-color 0.18s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.11);
      color: $color-white;
    }

    &.is-selected {
      background: rgba(255, 255, 255, 0.18);
      border-color: rgba(255, 255, 255, 0.16);
      color: $color-white;
      font-weight: 600;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.10);
    }
  }

  &__item-icon {
    flex-shrink: 0;
  }

  &__item-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* ================================================================
   COLUNA PRINCIPAL & TOPBAR GLASSMORPHISM
   ================================================================ */
.detran-tags-main-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: $slate-50;
}

.detran-tags-topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  height: 68px;
  background: rgba(255, 255, 255, 0.88);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid $slate-200;
  display: flex;
  align-items: center;
  padding: 0 24px;
  flex-shrink: 0;

  @include mobile {
    padding: 0 12px;
    height: 62px;
  }

  &__inner {
    width: 100%;
    max-width: 1180px;
    margin: 0 auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
  }

  &__hamburger {
    display: none;
    width: 38px;
    height: 38px;
    border-radius: 10px;
    border: 1px solid $slate-200;
    background: $color-white;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    flex-shrink: 0;

    @include tablet {
      display: inline-flex;
    }
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }

  &__icon-btn {
    width: 38px;
    height: 38px;
    border-radius: 10px;
    border: 1px solid $slate-200;
    background: $color-white;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none !important;
    transition: all 0.18s ease;

    &:hover {
      background: $detran-50;
      border-color: $detran-200;
    }
  }

  &__avatar-btn {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    border: 2px solid $detran-200;
    background: $detran-600;
    color: $color-white;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    cursor: pointer;
    text-decoration: none !important;
    transition: transform 0.18s ease, box-shadow 0.18s ease;

    &:hover {
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba($detran-600, 0.25);
    }

    &.is-login {
      background: $detran-50;
      border-color: $detran-200;
    }
  }

  &__avatar-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  &__avatar-initials {
    font-size: 0.8125rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    color: $color-white;
  }
}

.detran-tags-global-search {
  flex: 1;
  max-width: 460px;
  height: 40px;
  padding: 0 14px;
  border-radius: 9999px;
  border: 1px solid $slate-200;
  background: $slate-50;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  cursor: text;
  text-align: left;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    background: $color-white;
    border-color: $slate-300;
    box-shadow: 0 2px 8px rgba(15, 23, 42, 0.05);
  }

  &__text {
    flex: 1;
    min-width: 0;
    font-family: $font-family-base;
    font-size: 0.875rem;
    font-weight: 500;
    color: $slate-400;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__kbd {
    padding: 2px 7px;
    border-radius: 6px;
    background: $color-white;
    border: 1px solid $slate-200;
    font-family: $font-family-base;
    font-size: 0.6875rem;
    font-weight: 600;
    color: $slate-500;
    flex-shrink: 0;

    @include mobile {
      display: none;
    }
  }
}

.detran-tags-user-card {
  border-radius: 12px !important;
  border: 1px solid $slate-200;

  &__head {
    padding: 12px 16px;
    background: $slate-50;
  }

  &__name {
    font-size: 0.875rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__email {
    font-size: 0.75rem;
    color: $slate-500;
    margin-top: 2px;
  }
}

.detran-tags-content {
  flex: 1;
  width: 100%;
}

.detran-tags-container {
  max-width: 1180px;
  margin: 0 auto;
  padding: 24px 24px 40px;
  display: flex;
  flex-direction: column;
  gap: 18px;

  @include mobile {
    padding: 16px 14px 28px;
  }
}

.detran-tags-hero {
  background: $color-white;
  border: 1px solid $slate-200;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  padding: 22px 24px;
  display: flex;
  flex-direction: column;
  gap: 16px;

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
  }

  &__title-wrap {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  &__icon {
    width: 50px;
    height: 50px;
    border-radius: 14px;
    background: $detran-100;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__kicker {
    display: block;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: $detran-600;
    text-transform: uppercase;
  }

  &__title {
    margin: 2px 0 0;
    font-size: 1.375rem;
    font-weight: 700;
    color: $slate-800;
    letter-spacing: -0.02em;
    line-height: 1.25;
  }

  &__subtitle {
    margin: 4px 0 0;
    font-size: 0.875rem;
    color: $slate-500;
  }
}

.detran-tags-clear-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  border-radius: $radius-md;
  background: $slate-50;
  border: 1px solid $slate-200;
  color: $slate-700;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;

  &:hover {
    background: $slate-100;
    border-color: $slate-300;
  }
}

.detran-tags-selected-row {
  padding-top: 14px;
  border-top: 1px solid $slate-100;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;

  &__label {
    font-size: 0.75rem;
    font-weight: 700;
    color: $slate-500;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  &__chips {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
}

.detran-tag-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 12px;
  border-radius: $radius-sm;
  background: $detran-50;
  border: 1px solid $detran-200;
  color: $detran-700;
  font-size: 0.75rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover {
    background: $detran-100;
    border-color: $detran-300;
    transform: translateY(-1px);
  }

  &.is-active {
    background: $detran-100;
    border-color: $detran-400;
  }
}

.detran-tags-toolbar {
  background: $color-white;
  border: 1px solid $slate-200;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  padding: 14px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;

  &__search {
    flex: 1 1 280px;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 42px;
    padding: 0 14px;
    border-radius: $radius-lg;
    background: $slate-50;
    border: 1px solid $slate-200;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

    &:hover {
      background: $color-white;
      border-color: $slate-300;
    }

    &:focus-within {
      background: $color-white;
      border-color: $detran-500;
      box-shadow: 0 0 0 3px rgba($detran-500, 0.15);
    }
  }

  &__input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    font-family: $font-family-base;
    font-size: 0.875rem;
    font-weight: 500;
    color: $slate-800;

    &::placeholder {
      color: $slate-400;
    }
  }

  &__clear {
    border: none;
    background: transparent;
    cursor: pointer;
    display: flex;
    align-items: center;
    padding: 0;
  }

  &__controls {
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }

  &__control-group {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__label {
    font-size: 0.75rem;
    font-weight: 600;
    color: $slate-500;
    white-space: nowrap;
  }
}

.detran-tags-dir-toggle {
  display: inline-flex;
  padding: 3px;
  border-radius: 10px;
  background: $slate-100;
  border: 1px solid $slate-200;
  gap: 2px;
}

.detran-tags-dir-btn {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: $slate-500;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.18s ease;

  &:hover {
    color: $slate-800;
  }

  &.is-active {
    background: $color-white;
    color: $detran-700;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
}

.detran-tags-empty {
  background: $color-white;
  border: 1px solid $slate-200;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  padding: 44px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;

  &__icon {
    width: 68px;
    height: 68px;
    border-radius: 18px;
    background: $detran-50;
    border: 1px solid $detran-200;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 16px;

    &.is-muted {
      background: $slate-100;
      border-color: $slate-200;
    }
  }

  &__title {
    margin: 0;
    font-size: 1.0625rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__desc {
    margin: 6px 0 0;
    max-width: 480px;
    font-size: 0.875rem;
    color: $slate-500;
    line-height: 1.5;
  }

  &__quick {
    margin-top: 22px;
    max-width: 720px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }

  &__quick-label {
    font-size: 0.75rem;
    font-weight: 700;
    color: $slate-500;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  &__quick-list {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 8px;
  }
}

.detran-tags-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 16px;

  @include mobile {
    grid-template-columns: 1fr;
  }
}

.detran-tags-doc-card {
  background: $color-white;
  border: 1px solid $slate-200;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  padding: 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 14px;
  cursor: pointer;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover,
  &:focus-visible {
    outline: none;
    transform: translateY(-3px);
    border-color: $detran-300;
    box-shadow: $shadow-card-hover;

    .detran-tags-doc-card__title {
      color: $detran-700;
    }
  }

  &__head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  &__icon {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: $detran-50;
    border: 1px solid $detran-100;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title-block {
    flex: 1;
    min-width: 0;
  }

  &__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: $slate-800;
    line-height: 1.35;
    transition: color 0.2s ease;
  }

  &__date {
    margin-top: 3px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.75rem;
    color: $slate-400;
  }

  &__desc {
    margin: 0;
    font-size: 0.875rem;
    color: $slate-600;
    line-height: 1.5;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__foot {
    padding-top: 12px;
    border-top: 1px solid $slate-100;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1;
  }

  &__locale {
    padding: 2px 8px;
    border-radius: $radius-sm;
    background: $detran-50;
    border: 1px solid $detran-200;
    color: $detran-700;
    font-size: 0.6875rem;
    font-weight: 700;
    flex-shrink: 0;
  }

  &__path {
    padding: 2px 8px;
    border-radius: $radius-sm;
    background: $slate-100;
    color: $slate-500;
    font-size: 0.75rem;
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 0.8125rem;
    font-weight: 600;
    color: $detran-700;
    flex-shrink: 0;
  }
}

.detran-tags-pagination {
  margin-top: 18px;
  display: flex;
  justify-content: center;
}
</style>
