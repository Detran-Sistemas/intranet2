<template lang='pug'>
  v-card
    v-toolbar(flat, color='primary', dark, dense)
      .subtitle-1 {{ $t('admin:utilities.telemetryTitle') }}
    v-form
      v-card-text
        .subtitle-2 O que é telemetria?
        .body-2.mt-3 A telemetria permite melhorar o Wiki.js coletando dados básicos e anônimos sobre o uso e informações do servidor. #[br] Isso é totalmente opcional e #[strong nenhum] dado privado (conteúdo ou dados pessoais) é coletado.
        .body-2.mt-3 Para máxima privacidade, um ID aleatório é gerado durante a instalação para agrupar requisições anonimamente. Você pode redefini-lo abaixo a qualquer momento.
        v-divider.my-4
        .subtitle-2 O que é coletado?
        .body-2.mt-3 Quando ativada, apenas os seguintes dados são transmitidos:
        v-list
          v-list-item
            v-list-item-avatar: v-icon mdi-information-outline
            v-list-item-content
              v-list-item-title.body-2 Versão do Wiki.js instalada
              v-list-item-subtitle.caption: em ex: v2.0.123
          v-list-item
            v-list-item-avatar: v-icon mdi-information-outline
            v-list-item-content
              v-list-item-title.body-2 Informações básicas do sistema operacional
              v-list-item-subtitle.caption: em Plataforma (Linux, macOS ou Windows), núcleos de CPU e tipo de banco (PostgreSQL, MySQL, MariaDB, SQLite ou SQL Server)
          v-list-item
            v-list-item-avatar: v-icon mdi-information-outline
            v-list-item-content
              v-list-item-title.body-2 Dados de depuração de falhas
              v-list-item-subtitle.caption: em Rastreamento de pilha (stack trace) do erro
          v-list-item
            v-list-item-avatar: v-icon mdi-information-outline
            v-list-item-content
              v-list-item-title.body-2 Métricas de instalação
              v-list-item-subtitle.caption: em Etapa de instalação alcançada
        .body-2 Os dados de falhas são mantidos por no máximo 30 dias e os de instalação por 16 meses, sendo excluídos permanentemente após esse período.
        v-divider.my-4
        .subtitle-2 Para que é usada?
        .body-2.mt-3 A telemetria ajuda os desenvolvedores do Wiki.js principalmente a:
        v-list(dense)
          v-list-item
            v-list-item-avatar: v-icon mdi-chevron-right
            v-list-item-content: v-list-item-title: .body-2 Identificar falhas críticas rapidamente e corrigi-las em tempo hábil.
          v-list-item
            v-list-item-avatar: v-icon mdi-chevron-right
            v-list-item-content: v-list-item-title: .body-2 Compreender a taxa de atualização das instalações atuais.
          v-list-item
            v-list-item-avatar: v-icon mdi-chevron-right
            v-list-item-content: v-list-item-title: .body-2 Otimizar o desempenho e cenários de teste nos ambientes mais comuns.
        .body-2 Apenas desenvolvedores autorizados têm acesso. Os dados não são compartilhados com terceiros.
        v-divider.my-4
        .subtitle-2 Configurações
        .mt-3
          v-switch.mt-0(
            v-model='telemetry',
            label='Ativar Telemetria',
            color='primary',
            hint='Permitir que o Wiki.js envie dados anônimos de telemetria.',
            persistent-hint
          )
        v-divider.my-4
        .subtitle-2.mt-3.grey--text.text--darken-1 ID do Cliente
        .body-2.mt-2 {{clientId}}
      v-card-chin
        v-btn.px-3(depressed, color='success', @click='updateTelemetry')
          v-icon(left) mdi-chevron-right
          | Salvar Alterações
        v-spacer
        v-btn.px-3(outlined, color='grey', @click='resetClientId')
          v-icon(left) mdi-autorenew
          span Redefinir ID do Cliente

</template>

<script>
import _ from 'lodash'

import utilityTelemetryResetIdMutation from 'gql/admin/utilities/utilities-mutation-telemetry-resetid.gql'
import utilityTelemetrySetMutation from 'gql/admin/utilities/utilities-mutation-telemetry-set.gql'
import utilityTelemetryQuery from 'gql/admin/utilities/utilities-query-telemetry.gql'

export default {
  data() {
    return {
      telemetry: false,
      clientId: 'N/A'
    }
  },
  methods: {
    async updateTelemetry() {
      this.loading = true
      this.$store.commit(`loadingStart`, 'admin-utilities-telemetry-set')

      try {
        const respRaw = await this.$apollo.mutate({
          mutation: utilityTelemetrySetMutation,
          variables: {
            enabled: this.telemetry
          }
        })
        const resp = _.get(respRaw, 'data.system.setTelemetry.responseResult', {})
        if (resp.succeeded) {
          this.$store.commit('showNotification', {
            message: 'Telemetria atualizada com sucesso.',
            style: 'success',
            icon: 'check'
          })
        } else {
          throw new Error(resp.message)
        }
      } catch (err) {
        this.$store.commit('pushGraphError', err)
      }

      this.$store.commit(`loadingStop`, 'admin-utilities-telemetry-set')
      this.loading = false
    },
    async resetClientId() {
      this.loading = true
      this.$store.commit(`loadingStart`, 'admin-utilities-telemetry-resetid')

      try {
        const respRaw = await this.$apollo.mutate({
          mutation: utilityTelemetryResetIdMutation
        })
        const resp = _.get(respRaw, 'data.system.resetTelemetryClientId.responseResult', {})
        if (resp.succeeded) {
          this.$apollo.queries.telemetry.refetch()
          this.$store.commit('showNotification', {
            message: 'ID do cliente de telemetria redefinido com sucesso.',
            style: 'success',
            icon: 'check'
          })
        } else {
          throw new Error(resp.message)
        }
      } catch (err) {
        this.$store.commit('pushGraphError', err)
      }

      this.$store.commit(`loadingStop`, 'admin-utilities-telemetry-resetid')
      this.loading = false
    }
  },
  apollo: {
    telemetry: {
      query: utilityTelemetryQuery,
      fetchPolicy: 'network-only',
      manual: true,
      result ({ data }) {
        this.telemetry = _.get(data, 'system.info.telemetry', false)
        this.clientId = _.get(data, 'system.info.telemetryClientId', 'N/A')
      },
      watchLoading (isLoading) {
        this.$store.commit(`loading${isLoading ? 'Start' : 'Stop'}`, 'admin-utilities-telemetry-refresh')
      }
    }
  }
}
</script>

<style lang='scss'>

</style>
