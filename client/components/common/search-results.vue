<template lang="pug">
  .detran-search-overlay(
    v-if='isOpen'
    @click.self='closeSearch'
  )
    .detran-search-panel(role='dialog', aria-label='Resultados da busca')
      //- Cabeçalho do Painel de Busca
      .detran-search-panel__head
        .detran-search-panel__head-left
          .detran-search-panel__badge
            v-icon(size='18' color='#206e3b') mdi-magnify
          div
            h3.detran-search-panel__title(v-if='search && search.length >= 2')
              | {{ searchIsLoading ? "Buscando na Intranet..." : $t("common:header.searchResultsCount", { total: hits }) }}
            h3.detran-search-panel__title(v-else) Pesquisa Global na Intranet
            p.detran-search-panel__sub
              | Manuais, normativos, procedimentos e sistemas do Detran-MG
        .detran-search-panel__head-right
          .detran-search-panel__shortcuts
            span.detran-search-kbd
              kbd ↑↓
              | navegar
            span.detran-search-kbd
              kbd Enter
              | abrir
            span.detran-search-kbd
              kbd Esc
              | fechar
          button.detran-search-panel__close(
            type='button'
            @click='closeSearch'
            aria-label='Fechar pesquisa'
          )
            v-icon(size='16') mdi-close
            span {{ $t('common:header.searchClose') }}

      //- Campo de texto visível dentro do modal
      .detran-search-panel__input-wrap
        .detran-search-panel__input-box
          v-icon.detran-search-panel__input-icon(size='20' color='#288b4a') mdi-magnify
          input.detran-search-panel__input(
            ref='modalSearchInput'
            v-model='search'
            type='search'
            placeholder='Digite para pesquisar manuais, normativos, procedimentos ou sistemas...'
            aria-label='Pesquisar na Intranet'
            autocomplete='off'
            @focus='searchIsFocused = true'
            @keydown.down.prevent='moveCursor("down")'
            @keydown.up.prevent='moveCursor("up")'
            @keydown.enter.prevent='handleEnter'
            @keydown.esc.prevent='closeSearch'
          )
          v-progress-circular(
            v-if='searchIsLoading'
            indeterminate
            color='#288b4a'
            size='18'
            width='2'
          )
          button.detran-search-panel__input-clear(
            v-else-if='search && search.length > 0'
            type='button'
            @click='clearSearchInput'
            aria-label='Limpar pesquisa'
          )
            v-icon(size='18' color='#94a3b8') mdi-close-circle

      //- Corpo do Painel
      .detran-search-panel__body
        //- Dica inicial (< 2 caracteres)
        .detran-search-state(v-if='!search || (search && search.length < 2)')
          .detran-search-state__icon
            v-icon(size='30' color='#288b4a') mdi-text-search
          h4.detran-search-state__title O que você deseja encontrar?
          p.detran-search-state__desc {{ $t('common:header.searchHint') }}
          a.detran-search-state__link(href='/t')
            v-icon(size='16' color='#206e3b') mdi-tag-multiple-outline
            span Explorar conteúdos por Etiquetas (Tags)

        //- Carregando resultados
        .detran-search-state(v-else-if='searchIsLoading && (!results || results.length < 1)')
          v-progress-circular(
            indeterminate
            color='#33a65b'
            size='42'
            width='3'
          )
          h4.detran-search-state__title.mt-4 {{ $t('common:header.searchLoading') }}
          p.detran-search-state__desc Consultando documentos, manuais e normativos publicados...

        //- Nenhum resultado encontrado
        .detran-search-state(v-else-if='!searchIsLoading && (!results || results.length < 1)')
          .detran-search-state__icon.is-muted
            v-icon(size='30' color='#64748b') mdi-file-search-outline
          h4.detran-search-state__title {{ $t('common:header.searchNoResult') }}
          p.detran-search-state__desc
            | Tente buscar por outro termo ou navegue pelas categorias de etiquetas cadastradas.
          a.detran-search-state__link(href='/t')
            v-icon(size='16' color='#206e3b') mdi-tag-multiple-outline
            span Ver todas as etiquetas (/t)

        //- Lista de Resultados
        template(v-if='search && search.length >= 2 && results && results.length > 0')
          .detran-search-list(role='listbox')
            .detran-search-item(
              v-for='(item, idx) of results'
              :key='item.id'
              :class='{ "is-highlighted": idx === cursor }'
              role='option'
              :aria-selected='idx === cursor ? "true" : "false"'
              @click='goToPage(item)'
              @click.middle='goToPageInNewTab(item)'
              @mouseenter='cursor = idx'
            )
              .detran-search-item__icon
                v-icon(size='20' color='#288b4a') mdi-file-document-outline
              .detran-search-item__content
                .detran-search-item__title-row
                  span.detran-search-item__title {{ item.title }}
                p.detran-search-item__desc(v-if='item.description') {{ item.description }}
                .detran-search-item__meta
                  span.detran-search-item__path /{{ item.path }}
              .detran-search-item__aside
                span.detran-search-item__locale {{ (item.locale || 'pt-br').toUpperCase() }}
                v-icon.detran-search-item__arrow(size='16' color='#206e3b') mdi-arrow-right

          .detran-search-panel__pagination(v-if='paginationLength > 1')
            v-pagination(
              v-model='pagination'
              :length='paginationLength'
              color='#33a65b'
              circle
            )

        //- Sugestões ("Você quis dizer?")
        .detran-search-suggestions(v-if='suggestions && suggestions.length > 0')
          span.detran-search-suggestions__label {{ $t('common:header.searchDidYouMean') }}
          .detran-search-suggestions__pills
            button.detran-search-suggestions__pill(
              v-for='(term, idx) of suggestions'
              :key='term'
              type='button'
              :class='{ "is-highlighted": idx + results.length === cursor }'
              @click='setSearchTerm(term)'
            )
              v-icon(size='14' color='#288b4a') mdi-magnify
              span {{ term }}
