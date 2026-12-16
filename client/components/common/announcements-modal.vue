<template lang="pug">
  div
    //- Modal Mural de Comunicados (Design System Detran-MG)
    v-dialog(
      v-model='dialogOpen'
      max-width='700'
      content-class='detran-mural-dialog'
      @keydown.esc='dialogOpen = false'
    )
      .detran-mural-modal
        //- Header Institucional com Gradiente Detran-MG (igual .detran-user-dropdown__header)
        .detran-mural-modal__header
          .detran-mural-modal__title-wrap
            .detran-mural-modal__icon
              v-icon(size='20' color='#ffffff') mdi-bullhorn
            div
              .detran-mural-modal__title-row
                h2.detran-mural-modal__title Comunicados
                span.detran-mural-modal__badge(:class='pendingAckCount > 0 ? "is-pending" : "is-read"')
                  | {{ pendingAckCount > 0 ? (pendingAckCount + (pendingAckCount === 1 ? ' ciência pendente' : ' ciências pendentes')) : '✓ Todos os avisos lidos' }}
              p.detran-mural-modal__subtitle Avisos oficiais, alertas e enquetes do Detran-MG

          .detran-mural-modal__header-actions
            button.detran-mural-modal__new-btn(
              v-if='canPublish'
              type='button'
              @click='openEditor(null)'
            )
              v-icon(size='14' color='#206e3b') mdi-plus
              span Novo
            a.detran-mural-modal__expand(
              href='/comunicados'
              title='Abrir mural completo em tela cheia'
            )
              v-icon(size='16' color='#ffffff') mdi-open-in-new
            button.detran-mural-modal__close(
              type='button'
              title='Fechar (Esc)'
              aria-label='Fechar mural de comunicados'
              @click='dialogOpen = false'
            )
              v-icon(size='18' color='#ffffff') mdi-close

        //- Filtros Enxutos
        .detran-mural-modal__filters
          button.detran-mural-modal__tab(
            v-for='tab in filterTabs'
            :key='tab.value'
            type='button'
            :class='tabClass(tab)'
            @click='selectedFilter = tab.value'
          )
            span.detran-mural-modal__tab-dot(v-if='tab.value === "critico"')
            span {{ tab.label }}

        //- Lista Scrollável em superfície $color-surface (#f8fafc)
        .detran-mural-modal__list
          v-progress-linear(v-if='loading', indeterminate, color='#33a65b', height='3', rounded, class='mb-3')

          .detran-mural-modal__empty(v-if='!loading && filteredAnnouncements.length === 0')
            p Nenhum comunicado encontrado neste filtro.

          template(v-else)
            announcement-card(
              v-for='item in filteredAnnouncements'
              :key='item.id'
              :item='item'
              :can-publish='canPublish'
              @ack='onAck'
              @react='onReact'
              @vote='onVote'
              @edit='openEditor'
              @engagement='openEngagement'
              @archive='onArchive'
              @reactivate='onReactivate'
            )

        //- Rodapé Limpo
        .detran-mural-modal__footer
          span.detran-mural-modal__brand Intranet do Detran-MG • Avisos Oficiais
          button.detran-mural-modal__done(type='button', @click='dialogOpen = false')
            | Ir para a Intranet

    //- Modal de Criação / Edição Simplificada
    announcement-editor-modal(
      v-model='editorOpen'
      :editing-item='editingItem'
      @saved='onSaved'
    )

    //- Modal de Relatório de Engajamento (Perfil Publicador)
    announcement-engagement-modal(
      v-model='engagementOpen'
      :announcement='engagementItem'
    )
</template>

<script>
import { get } from 'vuex-pathify'
import AnnouncementCard from './announcement-card.vue'
import AnnouncementEditorModal from './announcement-editor-modal.vue'
import AnnouncementEngagementModal from './announcement-engagement-modal.vue'

