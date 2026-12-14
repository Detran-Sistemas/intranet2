<template lang="pug">
  button.detran-mural-trigger(
    type='button'
    :class='{ "has-pending": pendingAckCount > 0 }'
    title='Abrir Mural de Comunicados'
    aria-label='Abrir Mural de Comunicados'
    @click='openModal'
  )
    span.detran-mural-trigger__dot-wrap(aria-hidden='true')
      span.detran-mural-trigger__ping(v-if='pendingAckCount > 0')
      span.detran-mural-trigger__dot(:class='pendingAckCount > 0 ? "is-red" : "is-green"')
    v-icon(size='16' :color='pendingAckCount > 0 ? "#b45309" : "#288b4a"') mdi-bullhorn
    span.detran-mural-trigger__label Mural de Comunicados
    span.detran-mural-trigger__badge(:class='pendingAckCount > 0 ? "is-pending" : "is-read"')
      | {{ pendingAckCount > 0 ? (pendingAckCount + (pendingAckCount === 1 ? ' pendente' : ' pendentes')) : 'Tudo lido' }}
</template>

<script>
export default {
  name: 'AnnouncementsTriggerBtn',
  data () {
    return {
      pendingAckCount: 0
    }
  },
  mounted () {
    this.$root.$on('announcements-updated', this.onAnnouncementsUpdated)
  },
  beforeDestroy () {
    this.$root.$off('announcements-updated', this.onAnnouncementsUpdated)
  },
  methods: {
    onAnnouncementsUpdated (data) {
      if (data && typeof data.pendingAckCount === 'number') {
        this.pendingAckCount = data.pendingAckCount
      }
    },
    openModal () {
      this.$root.$emit('open-announcements-modal', { filter: 'all' })
    }
  }
}
</script>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

// Segue exatamente os botões de vidro do header em design_system.html (.glass-panel + rounded-xl + shadow-soft)
.detran-mural-trigger {
  @include glass-panel;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 42px;
  padding: 0 14px;
  border-radius: $radius-lg;
  border: 1px solid rgba(226, 232, 240, 0.85);
  color: $slate-700;
  font-family: $font-family-base;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: $shadow-float;
  transition: $transition-base;
  white-space: nowrap;

  &:hover {
    background: #ffffff;
    border-color: $detran-200;
    color: $detran-700;
    transform: translateY(-1px);
  }

  &.has-pending {
    background: rgba(255, 251, 235, 0.92);
    border-color: #fde68a;
    color: #b45309;

    &:hover {
      background: #fffbeb;
      border-color: #f59e0b;
    }
  }

  &__dot-wrap {
    position: relative;
    display: inline-flex;
    width: 9px;
    height: 9px;
    flex-shrink: 0;
  }

  &__ping {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: #ef4444;
    opacity: 0.75;
    animation: detranTriggerPing 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;
  }

  &__dot {
    position: relative;
    display: inline-flex;
    width: 9px;
    height: 9px;
    border-radius: 50%;

    &.is-red {
      background: #ef4444;
    }
    &.is-green {
      background: $detran-500;
    }
  }

  &__label {
    @media (max-width: 900px) {
      display: none;
    }
  }

  &__badge {
    padding: 2px 8px;
    border-radius: $radius-full;
    font-size: 10px;
    font-weight: 700;

    &.is-pending {
      background: #ef4444;
      color: #ffffff;
    }
    &.is-read {
      background: $detran-50;
      color: $detran-700;
    }
  }
}

@keyframes detranTriggerPing {
  75%, 100% {
    transform: scale(2);
    opacity: 0;
  }
}
</style>
