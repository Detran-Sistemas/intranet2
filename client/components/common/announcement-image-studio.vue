<template lang="pug">
v-dialog(
  :value='value'
  @input='onDialogInput'
  max-width='940'
  persistent
  scrollable
)
  v-card.detran-img-studio(rounded='xl')
    .detran-img-studio__header
      .detran-img-studio__title-wrap
        .detran-img-studio__badge
          v-icon(color='#288b4a' size='20') mdi-image-edit-outline
        div
          h3.detran-img-studio__title Recortar e Formatar Imagem
          p.detran-img-studio__subtitle Ajuste o enquadramento, tamanho e estilo antes de inserir no comunicado.
      v-btn(
        icon
        small
        color='#64748b'
        :disabled='uploading'
        @click='closeStudio'
      )
        v-icon mdi-close

    v-divider

    v-card-text.detran-img-studio__body(
      @paste='handlePasteEvent'
      @dragover.prevent='isDragging = true'
      @dragleave.prevent='isDragging = false'
      @drop.prevent='handleDropEvent'
    )
      input(
        ref='fileInput'
        type='file'
        accept='image/png,image/jpeg,image/gif,image/webp,image/bmp'
        style='display: none'
        @change='handleFileSelected'
      )

      .detran-img-studio__empty(
        v-if='!loadedImage'
        :class='{ "is-dragging": isDragging }'
      )
        v-icon(size='44' color='#288b4a') mdi-image-plus
        .detran-img-studio__empty-title Cole uma imagem (Ctrl+V), arraste para cá ou selecione um arquivo
        .detran-img-studio__empty-hint Formatos aceitos: PNG, JPG, WEBP, GIF ou BMP (máx. 10 MB)
        v-btn.mt-3(
          depressed
          color='#288b4a'
          dark
          @click='triggerFilePicker'
        )
          v-icon(left size='18') mdi-upload
          | Selecionar Imagem

      .detran-img-studio__grid(v-else)
        //- Coluna esquerda: Canvas de recorte interativo
        .detran-img-studio__crop-col
          .detran-img-studio__toolbar
            .detran-img-studio__toolbar-group
              span.detran-img-studio__toolbar-label Proporção:
              v-btn-toggle(
                v-model='aspectRatioKey'
                mandatory
                dense
                color='#288b4a'
              )
                v-btn(
                  v-for='preset in aspectPresets'
                  :key='preset.key'
                  :value='preset.key'
                  x-small
                  @click='applyAspectRatio(preset.ratio)'
                ) {{ preset.label }}
            .detran-img-studio__toolbar-group
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  v-btn(icon small v-bind='attrs' v-on='on' @click='rotateImage(-90)')
                    v-icon(size='18') mdi-rotate-left
                span Girar 90° para a esquerda
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  v-btn(icon small v-bind='attrs' v-on='on' @click='rotateImage(90)')
                    v-icon(size='18') mdi-rotate-right
                span Girar 90° para a direita
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  v-btn(icon small v-bind='attrs' v-on='on' @click='resetCrop')
                    v-icon(size='18') mdi-crop-free
                span Restaurar recorte original
              v-btn(
                text
                x-small
                color='#1e6f3b'
                @click='triggerFilePicker'
              )
                v-icon(left size='15') mdi-swap-horizontal
                | Trocar

          .detran-img-studio__canvas-wrap(:class='{ "is-dragging": isDragging }')
            canvas.detran-img-studio__canvas(
              ref='cropCanvas'
              @mousedown='onPointerDown'
              @touchstart.prevent='onPointerDown'
            )

          .detran-img-studio__crop-meta
            span
              v-icon(size='14' color='#288b4a' class='mr-1') mdi-crop
              | Área recortada: {{ croppedPixelSize.width }} × {{ croppedPixelSize.height }} px
            span.detran-img-studio__crop-tip Arraste os cantos para recortar ou mova o quadro

        //- Coluna direita: Formatação de exibição no comunicado
        .detran-img-studio__format-col
          .detran-img-studio__section
            label.detran-img-studio__label Tamanho no cartão
            .detran-img-studio__pills
              button.detran-img-studio__pill(
                v-for='opt in sizeOptions'
                :key='opt.value'
                type='button'
                :class='{ "is-active": form.size === opt.value }'
                @click='form.size = opt.value'
              ) {{ opt.label }}

          .detran-img-studio__section
            label.detran-img-studio__label Alinhamento
            .detran-img-studio__pills
              button.detran-img-studio__pill(
                v-for='opt in alignOptions'
                :key='opt.value'
                type='button'
                :class='{ "is-active": form.align === opt.value }'
                @click='form.align = opt.value'
              )
                v-icon(size='15' class='mr-1') {{ opt.icon }}
                | {{ opt.label }}

          .detran-img-studio__section
            label.detran-img-studio__label Cantos arredondados
            .detran-img-studio__pills
              button.detran-img-studio__pill(
                v-for='opt in radiusOptions'
                :key='opt.value'
                type='button'
                :class='{ "is-active": form.radius === opt.value }'
                @click='form.radius = opt.value'
              ) {{ opt.label }}

          .detran-img-studio__section
            label.detran-img-studio__label Moldura e destaque
            .detran-img-studio__pills
              button.detran-img-studio__pill(
                v-for='opt in borderOptions'
                :key='opt.value'
                type='button'
                :class='{ "is-active": form.border === opt.value }'
                @click='form.border = opt.value'
              ) {{ opt.label }}

          .detran-img-studio__section
            v-text-field(
              v-model='form.caption'
              label='Legenda (opcional)'
              placeholder='Ex.: Fluxograma atualizado de atendimento'
              outlined
              dense
              color='#288b4a'
              hide-details
              maxlength='140'
            )

          .detran-img-studio__preview-box
            .detran-img-studio__preview-title Pré-visualização no cartão
            .detran-img-studio__preview-stage
              .detran-img-studio__preview-figure(
                :class='previewClasses'
              )
                canvas.detran-img-studio__preview-canvas(ref='previewCanvas')
                .detran-img-studio__preview-caption(v-if='form.caption && form.caption.trim()') {{ form.caption }}

      v-alert.mt-3(
        v-if='errorMessage'
        type='error'
        dense
        outlined
      ) {{ errorMessage }}

    v-divider

    v-card-actions.detran-img-studio__footer
      .detran-img-studio__footer-hint
        v-icon(size='15' color='#64748b' class='mr-1') mdi-clipboard-check-outline
        | Você também pode colar prints direto com Ctrl+V.
      v-spacer
      v-btn(
        text
        color='#475569'
        :disabled='uploading'
        @click='closeStudio'
      ) Cancelar
      v-btn(
        depressed
        color='#288b4a'
        dark
        :disabled='!loadedImage || uploading'
        :loading='uploading'
        @click='confirmAndApply'
      )
        v-icon(left size='18') mdi-check
        | {{ isEditExisting ? 'Atualizar Imagem' : 'Inserir no Comunicado' }}