export default {
  name: 'AnnouncementsModal',
  components: {
    AnnouncementCard,
    AnnouncementEditorModal,
    AnnouncementEngagementModal
  },
  props: {
    autoOpenOnHome: { type: Boolean, default: false }
  },
  data () {
    return {
      dialogOpen: false,
      editorOpen: false,
      editingItem: null,
      engagementOpen: false,
      engagementItem: null,
      loading: false,
      canPublish: false,
      pendingAckCount: 0,
      announcements: [],
      selectedFilter: 'all',
      filterTabs: [
        { value: 'all', label: 'Todos' },
        { value: 'critico', label: 'Extremamente Urgente' },
        { value: 'urgente', label: 'Exigem Ciência' },
        { value: 'eventos', label: 'Enquetes & RH' }
      ]
    }
  },
  computed: {
    isAuthenticated: get('user/authenticated'),
    filteredAnnouncements () {
      return this.announcements.filter(item => {
        if (!item.isActive || !item.currentlyActive) return false
        if (this.selectedFilter === 'critico') return item.category === 'urgent_max'
        if (this.selectedFilter === 'urgente') return Boolean(item.requireAck)
        if (this.selectedFilter === 'eventos') {
          return item.category === 'event' || item.category === 'rh' || Boolean(item.poll)
        }
        return true
      })
    }
  },
  watch: {
    '$route.fullPath' () {
      if (this.isAuthenticated) {
        this.fetchAnnouncements(true)
      }
    }
  },
  mounted () {
    this.$root.$on('open-announcements-modal', this.handleOpenModal)
    this.$root.$on('open-new-announcement-modal', this.handleOpenNewModal)
    if (this.isAuthenticated) {
      this.fetchAnnouncements(true)
    }
  },
  beforeDestroy () {
    this.$root.$off('open-announcements-modal', this.handleOpenModal)
    this.$root.$off('open-new-announcement-modal', this.handleOpenNewModal)
  },
  methods: {
    tabClass (tab) {
      if (this.selectedFilter === tab.value) {
        return tab.value === 'critico' ? 'is-active-critical' : 'is-active'
      }
      return tab.value === 'critico' ? 'is-critical-idle' : ''
    },
    handleOpenModal (opts) {
      if (opts && opts.filter) {
        this.selectedFilter = opts.filter
      } else {
        this.selectedFilter = 'all'
      }
      this.dialogOpen = true
      this.fetchAnnouncements(false)
    },
    handleOpenNewModal () {
      if (!this.canPublish) return
      this.openEditor(null)
    },
    openEditor (item) {
      this.editingItem = item || null
      this.dialogOpen = false
      this.editorOpen = true
    },
    openEngagement (item) {
      if (!this.canPublish || !item) return
      this.engagementItem = item
      this.engagementOpen = true
    },
    async fetchAnnouncements (allowAutoOpen) {
      this.loading = true
      try {
        const resp = await fetch('/api/detran/announcements', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && data.ok) {
          this.canPublish = Boolean(data.canPublish)
          this.pendingAckCount = Number(data.pendingAckCount || 0)
          this.announcements = Array.isArray(data.announcements) ? data.announcements : []
          this.$root.$emit('announcements-updated', data)

          const hasUnackedUrgentMax = Boolean(data.urgentBanner)
          if (allowAutoOpen && hasUnackedUrgentMax) {
            this.selectedFilter = 'critico'
            this.dialogOpen = true
          }
        }
      } catch (err) {
        // Silent fallback
      } finally {
        this.loading = false
      }
    },
    async onAck (item) {
      try {
        const resp = await fetch(`/api/detran/announcements/${item.id}/ack`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({})
        })
        if (resp.ok) {
          await this.fetchAnnouncements(false)
        }
      } catch (err) {}
    },
    async onReact ({ id, emoji }) {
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
    async onVote ({ id, optionId }) {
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
    async onArchive (item) {
      try {
        const resp = await fetch(`/api/detran/announcements/${item.id}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (resp.ok) await this.fetchAnnouncements(false)
      } catch (err) {}
    },
    async onReactivate (item) {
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
        if (resp.ok) await this.fetchAnnouncements(false)
      } catch (err) {}
    },
    async onSaved () {
      this.selectedFilter = 'all'
      this.dialogOpen = true
      await this.fetchAnnouncements(false)
    }
  }
}
</script>

<style lang="scss">
.detran-mural-dialog {
  border-radius: 1rem !important;
  overflow: hidden;
  box-shadow: 0 18px 40px -10px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.08) !important;
}
</style>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

.detran-mural-modal {
  background: $color-surface;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  font-family: $font-family-base;

  &__header {
    background: linear-gradient(135deg, $detran-700 0%, $detran-900 100%);
    padding: 1rem 1.375rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }

  &__title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  &__icon {
    width: 42px;
    height: 42px;
    border-radius: $radius-lg;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.26);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  &__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: #ffffff;
    letter-spacing: -0.015em;
  }

  &__subtitle {
    margin: 2px 0 0;
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.8);
  }

  &__badge {
    padding: 2px 8px;
    border-radius: $radius-sm;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;

    &.is-pending {
      background: #fee2e2;
      color: #b91c1c;
    }
    &.is-read {
      background: rgba(255, 255, 255, 0.18);
      color: #e1f6e8;
    }
  }

  &__header-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  &__new-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 12px;
    border-radius: $radius-md;
    background: #ffffff;
    color: $detran-700;
    border: none;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: $shadow-soft;
    transition: all 0.2s ease;

    &:hover {
      background: $detran-50;
      transform: translateY(-1px);
    }
  }

  &__expand,
  &__close {
    width: 34px;
    height: 34px;
    border-radius: $radius-md;
    background: rgba(255, 255, 255, 0.12);
    border: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background 0.18s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.24);
    }
  }

  &__filters {
    background: $color-white;
    padding: 0.65rem 1.375rem;
    border-bottom: 1px solid $slate-200;
    display: flex;
    align-items: center;
    gap: 6px;
    overflow-x: auto;
    flex-shrink: 0;
  }

  &__tab {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 5px 12px;
    border-radius: $radius-md;
    background: transparent;
    border: none;
    color: $slate-600;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    white-space: nowrap;
    cursor: pointer;
    transition: all 0.18s ease;

    &:hover {
      background: $slate-100;
      color: $slate-800;
    }

    &.is-critical-idle {
      color: #b91c1c;
      &:hover {
        background: #fef2f2;
      }
    }

    &.is-active {
      background: $detran-600;
      color: #ffffff;
      box-shadow: $shadow-soft;
    }

    &.is-active-critical {
      background: #ef4444;
      color: #ffffff;
      box-shadow: $shadow-soft;

      .detran-mural-modal__tab-dot {
        background: #ffffff;
      }
    }
  }

  &__tab-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ef4444;
  }

  &__list {
    padding: 1.125rem 1.375rem;
    overflow-y: auto;
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  &__empty {
    background: $color-white;
    border: 1px dashed $slate-300;
    border-radius: $radius-xl;
    padding: 2rem;
    text-align: center;
    font-size: 0.8125rem;
    color: $slate-500;

    p {
      margin: 0;
    }
  }

  &__footer {
    background: $color-white;
    padding: 0.75rem 1.375rem;
    border-top: 1px solid $slate-200;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }

  &__brand {
    font-size: 11px;
    color: $slate-400;
  }

  &__done {
    padding: 7px 16px;
    border-radius: $radius-md;
    background: $slate-100;
    color: $slate-700;
    border: none;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: background 0.18s ease;

    &:hover {
      background: $slate-200;
    }
  }
}
</style>
