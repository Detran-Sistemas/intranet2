<template lang="pug">
v-dialog(
  :value='value'
  @input='onDialogInput'
  max-width='780'
  scrollable
  content-class='detran-eng-dialog'
)
  v-card.detran-eng-modal(rounded='xl')
    //- Cabeçalho Institucional
    .detran-eng-modal__header
      .detran-eng-modal__title-wrap
        .detran-eng-modal__icon-box
          v-icon(size='20' color='#ffffff') mdi-chart-box-outline
        .detran-eng-modal__titles
          .detran-eng-modal__eyebrow Relatório de Engajamento • Perfil Publicador
          h2.detran-eng-modal__title {{ modalTitle }}
      .detran-eng-modal__header-actions
        button.detran-eng-modal__action-btn(
          type='button'
          title='Atualizar dados'
          :disabled='loading'
          @click='loadReport'
        )
          v-icon(size='16' color='#ffffff') mdi-refresh
        button.detran-eng-modal__csv-btn(
          v-if='report'
          type='button'
          title='Exportar relatório em CSV (Excel)'
          @click='exportCsv'
        )
          v-icon(size='15' color='#144835') mdi-file-delimited-outline
          span Exportar CSV
        button.detran-eng-modal__close-btn(
          type='button'
          title='Fechar'
          aria-label='Fechar relatório de engajamento'
          @click='close'
        )
          v-icon(size='18' color='#ffffff') mdi-close

    v-progress-linear(v-if='loading' indeterminate color='#288b4a' height='3')

    v-card-text.detran-eng-modal__body
      .detran-eng-modal__error(v-if='errorMsg')
        v-icon(size='18' color='#dc2626') mdi-alert-circle-outline
        span {{ errorMsg }}

      template(v-else-if='report')
        //- Resumo em KPIs
        .detran-eng-modal__kpis
          .detran-eng-modal__kpi
            .detran-eng-modal__kpi-label Ciências (ciclo atual)
            .detran-eng-modal__kpi-value.is-green {{ report.summary.ackCountCurrentCycle }}
            .detran-eng-modal__kpi-sub(v-if='report.summary.ackCountTotal > report.summary.ackCountCurrentCycle')
              | {{ report.summary.ackCountTotal }} no histórico total
          .detran-eng-modal__kpi
            .detran-eng-modal__kpi-label Reações registradas
            .detran-eng-modal__kpi-value {{ report.summary.reactionCount }}
            .detran-eng-modal__kpi-sub
              | 👍 {{ report.reactions.counts['👍'] || 0 }} · 👏 {{ report.reactions.counts['👏'] || 0 }} · 👀 {{ report.reactions.counts['👀'] || 0 }}
          .detran-eng-modal__kpi(v-if='report.poll')
            .detran-eng-modal__kpi-label Votos na enquete
            .detran-eng-modal__kpi-value.is-blue {{ report.summary.pollVoteCount }}
            .detran-eng-modal__kpi-sub Voto anônimo preservado
          .detran-eng-modal__kpi
            .detran-eng-modal__kpi-label Servidores únicos
            .detran-eng-modal__kpi-value {{ report.summary.uniqueEngagedUsers }}
            .detran-eng-modal__kpi-sub Com alguma interação

        //- Navegação por Abas
        .detran-eng-modal__tabs(role='tablist')
          button.detran-eng-modal__tab(
            type='button'
            role='tab'
            :aria-selected='activeTab === "acks" ? "true" : "false"'
            :class='{ "is-active": activeTab === "acks" }'
            @click='activeTab = "acks"'
          )
            v-icon(size='15') mdi-check-decagram-outline
            span Confirmações de Ciência
            span.detran-eng-modal__tab-num {{ report.acks.totalAllCycles }}

          button.detran-eng-modal__tab(
            type='button'
            role='tab'
            :aria-selected='activeTab === "reactions" ? "true" : "false"'
            :class='{ "is-active": activeTab === "reactions" }'
            @click='activeTab = "reactions"'
          )
            v-icon(size='15') mdi-emoticon-happy-outline
            span Reações
            span.detran-eng-modal__tab-num {{ report.reactions.total }}

          button.detran-eng-modal__tab(
            v-if='report.poll'
            type='button'
            role='tab'
            :aria-selected='activeTab === "poll" ? "true" : "false"'
            :class='{ "is-active": activeTab === "poll" }'
            @click='activeTab = "poll"'
          )
            v-icon(size='15') mdi-poll
            span Enquete (Anônima)
            span.detran-eng-modal__tab-num {{ report.poll.totalVotes }}

        //- ============================================================
        //- ABA 1: CONFIRMAÇÕES DE CIÊNCIA
        //- ============================================================
        .detran-eng-modal__section(v-if='activeTab === "acks"')
          .detran-eng-modal__toolbar
            .detran-eng-modal__search
              v-icon(size='15' color='#94a3b8') mdi-magnify
              input.detran-eng-modal__search-input(
                v-model='searchQuery'
                type='search'
                placeholder='Buscar por nome, cargo ou e-mail...'
                aria-label='Filtrar confirmações de ciência'
              )
            select.detran-eng-modal__select(
              v-if='report.acks.cycles.length > 1'
              v-model='selectedCycle'
              aria-label='Filtrar por ciclo de recorrência'
            )
              option(value='all') Todos os ciclos ({{ report.acks.totalAllCycles }})
              option(
                v-for='c in report.acks.cycles'
                :key='c'
                :value='c'
              ) {{ formatCycleLabel(c, report.acks.currentCycleKey) }}

          .detran-eng-modal__empty(v-if='filteredAcks.length === 0')
            v-icon(size='26' color='#94a3b8') mdi-account-check-outline
            p Nenhuma confirmação de ciência registrada para o filtro atual.

          .detran-eng-modal__list(v-else)
            .detran-eng-modal__row(
              v-for='(entry, idx) in filteredAcks'
              :key='"ack-" + entry.userId + "-" + entry.cycleKey + "-" + idx'
            )
              .detran-eng-modal__avatar {{ initials(entry.name) }}
              .detran-eng-modal__person
                .detran-eng-modal__name
                  span {{ entry.name }}
                  span.detran-eng-modal__role(v-if='entry.jobTitle')  • {{ entry.jobTitle }}
                .detran-eng-modal__email(v-if='entry.email') {{ entry.email }}
              .detran-eng-modal__row-meta
                span.detran-eng-modal__cycle-pill(v-if='report.acks.cycles.length > 1')
                  | {{ formatCycleLabel(entry.cycleKey, report.acks.currentCycleKey) }}
                span.detran-eng-modal__date {{ formatDateTime(entry.acknowledgedAt) }}

        //- ============================================================
        //- ABA 2: REAÇÕES
        //- ============================================================
        .detran-eng-modal__section(v-else-if='activeTab === "reactions"')
          .detran-eng-modal__toolbar
            .detran-eng-modal__emoji-pills
              button.detran-eng-modal__emoji-pill(
                type='button'
                :class='{ "is-active": selectedEmoji === "all" }'
                @click='selectedEmoji = "all"'
              ) Todas ({{ report.reactions.total }})
              button.detran-eng-modal__emoji-pill(
                v-for='emoji in reactionEmojis'
                :key='emoji'
                type='button'
                :class='{ "is-active": selectedEmoji === emoji }'
                @click='selectedEmoji = emoji'
              ) {{ emoji }} {{ report.reactions.counts[emoji] || 0 }}

            .detran-eng-modal__search
              v-icon(size='15' color='#94a3b8') mdi-magnify
              input.detran-eng-modal__search-input(
                v-model='searchQuery'
                type='search'
                placeholder='Buscar servidor...'
                aria-label='Filtrar reações'
              )

          .detran-eng-modal__empty(v-if='filteredReactions.length === 0')
            v-icon(size='26' color='#94a3b8') mdi-emoticon-neutral-outline
            p Nenhuma reação registrada para o filtro atual.

          .detran-eng-modal__list(v-else)
            .detran-eng-modal__row(
              v-for='(entry, idx) in filteredReactions'
              :key='"react-" + entry.userId + "-" + entry.emoji + "-" + idx'
            )
              .detran-eng-modal__avatar {{ initials(entry.name) }}
              .detran-eng-modal__person
                .detran-eng-modal__name
                  span {{ entry.name }}
                  span.detran-eng-modal__role(v-if='entry.jobTitle')  • {{ entry.jobTitle }}
                .detran-eng-modal__email(v-if='entry.email') {{ entry.email }}
              .detran-eng-modal__row-meta
                span.detran-eng-modal__emoji-badge {{ entry.emoji }}
                span.detran-eng-modal__date {{ formatDateTime(entry.createdAt) }}

        //- ============================================================
        //- ABA 3: ENQUETE (ESTRITAMENTE ANÔNIMA)
        //- ============================================================
        .detran-eng-modal__section(v-else-if='activeTab === "poll" && report.poll')
          .detran-eng-modal__privacy-banner(role='note')
            v-icon(size='18' color='#1d4ed8') mdi-shield-lock-outline
            div
              strong Voto anônimo preservado:
              span  os resultados abaixo são estritamente agregados. As escolhas individuais não são vinculadas nem exibidas junto aos participantes.

          .detran-eng-modal__poll-results
            .detran-eng-modal__poll-bar-item(
              v-for='opt in report.poll.options'
              :key='opt.id'
            )
              .detran-eng-modal__poll-bar-head
                span.detran-eng-modal__poll-opt-text {{ opt.text }}
                span.detran-eng-modal__poll-opt-stats
                  strong {{ opt.votes }}
                  |  {{ opt.votes === 1 ? 'voto' : 'votos' }} ({{ opt.percent }}%)
              .detran-eng-modal__poll-track
                .detran-eng-modal__poll-fill(:style='{ width: opt.percent + "%" }')

          .detran-eng-modal__participants-head
            h4.detran-eng-modal__sub-heading
              | Participantes da enquete ({{ report.poll.participants.length }})
            span.detran-eng-modal__sub-note Ordem alfabética • sem vínculo com opção votada

          .detran-eng-modal__toolbar(v-if='report.poll.participants.length > 0')
            .detran-eng-modal__search
              v-icon(size='15' color='#94a3b8') mdi-magnify
              input.detran-eng-modal__search-input(
                v-model='searchQuery'
                type='search'
                placeholder='Buscar participante...'
                aria-label='Filtrar participantes da enquete'
              )

          .detran-eng-modal__empty(v-if='filteredPollParticipants.length === 0')
            v-icon(size='26' color='#94a3b8') mdi-poll
            p Nenhum voto registrado ainda nesta enquete.

          .detran-eng-modal__list(v-else)
            .detran-eng-modal__row(
              v-for='p in filteredPollParticipants'
              :key='"poll-part-" + p.userId'
            )
              .detran-eng-modal__avatar {{ initials(p.name) }}
              .detran-eng-modal__person
                .detran-eng-modal__name
                  span {{ p.name }}
                  span.detran-eng-modal__role(v-if='p.jobTitle')  • {{ p.jobTitle }}
                .detran-eng-modal__email(v-if='p.email') {{ p.email }}
              .detran-eng-modal__row-meta
                span.detran-eng-modal__voted-pill
                  v-icon(size='12' color='#1d4ed8') mdi-check-circle-outline
                  span Participou

    v-divider
    v-card-actions.detran-eng-modal__footer
      span.detran-eng-modal__footer-note Dados de auditoria restritos ao perfil publicador.
      v-spacer
      v-btn(text color='#475569' @click='close') Fechar