</template>

<script>
import {
  DEFAULT_IMAGE_META,
  buildAnnouncementImageToken,
  normalizeAnnouncementImageMeta
} from '../../helpers/announcement-content'

const HANDLE_HIT_RADIUS = 14
const MIN_CROP_SIZE = 24
const MAX_CANVAS_W = 540
const MAX_CANVAS_H = 360
const MAX_EXPORT_DIM = 1920

export default {
  name: 'AnnouncementImageStudio',
  props: {
    value: {
      type: Boolean,
      default: false
    },
    initialSource: {
      type: String,
      default: ''
    },
    initialMeta: {
      type: Object,
      default: () => ({ ...DEFAULT_IMAGE_META })
    },
    initialCaption: {
      type: String,
      default: ''
    },
    initialFilename: {
      type: String,
      default: 'comunicado_imagem.png'
    },
    isEditExisting: {
      type: Boolean,
      default: false
    }
  },
  data () {
    return {
      loadedImage: null,
      sourceFilename: 'comunicado_imagem.png',
      rotationDeg: 0,
      hasCustomSource: false,
      isDragging: false,
      uploading: false,
      errorMessage: '',
      aspectRatioKey: 'free',
      aspectRatio: null,
      cropRect: { x: 0, y: 0, w: 0, h: 0 },
      rotatedSize: { w: 0, h: 0 },
      displayScale: 1,
      dragState: null,
      form: {
        caption: '',
        size: DEFAULT_IMAGE_META.size,
        align: DEFAULT_IMAGE_META.align,
        radius: DEFAULT_IMAGE_META.radius,
        border: DEFAULT_IMAGE_META.border
      },
      aspectPresets: [
        { key: 'free', label: 'Livre', ratio: null },
        { key: '16:9', label: '16:9', ratio: 16 / 9 },
        { key: '4:3', label: '4:3', ratio: 4 / 3 },
        { key: '1:1', label: '1:1', ratio: 1 },
        { key: '3:1', label: 'Banner 3:1', ratio: 3 }
      ],
      sizeOptions: [
        { value: 'sm', label: 'Pequena (40%)' },
        { value: 'md', label: 'Média (65%)' },
        { value: 'lg', label: 'Grande (100%)' }
      ],
      alignOptions: [
        { value: 'left', label: 'Esquerda', icon: 'mdi-format-align-left' },
        { value: 'center', label: 'Centro', icon: 'mdi-format-align-center' },
        { value: 'right', label: 'Direita', icon: 'mdi-format-align-right' }
      ],
      radiusOptions: [
        { value: 'none', label: 'Reto' },
        { value: 'sm', label: 'Suave' },
        { value: 'md', label: 'Médio' },
        { value: 'lg', label: 'Arredondado' }
      ],
      borderOptions: [
        { value: 'none', label: 'Sem borda' },
        { value: 'soft', label: 'Borda sutil' },
        { value: 'card', label: 'Cartão' }
      ]
    }
  },
  computed: {
    croppedPixelSize () {
      return {
        width: Math.max(1, Math.round(this.cropRect.w)),
        height: Math.max(1, Math.round(this.cropRect.h))
      }
    },
    previewClasses () {
      return [
        `is-size-${this.form.size}`,
        `is-align-${this.form.align}`,
        `is-radius-${this.form.radius}`,
        `is-border-${this.form.border}`
      ]
    },
    isImageUnmodified () {
      if (this.hasCustomSource || !this.isEditExisting || !this.initialSource) {
        return false
      }
      const eps = 1
      return (
        this.rotationDeg % 360 === 0 &&
        Math.abs(this.cropRect.x) <= eps &&
        Math.abs(this.cropRect.y) <= eps &&
        Math.abs(this.cropRect.w - this.rotatedSize.w) <= eps &&
        Math.abs(this.cropRect.h - this.rotatedSize.h) <= eps
      )
    }
  },
  watch: {
    value: {
      immediate: true,
      handler (opened) {
        if (opened) {
          this.initStudio()
        } else {
          this.detachGlobalDragListeners()
        }
      }
    },
    initialSource (newSrc) {
      if (this.value && newSrc) {
        this.loadSource(newSrc, false)
      }
    }
  },
  beforeDestroy () {
    this.detachGlobalDragListeners()
  },
  methods: {
    initStudio () {
      this.errorMessage = ''
      this.uploading = false
      this.rotationDeg = 0
      this.aspectRatioKey = 'free'
      this.aspectRatio = null
      this.hasCustomSource = false
      this.sourceFilename = this.initialFilename || 'comunicado_imagem.png'
      const normalized = normalizeAnnouncementImageMeta(this.initialMeta)
      this.form = {
        caption: this.initialCaption || '',
        size: normalized.size,
        align: normalized.align,
        radius: normalized.radius,
        border: normalized.border
      }

      if (this.initialSource) {
        this.loadSource(this.initialSource, !this.isEditExisting)
      } else {
        this.loadedImage = null
      }
    },
    onDialogInput (val) {
      if (!val && !this.uploading) {
        this.closeStudio()
      }
    },
    closeStudio () {
      this.detachGlobalDragListeners()
      this.$emit('input', false)
    },
    triggerFilePicker () {
      if (this.$refs.fileInput) {
        this.$refs.fileInput.value = ''
        this.$refs.fileInput.click()
      }
    },
    handleFileSelected (evt) {
      const file = evt.target && evt.target.files ? evt.target.files[0] : null
      if (file) {
        this.readImageFile(file)
      }
    },
    handleDropEvent (evt) {
      this.isDragging = false
      const files = evt.dataTransfer ? evt.dataTransfer.files : null
      if (files && files.length > 0) {
        this.readImageFile(files[0])
      }
    },
    handlePasteEvent (evt) {
      const clipboard = evt.clipboardData || window.clipboardData
      if (!clipboard) return
      const items = clipboard.items ? Array.from(clipboard.items) : []
      const imgItem = items.find(item => item.type && item.type.startsWith('image/'))
      if (imgItem) {
        evt.preventDefault()
        const file = imgItem.getAsFile()
        if (file) {
          this.readImageFile(file)
        }
      }
    },
    readImageFile (file) {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        this.errorMessage = 'Selecione ou cole um arquivo de imagem válido (PNG, JPG, WEBP, GIF ou BMP).'
        return
      }
      if (file.size > 10 * 1024 * 1024) {
        this.errorMessage = 'A imagem excede o limite de 10 MB. Reduza o arquivo ou recorte antes.'
        return
      }
      this.errorMessage = ''
      this.sourceFilename = file.name || `print_${Date.now()}.png`
      const reader = new FileReader()
      reader.onload = e => {
        const result = e.target ? e.target.result : ''
        if (typeof result === 'string' && result) {
          this.loadSource(result, true)
        }
      }
      reader.onerror = () => {
        this.errorMessage = 'Não foi possível ler o arquivo de imagem.'
      }
      reader.readAsDataURL(file)
    },
    loadSource (src, markAsCustom) {
      this.errorMessage = ''
      const img = new Image()
      img.onload = () => {
        this.loadedImage = img
        this.rotationDeg = 0
        this.hasCustomSource = Boolean(markAsCustom)
        this.aspectRatioKey = 'free'
        this.aspectRatio = null
        this.computeRotatedDimensions()
        this.cropRect = {
          x: 0,
          y: 0,
          w: this.rotatedSize.w,
          h: this.rotatedSize.h
        }
        this.$nextTick(() => {
          this.renderCanvases()
        })
      }
      img.onerror = () => {
        this.errorMessage = 'Não foi possível carregar a imagem para edição.'
      }
      img.src = src
    },
    computeRotatedDimensions () {
      if (!this.loadedImage) {
        this.rotatedSize = { w: 0, h: 0 }
        return
      }
      const quarterTurns = Math.abs(this.rotationDeg / 90) % 2
      this.rotatedSize = quarterTurns === 1 ?
        { w: this.loadedImage.naturalHeight, h: this.loadedImage.naturalWidth } :
        { w: this.loadedImage.naturalWidth, h: this.loadedImage.naturalHeight }
    },
    rotateImage (deltaDeg) {
      if (!this.loadedImage) return
      this.rotationDeg = (this.rotationDeg + deltaDeg + 360) % 360
      this.computeRotatedDimensions()
      this.resetCrop()
    },
    resetCrop () {
      if (!this.loadedImage) return
      this.aspectRatioKey = 'free'
      this.aspectRatio = null
      this.cropRect = {
        x: 0,
        y: 0,
        w: this.rotatedSize.w,
        h: this.rotatedSize.h
      }
      this.renderCanvases()
    },
    applyAspectRatio (ratio) {
      this.aspectRatio = ratio
      if (!this.loadedImage || !ratio) {
        this.renderCanvases()
        return
      }
      const maxW = this.rotatedSize.w
      const maxH = this.rotatedSize.h
      let w = maxW
      let h = w / ratio
      if (h > maxH) {
        h = maxH
        w = h * ratio
      }
      this.cropRect = {
        x: Math.round((maxW - w) / 2),
        y: Math.round((maxH - h) / 2),
        w: Math.round(w),
        h: Math.round(h)
      }
      this.renderCanvases()
    },
    buildRotatedSourceCanvas () {
      const offscreen = document.createElement('canvas')
      offscreen.width = this.rotatedSize.w
      offscreen.height = this.rotatedSize.h
      const ctx = offscreen.getContext('2d')
      ctx.save()
      ctx.translate(offscreen.width / 2, offscreen.height / 2)
      ctx.rotate((this.rotationDeg * Math.PI) / 180)
      ctx.drawImage(
        this.loadedImage,
        -this.loadedImage.naturalWidth / 2,
        -this.loadedImage.naturalHeight / 2
      )
      ctx.restore()
      return offscreen
    },
    renderCanvases () {
      this.renderCropCanvas()
      this.renderPreviewCanvas()
    },
    renderCropCanvas () {
      const canvas = this.$refs.cropCanvas
      if (!canvas || !this.loadedImage) return

      const srcCanvas = this.buildRotatedSourceCanvas()
      const scale = Math.min(
        MAX_CANVAS_W / srcCanvas.width,
        MAX_CANVAS_H / srcCanvas.height,
        1
      )
      this.displayScale = scale

      const drawW = Math.max(120, Math.round(srcCanvas.width * scale))
      const drawH = Math.max(90, Math.round(srcCanvas.height * scale))
      canvas.width = drawW
      canvas.height = drawH

      const ctx = canvas.getContext('2d')
      ctx.clearRect(0, 0, drawW, drawH)
      ctx.drawImage(srcCanvas, 0, 0, drawW, drawH)

      const rx = Math.round(this.cropRect.x * scale)
      const ry = Math.round(this.cropRect.y * scale)
      const rw = Math.max(1, Math.round(this.cropRect.w * scale))
      const rh = Math.max(1, Math.round(this.cropRect.h * scale))

      // Máscara escura fora da área de recorte
      ctx.save()
      ctx.fillStyle = 'rgba(15, 23, 42, 0.56)'
      ctx.beginPath()
      ctx.rect(0, 0, drawW, drawH)
      ctx.rect(rx, ry, rw, rh)
      ctx.fill('evenodd')
      ctx.restore()

      // Borda da seleção
      ctx.save()
      ctx.strokeStyle = '#288b4a'
      ctx.lineWidth = 2
      ctx.strokeRect(rx + 1, ry + 1, Math.max(1, rw - 2), Math.max(1, rh - 2))

      // Grade dos terços
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)'
      ctx.lineWidth = 1
      ctx.setLineDash([4, 4])
      for (let i = 1; i <= 2; i++) {
        const vx = rx + (rw * i) / 3
        const hy = ry + (rh * i) / 3
        ctx.beginPath()
        ctx.moveTo(vx, ry)
        ctx.lineTo(vx, ry + rh)
        ctx.moveTo(rx, hy)
        ctx.lineTo(rx + rw, hy)
        ctx.stroke()
      }
      ctx.setLineDash([])

      // Alças nos 4 cantos
      const handles = [
        { x: rx, y: ry },
        { x: rx + rw, y: ry },
        { x: rx, y: ry + rh },
        { x: rx + rw, y: ry + rh }
      ]
      handles.forEach(pt => {
        ctx.beginPath()
        ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ctx.lineWidth = 2.5
        ctx.strokeStyle = '#288b4a'
        ctx.stroke()
      })
      ctx.restore()
    },
    renderPreviewCanvas () {
      const preview = this.$refs.previewCanvas
      if (!preview || !this.loadedImage) return
      const srcCanvas = this.buildRotatedSourceCanvas()
      const sx = Math.max(0, Math.round(this.cropRect.x))
      const sy = Math.max(0, Math.round(this.cropRect.y))
      const sw = Math.max(1, Math.round(this.cropRect.w))
      const sh = Math.max(1, Math.round(this.cropRect.h))

      const maxPreviewW = 280
      const ratio = Math.min(maxPreviewW / sw, 140 / sh, 1)
      preview.width = Math.max(40, Math.round(sw * ratio))
      preview.height = Math.max(30, Math.round(sh * ratio))
      const ctx = preview.getContext('2d')
      ctx.clearRect(0, 0, preview.width, preview.height)
      ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, preview.width, preview.height)
    },
    getCanvasCoords (evt) {
      const canvas = this.$refs.cropCanvas
      const rect = canvas.getBoundingClientRect()
      const clientPt = evt.touches && evt.touches[0] ? evt.touches[0] : evt
      return {
        x: ((clientPt.clientX - rect.left) * canvas.width) / rect.width,
        y: ((clientPt.clientY - rect.top) * canvas.height) / rect.height
      }
    },
    hitTestHandle (cx, cy) {
      const s = this.displayScale
      const rx = this.cropRect.x * s
      const ry = this.cropRect.y * s
      const rw = this.cropRect.w * s
      const rh = this.cropRect.h * s

      const corners = [
        { mode: 'nw', x: rx, y: ry },
        { mode: 'ne', x: rx + rw, y: ry },
        { mode: 'sw', x: rx, y: ry + rh },
        { mode: 'se', x: rx + rw, y: ry + rh }
      ]
      for (const corner of corners) {
        const dist = Math.hypot(cx - corner.x, cy - corner.y)
        if (dist <= HANDLE_HIT_RADIUS) {
          return corner.mode
        }
      }
      if (cx >= rx && cx <= rx + rw && cy >= ry && cy <= ry + rh) {
        return 'move'
      }
      return null
    },
    onPointerDown (evt) {
      if (!this.loadedImage || !this.$refs.cropCanvas) return
      const pt = this.getCanvasCoords(evt)
      const mode = this.hitTestHandle(pt.x, pt.y)
      if (!mode) return

      this.dragState = {
        mode,
        startCanvasPt: pt,
        startCrop: { ...this.cropRect }
      }
      this.attachGlobalDragListeners()
    },
    onPointerMove (evt) {
      if (!this.dragState || !this.$refs.cropCanvas) return
      const pt = this.getCanvasCoords(evt)
      const dx = (pt.x - this.dragState.startCanvasPt.x) / this.displayScale
      const dy = (pt.y - this.dragState.startCanvasPt.y) / this.displayScale
      const orig = this.dragState.startCrop
      const maxW = this.rotatedSize.w
      const maxH = this.rotatedSize.h

      if (this.dragState.mode === 'move') {
        const nx = Math.max(0, Math.min(maxW - orig.w, orig.x + dx))
        const ny = Math.max(0, Math.min(maxH - orig.h, orig.y + dy))
        this.cropRect = { x: nx, y: ny, w: orig.w, h: orig.h }
        this.renderCanvases()
        return
      }

      let x1 = orig.x
      let y1 = orig.y
      let x2 = orig.x + orig.w
      let y2 = orig.y + orig.h

      if (this.dragState.mode.includes('w')) {
        x1 = Math.max(0, Math.min(x2 - MIN_CROP_SIZE, orig.x + dx))
      }
      if (this.dragState.mode.includes('e')) {
        x2 = Math.min(maxW, Math.max(x1 + MIN_CROP_SIZE, orig.x + orig.w + dx))
      }
      if (this.dragState.mode.includes('n')) {
        y1 = Math.max(0, Math.min(y2 - MIN_CROP_SIZE, orig.y + dy))
      }
      if (this.dragState.mode.includes('s')) {
        y2 = Math.min(maxH, Math.max(y1 + MIN_CROP_SIZE, orig.y + orig.h + dy))
      }

      let newW = x2 - x1
      let newH = y2 - y1

      if (this.aspectRatio) {
        if (newW / newH > this.aspectRatio) {
          newW = newH * this.aspectRatio
        } else {
          newH = newW / this.aspectRatio
        }
        if (this.dragState.mode.includes('w')) {
          x1 = x2 - newW
        } else {
          x2 = x1 + newW
        }
        if (this.dragState.mode.includes('n')) {
          y1 = y2 - newH
        } else {
          y2 = y1 + newH
        }
        if (x1 < 0 || y1 < 0 || x2 > maxW || y2 > maxH) {
          return
        }
      }

      this.cropRect = {
        x: Math.round(x1),
        y: Math.round(y1),
        w: Math.round(newW),
        h: Math.round(newH)
      }
      this.renderCanvases()
    },
    onPointerUp () {
      this.dragState = null
      this.detachGlobalDragListeners()
    },
    attachGlobalDragListeners () {
      window.addEventListener('mousemove', this.onPointerMove)
      window.addEventListener('mouseup', this.onPointerUp)
      window.addEventListener('touchmove', this.onPointerMove, { passive: false })
      window.addEventListener('touchend', this.onPointerUp)
    },
    detachGlobalDragListeners () {
      window.removeEventListener('mousemove', this.onPointerMove)
      window.removeEventListener('mouseup', this.onPointerUp)
      window.removeEventListener('touchmove', this.onPointerMove)
      window.removeEventListener('touchend', this.onPointerUp)
    },
    exportCroppedDataUrl () {
      const srcCanvas = this.buildRotatedSourceCanvas()
      const sx = Math.max(0, Math.round(this.cropRect.x))
      const sy = Math.max(0, Math.round(this.cropRect.y))
      const sw = Math.max(1, Math.round(this.cropRect.w))
      const sh = Math.max(1, Math.round(this.cropRect.h))

      const limitScale = Math.min(MAX_EXPORT_DIM / sw, MAX_EXPORT_DIM / sh, 1)
      const outW = Math.max(1, Math.round(sw * limitScale))
      const outH = Math.max(1, Math.round(sh * limitScale))

      const outCanvas = document.createElement('canvas')
      outCanvas.width = outW
      outCanvas.height = outH
      const ctx = outCanvas.getContext('2d')
      ctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, outW, outH)

      const isJpeg = /\.jpe?g$/i.test(this.sourceFilename || '')
      return isJpeg ?
        outCanvas.toDataURL('image/jpeg', 0.92) :
        outCanvas.toDataURL('image/png')
    },
    async confirmAndApply () {
      if (!this.loadedImage) return
      this.errorMessage = ''

      try {
        let finalUrl = this.initialSource
        if (!this.isImageUnmodified) {
          this.uploading = true
          const dataUrl = this.exportCroppedDataUrl()
          const safeName = (this.sourceFilename || 'comunicado.png').replace(/[^a-zA-Z0-9._-]/g, '_')
          const response = await fetch('/upload', {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              dataUrl,
              filename: safeName
            })
          })
          const result = await response.json()
          if (!response.ok || !result || !result.ok || !result.url) {
            throw new Error((result && (result.error || result.message)) || 'Falha ao enviar a imagem para o servidor.')
          }
          finalUrl = result.url
        }

        const meta = normalizeAnnouncementImageMeta(this.form)
        const token = buildAnnouncementImageToken({
          url: finalUrl,
          caption: this.form.caption,
          ...meta
        })
        this.$emit('apply', {
          token,
          url: finalUrl,
          caption: this.form.caption,
          meta
        })
        this.closeStudio()
      } catch (err) {
        this.errorMessage = err.message || 'Erro ao processar a imagem.'
      } finally {
        this.uploading = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.detran-img-studio {
  background: #ffffff;
  font-family: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 22px;
    background: #f8fafc;
  }

  &__title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  &__badge {
    width: 38px;
    height: 38px;
    border-radius: 10px;
    background: #eef8f1;
    border: 1px solid #ccebd7;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title {
    margin: 0;
    font-size: 1rem;
    font-weight: 800;
    color: #0f172a;
  }

  &__subtitle {
    margin: 2px 0 0;
    font-size: 0.8125rem;
    color: #64748b;
  }

  &__body {
    padding: 20px 22px !important;
    background: #ffffff;
  }

  &__empty {
    min-height: 260px;
    border: 2px dashed #cbd5e1;
    border-radius: 14px;
    background: #f8fafc;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 28px;
    transition: border-color 0.2s ease, background-color 0.2s ease;

    &.is-dragging {
      border-color: #288b4a;
      background: #eef8f1;
    }
  }

  &__empty-title {
    margin-top: 10px;
    font-size: 0.9375rem;
    font-weight: 700;
    color: #1e293b;
  }

  &__empty-hint {
    margin-top: 4px;
    font-size: 0.8125rem;
    color: #64748b;
  }

  &__grid {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(260px, 0.9fr);
    gap: 20px;
    align-items: start;

    @media (max-width: 820px) {
      grid-template-columns: 1fr;
    }
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border: 1px solid #e2e8f0;
    border-bottom: none;
    border-radius: 12px 12px 0 0;
    background: #f8fafc;
  }

  &__toolbar-group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__toolbar-label {
    font-size: 0.75rem;
    font-weight: 700;
    color: #475569;
  }

  &__canvas-wrap {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 280px;
    padding: 12px;
    background: repeating-conic-gradient(#f1f5f9 0% 25%, #ffffff 0% 50%) 50% / 16px 16px;
    border: 1px solid #e2e8f0;
    border-radius: 0 0 12px 12px;
    overflow: hidden;

    &.is-dragging {
      border-color: #288b4a;
      box-shadow: inset 0 0 0 2px rgba(40, 139, 74, 0.35);
    }
  }

  &__canvas {
    display: block;
    max-width: 100%;
    cursor: crosshair;
    touch-action: none;
    box-shadow: 0 4px 16px rgba(15, 23, 42, 0.14);
  }

  &__crop-meta {
    margin-top: 8px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    font-size: 0.75rem;
    font-weight: 600;
    color: #475569;
  }

  &__crop-tip {
    color: #64748b;
    font-weight: 500;
  }

  &__format-col {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  &__label {
    display: block;
    font-size: 0.75rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #475569;
    margin-bottom: 6px;
  }

  &__pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__pill {
    display: inline-flex;
    align-items: center;
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #334155;
    font-size: 0.78rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover {
      border-color: #288b4a;
      color: #1e6f3b;
    }

    &.is-active {
      background: #eef8f1;
      border-color: #288b4a;
      color: #144835;
      box-shadow: 0 0 0 1px rgba(40, 139, 74, 0.25);
    }
  }

  &__preview-box {
    padding: 12px;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    background: #f8fafc;
  }

  &__preview-title {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #64748b;
    margin-bottom: 8px;
  }

  &__preview-stage {
    background: #ffffff;
    border: 1px dashed #cbd5e1;
    border-radius: 8px;
    padding: 10px;
  }

  &__preview-figure {
    display: block;

    &.is-size-sm { width: 40%; }
    &.is-size-md { width: 65%; }
    &.is-size-lg { width: 100%; }

    &.is-align-left { margin-right: auto; text-align: left; }
    &.is-align-center { margin-left: auto; margin-right: auto; text-align: center; }
    &.is-align-right { margin-left: auto; text-align: right; }

    &.is-radius-none .detran-img-studio__preview-canvas { border-radius: 0; }
    &.is-radius-sm .detran-img-studio__preview-canvas { border-radius: 6px; }
    &.is-radius-md .detran-img-studio__preview-canvas { border-radius: 10px; }
    &.is-radius-lg .detran-img-studio__preview-canvas { border-radius: 16px; }

    &.is-border-soft .detran-img-studio__preview-canvas {
      border: 1px solid #cbd5e1;
    }

    &.is-border-card .detran-img-studio__preview-canvas {
      border: 1px solid #e2e8f0;
      box-shadow: 0 6px 14px rgba(15, 23, 42, 0.12);
    }
  }

  &__preview-canvas {
    display: block;
    max-width: 100%;
    height: auto;
    margin: 0 auto;
  }

  &__preview-caption {
    margin-top: 6px;
    font-size: 0.75rem;
    color: #64748b;
    font-style: italic;
    word-break: break-word;
  }

  &__footer {
    padding: 12px 22px !important;
    background: #f8fafc;
  }

  &__footer-hint {
    display: inline-flex;
    align-items: center;
    font-size: 0.75rem;
    color: #64748b;

    @media (max-width: 600px) {
      display: none;
    }
  }
}
</style>
