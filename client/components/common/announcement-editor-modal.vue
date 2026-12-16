<template lang="pug">
  v-dialog(
    :value='value'
    max-width='660'
    persistent
    content-class='detran-ann-editor-dialog'
    @input='$emit("input", $event)'
  )
    v-card.detran-ann-editor
      //- Header institucional com gradiente Detran-MG (padrão design_system.html)
      .detran-ann-editor__header
        .detran-ann-editor__header-left
          .detran-ann-editor__icon-box
            v-icon(size='20' color='#ffffff') mdi-bullhorn
          div
            h3.detran-ann-editor__title {{ editingItem ? 'Editar Comunicado' : 'Publicar Novo Comunicado' }}
            p.detran-ann-editor__subtitle Publicação simplificada em 1 passo com ciência, enquete e recorrência
        button.detran-ann-editor__close(type='button', @click='close', aria-label='Fechar')
          v-icon(size='18' color='#ffffff') mdi-close

      v-card-text.pa-6
        v-alert(v-if='formError', type='error', dense, text, class='mb-4 rounded-lg') {{ formError }}

        v-row(dense)
          v-col(cols='12', sm='7')
            v-text-field(
              v-model='form.title'
              label='Título do Comunicado *'
              placeholder='Ex: Novo horário de atendimento da Coordenação de RH'
              outlined
              dense
              color='#288b4a'
              maxlength='255'
              hide-details='auto'
              class='mb-3'
            )
          v-col(cols='12', sm='5')
            v-select(
              v-model='form.category'
              :items='categoryOptions'
              item-text='label'
              item-value='value'
              label='Categoria / Nível *'
              outlined
              dense
              color='#288b4a'
              hide-details='auto'
              class='mb-3'
            )

        v-row(dense)
          v-col(cols='12', sm='6')
            v-autocomplete(
              v-model='form.senderLabel'
              :items='publisherSelectItems'
              item-text='label'
              item-value='label'
              :loading='loadingSenderOptions'
              label='Emissor / Nome exibido'
              :placeholder='defaultUserName'
              outlined
              dense
              clearable
              color='#288b4a'
              hide-details='auto'
              no-data-text='Nenhum usuário publicador encontrado'
              :menu-props='{ maxHeight: 240, offsetY: true }'
              class='mb-3'
              @change='onSenderLabelSelected'
            )
              template(v-slot:item='{ item }')
                v-list-item-content
                  v-list-item-title.text-body-2.font-weight-medium {{ item.label }}
                  v-list-item-subtitle.text-caption(v-if='item.subtitle') {{ item.subtitle }}
          v-col(cols='12', sm='6')
            v-autocomplete(
              v-model='form.senderRole'
              :items='sectorSelectItems'
              item-text='label'
              item-value='label'
              :loading='loadingSenderOptions'
              label='Setor do Emissor'
              placeholder='Selecione um setor cadastrado...'
              outlined
              dense
              clearable
              color='#288b4a'
              hide-details='auto'
              no-data-text='Nenhum setor ativo cadastrado (Admin > Setores & Unidades)'
              :menu-props='{ maxHeight: 240, offsetY: true }'
              class='mb-3'
            )
              template(v-slot:item='{ item }')
                v-list-item-content
                  v-list-item-title.text-body-2.font-weight-medium {{ item.label }}
                  v-list-item-subtitle.text-caption(v-if='item.subtitle') {{ item.subtitle }}

        .detran-ann-editor__critical-preview(v-if='form.category === "urgent_max"')
          .detran-ann-editor__critical-avatar {{ previewInitials }}
          div
            .detran-ann-editor__critical-overline Comunicado oficial emitido por (Destaque Extremamente Urgente)
            .detran-ann-editor__critical-name
              | {{ effectiveSenderLabel || defaultUserName }}
              span(v-if='effectiveSenderRole')  • {{ effectiveSenderRole }}

        //- Editor rico de conteúdo + cola/recorte/formatação de imagens
        .detran-ann-editor__rich-box.mb-4(:class='{ "is-dragging": isContentDragging }')
          .detran-ann-editor__toolbar
            .detran-ann-editor__toolbar-actions
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  button.detran-ann-editor__tool-btn(
                    type='button'
                    v-bind='attrs'
                    v-on='on'
                    :disabled='previewMode'
                    @click='wrapSelection("**", "**", "texto em negrito")'
                  )
                    v-icon(size='17') mdi-format-bold
                span Negrito (**texto**)

              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  button.detran-ann-editor__tool-btn(
                    type='button'
                    v-bind='attrs'
                    v-on='on'
                    :disabled='previewMode'
                    @click='wrapSelection("*", "*", "texto em itálico")'
                  )
                    v-icon(size='17') mdi-format-italic
                span Itálico (*texto*)

              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  button.detran-ann-editor__tool-btn(
                    type='button'
                    v-bind='attrs'
                    v-on='on'
                    :disabled='previewMode'
                    @click='insertListLines'
                  )
                    v-icon(size='17') mdi-format-list-bulleted
                span Lista com marcadores

              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  button.detran-ann-editor__tool-btn(
                    type='button'
                    v-bind='attrs'
                    v-on='on'
                    :disabled='previewMode'
                    :class='{ "is-active": showLinkHelper }'
                    @click='toggleLinkHelper'
                  )
                    v-icon(size='17') mdi-link-variant-plus
                span Inserir link

              .detran-ann-editor__toolbar-sep

              button.detran-ann-editor__tool-btn.is-image(
                type='button'
                @click='openNewImageStudio()'
              )
                v-icon(size='16' color='#288b4a') mdi-image-edit-outline
                span Imagem (Recortar / Formatar)

            button.detran-ann-editor__preview-toggle(
              type='button'
              :class='{ "is-active": previewMode }'
              @click='previewMode = !previewMode'
            )
              v-icon(size='15') {{ previewMode ? 'mdi-pencil-outline' : 'mdi-eye-outline' }}
              span {{ previewMode ? 'Voltar a editar' : 'Pré-visualizar' }}

          .detran-ann-editor__link-popover(v-if='showLinkHelper && !previewMode')
            v-text-field(
              v-model='linkForm.text'
              label='Texto do link'
              placeholder='Ex.: Manual de Atendimento'
              outlined
              dense
              hide-details
              color='#288b4a'
            )
            v-text-field(
              v-model='linkForm.url'
              label='Endereço (URL)'
              placeholder='https://... ou /pagina'
              outlined
              dense
              hide-details
              color='#288b4a'
              @keyup.enter='applyLinkInsert'
            )
            v-btn(
              depressed
              small
              color='#288b4a'
              dark
              @click='applyLinkInsert'
            ) Inserir
            v-btn(
              icon
              x-small
              @click='showLinkHelper = false'
            )
              v-icon(size='16') mdi-close

          div(
            v-show='!previewMode'
            @paste='handleContentPaste'
            @dragover.prevent='isContentDragging = true'
            @dragleave.prevent='isContentDragging = false'
            @drop.prevent='handleContentDrop'
          )
            v-textarea(
              ref='contentTextarea'
              v-model='form.content'
              label='Conteúdo do Comunicado *'
              placeholder='Digite o comunicado ou cole uma imagem diretamente aqui com Ctrl+V...'
              outlined
              color='#288b4a'
              rows='5'
              hide-details='auto'
            )
            .detran-ann-editor__paste-hint
              v-icon(size='14' color='#288b4a') mdi-content-paste
              span Você pode colar imagens (Ctrl+V) ou arrastá-las aqui para recortar e formatar.

          .detran-ann-editor__preview-surface(v-show='previewMode')
            .detran-ann-rich-body(
              v-if='renderedPreviewHtml'
              v-html='renderedPreviewHtml'
            )
            .detran-ann-editor__preview-empty(v-else)
              | Digite algum texto ou insira uma imagem para pré-visualizar o comunicado.

          //- Imagens inseridas neste comunicado (permite re-editar/recortar/reformatar a qualquer momento)
          .detran-ann-editor__media-list(v-if='extractedImages.length > 0')
            .detran-ann-editor__media-header
              v-icon(size='15' color='#1e6f3b') mdi-image-multiple-outline
              span Imagens no comunicado ({{ extractedImages.length }})
            .detran-ann-editor__media-item(
              v-for='img in extractedImages'
              :key='img.index'
            )
              img.detran-ann-editor__media-thumb(
                :src='img.url'
                :alt='img.caption || "Miniatura"'
              )
              .detran-ann-editor__media-info
                .detran-ann-editor__media-caption {{ img.caption || 'Imagem sem legenda' }}
                .detran-ann-editor__media-meta {{ describeImageMeta(img) }}
              .detran-ann-editor__media-btns
                v-btn(
                  text
                  x-small
                  color='#1e6f3b'
                  @click='openEditImageStudio(img)'
                )
                  v-icon(left size='14') mdi-crop
                  | Recortar / Formatar
                v-btn(
                  icon
                  x-small
                  color='#dc2626'
                  title='Remover imagem do comunicado'
                  @click='removeImageAt(img.index)'
                )
                  v-icon(size='16') mdi-delete-outline

        announcement-image-studio(
          v-model='imageStudio.open'
          :initial-source='imageStudio.source'
          :initial-meta='imageStudio.meta'
          :initial-caption='imageStudio.caption'
          :initial-filename='imageStudio.filename'
          :is-edit-existing='imageStudio.editIndex >= 0'
          @apply='onImageStudioApply'
        )

        .detran-ann-editor__options-grid.mb-4
          label.detran-ann-editor__option-box(:class='{ "is-locked": form.category === "urgent_max" }')
            input(
              type='checkbox'
              :checked='effectiveRequireAck'
              :disabled='form.category === "urgent_max"'
              @change='form.requireAck = $event.target.checked'
            )
            div
              .detran-ann-editor__option-title Exigir botão "Confirmar Ciência"
              .detran-ann-editor__option-sub
                | {{ form.category === 'urgent_max' ? 'Obrigatório em Extremamente Urgente' : 'Registra ciência por usuário autenticado' }}

          .detran-ann-editor__option-box.is-ttl
            div
              .detran-ann-editor__option-title Auto-Expiração (TTL)
              .detran-ann-editor__option-sub Remove do mural após a data
            select.detran-ann-editor__ttl-select(v-model='form.ttlPreset')
              option(value='none') Sem expiração
              option(value='today') Hoje (23:59)
              option(value='3d') 3 dias
              option(value='7d') 7 dias
              option(value='custom') Datas personalizadas

          label.detran-ann-editor__option-box.is-featured
            input(
              type='checkbox'
              v-model='form.isFeatured'
            )
            div
              .detran-ann-editor__option-title
                v-icon(size='14' color='#d97706' class='mr-1') mdi-star
                | Destacar no Slide da Home
              .detran-ann-editor__option-sub Exibe este comunicado com prioridade nos slides da Home (padrão em Extremamente Urgente)

        v-row(dense, v-if='form.ttlPreset === "custom"', class='mb-2')
          v-col(cols='12', sm='6')
            v-text-field(
              v-model='form.startsAtLocal'
              label='Início da Vigência'
              type='datetime-local'
              outlined
              dense
              color='#288b4a'
            )
          v-col(cols='12', sm='6')
            v-text-field(
              v-model='form.endsAtLocal'
              label='Fim da Vigência'
              type='datetime-local'
              outlined
              dense
              color='#288b4a'
            )

        .detran-ann-editor__section.mb-3
          .detran-ann-editor__section-head
            span
              v-icon(size='15' color='#288b4a' class='mr-1') mdi-repeat
              | Recorrência Automática
            select.detran-ann-editor__ttl-select(v-model='form.recurrenceType')
              option(value='none') Publicação Única
              option(value='daily') Diário
              option(value='weekly') Semanal
              option(value='monthly') Mensal

          .mt-3(v-if='form.recurrenceType === "weekly"')
            .detran-ann-editor__mini-label Dias da semana ativos:
            .d-flex.flex-wrap(style='gap: 6px;')
              button.detran-ann-editor__day-chip(
                v-for='wd in weekdayOptions'
                :key='wd.value'
                type='button'
                :class='{ "is-selected": form.daysOfWeek.includes(wd.value) }'
                @click='toggleWeekday(wd.value)'
              ) {{ wd.label }}

          .mt-3(v-if='form.recurrenceType === "monthly"')
            v-text-field(
              v-model.number='form.dayOfMonth'
              label='Dia do Mês (1 a 31)'
              type='number'
              min='1'
              max='31'
              outlined
              dense
              color='#288b4a'
              hide-details
            )

          v-row(dense, v-if='form.recurrenceType !== "none"', class='mt-2')
            v-col(cols='12', sm='6')
              v-text-field(
                v-model='form.startTime'
                label='Horário Início (opcional)'
                type='time'
                outlined
                dense
                color='#288b4a'
                hide-details
              )
            v-col(cols='12', sm='6')
              v-text-field(
                v-model='form.endTime'
                label='Horário Fim (opcional)'
                type='time'
                outlined
                dense
                color='#288b4a'
                hide-details
              )

        .detran-ann-editor__section
          .detran-ann-editor__section-head
            label.detran-ann-editor__poll-toggle
              input(type='checkbox', v-model='form.enablePoll')
              span Incluir Enquete Rápida (voto em 1 clique)
            button.detran-ann-editor__add-opt(
              v-if='form.enablePoll && form.pollTexts.length < 6'
              type='button'
              @click='form.pollTexts.push("")'
            ) + Adicionar opção

          .mt-2(v-if='form.enablePoll')
            .detran-ann-editor__poll-row(v-for='(opt, idx) in form.pollTexts', :key='"p-" + idx')
              input.detran-ann-editor__poll-input(
                v-model='form.pollTexts[idx]'
                type='text'
                :placeholder='"Opção " + (idx + 1)'
                maxlength='180'
              )
              button.detran-ann-editor__poll-rm(
                v-if='form.pollTexts.length > 2'
                type='button'
                @click='form.pollTexts.splice(idx, 1)'
                aria-label='Remover opção'
              )
                v-icon(size='14' color='#94a3b8') mdi-close

        v-switch(
          v-if='editingItem'
          v-model='form.isActive'
          label='Comunicado ativo para exibição'
          color='#288b4a'
          hide-details
          dense
          class='mt-3'
        )

      .detran-ann-editor__footer
        button.detran-ann-editor__cancel(type='button', @click='close') Cancelar
        button.detran-ann-editor__submit(
          type='button'
          :disabled='saving'
          @click='submit'
        )
          v-icon(size='16' color='#ffffff') mdi-check-circle-outline
          span {{ saving ? 'Publicando...' : (editingItem ? 'Salvar Alterações' : 'Publicar no Mural') }}
