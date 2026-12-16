<template lang="pug">
  transition(name='detran-banner-fade')
    .detran-urgent-strip(
      v-if='banner'
      :class='{ "is-glass": glass }'
      role='alert'
      aria-live='assertive'
      @click='openUrgentInModal'
    )
      .detran-urgent-strip__left
        .detran-urgent-strip__icon-box(aria-hidden='true')
          v-icon(size='22' color='#ef4444') mdi-alarm-light
          span.detran-urgent-strip__ping(v-if='!banner.acknowledged')
          span.detran-urgent-strip__dot(v-if='!banner.acknowledged')
        .detran-urgent-strip__info
          .detran-urgent-strip__meta
            span.detran-urgent-strip__pill Extremamente Urgente
            span.detran-urgent-strip__acked-pill(v-if='banner.acknowledged')
              v-icon(size='12' color='#15803d') mdi-check-circle
              span Ciente
            span.detran-urgent-strip__author
              | Emitido por #[strong {{ banner.senderLabel || 'Comunicação Interna' }}]
              template(v-if='banner.senderRole')  • {{ banner.senderRole }}
            span.detran-urgent-strip__rec(v-if='recurrenceSummary')
              v-icon(size='12' color='#b91c1c') mdi-repeat
              | {{ recurrenceSummary }}
          h2.detran-urgent-strip__title {{ banner.title }}

      .detran-urgent-strip__right
        button.detran-urgent-strip__cta(
          type='button'
          @click.stop='openUrgentInModal'
        )
          v-icon(size='15' color='#ffffff') mdi-bullhorn
          span Ler Comunicado
</template>

<script>
import { formatRecurrenceSummary } from '../../helpers/announcements'

export default {
  name: 'UrgentBanner',
  props: {
    showAcknowledged: { type: Boolean, default: false },
    glass: { type: Boolean, default: false }
  },
  data () {
    return {
      banner: null
    }
  },
  computed: {
    recurrenceSummary () {
      return this.banner ? formatRecurrenceSummary(this.banner) : ''
    }
  },
  mounted () {
    this.$root.$on('announcements-updated', this.onAnnouncementsUpdated)
    this.fetchBanner()
  },
  beforeDestroy () {
    this.$root.$off('announcements-updated', this.onAnnouncementsUpdated)
  },
  methods: {
    onAnnouncementsUpdated (data) {
      if (!data || !data.ok) return
      this.banner = this.showAcknowledged ?
        (data.activeUrgentMax || data.urgentBanner || null) :
        (data.urgentBanner || null)
    },
    async fetchBanner () {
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
    openUrgentInModal () {
      if (this.$listeners && this.$listeners.open) {
        this.$emit('open', this.banner)
        return
      }
      this.$root.$emit('open-announcements-modal', { filter: 'critico' })
    }
  }
}
</script>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

// Segue fielmente o callout .is-danger + card rounded-2xl do design_system.html
.detran-urgent-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px 20px;
  width: 100%;
  margin: 0 0 1.5rem 0;
  padding: 1rem 1.375rem;
  border-radius: $radius-xl;
  background: #fef2f2;
  border: none;
  border-left: 4px solid #ef4444;
  box-shadow: 0 4px 14px -4px rgba(239, 68, 68, 0.16), 0 1px 3px rgba(15, 23, 42, 0.06);
  cursor: pointer;
  font-family: $font-family-base;
  transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), box-shadow 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &.is-glass {
    margin-bottom: 0;
    background: rgba(185, 28, 28, 0.34);
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    border-left: 4px solid #f87171;
    box-shadow: 0 10px 26px -8px rgba(0, 0, 0, 0.34), 0 2px 8px rgba(0, 0, 0, 0.18);

    .detran-urgent-strip__icon-box {
      background: rgba(254, 226, 226, 0.2);
    }

    .detran-urgent-strip__author {
      color: #fecaca;

      strong {
        color: #ffffff;
      }
    }

    .detran-urgent-strip__title {
      color: #ffffff;
    }

    .detran-urgent-strip__rec {
      background: rgba(255, 255, 255, 0.16);
      color: #fee2e2;
    }

    &:hover {
      background: rgba(185, 28, 28, 0.44);
      box-shadow: 0 14px 30px -8px rgba(0, 0, 0, 0.42);

      .detran-urgent-strip__title {
        color: #ffffff;
      }
    }
  }

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 16px -2px rgba(239, 68, 68, 0.14);

    .detran-urgent-strip__icon-box {
      transform: scale(1.05);
    }
    .detran-urgent-strip__title {
      color: #991b1b;
    }
    .detran-urgent-strip__cta {
      background: #b91c1c;
      box-shadow: $shadow-float;
    }
  }

  &__left {
    display: flex;
    align-items: center;
    gap: 14px;
    flex: 1 1 320px;
    min-width: 0;
  }

  &__icon-box {
    position: relative;
    width: 44px;
    height: 44px;
    border-radius: 0.625rem;
    background: #fee2e2;
    border: 1px solid #fecaca;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    transition: transform 0.25s ease;
  }

  &__ping {
    position: absolute;
    top: -4px;
    right: -4px;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: #ef4444;
    opacity: 0.75;
    animation: detranStripPing 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;
  }

  &__dot {
    position: absolute;
    top: -4px;
    right: -4px;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: #dc2626;
    border: 2px solid #fef2f2;
  }

  &__info {
    min-width: 0;
    flex: 1;
  }

  &__meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  &__pill {
    padding: 2px 8px;
    border-radius: $radius-sm;
    background: #ef4444;
    color: #ffffff;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  &__acked-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: $radius-sm;
    background: #dcfce7;
    color: #166534;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  &__author {
    font-size: 0.75rem;
    color: $slate-600;
    font-weight: 500;

    strong {
      color: #b91c1c;
      font-weight: 700;
    }
  }

  &__rec {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    font-weight: 600;
    color: #b91c1c;
  }

  &__title {
    margin: 4px 0 0;
    font-size: 0.9375rem;
    font-weight: 700;
    color: $slate-800;
    line-height: 1.35;
    transition: color 0.2s ease;
  }

  &__right {
    display: flex;
    align-items: center;
    margin-left: auto;
    flex-shrink: 0;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0.5rem 1rem;
    border-radius: $radius-md;
    background: #dc2626;
    color: #ffffff;
    border: none;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    box-shadow: $shadow-soft;
    transition: all 0.2s ease;
  }
}

@keyframes detranStripPing {
  75%, 100% {
    transform: scale(2);
    opacity: 0;
  }
}

.detran-banner-fade-enter-active,
.detran-banner-fade-leave-active {
  transition: opacity 0.25s ease, transform 0.25s ease;
}
.detran-banner-fade-enter,
.detran-banner-fade-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
</style>
