<template lang="pug">
v-container(fluid grid-list-lg).detran-admin-sectors
  v-layout(row wrap)
    v-flex(xs12)
      .detran-admin-sectors__header
        .detran-admin-sectors__title-group
          .detran-admin-sectors__icon
            v-icon(size='24' color='#ffffff') mdi-domain
          div
            h1.detran-admin-sectors__title Setores &amp; Unidades
            p.detran-admin-sectors__subtitle
              | Gerencie a tabela oficial de setores (
              code detranSectors
              | ) utilizada nos Comunicados e preparada para o onboarding de primeiro login.
        v-btn(
          depressed
          color='#288b4a'
          dark
          @click='openCreateDialog'
        )
          v-icon(left size='18') mdi-plus
          | Novo Setor

      v-alert.mt-4(
        v-if='feedback.text'
        :type='feedback.type'
        dense
        outlined
        dismissible
        @input='feedback.text = ""'
      ) {{ feedback.text }}

      v-card.mt-4.detran-admin-sectors__card(outlined rounded='lg')
        .detran-admin-sectors__toolbar
          .detran-admin-sectors__stats
            span.detran-admin-sectors__pill
              strong {{ sectors.length }}
              |  cadastrados
            span.detran-admin-sectors__pill.is-active
              strong {{ activeCount }}
              |  ativos
          .detran-admin-sectors__search
            v-text-field(
              v-model='searchQuery'
              prepend-inner-icon='mdi-magnify'
              placeholder='Filtrar por nome, sigla ou descrição...'
              outlined
              dense
              clearable
              hide-details
              color='#288b4a'
            )

        v-progress-linear(v-if='loading' indeterminate color='#288b4a' height='3')

        .detran-admin-sectors__empty(v-else-if='filteredSectors.length === 0')
          v-icon(size='34' color='#94a3b8') mdi-domain-off
          h3 Nenhum setor encontrado
          p Cadastre os setores institucionais do Detran-MG para exibi-los no editor de comunicados e no onboarding.

        .detran-admin-sectors__list(v-else)
          .detran-admin-sectors__row(
            v-for='sector in filteredSectors'
            :key='sector.id'
            :class='{ "is-inactive": !sector.isActive }'
          )
            .detran-admin-sectors__order {{ '#' + sector.sortOrder }}
            .detran-admin-sectors__info
              .detran-admin-sectors__name-row
                strong.detran-admin-sectors__name {{ sector.name }}
                span.detran-admin-sectors__acronym(v-if='sector.acronym') {{ sector.acronym }}
                span.detran-admin-sectors__status(:class='sector.isActive ? "is-on" : "is-off"')
                  | {{ sector.isActive ? 'Ativo' : 'Inativo' }}
              p.detran-admin-sectors__desc(v-if='sector.description') {{ sector.description }}
            .detran-admin-sectors__actions
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  v-btn(
                    icon
                    small
                    v-bind='attrs'
                    v-on='on'
                    :color='sector.isActive ? "#288b4a" : "#64748b"'
                    :disabled='busyId === sector.id'
                    @click='toggleSectorActive(sector)'
                  )
                    v-icon(size='19') {{ sector.isActive ? 'mdi-toggle-switch' : 'mdi-toggle-switch-off-outline' }}
                span {{ sector.isActive ? 'Desativar setor' : 'Ativar setor' }}
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  v-btn(
                    icon
                    small
                    v-bind='attrs'
                    v-on='on'
                    color='#475569'
                    @click='openEditDialog(sector)'
                  )
                    v-icon(size='18') mdi-pencil-outline
                span Editar setor
              v-tooltip(bottom)
                template(v-slot:activator='{ on, attrs }')
                  v-btn(
                    icon
                    small
                    v-bind='attrs'
                    v-on='on'
                    color='#dc2626'
                    @click='askDelete(sector)'
                  )
                    v-icon(size='18') mdi-delete-outline
                span Excluir setor

  //- Modal Criar / Editar Setor
  v-dialog(v-model='dialogOpen' max-width='540' persistent)
    v-card(rounded='lg')
      v-card-title.detran-admin-sectors__modal-title
        v-icon(left color='#288b4a') mdi-domain
        | {{ editingSector ? 'Editar Setor' : 'Novo Setor Institucional' }}
      v-divider
      v-card-text.pt-4
        v-alert.mb-3(v-if='formError' type='error' dense outlined) {{ formError }}
        v-text-field(
          v-model='form.name'
          label='Nome do Setor *'
          placeholder='Ex.: Assessoria de Comunicação'
          outlined
          dense
          color='#288b4a'
          maxlength='140'
          class='mb-3'
        )
        v-row(dense)
          v-col(cols='12' sm='6')
            v-text-field(
              v-model='form.acronym'
              label='Sigla (opcional)'
              placeholder='Ex.: ASCOM'
              outlined
              dense
              color='#288b4a'
              maxlength='32'
              class='mb-3'
            )
          v-col(cols='12' sm='6')
            v-text-field(
              v-model.number='form.sortOrder'
              label='Ordem de exibição'
              type='number'
              min='0'
              outlined
              dense
              color='#288b4a'
              class='mb-3'
            )
        v-textarea(
          v-model='form.description'
          label='Descrição (opcional)'
          placeholder='Breve descrição da área ou atribuição do setor'
          outlined
          dense
          rows='2'
          color='#288b4a'
          maxlength='255'
          hide-details='auto'
          class='mb-2'
        )
        v-switch(
          v-model='form.isActive'
          color='#288b4a'
          label='Setor ativo (disponível nos Comunicados e no Onboarding)'
          hide-details
        )
      v-divider
      v-card-actions.pa-4
        v-spacer
        v-btn(text color='#475569' :disabled='saving' @click='dialogOpen = false') Cancelar
        v-btn(depressed color='#288b4a' dark :loading='saving' @click='saveSector')
          v-icon(left size='18') mdi-content-save-outline
          | {{ editingSector ? 'Salvar Alterações' : 'Cadastrar Setor' }}

  //- Modal Confirmação de Exclusão
  v-dialog(v-model='deleteDialog.open' max-width='440')
    v-card(rounded='lg')
      v-card-title.text-subtitle-1.font-weight-bold Excluir setor?
      v-card-text
        | Deseja realmente excluir o setor
        strong  {{ deleteDialog.sector ? deleteDialog.sector.displayName : '' }}
        | ? Comunicados já publicados mantêm o texto salvo, mas o setor deixará de aparecer nas listas.
      v-card-actions.pa-4
        v-spacer
        v-btn(text color='#475569' :disabled='deleting' @click='deleteDialog.open = false') Cancelar
        v-btn(depressed color='#dc2626' dark :loading='deleting' @click='confirmDelete') Excluir
