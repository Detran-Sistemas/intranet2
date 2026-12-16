<template lang="pug">
  article.detran-ann-card(
    :id='"comunicado-" + item.id'
    :class='{ "is-critical": isCritical, "is-inactive": !item.isActive, "is-highlighted": highlighted }'
  )
    //- Cabeçalho estilo Detran Design System (ícone 44x44 + metadados + tags)
    .detran-ann-card__top
      .detran-ann-card__icon-box(:style='{ backgroundColor: catMeta.iconBg }', aria-hidden='true')
        v-icon(size='20' :color='catMeta.accent') {{ catMeta.icon }}
      .detran-ann-card__head-meta
        .detran-ann-card__badges
          span.detran-ann-card__tag(:class='{ "is-critical": isCritical }', :style='isCritical ? null : tagStyle')
            v-icon(v-if='isCritical', size='12', color='#ffffff') mdi-alarm-light
            | {{ isCritical ? 'Extremamente Urgente' : (item.poll ? ('Enquete • ' + catMeta.shortLabel) : catMeta.label) }}
          span.detran-ann-card__featured-badge(v-if='item.isFeatured')
            v-icon(size='11' color='#b45309') mdi-star
            | Destaque na Home
          span.detran-ann-card__sender-inline(v-if='!isCritical') {{ item.senderLabel }}
          span.detran-ann-card__rec-badge(v-if='recurrenceSummary')
            v-icon(size='11' color='#64748b') mdi-repeat
            | {{ recurrenceSummary }}
          span.detran-ann-card__status-pill.is-archived(v-if='!item.isActive') Arquivado
          span.detran-ann-card__status-pill.is-scheduled(v-else-if='!item.currentlyActive') Agendado
        h3.detran-ann-card__title {{ item.title }}
      span.detran-ann-card__time {{ relativeTime }}

    //- Bloco de Citação do Emissor (para Extremamente Urgente)
    .detran-ann-card__critical-author(v-if='isCritical')
      .detran-ann-card__critical-avatar {{ authorInitials }}
      .detran-ann-card__critical-info
        .detran-ann-card__critical-overline Comunicado oficial emitido por
        .detran-ann-card__critical-name
          | {{ item.senderLabel || 'Alta Gestão' }}
          span.detran-ann-card__critical-role(v-if='item.senderRole')  • {{ item.senderRole }}

    //- Corpo do texto (Markdown sanitizado + imagens recortadas/formatadas)
    .detran-ann-card__body.detran-ann-rich-body(
      v-html='renderedBodyHtml'
      @click='handleBodyClick'
    )

    //- Lightbox para ampliar imagens anexadas no comunicado
    v-dialog(
      v-model='lightbox.open'
      max-width='960'
    )
      v-card.detran-ann-lightbox(rounded='lg')
        .detran-ann-lightbox__bar
          span.detran-ann-lightbox__caption {{ lightbox.caption || item.title }}
          v-btn(icon small color='#ffffff' @click='lightbox.open = false')
            v-icon mdi-close
        .detran-ann-lightbox__stage(@click='lightbox.open = false')
          img.detran-ann-lightbox__img(
            v-if='lightbox.src'
            :src='lightbox.src'
            :alt='lightbox.caption || item.title'
          )

    //- Vigência
    .detran-ann-card__validity(v-if='item.startsAt || item.endsAt')
      v-icon(size='13' color='#94a3b8') mdi-calendar-clock
      span Vigência: {{ item.startsAt ? formatShortDate(item.startsAt) : 'Imediata' }} até {{ item.endsAt ? formatShortDate(item.endsAt) : 'Indeterminada' }}

    //- Enquete em 1 clique
    .detran-ann-card__poll(v-if='item.poll && item.poll.options && item.poll.options.length >= 2')
      button.detran-ann-card__poll-opt(
        v-for='opt in item.poll.options'
        :key='opt.id'
        type='button'
        :class='{ "is-selected": item.poll.userVotedOption === opt.id }'
        @click='$emit("vote", { id: item.id, optionId: opt.id })'
      )
        .detran-ann-card__poll-fill(:style='{ width: pollPercent(opt) + "%" }')
        .detran-ann-card__poll-row
          span.detran-ann-card__poll-label
            v-icon(
              size='16'
              :color='item.poll.userVotedOption === opt.id ? "#288b4a" : "#cbd5e1"'
            ) {{ item.poll.userVotedOption === opt.id ? 'mdi-check-circle' : 'mdi-circle-outline' }}
            span {{ opt.text }}
          span.detran-ann-card__poll-pct {{ pollPercent(opt) }}%
      .detran-ann-card__poll-total
        | {{ item.poll.totalVotes }} {{ item.poll.totalVotes === 1 ? 'voto registrado' : 'votos registrados' }}

    //- Rodapé: Reações + Botão Confirmar Ciência + Gestão
    .detran-ann-card__footer(:class='{ "is-critical": isCritical }')
      .detran-ann-card__reactions
        button.detran-ann-card__react-btn(
          v-for='emoji in reactionEmojis'
          :key='emoji'
          type='button'
          :class='{ "is-active": Boolean(item.userReactions && item.userReactions[emoji]) }'
          @click='$emit("react", { id: item.id, emoji })'
        )
          span {{ emoji }}
          span.detran-ann-card__react-count(v-if='item.reactions && item.reactions[emoji] > 0') {{ item.reactions[emoji] }}

      .detran-ann-card__right-actions
        template(v-if='canPublish')
          button.detran-ann-card__report-btn(
            type='button'
            title='Ver relatório de engajamento (ciências, reações e enquete)'
            @click='$emit("engagement", item)'
          )
            v-icon(size='14' color='#1e6f3b') mdi-chart-box-outline
            span Relatório
            span.detran-ann-card__report-count(v-if='item.requireAck && item.ackCount > 0') {{ item.ackCount }}
          button.detran-ann-card__manage-btn(
            type='button'
            title='Editar comunicado'
            @click='$emit("edit", item)'
          )
            v-icon(size='14' color='#475569') mdi-pencil-outline
          button.detran-ann-card__manage-btn.is-danger(
            v-if='item.isActive'
            type='button'
            title='Arquivar comunicado'
            @click='$emit("archive", item)'
          )
            v-icon(size='14' color='#ef4444') mdi-archive-outline
          button.detran-ann-card__manage-btn.is-success(
            v-else
            type='button'
            title='Reativar comunicado'
            @click='$emit("reactivate", item)'
          )
            v-icon(size='14' color='#288b4a') mdi-restore

        button.detran-ann-card__ack-btn(
          v-if='item.requireAck && item.currentlyActive'
          type='button'
          :class='{ "is-acked": item.acknowledged, "is-critical": isCritical && !item.acknowledged }'
          :disabled='item.acknowledged'
          @click='$emit("ack", item)'
        )
          v-icon(
            size='14'
            :color='item.acknowledged ? "#206e3b" : "#ffffff"'
          ) {{ item.acknowledged ? 'mdi-check-bold' : 'mdi-check' }}
          span {{ item.acknowledged ? ("Ciente (" + (item.ackCount || 1) + ")") : "Confirmar Ciência" }}
