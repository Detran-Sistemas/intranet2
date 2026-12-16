<template lang="pug">
  section#portal-aniversariantes.detran-bday-panel(aria-label='Aniversariantes do Dia e do Mês')
    .detran-bday-panel__header
      .detran-bday-panel__title-group
        .detran-bday-panel__icon
          v-icon(size='21' color='#d97706') mdi-cake-variant-outline
        div
          span.detran-bday-panel__kicker Comunidade &amp; Celebrações
          h2.detran-bday-panel__title Aniversariantes de {{ monthLabel || currentFallbackMonth }}

      .detran-bday-panel__meta
        span.detran-bday-panel__pill.is-today(v-if='todayList.length > 0')
          v-icon(size='13' color='#15803d') mdi-party-popper
          span {{ todayList.length }} {{ todayList.length === 1 ? 'hoje' : 'hoje' }}
        span.detran-bday-panel__pill(v-if='monthList.length > 0')
          | {{ monthList.length }} {{ monthList.length === 1 ? 'no mês' : 'no mês' }}
        a.detran-bday-panel__config-link(href='/p/profile' title='Configurar sua data de aniversário e privacidade')
          v-icon(size='14' color='#206e3b') mdi-account-cog-outline
          span Meu aniversário

    .detran-bday-panel__loading(v-if='loading')
      v-progress-linear(indeterminate color='#288b4a' height='3' rounded)

    .detran-bday-panel__empty(v-else-if='monthList.length === 0')
      .detran-bday-panel__empty-icon
        v-icon(size='28' color='#d97706') mdi-cake-variant-outline
      h3.detran-bday-panel__empty-title Nenhum aniversariante listado em {{ monthLabel || currentFallbackMonth }}
      p.detran-bday-panel__empty-desc
        | Ainda não há servidores com aniversário público neste mês. Atualize seu perfil para participar das celebrações — apenas dia e mês são exibidos.
      button.detran-bday-panel__cta(type='button' @click='openOnboarding')
        v-icon(size='15' color='#ffffff') mdi-calendar-heart
        span Informar meu aniversário

    template(v-else)
      //- Destaque de hoje
      .detran-bday-today(v-if='todayList.length > 0')
        .detran-bday-today__head
          v-icon(size='16' color='#d97706') mdi-star-four-points
          span Parabéns aos aniversariantes de hoje!
        .detran-bday-today__grid
          .detran-bday-card.is-today(
            v-for='person in todayList'
            :key='`today-${person.userId}`'
          )
            .detran-bday-card__avatar
              img(
                v-if='person.avatarUrl && !brokenAvatars[person.userId]'
                :src='person.avatarUrl'
                :alt='person.name'
                @error='markAvatarBroken(person.userId)'
              )
              span(v-else) {{ initials(person.name) }}
            .detran-bday-card__info
              .detran-bday-card__top
                strong.detran-bday-card__name {{ person.name }}
                span.detran-bday-card__date.is-today Hoje • {{ person.displayDate }}
              p.detran-bday-card__dept(v-if='person.department || person.jobTitle')
                | {{ person.department || person.jobTitle }}
              p.detran-bday-card__role(v-if='person.department && person.jobTitle')
                | {{ person.jobTitle }}

      //- Lista completa do mês
      .detran-bday-month
        .detran-bday-month__head(v-if='todayList.length > 0 && otherMonthList.length > 0')
          span Outros aniversariantes de {{ monthLabel }}
        .detran-bday-month__grid(v-if='visibleMonthList.length > 0')
          .detran-bday-tile(
            v-for='person in visibleMonthList'
            :key='`month-${person.userId}`'
            :class='{ "is-today": person.isToday }'
          )
            .detran-bday-tile__avatar
              img(
                v-if='person.avatarUrl && !brokenAvatars[person.userId]'
                :src='person.avatarUrl'
                :alt='person.name'
                @error='markAvatarBroken(person.userId)'
              )
              span(v-else) {{ initials(person.name) }}
            .detran-bday-tile__body
              strong.detran-bday-tile__name {{ person.name }}
              span.detran-bday-tile__dept {{ person.department || person.jobTitle || 'Servidor(a) Detran-MG' }}
            span.detran-bday-tile__badge(:class='{ "is-today": person.isToday }')
              | {{ person.displayDate }}

        .detran-bday-month__more(v-if='hasMoreMonthItems')
          button.detran-bday-panel__toggle-btn(type='button' @click='showAllMonth = !showAllMonth')
            span {{ showAllMonth ? 'Ver menos' : `Ver todos os ${monthItemsForGrid.length} aniversariantes do mês` }}
            v-icon(size='15' color='#206e3b') {{ showAllMonth ? 'mdi-chevron-up' : 'mdi-chevron-down' }}
</template>

<script>
import { getUserInitials } from '../../../helpers/detran-profile'

const PT_BR_MONTHS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
]