</template>

<script>
import { get } from 'vuex-pathify'
import AnnouncementImageStudio from './announcement-image-studio.vue'
import {
  DEFAULT_IMAGE_META,
  extractAnnouncementImages,
  replaceAnnouncementImageAt,
  removeAnnouncementImageAt,
  renderAnnouncementHtml
} from '../../helpers/announcement-content'
import {
  WEEKDAY_OPTIONS,
  getInitials,
  computeExpiryFromPreset
} from '../../helpers/announcements'

const createEmptyForm = () => ({
  title: '',
  content: '',
  category: 'urgent_max',
  senderLabel: '',
  senderRole: '',
  requireAck: false,
  isFeatured: true,
  ttlPreset: '7d',
  startsAtLocal: '',
  endsAtLocal: '',
  recurrenceType: 'none',
  daysOfWeek: [1, 3, 5],
  dayOfMonth: 1,
  startTime: '',
  endTime: '',
  enablePoll: false,
  pollTexts: ['', ''],
  isActive: true
})

export default {
  name: 'AnnouncementEditorModal',
  components: {
    AnnouncementImageStudio
  },
  props: {
    value: { type: Boolean, default: false },
    editingItem: { type: Object, default: null }
  },
  data () {
    return {
      saving: false,
      formError: '',
      loadingSenderOptions: false,
      suppressCategoryFeaturedSync: false,
      senderEntries: [],
      sectorEntries: [],
      previewMode: false,
      isContentDragging: false,
      showLinkHelper: false,
      linkForm: { text: '', url: 'https://' },
      imageStudio: {
        open: false,
        source: '',
        filename: 'comunicado_imagem.png',
        caption: '',
        meta: { ...DEFAULT_IMAGE_META },
        editIndex: -1
      },
      form: createEmptyForm(),
      weekdayOptions: WEEKDAY_OPTIONS,
      categoryOptions: [
        { value: 'urgent_max', label: '🚨 Extremamente Urgente (Alta Gestão / ASCOM)' },
        { value: 'urgent', label: 'Oficial / Urgente' },
        { value: 'rh', label: 'RH & Gestão de Pessoas' },
        { value: 'ti', label: 'TI & Sistemas' },
        { value: 'event', label: 'Eventos & Clima' },
        { value: 'info', label: 'Informativo' }
      ]
    }
  },
  computed: {
    rawUserName: get('user/name'),
    rawJobTitle: get('user/jobTitle'),
    defaultUserName () {
      if (this.rawUserName && this.rawUserName !== 'Guest') return this.rawUserName
      return 'Comunicação Interna'
    },
    effectiveRequireAck () {
      return this.form.category === 'urgent_max' ? true : Boolean(this.form.requireAck)
    },
    publisherSelectItems () {
      const items = this.senderEntries.map(entry => ({
        label: entry.label,
        subtitle: [entry.jobTitle, entry.email].filter(Boolean).join(' • '),
        matchedSector: entry.matchedSector || ''
      }))
      const current = String(this.form.senderLabel || '').trim()
      if (current && !items.some(i => i.label.toLowerCase() === current.toLowerCase())) {
        items.push({ label: current, subtitle: 'Valor atual', matchedSector: '' })
      }
      return items
    },
    sectorSelectItems () {
      const items = this.sectorEntries.map(sec => ({
        label: sec.label,
        subtitle: sec.acronym ? `Sigla: ${sec.acronym}` : ''
      }))
      const current = String(this.form.senderRole || '').trim()
      if (current && !items.some(i => i.label.toLowerCase() === current.toLowerCase())) {
        items.push({ label: current, subtitle: 'Valor anterior' })
      }
      return items
    },
    effectiveSenderLabel () {
      return String(this.form.senderLabel || '').trim()
    },
    effectiveSenderRole () {
      return String(this.form.senderRole || '').trim()
    },
    previewInitials () {
      return getInitials(this.effectiveSenderLabel || this.defaultUserName)
    },
    extractedImages () {
      return extractAnnouncementImages(this.form.content)
    },
    renderedPreviewHtml () {
      return renderAnnouncementHtml(this.form.content)
    }
  },
  watch: {
    value (opened) {
      if (opened) {
        this.initForm()
        this.loadSenderOptions()
      }
    },
    'form.category' (nextCategory, prevCategory) {
      if (this.suppressCategoryFeaturedSync) return
      if (nextCategory === 'urgent_max' && prevCategory !== 'urgent_max') {
        this.form.isFeatured = true
      }
    }
  },
  methods: {
    toLocalInput (iso) {
      if (!iso) return ''
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return ''
      const pad = n => String(n).padStart(2, '0')
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    },
    initForm () {
      this.suppressCategoryFeaturedSync = true
      this.formError = ''
      this.previewMode = false
      this.isContentDragging = false
      this.showLinkHelper = false
      this.linkForm = { text: '', url: 'https://' }
      this.imageStudio = {
        open: false,
        source: '',
        filename: 'comunicado_imagem.png',
        caption: '',
        meta: { ...DEFAULT_IMAGE_META },
        editIndex: -1
      }
      if (this.editingItem) {
        const item = this.editingItem
        const cfg = item.recurrenceConfig || {}
        const pollOpts = item.poll && Array.isArray(item.poll.options) ?
          item.poll.options.map(o => o.text) :
          []
        this.form = {
          title: item.title || '',
          content: item.content || '',
          category: item.category || 'info',
          senderLabel: item.senderLabel || '',
          senderRole: item.senderRole || '',
          requireAck: Boolean(item.requireAck),
          isFeatured: Boolean(item.isFeatured),
          ttlPreset: (item.startsAt || item.endsAt) ? 'custom' : 'none',
          startsAtLocal: this.toLocalInput(item.startsAt),
          endsAtLocal: this.toLocalInput(item.endsAt),
          recurrenceType: item.recurrenceType || 'none',
          daysOfWeek: Array.isArray(cfg.daysOfWeek) ? [...cfg.daysOfWeek] : [1, 3, 5],
          dayOfMonth: cfg.dayOfMonth || 1,
          startTime: cfg.startTime || '',
          endTime: cfg.endTime || '',
          enablePoll: pollOpts.length >= 2,
          pollTexts: pollOpts.length >= 2 ? pollOpts : ['', ''],
          isActive: Boolean(item.isActive)
        }
      } else {
        this.form = {
          ...createEmptyForm(),
          senderLabel: this.rawUserName && this.rawUserName !== 'Guest' ? this.rawUserName : '',
          senderRole: ''
        }
      }
      this.$nextTick(() => {
        this.suppressCategoryFeaturedSync = false
      })
    },
    async loadSenderOptions () {
      this.loadingSenderOptions = true
      try {
        const resp = await fetch('/api/detran/announcements/sender-options', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && data.ok) {
          this.senderEntries = Array.isArray(data.senders) ? data.senders : []
          this.sectorEntries = Array.isArray(data.sectors) ? data.sectors : []
          if (!this.editingItem && this.form.senderLabel) {
            const matched = this.senderEntries.find(e => e.label.toLowerCase() === String(this.form.senderLabel).trim().toLowerCase())
            if (matched) {
              this.form.senderLabel = matched.label
              if (!this.form.senderRole && matched.matchedSector) {
                this.form.senderRole = matched.matchedSector
              }
            }
          }
        }
      } catch (err) {
        // Falha silenciosa mantendo estado atual
      } finally {
        this.loadingSenderOptions = false
      }
    },
    onSenderLabelSelected (selectedValue) {
      const clean = String(selectedValue || '').trim()
      if (!clean) return
      const match = this.senderEntries.find(e => e.label.toLowerCase() === clean.toLowerCase())
      if (match && match.matchedSector && !this.form.senderRole) {
        this.form.senderRole = match.matchedSector
      }
    },
    toggleWeekday (day) {
      const idx = this.form.daysOfWeek.indexOf(day)
      if (idx >= 0) this.form.daysOfWeek.splice(idx, 1)
      else this.form.daysOfWeek.push(day)
    },
    close () {
      this.$emit('input', false)
    },
    async submit () {
      this.formError = ''
      if (!this.form.title.trim() || !this.form.content.trim()) {
        this.formError = 'Preencha o título e o conteúdo do comunicado.'
        return
      }

      let startsAt = null
      let endsAt = null
      if (this.form.ttlPreset === 'custom') {
        startsAt = this.form.startsAtLocal ? new Date(this.form.startsAtLocal).toISOString() : null
        endsAt = this.form.endsAtLocal ? new Date(this.form.endsAtLocal).toISOString() : null
      } else {
        endsAt = computeExpiryFromPreset(this.form.ttlPreset)
      }

      const pollOptions = this.form.enablePoll ?
        this.form.pollTexts.map(t => String(t || '').trim()).filter(Boolean) :
        []
      if (this.form.enablePoll && pollOptions.length < 2) {
        this.formError = 'Informe pelo menos 2 opções para a enquete ou desmarque a opção de enquete.'
        return
      }

      this.saving = true
      try {
        const payload = {
          title: this.form.title,
          content: this.form.content,
          category: this.form.category,
          senderLabel: this.effectiveSenderLabel,
          senderRole: this.effectiveSenderRole,
          requireAck: this.effectiveRequireAck,
          isFeatured: Boolean(this.form.isFeatured),
          pollOptions,
          isActive: this.editingItem ? Boolean(this.form.isActive) : true,
          startsAt,
          endsAt,
          recurrenceType: this.form.recurrenceType,
          recurrenceConfig: {
            daysOfWeek: this.form.daysOfWeek,
            dayOfMonth: Number(this.form.dayOfMonth) || 1,
            startTime: this.form.startTime || '',
            endTime: this.form.endTime || ''
          }
        }

        const url = this.editingItem ?
          `/api/detran/announcements/${this.editingItem.id}` :
          '/api/detran/announcements'
        const method = this.editingItem ? 'PUT' : 'POST'

        const resp = await fetch(url, {
          method,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(payload)
        })
        const data = await resp.json()
        if (!resp.ok || !data.ok) {
          this.formError = data.error || 'Erro ao publicar comunicado.'
          return
        }
        this.$emit('saved', data.announcement)
        this.close()
      } catch (err) {
        this.formError = 'Erro de conexão ao salvar comunicado.'
      } finally {
        this.saving = false
      }
    },
    getTextareaElement () {
      const comp = this.$refs.contentTextarea
      if (!comp || !comp.$el) return null
      return comp.$el.querySelector('textarea')
    },
    insertAtCursor (snippet) {
      const text = this.form.content || ''
      const el = this.getTextareaElement()
      if (!el || typeof el.selectionStart !== 'number') {
        const prefix = text && !text.endsWith('\n') ? '\n' : ''
        this.form.content = `${text}${prefix}${snippet}`
        return
      }
      const start = el.selectionStart
      const end = el.selectionEnd
      this.form.content = `${text.slice(0, start)}${snippet}${text.slice(end)}`
      this.$nextTick(() => {
        const nextPos = start + snippet.length
        el.focus()
        el.setSelectionRange(nextPos, nextPos)
      })
    },
    wrapSelection (before, after, placeholder) {
      const text = this.form.content || ''
      const el = this.getTextareaElement()
      if (!el || typeof el.selectionStart !== 'number') {
        this.insertAtCursor(`${before}${placeholder}${after}`)
        return
      }
      const start = el.selectionStart
      const end = el.selectionEnd
      const selected = text.slice(start, end) || placeholder
      const wrapped = `${before}${selected}${after}`
      this.form.content = `${text.slice(0, start)}${wrapped}${text.slice(end)}`
      this.$nextTick(() => {
        el.focus()
        el.setSelectionRange(start + before.length, start + before.length + selected.length)
      })
    },
    insertListLines () {
      const text = this.form.content || ''
      const el = this.getTextareaElement()
      if (!el || typeof el.selectionStart !== 'number') {
        this.insertAtCursor('\n- Item da lista')
        return
      }
      const start = el.selectionStart
      const end = el.selectionEnd
      const selected = text.slice(start, end)
      const replacement = selected ?
        selected.split('\n').map(line => (line.trim().startsWith('- ') ? line : `- ${line}`)).join('\n') :
        `${start > 0 && text[start - 1] !== '\n' ? '\n' : ''}- Item da lista`
      this.form.content = `${text.slice(0, start)}${replacement}${text.slice(end)}`
      this.$nextTick(() => {
        el.focus()
        el.setSelectionRange(start, start + replacement.length)
      })
    },
    toggleLinkHelper () {
      this.showLinkHelper = !this.showLinkHelper
      if (this.showLinkHelper) {
        const el = this.getTextareaElement()
        const selected = el && typeof el.selectionStart === 'number' ?
          (this.form.content || '').slice(el.selectionStart, el.selectionEnd).trim() :
          ''
        this.linkForm = {
          text: selected || '',
          url: 'https://'
        }
      }
    },
    applyLinkInsert () {
      const rawUrl = (this.linkForm.url || '').trim()
      if (!rawUrl || (!rawUrl.startsWith('/') && !/^https?:\/\//i.test(rawUrl))) {
        this.formError = 'Informe um endereço de link válido iniciando com https://, http:// ou /.'
        return
      }
      this.formError = ''
      const label = (this.linkForm.text || '').trim() || rawUrl
      this.insertAtCursor(`[${label}](${rawUrl})`)
      this.showLinkHelper = false
    },
    openNewImageStudio (source = '', filename = 'comunicado_imagem.png') {
      this.imageStudio = {
        open: true,
        source,
        filename,
        caption: '',
        meta: { ...DEFAULT_IMAGE_META },
        editIndex: -1
      }
    },
    openEditImageStudio (imgItem) {
      this.imageStudio = {
        open: true,
        source: imgItem.url,
        filename: 'comunicado_imagem.png',
        caption: imgItem.caption || '',
        meta: { ...imgItem.meta },
        editIndex: imgItem.index
      }
    },
    removeImageAt (index) {
      this.form.content = removeAnnouncementImageAt(this.form.content, index)
    },
    openStudioFromFile (file) {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        this.formError = 'Arquivo inválido. Cole ou arraste uma imagem PNG, JPG, WEBP, GIF ou BMP.'
        return
      }
      this.formError = ''
      const reader = new FileReader()
      reader.onload = e => {
        const result = e.target ? e.target.result : ''
        if (typeof result === 'string' && result) {
          this.openNewImageStudio(result, file.name || `print_${Date.now()}.png`)
        }
      }
      reader.readAsDataURL(file)
    },
    handleContentPaste (evt) {
      const clipboard = evt.clipboardData || window.clipboardData
      if (!clipboard) return
      const items = clipboard.items ? Array.from(clipboard.items) : []
      const imgItem = items.find(item => item.type && item.type.startsWith('image/'))
      if (imgItem) {
        evt.preventDefault()
        const file = imgItem.getAsFile()
        if (file) {
          this.openStudioFromFile(file)
        }
      }
    },
    handleContentDrop (evt) {
      this.isContentDragging = false
      const files = evt.dataTransfer ? evt.dataTransfer.files : null
      if (files && files.length > 0) {
        const imgFile = Array.from(files).find(f => f.type && f.type.startsWith('image/'))
        if (imgFile) {
          this.openStudioFromFile(imgFile)
        }
      }
    },
    onImageStudioApply ({ token }) {
      if (!token) return
      if (this.imageStudio.editIndex >= 0) {
        this.form.content = replaceAnnouncementImageAt(
          this.form.content,
          this.imageStudio.editIndex,
          token
        )
      } else {
        const text = this.form.content || ''
        const prefix = text && !text.endsWith('\n') ? '\n\n' : ''
        this.insertAtCursor(`${prefix}${token}\n`)
      }
    },
    describeImageMeta (img) {
      const sizeMap = { sm: 'Pequena (40%)', md: 'Média (65%)', lg: 'Grande (100%)' }
      const alignMap = { left: 'Esquerda', center: 'Centralizada', right: 'Direita' }
      const borderMap = { none: 'Sem borda', soft: 'Borda sutil', card: 'Cartão' }
      const meta = (img && img.meta) || DEFAULT_IMAGE_META
      return `${sizeMap[meta.size] || 'Grande'} · ${alignMap[meta.align] || 'Centralizada'} · ${borderMap[meta.border] || 'Borda sutil'}`
    }
  }
}
</script>

