<template lang='pug'>
  .editor-redirect
    .editor-redirect-main
      .editor-redirect-editor
        v-container.px-2.pt-1(fluid)
          v-row(dense)
            v-col(
              cols='12'
              lg='8'
              offset-lg='2'
              xl='6'
              offset-xl='3'
              )
              v-card.pt-2
                v-card-text
                  .pb-1
                    .subtitle-2.primary--text Quando um usuário acessar esta página
                    .caption.grey--text.text--darken-1 e atender a uma destas regras...
                  v-timeline(dense)
                    v-slide-x-reverse-transition(group, hide-on-leave)
                      v-timeline-item(
                        key='cond-add-new'
                        hide-dot
                        )
                        v-btn(
                          color='primary'
                          @click=''
                          )
                          v-icon(left) mdi-plus
                          span Adicionar Regra Condicional
                      v-timeline-item(
                        key='cond-none'
                        small
                        color='grey'
                        )
                        v-card.grey.lighten-5(flat)
                          v-card-text
                            .body-2: strong Nenhuma regra condicional
                            em Adicione regras condicionais para direcionar usuários a outra página conforme o grupo.
                      v-timeline-item(
                        key='cond-rule-1'
                        small
                        color='primary'
                        )
                        v-card.blue-grey.lighten-5(flat)
                          v-card-text
                            .d-flex.align-center
                              .body-2: strong Usuário é membro de qualquer um destes grupos:
                              v-select.ml-3(
                                color='primary'
                                :items='groups'
                                item-text='name'
                                item-value='id'
                                multiple
                                solo
                                flat
                                hide-details
                                dense
                                chips
                                small-chips
                                )
                            v-divider.my-3
                            .d-flex.align-center
                              .body-2.mr-3 então redirecionar para
                              v-btn-toggle.mr-3(
                                v-model='fallbackMode'
                                mandatory
                                color='primary'
                                borderless
                                dense
                                )
                                v-btn.text-none(value='page') Página
                                v-btn.text-none(value='url') URL Externa
                              v-btn.mr-3(
                                v-if='fallbackMode === `page`'
                                color='primary'
                                )
                                v-icon(left) mdi-magnify
                                span Selecionar Página...
                              v-text-field(
                                v-if='fallbackMode === `url`'
                                label='URL Externa'
                                outlined
                                hint='Obrigatório - Endereço de destino'
                                hide-details
                                v-model='fallbackUrl'
                                dense
                                single-line
                              )
                  v-divider.mb-5
                  .subtitle-2.primary--text Caso contrário, redirecionar para...
                  .caption.grey--text.text--darken-1.pb-2 Esta regra padrão é obrigatória e será usada se nenhuma regra condicional acima se aplicar.
                  .d-flex.align-center
                    v-btn-toggle.mr-3(
                      v-model='fallbackMode'
                      mandatory
                      color='primary'
                      borderless
                      dense
                      )
                      v-btn.text-none(value='page') Página
                      v-btn.text-none(value='url') URL Externa
                    v-btn.mr-3(
                      v-if='fallbackMode === `page`'
                      color='primary'
                      )
                      v-icon(left) mdi-magnify
                      span Selecionar Página...
                    v-text-field(
                      v-if='fallbackMode === `url`'
                      label='URL Externa'
                      outlined
                      hint='Obrigatório - Endereço de destino'
                      hide-details
                      v-model='fallbackUrl'
                      dense
                      single-line
                    )

    v-system-bar.editor-redirect-sysbar(dark, status, color='grey darken-3')
      .caption.editor-redirect-sysbar-locale {{locale.toUpperCase()}}
      .caption.px-3 /{{path}}
      template(v-if='$vuetify.breakpoint.mdAndUp')
        v-spacer
        .caption Redirect
        v-spacer
        .caption 0 rules
</template>

<script>
import _ from 'lodash'
import gql from 'graphql-tag'
import { v4 as uuid } from 'uuid'
import { get, sync } from 'vuex-pathify'

export default {
  data() {
    return {
      fallbackMode: 'page',
      fallbackUrl: 'https://'
    }
  },
  computed: {
    isMobile() {
      return this.$vuetify.breakpoint.smAndDown
    },
    locale: get('page/locale'),
    path: get('page/path'),
    mode: get('editor/mode'),
    activeModal: sync('editor/activeModal')
  },
  methods: {
  },
  mounted() {
    this.$store.set('editor/editorKey', 'redirect')

    if (this.mode === 'create') {
      this.$store.set('editor/content', '<h1>Title</h1>\n\n<p>Some text here</p>')
    }
  },
  apollo: {
    groups: {
      query: gql`
        {
          groups {
            list {
              id
              name
            }
          }
        }
      `,
      fetchPolicy: 'network-only',
      update: (data) => data.groups.list,
      watchLoading (isLoading) {
        this.$store.commit(`loading${isLoading ? 'Start' : 'Stop'}`, 'editor-redirect-groups')
      }
    }
  }
}
</script>

<style lang='scss'>
$editor-height: calc(100vh - 64px - 24px);
$editor-height-mobile: calc(100vh - 56px - 16px);

.editor-redirect {
  &-main {
    display: flex;
    width: 100%;
  }

  &-editor {
    background-color: darken(mc('grey', '100'), 4.5%);
    flex: 1 1 50%;
    display: block;
    height: $editor-height;
    position: relative;

    @at-root .theme--dark & {
      background-color: darken(mc('grey', '900'), 4.5%);
    }
  }

  &-sidebar {
    width: 200px;
  }

  &-sysbar {
    padding-left: 0 !important;

    &-locale {
      background-color: rgba(255,255,255,.25);
      display:inline-flex;
      padding: 0 12px;
      height: 24px;
      width: 63px;
      justify-content: center;
      align-items: center;
    }
  }

}
</style>
