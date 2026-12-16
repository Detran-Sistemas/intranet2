<template lang="pug">
  .detran-prof-ext
    //- Aviso discreto quando o onboarding foi pulado ou ainda está pendente
    .detran-prof-banner(v-if='loaded && onboardingStatus !== "completed"' role='status')
      .detran-prof-banner__left
        .detran-prof-banner__icon
          v-icon(size='20' color='#206e3b') mdi-account-star-outline
        div
          .detran-prof-banner__title-row
            strong Complete a personalização do seu perfil institucional
            span.detran-prof-banner__pct {{ completion.percent }}% concluído
          p.detran-prof-banner__desc
            | Adicione sua foto, lotação, preferências e data de aniversário (somente dia e mês públicos, com controle total de privacidade).
      .detran-prof-banner__actions
        button.detran-prof-btn-wizard(type='button' @click='openOnboardingWizard')
          v-icon(size='16' color='#ffffff') mdi-auto-fix
          span Abrir Assistente

    //- Card Principal de Personalização Detran-MG
    v-card.detran-prof-card.animated.fadeInUp
      .detran-prof-card__head
        .detran-prof-card__head-left
          .detran-prof-card__icon
            v-icon(size='20' color='#ffffff') mdi-card-account-details-star-outline
          div
            h3.detran-prof-card__title Perfil Institucional, Aniversário &amp; Preferências
            p.detran-prof-card__sub Personalize seu avatar, lotação, privacidade do aniversário e tópicos de interesse na Intranet
        .detran-prof-card__head-right
          button.detran-prof-btn-ghost(
            v-if='loaded'
            type='button'
            @click='openOnboardingWizard'
          )
            v-icon(size='15' color='#ffffff') mdi-wizard-hat
            span Modo Assistente
          button.detran-prof-btn-save(
            type='button'
            :disabled='saving || uploadingAvatar || loading'
            @click='saveCustomization'
          )
            v-progress-circular(v-if='saving' indeterminate size='14' width='2' color='#144835')
            v-icon(v-else size='16' color='#144835') mdi-content-save-check-outline
            span {{ saving ? 'Salvando...' : 'Salvar Personalização' }}

      v-progress-linear(v-if='loading' indeterminate color='#33a65b' height='3')

      .detran-prof-alert(
        v-if='feedback.text'
        :class='feedback.type === "error" ? "is-error" : "is-success"'
        role='status'
      )
        v-icon(size='16' :color='feedback.type === "error" ? "#dc2626" : "#15803d"')
          | {{ feedback.type === 'error' ? 'mdi-alert-circle-outline' : 'mdi-check-circle-outline' }}
        span {{ feedback.text }}

      .detran-prof-card__body(v-if='!loading')
        //- 1. Avatar & Foto de Perfil
        .detran-prof-section
          h4.detran-prof-section__title
            v-icon(size='18' color='#288b4a') mdi-account-box-outline
            span Foto de Perfil / Avatar

          .detran-prof-avatar-row
            .detran-prof-avatar-preview
              img(v-if='form.avatarUrl' :src='form.avatarUrl' :alt='displayName')
              span(v-else) {{ userInitials }}

            .detran-prof-avatar-controls
              .detran-prof-upload-row
                input.d-none(
                  ref='profileAvatarInput'
                  type='file'
                  accept='image/jpeg,image/png,image/webp'
                  @change='onAvatarFileSelected'
                )
                button.detran-prof-btn-outline(
                  type='button'
                  :disabled='uploadingAvatar'
                  @click='triggerAvatarPicker'
                )
                  v-progress-circular(v-if='uploadingAvatar' indeterminate size='14' width='2' color='#206e3b')
                  v-icon(v-else size='16' color='#206e3b') mdi-camera-plus-outline
                  span {{ uploadingAvatar ? 'Enviando...' : 'Enviar Foto (JPG/PNG/WebP até 2MB)' }}

                button.detran-prof-btn-subtle(
                  v-if='form.avatarUrl'
                  type='button'
                  @click='form.avatarUrl = ""'
                )
                  v-icon(size='15' color='#64748b') mdi-account-outline
                  span Usar Iniciais

              .detran-prof-presets
                button.detran-prof-preset(
                  type='button'
                  title='Usar iniciais do nome'
                  :class='{ "is-selected": !form.avatarUrl }'
                  @click='form.avatarUrl = ""'
                )
                  span.detran-prof-preset__init {{ userInitials }}
                button.detran-prof-preset(
                  v-for='preset in presetAvatars'
                  :key='preset.id'
                  type='button'
                  :title='preset.label'
                  :class='{ "is-selected": form.avatarUrl === preset.url }'
                  @click='form.avatarUrl = preset.url'
                )
                  img(:src='preset.url' :alt='preset.label')

        v-divider.my-5

        //- 2. Dados Funcionais + Aniversário (LGPD)
        .detran-prof-grid
          .detran-prof-col
            h4.detran-prof-section__title
              v-icon(size='18' color='#288b4a') mdi-domain
              span Dados Funcionais

            .detran-prof-field
              label.detran-prof-label Lotação / Unidade / Setor
              v-autocomplete(
                v-model='selectedSectorOption'
                :items='sectorSelectOptions'
                item-text='text'
                item-value='value'
                outlined
                dense
                clearable
                hide-details='auto'
                placeholder='Selecione ou pesquise sua unidade...'
                prepend-inner-icon='mdi-domain'
                color='#288b4a'
              )

            .detran-prof-field(v-if='selectedSectorOption === "other"')
              label.detran-prof-label Informe sua unidade / setor manualmente
              v-text-field(
                v-model='customDepartment'
                outlined
                dense
                hide-details='auto'
                maxlength='160'
                placeholder='Ex.: CIRETRAN Uberlândia'
                prepend-inner-icon='mdi-map-marker-outline'
                color='#288b4a'
              )

            .detran-prof-two-cols
              .detran-prof-field
                label.detran-prof-label Cargo / Função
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

              .detran-prof-field
                label.detran-prof-label Ramal / Telefone
                v-text-field(
                  v-model='form.phoneExtension'
                  outlined
                  dense
                  hide-details='auto'
                  maxlength='40'
                  placeholder='Ex.: Ramal 2045'
                  prepend-inner-icon='mdi-phone-outline'
                  color='#288b4a'
                )

            .detran-prof-field
              label.detran-prof-label Bio curta
              v-textarea(
                v-model='form.bio'
                outlined
                dense
                rows='2'
                auto-grow
                counter='400'
                maxlength='400'
                placeholder='Descreva brevemente sua atuação ou projetos...'
                color='#288b4a'
              )

          .detran-prof-col
            h4.detran-prof-section__title
              v-icon(size='18' color='#d97706') mdi-cake-variant-outline
              span Aniversário &amp; Privacidade (LGPD)

            .detran-prof-bday-panel
              .detran-prof-field
                label.detran-prof-label Data de nascimento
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

              .detran-prof-privacy-card
                v-switch(
                  v-model='form.showBirthday'
                  color='#288b4a'
                  inset
                  hide-details
                  :label='form.showBirthday ? "Visível no mural de aniversariantes" : "Oculto para os colegas"'
                )
                p.detran-prof-privacy-note
                  v-icon(size='14' color='#475569') mdi-shield-lock-outline
                  span(v-if='form.birthDate && form.showBirthday')
                    | Apenas <strong>{{ publicBirthdayLabel }}</strong> será exibido na intranet. O ano nunca é divulgado.
                  span(v-else-if='form.birthDate && !form.showBirthday')
                    | Sua data está salva apenas para você e não aparecerá no mural de aniversariantes.
                  span(v-else)
                    | O ano de nascimento nunca é exibido publicamente — apenas dia e mês (caso você mantenha a opção visível).

            h4.detran-prof-section__title.mt-5
              v-icon(size='18' color='#288b4a') mdi-tune-variant
              span Preferências de Conteúdo

            .detran-prof-field
              label.detran-prof-label Tópicos / tags de interesse
              .detran-prof-chips
                button.detran-prof-chip(
                  v-for='topic in availableInterests'
                  :key='topic'
                  type='button'
                  :class='{ "is-selected": isInterestSelected(topic) }'
                  @click='toggleInterest(topic)'
                )
                  v-icon(size='13' :color='isInterestSelected(topic) ? "#ffffff" : "#206e3b"')
                    | {{ isInterestSelected(topic) ? 'mdi-check' : 'mdi-plus' }}
                  span {{ topic }}

              .detran-prof-add-tag
                v-text-field(
                  v-model='customInterestInput'
                  outlined
                  dense
                  hide-details
                  maxlength='60'
                  placeholder='Adicionar outro tópico...'
                  color='#288b4a'
                  @keydown.enter.prevent='addCustomInterest'
                )
                button.detran-prof-btn-outline(
                  type='button'
                  :disabled='!customInterestInput.trim()'
                  @click='addCustomInterest'
                )
                  v-icon(size='15' color='#206e3b') mdi-plus
                  span Incluir

            .detran-prof-field.mt-3
              label.detran-prof-label Unidades de interesse para comunicados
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
                placeholder='Selecione setores/unidades para acompanhar...'
                prepend-inner-icon='mdi-bullhorn-outline'
                color='#288b4a'
              )
