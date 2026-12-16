<template lang='pug'>
v-container.detran-admin-apps(fluid, grid-list-lg)
  v-layout(row, wrap)
    v-flex(xs12)
      //- CABEÇALHO DA TELA
      .admin-header.d-flex.align-center.justify-space-between.flex-wrap.mb-4(style='gap: 12px;')
        .d-flex.align-center
          v-avatar(size='52', color='#e8f5e9').mr-3
            v-icon(color='#288b4a', size='30') mdi-apps
          .admin-header-title
            .headline.font-weight-bold.detran-text-primary Aplicações &amp; Portal • Detran-MG
            .subtitle-2.grey--text.text--darken-1 Mensagem institucional da Home e catálogo de sistemas corporativos
        .d-flex.align-center(v-if='canManageSystem', style='gap: 10px;')
          v-btn(
            outlined
            color='#288b4a'
            :loading='loadingPortal || loadingApps'
            @click='fetchAll'
          )
            v-icon(left, small) mdi-refresh
            | Atualizar
          v-btn(
            color='#288b4a'
            depressed
            dark
            large
            class='font-weight-bold'
            @click='openAppDialog(null)'
          )
            v-icon(left) mdi-plus
            | Nova Aplicação

      //- GUARDA DE ACESSO (manage:system)
      v-card.elevation-1.detran-card-bordered.pa-6(v-if='!canManageSystem')
        v-alert(type='error', prominent, outlined, class='mb-4')
          .font-weight-bold.mb-1 Acesso não autorizado
          div Esta seção é restrita a administradores com permissão #[code manage:system]. Solicite liberação ao administrador da intranet caso precise gerenciar aplicações ou a mensagem do portal.
        v-btn(color='#288b4a', dark, depressed, to='/dashboard')
          v-icon(left, small) mdi-arrow-left
          | Voltar ao Painel Geral

      template(v-else)
        //- BANNER DE ERRO GERAL (SE HOUVER)
        v-alert.mb-4(
          v-if='pageError'
          type='error'
          dense
          outlined
          dismissible
          @input='pageError = ""'
        ) {{ pageError }}

        //- CARD 1: MENSAGEM INSTITUCIONAL DA HOME
        v-card.mb-5.elevation-1.detran-card-bordered(:class='$vuetify.theme.dark ? "grey darken-3" : "white"')
          v-card-title.subtitle-1.font-weight-bold.detran-section-title.d-flex.align-center.justify-space-between
            .d-flex.align-center
              v-icon(left, color='#288b4a') mdi-home-edit-outline
              span Mensagem Institucional da Home
            v-chip(
              v-if='portalMeta.updatedAt'
              x-small
              outlined
              color='#288b4a'
            ) Atualizado em {{ formatDate(portalMeta.updatedAt) }}

          v-progress-linear(v-if='loadingPortal', indeterminate, color='#288b4a', height='3')
          v-divider(v-else)

          v-card-text.pt-4
            v-alert.mb-4(
              v-if='portalError'
              type='error'
              dense
              outlined
              dismissible
              @input='portalError = ""'
            ) {{ portalError }}

            v-form(ref='portalFormRef', v-model='portalFormValid')
              v-row
                v-col(cols='12', md='5')
                  v-text-field(
                    v-model='portalForm.welcomeTitle'
                    outlined
                    dense
                    clearable
                    counter='200'
                    maxlength='200'
                    label='Título / Chamada Institucional (Opcional)'
                    placeholder='Ex: Intranet Corporativa • Detran-MG'
                    prepend-inner-icon='mdi-format-title'
                    hint='Exibido acima da saudação na Home. Deixe vazio para usar o padrão institucional.'
                    persistent-hint
                    :disabled='loadingPortal || savingPortal'
                    :rules='[v => !v || v.length <= 200 || "Máximo de 200 caracteres."]'
                  )

                v-col(cols='12', md='7')
                  v-textarea(
                    v-model='portalForm.welcomeSubtitle'
                    outlined
                    dense
                    rows='2'
                    auto-grow
                    counter='500'
                    maxlength='500'
                    label='Subtítulo de Boas-Vindas da Home'
                    placeholder='Acompanhe comunicados oficiais, acesse sistemas corporativos e consulte normativos e manuais atualizados em um só lugar.'
                    prepend-inner-icon='mdi-text-box-outline'
                    hint='Texto institucional exibido logo abaixo da saudação no banner principal da Home.'
                    persistent-hint
                    :disabled='loadingPortal || savingPortal'
                    :rules='[v => !v || v.length <= 500 || "Máximo de 500 caracteres."]'
                  )

          v-card-actions.px-4.pb-4.pt-0
            span.caption.grey--text.text--darken-1 Alterações refletem imediatamente para todos os servidores na página inicial.
            v-spacer
            v-btn(
              depressed
              color='#288b4a'
              dark
              :loading='savingPortal'
              :disabled='loadingPortal'
              @click='savePortalSettings'
            )
              v-icon(left, small) mdi-content-save-check
              | Salvar Mensagem do Portal

        //- CARD 2: CATÁLOGO DE APLICAÇÕES & SISTEMAS CORPORATIVOS
        v-card.elevation-1.detran-card-bordered(:class='$vuetify.theme.dark ? "grey darken-3" : "white"')
          v-card-title.subtitle-1.font-weight-bold.detran-section-title.d-flex.align-center.justify-space-between.flex-wrap(style='gap: 12px;')
            .d-flex.align-center
              v-icon(left, color='#288b4a') mdi-view-grid-plus-outline
              span Catálogo de Aplicações &amp; Sistemas Corporativos
              v-chip.ml-3(x-small, color='#e1f6e8', text-color='#164828', class='font-weight-bold') {{ apps.length }} {{ apps.length === 1 ? 'sistema' : 'sistemas' }}
            .d-flex.align-center(style='gap: 10px;')
              v-text-field(
                v-model='search'
                append-icon='mdi-magnify'
                label='Filtrar aplicações...'
                single-line
                hide-details
                dense
                outlined
                clearable
                style='min-width: 240px; max-width: 280px;'
              )

          v-progress-linear(v-if='loadingApps || reordering', indeterminate, color='#288b4a', height='3')
          v-divider(v-else)

          v-card-text.pa-0
            v-alert.ma-4(
              v-if='!loadingApps && apps.length === 0'
              type='info'
              outlined
              dense
            ) Nenhuma aplicação cadastrada no catálogo. Clique em #[strong Nova Aplicação] para adicionar o primeiro sistema ao portal.

            v-alert.mx-4.mt-3.mb-0(
              v-if='search && search.trim().length > 0 && filteredApps.length > 0'
              type='info'
              dense
              text
            ) Limpe o filtro de busca para usar os botões de reordenação.

            v-data-table(
              v-if='apps.length > 0'
              :headers='headers'
              :items='filteredApps'
              :loading='loadingApps'
              :items-per-page='-1'
              item-key='slug'
              disable-sort
              hide-default-footer
              no-data-text='Nenhuma aplicação encontrada para o filtro informado.'
              class='elevation-0 detran-apps-table'
            )
              //- Coluna: Ordem
              template(v-slot:item.sortOrder='{ item }')
                .d-flex.align-center(style='gap: 2px;')
                  v-btn(
                    icon
                    x-small
                    color='#206e3b'
                    title='Subir na ordenação'
                    :disabled='!canReorder || getAppIndex(item) <= 0'
                    @click='moveApp(getAppIndex(item), -1)'
                  )
                    v-icon(small) mdi-arrow-up
                  v-btn(
                    icon
                    x-small
                    color='#206e3b'
                    title='Descer na ordenação'
                    :disabled='!canReorder || getAppIndex(item) < 0 || getAppIndex(item) >= filteredApps.length - 1'
                    @click='moveApp(getAppIndex(item), 1)'
                  )
                    v-icon(small) mdi-arrow-down
                  span.caption.grey--text.ml-1 {{ getAppIndex(item) + 1 }}º

              //- Coluna: Aplicação (Ícone, Nome, Slug, URL, Descrição)
              template(v-slot:item.nome='{ item }')
                .d-flex.align-center.py-2
                  v-avatar.mr-3(size='38', :color='item.isComingSoon ? "#fef3c7" : "#e1f6e8"')
                    v-icon(:color='item.isComingSoon ? "#d97706" : "#288b4a"', size='22') {{ item.icone || 'mdi-application' }}
                  div(style='min-width: 0;')
                    .d-flex.align-center.flex-wrap(style='gap: 6px;')
                      span.font-weight-bold.body-2 {{ item.nome }}
                      code.detran-code-slug {{ item.slug || item.id }}
                      v-chip(
                        v-if='item.isComingSoon'
                        x-small
                        color='#fef3c7'
                        text-color='#b45309'
                        class='font-weight-bold'
                      )
                        v-icon(left, x-small, color='#d97706') mdi-clock-outline
                        | Em breve
                    .caption.grey--text.text--darken-1.text-truncate(v-if='item.descricao', style='max-width: 340px;') {{ item.descricao }}
                    .caption.detran-url-preview.text-truncate(style='max-width: 340px;')
                      | {{ item.isComingSoon ? 'Acesso bloqueado (em desenvolvimento)' : (item.url || item.ssoStartUrl) }}

              //- Coluna: Tipo de Acesso & Aba
              template(v-slot:item.authType='{ item }')
                .d-flex.flex-column.align-start(style='gap: 4px;')
                  v-chip(
                    x-small
                    label
                    :color='item.authType === "direct" ? "#e2e8f0" : "#e1f6e8"'
                    :text-color='item.authType === "direct" ? "#1e293b" : "#164828"'
                    class='font-weight-bold'
                  )
                    v-icon(left, x-small, :color='item.authType === "direct" ? "#475569" : "#288b4a"')
                      | {{ item.authType === 'direct' ? 'mdi-open-in-new' : 'mdi-shield-key-outline' }}
                    | {{ item.authType === 'direct' ? 'Acesso Direto' : 'SSO Integrado' }}
                  v-chip(
                    x-small
                    outlined
                    color='grey darken-1'
                  )
                    v-icon(left, x-small) {{ item.openInNewTab ? 'mdi-tab-plus' : 'mdi-tab' }}
                    | {{ item.openInNewTab ? 'Nova aba' : 'Mesma aba' }}

              //- Coluna: Grupos Permitidos
              template(v-slot:item.allowedGroups='{ item }')
                .d-flex.flex-wrap(v-if='item.allowedGroups && item.allowedGroups.length > 0', style='gap: 4px; max-width: 240px;')
                  v-chip(
                    v-for='grp in item.allowedGroups'
                    :key='grp'
                    x-small
                    color='#f1f5f9'
                    text-color='#334155'
                  ) {{ grp }}
                v-chip(
                  v-else
                  x-small
                  outlined
                  color='#288b4a'
                ) Todos autenticados

              //- Coluna: Status
              template(v-slot:item.isActive='{ item }')
                .d-flex.flex-column(style='gap: 4px;')
                  .d-flex.align-center
                    v-switch(
                      :input-value='Boolean(item.isActive)'
                      color='#288b4a'
                      inset
                      dense
                      hide-details
                      :loading='togglingId === getAppIdentifier(item)'
                      :disabled='togglingId === getAppIdentifier(item)'
                      @change='toggleAppActive(item, $event)'
                    )
                    span.caption.ml-1(:class='item.isActive ? "green--text text--darken-3 font-weight-medium" : "grey--text"')
                      | {{ item.isActive ? 'Ativa' : 'Inativa' }}
                  .d-flex.align-center
                    v-switch(
                      :input-value='Boolean(item.isComingSoon)'
                      color='#d97706'
                      inset
                      dense
                      hide-details
                      :loading='comingSoonTogglingId === getAppIdentifier(item)'
                      :disabled='comingSoonTogglingId === getAppIdentifier(item)'
                      @change='toggleAppComingSoon(item, $event)'
                    )
                    span.caption.ml-1(:class='item.isComingSoon ? "amber--text text--darken-4 font-weight-bold" : "grey--text"')
                      | {{ item.isComingSoon ? 'Em breve' : 'Liberada' }}

              //- Coluna: Ações
              template(v-slot:item.actions='{ item }')
                .d-flex.align-center.justify-end
                  v-btn(
                    icon
                    small
                    color='primary'
                    title='Editar Aplicação'
                    @click='openAppDialog(item)'
                  )
                    v-icon(small) mdi-pencil-outline
                  v-btn(
                    icon
                    small
                    color='red'
                    title='Excluir Aplicação'
                    @click='openDeleteDialog(item)'
                  )
                    v-icon(small) mdi-trash-can-outline

  //- DIALOG: CRIAR / EDITAR APLICAÇÃO
  v-dialog(v-model='appDialog.visible', max-width='660', persistent)
    v-card
      v-card-title.headline.font-weight-bold.white--text.detran-admin-apps-dialog-header
        v-icon(left, color='white') {{ appDialog.isEditing ? 'mdi-pencil' : 'mdi-plus-box' }}
        | {{ appDialog.isEditing ? 'Editar Aplicação' : 'Nova Aplicação' }}

      v-card-text.pt-5
        v-alert.mb-4(
          v-if='appDialog.error'
          type='error'
          dense
          outlined
          dismissible
          @input='appDialog.error = ""'
        ) {{ appDialog.error }}

        v-form(ref='appForm', v-model='appDialog.valid')
          v-row
            v-col(cols='12', sm='7')
              v-text-field(
                v-model='appDialog.form.nome'
                outlined
                dense
                required
                counter='120'
                maxlength='120'
                label='Nome da Aplicação *'
                placeholder='Ex: Service Desk, SEI Minas, Wiki TI'
                :rules='nomeRules'
                @input='onNomeInput'
              )
            v-col(cols='12', sm='5')
              v-text-field(
                v-model='appDialog.form.slug'
                outlined
                dense
                required
                counter='80'
                maxlength='80'
                label='Slug (Identificador) *'
                placeholder='Ex: servicedesk'
                hint='Minúsculas, números e hífen ([a-z0-9-]).'
                persistent-hint
                :rules='slugRules'
                @input='onSlugInput'
              )

          v-text-field.mt-2(
            v-model='appDialog.form.descricao'
            outlined
            dense
            counter='255'
            maxlength='255'
            label='Descrição Curta'
            placeholder='Ex: Central de chamados e suporte técnico de TI'
            :rules='[v => !v || v.length <= 255 || "Máximo de 255 caracteres."]'
          )

          v-text-field.mt-2(
            v-model='appDialog.form.url'
            outlined
            dense
            :required='!appDialog.form.isComingSoon'
            counter='500'
            maxlength='500'
            :label='appDialog.form.isComingSoon ? "URL de Destino (Opcional enquanto em breve)" : "URL de Destino *"'
            placeholder='https://sistema.detran.mg.gov.br ou /caminho-interno'
            prepend-inner-icon='mdi-link-variant'
            :hint='appDialog.form.isComingSoon ? "Enquanto estiver em desenvolvimento (Em breve), o acesso fica bloqueado no Hub." : "Informe uma URL iniciando com https://, http:// ou caminho interno com /."'
            persistent-hint
            :rules='urlRules'
          )

          //- Ícone com preview e atalhos rápidos
          .d-flex.align-center.mt-4(style='gap: 12px;')
            v-avatar(size='44', color='#e1f6e8')
              v-icon(color='#288b4a', size='24') {{ previewIcon }}
            v-text-field(
              v-model='appDialog.form.icone'
              outlined
              dense
              maxlength='80'
              label='Ícone (Material Design Icons)'
              placeholder='mdi-application'
              hint='Use um código mdi-* (ex: mdi-headset, mdi-car, mdi-file-document).'
              persistent-hint
              :rules='iconeRules'
            )

          .mt-2.mb-3
            .caption.grey--text.text--darken-1.mb-1 Sugestões rápidas de ícones:
            .d-flex.flex-wrap(style='gap: 6px;')
              v-chip(
                v-for='preset in iconPresets'
                :key='preset'
                x-small
                :outlined='appDialog.form.icone !== preset'
                :color='appDialog.form.icone === preset ? "#288b4a" : "grey darken-1"'
                :text-color='appDialog.form.icone === preset ? "white" : undefined'
                @click='appDialog.form.icone = preset'
              )
                v-icon(left, x-small) {{ preset }}
                | {{ preset.replace('mdi-', '') }}

          v-divider.my-3

          //- Tipo de Autenticação
          .subtitle-2.font-weight-bold.mb-1 Tipo de Acesso
          v-radio-group.mt-0(v-model='appDialog.form.authType', hide-details='auto')
            v-radio(
              value='sso'
              color='#288b4a'
              label='SSO Integrado (Entra ID com login_hint)'
            )
            v-radio(
              value='direct'
              color='#288b4a'
              label='Link Externo / Acesso Direto (sem alterar URL)'
            )

          v-row.mt-2
            v-col(cols='12', sm='4')
              v-switch(
                v-model='appDialog.form.openInNewTab'
                color='#288b4a'
                inset
                hide-details
                label='Abrir em nova aba'
              )
            v-col(cols='12', sm='4')
              v-switch(
                v-model='appDialog.form.isActive'
                color='#288b4a'
                inset
                hide-details
                label='Aplicação ativa'
              )
            v-col(cols='12', sm='4')
              v-switch(
                v-model='appDialog.form.isComingSoon'
                color='#d97706'
                inset
                hide-details
                label='Em breve (bloqueada)'
              )

          //- Grupos Permitidos
          v-combobox.mt-4(
            v-model='appDialog.form.allowedGroups'
            :items='availableGroupNames'
            :loading='loadingGroups'
            outlined
            dense
            multiple
            chips
            small-chips
            deletable-chips
            clearable
            label='Grupos Permitidos'
            placeholder='Selecione ou digite os nomes dos grupos...'
            prepend-inner-icon='mdi-account-group-outline'
            hint='Deixe vazio para liberar a todos os servidores autenticados'
            persistent-hint
            @change='normalizeDialogGroups'
          )

      v-card-actions.px-4.pb-4.pt-2
        v-spacer
        v-btn(
          text
          color='grey darken-2'
          :disabled='savingApp'
          @click='closeAppDialog'
        ) Cancelar
        v-btn(
          depressed
          color='#288b4a'
          dark
          :loading='savingApp'
          @click='saveApp'
        )
          v-icon(left, small) mdi-check
          | {{ appDialog.isEditing ? 'Salvar Alterações' : 'Criar Aplicação' }}

  //- DIALOG: CONFIRMAR EXCLUSÃO
  v-dialog(v-model='deleteDialog.visible', max-width='440', persistent)
    v-card
      v-card-title.headline.font-weight-bold.red.white--text
        v-icon(left, color='white') mdi-alert-circle-outline
        | Excluir Aplicação
      v-card-text.pt-4
        p.mb-2
          | Tem certeza que deseja excluir a aplicação #[strong {{ deleteDialog.item ? deleteDialog.item.nome : '' }}]
          | (#[code {{ deleteDialog.item ? (deleteDialog.item.slug || deleteDialog.item.id) : '' }}])?
        .caption.grey--text.text--darken-1 Esta ação remove o sistema do catálogo do portal e das rotas de lançamento rápido.
      v-card-actions.px-4.pb-4.pt-0
        v-spacer
        v-btn(text, :disabled='deletingApp', @click='deleteDialog.visible = false') Cancelar
        v-btn(depressed, color='red', dark, :loading='deletingApp', @click='confirmDeleteApp')
          v-icon(left, small) mdi-delete
          | Confirmar Exclusão
</template>

<script>
import { get } from 'vuex-pathify'
import groupsQuery from 'gql/admin/groups/groups-query-list.gql'

const ICON_PATTERN = /^(mdi-[a-z0-9-]+|fa[srbl]?\s+fa-[a-z0-9-]+)$/i
const SLUG_PATTERN = /^[a-z0-9-]{2,80}$/

function slugifyNome (text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

function hasControlChars (str) {
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return true
    }
  }
  return false
}