</template>

<script>
const emptyForm = () => ({
  name: '',
  acronym: '',
  description: '',
  sortOrder: 0,
  isActive: true
})

export default {
  name: 'AdminSectors',
  data () {
    return {
      loading: false,
      saving: false,
      deleting: false,
      busyId: null,
      searchQuery: '',
      sectors: [],
      dialogOpen: false,
      editingSector: null,
      form: emptyForm(),
      formError: '',
      feedback: {
        type: 'success',
        text: ''
      },
      deleteDialog: {
        open: false,
        sector: null
      }
    }
  },
  computed: {
    activeCount () {
      return this.sectors.filter(s => s.isActive).length
    },
    filteredSectors () {
      const q = (this.searchQuery || '').trim().toLowerCase()
      if (!q) return this.sectors
      return this.sectors.filter(s => {
        const hay = `${s.name} ${s.acronym} ${s.description}`.toLowerCase()
        return hay.includes(q)
      })
    }
  },
  mounted () {
    this.loadSectors()
  },
  methods: {
    showFeedback (type, text) {
      this.feedback = { type, text }
    },
    async loadSectors () {
      this.loading = true
      try {
        const resp = await fetch('/api/detran/sectors?includeInactive=1', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        const data = await resp.json()
        if (resp.ok && data.ok) {
          this.sectors = Array.isArray(data.sectors) ? data.sectors : []
        } else {
          this.showFeedback('error', (data && data.error) || 'Falha ao carregar setores.')
        }
      } catch (err) {
        this.showFeedback('error', 'Erro de conexão ao carregar setores.')
      } finally {
        this.loading = false
      }
    },
    openCreateDialog () {
      this.editingSector = null
      this.formError = ''
      const maxOrder = this.sectors.reduce((acc, s) => Math.max(acc, Number(s.sortOrder || 0)), 0)
      this.form = {
        ...emptyForm(),
        sortOrder: maxOrder + 1
      }
      this.dialogOpen = true
    },
    openEditDialog (sector) {
      this.editingSector = sector
      this.formError = ''
      this.form = {
        name: sector.name || '',
        acronym: sector.acronym || '',
        description: sector.description || '',
        sortOrder: Number(sector.sortOrder || 0),
        isActive: Boolean(sector.isActive)
      }
      this.dialogOpen = true
    },
    async saveSector () {
      this.formError = ''
      if (!String(this.form.name || '').trim()) {
        this.formError = 'Informe o nome do setor.'
        return
      }
      this.saving = true
      try {
        const isEdit = Boolean(this.editingSector)
        const url = isEdit ? `/api/detran/sectors/${this.editingSector.id}` : '/api/detran/sectors'
        const method = isEdit ? 'PUT' : 'POST'
        const resp = await fetch(url, {
          method,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: this.form.name,
            acronym: this.form.acronym,
            description: this.form.description,
            sortOrder: Number(this.form.sortOrder) || 0,
            isActive: Boolean(this.form.isActive)
          })
        })
        const data = await resp.json()
        if (!resp.ok || !data.ok) {
          this.formError = (data && data.error) || 'Não foi possível salvar o setor.'
          return
        }
        this.dialogOpen = false
        this.showFeedback('success', isEdit ? 'Setor atualizado com sucesso.' : 'Setor cadastrado com sucesso.')
        await this.loadSectors()
      } catch (err) {
        this.formError = 'Erro de conexão ao salvar o setor.'
      } finally {
        this.saving = false
      }
    },
    async toggleSectorActive (sector) {
      this.busyId = sector.id
      try {
        const resp = await fetch(`/api/detran/sectors/${sector.id}`, {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name: sector.name,
            acronym: sector.acronym,
            description: sector.description,
            sortOrder: sector.sortOrder,
            isActive: !sector.isActive
          })
        })
        const data = await resp.json()
        if (resp.ok && data.ok) {
          await this.loadSectors()
        } else {
          this.showFeedback('error', (data && data.error) || 'Falha ao alterar status do setor.')
        }
      } catch (err) {
        this.showFeedback('error', 'Erro de conexão ao atualizar status.')
      } finally {
        this.busyId = null
      }
    },
    askDelete (sector) {
      this.deleteDialog = { open: true, sector }
    },
    async confirmDelete () {
      const target = this.deleteDialog.sector
      if (!target) return
      this.deleting = true
      try {
        const resp = await fetch(`/api/detran/sectors/${target.id}`, {
          method: 'DELETE',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        const data = await resp.json()
        if (resp.ok && data.ok) {
          this.deleteDialog.open = false
          this.showFeedback('success', 'Setor removido com sucesso.')
          await this.loadSectors()
        } else {
          this.showFeedback('error', (data && data.error) || 'Erro ao excluir setor.')
        }
      } catch (err) {
        this.showFeedback('error', 'Erro de conexão ao excluir setor.')
      } finally {
        this.deleting = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
.detran-admin-sectors {
  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 16px;
    padding: 20px 24px;
    border-radius: 14px;
    background: linear-gradient(135deg, #1e6f3b 0%, #144835 100%);
    color: #ffffff;
  }

  &__title-group {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  &__icon {
    width: 46px;
    height: 46px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.14);
    border: 1px solid rgba(255, 255, 255, 0.25);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__title {
    margin: 0;
    font-size: 1.3rem;
    font-weight: 800;
    line-height: 1.2;
  }

  &__subtitle {
    margin: 4px 0 0;
    font-size: 0.84rem;
    color: #dcfce7;

    code {
      background: rgba(255, 255, 255, 0.16);
      color: #ffffff;
      padding: 1px 6px;
      border-radius: 4px;
    }
  }

  &__card {
    background: #ffffff;
    overflow: hidden;
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
    padding: 14px 18px;
    border-bottom: 1px solid #e2e8f0;
    background: #f8fafc;
  }

  &__stats {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  &__pill {
    padding: 4px 10px;
    border-radius: 999px;
    background: #e2e8f0;
    color: #334155;
    font-size: 0.76rem;

    &.is-active {
      background: #dcfce7;
      color: #14532d;
    }
  }

  &__search {
    min-width: 260px;
    flex: 0 1 320px;
  }

  &__empty {
    padding: 36px 20px;
    text-align: center;
    color: #64748b;

    h3 {
      margin: 10px 0 4px;
      font-size: 0.96rem;
      color: #334155;
    }

    p {
      margin: 0;
      font-size: 0.82rem;
    }
  }

  &__list {
    display: flex;
    flex-direction: column;
  }

  &__row {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 13px 18px;
    border-bottom: 1px solid #f1f5f9;
    transition: background-color 0.15s ease;

    &:last-child {
      border-bottom: none;
    }

    &:hover {
      background: #f8fafc;
    }

    &.is-inactive {
      opacity: 0.62;
    }
  }

  &__order {
    width: 34px;
    height: 34px;
    border-radius: 8px;
    background: #eef8f1;
    border: 1px solid #ccebd7;
    color: #144835;
    font-size: 0.76rem;
    font-weight: 800;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__info {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__name-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__name {
    font-size: 0.92rem;
    color: #0f172a;
  }

  &__acronym {
    padding: 2px 7px;
    border-radius: 6px;
    background: #e0f2fe;
    color: #0369a1;
    font-size: 0.72rem;
    font-weight: 800;
  }

  &__status {
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.7rem;
    font-weight: 700;

    &.is-on {
      background: #dcfce7;
      color: #15803d;
    }

    &.is-off {
      background: #f1f5f9;
      color: #64748b;
    }
  }

  &__desc {
    margin: 4px 0 0;
    font-size: 0.78rem;
    color: #64748b;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  &__modal-title {
    font-size: 1.02rem !important;
    font-weight: 800 !important;
    color: #0f172a;
  }
}
</style>