</template>

<script>
import { get } from 'vuex-pathify'
import Cookies from 'js-cookie'
import {
  buildSectorSelectOptions,
  computeProfileCompletion,
  formatPublicBirthdayDayMonth,
  getUserInitials,
  validateAvatarFileClient
} from '../../helpers/detran-profile'

export default {
  name: 'DetranProfileCustomization',

  data () {
    return {
      loading: true,
      loaded: false,
      saving: false,
      uploadingAvatar: false,
      onboardingStatus: 'pending',
      sectors: [],
      presetAvatars: [],
      suggestedInterests: [],
      selectedSectorOption: null,
      customDepartment: '',
      customInterestInput: '',
      savedSnapshot: '',
      feedback: { type: 'success', text: '' },
      form: {
        avatarUrl: '',
        birthDate: '',
        showBirthday: true,
        jobTitle: '',
        phoneExtension: '',
        bio: '',
        interests: [],
        preferredUnits: []
      }
    }
  },

  computed: {
    rawUserName: get('user/name'),
    displayName () {
      const name = String(this.rawUserName || '').trim()
      return name && name !== 'Guest' ? name : 'Servidor(a)'
    },
    userInitials () {
      return getUserInitials(this.displayName)
    },
    todayIsoDate () {
      const now = new Date()
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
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
    publicBirthdayLabel () {
      return formatPublicBirthdayDayMonth(this.form.birthDate)
    },
    completion () {
      return computeProfileCompletion({
        ...this.form,
        sectorId: this.selectedSectorOption === 'other' ? null : this.selectedSectorOption,
        department: this.resolvedDepartmentLabel
      })
    }
  },

  mounted () {
    this.fetchExtendedProfile()
    this.$root.$on('detran-profile-updated', this.onExternalProfileUpdate)
  },

  beforeDestroy () {
    this.$root.$off('detran-profile-updated', this.onExternalProfileUpdate)
  },

  methods: {
    openOnboardingWizard () {
      this.$root.$emit('open-detran-onboarding')
    },

    onExternalProfileUpdate (profile) {
      if (!profile) return
      this.hydrateFromProfile(profile)
      this.$emit('profile-synced', profile)
    },

    async fetchExtendedProfile () {
      this.loading = true
      try {
        const resp = await fetch('/api/detran/profile/me', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && data.ok) {
          this.sectors = Array.isArray(data.sectors) ? data.sectors : []
          this.presetAvatars = Array.isArray(data.presetAvatars) ? data.presetAvatars : []
          this.suggestedInterests = Array.isArray(data.suggestedInterests) ? data.suggestedInterests : []
          this.hydrateFromProfile(data.profile || {})
          this.loaded = true
        }
      } catch (err) {
        this.feedback = { type: 'error', text: 'Não foi possível carregar os dados de personalização.' }
      } finally {
        this.loading = false
      }
    },

    hydrateFromProfile (profile) {
      this.onboardingStatus = profile.onboardingStatus || 'pending'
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
      this.savedSnapshot = this.buildPayloadSnapshot()
    },

    buildPayloadSnapshot () {
      const isOther = this.selectedSectorOption === 'other'
      return JSON.stringify({
        avatarUrl: this.form.avatarUrl || '',
        birthDate: this.form.birthDate || null,
        showBirthday: Boolean(this.form.showBirthday),
        sectorId: (!isOther && this.selectedSectorOption) ? Number(this.selectedSectorOption) : null,
        department: isOther ? String(this.customDepartment || '').trim() : this.resolvedDepartmentLabel,
        jobTitle: String(this.form.jobTitle || '').trim(),
        phoneExtension: String(this.form.phoneExtension || '').trim(),
        bio: String(this.form.bio || '').trim(),
        interests: Array.isArray(this.form.interests) ? [...this.form.interests] : [],
        preferredUnits: Array.isArray(this.form.preferredUnits) ? [...this.form.preferredUnits] : []
      })
    },

    hasUnsavedChanges () {
      if (!this.loaded) return false
      return this.buildPayloadSnapshot() !== this.savedSnapshot
    },

    async saveIfDirty () {
      if (!this.hasUnsavedChanges()) return true
      return this.saveCustomization()
    },

    triggerAvatarPicker () {
      if (this.$refs.profileAvatarInput) {
        this.$refs.profileAvatarInput.value = ''
        this.$refs.profileAvatarInput.click()
      }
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
        this.feedback = { type: 'success', text: 'Foto de perfil atualizada com sucesso!' }
      } catch (err) {
        this.feedback = { type: 'error', text: 'Erro de conexão ao enviar foto.' }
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

    async saveCustomization () {
      if (this.saving) return false
      this.saving = true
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
          this.feedback = { type: 'error', text: (data && data.error) || 'Erro ao salvar personalização.' }
          return false
        }

        this.hydrateFromProfile(data.profile || {})
        this.applyJwtAndStoreUpdates(data.jwt, data.profile ? data.profile.avatarUrl : this.form.avatarUrl)
        this.$root.$emit('detran-profile-updated', data.profile)
        this.$emit('profile-synced', data.profile)
        this.feedback = { type: 'success', text: 'Personalização e preferências salvas com sucesso!' }
        return true
      } catch (err) {
        this.feedback = { type: 'error', text: 'Erro de conexão ao salvar personalização.' }
        return false
      } finally {
        this.saving = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.detran-prof-ext {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 18px;
}

.detran-prof-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  border-radius: 14px;
  background: linear-gradient(135deg, #f2fbf5 0%, #e1f6e8 100%);
  border: 1px solid #94dbab;

  &__left {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  &__icon {
    width: 38px;
    height: 38px;
    border-radius: 11px;
    background: #ffffff;
    border: 1px solid #c3ebce;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    color: #144835;
  }

  &__pct {
    display: inline-block;
    padding: 2px 9px;
    border-radius: 999px;
    background: #288b4a;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
  }

  &__desc {
    margin: 3px 0 0;
    font-size: 12.5px;
    color: #334155;
  }

  &__actions {
    flex-shrink: 0;
  }
}

.detran-prof-btn-wizard {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 9px 15px;
  border-radius: 10px;
  border: none;
  background: linear-gradient(135deg, #288b4a 0%, #206e3b 100%);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 10px rgba(40, 139, 74, 0.22);

  &:hover {
    filter: brightness(1.06);
  }
}

.detran-prof-card {
  border-radius: 16px !important;
  overflow: hidden;
  border: 1px solid #e2e8f0;

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 16px 22px;
    background: linear-gradient(135deg, #1b5830 0%, #288b4a 100%);
    color: #ffffff;
  }

  &__head-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__icon {
    width: 40px;
    height: 40px;
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.16);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title {
    margin: 0;
    font-size: 16px;
    font-weight: 700;
    color: #ffffff;
  }

  &__sub {
    margin: 2px 0 0;
    font-size: 12.5px;
    color: rgba(236, 253, 245, 0.88);
  }

  &__head-right {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__body {
    padding: 22px;
    background: #ffffff;
  }
}

.detran-prof-btn-ghost {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 13px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  background: rgba(255, 255, 255, 0.12);
  color: #ffffff;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: rgba(255, 255, 255, 0.22);
  }
}

.detran-prof-btn-save {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 16px;
  border-radius: 10px;
  border: none;
  background: #ffffff;
  color: #144835;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.12);

  &:hover:not(:disabled) {
    background: #f2fbf5;
  }
  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.detran-prof-alert {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 22px;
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

.detran-prof-section__title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 12px;
  font-size: 14px;
  font-weight: 700;
  color: #0f172a;
}

.detran-prof-avatar-row {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}

.detran-prof-avatar-preview {
  width: 82px;
  height: 82px;
  border-radius: 50%;
  overflow: hidden;
  border: 3px solid #c3ebce;
  background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
  color: #ffffff;
  font-size: 26px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}

.detran-prof-avatar-controls {
  flex: 1;
  min-width: 240px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.detran-prof-upload-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.detran-prof-btn-outline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 13px;
  border-radius: 9px;
  border: 1px solid #94dbab;
  background: #f2fbf5;
  color: #206e3b;
  font-size: 12.5px;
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

.detran-prof-btn-subtle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 7px 10px;
  border-radius: 9px;
  border: 1px solid #e2e8f0;
  background: #f8fafc;
  color: #475569;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;

  &:hover {
    background: #f1f5f9;
  }
}

.detran-prof-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.detran-prof-preset {
  width: 42px;
  height: 42px;
  padding: 2px;
  border-radius: 50%;
  border: 2px solid #e2e8f0;
  background: #ffffff;
  cursor: pointer;
  overflow: hidden;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.14s ease, border-color 0.14s ease;

  &:hover {
    transform: scale(1.06);
    border-color: #94dbab;
  }

  &.is-selected {
    border-color: #288b4a;
    box-shadow: 0 0 0 3px rgba(51, 166, 91, 0.22);
  }

  img {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    object-fit: cover;
  }

  &__init {
    width: 100%;
    height: 100%;
    border-radius: 50%;
    background: linear-gradient(135deg, #33a65b 0%, #1b5830 100%);
    color: #ffffff;
    font-size: 12px;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
  }
}

.detran-prof-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
}

.detran-prof-two-cols {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.detran-prof-field {
  margin-bottom: 12px;
}

.detran-prof-label {
  display: block;
  font-size: 12px;
  font-weight: 700;
  color: #334155;
  margin-bottom: 5px;
}

.detran-prof-bday-panel {
  padding: 14px;
  border-radius: 13px;
  background: #fffbeb;
  border: 1px solid #fde68a;
}

.detran-prof-privacy-card {
  margin-top: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: #ffffff;
  border: 1px solid #e2e8f0;
}

.detran-prof-privacy-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 8px 0 0;
  font-size: 12px;
  color: #475569;
  line-height: 1.45;
}

.detran-prof-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-bottom: 10px;
}

.detran-prof-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;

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

.detran-prof-add-tag {
  display: flex;
  align-items: center;
  gap: 8px;
}

@media (max-width: 960px) {
  .detran-prof-grid,
  .detran-prof-two-cols {
    grid-template-columns: 1fr;
  }
  .detran-prof-banner {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