</template>

<script>
import { renderAnnouncementHtml } from '../../helpers/announcement-content'
import {
  REACTION_EMOJIS,
  getCategoryMeta,
  getInitials,
  formatRelativeTime,
  formatRecurrenceSummary
} from '../../helpers/announcements'

export default {
  name: 'AnnouncementCard',
  props: {
    item: { type: Object, required: true },
    canPublish: { type: Boolean, default: false },
    highlighted: { type: Boolean, default: false }
  },
  data () {
    return {
      reactionEmojis: REACTION_EMOJIS,
      lightbox: {
        open: false,
        src: '',
        caption: ''
      }
    }
  },
  computed: {
    isCritical () {
      return this.item && this.item.category === 'urgent_max'
    },
    catMeta () {
      return getCategoryMeta(this.item && this.item.category)
    },
    tagStyle () {
      return {
        backgroundColor: this.catMeta.bg,
        color: this.catMeta.color
      }
    },
    authorInitials () {
      return getInitials(this.item && this.item.senderLabel)
    },
    relativeTime () {
      return formatRelativeTime(this.item && (this.item.updatedAt || this.item.createdAt))
    },
    recurrenceSummary () {
      return formatRecurrenceSummary(this.item)
    },
    renderedBodyHtml () {
      return renderAnnouncementHtml(this.item && this.item.content)
    }
  },
  methods: {
    pollPercent (opt) {
      const total = this.item && this.item.poll ? Number(this.item.poll.totalVotes || 0) : 0
      if (total <= 0) return 0
      return Math.round((Number(opt.votes || 0) / total) * 100)
    },
    formatShortDate (iso) {
      if (!iso) return ''
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return ''
      return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    },
    handleBodyClick (evt) {
      const target = evt && evt.target ? evt.target : null
      if (!target || typeof target.closest !== 'function') return
      const btn = target.closest('.detran-ann-media__btn')
      if (!btn || !btn.dataset || !btn.dataset.zoomSrc) return
      this.lightbox = {
        open: true,
        src: btn.dataset.zoomSrc,
        caption: btn.dataset.zoomCaption || ''
      }
    }
  }
}
</script>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

