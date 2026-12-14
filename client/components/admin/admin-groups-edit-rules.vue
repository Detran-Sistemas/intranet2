<template lang="pug">
  v-card(flat)
    v-card-text(v-if='group.id === 1')
      v-alert.radius-7.mb-0(
        :class='$vuetify.theme.dark ? "grey darken-4" : "orange lighten-5"'
        color='orange darken-2'
        outlined
        icon='mdi-lock-outline'
        ) Este grupo tem acesso a tudo.
    template(v-else)
      v-card-title(:class='$vuetify.theme.dark ? `grey darken-3-d5` : ``')
        v-alert.radius-7.caption(
          :class='$vuetify.theme.dark ? `grey darken-3-d3` : `grey lighten-4`'
          color='grey'
          outlined
          icon='mdi-information'
          ) Você precisa ativar as permissões globais de conteúdo (na aba Permissões) para que as regras de página tenham efeito.
        v-spacer
        v-btn.mx-2(depressed, color='primary', @click='addRule')
          v-icon(left) mdi-plus
          | Adicionar Regra
        v-menu(
          right
          offset-y
          nudge-left='115'
          )
          template(v-slot:activator='{ on }')
            v-btn.is-icon(v-on='on', outlined, color='primary')
              v-icon mdi-dots-horizontal
          v-list(dense)
            v-list-item(@click='comingSoon')
              v-list-item-avatar
                v-icon mdi-application-import
              v-list-item-title Carregar Predefinição
            v-divider
            v-list-item(@click='comingSoon')
              v-list-item-avatar
                v-icon mdi-application-export
              v-list-item-title Salvar como Predefinição
            v-divider
            v-list-item(@click='comingSoon')
              v-list-item-avatar
                v-icon mdi-cloud-upload
              v-list-item-title Importar Regras
            v-divider
            v-list-item(@click='comingSoon')
              v-list-item-avatar
                v-icon mdi-cloud-download
              v-list-item-title Exportar Regras
      v-card-text(:class='$vuetify.theme.dark ? `grey darken-4-l5` : `white`')
        .rules
          .caption(v-if='group.pageRules.length === 0')
            em(:class='$vuetify.theme.dark ? `grey--text` : `blue-grey--text`') Este grupo ainda não possui regras de página.
          .rule(v-for='rule of group.pageRules', :key='rule.id')
            v-btn.ma-0.radius-4.rule-deny-btn(
              solo
              :color='rule.deny ? "red" : "green"'
              dark
              @click='rule.deny = !rule.deny'
              height='48'
              )
              v-icon(v-if='rule.deny') mdi-cancel
              v-icon(v-else) mdi-check-circle
            //- Roles
            v-select.ml-1(
              solo
              :items='roles'
              v-model='rule.roles'
              placeholder='Selecionar Permissão(ões)...'
              hide-details
              multiple
              chips
              deletable-chips
              small-chips
              height='48px'
              style='flex: 0 1 440px;'
              :menu-props='{ "maxHeight": 500 }'
              clearable
              dense
              )
              template(slot='selection', slot-scope='{ item, index }')
                v-chip.white--text.ml-0(v-if='index <= 1', small, label, :color='rule.deny ? `red` : `green`').caption {{ item.value }}
                v-chip.white--text.ml-0(v-if='index === 2', small, label, :color='rule.deny ? `red lighten-2` : `green lighten-2`').caption + {{ rule.roles.length - 2 }} mais
              template(slot='item', slot-scope='props')
                v-list-item-action(style='min-width: 30px;')
                  v-checkbox(
                    v-model='props.attrs.inputValue'
                    hide-details
                    color='primary'
                  )
                v-icon.mr-2(:color='rule.deny ? `red` : `green`') {{props.item.icon}}
                v-list-item-content
                  v-list-item-title.body-2 {{props.item.text}}
                v-chip.mr-2.grey--text(label, small, :color='$vuetify.theme.dark ? `grey darken-4` : `grey lighten-4`').caption {{props.item.value}}

            //- Match
            v-select.ml-1.mr-1(
              solo
              :items='matches'
              v-model='rule.match'
              placeholder='Correspondência...'
              hide-details
              height='48px'
              style='flex: 0 1 250px;'
              dense
              )
              template(slot='selection', slot-scope='{ item, index }')
                .body-2 {{item.text}}
              template(slot='item', slot-scope='data')
                v-list-item-avatar
                  v-avatar.white--text.radius-4(color='blue', size='30', tile) {{ data.item.icon }}
                v-list-item-content
                  v-list-item-title(v-html='data.item.text')
            //- Locales
            v-select.mr-1(
              :background-color='$vuetify.theme.dark ? `grey darken-3-d5` : `blue-grey lighten-5`'
              solo
              :items='locales'
              v-model='rule.locales'
              placeholder='Qualquer Idioma'
              item-value='code'
              item-text='name'
              multiple
              hide-details
              height='48px'
              dense
              :menu-props='{ "minWidth": 250 }'
              style='flex: 0 1 150px;'
              )
              template(slot='selection', slot-scope='{ item, index }')
                v-chip.white--text.ml-0(v-if='rule.locales.length === 1', small, label, :color='rule.deny ? `red` : `green`').caption {{ item.code.toUpperCase() }}
                v-chip.white--text.ml-0(v-else-if='index === 0', small, label, :color='rule.deny ? `red` : `green`').caption {{ rule.locales.length }} idiomas
              v-list-item(slot='prepend-item', @click='rule.locales = []')
                v-list-item-action(style='min-width: 30px;')
                  v-checkbox(
                    :input-value='rule.locales.length === 0'
                    hide-details
                    color='primary'
                    readonly
                  )
                v-icon.mr-2(:color='rule.deny ? `red` : `green`') mdi-earth
                v-list-item-content
                  v-list-item-title.body-2 Qualquer Idioma
              v-divider(slot='prepend-item')
              template(slot='item', slot-scope='props')
                v-list-item-action(style='min-width: 30px;')
                  v-checkbox(
                    v-model='props.attrs.inputValue'
                    hide-details
                    color='primary'
                  )
                v-icon.mr-2(:color='rule.deny ? `red` : `green`') mdi-web
                v-list-item-content
                  v-list-item-title.body-2 {{props.item.name}}
                v-chip.mr-2.grey--text(label, small, :color='$vuetify.theme.dark ? `grey darken-4` : `grey lighten-4`').caption {{props.item.code.toUpperCase()}}

            //- Path
            v-text-field(
              solo
              v-model='rule.path'
              label='Caminho'
              :prefix='(rule.match !== `END` && rule.match !== `TAG`) ? `/` : null'
              :placeholder='rule.match === `REGEX` ? `Expressão Regular` : rule.match === `TAG` ? `Etiqueta (Tag)` : `Caminho`'
              :suffix='rule.match === `REGEX` ? `/` : null'
              hide-details
              :color='$vuetify.theme.dark ? `grey` : `blue-grey`'
              )

            v-btn.ml-2(icon, @click='removeRule(rule.id)', small)
              v-icon(:color='$vuetify.theme.dark ? `grey` : `blue-grey`') mdi-close

        v-divider.mt-3
        .overline.py-3 Ordem das Regras
        .body-2.pl-3 As regras são aplicadas pela especificidade do caminho. Um caminho mais específico sempre sobrescreve um caminho mais amplo.
        .body-2.pl-5 Por exemplo, #[span.teal--text /geografia/paises] sobrescreve #[span.teal--text /geografia].
        .body-2.pl-3.pt-2 Quando duas regras possuem a mesma especificidade, a prioridade segue da menor para a maior:
        .body-2.pl-3.pt-1
          ul
            li
              strong Caminho começa com...
              em.caption.pl-1 (menor)
            li
              strong Caminho termina com...
            li
              strong Caminho corresponde à Regex...
            li
              strong Tag corresponde a...
            li
              strong Caminho é exatamente...
              em.caption.pl-1 (maior)
        .body-2.pl-3.pt-2 Quando duas regras têm a mesma especificidade E o mesmo tipo de correspondência, #[strong.red--text NEGAR] sempre prevalece sobre #[strong.green--text PERMITIR].
        v-divider.mt-3
        .overline.py-3 Expressões Regulares
        span Expressões consideradas inseguras ou que possam causar processamento exponencial serão rejeitadas ao salvar.

