<template lang="pug">
  v-menu(
    v-if='isAuthenticated'
    v-model='menuOpen'
    offset-y
    bottom
    left
    transition='slide-y-transition'
    min-width='380'
    max-width='430'
    :close-on-content-click='false'
  )
    template(v-slot:activator='{ on: menu, attrs }')
      v-tooltip(v-if='variant === "toolbar"' bottom)
        template(v-slot:activator='{ on: tooltip }')
          v-btn(
            icon
            tile
            height='64'
            v-bind='attrs'
            v-on='{ ...menu, ...tooltip }'
            :aria-label='tooltipText'
            class='detran-nav-workflow-btn'
          )
            v-badge(
              v-if='unreadCount > 0'
              color='#e11d48'
              :content='unreadCount'
              overlap
              offset-x='10'
              offset-y='10'
            )
              v-icon(color='#fcd34d') mdi-bell-ring
            v-icon(v-else color='grey lighten-1') mdi-bell-outline
        span {{ tooltipText }}
      button.detran-header__action-btn(
        v-else
        v-bind='attrs'
        v-on='menu'
        :title='tooltipText'
        type='button'
        aria-label='Nossas Atualizações e Comunicados'
      )
        v-badge(
          v-if='unreadCount > 0'
          color='#e11d48'
          :content='unreadCount'
          overlap
          offset-x='8'
          offset-y='8'
        )
          v-icon(size='20' color='#d97706') mdi-bell-ring
        v-icon(v-else size='20' color='#64748b') mdi-bell-outline

    v-card.rounded-xl.overflow-hidden.elevation-12
      .pa-4.white--text.d-flex.align-center.justify-space-between(style='background: linear-gradient(135deg, #185a30 0%, #103d20 100%);')
        .d-flex.align-center
          v-icon.mr-2(color='#fcd34d' size='20') mdi-sparkles
          div
            .text-subtitle-2.font-weight-bold Nossas Atualizações
            .caption(style='color: #a7f3d0;') Comunicados, novidades e revisões
        v-btn(
          x-small
          text
          dark
          class='caption text-none'
          @click='markAllRead'
        ) Marcar lidas

      v-tabs(v-model='notifTab' grow height='38' color='#1b6535')
        v-tab.caption Todas ({{ unreadCount }})
        v-tab.caption
          span Comunicados
          span.ml-1(v-if='unreadAnnouncementsCount > 0') ({{ unreadAnnouncementsCount }})
        v-tab.caption Validações
        v-tab.caption Publicações

      v-card-text.pa-0(style='max-height: 340px; overflow-y: auto;')
        template(v-if='filteredItems.length > 0')
          v-list.py-0.dense
            template(v-for='item in filteredItems')
              v-list-item(
                v-if='item.type === "announcement"'
                :key='item.id'
                :href='item.href'
                class='py-2 px-3'
                :style='isRead(item) ? "opacity: 0.74; background: #f8fafc;" : (item.category === "urgent_max" ? "background: #fef2f2;" : "background: #ffffff;")'
                @click='onAnnouncementClick($event, item)'
              )
                v-list-item-avatar.mr-3(size='34' :color='announcementVisual(item).iconBg')
                  v-icon(size='18' :color='announcementVisual(item).accent') {{ announcementVisual(item).icon }}
                v-list-item-content
                  .d-flex.align-center.justify-space-between
                    span.text-caption.font-weight-bold.text-uppercase(:style='{ color: announcementVisual(item).color }')
                      | {{ item.category === 'urgent_max' ? 'Extremamente Urgente' : ('Comunicado • ' + announcementVisual(item).shortLabel) }}
                    span.text-caption(:style='{ color: announcementBadge(item).color, fontWeight: announcementBadge(item).bold ? 700 : 400 }')
                      | {{ announcementBadge(item).text }}
                  .caption.font-weight-bold.text-truncate {{ item.title }}
                  .text-caption.grey--text.text--darken-1.text-truncate
                    | {{ formatAnnouncementSubtitle(item) }}

              v-list-item(
                v-else
                :key='"wf-" + item.id'
                :to='workflowUseRouter ? workflowTarget(item) : undefined'
                :href='workflowUseRouter ? undefined : workflowTarget(item)'
                class='py-2 px-3'
                :style='isRead(item) ? "opacity: 0.72; background: #f8fafc;" : "background: #ffffff;"'
                @click='onWorkflowClick(item)'
              )
                v-list-item-avatar.mr-3(size='34' :color='item.state === "changes_requested" ? "#fff7ed" : (item.state === "published" ? "#f0fdf4" : "#eff6ff")')
                  v-icon(size='18' :color='item.state === "changes_requested" ? "#d97706" : (item.state === "published" ? "#16a34a" : "#2563eb")')
                    | {{ item.state === 'changes_requested' ? 'mdi-undo-variant' : (item.state === 'published' ? 'mdi-check-decagram' : 'mdi-shield-check') }}
                v-list-item-content
                  .d-flex.align-center.justify-space-between
                    span.text-caption.font-weight-bold.text-uppercase(:class='item.state === "changes_requested" ? "amber--text text--darken-4" : (item.state === "published" ? "green--text text--darken-3" : "blue--text text--darken-3")')
                      | {{ item.state === 'changes_requested' ? 'Devolvido para Ajustes' : (item.state === 'published' ? 'Publicação Homologada' : 'Validação Pendente') }}
                    span.text-caption(:class='!isRead(item) ? (item.state === "changes_requested" ? "amber--text text--darken-4 font-weight-bold" : "blue--text text--darken-3 font-weight-bold") : "grey--text"')
                      | {{ !isRead(item) ? (item.state === 'changes_requested' ? 'Ajustar' : (item.state === 'published' ? 'Nova' : 'Pendente')) : 'Lida' }}
                  .caption.font-weight-bold.text-truncate {{ item.title || item.path }}
                  .text-caption.grey--text.text--darken-1.text-truncate
                    | {{ item.state === 'changes_requested' ? (item.lastComment ? 'Motivo: ' + item.lastComment : 'Revisor solicitou ajustes') : (item.state === 'published' ? 'Documento publicado e ativo no portal' : (canViewAuthors ? ('Autor: ' + (item.authorName || 'Servidor')) : 'Validação em andamento')) }}

        template(v-else)
          .pa-6.text-center.grey--text
            v-icon.mb-2(size='36' color='grey lighten-2') mdi-bell-check-outline
            .caption {{ notifTab === 1 ? 'Nenhum comunicado ativo no momento' : 'Tudo em dia! Nenhuma atualização pendente por aqui' }}

      v-divider
      v-card-actions.pa-2.grey.lighten-4.d-flex.justify-space-between
        v-btn(
          text
          small
          color='#1b6535'
          href='/comunicados'
          class='caption font-weight-bold text-none'
          @click='menuOpen = false'
        )
          v-icon(x-small left) mdi-bullhorn-outline
          span Mural de Comunicados
        v-btn(
          text
          small
          color='#1b6535'
          :to='workflowUseRouter ? "/" : undefined'
          :href='workflowUseRouter ? undefined : "/w"'
          class='caption font-weight-bold text-none'
          @click='menuOpen = false'
        )
          span Governança
          v-icon(x-small right) mdi-arrow-right