export default {
  name: 'AniversariantesCard',

  data () {
    return {
      loading: false,
      monthLabel: '',
      todayList: [],
      monthList: [],
      showAllMonth: false,
      brokenAvatars: {}
    }
  },

  computed: {
    currentFallbackMonth () {
      return PT_BR_MONTHS[new Date().getMonth()] || 'deste mês'
    },
    otherMonthList () {
      return this.monthList.filter(item => !item.isToday)
    },
    monthItemsForGrid () {
      return this.todayList.length > 0 ? this.otherMonthList : this.monthList
    },
    visibleMonthList () {
      if (this.showAllMonth) return this.monthItemsForGrid
      return this.monthItemsForGrid.slice(0, 8)
    },
    hasMoreMonthItems () {
      return this.monthItemsForGrid.length > 8
    }
  },

  mounted () {
    this.fetchBirthdays()
    this.$root.$on('detran-profile-updated', this.fetchBirthdays)
  },

  beforeDestroy () {
    this.$root.$off('detran-profile-updated', this.fetchBirthdays)
  },

  methods: {
    initials (name) {
      return getUserInitials(name)
    },
    markAvatarBroken (userId) {
      this.$set(this.brokenAvatars, userId, true)
    },
    openOnboarding () {
      this.$root.$emit('open-detran-onboarding', { step: 1 })
    },
    async fetchBirthdays () {
      this.loading = true
      try {
        const resp = await fetch('/api/detran/birthdays', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && data.ok) {
          this.monthLabel = data.monthLabel || this.currentFallbackMonth
          this.todayList = Array.isArray(data.today) ? data.today : []
          this.monthList = Array.isArray(data.monthList) ? data.monthList : []
          this.brokenAvatars = {}
        }
      } catch (err) {
        // Fallback silencioso
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.detran-bday-panel {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 18px;
  padding: 22px 24px;
  box-shadow: 0 4px 20px -4px rgba(15, 23, 42, 0.08), 0 1px 4px rgba(15, 23, 42, 0.05);

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    margin-bottom: 18px;
  }

  &__title-group {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__icon {
    width: 42px;
    height: 42px;
    border-radius: 12px;
    background: #fef3c7;
    border: 1px solid #fde68a;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__kicker {
    display: block;
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #b45309;
  }

  &__title {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    color: #0f172a;
    line-height: 1.25;
  }

  &__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 11px;
    border-radius: 999px;
    background: #f1f5f9;
    color: #334155;
    font-size: 12px;
    font-weight: 700;

    &.is-today {
      background: #e1f6e8;
      color: #15803d;
    }
  }

  &__config-link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 11px;
    border-radius: 999px;
    border: 1px solid #c3ebce;
    background: #f2fbf5;
    color: #206e3b !important;
    font-size: 12px;
    font-weight: 700;
    text-decoration: none;
    transition: background 0.16s ease;

    &:hover {
      background: #e1f6e8;
    }
  }

  &__loading {
    padding: 12px 0;
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    padding: 20px 16px;
    border-radius: 14px;
    background: #f8fafc;
    border: 1px dashed #cbd5e1;
  }

  &__empty-icon {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: #fef3c7;
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 10px;
  }

  &__empty-title {
    margin: 0 0 4px;
    font-size: 15px;
    font-weight: 700;
    color: #1e293b;
  }

  &__empty-desc {
    margin: 0 0 14px;
    max-width: 460px;
    font-size: 13px;
    color: #64748b;
    line-height: 1.5;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 16px;
    border-radius: 10px;
    border: none;
    background: linear-gradient(135deg, #288b4a 0%, #206e3b 100%);
    color: #ffffff;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(40, 139, 74, 0.22);

    &:hover {
      filter: brightness(1.06);
    }
  }

  &__toggle-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 14px;
    border-radius: 999px;
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    color: #206e3b;
    font-size: 12.5px;
    font-weight: 700;
    cursor: pointer;

    &:hover {
      background: #f2fbf5;
      border-color: #94dbab;
    }
  }
}

.detran-bday-today {
  padding: 16px;
  border-radius: 14px;
  background: linear-gradient(135deg, #f2fbf5 0%, #fffbeb 100%);
  border: 1px solid #fde68a;
  margin-bottom: 16px;

  &__head {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: 13px;
    font-weight: 700;
    color: #92400e;
    margin-bottom: 12px;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 12px;

    @media (max-width: 600px) {
      grid-template-columns: 1fr;
    }
  }
}

.detran-bday-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 13px;
  background: #ffffff;
  border: 1px solid #c3ebce;
  box-shadow: 0 4px 14px -4px rgba(40, 139, 74, 0.14);

  &__avatar {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    overflow: hidden;
    flex-shrink: 0;
    background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
    color: #ffffff;
    font-size: 16px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px solid #94dbab;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  &__info {
    flex: 1;
    min-width: 0;
  }

  &__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__name {
    font-size: 14px;
    font-weight: 700;
    color: #0f172a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__date {
    flex-shrink: 0;
    padding: 2px 8px;
    border-radius: 999px;
    background: #288b4a;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
  }

  &__dept {
    margin: 2px 0 0;
    font-size: 12.5px;
    color: #334155;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__role {
    margin: 1px 0 0;
    font-size: 11.5px;
    color: #64748b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

.detran-bday-month {
  &__head {
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748b;
    margin-bottom: 10px;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(215px, 1fr));
    gap: 10px;

    @media (max-width: 600px) {
      grid-template-columns: 1fr;
    }
  }

  &__more {
    display: flex;
    justify-content: center;
    margin-top: 14px;
  }
}

.detran-bday-tile {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  transition: border-color 0.16s ease, background 0.16s ease;

  &:hover {
    background: #f2fbf5;
    border-color: #c3ebce;
  }

  &__avatar {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    overflow: hidden;
    flex-shrink: 0;
    background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
    color: #ffffff;
    font-size: 13px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  &__body {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  &__name {
    font-size: 13px;
    font-weight: 700;
    color: #1e293b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__dept {
    font-size: 11.5px;
    color: #64748b;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__badge {
    flex-shrink: 0;
    padding: 3px 8px;
    border-radius: 8px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    color: #206e3b;
    font-size: 12px;
    font-weight: 700;

    &.is-today {
      background: #288b4a;
      border-color: #288b4a;
      color: #ffffff;
    }
  }
}
</style>