</template>

<script>
import _ from 'lodash'
import { sync } from 'vuex-pathify'

import searchPagesQuery from 'gql/common/common-pages-query-search.gql'

export default {
  data () {
    return {
      cursor: 0,
      pagination: 1,
      perPage: 10,
      response: {
        results: [],
        suggestions: [],
        totalHits: 0
      }
    }
  },
  computed: {
    search: sync('site/search'),
    searchIsFocused: sync('site/searchIsFocused'),
    searchIsLoading: sync('site/searchIsLoading'),
    searchRestrictLocale: sync('site/searchRestrictLocale'),
    searchRestrictPath: sync('site/searchRestrictPath'),
    isOpen () {
      return Boolean(this.searchIsFocused || (this.search && this.search.length > 1))
    },
    results () {
      const currentIndex = (this.pagination - 1) * this.perPage
      return this.response.results ? _.slice(this.response.results, currentIndex, currentIndex + this.perPage) : []
    },
    hits () {
      return this.response.totalHits ? this.response.totalHits : 0
    },
    suggestions () {
      return this.response.suggestions ? this.response.suggestions : []
    },
    paginationLength () {
      return (this.response.totalHits > 0) ? Math.ceil(this.response.totalHits / this.perPage) : 0
    }
  },
  watch: {
    isOpen (opened) {
      if (opened) {
        this.focusModalInput()
      }
    },
    search (newValue) {
      this.cursor = 0
      if (!newValue || (newValue && newValue.length < 2)) {
        this.searchIsLoading = false
      } else {
        this.searchIsLoading = true
      }
    },
    results () {
      this.cursor = 0
    }
  },
  mounted () {
    this.$root.$on('search-open', () => {
      this.focusModalInput()
    })
    this.$root.$on('searchMove', (dir) => {
      this.moveCursor(dir)
    })
    this.$root.$on('searchEnter', () => {
      this.handleEnter()
    })
  },
  methods: {
    focusModalInput () {
      this.$nextTick(() => {
        const el = this.$refs.modalSearchInput
        if (el && typeof el.focus === 'function') {
          el.focus()
          const len = String(this.search || '').length
          if (typeof el.setSelectionRange === 'function') {
            try {
              el.setSelectionRange(len, len)
            } catch (e) {
              // Ignore selection range errors on unsupported input types
            }
          }
        }
      })
    },
    clearSearchInput () {
      this.search = ''
      this.focusModalInput()
    },
    moveCursor (dir) {
      this.cursor += ((dir === 'up') ? -1 : 1)
      if (this.cursor < -1) {
        this.cursor = -1
      } else if (this.cursor > this.results.length + this.suggestions.length - 1) {
        this.cursor = this.results.length + this.suggestions.length - 1
      }
    },
    handleEnter () {
      if (!this.results) {
        return
      }
      if (this.cursor >= 0 && this.cursor < this.results.length) {
        this.goToPage(_.nth(this.results, this.cursor))
      } else if (this.cursor >= 0 && this.suggestions && this.suggestions.length > 0) {
        const suggestion = _.nth(this.suggestions, this.cursor - this.results.length)
        if (suggestion) {
          this.setSearchTerm(suggestion)
        }
      }
    },
    closeSearch () {
      this.search = ''
      this.searchIsFocused = false
    },
    setSearchTerm (term) {
      this.search = term
    },
    goToPage (item) {
      window.location.assign(`/${item.locale}/${item.path}`)
    },
    goToPageInNewTab (item) {
      window.open(`/${item.locale}/${item.path}`, '_blank')
    }
  },
  apollo: {
    response: {
      query: searchPagesQuery,
      variables () {
        return {
          query: this.search
        }
      },
      fetchPolicy: 'network-only',
      debounce: 300,
      throttle: 1000,
      skip () {
        return !this.search || this.search.length < 2
      },
      result () {
        this.pagination = 1
      },
      update: (data) => _.get(data, 'pages.search', {}),
      watchLoading (isLoading) {
        this.searchIsLoading = isLoading
      }
    }
  }
}
</script>