</template>

<script>
import _ from 'lodash'
import { customAlphabet } from 'nanoid/non-secure'

/* global siteLangs */

const nanoid = customAlphabet('1234567890abcdef', 10)

export default {
  props: {
    value: {
      type: Object,
      default: () => ({})
    }
  },
  data() {
    return {
      roles: [
        { text: 'Ler Páginas', value: 'read:pages', icon: 'mdi-file-eye-outline' },
        { text: 'Criar + Editar Páginas', value: 'write:pages', icon: 'mdi-file-plus-outline' },
        { text: 'Criar / Editar Rascunhos', value: 'write:drafts', icon: 'mdi-file-document-edit-outline' },
        { text: 'Revisar Rascunhos e Solicitar Ajustes', value: 'review:pages', icon: 'mdi-comment-check-outline' },
        { text: 'Aprovar e Publicar Páginas', value: 'approve:pages', icon: 'mdi-check-decagram' },
        { text: 'Publicar Comunicados', value: 'publish:comunicados', icon: 'mdi-bullhorn-outline' },
        { text: 'Renomear / Mover Páginas', value: 'manage:pages', icon: 'mdi-file-document-edit-outline' },
        { text: 'Excluir Páginas', value: 'delete:pages', icon: 'mdi-file-remove-outline' },
        { text: 'Visualizar Código-Fonte das Páginas', value: 'read:source', icon: 'mdi-code-tags' },
        { text: 'Visualizar Histórico das Páginas', value: 'read:history', icon: 'mdi-history' },
        { text: 'Ver / Usar Arquivos e Imagens', value: 'read:assets', icon: 'mdi-image-search-outline' },
        { text: 'Enviar Arquivos e Imagens', value: 'write:assets', icon: 'mdi-image-plus' },
        { text: 'Editar + Excluir Arquivos e Imagens', value: 'manage:assets', icon: 'mdi-image-size-select-large' },
        { text: 'Editar Scripts', value: 'write:scripts', icon: 'mdi-language-javascript' },
        { text: 'Editar Estilos (CSS)', value: 'write:styles', icon: 'mdi-language-css3' },
        { text: 'Ler Comentários', value: 'read:comments', icon: 'mdi-comment-search-outline' },
        { text: 'Criar Comentários', value: 'write:comments', icon: 'mdi-comment-plus-outline' },
        { text: 'Editar + Excluir Comentários', value: 'manage:comments', icon: 'mdi-comment-remove-outline' }
      ],
      matches: [
        { text: 'Caminho começa com...', value: 'START', icon: '/...' },
        { text: 'Caminho é exatamente...', value: 'EXACT', icon: '=' },
        { text: 'Caminho termina com...', value: 'END', icon: '.../' },
        { text: 'Caminho corresponde à Regex...', value: 'REGEX', icon: '$.*' },
        { text: 'Tag corresponde a...', value: 'TAG', icon: 'T' }
      ]
    }
  },
  computed: {
    group: {
      get() { return this.value },
      set(val) { this.$set('input', val) }
    },
    locales() { return siteLangs }
  },
  methods: {
    addRule(group) {
      this.group.pageRules.push({
        id: nanoid(),
        path: '',
        roles: [],
        match: 'START',
        deny: false,
        locales: []
      })
    },
    removeRule(ruleId) {
      this.group.pageRules.splice(_.findIndex(this.group.pageRules, ['id', ruleId]), 1)
    },
    comingSoon() {
      this.$store.commit('showNotification', {
        style: 'indigo',
        message: `Em breve...`,
        icon: 'directions_boat'
      })
    },
    dude (stuff) {
      console.info(stuff)
    }
  }
}
</script>

<style lang="scss">
.rules {
  background-color: mc('blue-grey', '50');
  border-radius: 4px;
  padding: 1rem;
  position: relative;

  @at-root .v-application.theme--dark & {
    background-color: mc('grey', '800');
  }
}

.rule {
  display: flex;
  background-color: mc('blue-grey', '100');
  border-radius: 4px;
  padding: .5rem;
  align-items: center;

  &-enter-active, &-leave-active {
    transition: all .5s ease;
  }
  &-enter, &-leave-to {
    opacity: 0;
  }

  @at-root .v-application.theme--dark & {
    background-color: mc('grey', '700');
  }

  & + .rule {
    margin-top: .5rem;
    position: relative;

    &::before {
      content: '+';
      position: absolute;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      display: flex;
      justify-content: center;
      align-items: center;
      font-weight: 600;
      color: mc('blue-grey', '700');
      font-size: 1.25rem;
      background-color: mc('blue-grey', '50');
      left: -2rem;
      top: -1.3rem;

      @at-root .v-application.theme--dark & {
        background-color: mc('grey', '800');
        color: mc('grey', '600');
      }
    }
  }

  .input-group + * {
    margin-left: .5rem;
  }
}
</style>