// Card alinhado aos padrões .interactive-card + .links-list + .is-danger do design_system.html
.detran-ann-card {
  background: $color-white;
  border-radius: $radius-xl;
  border: 1px solid rgba(0, 0, 0, 0.07);
  padding: 1.125rem 1.25rem;
  box-shadow: $shadow-soft;
  font-family: $font-family-base;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

  &:hover {
    transform: translateY(-2px);
    box-shadow: $shadow-card-hover;
    border-color: rgba($detran-500, 0.28);
  }

  &.is-critical {
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-left: 4px solid #ef4444;

    &:hover {
      box-shadow: 0 10px 22px -6px rgba(239, 68, 68, 0.16);
      border-color: #fca5a5;
      border-left-color: #ef4444;
    }
  }

  &.is-inactive {
    opacity: 0.65;
  }

  &.is-highlighted {
    box-shadow: 0 0 0 2px $detran-500, $shadow-float;
  }

  &__top {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 0.75rem;
  }

  &__icon-box {
    width: 42px;
    height: 42px;
    border-radius: 0.625rem;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__head-meta {
    flex: 1;
    min-width: 0;
  }

  &__badges {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 4px;
  }

  &__tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: $radius-sm;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;

    &.is-critical {
      background: #ef4444;
      color: #ffffff;
    }
  }

  &__sender-inline {
    font-size: 11px;
    color: $slate-500;
    font-weight: 500;
  }

  &__featured-badge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 8px;
    border-radius: $radius-sm;
    background: #fef3c7;
    color: #b45309;
    border: 1px solid #fde68a;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  &__rec-badge {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 7px;
    border-radius: $radius-sm;
    background: $slate-100;
    color: $slate-600;
    font-size: 10px;
    font-weight: 600;
  }

  &__status-pill {
    padding: 2px 7px;
    border-radius: $radius-sm;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;

    &.is-archived {
      background: $slate-200;
      color: $slate-600;
    }
    &.is-scheduled {
      background: #fffbeb;
      color: #b45309;
    }
  }

  &__time {
    font-size: 11px;
    color: $slate-400;
    flex-shrink: 0;
    margin-top: 2px;
  }

  &__title {
    margin: 0;
    font-size: 0.9375rem;
    font-weight: 700;
    color: $slate-800;
    line-height: 1.35;
  }

  &__critical-author {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 0.75rem;
    padding: 8px 12px;
    border-radius: $radius-lg;
    background: #ffffff;
    border: 1px solid #fecaca;
  }

  &__critical-avatar {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    background: #dc2626;
    color: #ffffff;
    font-size: 12px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__critical-info {
    min-width: 0;
    line-height: 1.25;
  }

  &__critical-overline {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #b91c1c;
  }

  &__critical-name {
    font-size: 0.8125rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__critical-role {
    font-weight: 500;
    color: $slate-500;
  }

  &__body {
    margin: 0;
    font-size: 0.875rem;
    color: $slate-600;
    line-height: $line-height-base;
  }

  &__validity {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-top: 0.5rem;
    font-size: 11px;
    color: $slate-400;
  }

  &__poll {
    margin-top: 0.875rem;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__poll-opt {
    position: relative;
    width: 100%;
    text-align: left;
    overflow: hidden;
    border-radius: $radius-lg;
    border: 1px solid $slate-200;
    background: $color-white;
    padding: 9px 12px;
    cursor: pointer;
    font-family: $font-family-base;
    transition: border-color 0.2s ease, box-shadow 0.2s ease;

    &:hover {
      border-color: $detran-500;
    }

    &.is-selected {
      border-color: $detran-600;
    }
  }

  &__poll-fill {
    position: absolute;
    inset: 0 auto 0 0;
    background: $detran-100;
    transition: width 0.3s ease;
    pointer-events: none;
  }

  &__poll-row {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.8125rem;
  }

  &__poll-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 500;
    color: $slate-800;
  }

  &__poll-pct {
    font-weight: 700;
    color: $detran-700;
    flex-shrink: 0;
  }

  &__poll-total {
    font-size: 11px;
    color: $slate-400;
    margin-top: 2px;
  }

  &__footer {
    margin-top: 1rem;
    padding-top: 0.75rem;
    border-top: 1px solid $slate-100;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    &.is-critical {
      border-top-color: rgba(254, 202, 202, 0.85);
    }
  }

  &__reactions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  &__react-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 9px;
    border-radius: $radius-md;
    border: 1px solid $slate-200;
    background: $color-white;
    color: $slate-600;
    font-family: $font-family-base;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.18s ease;

    &:hover {
      background: $slate-50;
      border-color: $slate-300;
    }

    &.is-active {
      background: $detran-50;
      border-color: $detran-500;
      color: $detran-700;
      font-weight: 700;
    }
  }

  &__right-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-left: auto;
  }

  &__report-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 30px;
    padding: 0 10px;
    border-radius: $radius-md;
    border: 1px solid #ccebd7;
    background: #eef8f1;
    color: #144835;
    font-family: $font-family-base;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
      background: #dcfce7;
      border-color: $detran-500;
    }
  }

  &__report-count {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: $detran-600;
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
  }

  &__manage-btn {
    width: 30px;
    height: 30px;
    border-radius: $radius-md;
    border: 1px solid $slate-200;
    background: $color-white;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.18s ease;

    &:hover {
      background: $slate-100;
    }
    &.is-danger:hover {
      background: #fef2f2;
      border-color: #fecaca;
    }
    &.is-success:hover {
      background: $detran-50;
      border-color: $detran-200;
    }
  }

  &__ack-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0.45rem 0.9rem;
    border-radius: $radius-md;
    border: 1px solid transparent;
    background: $detran-600;
    color: #ffffff;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    box-shadow: $shadow-soft;
    transition: all 0.2s ease;

    &:hover:not(:disabled) {
      background: $detran-700;
    }

    &.is-critical {
      background: #dc2626;

      &:hover:not(:disabled) {
        background: #b91c1c;
      }
    }

    &.is-acked {
      background: $detran-50;
      color: $detran-700;
      border-color: $detran-200;
      box-shadow: none;
      cursor: default;
    }
  }
}

.detran-ann-lightbox {
  background: #0f172a !important;
  overflow: hidden;

  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px;
    background: rgba(15, 23, 42, 0.94);
    border-bottom: 1px solid rgba(255, 255, 255, 0.12);
  }

  &__caption {
    font-size: 0.875rem;
    font-weight: 600;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__stage {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    max-height: 82vh;
    cursor: zoom-out;
  }

  &__img {
    max-width: 100%;
    max-height: 76vh;
    border-radius: 8px;
    object-fit: contain;
  }
}
</style>
<style lang="scss">
@import '../../themes/detran/scss/announcement-media';
</style>