</template>

<script>
import { REACTION_EMOJIS, getInitials } from '../../helpers/announcements'

function escapeCsvCell (val) {
  const raw = String(val === null || val === undefined ? '' : val).replace(/\r?\n/g, ' ')
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw
  return `"${neutralized.replace(/"/g, '""')}"`
}

export default {
  name: 'AnnouncementEngagementModal',
  props: {
    value: { type: Boolean, default: false },
    announcement: { type: Object, default: null }
  },
  data () {
    return {
      loading: false,
      errorMsg: '',
      report: null,
      activeTab: 'acks',
      searchQuery: '',
      selectedCycle: 'all',
      selectedEmoji: 'all',
      reactionEmojis: REACTION_EMOJIS
    }
  },
  computed: {
    modalTitle () {
      if (this.report && this.report.announcement && this.report.announcement.title) {
        return this.report.announcement.title
      }
      return (this.announcement && this.announcement.title) || 'Comunicado'
    },
    filteredAcks () {
      if (!this.report || !this.report.acks) return []
      const q = (this.searchQuery || '').trim().toLowerCase()
      return this.report.acks.entries.filter(entry => {
        if (this.selectedCycle !== 'all' && entry.cycleKey !== this.selectedCycle) {
          return false
        }
        if (q) {
          const hay = `${entry.name} ${entry.email} ${entry.jobTitle}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
    },
    filteredReactions () {
      if (!this.report || !this.report.reactions) return []
      const q = (this.searchQuery || '').trim().toLowerCase()
      return this.report.reactions.entries.filter(entry => {
        if (this.selectedEmoji !== 'all' && entry.emoji !== this.selectedEmoji) {
          return false
        }
        if (q) {
          const hay = `${entry.name} ${entry.email} ${entry.jobTitle}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
    },
    filteredPollParticipants () {
      if (!this.report || !this.report.poll) return []
      const q = (this.searchQuery || '').trim().toLowerCase()
      return this.report.poll.participants.filter(entry => {
        if (q) {
          const hay = `${entry.name} ${entry.email} ${entry.jobTitle}`.toLowerCase()
          if (!hay.includes(q)) return false
        }
        return true
      })
    }
  },
  watch: {
    value (opened) {
      if (opened) {
        this.resetFilters()
        this.loadReport()
      }
    },
    announcement (nextVal) {
      if (this.value && nextVal && nextVal.id) {
        this.resetFilters()
        this.loadReport()
      }
    },
    activeTab () {
      this.searchQuery = ''
    }
  },
  methods: {
    initials (name) {
      return getInitials(name)
    },
    onDialogInput (val) {
      if (!val) this.close()
    },
    close () {
      this.$emit('input', false)
    },
    resetFilters () {
      this.searchQuery = ''
      this.selectedCycle = 'all'
      this.selectedEmoji = 'all'
      this.activeTab = 'acks'
      this.errorMsg = ''
    },
    formatDateTime (iso) {
      if (!iso) return '—'
      const dt = new Date(iso)
      if (Number.isNaN(dt.getTime())) return '—'
      return dt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    },
    formatCycleLabel (cycleKey, currentKey) {
      if (cycleKey === 'single') return 'Ciclo único'
      return cycleKey === currentKey ? `${cycleKey} (atual)` : cycleKey
    },
    async loadReport () {
      if (!this.announcement || !this.announcement.id) return
      this.loading = true
      this.errorMsg = ''
      try {
        const resp = await fetch(`/api/detran/announcements/${this.announcement.id}/engagement`, {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        const data = await resp.json()
        if (!resp.ok || !data.ok) {
          this.errorMsg = (data && data.error) || 'Não foi possível carregar o relatório de engajamento.'
          this.report = null
          return
        }
        this.report = data.report
        if (!this.report.announcement.requireAck && this.report.acks.totalAllCycles === 0) {
          if (this.report.poll) {
            this.activeTab = 'poll'
          } else if (this.report.reactions.total > 0) {
            this.activeTab = 'reactions'
          }
        }
      } catch (err) {
        this.errorMsg = 'Erro de conexão ao consultar o relatório de engajamento.'
        this.report = null
      } finally {
        this.loading = false
      }
    },
    exportCsv () {
      if (!this.report) return
      const lines = []
      const pushRow = cols => lines.push(cols.map(escapeCsvCell).join(';'))

      pushRow(['Relatório de Engajamento - Intranet Detran-MG'])
      pushRow(['Comunicado', this.report.announcement.title])
      pushRow(['Ciências (ciclo atual)', this.report.summary.ackCountCurrentCycle])
      pushRow(['Reações totais', this.report.summary.reactionCount])
      if (this.report.poll) {
        pushRow(['Votos na enquete (voto anônimo)', this.report.summary.pollVoteCount])
      }
      lines.push('')

      pushRow(['=== CONFIRMAÇÕES DE CIÊNCIA ==='])
      pushRow(['Nome', 'E-mail', 'Cargo', 'Ciclo', 'Data/Hora'])
      this.report.acks.entries.forEach(e => {
        pushRow([e.name, e.email, e.jobTitle, e.cycleKey, this.formatDateTime(e.acknowledgedAt)])
      })
      lines.push('')

      pushRow(['=== REAÇÕES ==='])
      pushRow(['Nome', 'E-mail', 'Cargo', 'Reação', 'Data/Hora'])
      this.report.reactions.entries.forEach(e => {
        pushRow([e.name, e.email, e.jobTitle, e.emoji, this.formatDateTime(e.createdAt)])
      })

      if (this.report.poll) {
        lines.push('')
        pushRow(['=== ENQUETE (RESULTADOS AGREGADOS - VOTO ANÔNIMO) ==='])
        pushRow(['Opção', 'Votos', 'Percentual'])
        this.report.poll.options.forEach(opt => {
          pushRow([opt.text, opt.votes, `${opt.percent}%`])
        })
        lines.push('')
        pushRow(['=== PARTICIPANTES DA ENQUETE (ORDEM ALFABÉTICA - SEM VÍNCULO COM OPÇÃO) ==='])
        pushRow(['Nome', 'E-mail', 'Cargo'])
        this.report.poll.participants.forEach(p => {
          pushRow([p.name, p.email, p.jobTitle])
        })
      }

      const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `engajamento-comunicado-${this.report.announcement.id}.csv`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    }
  }
}
</script>

<style lang="scss">
.detran-eng-dialog {
  border-radius: 1rem !important;
  overflow: hidden;
  box-shadow: 0 20px 44px -12px rgba(15, 23, 42, 0.25) !important;
}
</style>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

.detran-eng-modal {
  font-family: $font-family-base;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 1rem 1.35rem;
    background: linear-gradient(135deg, $detran-700 0%, $detran-900 100%);
  }

  &__title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    flex: 1 1 280px;
  }

  &__icon-box {
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.24);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__titles {
    min-width: 0;
  }

  &__eyebrow {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #bbf7d0;
  }

  &__title {
    margin: 2px 0 0;
    font-size: 1rem;
    font-weight: 800;
    color: #ffffff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__header-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__action-btn,
  &__close-btn {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.12);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    &:hover {
      background: rgba(255, 255, 255, 0.22);
    }
  }

  &__csv-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 11px;
    border-radius: 8px;
    border: none;
    background: #eef8f1;
    color: #144835;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;

    &:hover {
      background: #ffffff;
    }
  }

  &__body {
    padding: 1.25rem 1.35rem !important;
    background: #ffffff;
  }

  &__error {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 12px 14px;
    border-radius: 10px;
    background: #fef2f2;
    border: 1px solid #fecaca;
    color: #b91c1c;
    font-size: 0.85rem;
    font-weight: 600;
  }

  &__kpis {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin-bottom: 1.15rem;
  }

  &__kpi {
    padding: 12px 14px;
    border-radius: 12px;
    background: $slate-50;
    border: 1px solid $slate-200;
  }

  &__kpi-label {
    font-size: 0.7rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: $slate-500;
  }

  &__kpi-value {
    margin-top: 4px;
    font-size: 1.45rem;
    font-weight: 800;
    color: $slate-900;
    line-height: 1.1;

    &.is-green { color: $detran-700; }
    &.is-blue { color: #1d4ed8; }
  }

  &__kpi-sub {
    margin-top: 4px;
    font-size: 0.72rem;
    color: $slate-500;
  }

  &__tabs {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    padding-bottom: 10px;
    margin-bottom: 14px;
    border-bottom: 1px solid $slate-200;
  }

  &__tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 12px;
    border-radius: 999px;
    border: 1px solid $slate-200;
    background: $slate-50;
    color: $slate-700;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover {
      border-color: $detran-500;
      color: $detran-800;
    }

    &.is-active {
      background: #eef8f1;
      border-color: $detran-600;
      color: $detran-800;
    }
  }

  &__tab-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.08);
    font-size: 0.7rem;
    font-weight: 800;
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 12px;
  }

  &__search {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 220px;
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid $slate-200;
    background: $slate-50;

    &:focus-within {
      border-color: $detran-500;
      background: #ffffff;
    }
  }

  &__search-input {
    border: none;
    outline: none;
    background: transparent;
    width: 100%;
    font-size: 0.8rem;
    color: $slate-800;
  }

  &__select {
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid $slate-200;
    background: #ffffff;
    color: $slate-700;
    font-size: 0.78rem;
    font-weight: 600;
  }

  &__emoji-pills {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__emoji-pill {
    padding: 5px 10px;
    border-radius: 999px;
    border: 1px solid $slate-200;
    background: #ffffff;
    color: $slate-700;
    font-size: 0.76rem;
    font-weight: 600;
    cursor: pointer;

    &.is-active {
      background: #eef8f1;
      border-color: $detran-600;
      color: $detran-800;
    }
  }

  &__empty {
    padding: 28px 16px;
    text-align: center;
    border-radius: 12px;
    border: 1px dashed $slate-300;
    background: $slate-50;
    color: $slate-500;
    font-size: 0.84rem;

    p {
      margin: 8px 0 0;
    }
  }

  &__list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 9px 12px;
    border-radius: 10px;
    border: 1px solid $slate-200;
    background: #ffffff;
  }

  &__avatar {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    background: #eef8f1;
    border: 1px solid #ccebd7;
    color: #144835;
    font-size: 0.74rem;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__person {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__name {
    font-size: 0.84rem;
    font-weight: 700;
    color: $slate-900;
  }

  &__role {
    font-weight: 500;
    color: $slate-500;
    font-size: 0.76rem;
  }

  &__email {
    font-size: 0.74rem;
    color: $slate-500;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__row-meta {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  &__cycle-pill {
    padding: 2px 8px;
    border-radius: 999px;
    background: $slate-100;
    color: $slate-600;
    font-size: 0.7rem;
    font-weight: 700;
  }

  &__emoji-badge {
    font-size: 1.05rem;
  }

  &__date {
    font-size: 0.74rem;
    font-weight: 600;
    color: $slate-500;
    white-space: nowrap;
  }

  &__privacy-banner {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 14px;
    border-radius: 10px;
    background: #eff6ff;
    border: 1px solid #bfdbfe;
    color: #1e3a8a;
    font-size: 0.8rem;
    line-height: 1.45;
    margin-bottom: 14px;
  }

  &__poll-results {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-bottom: 18px;
  }

  &__poll-bar-item {
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid $slate-200;
    background: $slate-50;
  }

  &__poll-bar-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 6px;
  }

  &__poll-opt-text {
    font-size: 0.84rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__poll-opt-stats {
    font-size: 0.78rem;
    color: $slate-600;
    white-space: nowrap;
  }

  &__poll-track {
    height: 8px;
    border-radius: 999px;
    background: $slate-200;
    overflow: hidden;
  }

  &__poll-fill {
    height: 100%;
    border-radius: 999px;
    background: linear-gradient(90deg, $detran-500 0%, $detran-700 100%);
    transition: width 0.3s ease;
  }

  &__participants-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 10px;
  }

  &__sub-heading {
    margin: 0;
    font-size: 0.86rem;
    font-weight: 800;
    color: $slate-800;
  }

  &__sub-note {
    font-size: 0.72rem;
    color: $slate-500;
  }

  &__voted-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    background: #eff6ff;
    color: #1d4ed8;
    font-size: 0.72rem;
    font-weight: 700;
  }

  &__footer {
    padding: 10px 20px !important;
    background: $slate-50;
  }

  &__footer-note {
    font-size: 0.74rem;
    color: $slate-500;
  }
}
</style>