</template>

<script>
import { get } from 'vuex-pathify'
import gql from 'graphql-tag'
import { getCategoryMeta, formatRelativeTime } from '../../helpers/announcements'
import {
  isNotificationItemRead,
  mergeNotificationItems,
  filterMergedNotifications,
  countUnreadNotifications,
  countUnreadAnnouncements
} from '../../helpers/detran-notifications'

export default {
  name: 'DetranNotificationsMenu',
  props: {
    variant: { type: String, default: 'detran' },
    canViewAuthors: { type: Boolean, default: false },
    workflowUseRouter: { type: Boolean, default: false },
    hasMuralModal: { type: Boolean, default: true }
  },
  data () {
    return {
      menuOpen: false,
      notifTab: 0,
      readVersion: 0,
      workflowPendingTasks: [],
      workflowRecentTasks: [],
      announcements: []
    }
  },
  computed: {
    isAuthenticated: get('user/authenticated'),
    userId: get('user/id'),
    readStorageKey () {
      const uid = this.userId || 0
      return `detran_wf_read_notifs_${uid}`
    },
    readMap () {
      if (this.readVersion < 0) return {}
      try {
        return JSON.parse(localStorage.getItem(this.readStorageKey) || '{}')
      } catch (err) {
        return {}
      }
    },
    allItems () {
      return mergeNotificationItems({
        pendingTasks: this.workflowPendingTasks,
        recentTasks: this.workflowRecentTasks,
        announcements: this.announcements
      })
    },
    filteredItems () {
      return filterMergedNotifications(this.allItems, this.notifTab)
    },
    unreadCount () {
      return countUnreadNotifications(this.allItems, this.readMap)
    },
    unreadAnnouncementsCount () {
      return countUnreadAnnouncements(this.allItems, this.readMap)
    },
    tooltipText () {
      if (this.unreadCount > 0) {
        return `Nossas Atualizações (${this.unreadCount} ${this.unreadCount === 1 ? 'não lida' : 'não lidas'})`
      }
      return 'Nossas Atualizações, Comunicados e Revisões'
    }
  },
  mounted () {
    this.$root.$on('workflowRefreshTasks', this.onRefreshWorkflow)
    this.$root.$on('announcements-updated', this.onAnnouncementsUpdated)
    if (this.isAuthenticated) {
      this.fetchWorkflowTasks()
      this.fetchAnnouncements()
    }
  },
  beforeDestroy () {
    this.$root.$off('workflowRefreshTasks', this.onRefreshWorkflow)
    this.$root.$off('announcements-updated', this.onAnnouncementsUpdated)
  },
  methods: {
    isRead (item) {
      return isNotificationItemRead(item, this.readMap)
    },
    markItemRead (item) {
      if (!item || !item.id) return
      const nextMap = { ...this.readMap }
      nextMap[item.id] = item.updatedAt || new Date().toISOString()
      try {
        localStorage.setItem(this.readStorageKey, JSON.stringify(nextMap))
      } catch (err) {}
      this.readVersion += 1
    },
    markAllRead () {
      const nextMap = { ...this.readMap }
      for (const item of this.allItems) {
        if (item && item.id) {
          nextMap[item.id] = item.updatedAt || new Date().toISOString()
        }
      }
      try {
        localStorage.setItem(this.readStorageKey, JSON.stringify(nextMap))
      } catch (err) {}
      this.readVersion += 1
    },
    announcementVisual (item) {
      return getCategoryMeta(item && item.category)
    },
    announcementBadge (item) {
      if (item && item.acknowledged) {
        return { text: 'Ciente ✓', color: '#15803d', bold: true }
      }
      if (item && item.requireAck) {
        return {
          text: item.category === 'urgent_max' ? 'Pendente Ciência' : 'Exige Ciência',
          color: item.category === 'urgent_max' ? '#b91c1c' : '#b45309',
          bold: true
        }
      }
      if (!this.isRead(item)) {
        return { text: 'Novo', color: '#1d4ed8', bold: true }
      }
      return { text: 'Lido', color: '#64748b', bold: false }
    },
    formatAnnouncementSubtitle (item) {
      const sender = item.senderLabel || 'Comunicação Interna'
      const role = item.senderRole ? ` • ${item.senderRole}` : ''
      const rel = formatRelativeTime(item.updatedAt || item.createdAt)
      return `Por ${sender}${role}${rel ? ` • ${rel}` : ''}`
    },
    workflowTarget (task) {
      const prefix = this.workflowUseRouter ? '/review/' : '/w/review/'
      const query = task.state === 'changes_requested' ?
        '?mode=edit&edit=1' :
        (task.state === 'awaiting_approval' ? '?mode=clean' : '?mode=suggest')
      return `${prefix}${task.id}${query}`
    },
    onAnnouncementClick (evt, item) {
      this.markItemRead(item)
      this.menuOpen = false
      if (evt && !evt.ctrlKey && !evt.metaKey && !evt.shiftKey && evt.button === 0) {
        evt.preventDefault()
        if (this.hasMuralModal) {
          this.$root.$emit('open-announcements-modal', {
            filter: item && item.category === 'urgent_max' ? 'critico' : 'all'
          })
        } else if (item && item.announcementId) {
          this.$root.$emit('scroll-to-announcement', item.announcementId)
        }
      }
    },
    onWorkflowClick (item) {
      this.markItemRead(item)
      this.menuOpen = false
    },
    onRefreshWorkflow () {
      if (this.isAuthenticated) {
        this.fetchWorkflowTasks()
      }
    },
    onAnnouncementsUpdated (data) {
      if (!data || !data.ok) return
      if (Array.isArray(data.announcements)) {
        this.announcements = data.announcements
      }
    },
    async fetchWorkflowTasks () {
      if (!this.$apollo) return
      try {
        const result = await this.$apollo.query({
          query: gql`
            query {
              workflow {
                pendingTasks {
                  id
                  title
                  path
                  state
                  authorName
                  lastComment
                  createdAt
                  updatedAt
                }
                drafts(limit: 15) {
                  id
                  title
                  path
                  state
                  authorName
                  lastComment
                  createdAt
                  updatedAt
                }
              }
            }
          `,
          fetchPolicy: 'network-only'
        })
        const wf = result && result.data && result.data.workflow
        this.workflowPendingTasks = (wf && Array.isArray(wf.pendingTasks)) ? wf.pendingTasks : []
        this.workflowRecentTasks = (wf && Array.isArray(wf.drafts)) ? wf.drafts : []
      } catch (err) {
        // Silencioso em caso de indisponibilidade transitória
      }
    },
    async fetchAnnouncements () {
      try {
        const resp = await fetch('/api/detran/announcements', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && data.ok && Array.isArray(data.announcements)) {
          this.announcements = data.announcements
        }
      } catch (err) {
        // Fallback silencioso
      }
    }
  }
}
</script>
