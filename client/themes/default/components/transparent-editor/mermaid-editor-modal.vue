<template lang="pug">
  v-dialog(
    :value='value'
    @input='$emit("input", $event)'
    max-width='1180'
    width='92vw'
    persistent
    content-class='detran-diagram-dialog'
    overlay-color='#0f172a'
    :overlay-opacity='0.65'
  )
    .detran-mermaid-modal(v-if='value')
      .detran-mermaid-modal__head
        .detran-mermaid-modal__title-wrap
          .detran-mermaid-modal__badge
            v-icon(size='18' color='#ffffff') mdi-chart-timeline-variant
          div
            span.detran-mermaid-modal__title Editor de Diagrama (Mermaid)
            span.detran-mermaid-modal__sub Edite o código à esquerda e visualize o SVG atualizado em tempo real à direita
        button.detran-mermaid-modal__close(
          type='button'
          @click='close'
          aria-label='Fechar editor de diagrama Mermaid'
        )
          v-icon(size='17' color='#ffffff') mdi-close
          span Fechar

      .detran-mermaid-modal__templates
        span.detran-mermaid-modal__templates-label Modelos rápidos:
        button.detran-mermaid-modal__tpl-btn(
          v-for='tpl in templates'
          :key='tpl.id'
          type='button'
          @click='applyTemplate(tpl.code)'
        ) {{ tpl.label }}

      .detran-mermaid-modal__body
        .detran-mermaid-modal__editor-pane
          .detran-mermaid-modal__pane-bar
            span.detran-mermaid-modal__pane-label Código Mermaid
            span.detran-mermaid-modal__pane-hint Tab = 2 espaços
          textarea.detran-mermaid-modal__textarea(
            ref='mermaidTextarea'
            v-model='draftCode'
            spellcheck='false'
            placeholder='graph TD\n  A[Início] --> B[Próximo passo]'
            @keydown='onKeydown'
          )

        .detran-mermaid-modal__preview-pane
          .detran-mermaid-modal__pane-bar
            span.detran-mermaid-modal__pane-label Pré-visualização SVG
            span.detran-mermaid-modal__status(:class='{ "is-error": Boolean(renderError) }')
              | {{ renderError || 'SVG válido' }}
          .detran-mermaid-modal__preview-stage
            .detran-mermaid-modal__svg(ref='previewStage')
            .detran-mermaid-modal__empty(v-if='!draftCode.trim()')
              v-icon(size='28' color='#94a3b8') mdi-sitemap-outline
              span Digite o código Mermaid ao lado ou escolha um modelo acima.

      .detran-mermaid-modal__foot
        button.detran-mermaid-modal__btn-cancel(type='button' @click='close') Cancelar
        button.detran-mermaid-modal__btn-save(
          type='button'
          :disabled='!draftCode.trim()'
          @click='save'
        )
          v-icon(size='16' color='#ffffff') mdi-check
          span Aplicar Diagrama
</template>

<script>
import mermaid from 'mermaid'

export default {
  name: 'MermaidEditorModal',
  props: {
    value: {
      type: Boolean,
      default: false
    },
    initialCode: {
      type: String,
      default: ''
    }
  },
  data () {
    return {
      draftCode: '',
      renderError: '',
      renderTimer: null,
      templates: [
        {
          id: 'flowchart',
          label: 'Fluxograma',
          code: 'graph TD\n  A[Início do Processo] --> B{Documentos completos?}\n  B -- Sim --> C[Protocolar solicitação]\n  B -- Não --> D[Solicitar complementação]\n  C --> E[Concluído]'
        },
        {
          id: 'sequence',
          label: 'Sequência',
          code: 'sequenceDiagram\n  participant Servidor\n  participant Sistema\n  participant Aprovador\n  Servidor->>Sistema: Enviar solicitação\n  Sistema->>Aprovador: Notificar pendência\n  Aprovador-->>Servidor: Homologação concluída'
        },
        {
          id: 'state',
          label: 'Estados',
          code: 'stateDiagram-v2\n  [*] --> Rascunho\n  Rascunho --> EmRevisao: Enviar\n  EmRevisao --> Publicado: Aprovar\n  EmRevisao --> Rascunho: Ajustar\n  Publicado --> [*]'
        }
      ]
    }
  },
  watch: {
    value (isOpen) {
      if (isOpen) {
        this.draftCode = String(this.initialCode || '')
        this.renderError = ''
        this.$nextTick(() => {
          this.renderPreview()
          if (this.$refs.mermaidTextarea && typeof this.$refs.mermaidTextarea.focus === 'function') {
            this.$refs.mermaidTextarea.focus()
          }
        })
      }
    },
    draftCode () {
      if (!this.value) return
      if (this.renderTimer) clearTimeout(this.renderTimer)
      this.renderTimer = setTimeout(() => {
        this.renderPreview()
      }, 140)
    }
  },
  beforeDestroy () {
    if (this.renderTimer) {
      clearTimeout(this.renderTimer)
      this.renderTimer = null
    }
  },
  methods: {
    close () {
      this.$emit('input', false)
    },
    applyTemplate (code) {
      this.draftCode = code
    },
    onKeydown (e) {
      if (e.key === 'Tab') {
        e.preventDefault()
        const ta = e.target
        const start = ta.selectionStart || 0
        const end = ta.selectionEnd || 0
        const val = this.draftCode || ''
        this.draftCode = val.slice(0, start) + '  ' + val.slice(end)
        this.$nextTick(() => {
          if (typeof ta.setSelectionRange === 'function') {
            ta.setSelectionRange(start + 2, start + 2)
          }
        })
      } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault()
        this.save()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        this.close()
      }
    },
    renderPreview () {
      const stage = this.$refs.previewStage
      if (!stage) return
      const code = String(this.draftCode || '').trim()
      if (!code) {
        stage.innerHTML = ''
        this.renderError = ''
        return
      }
      try {
        mermaid.initialize({
          startOnLoad: false,
          theme: 'default',
          securityLevel: 'loose'
        })
      } catch (err) {}
      try {
        if (typeof mermaid.parse === 'function') {
          mermaid.parse(code)
        }
        const diagramId = `modal-mermaid-${Date.now()}`
        let callbackFired = false
        const syncSvg = mermaid.render(diagramId, code, (svgCode) => {
          if (svgCode) {
            callbackFired = true
            stage.innerHTML = svgCode
            this.renderError = ''
          }
        })
        if (!callbackFired && typeof syncSvg === 'string' && syncSvg.includes('<svg')) {
          stage.innerHTML = syncSvg
          this.renderError = ''
        }
      } catch (err) {
        this.renderError = 'Sintaxe incompleta ou inválida'
      }
    },
    save () {
      const clean = String(this.draftCode || '').trim()
      if (!clean) return
      this.$emit('save', clean)
      this.close()
    }
  }
}
</script>

