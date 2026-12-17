<template lang="pug">
  v-dialog(
    v-model='dialogOpen'
    max-width='760'
    persistent
    scrollable
    content-class='detran-onboarding-dialog'
    overlay-color='#0f172a'
    :overlay-opacity='0.52'
    @keydown.esc='onEscKey'
  )
    .detran-onb(v-if='dialogOpen')
      //- Header institucional com gradiente Detran-MG e indicador de etapas
      .detran-onb__header
        .detran-onb__header-orb(aria-hidden='true')
        .detran-onb__header-top
          .detran-onb__brand
            .detran-onb__brand-icon
              v-icon(size='22' color='#ffffff') mdi-account-star-outline
            div
              span.detran-onb__kicker PRIMEIRO ACESSO • PERSONALIZE SEU PERFIL
              h2.detran-onb__title Olá, {{ firstName }}! Vamos deixar a Intranet com a sua cara
          button.detran-onb__skip-top(
            type='button'
            :disabled='submitting || skipping'
            @click='skipOnboarding'
          )
            span {{ skipping ? 'Aguarde...' : 'Pular por agora' }}
            v-icon(size='16' color='rgba(255,255,255,0.85)') mdi-close

        //- Stepper visual de 4 etapas
        .detran-onb__steps(role='tablist' aria-label='Etapas do onboarding')
          button.detran-onb__step(
            v-for='(st, idx) in steps'
            :key='st.key'
            type='button'
            role='tab'
            :aria-selected='currentStep === idx'
            :class='{ "is-active": currentStep === idx, "is-done": idx < currentStep }'
            @click='goToStep(idx)'
          )
            span.detran-onb__step-num
              v-icon(v-if='idx < currentStep' size='13' color='#144835') mdi-check
              template(v-else) {{ idx + 1 }}
            span.detran-onb__step-label {{ st.shortLabel }}

      //- Feedback inline de erro ou sucesso
      .detran-onb__alert(
        v-if='feedback.text'
        :class='feedback.type === "error" ? "is-error" : "is-success"'
        role='alert'
      )
        v-icon(size='17' :color='feedback.type === "error" ? "#dc2626" : "#15803d"')
          | {{ feedback.type === 'error' ? 'mdi-alert-circle-outline' : 'mdi-check-circle-outline' }}
        span {{ feedback.text }}

      //- Corpo rolável com transição entre etapas
      .detran-onb__body
        //- ================================================================
        //- ETAPA 1 — BOAS-VINDAS & AVATAR / FOTO DE PERFIL
        //- ================================================================
        .detran-onb__pane(v-if='currentStep === 0')
          .detran-onb__intro
            h3.detran-onb__pane-title Escolha sua foto de perfil ou avatar
            p.detran-onb__pane-desc
              | Sua imagem ajuda os colegas a reconhecer você no portal, nos comunicados e no mural de aniversariantes.

          .detran-onb__avatar-stage
            .detran-onb__avatar-preview
              img.detran-onb__avatar-img(
                v-if='form.avatarUrl'
                :src='form.avatarUrl'
                :alt='userName'
              )
              .detran-onb__avatar-initials(v-else) {{ userInitials }}

            .detran-onb__avatar-upload-box
              h4.detran-onb__upload-title Enviar uma foto do seu computador
              p.detran-onb__upload-hint Formatos aceitos: JPG, PNG ou WebP • Tamanho máximo: 2 MB
              .detran-onb__upload-actions
                input.d-none(
                  ref='avatarFileInput'
                  type='file'
                  accept='image/jpeg,image/png,image/webp'
                  @change='onAvatarFileSelected'
                )
                button.detran-onb__btn-outline(
                  type='button'
                  :disabled='uploadingAvatar'
                  @click='triggerFilePicker'
                )
                  v-progress-circular(
                    v-if='uploadingAvatar'
                    indeterminate
                    size='15'
                    width='2'
                    color='#206e3b'
                  )
                  v-icon(v-else size='17' color='#206e3b') mdi-camera-plus-outline
                  span {{ uploadingAvatar ? 'Enviando foto...' : 'Escolher imagem' }}
                button.detran-onb__btn-text(
                  v-if='form.avatarUrl'
                  type='button'
                  :disabled='uploadingAvatar'
                  @click='selectInitialsAvatar'
                )
                  v-icon(size='15' color='#64748b') mdi-account-outline
                  span Usar minhas iniciais

          .detran-onb__presets-section
            span.detran-onb__section-label Ou selecione um avatar institucional
            .detran-onb__presets-grid
              button.detran-onb__preset-card(
                type='button'
                :class='{ "is-selected": !form.avatarUrl }'
                @click='selectInitialsAvatar'
              )
                .detran-onb__preset-initials {{ userInitials }}
                span.detran-onb__preset-name Iniciais

              button.detran-onb__preset-card(
                v-for='preset in presetAvatars'
                :key='preset.id'
                type='button'
                :class='{ "is-selected": form.avatarUrl === preset.url }'
                @click='selectPresetAvatar(preset.url)'
              )
                img.detran-onb__preset-img(:src='preset.url' :alt='preset.label')
                span.detran-onb__preset-name {{ preset.label }}

        //- ================================================================
        //- ETAPA 2 — DADOS FUNCIONAIS & ANIVERSÁRIO (COM PRIVACIDADE LGPD)
        //- ================================================================
        .detran-onb__pane(v-else-if='currentStep === 1')
          .detran-onb__intro
            h3.detran-onb__pane-title Seus dados funcionais e aniversário
            p.detran-onb__pane-desc
              | Preencha sua unidade de lotação, cargo e, se desejar, sua data de nascimento para participar dos parabéns da equipe.

          .detran-onb__form-grid
            .detran-onb__field.detran-onb__field--full
              label.detran-onb__label Lotação / Unidade / Setor
              v-autocomplete(
                v-model='selectedSectorOption'
                :items='sectorSelectOptions'
                item-text='text'
                item-value='value'
                outlined
                dense
                clearable
                hide-details='auto'
                placeholder='Selecione ou pesquise sua unidade/setor...'
                prepend-inner-icon='mdi-domain'
                color='#288b4a'
                no-data-text='Nenhum setor encontrado — escolha "Outro (informar manualmente)"'
              )

            .detran-onb__field.detran-onb__field--full(v-if='selectedSectorOption === "other"')
              label.detran-onb__label Informe sua unidade ou setor
              v-text-field(
                v-model='customDepartment'
                outlined
                dense
                hide-details='auto'
                maxlength='160'
                placeholder='Ex.: CIRETRAN Uberlândia, Núcleo Regional...'
                prepend-inner-icon='mdi-map-marker-outline'
                color='#288b4a'
              )

            .detran-onb__field
              label.detran-onb__label Cargo / Função
              v-text-field(
                v-model='form.jobTitle'
                outlined
                dense
                hide-details='auto'
                maxlength='160'
                placeholder='Ex.: Analista Administrativo'
                prepend-inner-icon='mdi-briefcase-outline'
                color='#288b4a'
              )

            .detran-onb__field
              label.detran-onb__label Ramal / Telefone corporativo
              v-text-field(
                v-model='form.phoneExtension'
                outlined
                dense
                hide-details='auto'
                maxlength='40'
                placeholder='Ex.: Ramal 2045 ou (31) 3915-2045'
                prepend-inner-icon='mdi-phone-outline'
                color='#288b4a'
              )

            .detran-onb__field.detran-onb__field--full
              label.detran-onb__label Bio curta (opcional)
              v-textarea(
                v-model='form.bio'
                outlined
                dense
                rows='2'
                auto-grow
                counter='400'
                maxlength='400'
                placeholder='Conte em poucas palavras sua área de atuação ou como os colegas podem contar com você...'
                color='#288b4a'
              )

          //- Bloco Aniversário + LGPD
          .detran-onb__bday-box
            .detran-onb__bday-head
              .detran-onb__bday-icon
                v-icon(size='20' color='#d97706') mdi-cake-variant-outline
              div
                h4.detran-onb__bday-title Data de Aniversário &amp; Privacidade (LGPD)
                p.detran-onb__bday-sub
                  | O ano de nascimento fica salvo com segurança e <strong>nunca é exibido</strong> para os colegas — apenas dia e mês aparecem no mural.

            .detran-onb__bday-controls
              .detran-onb__field
                label.detran-onb__label Data de nascimento
                v-text-field(
                  v-model='form.birthDate'
                  type='date'
                  :min='"1900-01-01"'
                  :max='todayIsoDate'
                  outlined
                  dense
                  hide-details='auto'
                  prepend-inner-icon='mdi-calendar-heart'
                  color='#288b4a'
                )

              .detran-onb__privacy-toggle
                v-switch(
                  v-model='form.showBirthday'
                  color='#288b4a'
                  inset
                  hide-details
                  :label='form.showBirthday ? "Visível no mural de aniversariantes (apenas dia e mês)" : "Oculto — não exibir meu aniversário na intranet"'
                )

        //- ================================================================
        //- ETAPA 3 — PREFERÊNCIAS DE CONTEÚDO E COMUNICADOS
        //- ================================================================
        .detran-onb__pane(v-else-if='currentStep === 2')
          .detran-onb__intro
            h3.detran-onb__pane-title Suas preferências de conteúdo
            p.detran-onb__pane-desc
              | Selecione os temas e unidades que você mais acompanha no dia a dia para personalizar sua experiência na intranet.

          .detran-onb__pref-block
            label.detran-onb__label Tópicos e tags de interesse
            .detran-onb__chips-wrap
              button.detran-onb__topic-chip(
                v-for='topic in availableInterests'
                :key='topic'
                type='button'
                :class='{ "is-selected": isInterestSelected(topic) }'
                @click='toggleInterest(topic)'
              )
                v-icon(size='14' :color='isInterestSelected(topic) ? "#ffffff" : "#206e3b"')
                  | {{ isInterestSelected(topic) ? 'mdi-check' : 'mdi-plus' }}
                span {{ topic }}

            .detran-onb__custom-tag-row
              v-text-field(
                v-model='customInterestInput'
                outlined
                dense
                hide-details
                maxlength='60'
                placeholder='Adicionar outro tema de interesse...'
                prepend-inner-icon='mdi-tag-plus-outline'
                color='#288b4a'
                @keydown.enter.prevent='addCustomInterest'
              )
              button.detran-onb__btn-outline(
                type='button'
                :disabled='!customInterestInput.trim()'
                @click='addCustomInterest'
              )
                v-icon(size='16' color='#206e3b') mdi-plus
                span Adicionar

          .detran-onb__pref-block.mt-5
            label.detran-onb__label Unidades de interesse para comunicados
            p.detran-onb__hint-small
              | Escolha uma ou mais unidades/setores cujos avisos e atualizações são relevantes para a sua rotina.
            v-autocomplete(
              v-model='form.preferredUnits'
              :items='preferredUnitOptions'
              multiple
              chips
              small-chips
              deletable-chips
              outlined
              dense
              hide-details='auto'
              placeholder='Selecione as unidades de interesse...'
              prepend-inner-icon='mdi-bullhorn-outline'
              color='#288b4a'
            )

        //- ================================================================
        //- ETAPA 4 — RESUMO & CONFIRMAÇÃO
        //- ================================================================
        .detran-onb__pane(v-else)
          .detran-onb__intro
            h3.detran-onb__pane-title Tudo pronto! Confira seu perfil
            p.detran-onb__pane-desc
              | Você poderá editar qualquer uma dessas informações ou alterar a privacidade do seu aniversário a qualquer momento em <strong>Meu Perfil</strong>.

          .detran-onb__summary-card
            .detran-onb__summary-top
              .detran-onb__summary-avatar
                img(v-if='form.avatarUrl' :src='form.avatarUrl' :alt='userName')
                span(v-else) {{ userInitials }}
              .detran-onb__summary-identity
                h4.detran-onb__summary-name {{ userName }}
                p.detran-onb__summary-role
                  | {{ form.jobTitle || 'Cargo não informado' }}
                  template(v-if='resolvedDepartmentLabel')  • {{ resolvedDepartmentLabel }}
                p.detran-onb__summary-ext(v-if='form.phoneExtension')
                  v-icon(size='13' color='#64748b') mdi-phone-outline
                  span {{ form.phoneExtension }}

            p.detran-onb__summary-bio(v-if='form.bio') "{{ form.bio }}"

            .detran-onb__summary-grid
              .detran-onb__summary-item
                span.detran-onb__summary-k Aniversário
                span.detran-onb__summary-v(v-if='form.birthDate')
                  v-icon(size='14' :color='form.showBirthday ? "#288b4a" : "#64748b"')
                    | {{ form.showBirthday ? 'mdi-cake-variant-outline' : 'mdi-eye-off-outline' }}
                  span
                    | {{ publicBirthdayPreview }}
                    | {{ form.showBirthday ? ' (visível sem o ano)' : ' (privado / oculto)' }}
                span.detran-onb__summary-v.is-muted(v-else) Não informado

              .detran-onb__summary-item
                span.detran-onb__summary-k Temas de interesse
                .detran-onb__summary-chips(v-if='form.interests.length > 0')
                  span.detran-onb__mini-chip(v-for='t in form.interests' :key='t') {{ t }}
                span.detran-onb__summary-v.is-muted(v-else) Nenhum selecionado

              .detran-onb__summary-item(v-if='form.preferredUnits.length > 0')
                span.detran-onb__summary-k Unidades para comunicados
                .detran-onb__summary-chips
                  span.detran-onb__mini-chip.is-unit(v-for='u in form.preferredUnits' :key='u') {{ u }}

      //- Rodapé com navegação entre etapas
      .detran-onb__footer
        button.detran-onb__btn-text(
          type='button'
          :disabled='submitting || skipping'
          @click='skipOnboarding'
        )
          | Completar depois

        .detran-onb__footer-right
          button.detran-onb__btn-secondary(
            v-if='currentStep > 0'
            type='button'
            :disabled='submitting'
            @click='prevStep'
          )
            v-icon(size='16' color='#334155') mdi-arrow-left
            span Voltar

          button.detran-onb__btn-primary(
            v-if='currentStep < steps.length - 1'
            type='button'
            :disabled='uploadingAvatar'
            @click='nextStep'
          )
            span Próximo
            v-icon(size='16' color='#ffffff') mdi-arrow-right

          button.detran-onb__btn-primary.is-finish(
            v-else
            type='button'
            :disabled='submitting || uploadingAvatar'
            @click='completeOnboarding'
          )
            v-progress-circular(
              v-if='submitting'
              indeterminate
              size='15'
              width='2'
              color='#ffffff'
            )
            v-icon(v-else size='17' color='#ffffff') mdi-check-circle-outline
            span {{ submitting ? 'Salvando perfil...' : 'Concluir personalização' }}