<style lang="scss">
.detran-ann-editor-dialog {
  border-radius: 1rem !important;
  overflow: hidden;
  box-shadow: 0 18px 40px -10px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.08) !important;
}
</style>

<style lang="scss" scoped>
@import '../../themes/detran/scss/variables';

.detran-ann-editor {
  font-family: $font-family-base;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 1rem 1.375rem;
    background: linear-gradient(135deg, $detran-700 0%, $detran-900 100%);
  }

  &__header-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__icon-box {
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

  &__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 700;
    color: #ffffff;
  }

  &__subtitle {
    margin: 2px 0 0;
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.8);
  }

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

    &:hover {
      background: rgba(255, 255, 255, 0.24);
    }
  }

  &__critical-preview {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 1rem;
    padding: 9px 12px;
    border-radius: $radius-lg;
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-left: 4px solid #ef4444;
  }

  &__critical-avatar {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #dc2626;
    color: #ffffff;
    font-size: 11px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__critical-overline {
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #b91c1c;
  }

  &__critical-name {
    font-size: 0.8125rem;
    font-weight: 700;
    color: $slate-800;

    span {
      font-weight: 500;
      color: $slate-500;
    }
  }

  &__options-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    gap: 10px;
  }

  &__option-box {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border-radius: $radius-lg;
    background: $slate-50;
    border: 1px solid $slate-200;
    cursor: pointer;

    &.is-ttl {
      justify-content: space-between;
      cursor: default;
    }

    &.is-featured {
      grid-column: 1 / -1;
      background: #fffbeb;
      border-color: #fde68a;
    }

    input[type='checkbox'] {
      accent-color: $detran-500;
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }
  }

  &__option-title {
    font-size: 0.75rem;
    font-weight: 600;
    color: $slate-800;
  }

  &__option-sub {
    font-size: 11px;
    color: $slate-500;
  }

  &__ttl-select {
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    color: $slate-700;
    background: $color-white;
    border: 1px solid $slate-300;
    border-radius: $radius-md;
    padding: 5px 8px;
    outline: none;
  }

  &__section {
    padding: 10px 12px;
    border-radius: $radius-lg;
    background: $slate-50;
    border: 1px solid $slate-200;
  }

  &__section-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 0.75rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__mini-label {
    font-size: 11px;
    color: $slate-500;
    margin-bottom: 6px;
  }

  &__day-chip {
    padding: 4px 10px;
    border-radius: $radius-full;
    border: 1px solid $slate-300;
    background: $color-white;
    color: $slate-700;
    font-family: $font-family-base;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;

    &.is-selected {
      background: $detran-600;
      border-color: $detran-600;
      color: #ffffff;
    }
  }

  &__poll-toggle {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    cursor: pointer;

    input {
      accent-color: $detran-500;
    }
  }

  &__add-opt {
    background: transparent;
    border: none;
    color: $detran-700;
    font-family: $font-family-base;
    font-size: 11px;
    font-weight: 700;
    cursor: pointer;
  }

  &__poll-row {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
  }

  &__poll-input {
    flex: 1;
    background: $color-white;
    border: 1px solid $slate-300;
    border-radius: $radius-md;
    padding: 6px 10px;
    font-size: 0.75rem;
    color: $slate-800;
    outline: none;

    &:focus {
      border-color: $detran-500;
    }
  }

  &__poll-rm {
    width: 26px;
    height: 26px;
    border-radius: $radius-sm;
    background: transparent;
    border: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    &:hover {
      background: $slate-200;
    }
  }

  &__footer {
    padding: 0.875rem 1.375rem;
    background: $slate-50;
    border-top: 1px solid $slate-200;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  &__cancel {
    padding: 8px 14px;
    border-radius: $radius-md;
    background: transparent;
    border: none;
    color: $slate-600;
    font-family: $font-family-base;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      background: $slate-200;
    }
  }

  &__submit {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 18px;
    border-radius: $radius-md;
    background: $detran-600;
    border: none;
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
    &:disabled {
      opacity: 0.65;
      cursor: default;
    }
  }

  &__rich-box {
    border: 1px solid $slate-200;
    border-radius: $radius-md;
    padding: 10px;
    background: #ffffff;
    transition: border-color 0.2s ease, background-color 0.2s ease;

    &.is-dragging {
      border-color: $detran-600;
      background: #eef8f1;
    }
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 10px;
    padding-bottom: 8px;
    border-bottom: 1px solid $slate-200;
  }

  &__toolbar-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
  }

  &__toolbar-sep {
    width: 1px;
    height: 20px;
    background: $slate-200;
    margin: 0 4px;
  }

  &__tool-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 8px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: transparent;
    color: $slate-700;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover:not(:disabled) {
      background: $slate-100;
      border-color: $slate-200;
      color: $detran-800;
    }

    &:disabled {
      opacity: 0.45;
      cursor: default;
    }

    &.is-active {
      background: #eef8f1;
      border-color: #bbf7d0;
      color: $detran-800;
    }

    &.is-image {
      background: #eef8f1;
      border: 1px solid #ccebd7;
      color: #144835;

      &:hover {
        background: #dcfce7;
        border-color: #288b4a;
      }
    }
  }

  &__preview-toggle {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding: 0 10px;
    border-radius: 999px;
    border: 1px solid $slate-200;
    background: $slate-50;
    color: $slate-700;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover,
    &.is-active {
      background: #eef8f1;
      border-color: $detran-600;
      color: $detran-800;
    }
  }

  &__link-popover {
    display: grid;
    grid-template-columns: 1fr 1.2fr auto auto;
    gap: 8px;
    align-items: center;
    padding: 8px 10px;
    margin-bottom: 10px;
    border-radius: 8px;
    background: $slate-50;
    border: 1px solid $slate-200;

    @media (max-width: 600px) {
      grid-template-columns: 1fr;
    }
  }

  &__paste-hint {
    margin-top: 6px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 0.72rem;
    color: $slate-500;
  }

  &__preview-surface {
    min-height: 132px;
    padding: 12px;
    border-radius: 8px;
    background: $slate-50;
    border: 1px dashed $slate-300;
  }

  &__preview-empty {
    font-size: 0.8125rem;
    color: $slate-400;
    font-style: italic;
  }

  &__media-list {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px dashed $slate-200;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  &__media-header {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: $slate-600;
  }

  &__media-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 6px 8px;
    border-radius: 8px;
    background: $slate-50;
    border: 1px solid $slate-200;
  }

  &__media-thumb {
    width: 42px;
    height: 42px;
    border-radius: 6px;
    object-fit: cover;
    border: 1px solid $slate-200;
    flex-shrink: 0;
  }

  &__media-info {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__media-caption {
    font-size: 0.78rem;
    font-weight: 600;
    color: $slate-800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__media-meta {
    font-size: 0.7rem;
    color: $slate-500;
  }

  &__media-btns {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }
}
</style>
<style lang="scss">
@import '../../themes/detran/scss/announcement-media';
</style>
