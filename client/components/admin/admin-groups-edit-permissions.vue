<template lang="pug">
  v-card(flat)
    v-container.px-3.pb-3.pt-3(fluid, grid-list-md)
      v-layout(row, wrap)
        v-flex(xs12, v-if='group.isSystem')
          v-alert.radius-7.mb-0(
            color='orange darken-2'
            :class='$vuetify.theme.dark ? "grey darken-4" : "orange lighten-5"'
            outlined
            :value='true'
            icon='mdi-lock-outline'
            ) Este é um grupo do sistema. Algumas permissões não podem ser modificadas.
        v-flex(xs12, md6, lg4, v-for='pmGroup in permissions', :key='pmGroup.category')
          v-card.md2(flat, :class='$vuetify.theme.dark ? "grey darken-3-d5" : "grey lighten-5"')
            .overline.px-5.pt-5.pb-3.grey--text.text--darken-2 {{pmGroup.category}}
            v-card-text.pt-0
              template(v-for='(pm, idx) in pmGroup.items')
                v-checkbox.pt-0(
                  style='justify-content: space-between;'
                  :key='pm.permission'
                  :label='pm.permission'
                  :hint='pm.hint'
                  persistent-hint
                  color='primary'
                  v-model='group.permissions'
                  :value='pm.permission'
                  :append-icon='pm.warning ? "mdi-alert" : null',
                  :disabled='(group.isSystem && pm.restrictedForSystem) || group.id === 1 || pm.disabled'
                )
                v-divider.mt-3(v-if='idx < pmGroup.items.length - 1')
</template>

<script>
export default {
  props: {
    value: {
      type: Object,
      default: () => ({})
    }
  },
  data() {
    return {
      permissions: [
        {
          category: 'Workflow & Governança',
          items: [
            {
              permission: 'write:drafts',
              hint: 'Pode redigir, salvar e submeter rascunhos para validação',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'review:pages',
              hint: 'Pode revisar rascunhos, adicionar sugestões no texto e devolver para ajustes',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'approve:pages',
              hint: 'Pode aprovar etapas do workflow e publicar documentos normativos',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'publish:comunicados',
              hint: 'Perfil dedicado para publicar, editar e arquivar comunicados (incluindo Máxima Urgência e recorrentes)',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            }
          ]
        },
        {
          category: 'Conteúdo',
          items: [
            {
              permission: 'read:pages',
              hint: 'Pode visualizar páginas, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: false,
              disabled: false
            },
            {
              permission: 'write:pages',
              hint: 'Pode criar / editar páginas, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:pages',
              hint: 'Pode mover páginas existentes, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'delete:pages',
              hint: 'Pode excluir páginas existentes, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'write:styles',
              hint: 'Pode inserir estilos CSS nas páginas, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'write:scripts',
              hint: 'Pode inserir JavaScript nas páginas, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'read:source',
              hint: 'Pode visualizar o código-fonte das páginas, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: false,
              disabled: false
            },
            {
              permission: 'read:history',
              hint: 'Pode visualizar o histórico das páginas, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: false,
              disabled: false
            },
            {
              permission: 'read:assets',
              hint: 'Pode visualizar / usar arquivos e imagens, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: false,
              disabled: false
            },
            {
              permission: 'write:assets',
              hint: 'Pode enviar novos arquivos e imagens, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:assets',
              hint: 'Pode editar e excluir arquivos e imagens existentes, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'read:comments',
              hint: 'Pode visualizar comentários, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: false,
              disabled: false
            },
            {
              permission: 'write:comments',
              hint: 'Pode publicar novos comentários, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: false,
              disabled: false
            },
            {
              permission: 'manage:comments',
              hint: 'Pode editar e excluir comentários existentes, conforme especificado nas Regras de Página',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            }
          ]
        },
        {
          category: 'Usuários',
          items: [
            {
              permission: 'write:users',
              hint: 'Pode criar ou autorizar novos usuários, mas não modificar os existentes. Pode vincular apenas a grupos não administrativos',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:users',
              hint: 'Pode criar, autorizar e modificar QUALQUER usuário. Pode vincular apenas a grupos não administrativos',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'write:groups',
              hint: 'Pode gerenciar grupos e definir permissões de CONTEÚDO / regras de página. Pode vincular usuários apenas a grupos não administrativos',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:groups',
              hint: 'Pode gerenciar grupos e definir QUAISQUER permissões (exceto manage:system) / regras de página. Pode vincular usuários a QUAISQUER grupos (exceto grupos com permissão manage:system)',
              warning: true,
              restrictedForSystem: true,
              disabled: false
            }
          ]
        },
        {
          category: 'Administração',
          items: [
            {
              permission: 'manage:navigation',
              hint: 'Pode gerenciar a navegação do portal',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:theme',
              hint: 'Pode gerenciar e modificar temas',
              warning: false,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:api',
              hint: 'Pode gerar e revogar chaves de API',
              warning: true,
              restrictedForSystem: true,
              disabled: false
            },
            {
              permission: 'manage:system',
              hint: 'Pode gerenciar e acessar tudo. Administrador raiz',
              warning: true,
              restrictedForSystem: true,
              disabled: true

            }
          ]
        }
      ]
    }
  },
  computed: {
    group: {
      get() { return this.value },
      set(val) { this.$set('input', val) }
    }
  }
}
</script>