</template>

<script>
import { get } from 'vuex-pathify'
import Cookies from 'js-cookie'
import {
  buildSectorSelectOptions,
  formatPublicBirthdayDayMonth,
  getUserInitials,
  validateAvatarFileClient
} from '../../helpers/detran-profile'

export default {
  name: 'DetranOnboardingModal',

  data () {
    return {
      dialogOpen: false,
      loaded: false,
      currentStep: 0,
      submitting: false,
      skipping: false,
      uploadingAvatar: false,
      hasUrgentAnnouncementBlocking: false,
      pendingAutoOpen: false,
      autoOpenTimer: null,
      feedback: { type: 'success', text: '' },
      sectors: [],
      presetAvatars: [],
      suggestedInterests: [],
      selectedSectorOption: null,
      customDepartment: '',
      customInterestInput: '',
      form: {
        avatarUrl: '',
        birthDate: '',
        showBirthday: true,
        jobTitle: '',
        phoneExtension: '',
        bio: '',
        interests: [],
        preferredUnits: []
      },
      steps: [
        { key: 'avatar', shortLabel: 'Foto & Avatar' },
        { key: 'functional', shortLabel: 'Dados & Aniversário' },
        { key: 'preferences', shortLabel: 'Preferências' },
        { key: 'confirm', shortLabel: 'Confirmar' }
      ]
    }
  },

  computed: {
    isAuthenticated: get('user/authenticated'),
    rawUserName: get('user/name'),

    userName () {
      const name = String(this.rawUserName || '').trim()
      return name && name !== 'Guest' ? name : 'Servidor(a)'
    },
    firstName () {
      const parts = this.userName.split(/\s+/).filter(Boolean)
      return parts[0] || 'Servidor(a)'
    },
    userInitials () {
      return getUserInitials(this.userName)
    },
    todayIsoDate () {
      const now = new Date()
      const yyyy = now.getFullYear()
      const mm = String(now.getMonth() + 1).padStart(2, '0')
      const dd = String(now.getDate()).padStart(2, '0')
      return `${yyyy}-${mm}-${dd}`
    },
    sectorSelectOptions () {
      return buildSectorSelectOptions(this.sectors)
    },
    preferredUnitOptions () {
      return (Array.isArray(this.sectors) ? this.sectors : [])
        .filter(s => s && s.isActive !== false)
        .map(s => s.displayName || (s.acronym ? `${s.name} (${s.acronym})` : s.name))
    },
    availableInterests () {
      const base = Array.isArray(this.suggestedInterests) ? [...this.suggestedInterests] : []
      const seen = new Set(base.map(t => t.toLowerCase()))
      for (const item of this.form.interests) {
        if (item && !seen.has(item.toLowerCase())) {
          seen.add(item.toLowerCase())
          base.push(item)
        }
      }
      return base
    },
    resolvedDepartmentLabel () {
      if (this.selectedSectorOption === 'other') {
        return String(this.customDepartment || '').trim()
      }
      if (this.selectedSectorOption) {
        const match = this.sectorSelectOptions.find(opt => opt.value === this.selectedSectorOption)
        return match ? match.text : ''
      }
      return ''
    },
    publicBirthdayPreview () {
      return formatPublicBirthdayDayMonth(this.form.birthDate)
    }
  },

  watch: {
    dialogOpen (isOpen) {
      if (typeof document !== 'undefined' && document.body) {
        document.body.classList.toggle('detran-onboarding-open', Boolean(isOpen))
      }
    }
  },

  mounted () {
    this.$root.$on('open-detran-onboarding', this.openManually)
    this.$root.$on('announcements-updated', this.onAnnouncementsUpdated)
    if (this.isAuthenticated) {
      this.checkAndLoadProfile(true)
    }
  },

  beforeDestroy () {
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.remove('detran-onboarding-open')
    }
    this.$root.$off('open-detran-onboarding', this.openManually)
    this.$root.$off('announcements-updated', this.onAnnouncementsUpdated)
    if (this.autoOpenTimer) {
      clearTimeout(this.autoOpenTimer)
      this.autoOpenTimer = null
    }
  },

  methods: {
    onAnnouncementsUpdated (data) {
      const hasUrgent = Boolean(data && data.urgentBanner)
      this.hasUrgentAnnouncementBlocking = hasUrgent
      if (!hasUrgent && this.pendingAutoOpen && !this.dialogOpen) {
        this.pendingAutoOpen = false
        this.dialogOpen = true
      }
    },

    async openManually (opts = {}) {
      this.feedback = { type: 'success', text: '' }
      const targetStep = opts && Number.isInteger(opts.step) && opts.step >= 0 && opts.step < this.steps.length ?
        opts.step :
        0
      this.currentStep = targetStep
      await this.checkAndLoadProfile(false)
      this.dialogOpen = true
    },

    async checkAndLoadProfile (allowAutoOpen) {
      try {
        const resp = await fetch('/api/detran/profile/me', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (!data || !data.ok) return

        this.sectors = Array.isArray(data.sectors) ? data.sectors : []
        this.presetAvatars = Array.isArray(data.presetAvatars) ? data.presetAvatars : []
        this.suggestedInterests = Array.isArray(data.suggestedInterests) ? data.suggestedInterests : []
        this.hydrateFormFromProfile(data.profile || {})
        this.loaded = true

        if (allowAutoOpen && data.profile && data.profile.shouldShowOnboarding && !this.isSkippedForCurrentLogin()) {
          if (this.autoOpenTimer) clearTimeout(this.autoOpenTimer)
          this.autoOpenTimer = setTimeout(() => {
            if (this.hasUrgentAnnouncementBlocking) {
              this.pendingAutoOpen = true
            } else {
              this.dialogOpen = true
            }
          }, 450)
        }
      } catch (err) {
        // Falha silenciosa para não interromper navegação
      }
    },

    hydrateFormFromProfile (profile) {
      this.form = {
        avatarUrl: profile.avatarUrl || '',
        birthDate: profile.birthDate || '',
        showBirthday: profile.showBirthday !== undefined ? Boolean(profile.showBirthday) : true,
        jobTitle: profile.jobTitle || '',
        phoneExtension: profile.phoneExtension || '',
        bio: profile.bio || '',
        interests: Array.isArray(profile.interests) ? [...profile.interests] : [],
        preferredUnits: Array.isArray(profile.preferredUnits) ? [...profile.preferredUnits] : []
      }

      if (profile.sectorId) {
        this.selectedSectorOption = Number(profile.sectorId)
        this.customDepartment = ''
      } else if (profile.department) {
        const matchingSector = this.sectors.find(s =>
          s.displayName === profile.department || s.name === profile.department
        )
        if (matchingSector) {
          this.selectedSectorOption = Number(matchingSector.id)
          this.customDepartment = ''
        } else {
          this.selectedSectorOption = 'other'
          this.customDepartment = profile.department
        }
      } else {
        this.selectedSectorOption = null
        this.customDepartment = ''
      }
    },

    goToStep (idx) {
      if (idx < 0 || idx >= this.steps.length) return
      this.feedback = { type: 'success', text: '' }
      this.currentStep = idx
    },

    nextStep () {
      if (this.currentStep < this.steps.length - 1) {
        this.feedback = { type: 'success', text: '' }
        this.currentStep += 1
      }
    },

    prevStep () {
      if (this.currentStep > 0) {
        this.feedback = { type: 'success', text: '' }
        this.currentStep -= 1
      }
    },

    onEscKey () {
      // Esc permite dispensar suavemente
      if (!this.submitting && !this.skipping) {
        this.skipOnboarding()
      }
    },

    triggerFilePicker () {
      if (this.$refs.avatarFileInput) {
        this.$refs.avatarFileInput.value = ''
        this.$refs.avatarFileInput.click()
      }
    },

    selectPresetAvatar (url) {
      this.feedback = { type: 'success', text: '' }
      this.form.avatarUrl = url
    },

    selectInitialsAvatar () {
      this.feedback = { type: 'success', text: '' }
      this.form.avatarUrl = ''
    },

    async onAvatarFileSelected (evt) {
      const file = evt && evt.target && evt.target.files ? evt.target.files[0] : null
      if (!file) return

      const check = validateAvatarFileClient(file)
      if (!check.valid) {
        this.feedback = { type: 'error', text: check.error }
        return
      }

      this.uploadingAvatar = true
      this.feedback = { type: 'success', text: '' }
      try {
        const formData = new FormData()
        formData.append('avatar', file)
        const resp = await fetch('/api/detran/profile/avatar', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
          body: formData
        })
        const data = await resp.json()
        if (!resp.ok || !data.ok) {
          this.feedback = { type: 'error', text: (data && data.error) || 'Não foi possível enviar a foto.' }
          return
        }
        this.form.avatarUrl = data.avatarUrl
        this.applyJwtAndStoreUpdates(data.jwt, data.avatarUrl)
        this.feedback = { type: 'success', text: 'Foto de perfil carregada com sucesso!' }
      } catch (err) {
        this.feedback = { type: 'error', text: 'Erro de conexão ao enviar foto de perfil.' }
      } finally {
        this.uploadingAvatar = false
      }
    },

    isInterestSelected (topic) {
      return this.form.interests.some(i => i.toLowerCase() === topic.toLowerCase())
    },

    toggleInterest (topic) {
      const idx = this.form.interests.findIndex(i => i.toLowerCase() === topic.toLowerCase())
      if (idx >= 0) {
        this.form.interests.splice(idx, 1)
      } else if (this.form.interests.length < 15) {
        this.form.interests.push(topic)
      }
    },

    addCustomInterest () {
      const clean = String(this.customInterestInput || '').trim().slice(0, 60)
      if (!clean) return
      if (!this.isInterestSelected(clean) && this.form.interests.length < 15) {
        this.form.interests.push(clean)
      }
      this.customInterestInput = ''
    },

    applyJwtAndStoreUpdates (token, avatarUrl) {
      if (token) {
        Cookies.set('jwt', token, { expires: 365, secure: window.location.protocol === 'https:' })
      }
      if (avatarUrl !== undefined && this.$store) {
        this.$store.set('user/pictureUrl', avatarUrl || '')
      }
    },

    getCurrentLoginSessionKey () {
      const userState = (this.$store && this.$store.state && this.$store.state.user) || {}
      const uid = userState.id || 'anon'
      const iat = userState.iat || 'session'
      return {
        storageKey: `detran_onboarding_skipped_login_${uid}`,
        sessionToken: String(iat)
      }
    },

    isSkippedForCurrentLogin () {
      try {
        if (typeof window === 'undefined' || !window.sessionStorage) return false
        const { storageKey, sessionToken } = this.getCurrentLoginSessionKey()
        return window.sessionStorage.getItem(storageKey) === sessionToken
      } catch (err) {
        return false
      }
    },

    markSkippedForCurrentLogin () {
      try {
        if (typeof window === 'undefined' || !window.sessionStorage) return
        const { storageKey, sessionToken } = this.getCurrentLoginSessionKey()
        window.sessionStorage.setItem(storageKey, sessionToken)
      } catch (err) {
        // Ignore storage restrictions
      }
    },

    clearSkippedForCurrentLogin () {
      try {
        if (typeof window === 'undefined' || !window.sessionStorage) return
        const { storageKey } = this.getCurrentLoginSessionKey()
        window.sessionStorage.removeItem(storageKey)
      } catch (err) {
        // Ignore storage restrictions
      }
    },

    async skipOnboarding () {
      if (this.skipping || this.submitting) return
      this.skipping = true
      this.feedback = { type: 'success', text: '' }
      this.markSkippedForCurrentLogin()
      try {
        const resp = await fetch('/api/detran/profile/onboarding/skip', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({})
        })
        const data = await resp.json().catch(() => null)
        this.dialogOpen = false
        this.pendingAutoOpen = false
        if (data && data.ok && data.profile) {
          this.$root.$emit('detran-profile-updated', data.profile)
        }
      } catch (err) {
        this.dialogOpen = false
      } finally {
        this.skipping = false
      }
    },

    async completeOnboarding () {
      if (this.submitting) return
      this.submitting = true
      this.feedback = { type: 'success', text: '' }
      try {
        const isOther = this.selectedSectorOption === 'other'
        const payload = {
          avatarUrl: this.form.avatarUrl || '',
          birthDate: this.form.birthDate || null,
          showBirthday: Boolean(this.form.showBirthday),
          sectorId: (!isOther && this.selectedSectorOption) ? Number(this.selectedSectorOption) : null,
          department: isOther ? String(this.customDepartment || '').trim() : this.resolvedDepartmentLabel,
          jobTitle: String(this.form.jobTitle || '').trim(),
          phoneExtension: String(this.form.phoneExtension || '').trim(),
          bio: String(this.form.bio || '').trim(),
          interests: this.form.interests,
          preferredUnits: this.form.preferredUnits,
          completeOnboarding: true
        }

        const resp = await fetch('/api/detran/profile/me', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload)
        })
        const data = await resp.json()
        if (!resp.ok || !data.ok) {
          this.feedback = { type: 'error', text: (data && data.error) || 'Não foi possível salvar seu perfil.' }
          return
        }

        this.applyJwtAndStoreUpdates(data.jwt, data.profile ? data.profile.avatarUrl : this.form.avatarUrl)
        this.$root.$emit('detran-profile-updated', data.profile)
        if (this.$store) {
          this.$store.commit('showNotification', {
            message: 'Perfil personalizado com sucesso! Bem-vindo(a) à Intranet.',
            style: 'success',
            icon: 'check'
          })
        }
        this.clearSkippedForCurrentLogin()
        this.dialogOpen = false
        this.pendingAutoOpen = false
      } catch (err) {
        this.feedback = { type: 'error', text: 'Erro de conexão ao salvar suas preferências.' }
      } finally {
        this.submitting = false
      }
    }
  }
}
</script>