function validateSafeUrl (value) {
  const raw = String(value || '').trim()
  if (!raw) return 'A URL de destino é obrigatória.'
  if (raw.length > 500) return 'Máximo de 500 caracteres.'
  if (hasControlChars(raw)) {
    return 'A URL contém caracteres de controle inválidos.'
  }
  if (/^(javascript|data|vbscript):/i.test(raw)) {
    return 'Esquema de URL não permitido por segurança.'
  }
  if (raw.startsWith('/')) {
    if (raw.startsWith('//') || raw.startsWith('/\\')) {
      return 'Caminho relativo inválido.'
    }
    return true
  }
  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw)
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname) {
        return true
      }
    } catch (err) {
      return 'A URL deve iniciar com https://, http:// ou /.'
    }
  }
  return 'A URL deve iniciar com https://, http:// ou /.'
}

export default {
  name: 'AdminApps',
  data () {
    return {
      search: '',
      pageError: '',
      portalError: '',
      loadingPortal: false,
      savingPortal: false,
      loadingApps: false,
      savingApp: false,
      deletingApp: false,
      reordering: false,
      togglingId: null,
      comingSoonTogglingId: null,
      loadingGroups: false,
      portalFormValid: true,

      portalForm: {
        welcomeTitle: '',
        welcomeSubtitle: ''
      },
      portalMeta: {
        updatedAt: ''
      },

      apps: [],
      groupsList: [],

      headers: [
        { text: 'Ordem', value: 'sortOrder', width: '110' },
        { text: 'Aplicação', value: 'nome' },
        { text: 'Acesso', value: 'authType', width: '165' },
        { text: 'Grupos Permitidos', value: 'allowedGroups', width: '215' },
        { text: 'Status', value: 'isActive', width: '160' },
        { text: 'Ações', value: 'actions', align: 'right', width: '100' }
      ],

      iconPresets: [
        'mdi-application',
        'mdi-headset',
        'mdi-book-open-variant',
        'mdi-shield-account',
        'mdi-file-document-multiple',
        'mdi-car',
        'mdi-account-group',
        'mdi-chart-box',
        'mdi-email-outline',
        'mdi-earth',
        'mdi-cog',
        'mdi-folder-lock'
      ],

      appDialog: {
        visible: false,
        isEditing: false,
        valid: true,
        slugTouched: false,
        error: '',
        form: {
          id: null,
          dbId: null,
          nome: '',
          slug: '',
          descricao: '',
          icone: 'mdi-application',
          url: '',
          authType: 'sso',
          openInNewTab: true,
          allowedGroups: [],
          isActive: true,
          isComingSoon: false
        }
      },

      deleteDialog: {
        visible: false,
        item: null
      },

      nomeRules: [
        v => Boolean(v && String(v).trim().length > 0) || 'O nome é obrigatório.',
        v => !v || String(v).trim().length <= 120 || 'Máximo de 120 caracteres.'
      ],
      slugRules: [
        v => Boolean(v && String(v).trim().length > 0) || 'O slug é obrigatório.',
        v => SLUG_PATTERN.test(String(v || '').trim().toLowerCase()) || 'Use 2 a 80 caracteres: minúsculas, números e hífen.'
      ],
      iconeRules: [
        v => !v || String(v).trim().length === 0 || ICON_PATTERN.test(String(v).trim()) || 'Informe um ícone válido (ex: mdi-application).'
      ]
    }
  },
  computed: {
    permissions: get('user/permissions'),
    userId: get('user/id'),
    canManageSystem () {
      if (Number(this.userId) === 1) return true
      return Array.isArray(this.permissions) && this.permissions.includes('manage:system')
    },
    filteredApps () {
      const q = String(this.search || '').trim().toLowerCase()
      if (!q) return this.apps
      return this.apps.filter(app => {
        const groupsText = Array.isArray(app.allowedGroups) ? app.allowedGroups.join(' ') : ''
        return [app.nome, app.slug, app.id, app.descricao, app.url, groupsText]
          .filter(Boolean)
          .some(field => String(field).toLowerCase().includes(q))
      })
    },
    canReorder () {
      return !this.reordering && !this.loadingApps && (!this.search || this.search.trim().length === 0)
    },
    availableGroupNames () {
      return (this.groupsList || [])
        .filter(g => g && Number(g.id) !== 2 && g.name)
        .map(g => String(g.name).trim())
        .filter(Boolean)
    },
    previewIcon () {
      const icon = String(this.appDialog.form.icone || '').trim()
      return ICON_PATTERN.test(icon) ? icon : 'mdi-application'
    },
    urlRules () {
      return [
        value => {
          const raw = String(value || '').trim()
          if (!raw && this.appDialog.form.isComingSoon) {
            return true
          }
          return validateSafeUrl(value)
        }
      ]
    }
  },
  watch: {
    canManageSystem (val) {
      if (val && !this.apps.length && !this.loadingApps) {
        this.fetchAll()
      }
    }
  },
  mounted () {
    if (this.canManageSystem) {
      this.fetchAll()
    }
  },
  methods: {
    getAppIndex (item) {
      if (!item || !Array.isArray(this.filteredApps)) return -1
      return this.filteredApps.indexOf(item)
    },

    getAppIdentifier (app) {
      if (!app) return ''
      return app.dbId != null ? app.dbId : (app.id || app.slug || '')
    },

    normalizeGroupItems (items) {
      if (!Array.isArray(items)) return []
      const seen = new Set()
      const out = []
      for (const item of items) {
        const raw = item && typeof item === 'object' ? (item.name || item.text || '') : String(item || '')
        const clean = raw.trim()
        if (clean && !seen.has(clean.toLowerCase())) {
          seen.add(clean.toLowerCase())
          out.push(clean)
        }
      }
      return out
    },

    normalizeDialogGroups (val) {
      this.appDialog.form.allowedGroups = this.normalizeGroupItems(val)
    },

    formatDate (iso) {
      if (!iso) return ''
      const d = new Date(iso)
      if (Number.isNaN(d.getTime())) return ''
      return d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    },

    async fetchAll () {
      this.pageError = ''
      await Promise.all([
        this.fetchPortalSettings(),
        this.fetchApps(),
        this.fetchGroups()
      ])
    },

    async fetchPortalSettings () {
      this.loadingPortal = true
      this.portalError = ''
      try {
        const res = await fetch('/api/detran/portal', { credentials: 'same-origin' })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Erro ao carregar configurações do portal (HTTP ${res.status}).`)
        }
        const portal = data.portal || {}
        this.portalForm = {
          welcomeTitle: portal.welcomeTitle || '',
          welcomeSubtitle: portal.welcomeSubtitle || ''
        }
        this.portalMeta = {
          updatedAt: portal.updatedAt || ''
        }
      } catch (err) {
        this.portalError = err.message || 'Falha ao carregar mensagem do portal.'
        this.notifyError(this.portalError)
      } finally {
        this.loadingPortal = false
      }
    },

    async savePortalSettings () {
      if (this.$refs.portalFormRef && !this.$refs.portalFormRef.validate()) {
        return
      }
      this.savingPortal = true
      this.portalError = ''
      try {
        const res = await fetch('/api/detran/portal', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            welcomeTitle: String(this.portalForm.welcomeTitle || '').trim(),
            welcomeSubtitle: String(this.portalForm.welcomeSubtitle || '').trim()
          })
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Falha ao salvar mensagem do portal (HTTP ${res.status}).`)
        }
        const portal = data.portal || {}
        this.portalForm = {
          welcomeTitle: portal.welcomeTitle || '',
          welcomeSubtitle: portal.welcomeSubtitle || ''
        }
        this.portalMeta = {
          updatedAt: portal.updatedAt || new Date().toISOString()
        }
        this.notifySuccess('Mensagem institucional da Home atualizada com sucesso.')
      } catch (err) {
        this.portalError = err.message || 'Erro ao salvar mensagem do portal.'
        this.notifyError(this.portalError)
      } finally {
        this.savingPortal = false
      }
    },

    async fetchApps () {
      this.loadingApps = true
      try {
        const res = await fetch('/api/detran/apps?includeInactive=1', { credentials: 'same-origin' })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Erro ao carregar catálogo de aplicações (HTTP ${res.status}).`)
        }
        const list = Array.isArray(data.apps) ? data.apps : []
        this.apps = list.slice().sort((a, b) => {
          const orderDiff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)
          if (orderDiff !== 0) return orderDiff
          return (Number(a.dbId) || 0) - (Number(b.dbId) || 0)
        })
      } catch (err) {
        this.pageError = err.message || 'Falha ao carregar aplicações.'
        this.notifyError(this.pageError)
      } finally {
        this.loadingApps = false
      }
    },

    async fetchGroups () {
      if (!this.$apollo) return
      this.loadingGroups = true
      try {
        const res = await this.$apollo.query({
          query: groupsQuery,
          fetchPolicy: 'network-only'
        })
        const list = res && res.data && res.data.groups && res.data.groups.list
        this.groupsList = Array.isArray(list) ? list : []
      } catch (err) {
        this.groupsList = []
      } finally {
        this.loadingGroups = false
      }
    },

    onNomeInput (val) {
      if (!this.appDialog.isEditing && !this.appDialog.slugTouched) {
        this.appDialog.form.slug = slugifyNome(val)
      }
    },

    onSlugInput (val) {
      this.appDialog.slugTouched = true
      this.appDialog.form.slug = String(val || '')
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '')
    },

    openAppDialog (item) {
      this.appDialog.error = ''
      if (item) {
        this.appDialog.isEditing = true
        this.appDialog.slugTouched = true
        this.appDialog.form = {
          id: item.id || item.slug || null,
          dbId: item.dbId != null ? item.dbId : null,
          nome: item.nome || '',
          slug: item.slug || item.id || '',
          descricao: item.descricao || '',
          icone: item.icone || 'mdi-application',
          url: item.url || item.ssoStartUrl || '',
          authType: item.authType === 'direct' ? 'direct' : 'sso',
          openInNewTab: item.openInNewTab !== false,
          allowedGroups: this.normalizeGroupItems(item.allowedGroups || []),
          isActive: item.isActive !== false,
          isComingSoon: Boolean(item.isComingSoon)
        }
      } else {
        this.appDialog.isEditing = false
        this.appDialog.slugTouched = false
        this.appDialog.form = {
          id: null,
          dbId: null,
          nome: '',
          slug: '',
          descricao: '',
          icone: 'mdi-application',
          url: '',
          authType: 'sso',
          openInNewTab: true,
          allowedGroups: [],
          isActive: true,
          isComingSoon: false
        }
      }
      this.appDialog.visible = true
      this.$nextTick(() => {
        if (this.$refs.appForm) {
          this.$refs.appForm.resetValidation()
        }
      })
    },

    closeAppDialog () {
      this.appDialog.visible = false
      this.appDialog.error = ''
    },

    async saveApp () {
      if (this.$refs.appForm && !this.$refs.appForm.validate()) {
        return
      }
      this.savingApp = true
      this.appDialog.error = ''

      const f = this.appDialog.form
      const isComingSoon = Boolean(f.isComingSoon)
      const trimmedUrl = String(f.url || '').trim()
      const payload = {
        nome: String(f.nome || '').trim(),
        slug: String(f.slug || '').trim().toLowerCase(),
        descricao: String(f.descricao || '').trim(),
        icone: String(f.icone || '').trim() || 'mdi-application',
        url: (isComingSoon && !trimmedUrl) ? '/apps' : trimmedUrl,
        authType: f.authType === 'direct' ? 'direct' : 'sso',
        openInNewTab: Boolean(f.openInNewTab),
        allowedGroups: this.normalizeGroupItems(f.allowedGroups),
        isActive: Boolean(f.isActive),
        isComingSoon
      }

      const targetId = f.dbId != null ? f.dbId : f.id
      const endpoint = this.appDialog.isEditing ?
        `/api/detran/apps/${encodeURIComponent(targetId)}` :
        '/api/detran/apps'
      const method = this.appDialog.isEditing ? 'PUT' : 'POST'

      try {
        const res = await fetch(endpoint, {
          method,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Não foi possível salvar a aplicação (HTTP ${res.status}).`)
        }
        this.notifySuccess(this.appDialog.isEditing ? 'Aplicação atualizada com sucesso.' : 'Aplicação adicionada ao catálogo com sucesso.')
        this.closeAppDialog()
        await this.fetchApps()
      } catch (err) {
        this.appDialog.error = err.message || 'Erro ao salvar aplicação.'
        this.notifyError(this.appDialog.error)
      } finally {
        this.savingApp = false
      }
    },

    async toggleAppActive (item, nextVal) {
      const targetId = this.getAppIdentifier(item)
      if (!targetId) return
      const nextActive = Boolean(nextVal)
      const previousActive = Boolean(item.isActive)
      item.isActive = nextActive
      this.togglingId = targetId

      try {
        const res = await fetch(`/api/detran/apps/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isActive: nextActive })
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Falha ao alterar status (HTTP ${res.status}).`)
        }
        if (data.app) {
          Object.assign(item, data.app)
        }
        this.notifySuccess(`Aplicação "${item.nome}" ${nextActive ? 'ativada' : 'desativada'} com sucesso.`)
      } catch (err) {
        item.isActive = previousActive
        this.notifyError(err.message || 'Erro ao atualizar status da aplicação.')
      } finally {
        this.togglingId = null
      }
    },

    async toggleAppComingSoon (item, nextVal) {
      const targetId = this.getAppIdentifier(item)
      if (!targetId) return
      const nextComingSoon = Boolean(nextVal)
      const previousComingSoon = Boolean(item.isComingSoon)
      item.isComingSoon = nextComingSoon
      this.comingSoonTogglingId = targetId

      try {
        const res = await fetch(`/api/detran/apps/${encodeURIComponent(targetId)}`, {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ isComingSoon: nextComingSoon })
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Falha ao alterar flag Em breve (HTTP ${res.status}).`)
        }
        if (data.app) {
          Object.assign(item, data.app)
        }
        this.notifySuccess(
          nextComingSoon ?
            `Aplicação "${item.nome}" marcada como Em breve (acesso bloqueado).` :
            `Aplicação "${item.nome}" liberada para acesso.`
        )
      } catch (err) {
        item.isComingSoon = previousComingSoon
        this.notifyError(err.message || 'Erro ao atualizar disponibilidade da aplicação.')
      } finally {
        this.comingSoonTogglingId = null
      }
    },

    async moveApp (index, direction) {
      if (!this.canReorder) return
      const targetIndex = index + direction
      if (targetIndex < 0 || targetIndex >= this.apps.length) return

      const previousApps = this.apps.slice()
      const nextApps = this.apps.slice()
      const moved = nextApps.splice(index, 1)[0]
      nextApps.splice(targetIndex, 0, moved)

      const orderedIds = nextApps.map(a => this.getAppIdentifier(a))
      this.apps = nextApps
      this.reordering = true

      try {
        const res = await fetch('/api/detran/apps/reorder', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderedIds })
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Falha ao reordenar aplicações (HTTP ${res.status}).`)
        }
        if (Array.isArray(data.apps)) {
          this.apps = data.apps
        }
        this.notifySuccess('Ordem das aplicações atualizada com sucesso.')
      } catch (err) {
        this.apps = previousApps
        this.notifyError(err.message || 'Erro ao reordenar aplicações.')
      } finally {
        this.reordering = false
      }
    },

    openDeleteDialog (item) {
      this.deleteDialog.item = item
      this.deleteDialog.visible = true
    },

    async confirmDeleteApp () {
      const item = this.deleteDialog.item
      const targetId = this.getAppIdentifier(item)
      if (!targetId) return

      this.deletingApp = true
      try {
        const res = await fetch(`/api/detran/apps/${encodeURIComponent(targetId)}`, {
          method: 'DELETE',
          credentials: 'same-origin'
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `Falha ao excluir aplicação (HTTP ${res.status}).`)
        }
        this.notifySuccess(`Aplicação "${item.nome}" removida com sucesso.`)
        this.deleteDialog.visible = false
        this.deleteDialog.item = null
        await this.fetchApps()
      } catch (err) {
        this.notifyError(err.message || 'Erro ao excluir aplicação.')
      } finally {
        this.deletingApp = false
      }
    },

    notifySuccess (msg) {
      this.$store.commit('pushNotification', {
        type: 'success',
        message: msg
      })
    },

    notifyError (msg) {
      this.$store.commit('pushNotification', {
        type: 'error',
        message: msg
      })
    }
  }
}
</script>

<style lang='scss'>
.detran-admin-apps {
  .detran-text-primary {
    color: #1e6b37;
  }

  .detran-card-bordered {
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    overflow: hidden;
  }

  .detran-section-title {
    background-color: #f8fafc;
    border-bottom: 1px solid #e2e8f0;
  }

  .detran-code-slug {
    background-color: #f1f5f9;
    padding: 2px 6px;
    border-radius: 4px;
    color: #0f172a;
    font-size: 11px;
  }

  .detran-url-preview {
    color: #64748b;
    font-size: 11px;
  }
}

.detran-admin-apps-dialog-header {
  background-color: #288b4a !important;
}
</style>
