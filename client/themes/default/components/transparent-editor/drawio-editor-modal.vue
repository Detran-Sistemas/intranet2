<template lang="pug">
  v-dialog(
    :value='value'
    @input='$emit("input", $event)'
    max-width='1400'
    width='94vw'
    persistent
    content-class='detran-diagram-dialog'
    overlay-color='#0f172a'
    :overlay-opacity='0.65'
  )
    .detran-drawio-modal(v-if='value')
      .detran-drawio-modal__bar
        .detran-drawio-modal__title-wrap
          .detran-drawio-modal__badge
            v-icon(size='18' color='#ffffff') mdi-sitemap-outline
          div
            span.detran-drawio-modal__title Editor de Diagramas (Draw.io)
            span.detran-drawio-modal__hint Clique em "Salvar e sair" no editor para aplicar as alterações no documento
        button.detran-drawio-modal__close(
          type='button'
          @click='close'
          aria-label='Fechar editor de diagramas'
        )
          v-icon(size='17' color='#ffffff') mdi-close
          span Fechar
      .detran-drawio-modal__frame-wrap
        iframe.detran-drawio-modal__iframe(
          ref='drawioFrame'
          :src='drawioUrl'
          frameborder='0'
          title='Draw.io Diagram Editor'
        )
</template>

<script>
const DRAWIO_ORIGIN = 'https://embed.diagrams.net'
const DRAWIO_EMBED_URL = `${DRAWIO_ORIGIN}/?embed=1&proto=json&spin=1&saveAndExit=1&noSaveBtn=1&noExitBtn=0&lang=pt-br`

export default {
  name: 'DrawioEditorModal',
  props: {
    value: {
      type: Boolean,
      default: false
    },
    initialXml: {
      type: String,
      default: ''
    },
    title: {
      type: String,
      default: 'Diagrama'
    }
  },
  computed: {
    drawioUrl () {
      return DRAWIO_EMBED_URL
    }
  },
  watch: {
    value (isOpen) {
      if (isOpen) {
        this.bindMessageListener()
      } else {
        this.unbindMessageListener()
      }
    }
  },
  mounted () {
    if (this.value) {
      this.bindMessageListener()
    }
  },
  beforeDestroy () {
    this.unbindMessageListener()
  },
  methods: {
    bindMessageListener () {
      if (typeof window !== 'undefined') {
        window.addEventListener('message', this.onMessage)
      }
    },
    unbindMessageListener () {
      if (typeof window !== 'undefined') {
        window.removeEventListener('message', this.onMessage)
      }
    },
    close () {
      this.$emit('input', false)
    },
    sendToFrame (payload) {
      const frame = this.$refs.drawioFrame
      if (!frame || !frame.contentWindow) return
      frame.contentWindow.postMessage(JSON.stringify(payload), DRAWIO_ORIGIN)
    },
    onMessage (evt) {
      const frame = this.$refs.drawioFrame
      if (!frame || !frame.contentWindow || evt.source !== frame.contentWindow) {
        return
      }
      if (evt.origin !== DRAWIO_ORIGIN || typeof evt.data !== 'string' || evt.data.length < 1) {
        return
      }
      let msg
      try {
        msg = JSON.parse(evt.data)
      } catch (err) {
        return
      }
      if (!msg || !msg.event) return

      switch (msg.event) {
        case 'init': {
          this.sendToFrame({
            action: 'load',
            autosave: 0,
            modified: 'unsavedChanges',
            xml: this.initialXml || '',
            title: this.title || 'Diagrama'
          })
          break
        }
        case 'save': {
          this.sendToFrame({
            action: 'export',
            format: 'xmlsvg'
          })
          break
        }
        case 'export': {
          const dataStr = typeof msg.data === 'string' ? msg.data : ''
          const markerIdx = dataStr.indexOf('base64,')
          if (markerIdx !== -1) {
            const base64Payload = dataStr.slice(markerIdx + 7).trim()
            if (base64Payload) {
              this.$emit('save', base64Payload)
            }
          }
          this.close()
          break
        }
        case 'exit': {
          this.close()
          break
        }
      }
    }
  }
}
</script>

<style lang="scss">
.detran-diagram-dialog {
  border-radius: 18px !important;
  overflow: hidden !important;
  box-shadow: 0 28px 64px -12px rgba(15, 23, 42, 0.42) !important;
}
</style>

<style lang="scss" scoped>
.detran-drawio-modal {
  width: 100%;
  height: 86vh;
  max-height: 860px;
  display: flex;
  flex-direction: column;
  background: #ffffff;

  &__bar {
    padding: 12px 18px;
    background: linear-gradient(135deg, #1b5830 0%, #206e3b 55%, #288b4a 100%);
    color: #ffffff;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-shrink: 0;
  }

  &__title-wrap {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  &__badge {
    width: 34px;
    height: 34px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.16);
    border: 1px solid rgba(255, 255, 255, 0.24);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title {
    display: block;
    font-size: 0.9375rem;
    font-weight: 700;
    color: #ffffff;
    line-height: 1.2;
  }

  &__hint {
    display: block;
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.82);
    margin-top: 2px;

    @media (max-width: 760px) {
      display: none;
    }
  }

  &__close {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 14px;
    border-radius: 10px;
    border: 1px solid rgba(255, 255, 255, 0.24);
    background: rgba(255, 255, 255, 0.12);
    color: #ffffff;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color 0.18s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.22);
    }
  }

  &__frame-wrap {
    flex: 1;
    min-height: 0;
    width: 100%;
    background: #ffffff;
  }

  &__iframe {
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
  }
}
</style>