<style lang="scss">
.detran-onboarding-dialog {
  border-radius: 20px !important;
  overflow: hidden !important;
  box-shadow: 0 24px 60px -12px rgba(15, 23, 42, 0.35) !important;
}

body.detran-onboarding-open .v-overlay--active {
  backdrop-filter: blur(18px) saturate(125%);
  -webkit-backdrop-filter: blur(18px) saturate(125%);
}

body.detran-onboarding-open .v-overlay--active .v-overlay__scrim {
  background-color: rgba(15, 23, 42, 0.52) !important;
  opacity: 1 !important;
}
</style>

<style lang="scss" scoped>
.detran-onb {
  display: flex;
  flex-direction: column;
  background: #ffffff;
  max-height: 90vh;
  color: #1e293b;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;

  &__header {
    position: relative;
    overflow: hidden;
    background: linear-gradient(135deg, #1b5830 0%, #206e3b 52%, #288b4a 100%);
    color: #ffffff;
    padding: 22px 26px 18px;
  }

  &__header-orb {
    position: absolute;
    right: -40px;
    top: -50px;
    width: 200px;
    height: 200px;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(167, 243, 208, 0.24) 0%, rgba(167, 243, 208, 0) 70%);
    pointer-events: none;
  }

  &__header-top {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
  }

  &__brand {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  &__brand-icon {
    width: 44px;
    height: 44px;
    border-radius: 13px;
    background: rgba(255, 255, 255, 0.16);
    border: 1px solid rgba(255, 255, 255, 0.24);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__kicker {
    display: block;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: #a7f3d0;
    margin-bottom: 3px;
  }

  &__title {
    margin: 0;
    font-size: 19px;
    font-weight: 700;
    line-height: 1.25;
    color: #ffffff;
  }

  &__skip-top {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.22);
    background: rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.92);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.18s ease;

    &:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.2);
    }
    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  }

  &__steps {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
    margin-top: 18px;
  }

  &__step {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    background: rgba(255, 255, 255, 0.08);
    color: rgba(236, 253, 245, 0.8);
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.18s ease;
    text-align: left;

    &.is-active {
      background: #ffffff;
      color: #144835;
      border-color: #ffffff;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.14);

      .detran-onb__step-num {
        background: #288b4a;
        color: #ffffff;
      }
    }

    &.is-done {
      background: rgba(167, 243, 208, 0.2);
      border-color: rgba(167, 243, 208, 0.45);
      color: #ffffff;

      .detran-onb__step-num {
        background: #a7f3d0;
        color: #144835;
      }
    }
  }

  &__step-num {
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: rgba(255, 255, 255, 0.2);
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 11px;
    font-weight: 700;
    flex-shrink: 0;
  }

  &__step-label {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__alert {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 24px;
    font-size: 13px;
    font-weight: 500;

    &.is-error {
      background: #fef2f2;
      color: #991b1b;
      border-bottom: 1px solid #fecaca;
    }

    &.is-success {
      background: #f0fdf4;
      color: #166534;
      border-bottom: 1px solid #bbf7d0;
    }
  }

  &__body {
    flex: 1 1 auto;
    overflow-y: auto;
    padding: 22px 26px;
    background: #f8fafc;
  }

  &__intro {
    margin-bottom: 18px;
  }

  &__pane-title {
    margin: 0 0 4px;
    font-size: 17px;
    font-weight: 700;
    color: #0f172a;
  }

  &__pane-desc {
    margin: 0;
    font-size: 13.5px;
    color: #475569;
    line-height: 1.5;
  }

  &__avatar-stage {
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 18px;
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    margin-bottom: 18px;
  }

  &__avatar-preview {
    width: 88px;
    height: 88px;
    border-radius: 50%;
    overflow: hidden;
    flex-shrink: 0;
    border: 3px solid #c3ebce;
    box-shadow: 0 6px 16px rgba(40, 139, 74, 0.16);
    display: flex;
    align-items: center;
    justify-content: center;
    background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
  }

  &__avatar-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__avatar-initials {
    font-size: 28px;
    font-weight: 800;
    color: #ffffff;
    letter-spacing: 0.03em;
  }

  &__avatar-upload-box {
    flex: 1;
    min-width: 0;
  }

  &__upload-title {
    margin: 0 0 2px;
    font-size: 14.5px;
    font-weight: 700;
    color: #0f172a;
  }

  &__upload-hint {
    margin: 0 0 12px;
    font-size: 12.5px;
    color: #64748b;
  }

  &__upload-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }

  &__section-label {
    display: block;
    font-size: 12px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #475569;
    margin-bottom: 10px;
  }

  &__presets-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    gap: 10px;
  }

  &__preset-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 10px 8px;
    border-radius: 14px;
    border: 2px solid #e2e8f0;
    background: #ffffff;
    cursor: pointer;
    transition: all 0.18s ease;

    &:hover {
      border-color: #94dbab;
      transform: translateY(-1px);
    }

    &.is-selected {
      border-color: #288b4a;
      background: #f2fbf5;
      box-shadow: 0 4px 12px rgba(40, 139, 74, 0.16);
    }
  }

  &__preset-img {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    object-fit: cover;
  }

  &__preset-initials {
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
    color: #ffffff;
    font-size: 16px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  &__preset-name {
    font-size: 11.5px;
    font-weight: 600;
    color: #334155;
  }

  &__form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;
    background: #ffffff;
    padding: 18px;
    border-radius: 16px;
    border: 1px solid #e2e8f0;
  }

  &__field {
    &--full {
      grid-column: 1 / -1;
    }
  }

  &__label {
    display: block;
    font-size: 12.5px;
    font-weight: 700;
    color: #334155;
    margin-bottom: 6px;
  }

  &__hint-small {
    margin: -2px 0 10px;
    font-size: 12.5px;
    color: #64748b;
  }

  &__bday-box {
    margin-top: 16px;
    padding: 18px;
    border-radius: 16px;
    background: #ffffff;
    border: 1px solid #fde68a;
    box-shadow: 0 2px 10px rgba(217, 119, 6, 0.06);
  }

  &__bday-head {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 14px;
  }

  &__bday-icon {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    background: #fef3c7;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__bday-title {
    margin: 0 0 2px;
    font-size: 14.5px;
    font-weight: 700;
    color: #0f172a;
  }

  &__bday-sub {
    margin: 0;
    font-size: 12.5px;
    color: #475569;
    line-height: 1.45;
  }

  &__bday-controls {
    display: grid;
    grid-template-columns: 220px 1fr;
    gap: 16px;
    align-items: center;
  }

  &__privacy-toggle {
    padding: 10px 14px;
    border-radius: 12px;
    background: #f8fafc;
    border: 1px solid #e2e8f0;
  }

  &__pref-block {
    background: #ffffff;
    padding: 18px;
    border-radius: 16px;
    border: 1px solid #e2e8f0;
  }

  &__chips-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
  }

  &__topic-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 13px;
    border-radius: 999px;
    border: 1px solid #cbd5e1;
    background: #f8fafc;
    color: #334155;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
      border-color: #33a65b;
      background: #f2fbf5;
    }

    &.is-selected {
      background: #288b4a;
      border-color: #288b4a;
      color: #ffffff;
    }
  }

  &__custom-tag-row {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__summary-card {
    background: #ffffff;
    border: 1px solid #e2e8f0;
    border-radius: 16px;
    padding: 20px;
  }

  &__summary-top {
    display: flex;
    align-items: center;
    gap: 16px;
    padding-bottom: 16px;
    border-bottom: 1px solid #f1f5f9;
  }

  &__summary-avatar {
    width: 68px;
    height: 68px;
    border-radius: 50%;
    overflow: hidden;
    flex-shrink: 0;
    background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
    color: #ffffff;
    font-size: 22px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    border: 2px solid #c3ebce;

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
  }

  &__summary-name {
    margin: 0 0 3px;
    font-size: 17px;
    font-weight: 700;
    color: #0f172a;
  }

  &__summary-role {
    margin: 0;
    font-size: 13.5px;
    color: #334155;
    font-weight: 500;
  }

  &__summary-ext {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin: 4px 0 0;
    font-size: 12.5px;
    color: #64748b;
  }

  &__summary-bio {
    margin: 14px 0 0;
    padding: 12px 14px;
    border-radius: 10px;
    background: #f8fafc;
    font-size: 13px;
    color: #475569;
    font-style: italic;
  }

  &__summary-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 16px;
  }

  &__summary-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__summary-k {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748b;
  }

  &__summary-v {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13.5px;
    font-weight: 600;
    color: #1e293b;

    &.is-muted {
      color: #94a3b8;
      font-weight: 500;
    }
  }

  &__summary-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__mini-chip {
    display: inline-block;
    padding: 4px 10px;
    border-radius: 999px;
    background: #e1f6e8;
    color: #1b5830;
    font-size: 12px;
    font-weight: 600;

    &.is-unit {
      background: #eff6ff;
      color: #1d4ed8;
    }
  }

  &__footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 14px 26px;
    background: #ffffff;
    border-top: 1px solid #e2e8f0;
  }

  &__footer-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__btn-primary {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 10px 20px;
    border-radius: 11px;
    border: none;
    background: linear-gradient(135deg, #288b4a 0%, #206e3b 100%);
    color: #ffffff;
    font-size: 13.5px;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(40, 139, 74, 0.25);
    transition: all 0.16s ease;

    &:hover:not(:disabled) {
      filter: brightness(1.06);
      transform: translateY(-1px);
    }
    &:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
  }

  &__btn-secondary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 9px 16px;
    border-radius: 11px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-size: 13.5px;
    font-weight: 600;
    cursor: pointer;

    &:hover:not(:disabled) {
      background: #f8fafc;
    }
  }

  &__btn-outline {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border-radius: 10px;
    border: 1px solid #94dbab;
    background: #f2fbf5;
    color: #206e3b;
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    white-space: nowrap;

    &:hover:not(:disabled) {
      background: #e1f6e8;
    }
    &:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
  }

  &__btn-text {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 8px 10px;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: #64748b;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;

    &:hover:not(:disabled) {
      color: #1e293b;
      background: #f1f5f9;
    }
  }
}

@media (max-width: 720px) {
  .detran-onb {
    &__steps {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    &__avatar-stage {
      flex-direction: column;
      text-align: center;
    }
    &__upload-actions {
      justify-content: center;
    }
    &__form-grid,
    &__bday-controls {
      grid-template-columns: 1fr;
    }
    &__footer {
      flex-direction: column-reverse;
      align-items: stretch;
    }
    &__footer-right {
      justify-content: flex-end;
    }
  }
}
</style>