<style lang="scss" scoped>
.detran-mermaid-modal {
  display: flex;
  flex-direction: column;
  height: 82vh;
  max-height: 780px;
  background: #ffffff;
  font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;

  &__head {
    padding: 14px 20px;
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
    width: 36px;
    height: 36px;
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
    line-height: 1.25;
  }

  &__sub {
    display: block;
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.82);
    margin-top: 2px;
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

    &:hover {
      background: rgba(255, 255, 255, 0.22);
    }
  }

  &__templates {
    padding: 10px 20px;
    background: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    flex-shrink: 0;
  }

  &__templates-label {
    font-size: 0.75rem;
    font-weight: 700;
    color: #475569;
    margin-right: 4px;
  }

  &__tpl-btn {
    padding: 4px 11px;
    border-radius: 999px;
    border: 1px solid #c3ebce;
    background: #f2fbf5;
    color: #206e3b;
    font-size: 0.75rem;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover {
      background: #e1f6e8;
      border-color: #5fc381;
    }
  }

  &__body {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
    background: #ffffff;

    @media (max-width: 820px) {
      grid-template-columns: 1fr;
      grid-template-rows: 1fr 1fr;
    }
  }

  &__editor-pane {
    display: flex;
    flex-direction: column;
    min-height: 0;
    border-right: 1px solid #e2e8f0;
    background: #0f172a;

    @media (max-width: 820px) {
      border-right: none;
      border-bottom: 1px solid #e2e8f0;
    }
  }

  &__preview-pane {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: #f8fafc;
  }

  &__pane-bar {
    height: 36px;
    padding: 0 14px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 0.75rem;
    border-bottom: 1px solid rgba(148, 163, 184, 0.2);
    flex-shrink: 0;
  }

  &__editor-pane &__pane-label {
    color: #e2e8f0;
    font-weight: 600;
  }

  &__editor-pane &__pane-hint {
    color: #94a3b8;
    font-size: 0.6875rem;
  }

  &__preview-pane &__pane-label {
    color: #334155;
    font-weight: 700;
  }

  &__status {
    font-size: 0.72rem;
    font-weight: 600;
    color: #15803d;

    &.is-error {
      color: #dc2626;
    }
  }

  &__textarea {
    flex: 1;
    min-height: 0;
    width: 100%;
    padding: 14px 16px;
    border: none;
    outline: none;
    resize: none;
    background: transparent;
    color: #f1f5f9;
    font-family: 'Fira Code', 'JetBrains Mono', Consolas, monospace;
    font-size: 0.84rem;
    line-height: 1.55;
  }

  &__preview-stage {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  &__svg {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;

    ::v-deep svg {
      max-width: 100%;
      height: auto;
    }
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    color: #64748b;
    font-size: 0.85rem;
    text-align: center;
  }

  &__foot {
    padding: 12px 20px;
    background: #ffffff;
    border-top: 1px solid #e2e8f0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    flex-shrink: 0;
  }

  &__btn-cancel {
    padding: 8px 16px;
    border-radius: 10px;
    border: 1px solid #cbd5e1;
    background: #ffffff;
    color: #475569;
    font-size: 0.8125rem;
    font-weight: 600;
    cursor: pointer;

    &:hover {
      background: #f8fafc;
    }
  }

  &__btn-save {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 18px;
    border-radius: 10px;
    border: none;
    background: linear-gradient(135deg, #288b4a 0%, #206e3b 100%);
    color: #ffffff;
    font-size: 0.8125rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(32, 110, 59, 0.25);

    &:hover:not(:disabled) {
      filter: brightness(1.05);
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }
}
</style>