<style lang="scss">
@import '../../themes/detran/scss/variables';

.detran-search-overlay {
  position: fixed;
  inset: 0;
  z-index: 120;
  background: rgba(15, 23, 42, 0.42);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: 84px 16px 24px;
  overflow-y: auto;
  animation: detranSearchBackdropIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);

  @include mobile {
    padding: 72px 10px 16px;
  }
}

.detran-search-panel {
  width: 100%;
  max-width: 820px;
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  border-radius: $radius-xl;
  border: 1px solid $slate-200;
  box-shadow: 0 24px 48px -12px rgba(15, 23, 42, 0.22);
  overflow: hidden;
  font-family: $font-family-base;
  animation: detranSearchPanelIn 0.24s cubic-bezier(0.16, 1, 0.3, 1);

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 20px;
    background: $slate-50;
    border-bottom: 1px solid $slate-200;
    flex-wrap: wrap;
  }

  &__input-wrap {
    padding: 14px 20px;
    background: $color-white;
    border-bottom: 1px solid $slate-100;
  }

  &__input-box {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 46px;
    padding: 0 14px;
    border-radius: $radius-lg;
    background: $slate-50;
    border: 1.5px solid $detran-300;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

    &:focus-within {
      background: $color-white;
      border-color: $detran-500;
      box-shadow: 0 0 0 3px rgba($detran-500, 0.15);
    }
  }

  &__input-icon {
    flex-shrink: 0;
  }

  &__input {
    flex: 1;
    min-width: 0;
    height: 100%;
    border: none;
    outline: none;
    background: transparent;
    font-family: $font-family-base;
    font-size: 0.9375rem;
    font-weight: 500;
    color: $slate-800;

    &::placeholder {
      color: $slate-400;
    }

    &::-webkit-search-cancel-button {
      -webkit-appearance: none;
      appearance: none;
    }
  }

  &__input-clear {
    border: none;
    background: transparent;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    border-radius: 50%;
    transition: background-color 0.15s ease;

    &:hover {
      background: $slate-100;
    }
  }

  &__head-left {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  &__badge {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: $detran-100;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 700;
    color: $slate-800;
    line-height: 1.3;
  }

  &__sub {
    margin: 2px 0 0;
    font-size: 0.75rem;
    color: $slate-500;
  }

  &__head-right {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__shortcuts {
    display: flex;
    align-items: center;
    gap: 10px;

    @include mobile {
      display: none;
    }
  }

  &__close {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
    border-radius: $radius-md;
    border: 1px solid $slate-200;
    background: $color-white;
    color: $slate-600;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;

    &:hover {
      background: $slate-100;
      border-color: $slate-300;
      color: $slate-800;
    }
  }

  &__body {
    max-height: calc(100vh - 200px);
    overflow-y: auto;
  }

  &__pagination {
    padding: 12px 16px 16px;
    display: flex;
    justify-content: center;
    border-top: 1px solid $slate-100;
  }
}

.detran-search-kbd {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 0.6875rem;
  color: $slate-500;

  kbd {
    padding: 2px 6px;
    border-radius: 5px;
    background: $color-white;
    border: 1px solid $slate-200;
    color: $slate-600;
    font-size: 0.625rem;
    font-weight: 700;
    font-family: $font-family-base;
    box-shadow: 0 1px 0 $slate-200;
  }
}

.detran-search-state {
  padding: 40px 24px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;

  &__icon {
    width: 60px;
    height: 60px;
    border-radius: 16px;
    background: $detran-50;
    border: 1px solid $detran-200;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 14px;

    &.is-muted {
      background: $slate-100;
      border-color: $slate-200;
    }
  }

  &__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__desc {
    margin: 6px 0 0;
    max-width: 460px;
    font-size: 0.875rem;
    color: $slate-500;
    line-height: 1.5;
  }

  &__link {
    margin-top: 16px;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border-radius: $radius-full;
    background: $detran-50;
    border: 1px solid $detran-200;
    color: $detran-700 !important;
    font-size: 0.8125rem;
    font-weight: 600;
    text-decoration: none !important;
    transition: all 0.2s ease;

    &:hover {
      background: $detran-100;
      border-color: $detran-300;
    }
  }
}

.detran-search-list {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.detran-search-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 14px;
  border-radius: $radius-lg;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 0.18s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover,
  &.is-highlighted {
    background: $detran-50;
    border-color: $detran-200;
    box-shadow: inset 3px 0 0 $detran-500;

    .detran-search-item__title {
      color: $detran-700;
    }

    .detran-search-item__arrow {
      opacity: 1;
      transform: translateX(2px);
    }
  }

  &__icon {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: $detran-100;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__content {
    flex: 1;
    min-width: 0;
  }

  &__title-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__title {
    font-size: 0.9375rem;
    font-weight: 700;
    color: $slate-800;
    line-height: 1.35;
    transition: color 0.18s ease;
  }

  &__desc {
    margin: 2px 0 6px;
    font-size: 0.8125rem;
    color: $slate-600;
    line-height: 1.45;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__meta {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__path {
    display: inline-block;
    padding: 2px 8px;
    border-radius: $radius-sm;
    background: $slate-100;
    color: $slate-500;
    font-size: 0.72rem;
    font-weight: 500;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__aside {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-shrink: 0;
  }

  &__locale {
    padding: 3px 8px;
    border-radius: $radius-sm;
    background: $detran-50;
    border: 1px solid $detran-200;
    color: $detran-700;
    font-size: 0.6875rem;
    font-weight: 700;
    letter-spacing: 0.04em;
  }

  &__arrow {
    opacity: 0;
    transition: opacity 0.18s ease, transform 0.18s ease;
  }
}

.detran-search-suggestions {
  padding: 14px 20px;
  background: $slate-50;
  border-top: 1px solid $slate-200;
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;

  &__label {
    font-size: 0.75rem;
    font-weight: 700;
    color: $slate-600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  &__pills {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 12px;
    border-radius: $radius-full;
    background: $color-white;
    border: 1px solid $slate-200;
    color: $slate-700;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.18s ease;

    &:hover,
    &.is-highlighted {
      background: $detran-50;
      border-color: $detran-400;
      color: $detran-700;
    }
  }
}

@keyframes detranSearchBackdropIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes detranSearchPanelIn {
  from {
    opacity: 0;
    transform: translateY(-8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
</style>
