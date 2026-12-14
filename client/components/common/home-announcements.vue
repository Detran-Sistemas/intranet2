<template lang="pug">
  section.detran-home-mural-shortcut(v-if='totalCount > 0 || canPublish', aria-label='Central de Comunicados, Avisos e Enquetes')
    .detran-home-mural-shortcut__left
      .detran-home-mural-shortcut__icon(aria-hidden='true')
        v-icon(size='22' color='#33a65b') mdi-bullhorn
      .detran-home-mural-shortcut__text
        .detran-home-mural-shortcut__title-row
          h3.detran-home-mural-shortcut__title Central de Comunicados, Avisos e Enquetes
          span.detran-home-mural-shortcut__badge(:class='pendingAckCount > 0 ? "is-pending" : "is-read"')
            | {{ pendingAckCount > 0 ? (pendingAckCount + (pendingAckCount === 1 ? ' exige ciência' : ' exigem ciência')) : '✓ Tudo lido' }}
        p.detran-home-mural-shortcut__desc
          | Confira os avisos oficiais da Diretoria, RH e TI em um painel dedicado de leitura rápida.

    .detran-home-mural-shortcut__actions
      button.detran-home-mural-shortcut__new-btn(
        v-if='canPublish'
        type='button'
        @click='openNewModal'
      )
        v-icon(size='15' color='#206e3b') mdi-plus
        span Novo
      button.detran-home-mural-shortcut__cta(
        type='button'
        @click='openMuralModal'
      )
        v-icon(size='16' color='#ffffff') mdi-message-text-outline
        span Abrir Mural em Destaque
</template>

<script>
export default {
  name: 'HomeAnnouncements',
  data () {
    return {
      totalCount: 0,
      pendingAckCount: 0,
      canPublish: false
    }
  },
  mounted () {
    this.$root.$on('announcements-updated', this.onAnnouncementsUpdated)
    this.loadSummary()
  },
  beforeDestroy () {
    this.$root.$off('announcements-updated', this.onAnnouncementsUpdated)
  },
  methods: {
    onAnnouncementsUpdated (data) {
      if (!data || !data.ok) return
      this.canPublish = Boolean(data.canPublish)
      this.pendingAckCount = Number(data.pendingAckCount || 0)
      this.totalCount = Array.isArray(data.announcements) ? data.announcements.length : 0
    },
    async loadSummary () {
      try {
        const resp = await fetch('/api/detran/announcements', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        this.onAnnouncementsUpdated(data)
      } catch (err) {
        // Silent fallback
      }
    },
    openMuralModal () {
      this.$root.$emit('open-announcements-modal', { filter: 'all' })
    },
    openNewModal () {
      this.$root.$emit('open-new-announcement-modal')
    }
  }
}
</script>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

// Segue fielmente .links-list li e .interactive-card do design_system.html
.detran-home-mural-shortcut {
  margin: 0 0 1.5rem 0;
  padding: 1.25rem 1.5rem;
  border-radius: $radius-xl;
  background: $color-white;
  border: 1px solid rgba(0, 0, 0, 0.07);
  box-shadow: $shadow-soft;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  font-family: $font-family-base;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    transform: translateY(-2px);
    box-shadow: $shadow-interactive-hover;
    border-color: rgba($detran-500, 0.30);

    .detran-home-mural-shortcut__icon {
      transform: scale(1.05);
    }
    .detran-home-mural-shortcut__title {
      color: $detran-700;
    }
  }

  &__left {
    display: flex;
    align-items: center;
    gap: 14px;
    flex: 1 1 300px;
    min-width: 0;
  }

  &__icon {
    width: 44px;
    height: 44px;
    border-radius: 0.625rem;
    background: $detran-100;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: transform 0.25s ease;
  }

  &__text {
    min-width: 0;
    flex: 1;
  }

  &__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__title {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 700;
    color: $slate-800;
    letter-spacing: -0.01em;
    transition: color 0.2s ease;
  }

  &__badge {
    padding: 2px 8px;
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

  &__desc {
    margin: 4px 0 0;
    font-size: 0.8125rem;
    color: $slate-500;
    line-height: 1.45;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-left: auto;
    flex-shrink: 0;
  }

  &__new-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0.5rem 0.875rem;
    border-radius: $radius-md;
    background: $detran-50;
    border: 1px solid $detran-200;
    color: $detran-700;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.2s ease;

    &:hover {
      background: $detran-100;
    }
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 0.55rem 1.05rem;
    border-radius: $radius-md;
    background: $detran-600;
    color: #ffffff;
    border: none;
    font-family: $font-family-base;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
    box-shadow: $shadow-soft;
    transition: all 0.2s ease;

    &:hover {
      background: $detran-700;
      box-shadow: $shadow-float;
      transform: translateY(-1px);
    }
  }
}
</style>
