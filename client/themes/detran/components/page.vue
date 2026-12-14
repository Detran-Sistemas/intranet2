<template lang="pug">
  v-app.detran-app(:dark='false')

    //- Overlay mobile (fecha sidebar ao clicar fora)
    transition(name='detran-fade')
      .detran-mobile-overlay(
        v-if='mobileSidebarOpen'
        @click='mobileSidebarOpen = false'
        aria-hidden='true'
      )

    //- Layout principal: sidebar + conteúdo
    .detran-layout

      //- Blobs decorativos (fundo abstrato z-0 independente para o glassmorphism da sidebar brilhar sem degradar rasterização de fontes)
      .detran-sidebar-blobs(aria-hidden='true')
        .blob.blob--top
        .blob.blob--mid
        .blob.blob--bottom

      //- ================================================================
      //- SIDEBAR
      //- ================================================================
      nav-sidebar(
        v-if='navMode !== "NONE"'
        :items='sidebarDecoded'
        :nav-mode='navMode'
        :current-path='path'
        :locale='locale'
        :can-manage-system='canManageSystem'
        :class='{ "is-mobile-open": mobileSidebarOpen }'
        @close-mobile='mobileSidebarOpen = false'
        ref='sidebar'
      )

      //- ================================================================
      //- ÁREA PRINCIPAL
      //- ================================================================
      .detran-main

        //- Header flutuante (barra de busca + ações)
        header.detran-header.anim-hidden.anim-fade-in-up.stagger-1(aria-label='Barra de pesquisa e ações')
          .detran-header__inner

            //- Botão hamburger (mobile)
            button.detran-header__hamburger(
              v-if='navMode !== "NONE"'
              @click='mobileSidebarOpen = !mobileSidebarOpen'
              :aria-expanded='mobileSidebarOpen'
              aria-label='Abrir menu de navegação'
            )
              v-icon mdi-menu

            //- Barra de busca glassmorphism com previsão e busca em tempo real (recolhível no scroll)
            .detran-search(
              role='search'
              :class='{ "is-focused": searchIsFocused, "is-collapsed": searchIsCollapsed }'
              :title='searchIsCollapsed ? "Pesquisar (clique para expandir)" : null'
              @click='onSearchClick'
            )
              v-icon.detran-search__icon(size='18' color='#94a3b8') mdi-magnify
              input.detran-search__input(
                ref='searchInput'
                v-model='search'
                type='search'
                :placeholder='searchPlaceholder'
                @focus='searchFocus'
                @blur='searchBlur'
                @keyup.enter='searchEnter'
                @keyup.esc='searchClose'
                @keyup.down.prevent='searchMove("down")'
                @keyup.up.prevent='searchMove("up")'
                aria-label='Campo de pesquisa'
                autocomplete='off'
              )
              v-progress-circular(
                v-if='searchIsLoading'
                indeterminate
                color='#288b4a'
                size='18'
                width='2'
              )
              button.detran-search__clear-btn(
                v-else-if='search && search.length > 0'
                type='button'
                @click.stop='searchClose'
                aria-label='Limpar pesquisa'
              )
                v-icon(size='16' color='#94a3b8') mdi-close-circle

            //- Ações do header
            .detran-header__actions
              //- Pílula de status da Edição Transparente (Fiel ao Protótipo: linhas 209-219)
              template(v-if='isTransparentEditActive')
                .detran-sync-pill
                  v-progress-circular(indeterminate, size='11', width='2', color='#f59e0b', v-if='isSavingDraft')
                  span.detran-sync-pill__dot(
                    v-else
                    :class='(transparentChangeCount > 0 || hasPendingDraftToSubmit) ? "is-amber" : "is-emerald"'
                  )
                  span.detran-sync-pill__text {{ isSavingDraft ? "Salvando alterações..." : (isAwaitingValidation ? "Aguardando revisão dos colegas" : (lastSavedTime ? ("Salvo às " + lastSavedTime) : "Colaboração contínua ativa")) }}
                  button.detran-sync-pill__btn(
                    v-if='transparentChangeCount > 0 || hasPendingDraftToSubmit'
                    type='button'
                    @click='openValidationModal'
                  )
                    v-icon(size='13' color='#ffffff') mdi-send
                    span Enviar para Revisão
                    span.detran-sync-pill__counter(v-if='transparentChangeCount > 0') {{ transparentChangeCount }}

              //- Botão de Destaque no Topo: Mural de Comunicados (conforme protótipo)
              announcements-trigger-btn(v-if='isAuthenticated')

              //- Central de Notificações ("Novidades da Intranet")
              v-menu(
                v-if='isAuthenticated'
                offset-y
                bottom
                left
                transition='slide-y-transition'
                min-width='380'
                max-width='420'
                :close-on-content-click='false'
              )
                template(v-slot:activator='{ on }')
                  button.detran-header__action-btn(
                    v-on='on'
                    title='Nossas Atualizações e Revisões'
                    type='button'
                    aria-label='Nossas Atualizações'
                  )
                    v-badge(
                      v-if='workflowPendingCount > 0'
                      color='#e11d48'
                      :content='workflowPendingCount'
                      overlap
                      offset-x='8'
                      offset-y='8'
                    )
                      v-icon(size='20' color='#d97706') mdi-bell-ring
                    v-icon(v-else size='20' color='#64748b') mdi-bell-outline
                v-card.rounded-xl.overflow-hidden.elevation-12
                  .pa-4.white--text.d-flex.align-center.justify-space-between(style='background: linear-gradient(135deg, #185a30 0%, #103d20 100%);')
                    .d-flex.align-center
                      v-icon.mr-2(color='#fcd34d', size='20') mdi-sparkles
                      div
                        .text-subtitle-2.font-weight-bold Nossas Atualizações
                        .caption(style='color: #a7f3d0;') Novidades e revisões em andamento
                    v-btn(x-small, text, dark, class='caption text-none', @click='markAllNotificationsRead') Marcar lidas
                  v-tabs(v-model='notifTab', grow, height='36', color='#1b6535')
                    v-tab.caption Todas ({{ workflowPendingCount }})
                    v-tab.caption Validações
                    v-tab.caption Publicações
                  v-card-text.pa-0(style='max-height: 320px; overflow-y: auto;')
                    template(v-if='filteredNotificationTasks.length > 0')
                      v-list.py-0.dense
                        v-list-item(
                          v-for='task in filteredNotificationTasks'
                          :key='task.id'
                          :href='"/w/review/" + task.id + (task.state === "changes_requested" ? "?mode=edit&edit=1" : (task.state === "awaiting_approval" ? "?mode=clean" : "?mode=suggest"))'
                          @click='markNotificationRead(task)'
                          class='py-2 px-3'
                          :style='isNotificationRead(task) ? "opacity: 0.72; background: #f8fafc;" : "background: #ffffff;"'
                        )
                          v-list-item-avatar.mr-3(size='32', :color='task.state === "changes_requested" ? "#fff7ed" : (task.state === "published" ? "#f0fdf4" : "#eff6ff")')
                            v-icon(size='18', :color='task.state === "changes_requested" ? "#d97706" : (task.state === "published" ? "#16a34a" : "#2563eb")')
                              | {{ task.state === "changes_requested" ? "mdi-undo-variant" : (task.state === "published" ? "mdi-check-decagram" : "mdi-shield-check") }}
                          v-list-item-content
                            .d-flex.align-center.justify-space-between
                              span.text-caption.font-weight-bold.text-uppercase(:class='task.state === "changes_requested" ? "amber--text text--darken-4" : (task.state === "published" ? "green--text text--darken-3" : "blue--text text--darken-3")')
                                | {{ task.state === "changes_requested" ? "Devolvido para Ajustes" : (task.state === "published" ? "Publicação Homologada" : "Validação Pendente") }}
                              span.text-caption(:class='!isNotificationRead(task) ? (task.state === "changes_requested" ? "amber--text text--darken-4 font-weight-bold" : "blue--text text--darken-3 font-weight-bold") : "grey--text"')
                                | {{ !isNotificationRead(task) ? (task.state === "changes_requested" ? "Ajustar" : (task.state === "published" ? "Nova" : "Pendente")) : "Lida" }}
                            .caption.font-weight-bold.text-truncate {{ task.title || task.path }}
                            .text-caption.grey--text.text--darken-1.text-truncate
                              | {{ task.state === "changes_requested" ? (task.lastComment ? "Motivo: " + task.lastComment : "Revisor solicitou ajustes") : (task.state === "published" ? "Documento publicado e ativo no portal" : (canViewAuthors ? ("Autor: " + (task.authorName || "Servidor")) : "Validação em andamento")) }}
                    template(v-else)
                      .pa-6.text-center.grey--text
                        v-icon.mb-2(size='36', color='grey lighten-2') mdi-bell-check-outline
                        .caption Tudo em dia! Nenhuma revisão pendente por aqui
                  v-divider
                  v-card-actions.pa-2.grey.lighten-4.d-flex.justify-center
                    v-btn(text, small, color='#1b6535', href='/w', class='caption font-weight-bold text-none')
                      span Ir para nossa Central de Colaboração
                      v-icon(x-small, right) mdi-arrow-right
              //- App Launcher / Sistemas Satélites Integrados (anterior ao botão de usuário)
              v-menu(
                offset-y
                bottom
                left
                transition='slide-y-transition'
                content-class='detran-apps-popover-menu'
                max-width='340'
              )
                template(v-slot:activator='{ on }')
                  button.detran-header__action-btn(
                    v-on='on'
                    title='Aplicações e Sistemas Satélites'
                    type='button'
                    aria-label='Sistemas Satélites'
                  )
                    v-icon(size='20' color='#288b4a') mdi-apps
                v-card.detran-apps-popover(flat)
                  .detran-apps-popover__header(style='padding: 14px 16px; border-bottom: 1px solid #e2e8f0; background: #f8fafc;')
                    .overline(style='font-size: 10px; font-weight: 700; color: #288b4a;') SISTEMAS DO NOSSO DIA A DIA
                    .font-weight-bold(style='font-size: 14px; color: #1e293b;') Ferramentas Integradas
                  v-list(dense style='padding: 6px 0;')
                    v-list-item(
                      v-for='app in (internalApps && internalApps.length ? internalApps : [{ id: "servicedesk", nome: "Service Desk", icone: "mdi-headset", descricao: "Suporte e Chamados", resolvedSsoUrl: "/apps/servicedesk" }])'
                      :key='app.id'
                      :href='app.resolvedSsoUrl || `/apps/${app.id}`'
                      style='border-radius: 8px; margin: 4px 8px;'
                    )
                      v-list-item-avatar(size='36' color='green lighten-5')
                        v-icon(color='primary' size='20') {{ app.icone || 'mdi-application' }}
                      v-list-item-content
                        v-list-item-title.font-weight-bold(style='font-size: 13px; color: #1e293b;') {{ app.nome }}
                        v-list-item-subtitle(style='font-size: 11px; color: #64748b;') {{ app.descricao || 'Single Sign-On' }}
                      v-list-item-action
                        v-icon(size='16' color='#94a3b8') mdi-chevron-right
                  v-divider
                  .pa-2.text-center
                    v-btn(text x-small color='primary' href='/apps')
                      | Ver Todas as Ferramentas

              //- Seletor de Idiomas (quando há múltiplos idiomas configurados)
              v-menu(offset-y bottom transition='slide-y-transition' v-if='locales.length > 1')
                template(v-slot:activator='{ on }')
                  button.detran-header__action-btn(v-on='on' :title='$t("common:header.language", "Idioma")' type='button')
                    v-icon(size='16' color='#64748b') mdi-web
                    span {{ locale.toUpperCase() }}
                    v-icon(size='12' color='#94a3b8') mdi-chevron-down
                v-list(dense)
                  v-list-item(
                    v-for='lc in locales'
                    :key='lc.code'
                    @click='changeLocale(lc)'
                  )
                    v-list-item-action(style='min-width:auto; margin-right: 8px;')
                      v-chip(:color='lc.code === locale ? "#288b4a" : "grey"' small label dark) {{ lc.code.toUpperCase() }}
                    v-list-item-title {{ lc.name }}

              //- Botão de Usuário (somente Avatar com Dropdown estilizado)
              a.detran-header__avatar-btn.is-login(
                v-if='!isAuthenticated'
                href='/login'
                title='Fazer Login'
                aria-label='Fazer Login'
              )
                v-icon(size='20' color='#288b4a') mdi-login

              v-menu(
                v-else
                offset-y
                bottom
                left
                transition='slide-y-transition'
                content-class='detran-user-dropdown-menu'
                min-width='300'
                max-width='330'
                :close-on-content-click='true'
              )
                template(v-slot:activator='{ on }')
                  button.detran-header__avatar-btn(
                    v-on='on'
                    :title='userName'
                    aria-label='Abrir menu do usuário'
                    type='button'
                  )
                    img.detran-header__user-avatar(
                      v-if='hasUserAvatar'
                      :src='userAvatar'
                      :alt='userName'
                      @error='avatarFailed = true'
                      loading='lazy'
                    )
                    .detran-header__user-initials(v-else) {{ userInitials }}

                v-card.detran-user-dropdown(flat)
                  .detran-user-dropdown__header
                    .detran-user-dropdown__avatar-wrap
                      img.detran-user-dropdown__avatar(
                        v-if='hasUserAvatar'
                        :src='userAvatar'
                        :alt='userName'
                      )
                      .detran-user-dropdown__avatar-initials(v-else) {{ userInitials }}
                    .detran-user-dropdown__info
                      h3.detran-user-dropdown__name {{ userName }}
                      p.detran-user-dropdown__email {{ userEmail }}

                  .detran-user-dropdown__body
                    a.detran-user-dropdown__item(
                      href='/p'
                      @click.prevent='goToProfile'
                    )
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-account-circle-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Meu Perfil
                        span.detran-user-dropdown__item-desc Informações e preferências
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    a.detran-user-dropdown__item(
                      href='/w'
                    )
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-clipboard-check-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Governança &amp; Revisões
                        span.detran-user-dropdown__item-desc Rascunhos e aprovações
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    a.detran-user-dropdown__item(
                      href='/comunicados'
                    )
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-bullhorn-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Comunicados Internos
                        span.detran-user-dropdown__item-desc Avisos, alertas e agenda
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    a.detran-user-dropdown__item(
                      href='/a'
                      @click.prevent='goToAdmin'
                    )
                      .detran-user-dropdown__item-icon
                        v-icon(size='18' color='#288b4a') mdi-cog-outline
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Configurações
                        span.detran-user-dropdown__item-desc Administração e ajustes do sistema
                      v-icon(size='16' color='#94a3b8') mdi-chevron-right

                    hr.detran-user-dropdown__divider

                    button.detran-user-dropdown__item.detran-user-dropdown__item--logout(
                      type='button'
                      @click='doLogout'
                    )
                      .detran-user-dropdown__item-icon.detran-user-dropdown__item-icon--danger
                        v-icon(size='18' color='#ef4444') mdi-logout
                      .detran-user-dropdown__item-text
                        span.detran-user-dropdown__item-title Sair
                        span.detran-user-dropdown__item-desc Encerrar sessão com segurança
                      v-icon(size='16' color='#ef4444') mdi-chevron-right

        //- Resultados de busca e sugestões preditivas do Wiki.js
        search-results

        //- Conteúdo principal scrollável
        .detran-content
          .detran-content__inner
            urgent-banner(:show-acknowledged='path === "home"')
            home-announcements(v-if='path === "home"')

            //- ----------------------------------------------------------------
            //- Cabeçalho da página (breadcrumb + título + botão editar)
            //- ----------------------------------------------------------------
            .detran-page-header.anim-hidden.anim-fade-in-up.stagger-2

              //- Breadcrumb
              nav.detran-breadcrumb(v-if='path !== "home" && breadcrumbs.length > 0', aria-label='Trilha de navegação')
                template(v-for='(crumb, idx) in breadcrumbs')
                  template(v-if='crumb.path === "/"')
                    a.detran-breadcrumb__home(
                      :href='homeUrl'
                      :title='$t("common:header.home", "Início")'
                      @click='goHome'
                    )
                      v-icon(size='14' color='#94a3b8') mdi-home
                  template(v-else)
                    span.detran-breadcrumb__sep(aria-hidden='true') /
                    span.detran-breadcrumb__item.is-current(
                      v-if='idx === breadcrumbs.length - 1'
                      aria-current='page'
                      @click='scrollToTop'
                    ) {{ crumb.name }}
                    a.detran-breadcrumb__item(
                      v-else-if='crumb.exists'
                      :href='crumb.path'
                      @click='onCrumbClick($event, crumb, false)'
                    ) {{ crumb.name }}
                    span.detran-breadcrumb__item.is-uncreated(
                      v-else
                      :title='$t("common:page.pageNotCreated", "Página ainda não criada")'
                    ) {{ crumb.name }}

              .detran-page-header__row
                .detran-page-header__title-group
                  button.detran-back-btn.detran-back-btn--icon-only(
                    type='button'
                    @click='goBack'
                    :title='$t("common:page.goBack", "Voltar à página anterior")'
                    aria-label='Voltar à página anterior'
                  )
                    v-icon.detran-back-btn__icon(size='18') mdi-arrow-left
                  template(v-if='isTransparentEditActive')
                    .detran-inline-title-wrap
                      input.detran-inline-title-input(
                        ref='inlineTitleInput'
                        v-model='editableTitle'
                        type='text'
                        placeholder='Título do documento...'
                        aria-label='Título do documento'
                        @input='onMetadataInput'
                        @keydown.enter.prevent='focusEditorBody'
                      )
                      v-icon.detran-inline-title-wrap__icon(size='16' aria-hidden='true') mdi-pencil-outline
                  h2.detran-page-title(v-else) {{ displayTitle }}
                  span.detran-notion-mode-badge(v-if='isTransparentEditActive')
                    v-icon(size='13' color='#1b6535') mdi-auto-fix
                    span Colaboração Ativa: Clique em qualquer texto para contribuir

            //- ----------------------------------------------------------------
            //- Wrapper flex: artigo + TOC
            //- ----------------------------------------------------------------
            .detran-page-body

              //- Artigo principal
              article.detran-article.anim-hidden.anim-fade-in-up.stagger-3

                //- Alerta de página não publicada (rascunho) — oculto em folha de criação nova
                .detran-unpublished-alert(v-if='!isPagePublished && !(isTransparentEditActive && !pageId)' role='alert')
                  .detran-unpublished-alert__icon
                    v-icon(size='20' color='#dc2626') mdi-alert-circle-outline
                  .detran-unpublished-alert__text
                    strong {{ $t('common:page.unpublished', 'Rascunho em Construção') }}:
                    span &nbsp;{{ $t('common:page.unpublishedWarning', 'Esta página ainda está sendo preparada e só aparece para quem está colaborando na edição.') }}

                //- Cabeçalho do artigo (metadados)
                header.detran-article__header
                  .detran-article__meta-left
                    .detran-article__icon(aria-hidden='true')
                      v-icon(color='#288b4a' size='22') {{ articleIcon }}
                    .detran-article__meta
                      .detran-inline-desc-wrap(v-if='isTransparentEditActive')
                        input.detran-inline-desc-input(
                          ref='inlineDescInput'
                          v-model='editableDescription'
                          type='text'
                          placeholder='Adicionar breve descrição ou resumo...'
                          aria-label='Descrição ou resumo do documento'
                          @input='onMetadataInput'
                        )
                      p.detran-article__category(v-else) {{ displayCategory }}
                      .detran-article__meta-row
                        span.detran-article__meta-item(v-if='displayReadTime')
                          v-icon(size='12' color='#94a3b8') mdi-clock-outline
                          | {{ displayReadTime }} min de leitura
                        span.detran-article__meta-sep(v-if='displayReadTime' aria-hidden='true') •
                        span.detran-article__meta-item(:title='fullUpdatedAt')
                          v-icon(size='12' color='#94a3b8') mdi-history
                          | {{ $t('common:page.lastEditedOn', 'Atualizado de forma colaborativa em') }} {{ formattedUpdatedAt }}
                        span.detran-article__meta-sep(v-if='canViewAuthors && authorName' aria-hidden='true') •
                        a.detran-article__meta-item.detran-article__meta-link(
                          v-if='canViewAuthors && authorName'
                          :href='"/h/" + locale + "/" + path'
                          :title='$t("common:header.history", "Ver histórico de edições")'
                        )
                          v-icon(size='12' color='#94a3b8') mdi-account
                          | {{ authorName }}
                      //- Tags (editáveis inline no modo transparente)
                      .detran-article__tags.is-editable(v-if='isTransparentEditActive')
                        span.detran-tag.detran-tag--editable(
                          v-for='(tag, tIdx) in editableTags'
                          :key='"ed-tag-" + tag + "-" + tIdx'
                        )
                          span {{ '#' + tag }}
                          button.detran-tag__remove(
                            type='button'
                            title='Remover tag'
                            aria-label='Remover tag'
                            @click.stop='removeInlineTag(tIdx)'
                          )
                            v-icon(size='11') mdi-close
                        .detran-tag-add
                          input.detran-tag-add__input(
                            v-model='newTagInput'
                            type='text'
                            placeholder='+ #tag'
                            aria-label='Adicionar tag ao documento'
                            @keydown.enter.prevent='addInlineTag'
                            @keydown.space.prevent='addInlineTag'
                            @keydown.188.prevent='addInlineTag'
                            @blur='addInlineTag'
                          )
                          button.detran-tag-add__btn(
                            v-if='newTagInput && newTagInput.trim()'
                            type='button'
                            title='Adicionar tag'
                            aria-label='Confirmar nova tag'
                            @mousedown.prevent
                            @click='addInlineTag'
                          )
                            v-icon(size='13' color='#15803d') mdi-plus
                      .detran-article__tags(v-else-if='displayTags.length')
                        a.detran-tag(
                          v-for='tag in displayTags'
                          :key='tag'
                          :href='"/t/" + tag'
                          :title='"Filtrar páginas pela tag #" + tag'
                        ) {{ '#' + tag }}

                  //- Ações do Artigo (Botão Editar Página)
                  .detran-article__actions(v-if='canEdit')
                    button.detran-edit-inline-btn(
                      type='button'
                      @click='editPage'
                      :title='$t("common:header.editPage", "Colaborar nesta Página")'
                    )
                      v-icon(size='14') {{ isTransparentEditActive ? 'mdi-eye-outline' : 'mdi-pencil' }}
                      span {{ isTransparentEditActive ? 'Modo Leitura' : $t('common:header.editPage', 'Colaborar nesta Página') }}

                //- Conteúdo renderizado (page.render — HTML do Wiki.js)
                .detran-contents(ref='container' v-show='!isTransparentEditActive')
                  slot(name='contents')

                //- Barra sutil de modelos rápidos na folha vazia
                .detran-quick-templates(
                  v-if='showQuickTemplates'
                  role='region'
                  aria-label='Modelos rápidos de documento'
                )
                  .detran-quick-templates__label
                    v-icon(size='14' color='#1b6535') mdi-lightning-bolt-outline
                    span Começar com um modelo:
                  .detran-quick-templates__list
                    button.detran-quick-template-btn(
                      v-for='tpl in quickDocumentTemplates'
                      :key='tpl.id'
                      type='button'
                      @click='selectQuickTemplate(tpl)'
                    )
                      v-icon(size='14') {{ tpl.icon }}
                      span {{ tpl.label }}

                //- Editor Transparente Notion-like (Detran-MG)
                transparent-editor(
                  v-if='isTransparentEditActive'
                  ref='transparentEditor'
                  :initial-markdown='pageRawMarkdown'
                  :page-id='pageId'
                  :page-path='path'
                  :page-title='editableTitle || title'
                  @first-input='onTransparentEditorTyping'
                  @typing='onTransparentEditorTyping'
                  @change='onTransparentEditorChange'
                  @save-draft='onTransparentEditorSaveDraft'
                )

                validation-modal(
                  v-model='dialogValidation'
                  :change-count='transparentChangeCount'
                  :page-title='editableTitle || title || "Novo Documento"'
                  :loading='isSubmittingValidation'
                  @submit='onSubmitValidation'
                )

                //- Rodapé do artigo com navegação de retorno
                .detran-article__footer
                  button.detran-back-btn(
                    type='button'
                    @click='goBack'
                    :title='$t("common:page.goBack", "Voltar à página anterior")'
                  )
                    v-icon.detran-back-btn__icon(size='16') mdi-arrow-left
                    span {{ $t('common:page.back', 'Voltar à página anterior') }}

                //- Comentários (slot nativo do Wiki.js)
                .detran-comments(v-if='commentsEnabled === "true" || commentsEnabled === true')
                  slot(name='comments')

              //- ----------------------------------------------------------------
              //- TOC (Índice lateral)
              //- ----------------------------------------------------------------
              aside.detran-toc.anim-hidden.anim-fade-in-up.stagger-5(
                v-if='showTocCalculated'
                aria-label='Índice da página'
              )
                .detran-toc__card
                  h4.detran-toc__title {{ $t('common:page.tocTitle', 'Índice do Guia') }}
                  nav
                    ul.detran-toc__list
                      li.detran-toc__item(
                        v-for='item in tocDecoded'
                        :key='item.anchor'
                        :class='`detran-toc__item--h${item.level}`'
                      )
                        a.detran-toc__link(
                          :href='`#${cleanAnchor(item.anchor)}`'
                          :class='{ "is-active": isTocActive(item.anchor) }'
                          @click.prevent='scrollToAnchor(item.anchor)'
                        )
                          .detran-toc__dot(aria-hidden='true')
                          | {{ item.title }}

            //- Rodapé institucional posicionado ao final do conteúdo do documento
            nav-footer

        //- ==================================================================
        //- SPEED DIAL — Menu Flutuante de Ações
        //- Fiel ao protótipo design_system.html (linhas 604-647)
        //- Estrutura DOM e CSS sem v-speed-dial do Vuetify
        //- ==================================================================
        .detran-speed-dial(v-if='showSpeedDial' role='complementary' aria-label='Ações da página')

          //- Ações secundárias (cascata, aparecem no hover via CSS)
          .detran-speed-dial__actions
            button.detran-speed-dial__action.detran-speed-dial__action--danger(
              v-if='canDelete'
              @click='deletePage'
              title='Excluir página'
            )
              v-icon(size='15' color='white') mdi-delete

            button.detran-speed-dial__action(
              @click='printPage'
              :title='$t("common:page.printFormat", "Imprimir")'
            )
              v-icon(size='15' color='#334155') mdi-printer

            button.detran-speed-dial__action(
              v-if='canWritePages'
              @click='convertPage'
              :title='$t("common:header.convert", "Converter formato")'
            )
              v-icon(size='15' color='#334155') mdi-lightning-bolt

            button.detran-speed-dial__action(
              v-if='canManagePages'
              @click='movePage'
              :title='$t("common:header.move", "Mover / Renomear página")'
            )
              v-icon(size='15' color='#334155') mdi-content-save-move-outline

            button.detran-speed-dial__action(
              @click='exportPage'
              title='Exportar'
            )
              v-icon(size='15' color='#334155') mdi-file-export

            button.detran-speed-dial__action(
              @click='duplicatePage'
              title='Duplicar'
            )
              v-icon(size='15' color='#334155') mdi-content-copy

            button.detran-speed-dial__action(
              @click='viewSource'
              title='Código Fonte'
            )
              v-icon(size='15' color='#334155') mdi-code-tags

            button.detran-speed-dial__action(
              @click='viewHistory'
              title='Histórico'
            )
              v-icon(size='15' color='#334155') mdi-history

          //- Botão principal (Criar nova)
          button.detran-speed-dial__main(
            @click='newPage'
            :title='$t("common:header.newPage", "Criar nova")'
            :aria-label='$t("common:header.newPage", "Criar nova")'
          )
            v-icon.detran-speed-dial__main-icon(size='22' color='white') mdi-plus
            span.detran-speed-dial__tooltip Criar nova

    page-selector(
      mode='create'
      v-model='newPageModal'
      :open-handler='pageNewCreate'
      :path='path'
      :locale='locale'
    )
    page-selector(
      mode='move'
      v-model='movePageModal'
      :open-handler='pageMoveRename'
      :path='path'
      :locale='locale'
    )
    page-selector(
      mode='create'
      v-model='duplicateOpts.modal'
      :open-handler='pageDuplicateHandle'
      :path='duplicateOpts.path'
      :locale='duplicateOpts.locale'
    )
    page-convert(v-model='convertPageModal' v-if='path && path.length')
    page-delete(v-model='deletePageModal' v-if='path && path.length')
    .detran-toast-feedback(v-if='detranToastVisible')
      v-icon(size='18' :color='detranToastType === "error" ? "#f87171" : "#34d399"') {{ detranToastType === 'error' ? 'mdi-alert-circle' : 'mdi-check-circle' }}
      span {{ detranToastMessage }}
    announcements-modal(v-if='isAuthenticated', :auto-open-on-home='path === "home"')
    notify
</template>

<script>
import Vue from 'vue'
import Tabset from './tabset.vue'
import NavSidebar from './nav-sidebar.vue'
import NavFooter from './nav-footer.vue'
import Prism from 'prismjs'
import mermaid from 'mermaid'
import ClipboardJS from 'clipboard'
import _ from 'lodash'
import { get, sync } from 'vuex-pathify'
import movePageMutation from 'gql/common/common-pages-mutation-move.gql'
import gql from 'graphql-tag'
import TransparentEditor from '../../default/components/transparent-editor/transparent-editor.vue'
import ValidationModal from '../../default/components/transparent-editor/validation-modal.vue'
import UrgentBanner from '../../../components/common/urgent-banner.vue'
import HomeAnnouncements from '../../../components/common/home-announcements.vue'
import AnnouncementsTriggerBtn from '../../../components/common/announcements-trigger-btn.vue'
import AnnouncementsModal from '../../../components/common/announcements-modal.vue'
import { MUTATION_SAVE_DRAFT, MUTATION_WORKFLOW_SUBMIT, QUERY_DRAFT_AND_POLICY } from '../../../store/detran-workflow'
import {
  QUICK_DOCUMENT_TEMPLATES,
  loadTransparentPageSource,
  saveTransparentDraft,
  submitTransparentValidation,
  computeSearchCollapseOnScroll,
  validateSubmissionFields,
  addTagToList,
  buildOneClickNewDraftUrl
} from '../../default/components/transparent-editor/utils/editor-controller'

/* global siteLangs, siteConfig */

Vue.component('Tabset', Tabset)

Prism.plugins.autoloader.languages_path = '/_assets/js/prism/'
Prism.plugins.NormalizeWhitespace.setDefaults({
  'remove-trailing': true,
  'remove-indent': true,
  'left-trim': true,
  'right-trim': true,
  'remove-initial-line-feed': true,
  'tabs-to-spaces': 2
})

try {
  if (Prism && Prism.plugins && Prism.plugins.toolbar && !Prism.plugins.toolbar.buttons['copy-to-clipboard']) {
    Prism.plugins.toolbar.registerButton('copy-to-clipboard', (env) => {
      const linkCopy = document.createElement('button')
      linkCopy.textContent = 'Copy'

      const clip = new ClipboardJS(linkCopy, {
        text: () => env.code
      })

      clip.on('success', () => {
        linkCopy.textContent = 'Copied!'
        setTimeout(() => { linkCopy.textContent = 'Copy' }, 5000)
      })
      clip.on('error', () => {
        linkCopy.textContent = 'Press Ctrl+C'
        setTimeout(() => { linkCopy.textContent = 'Copy' }, 5000)
      })

      return linkCopy
    })
  }
} catch (e) {}

export default {
  name: 'Page',

  components: {
    NavSidebar,
    NavFooter,
    PageDelete: () => import('@/components/common/page-delete.vue'),
    PageConvert: () => import('@/components/common/page-convert.vue'),
    TransparentEditor,
    ValidationModal,
    UrgentBanner,
    HomeAnnouncements,
    AnnouncementsTriggerBtn,
    AnnouncementsModal
  },

  // ---------------------------------------------------------------------------
  // Props — Contrato com o servidor (server/views/page.pug)
  // Não alterar nomes ou tipos sem verificar o template Pug
  // ---------------------------------------------------------------------------
  props: {
    locale: { type: String, default: 'pt' },
    path: { type: String, default: 'home' },
    title: { type: String, default: '' },
    description: { type: String, default: '' },
    tags: { type: Array, default: () => [] },
    createdAt: { type: String, default: '' },
    updatedAt: { type: String, default: '' },
    authorName: { type: String, default: '' },
    authorId: { type: Number, default: 0 },
    editor: { type: String, default: '' },
    isPublished: { type: String, default: 'true' },
    toc: { type: String, default: '' }, // base64 JSON
    pageId: { type: Number, default: 0 },
    sidebar: { type: String, default: '' }, // base64 JSON
    navMode: { type: String, default: 'SIDEBAR' },
    commentsEnabled: { type: String, default: 'false' },
    effectivePermissions: { type: String, default: '' }, // base64 JSON
    commentsExternal: { type: String, default: '' },
    editShortcuts: { type: String, default: '' }, // base64 JSON
    filename: { type: String, default: '' },
    ancestors: { type: String, default: '' } // base64 JSON of string[]
  },

  data () {
    return {
      mobileSidebarOpen: false,
      activeTocAnchor: '',
      isScrolling: false,
      calculatedReadTime: 0,
      deletePageModal: false,
      newPageModal: false,
      movePageModal: false,
      convertPageModal: false,
      avatarFailed: false,
      verifiedAncestors: [],
      internalApps: [],
      isTransparentEditActive: false,
      pageRawMarkdown: '',
      editableTitle: this.title || '',
      editableDescription: this.description || '',
      editableTags: this.extractEditableTags(this.tags),
      newTagInput: '',
      metadataSaveTimer: null,
      templateDismissed: false,
      editorHasTyped: false,
      transparentToc: [],
      transparentChangeCount: 0,
      dialogValidation: false,
      isSavingDraft: false,
      isSubmittingValidation: false,
      activeDraftId: null,
      hasPendingDraftToSubmit: false,
      lastSavedTime: '',
      workflowPendingCount: 0,
      workflowPendingTasks: [],
      workflowRecentTasks: [],
      notifTab: 0,
      isAwaitingValidation: false,
      searchIsCollapsed: false,
      lastScrollY: 0,
      scrollDownDistance: 0,
      scrollUpDistance: 0,
      detranToastVisible: false,
      detranToastMessage: '',
      detranToastType: 'success',
      detranToastTimer: null,
      duplicateOpts: {
        locale: 'pt',
        path: 'new-page',
        modal: false
      }
    }
  },

  watch: {
    title (val) {
      if (!this.activeDraftId && !this.isTransparentEditActive) {
        this.editableTitle = val || ''
      }
    },
    description (val) {
      if (!this.activeDraftId && !this.isTransparentEditActive) {
        this.editableDescription = val || ''
      }
    },
    tags (val) {
      if (!this.activeDraftId && !this.isTransparentEditActive) {
        this.editableTags = this.extractEditableTags(val)
      }
    }
  },

  computed: {
    // -------------------------------------------------------------------------
    // Usuário & Busca (sincronizados com Vuex store)
    // -------------------------------------------------------------------------
    userId: get('user/id'),
    isAuthenticated: get('user/authenticated'),
    rawUserName: get('user/name'),
    rawUserEmail: get('user/email'),
    rawJobTitle: get('user/jobTitle'),
    rawPictureUrl: get('user/pictureUrl'),

    searchPlaceholder () {
      return this.$t('common:header.searchPlaceholder', 'O que você precisa encontrar hoje? Busque manuais, rotinas, sistemas...')
    },
    userName () {
      if (this.rawUserName && this.rawUserName.trim().length > 0 && this.rawUserName !== 'Guest') {
        return this.rawUserName
      }
      return 'Danilo Santana'
    },
    userEmail () {
      if (this.rawJobTitle && this.rawJobTitle.trim().length > 0) {
        return this.rawJobTitle
      }
      if (this.rawUserEmail && this.rawUserEmail.trim().length > 0 && !this.rawUserEmail.includes('guest')) {
        return this.rawUserEmail
      }
      return 'Analista de Sistemas'
    },
    userInitials () {
      const name = this.userName || ''
      const parts = name.trim().split(/\s+/).filter(Boolean)
      if (parts.length === 0) return 'D'
      if (parts.length === 1) return parts[0].charAt(0).toUpperCase()
      return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
    },
    hasUserAvatar () {
      if (this.avatarFailed) return false
      return !!(this.rawPictureUrl && this.rawPictureUrl.length > 1 && !this.rawPictureUrl.includes('pravatar.cc'))
    },
    userAvatar () {
      const defaultAvatar = "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><defs><linearGradient id='g' x1='0%' y1='0%' x2='100%' y2='100%'><stop offset='0%' stop-color='%2333a65b'/><stop offset='100%' stop-color='%231b5830'/></linearGradient></defs><rect width='100' height='100' rx='50' fill='url(%23g)'/><circle cx='50' cy='38' r='18' fill='%23ffffff' opacity='0.95'/><path d='M22 86 C22 66 36 58 50 58 C64 58 78 66 78 86 Z' fill='%23ffffff' opacity='0.95'/></svg>"
      if (this.avatarFailed) return defaultAvatar
      if (this.rawPictureUrl && this.rawPictureUrl.length > 1 && !this.rawPictureUrl.includes('pravatar.cc')) {
        return (this.rawPictureUrl === 'internal') ? `/_userav/${this.userId}` : this.rawPictureUrl
      }
      return defaultAvatar
    },

    search: sync('site/search'),
    searchIsFocused: sync('site/searchIsFocused'),
    searchIsLoading: sync('site/searchIsLoading'),

    // -------------------------------------------------------------------------
    // Decodificação de props base64 (passadas pelo servidor em Pug)
    // -------------------------------------------------------------------------
    sidebarDecoded () {
      try { return JSON.parse(Buffer.from(this.sidebar, 'base64').toString('utf8')) } catch (e) {
        try { return JSON.parse(decodeURIComponent(escape(atob(this.sidebar)))) } catch (err) { return [] }
      }
    },
    readStorageKey () {
      const uid = this.userId || (this.$store && this.$store.state && this.$store.state.user && this.$store.state.user.id) || 0
      return `detran_wf_read_notifs_${uid}`
    },
    allNotificationTasks () {
      const map = new Map()
      for (const t of (this.workflowPendingTasks || [])) {
        if (t && t.id) map.set(t.id, { ...t, isPending: true })
      }
      for (const t of (this.workflowRecentTasks || [])) {
        if (t && t.id && !map.has(t.id)) map.set(t.id, { ...t, isPending: false })
      }
      const merged = Array.from(map.values())
      merged.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
      return merged
    },
    filteredNotificationTasks () {
      const list = this.allNotificationTasks
      if (this.notifTab === 1) {
        return list.filter(t => t.state !== 'published')
      }
      if (this.notifTab === 2) {
        return list.filter(t => t.state === 'published' || t.type === 'news')
      }
      return list
    },
    tocDecoded () {
      if (this.isTransparentEditActive && this.transparentToc && this.transparentToc.length > 0) {
        return this.transparentToc
      }
      let raw = []
      try {
        raw = JSON.parse(Buffer.from(this.toc, 'base64').toString('utf8'))
      } catch (e) {
        try { raw = JSON.parse(decodeURIComponent(escape(atob(this.toc)))) } catch (err) { raw = [] }
      }
      if (!Array.isArray(raw)) return []

      const flatten = (items, level = 1) => {
        let result = []
        for (const item of items) {
          result.push({
            ...item,
            level: item.level || level
          })
          if (Array.isArray(item.children) && item.children.length > 0) {
            result = result.concat(flatten(item.children, level + 1))
          }
        }
        return result
      }
      return flatten(raw)
    },
    effectivePermsObj () {
      try { return JSON.parse(Buffer.from(this.effectivePermissions, 'base64').toString('utf8')) } catch (e) {
        try { return JSON.parse(atob(this.effectivePermissions)) } catch (err) { return {} }
      }
    },
    editShortcutsObj () {
      try { return JSON.parse(Buffer.from(this.editShortcuts, 'base64').toString('utf8')) } catch (e) {
        try { return JSON.parse(atob(this.editShortcuts)) } catch (err) { return {} }
      }
    },

    // -------------------------------------------------------------------------
    // Permissões efetivas (calculadas pelo servidor, apenas exibidas na UI)
    // -------------------------------------------------------------------------
    locales () {
      return typeof siteLangs !== 'undefined' ? siteLangs : []
    },
    tocPosition: get('site/tocPosition'),
    showTocCalculated () {
      return this.tocPosition !== 'off' && this.tocDecoded.length > 0
    },
    isPagePublished () {
      return this.isPublished === true || this.isPublished === 'true' || this.isPublished === 1 || this.isPublished === '1'
    },
    canWriteDrafts () {
      const p = this.effectivePermsObj
      return Boolean(p.drafts && p.drafts.write)
    },
    canWritePages () {
      const p = this.effectivePermsObj
      return Boolean(p.pages && (p.pages.write || p.pages.manage))
    },
    canManagePages () {
      const p = this.effectivePermsObj
      return Boolean(p.pages && p.pages.manage)
    },
    canViewAuthors () {
      const p = this.effectivePermsObj
      return Boolean(p.authors && p.authors.view)
    },
    canEdit () {
      return this.canWritePages || this.canWriteDrafts
    },
    canCreate () {
      return this.canWritePages || this.canWriteDrafts
    },
    canDelete () {
      const p = this.effectivePermsObj
      return (p.pages && p.pages.delete) || false
    },
    canReadSource () {
      const p = this.effectivePermsObj
      return (p.source && p.source.read) || false
    },
    canReadHistory () {
      const p = this.effectivePermsObj
      return (p.history && p.history.read) || false
    },
    canManageSystem () {
      const p = this.effectivePermsObj
      return !!(p.system && p.system.manage)
    },
    showSpeedDial () {
      return this.canCreate || this.canEdit || this.canDelete || this.canReadSource || this.canReadHistory
    },

    // -------------------------------------------------------------------------
    // Tags
    // -------------------------------------------------------------------------
    rawTagsArray () {
      if (Array.isArray(this.tags)) {
        return this.tags.map(t => {
          if (typeof t === 'string') return t
          if (t && typeof t === 'object') return t.tag || t.title || ''
          return ''
        }).filter(Boolean)
      }
      return []
    },
    tagsArray () {
      return this.rawTagsArray.filter(t => !t.toLowerCase().startsWith('icon:'))
    },
    iconTags () {
      return this.rawTagsArray.filter(t => t.toLowerCase().startsWith('icon:'))
    },
    tagsToPersist () {
      return [...this.iconTags, ...(this.editableTags || [])]
    },
    displayTitle () {
      return this.editableTitle || this.title || ''
    },
    displayTags () {
      return this.isTransparentEditActive ? (this.editableTags || []) : this.tagsArray
    },
    quickDocumentTemplates () {
      return QUICK_DOCUMENT_TEMPLATES
    },
    showQuickTemplates () {
      return Boolean(
        this.isTransparentEditActive &&
        !this.templateDismissed &&
        !this.editorHasTyped &&
        !String(this.pageRawMarkdown || '').trim()
      )
    },
    displayCategory () {
      const desc = this.isTransparentEditActive ? this.editableDescription : this.description
      const ttl = this.isTransparentEditActive ? this.editableTitle : this.title
      if (desc && desc !== ttl) return desc
      if (this.path === 'home') return 'Início'
      return this.$t('common:page.category', 'Página')
    },
    articleIcon () {
      // 1. Tag explícita de ícone definida na página (ex: "icon:mdi-car-side" ou "icon:cash")
      const iconTag = this.rawTagsArray.find(t => t.toLowerCase().startsWith('icon:'))
      if (iconTag) {
        const raw = iconTag.split(':')[1].trim()
        return raw.startsWith('mdi-') ? raw : `mdi-${raw}`
      }

      // 2. Se a página estiver vinculada a um item do menu lateral (Navegação), herda o ícone do menu
      if (this.sidebarDecoded && this.sidebarDecoded.length) {
        const currentClean = (this.path || '').toLowerCase()
        const navMatch = this.sidebarDecoded.find(item => {
          if (!item.t) return false
          const itemClean = item.t.replace(/^\//, '').replace(/^pt\//, '').replace(/^en\//, '').toLowerCase()
          return itemClean === currentClean
        })
        if (navMatch && navMatch.c && navMatch.c !== 'mdi-chevron-right') {
          return navMatch.c
        }
      }

      // 3. Mapeamento inteligente por caminho (path) e tags da página
      const p = (this.path || '').toLowerCase()
      const tagStr = this.rawTagsArray.join(' ').toLowerCase()
      const ctx = `${p} ${tagStr}`

      if (ctx.includes('habilita') || ctx.includes('cnh')) return 'mdi-card-account-details-outline'
      if (ctx.includes('veiculo') || ctx.includes('veículo') || ctx.includes('carro') || ctx.includes('frota')) return 'mdi-car-side'
      if (ctx.includes('sistema') || ctx.includes('software') || ctx.includes('computador') || ctx.includes('tecnologia')) return 'mdi-monitor'
      if (ctx.includes('normativo') || ctx.includes('lei') || ctx.includes('resoluc') || ctx.includes('portaria') || ctx.includes('manual')) return 'mdi-file-document-outline'
      if (ctx.includes('infrac') || ctx.includes('infraç') || ctx.includes('multa') || ctx.includes('fisc') || ctx.includes('penal')) return 'mdi-alert-octagon-outline'
      if (ctx.includes('atend') || ctx.includes('cidad') || ctx.includes('usuario')) return 'mdi-account-group'
      if (ctx.includes('relat') || ctx.includes('estat') || ctx.includes('grafic')) return 'mdi-chart-bar'
      if (ctx.includes('design') || ctx.includes('estilo') || ctx.includes('palette') || ctx.includes('ui') || ctx.includes('css')) return 'mdi-palette'
      if (p === 'home' || p === '') return 'mdi-home'

      return 'mdi-file-document-outline'
    },
    displayReadTime () {
      return this.calculatedReadTime || this.readTime || 5
    },

    existingAncestors () {
      if (this.ancestors && this.ancestors.length > 0) {
        try {
          return JSON.parse(Buffer.from(this.ancestors, 'base64').toString('utf8'))
        } catch (e) {
          try {
            return JSON.parse(decodeURIComponent(escape(atob(this.ancestors))))
          } catch (err) {
            return []
          }
        }
      }
      return this.verifiedAncestors
    },

    homeUrl () {
      if (this.locales && this.locales.length > 0) {
        return `/${this.locale}/home`
      }
      return '/'
    },

    // -------------------------------------------------------------------------
    // Breadcrumbs gerados a partir do path (mesma funcionalidade do tema default)
    // -------------------------------------------------------------------------
    breadcrumbs () {
      if (!this.path || this.path === 'home') return []
      const parts = this.path.split('/').filter(Boolean)
      let rawAcc = ''
      return [{ path: '/', name: 'Home', label: 'Home', exists: true }].concat(
        _.reduce(parts, (result, value, idx) => {
          rawAcc = rawAcc ? `${rawAcc}/${value}` : value
          const isLast = idx === parts.length - 1
          const exists = isLast || this.existingAncestors.some(a => (typeof a === 'string' ? a === rawAcc : a.path === rawAcc))
          result.push({
            path: _.get(_.last(result), 'path', this.locales.length > 0 ? `/${this.locale}` : '') + `/${value}`,
            rawPath: rawAcc,
            name: value,
            label: value,
            exists: exists
          })
          return result
        }, []))
    },

    // -------------------------------------------------------------------------
    // Formatação de data
    // -------------------------------------------------------------------------
    formattedCreatedAt () {
      if (!this.createdAt) return ''
      try {
        return new Date(this.createdAt).toLocaleDateString('pt-BR', {
          day: '2-digit', month: '2-digit', year: 'numeric'
        })
      } catch (e) { return this.createdAt }
    },

    formattedUpdatedAt () {
      const dt = this.updatedAt || this.createdAt
      if (!dt) return ''
      try {
        return new Date(dt).toLocaleDateString('pt-BR', {
          day: '2-digit', month: '2-digit', year: 'numeric'
        })
      } catch (e) { return dt }
    },

    fullUpdatedAt () {
      const dt = this.updatedAt || this.createdAt
      if (!dt) return ''
      try {
        return new Date(dt).toLocaleString('pt-BR')
      } catch (e) { return dt }
    },

    // Estimativa de tempo de leitura (200 palavras/min)
    readTime () {
      const el = this.$el && this.$el.querySelector('.detran-contents')
      if (!el) return null
      const words = (el.textContent || '').trim().split(/\s+/).length
      const mins = Math.max(1, Math.ceil(words / 200))
      return mins
    }
  },

  mounted () {
    // Carrega o catálogo de aplicações satélites autorizadas (Entra ID)
    fetch('/api/detran/apps')
      .then(res => res.json())
      .then(data => {
        if (data && Array.isArray(data.apps)) {
          this.internalApps = data.apps
        }
      })
      .catch(() => {})

    // Reseta estado de busca ao montar a página
    this.search = ''
    this.searchIsFocused = false

    // Atualiza metadados do Vuex (mesma abordagem do tema default)
    this.$store.set('page/id', this.pageId)
    this.$store.set('page/locale', this.locale)
    this.$store.set('page/path', this.path)
    this.$store.set('page/title', this.title)
    this.$store.set('page/description', this.description)
    this.$store.set('page/tags', this.tagsArray)
    this.$store.set('page/isPublished', this.isPagePublished)
    this.$store.set('page/effectivePermissions', this.effectivePermsObj)
    this.$store.set('page/createdAt', this.createdAt)
    this.$store.set('page/updatedAt', this.updatedAt)
    this.$store.set('page/mode', 'view')

    // -> Realce de sintaxe via PrismJS
    const contentEl = this.$refs.container || (this.$el && this.$el.querySelector('.detran-contents'))
    if (contentEl) {
      Prism.highlightAllUnder(contentEl)
    }

    // -> Inicialização de diagramas Mermaid
    try {
      mermaid.mermaidAPI.initialize({
        startOnLoad: true,
        theme: 'default'
      })
    } catch (e) {}

    // -> Scroll para âncora ao carregar a página
    if (window.location.hash && window.location.hash.length > 1) {
      const scrollTarget = () => {
        this.scrollToAnchor(window.location.hash)
      }
      if (document.readyState === 'complete') {
        this.$nextTick(scrollTarget)
      } else {
        window.addEventListener('load', scrollTarget, { once: true })
      }
    }

    // -> Interceptação de links de âncoras internas e notificação de página pronta
    this.$nextTick(() => {
      if (contentEl) {
        contentEl.querySelectorAll(`a[href^="#"], a[href^="${window.location.href.replace(window.location.hash, '')}#"]`).forEach(el => {
          el.onclick = ev => {
            ev.preventDefault()
            ev.stopPropagation()
            const hash = ev.currentTarget.hash
            if (hash) {
              this.scrollToAnchor(hash)
            }
          }
        })
      }

      if (window.boot && typeof window.boot.notify === 'function') {
        window.boot.notify('page-ready')
      }
    })

    // Inicializa TOC observer (destaca item ativo no scroll) e calcula leitura
    this.$nextTick(() => {
      this.initTocObserver()
      this.updateReadingTime()
      this.verifyAncestors()
      if (this.isAuthenticated) {
        this.fetchWorkflowPendingCount()
      }
      if (this.canEdit) {
        const shouldAutoEdit = typeof window !== 'undefined' &&
          window.location &&
          new URLSearchParams(window.location.search).get('edit')
        this.loadPageSourceForTransparentEdit().then(() => {
          if (shouldAutoEdit === '1' || shouldAutoEdit === 'true') {
            this.isTransparentEditActive = true
            this.$nextTick(() => {
              this.focusTitleOnNewDocument()
            })
          }
        })
      }
      this.$root.$on('workflowRefreshTasks', () => {
        if (this.isAuthenticated) {
          this.fetchWorkflowPendingCount()
        }
      })
    })

    // Atalho de teclado ⌘K / Ctrl+K para focar na busca
    window.addEventListener('keydown', this.handleGlobalKeydown)

    // Recolhimento automático da barra de pesquisa ao scrollar
    this.$nextTick(() => {
      this.scrollContainer = this.$el && this.$el.querySelector('.detran-content')
      if (this.scrollContainer) {
        this.scrollContainer.addEventListener('scroll', this.handleScroll, { passive: true })
      }
      window.addEventListener('scroll', this.handleScroll, { passive: true, capture: true })
    })
  },

  beforeDestroy () {
    window.removeEventListener('keydown', this.handleGlobalKeydown)
    if (this.scrollContainer) {
      this.scrollContainer.removeEventListener('scroll', this.handleScroll)
    }
    window.removeEventListener('scroll', this.handleScroll, { capture: true })
    if (this._tocObserver) this._tocObserver.disconnect()
    if (this._scrollRafId) cancelAnimationFrame(this._scrollRafId)
    if (this._scrollCleanup) this._scrollCleanup()
    if (this.metadataSaveTimer) clearTimeout(this.metadataSaveTimer)
    if (this.detranToastTimer) clearTimeout(this.detranToastTimer)
  },

  methods: {
    // -------------------------------------------------------------------------
    // Busca e Previsão de Texto (conecta com search-results do Wiki.js)
    // -------------------------------------------------------------------------
    onSearchClick () {
      if (this.searchIsCollapsed) {
        this.searchIsCollapsed = false
        this.$nextTick(() => {
          const input = this.$refs.searchInput || (this.$el && this.$el.querySelector('.detran-search__input'))
          if (input && typeof input.focus === 'function') {
            input.focus()
            this.searchFocus()
          }
        })
      }
    },

    handleScroll (event) {
      const target = event && event.target
      const isPageScroller =
        !target ||
        target === this.scrollContainer ||
        target === document ||
        target === document.documentElement ||
        target === document.body ||
        target === window

      if (!isPageScroller) {
        return
      }

      const contentY = this.scrollContainer ? this.scrollContainer.scrollTop : 0
      const winY = (typeof window !== 'undefined' ?
        (window.pageYOffset || document.documentElement.scrollTop || document.body.scrollTop || 0) :
        0)
      const currentY = Math.max(contentY, winY)

      if (currentY === this.lastScrollY && currentY > 24) {
        return
      }

      const next = computeSearchCollapseOnScroll({
        currentY,
        lastScrollY: this.lastScrollY,
        downDistance: this.scrollDownDistance,
        upDistance: this.scrollUpDistance,
        isCollapsed: this.searchIsCollapsed,
        isFocused: this.searchIsFocused,
        hasQuery: Boolean(this.search && this.search.trim().length > 0)
      })
      this.searchIsCollapsed = next.isCollapsed
      this.lastScrollY = next.lastScrollY
      this.scrollDownDistance = next.downDistance
      this.scrollUpDistance = next.upDistance
    },

    searchFocus () {
      this.searchIsFocused = true
    },

    searchBlur () {
      _.delay(() => {
        this.searchIsFocused = false
      }, 200)
    },

    searchClose () {
      this.search = ''
      this.searchIsFocused = false
    },

    searchEnter () {
      // eslint-disable-next-line vue/custom-event-name-casing
      this.$root.$emit('searchEnter', true)
    },

    searchMove (dir) {
      // eslint-disable-next-line vue/custom-event-name-casing
      this.$root.$emit('searchMove', dir)
    },

    handleGlobalKeydown (e) {
      // ⌘K ou Ctrl+K
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        this.searchIsCollapsed = false
        this.$nextTick(() => {
          const input = this.$refs.searchInput || (this.$el && this.$el.querySelector('.detran-search__input'))
          if (input) {
            input.focus()
            this.searchFocus()
          }
        })
      }
    },

    updateReadingTime () {
      const el = this.$el && this.$el.querySelector('.detran-contents')
      if (el) {
        const words = (el.textContent || '').trim().split(/\s+/).filter(Boolean).length
        this.calculatedReadTime = Math.max(1, Math.ceil(words / 200))
      }
    },

    async verifyAncestors () {
      if (this.ancestors && this.ancestors.length > 0) return
      const parts = (this.path || '').split('/').filter(Boolean)
      if (parts.length <= 1) return
      try {
        const resp = await this.$apollo.query({
          query: gql`
            query ($path: String!, $locale: String!) {
              pages {
                tree(path: $path, mode: PAGES, locale: $locale, includeAncestors: true) {
                  path
                  isFolder
                  pageId
                }
              }
            }
          `,
          variables: {
            path: this.path,
            locale: this.locale
          },
          fetchPolicy: 'network-only'
        })
        const items = _.get(resp, 'data.pages.tree', [])
        this.verifiedAncestors = items.filter(it => it.pageId !== null).map(it => it.path)
      } catch (e) {}
    },

    scrollToTop () {
      const content = this.$el.querySelector('.detran-content')
      if (content) {
        this.smoothScrollTo(content, 0, 500)
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    },

    goHome (event) {
      if (event && typeof event.preventDefault === 'function') {
        event.preventDefault()
      }
      if (this.locales && this.locales.length > 0) {
        window.location.assign(`/${this.locale}/home`)
      } else {
        window.location.assign('/')
      }
    },

    onCrumbClick (event, crumb, isCurrent) {
      if (isCurrent) {
        event.preventDefault()
        this.scrollToTop()
      }
    },

    onHomeCrumbClick (event) {
      this.goHome(event)
    },

    goBack () {
      if (typeof window === 'undefined') return
      if (window.history && window.history.length > 1 && document.referrer && document.referrer.includes(window.location.host)) {
        window.history.back()
        return
      }
      if (this.breadcrumbs && this.breadcrumbs.length > 1) {
        for (let i = this.breadcrumbs.length - 2; i >= 0; i--) {
          const crumb = this.breadcrumbs[i]
          if (crumb && crumb.exists && crumb.path) {
            window.location.assign(crumb.path)
            return
          }
        }
      }
      window.location.assign(this.homeUrl || `/${this.locale}/home`)
    },

    // -------------------------------------------------------------------------
    // Ações de página (reutilizam as rotas e modais do Wiki.js)
    // -------------------------------------------------------------------------
    editPage () {
      this.toggleTransparentEdit()
    },

    extractEditableTags (tags) {
      if (!Array.isArray(tags)) return []
      return tags
        .map(t => {
          if (typeof t === 'string') return t
          if (t && typeof t === 'object') return t.tag || t.title || ''
          return ''
        })
        .filter(t => Boolean(t) && !String(t).toLowerCase().startsWith('icon:'))
    },

    focusTitleOnNewDocument () {
      if (this.isTransparentEditActive && !this.pageId && !String(this.editableTitle || '').trim()) {
        const input = this.$refs.inlineTitleInput
        if (input && typeof input.focus === 'function') {
          input.focus()
        }
      }
    },

    focusEditorBody () {
      this.$nextTick(() => {
        if (this.$refs.transparentEditor && typeof this.$refs.transparentEditor.focusFirstBlock === 'function') {
          this.$refs.transparentEditor.focusFirstBlock({ caretAtEnd: true })
        }
      })
    },

    onTransparentEditorTyping () {
      this.editorHasTyped = true
      this.templateDismissed = true
    },

    selectQuickTemplate (tpl) {
      this.templateDismissed = true
      if (!tpl || tpl.id === 'blank') {
        this.focusEditorBody()
        return
      }
      if (this.$refs.transparentEditor && typeof this.$refs.transparentEditor.applyTemplate === 'function') {
        this.$refs.transparentEditor.applyTemplate(tpl.markdown || '')
      } else {
        this.onTransparentEditorChange({ markdown: tpl.markdown || '', toc: [] })
      }
    },

    onMetadataInput () {
      if (!this.isTransparentEditActive || this.isAwaitingValidation || this.isSubmittingValidation) {
        return
      }
      this.transparentChangeCount++
      this.hasPendingDraftToSubmit = true
      this.isAwaitingValidation = false
      if (this.metadataSaveTimer) {
        clearTimeout(this.metadataSaveTimer)
      }
      this.metadataSaveTimer = setTimeout(() => {
        this.metadataSaveTimer = null
        this.persistMetadataDraft()
      }, 600)
    },

    addInlineTag () {
      const raw = String(this.newTagInput || '').trim()
      if (!raw) return
      const nextTags = addTagToList(this.editableTags, raw)
      this.newTagInput = ''
      if (nextTags.length !== this.editableTags.length) {
        this.editableTags = nextTags
        this.onMetadataInput()
      }
    },

    removeInlineTag (index) {
      if (index < 0 || index >= this.editableTags.length) return
      this.editableTags.splice(index, 1)
      this.onMetadataInput()
    },

    async persistMetadataDraft () {
      if (!this.isTransparentEditActive || this.isAwaitingValidation || this.isSubmittingValidation) {
        return
      }
      this.isSavingDraft = true
      try {
        const res = await saveTransparentDraft({
          apollo: this.$apollo,
          mutationSaveDraft: MUTATION_SAVE_DRAFT,
          activeDraftId: this.activeDraftId,
          pageId: this.pageId,
          path: this.path,
          locale: this.locale,
          title: this.editableTitle,
          description: this.editableDescription,
          markdown: this.pageRawMarkdown || '',
          tags: this.tagsToPersist
        })
        if (res && res.succeeded) {
          if (res.draftId) {
            this.activeDraftId = res.draftId
          }
          this.hasPendingDraftToSubmit = true
          this.lastSavedTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        } else {
          this.lastSavedTime = ''
          this.showDetranToast((res && res.message) || 'Não foi possível salvar os metadados do rascunho.', 'error')
        }
      } catch (err) {
        this.lastSavedTime = ''
        this.showDetranToast('Erro ao salvar rascunho: ' + (err.message || 'Falha na comunicação.'), 'error')
      } finally {
        this.isSavingDraft = false
      }
    },

    openValidationModal () {
      if (this.newTagInput && this.newTagInput.trim()) {
        this.addInlineTag()
      }
      const validation = validateSubmissionFields({
        title: this.editableTitle,
        markdown: this.pageRawMarkdown
      })
      if (!validation.valid) {
        this.showDetranToast(validation.message, 'error')
        if (validation.missingTitle) {
          this.$nextTick(() => {
            const input = this.$refs.inlineTitleInput
            if (input && typeof input.focus === 'function') {
              input.focus()
            }
          })
        } else if (validation.missingContent) {
          this.focusEditorBody()
        }
        return
      }
      this.dialogValidation = true
    },

    /* eslint-disable vue/custom-event-name-casing */
    async toggleTransparentEdit () {
      if (!this.canEdit) return
      if (!this.isTransparentEditActive && !this.pageRawMarkdown) {
        await this.loadPageSourceForTransparentEdit()
      }
      if (!this.isTransparentEditActive && this.isAwaitingValidation && this.activeDraftId) {
        this.showDetranToast(
          `Esta página já está em revisão (#${this.activeDraftId}). Puxe de volta no Painel de Revisão antes de editar.`,
          'error'
        )
        return
      }
      this.isTransparentEditActive = !this.isTransparentEditActive
      if (this.isTransparentEditActive) {
        this.$nextTick(() => {
          this.focusTitleOnNewDocument()
        })
      }
    },

    async loadPageSourceForTransparentEdit () {
      try {
        const res = await loadTransparentPageSource({
          apollo: this.$apollo,
          queryDraftAndPolicy: QUERY_DRAFT_AND_POLICY,
          pageSingleQuery: gql`
            query ($id: Int!) {
              pages {
                single(id: $id) {
                  content
                }
              }
            }
          `,
          path: this.path,
          locale: this.locale,
          pageId: this.pageId
        })
        this.pageRawMarkdown = res.markdown
        if (String(res.markdown || '').trim()) {
          this.editorHasTyped = true
          this.templateDismissed = true
        }
        if (typeof res.draftTitle === 'string') {
          this.editableTitle = res.draftTitle
        }
        if (typeof res.draftDescription === 'string') {
          this.editableDescription = res.draftDescription
        }
        if (Array.isArray(res.draftTags)) {
          this.editableTags = this.extractEditableTags(res.draftTags)
        }
        if (res.draftId) {
          this.activeDraftId = res.draftId
          const isSubmitted = res.draftState === 'in_review' ||
            res.draftState === 'awaiting_approval' ||
            res.draftState === 'in_approval_step2'
          this.isAwaitingValidation = isSubmitted
          this.hasPendingDraftToSubmit = !isSubmitted
        }
      } catch (err) {
        console.error('Erro ao carregar conteúdo para edição transparente:', err)
      }
    },

    async onTransparentEditorSaveDraft (payload) {
      if (payload) {
        await this.onTransparentEditorChange(payload)
      }
    },

    async onTransparentEditorChange ({ markdown, toc }) {
      if (!this.isTransparentEditActive || this.isAwaitingValidation || this.isSubmittingValidation) {
        return
      }
      if (this.metadataSaveTimer) {
        clearTimeout(this.metadataSaveTimer)
        this.metadataSaveTimer = null
      }
      if (String(markdown || '').trim()) {
        this.editorHasTyped = true
        this.templateDismissed = true
      }
      this.transparentToc = toc
      this.transparentChangeCount++
      this.isAwaitingValidation = false
      this.pageRawMarkdown = markdown
      this.isSavingDraft = true

      try {
        const res = await saveTransparentDraft({
          apollo: this.$apollo,
          mutationSaveDraft: MUTATION_SAVE_DRAFT,
          activeDraftId: this.activeDraftId,
          pageId: this.pageId,
          path: this.path,
          locale: this.locale,
          title: this.editableTitle,
          description: this.editableDescription,
          markdown,
          tags: this.tagsToPersist
        })
        if (res && res.succeeded) {
          if (res.draftId) {
            this.activeDraftId = res.draftId
          }
          this.hasPendingDraftToSubmit = true
          this.lastSavedTime = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        } else {
          this.lastSavedTime = ''
          this.showDetranToast((res && res.message) || 'Não foi possível salvar o rascunho automaticamente.', 'error')
        }
      } catch (err) {
        this.lastSavedTime = ''
        this.showDetranToast('Erro ao salvar rascunho: ' + (err.message || 'Falha na comunicação.'), 'error')
        console.error('Erro ao salvar rascunho transparente:', err)
      } finally {
        this.isSavingDraft = false
      }
    },

    showDetranToast (msg, type = 'success') {
      this.detranToastMessage = msg
      this.detranToastType = type
      this.detranToastVisible = true
      if (this.detranToastTimer) clearTimeout(this.detranToastTimer)
      this.detranToastTimer = setTimeout(() => {
        this.detranToastVisible = false
      }, 3800)
    },

    async onSubmitValidation ({ comment }) {
      if (this.newTagInput && this.newTagInput.trim()) {
        this.addInlineTag()
      }
      const validation = validateSubmissionFields({
        title: this.editableTitle,
        markdown: this.pageRawMarkdown
      })
      if (!validation.valid) {
        this.dialogValidation = false
        this.showDetranToast(validation.message, 'error')
        if (validation.missingTitle) {
          this.$nextTick(() => {
            const input = this.$refs.inlineTitleInput
            if (input && typeof input.focus === 'function') {
              input.focus()
            }
          })
        } else if (validation.missingContent) {
          this.focusEditorBody()
        }
        return
      }
      if (this.metadataSaveTimer) {
        clearTimeout(this.metadataSaveTimer)
        this.metadataSaveTimer = null
      }
      if (this.$refs.transparentEditor && typeof this.$refs.transparentEditor.clearPendingSave === 'function') {
        this.$refs.transparentEditor.clearPendingSave()
      }
      this.isSubmittingValidation = true
      try {
        if (this.transparentChangeCount > 0 || this.pageRawMarkdown || !this.activeDraftId || this.isSavingDraft) {
          const saved = await saveTransparentDraft({
            apollo: this.$apollo,
            mutationSaveDraft: MUTATION_SAVE_DRAFT,
            activeDraftId: this.activeDraftId,
            pageId: this.pageId,
            path: this.path,
            locale: this.locale,
            title: this.editableTitle,
            description: this.editableDescription,
            markdown: this.pageRawMarkdown,
            tags: this.tagsToPersist
          })
          if (saved && !saved.succeeded) {
            this.showDetranToast(saved.message || 'Não foi possível salvar antes de enviar.', 'error')
            return
          }
          if (saved && saved.draftId) {
            this.activeDraftId = saved.draftId
          }
        }
        const result = await submitTransparentValidation({
          apollo: this.$apollo,
          mutationWorkflowSubmit: MUTATION_WORKFLOW_SUBMIT,
          activeDraftId: this.activeDraftId,
          comment
        })
        if (result.succeeded) {
          this.dialogValidation = false
          this.transparentChangeCount = 0
          this.hasPendingDraftToSubmit = false
          this.isAwaitingValidation = true
          this.$root.$emit('workflowRefreshTasks')
          this.fetchWorkflowPendingCount()
          this.showDetranToast('Alterações enviadas para o fluxo de validação! Acompanhe no ícone de Novidades.')
        } else {
          this.showDetranToast('Erro ao enviar para validação: ' + (result.message || 'Erro desconhecido'), 'error')
        }
      } catch (err) {
        this.showDetranToast('Erro na requisição de validação: ' + err.message, 'error')
      } finally {
        this.isSubmittingValidation = false
      }
    },
    /* eslint-enable vue/custom-event-name-casing */

    getReadNotificationsMap () {
      try {
        return JSON.parse(localStorage.getItem(this.readStorageKey) || '{}')
      } catch (e) {
        return {}
      }
    },

    isNotificationRead (task) {
      if (!task || !task.id) return true
      const readMap = this.getReadNotificationsMap()
      const readTimestamp = readMap[task.id]
      if (!readTimestamp) return false
      if (task.updatedAt) {
        return new Date(readTimestamp).getTime() >= new Date(task.updatedAt).getTime()
      }
      return true
    },

    markNotificationRead (task) {
      if (!task || !task.id) return
      const readMap = this.getReadNotificationsMap()
      readMap[task.id] = task.updatedAt || new Date().toISOString()
      try {
        localStorage.setItem(this.readStorageKey, JSON.stringify(readMap))
      } catch (e) {}
      this.updateUnreadCount()
    },

    markAllNotificationsRead () {
      const readMap = this.getReadNotificationsMap()
      const allTasks = this.allNotificationTasks
      for (const t of allTasks) {
        if (t && t.id) {
          readMap[t.id] = t.updatedAt || new Date().toISOString()
        }
      }
      try {
        localStorage.setItem(this.readStorageKey, JSON.stringify(readMap))
      } catch (e) {}
      this.workflowPendingCount = 0
    },

    updateUnreadCount () {
      const unreadPending = (this.workflowPendingTasks || []).filter(t => !this.isNotificationRead(t))
      this.workflowPendingCount = unreadPending.length
    },

    async fetchWorkflowPendingCount () {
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
        const tasks = _.get(result, 'data.workflow.pendingTasks', [])
        const recent = _.get(result, 'data.workflow.drafts', [])
        this.workflowPendingTasks = tasks
        this.workflowRecentTasks = recent
        this.updateUnreadCount()
      } catch (e) {}
    },

    newPage () {
      if (!this.canCreate) return
      const loc = this.locale || (typeof siteConfig !== 'undefined' && siteConfig && siteConfig.lang) || 'pt-br'
      window.location.assign(buildOneClickNewDraftUrl(loc))
    },

    pageNewCreate ({ path, locale }) {
      window.location.assign(`/e/${locale}/${path}`)
    },

    movePage () {
      this.movePageModal = true
    },

    convertPage () {
      this.convertPageModal = true
    },

    printPage () {
      window.print()
    },

    async pageMoveRename ({ path, locale }) {
      this.$store.commit('loadingStart', 'page-move')
      try {
        const resp = await this.$apollo.mutate({
          mutation: movePageMutation,
          variables: {
            id: this.pageId || this.$store.get('page/id'),
            destinationLocale: locale,
            destinationPath: path
          }
        })
        if (_.get(resp, 'data.pages.move.responseResult.succeeded', false)) {
          window.location.replace(`/${locale}/${path}`)
        } else {
          throw new Error(_.get(resp, 'data.pages.move.responseResult.message', this.$t('common:error.unexpected')))
        }
      } catch (err) {
        this.$store.commit('pushGraphError', err)
        this.$store.commit('loadingStop', 'page-move')
      }
    },

    async changeLocale (locale) {
      if (this.$i18n && this.$i18n.i18next) {
        await this.$i18n.i18next.changeLanguage(locale.code)
      }
      window.location.assign(`/${locale.code}/${this.path}`)
    },

    deletePage () {
      this.deletePageModal = true
    },

    viewHistory () {
      window.location.href = `/h/${this.locale}/${this.path}`
    },

    viewSource () {
      window.location.href = `/s/${this.locale}/${this.path}`
    },

    exportPage () {
      window.location.href = `/d/${this.locale}/${this.path}`
    },

    duplicatePage () {
      const pathParts = this.path.split('/')
      this.duplicateOpts = {
        locale: this.locale,
        path: (pathParts.length > 1) ? pathParts.slice(0, -1).join('/') + '/new-page' : 'new-page',
        modal: true
      }
    },

    pageDuplicateHandle ({ locale, path }) {
      window.location.assign(`/e/${locale}/${path}?from=${this.pageId}`)
    },

    // -------------------------------------------------------------------------
    // TOC: observer de scroll para destaque do item ativo e navegação suave
    // -------------------------------------------------------------------------
    cleanAnchor (anchor) {
      if (!anchor) return ''
      return String(anchor).replace(/^#+/, '').trim()
    },

    isTocActive (anchor) {
      if (!this.activeTocAnchor || !anchor) return false
      const clean = this.cleanAnchor(anchor).toLowerCase()
      const active = String(this.activeTocAnchor).toLowerCase()
      if (clean === active) return true
      if (`h-${clean}` === active || clean === `h-${active}`) return true
      try {
        const decoded = decodeURIComponent(clean).toLowerCase()
        if (decoded === active || `h-${decoded}` === active || decoded === `h-${active}`) return true
      } catch (e) {}
      return false
    },

    initTocObserver () {
      if (!this.tocDecoded.length) return

      if (this._tocObserver) {
        this._tocObserver.disconnect()
        this._tocObserver = null
      }

      const scrollContainer = this.$el.querySelector('.detran-content')
      const options = {
        root: scrollContainer || null,
        rootMargin: '-90px 0px -55% 0px',
        threshold: 0
      }
      this._tocObserver = new IntersectionObserver((entries) => {
        if (this.isScrolling) return
        entries.forEach(entry => {
          if (entry.isIntersecting && entry.target.id) {
            this.activeTocAnchor = entry.target.id
          }
        })
      }, options)

      // Observa todos os headings com id no conteúdo
      const content = this.$el.querySelector('.detran-contents')
      if (content) {
        content.querySelectorAll('h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]')
          .forEach(el => this._tocObserver.observe(el))
      }
    },

    findTargetElement (anchor) {
      if (!anchor) return null

      const clean = this.cleanAnchor(anchor)
      if (!clean) return null

      const candidateSet = new Set()
      candidateSet.add(clean)

      try {
        const decoded = decodeURIComponent(clean)
        if (decoded) candidateSet.add(decoded)
      } catch (e) {}

      try {
        const encoded = encodeURIComponent(clean)
        if (encoded) candidateSet.add(encoded)
      } catch (e) {}

      // Add 'h-' prefixed versions (Wiki.js prepends 'h-' when slug starts with a number)
      const currentList = Array.from(candidateSet)
      currentList.forEach(cand => {
        if (/^\d/.test(cand)) {
          candidateSet.add(`h-${cand}`)
        }
        if (cand.startsWith('h-')) {
          candidateSet.add(cand.slice(2))
        }
      })

      // 1. Direct getElementById lookup (fastest and handles special characters natively)
      for (const cand of candidateSet) {
        const el = document.getElementById(cand)
        if (el) return el
      }

      // 2. Search inside page contents (.detran-contents or .detran-content)
      const contentEl = this.$el && (this.$el.querySelector('.detran-contents') || this.$el.querySelector('.detran-content'))
      if (contentEl) {
        // Safe querySelector with CSS.escape
        for (const cand of candidateSet) {
          try {
            if (window.CSS && CSS.escape) {
              const el = contentEl.querySelector(`[id="${CSS.escape(cand)}"], a[name="${CSS.escape(cand)}"]`)
              if (el) return el
            }
          } catch (e) {}
        }

        // 3. Fallback: scan all headings
        const headings = contentEl.querySelectorAll('h1, h2, h3, h4, h5, h6')
        const lowerCandidates = Array.from(candidateSet).map(c => c.toLowerCase())

        // Pass 3a: heading id case-insensitive match
        for (let i = 0; i < headings.length; i++) {
          const h = headings[i]
          const hId = (h.getAttribute('id') || '').toLowerCase()
          if (hId && lowerCandidates.includes(hId)) {
            return h
          }
        }

        // Pass 3b: inner anchor name or href
        for (let i = 0; i < headings.length; i++) {
          const h = headings[i]
          const a = h.querySelector('a[name], a.toc-anchor')
          if (a) {
            const aName = (a.getAttribute('name') || '').toLowerCase()
            const aHref = (a.getAttribute('href') || '').replace(/^#+/, '').toLowerCase()
            if (lowerCandidates.includes(aName) || lowerCandidates.includes(aHref)) {
              return h
            }
          }
        }

        // Pass 3c: text slug match
        for (let i = 0; i < headings.length; i++) {
          const h = headings[i]
          const text = (h.textContent || '').trim().toLowerCase()
          const textSlug = text.replace(/[^\w\s-]/g, '').replace(/\s+/g, '-')
          if (lowerCandidates.includes(textSlug)) {
            return h
          }
        }
      }

      return null
    },

    smoothScrollTo (container, targetY, customDuration = null) {
      if (!container) return

      // Abort any ongoing animation
      if (this._scrollRafId) {
        cancelAnimationFrame(this._scrollRafId)
        this._scrollRafId = null
      }
      if (this._scrollCleanup) {
        this._scrollCleanup()
        this._scrollCleanup = null
      }

      const startY = container.scrollTop
      const distance = targetY - startY

      if (Math.abs(distance) < 2) {
        container.scrollTop = targetY
        return
      }

      // Calculate dynamic duration between 400ms and 750ms based on scroll distance
      const duration = customDuration || Math.min(750, Math.max(400, Math.round(Math.sqrt(Math.abs(distance)) * 22)))

      this.isScrolling = true

      // Temporarily override CSS scroll-behavior to prevent browser native animation clash
      const prevBehavior = container.style.scrollBehavior
      container.style.setProperty('scroll-behavior', 'auto', 'important')

      // Listen for user interrupt (wheel, touchmove) to abort animation gracefully
      const interruptEvents = ['wheel', 'touchmove']
      const onInterrupt = () => {
        if (this._scrollRafId) {
          cancelAnimationFrame(this._scrollRafId)
          this._scrollRafId = null
        }
        cleanup()
        this.isScrolling = false
      }

      const cleanup = () => {
        interruptEvents.forEach(evt => {
          container.removeEventListener(evt, onInterrupt)
        })
        if (prevBehavior) {
          container.style.scrollBehavior = prevBehavior
        } else {
          container.style.removeProperty('scroll-behavior')
        }
        this._scrollCleanup = null
      }

      interruptEvents.forEach(evt => {
        container.addEventListener(evt, onInterrupt, { passive: true })
      })
      this._scrollCleanup = cleanup

      // Cubic ease-in-out curve
      const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

      const startTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()

      const step = (currentTime) => {
        const now = currentTime || ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now())
        const elapsed = now - startTime
        const progress = Math.min(elapsed / duration, 1)
        const ease = easeInOutCubic(progress)

        container.scrollTop = Math.round(startY + distance * ease)

        if (progress < 1) {
          this._scrollRafId = requestAnimationFrame(step)
        } else {
          container.scrollTop = targetY
          this._scrollRafId = null
          cleanup()
          setTimeout(() => {
            this.isScrolling = false
          }, 80)
        }
      }

      this._scrollRafId = requestAnimationFrame(step)
    },

    scrollToAnchor (anchor) {
      if (!anchor) return
      const target = this.findTargetElement(anchor)
      const clean = this.cleanAnchor(anchor)

      if (target) {
        const scrollContainer = this.$el.querySelector('.detran-content')
        if (scrollContainer) {
          const containerRect = scrollContainer.getBoundingClientRect()
          const targetRect = target.getBoundingClientRect()
          const isMobile = window.innerWidth <= 768
          const headerOffset = isMobile ? 76 : 108
          const maxScroll = scrollContainer.scrollHeight - scrollContainer.clientHeight
          const rawTargetTop = (targetRect.top - containerRect.top) + scrollContainer.scrollTop - headerOffset
          const targetTop = Math.max(0, Math.min(rawTargetTop, maxScroll))

          this.activeTocAnchor = target.id || clean
          this.smoothScrollTo(scrollContainer, targetTop)
        } else {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }

        if (history && history.pushState) {
          history.pushState(null, '', `#${clean}`)
        }
      }
    },

    openUserModal () {
      if (this.$refs.sidebar && typeof this.$refs.sidebar.openUserModal === 'function') {
        this.$refs.sidebar.openUserModal()
      }
    },

    goToProfile () {
      window.location.assign('/p')
    },

    goToAdmin () {
      window.location.assign('/a')
    },

    doLogout () {
      if (this.$refs.sidebar && typeof this.$refs.sidebar.doLogout === 'function') {
        this.$refs.sidebar.doLogout()
        return
      }
      window.location.assign('/logout')
    }
  }
}
</script>

<style lang="scss">
@import '../scss/variables';

// =============================================================================
// PAGE — Tema Detran-MG
// Layout principal: sidebar glassmorphism + área de conteúdo branca
// =============================================================================

// Override do v-application para o layout Detran
.detran-app {
  &.v-application {
    background: $detran-900 !important;
    font-family: $font-family-base !important;

    .v-application--wrap {
      min-height: 100vh;
      display: block; // remove o flex padrão do Vuetify
    }
  }
}

// ---------------------------------------------------------------------------
// OVERLAY MOBILE
// ---------------------------------------------------------------------------
.detran-mobile-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.55);
  z-index: 90; // Acima do header (45), abaixo da sidebar (100)
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.detran-fade-enter-active, .detran-fade-leave-active { transition: opacity 0.3s ease; }
.detran-fade-enter, .detran-fade-leave-to { opacity: 0; }

// ---------------------------------------------------------------------------
// LAYOUT RAIZ (flex horizontal)
// ---------------------------------------------------------------------------
.detran-layout {
  display: flex;
  height: 100vh;
  height: 100dvh;
  max-height: 100vh;
  max-height: 100dvh;
  overflow: hidden;
  position: relative;
}

// Blobs decorativos no fundo da sidebar (isolados para manter texto 100% nítido)
.detran-sidebar-blobs {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 320px;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;

  .blob {
    position: absolute;
    border-radius: 50%;
    mix-blend-mode: screen;
    filter: blur(50px);
    will-change: transform, opacity;

    &--top {
      width: 288px;
      height: 288px;
      background: rgba($detran-400, 0.40);
      top: -80px;
      left: -80px;
      opacity: 0.8;
      animation: detranLivingSidebarBlobTop 16s ease-in-out infinite alternate;
    }

    &--mid {
      width: 256px;
      height: 256px;
      background: rgba($detran-300, 0.25);
      top: 50%;
      left: -40px;
      transform: translateY(-50%);
      opacity: 0.6;
      filter: blur(40px);
      animation: detranLivingSidebarBlobMid 22s ease-in-out infinite alternate-reverse;
    }

    &--bottom {
      width: 320px;
      height: 320px;
      background: rgba($detran-500, 0.40);
      bottom: -80px;
      left: -80px;
      opacity: 0.8;
      animation: detranLivingSidebarBlobBottom 19s ease-in-out infinite alternate;
    }
  }
}

// ---------------------------------------------------------------------------
// ÁREA PRINCIPAL
// ---------------------------------------------------------------------------
.detran-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  position: relative;
  min-width: 0; // previne overflow
  height: 100vh;
  background: $color-surface;
  z-index: 20;
  border-top-left-radius: 1.25rem;
  border-bottom-left-radius: 1.25rem;
  box-shadow: -14px 0 36px rgba(0, 0, 0, 0.25), -4px 0 10px rgba(0, 0, 0, 0.12);
  overflow: hidden;

  @include mobile {
    border-top-left-radius: 0 !important;
    border-bottom-left-radius: 0 !important;
    box-shadow: none !important;
  }
}

// ---------------------------------------------------------------------------
// HEADER FLUTUANTE
// ---------------------------------------------------------------------------
.detran-header {
  position: absolute;
  top: 24px;
  left: 0;
  right: 0;
  z-index: 45;
  pointer-events: none;
  padding: 0 2rem;

  @include medium-screens {
    padding: 0 1.25rem;
    top: 16px;
  }

  @include mobile {
    top: 0;
    left: 0;
    right: 0;
    padding: 0.625rem 0.875rem;
    background: rgba(248, 250, 252, 0.94) !important;
    backdrop-filter: blur(16px) !important;
    -webkit-backdrop-filter: blur(16px) !important;
    border-bottom: 1px solid rgba(226, 232, 240, 0.9) !important;
    box-shadow: 0 2px 10px rgba(0, 0, 0, 0.04) !important;
    pointer-events: auto;
  }

  &__inner {
    width: 100%;
    max-width: 1280px;
    margin: 0 auto;
    padding: 0;
    display: flex;
    justify-content: space-between;
    align-items: center;
    pointer-events: auto;

    @include mobile {
      gap: 0.5rem;
    }
  }

  &__hamburger {
    display: none;
    width: 44px;
    height: 44px;
    background: rgba(255, 255, 255, 0.85);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    border-radius: $radius-lg;
    align-items: center;
    justify-content: center;
    box-shadow: $shadow-float;
    flex-shrink: 0;
    transition: $transition-fast;
    border: none;
    cursor: pointer;

    &:hover { background: rgba(255, 255, 255, 0.95); }

    @include mobile {
      display: flex;
      width: 38px;
      height: 38px;
      border-radius: 0.625rem;
      border: 1px solid rgba(226, 232, 240, 0.85);
      background: white;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);

      .v-icon {
        font-size: 20px !important;
        color: $slate-700 !important;
      }
    }
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex-shrink: 0;
    margin-left: 1rem;

    @include medium-screens {
      gap: 0.5rem;
      margin-left: 0.5rem;
    }

    @include mobile {
      gap: 0.375rem;
      margin-left: 0;
    }
  }

  &__login-btn {
    @include glass-panel;
    padding: 0.75rem 1.25rem;
    border-radius: $radius-lg;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: $detran-700;
    box-shadow: $shadow-float;
    transition: $transition-base;
    text-decoration: none !important;

    .v-icon {
      color: $detran-700 !important;
      transition: transform 0.3s ease;
    }

    &:hover {
      background: $detran-700;
      color: white !important;

      .v-icon {
        color: white !important;
        transform: translateX(2px);
      }
    }

    @include mobile {
      padding: 0;
      width: 38px;
      height: 38px;
      justify-content: center;
      border-radius: 0.625rem;
      background: white;
      border: 1px solid rgba(226, 232, 240, 0.85);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);

      span { display: none !important; }
      .v-icon { margin: 0; font-size: 18px !important; }
    }
  }

  &__new-page-btn {
    @include glass-panel;
    padding: 0.75rem 1.25rem;
    border-radius: $radius-lg;
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.875rem;
    font-weight: 700;
    color: $detran-700;
    box-shadow: $shadow-float;
    transition: $transition-base;
    border: none;
    cursor: pointer;

    .v-icon {
      color: $detran-700 !important;
      transition: transform 0.3s ease, color 0.2s ease !important;
    }

    &:hover {
      background: $detran-700 !important;
      color: #ffffff !important;

      .v-icon {
        color: #ffffff !important;
        transform: rotate(90deg) !important;
      }
    }

    @include mobile {
      padding: 0;
      width: 38px;
      height: 38px;
      justify-content: center;
      border-radius: 0.625rem;
      background: white;
      border: 1px solid rgba(226, 232, 240, 0.85);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);

      span { display: none !important; }
      .v-icon {
        margin: 0;
        font-size: 18px !important;
        color: $detran-700 !important;
      }

      &:hover {
        .v-icon {
          color: #ffffff !important;
        }
      }
    }
  }

  &__avatar-btn {
    @include glass-panel;
    width: 42px;
    height: 42px;
    padding: 3px;
    border-radius: $radius-full !important;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-shadow: $shadow-float;
    border: 1px solid rgba(226, 232, 240, 0.9);
    cursor: pointer;
    text-decoration: none !important;
    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);

    &:hover {
      border-color: $detran-400;
      box-shadow: 0 4px 12px rgba(40, 139, 74, 0.18);
      transform: translateY(-1px);
    }

    &.is-login {
      background: rgba(255, 255, 255, 0.95);
    }

    @include mobile {
      width: 36px;
      height: 36px;
      padding: 2px;
    }
  }

  &__user-avatar {
    width: 100%;
    height: 100%;
    border-radius: $radius-full !important;
    object-fit: cover;
    display: block;
    flex-shrink: 0;
  }

  &__user-initials {
    width: 100%;
    height: 100%;
    border-radius: $radius-full !important;
    background: linear-gradient(135deg, $detran-500, $detran-700);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.8125rem;
    font-weight: 700;
    color: white;
    flex-shrink: 0;

    @include mobile {
      font-size: 0.6875rem;
    }
  }
}

.detran-user-dropdown-menu {
  border-radius: 1rem !important;
  box-shadow: 0 18px 40px -10px rgba(15, 23, 42, 0.22), 0 4px 14px rgba(15, 23, 42, 0.08) !important;
  border: 1px solid rgba(226, 232, 240, 0.9);
  overflow: hidden !important;
  margin-top: 8px;
}

.detran-user-dropdown {
  background: #ffffff !important;
  border-radius: 1rem !important;
  overflow: hidden;
  font-family: $font-family-base;

  &__header {
    background: linear-gradient(135deg, $detran-600 0%, $detran-800 100%);
    padding: 1rem 1.125rem;
    display: flex;
    align-items: center;
    gap: 0.875rem;
  }

  &__avatar-wrap {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    border: 2px solid rgba(255, 255, 255, 0.3);
    overflow: hidden;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(255, 255, 255, 0.14);
  }

  &__avatar {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  &__avatar-initials {
    font-size: 1rem;
    font-weight: 700;
    color: #ffffff;
  }

  &__info {
    flex: 1;
    min-width: 0;
  }

  &__name {
    font-size: 0.9375rem;
    font-weight: 700;
    color: #ffffff;
    margin: 0;
    line-height: 1.25;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__email {
    font-size: 0.75rem;
    color: rgba(255, 255, 255, 0.8);
    margin: 0.2rem 0 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__body {
    padding: 0.625rem;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  &__divider {
    border: none;
    border-top: 1px solid #e2e8f0;
    margin: 0.25rem 0.375rem;
  }

  &__item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.625rem 0.75rem;
    border-radius: 0.625rem;
    text-decoration: none !important;
    background: transparent;
    border: 1px solid transparent;
    transition: all 0.18s ease;
    cursor: pointer;
    text-align: left;
    width: 100%;

    &:hover {
      background: #f8fafc;
      border-color: #e2e8f0;
    }

    &--logout:hover {
      background: #fef2f2;
      border-color: #fecaca;
    }
  }

  &__item-icon {
    width: 34px;
    height: 34px;
    border-radius: 0.5rem;
    background: rgba($detran-500, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &--danger {
      background: #fee2e2;
    }
  }

  &__item-text {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  &__item-title {
    font-size: 0.8125rem;
    font-weight: 600;
    color: #1e293b;
    line-height: 1.2;
  }

  &__item-desc {
    font-size: 0.6875rem;
    color: #64748b;
    margin-top: 2px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
}

// ---------------------------------------------------------------------------
// BUSCA (glassmorphism)
// ---------------------------------------------------------------------------
.detran-search {
  @include glass-panel;
  flex: 1;
  max-width: 672px;
  min-width: 0; // Previne overflow em flex layout
  border-radius: 1rem;
  box-shadow: $shadow-float;
  display: flex;
  align-items: center;
  height: 46px;
  box-sizing: border-box;
  padding: 0 1rem;
  transition: max-width 0.3s cubic-bezier(0.4, 0, 0.2, 1),
              padding 0.3s cubic-bezier(0.4, 0, 0.2, 1),
              border-radius 0.3s cubic-bezier(0.4, 0, 0.2, 1),
              background 0.25s ease,
              border-color 0.25s ease,
              box-shadow 0.25s ease;
  border: 1px solid rgba(226, 232, 240, 0.8);
  position: relative;
  z-index: 51;

  &.is-collapsed {
    margin-left: auto;
    flex: 0 0 46px;
    max-width: 46px;
    width: 46px;
    padding: 0;
    justify-content: center;
    cursor: pointer;
    background: rgba(255, 255, 255, 0.95);
    border-radius: 0.75rem;

    .detran-search__icon {
      margin-right: 0 !important;
      color: $slate-600 !important;
      font-size: 20px !important;
    }

    .detran-search__input {
      display: none !important;
    }

    .detran-search__clear-btn {
      display: none !important;
    }

    &:hover {
      background: #ffffff;
      border-color: $detran-400;
      box-shadow: 0 4px 12px rgba(40, 139, 74, 0.15);

      .detran-search__icon {
        color: $detran-700 !important;
        transform: scale(1.1);
      }
    }
  }

  @include mobile {
    height: 38px;
    padding: 0 0.625rem;
    border-radius: 0.625rem;
    background: white;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
    border: 1px solid rgba(226, 232, 240, 0.9);

    &.is-collapsed {
      flex: 0 0 38px;
      max-width: 38px;
      width: 38px;
      height: 38px;
      padding: 0;
    }
  }

  &.is-focused {
    border-color: $detran-500;
    box-shadow: 0 0 0 3px rgba(51, 166, 91, 0.2), $shadow-float;
    background: rgba(255, 255, 255, 0.98);
  }

  &__icon {
    flex-shrink: 0;
    margin-right: 0.75rem;

    @include mobile {
      margin-right: 0.375rem;
      font-size: 16px !important;
    }
  }

  &__input {
    flex: 1;
    min-width: 0;
    width: 100%;
    background: transparent;
    border: none;
    outline: none;
    font-family: $font-family-base;
    font-size: 0.875rem;
    font-weight: 500;
    color: $slate-700;
    text-overflow: ellipsis;

    @include mobile {
      font-size: 0.8125rem;
    }

    &::placeholder {
      color: $slate-400;
      text-overflow: ellipsis;
    }
  }

  &__clear-btn {
    background: transparent;
    border: none;
    outline: none;
    cursor: pointer;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2px;
    margin-left: 6px;
    border-radius: 50%;
    transition: transform 0.2s ease, opacity 0.2s ease;
    opacity: 0.7;

    &:hover {
      opacity: 1;
      transform: scale(1.1);
    }
  }
}

// ---------------------------------------------------------------------------
// CONTEÚDO (área scrollável)
// ---------------------------------------------------------------------------
.detran-content {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column; // Garante contenção no layout flex e rolagem interna
  overflow-y: auto;
  overflow-x: hidden;
  overflow-anchor: none;
  padding-top: $header-height + 24px; // espaço para o header absoluto
  padding-bottom: 2.5rem;
  padding-left: 2rem;
  padding-right: 2rem;
  scroll-behavior: smooth;
  scroll-padding-top: calc(#{$header-height} + 36px);
  -webkit-overflow-scrolling: touch;
  overscroll-behavior-y: contain;

  @include medium-screens {
    padding-left: 1.25rem;
    padding-right: 1.25rem;
  }

  @include mobile {
    padding-top: 66px; // exatamente abaixo do header mobile dockado (56px) + respiro
    padding-bottom: 3.5rem;
    padding-left: 0.75rem;
    padding-right: 0.75rem;
    scroll-padding-top: 72px;
  }

  &__inner {
    width: 100%;
    max-width: 1280px;
    margin: 0 auto;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
    min-height: 100%;
    flex: 1 0 auto;
  }
}

// ---------------------------------------------------------------------------
// CABEÇALHO DA PÁGINA (breadcrumb + título)
// ---------------------------------------------------------------------------
.detran-page-header {
  margin-bottom: 1.5rem;

  &__row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1rem;
    margin-top: 0.5rem;

    @include mobile { flex-direction: column; align-items: flex-start; }
  }
}

.detran-page-header__title-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.detran-notion-mode-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.25rem 0.65rem;
  border-radius: 9999px;
  font-size: 0.6875rem;
  font-weight: 500;
  background-color: rgba(209, 250, 229, 0.85);
  color: #1b6535;
  border: 1px solid #a7f3d0;
  line-height: 1.2;
}

.detran-sync-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.625rem;
  height: 46px;
  box-sizing: border-box;
  padding: 0 0.875rem;
  background-color: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(8px);
  border-radius: $radius-lg;
  border: 1px solid rgba(226, 232, 240, 0.85);
  box-shadow: $shadow-float;
  margin-right: 0.25rem;

  @include medium-screens {
    gap: 0.375rem;
    padding: 0 0.625rem;

    .detran-sync-pill__text {
      max-width: 130px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .detran-sync-pill__btn {
      padding: 0.2rem 0.5rem;
      font-size: 0.7rem;
    }
  }

  @include mobile {
    height: 38px;
    gap: 0.35rem;
    padding: 0 0.5rem;
    border-radius: 0.625rem;

    .detran-sync-pill__text {
      display: none;
    }
  }

  &__dot {
    width: 8px;
    height: 8px;
    border-radius: 9999px;
    flex-shrink: 0;

    &.is-emerald {
      background-color: #10b981;
    }

    &.is-amber {
      background-color: #f59e0b;
    }
  }

  &__text {
    font-size: 0.75rem;
    font-weight: 500;
    color: #475569;
    white-space: nowrap;
  }

  &__btn {
    margin-left: 0.25rem;
    padding: 0.25rem 0.625rem;
    border-radius: 0.5rem;
    border: none;
    background-color: #f59e0b;
    color: #ffffff;
    font-size: 0.75rem;
    font-weight: 600;
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    cursor: pointer;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
    transition: background-color 0.15s ease;
    white-space: nowrap;

    &:hover {
      background-color: #d97706;
    }
  }

  &__counter {
    background-color: rgba(180, 83, 9, 0.6);
    padding: 1px 6px;
    border-radius: 4px;
    font-size: 10px;
    font-weight: 700;
    line-height: 1.3;
  }
}

.detran-toast-feedback {
  position: fixed;
  bottom: 5rem;
  right: 1.5rem;
  z-index: 9999;
  background-color: #0f172a;
  color: #ffffff;
  padding: 0.75rem 1rem;
  border-radius: 0.75rem;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.25);
  border: 1px solid #334155;
  font-size: 0.75rem;
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 0.625rem;
}

.detran-page-title {
  font-size: 1.875rem;
  font-weight: 700;
  color: $slate-800;
  letter-spacing: -0.025em;
  line-height: 1.2;
  margin: 0;

  @include mobile { font-size: 1.5rem; }
}

.detran-inline-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  min-width: 240px;
  max-width: 100%;

  &__icon {
    color: $slate-400 !important;
    flex-shrink: 0;
  }
}

.detran-inline-title-input {
  width: 100%;
  min-width: 220px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  outline: none;
  font-family: $font-family-base;
  font-size: 1.875rem;
  font-weight: 700;
  color: $slate-800;
  letter-spacing: -0.025em;
  line-height: 1.2;
  padding: 2px 4px;
  border-radius: 6px;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  @include mobile { font-size: 1.5rem; }

  &::placeholder {
    color: $slate-400;
    font-weight: 600;
  }

  &:hover {
    background-color: rgba(255, 255, 255, 0.55);
  }

  &:focus {
    background-color: rgba(255, 255, 255, 0.9);
    border-bottom-color: $detran-500;
  }
}

.detran-inline-desc-wrap {
  width: 100%;
  margin-bottom: 2px;
}

.detran-inline-desc-input {
  width: 100%;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  outline: none;
  font-family: $font-family-base;
  font-size: 0.875rem;
  font-weight: 500;
  color: $slate-700;
  padding: 2px 6px;
  margin-left: -6px;
  transition: border-color 0.15s ease, background-color 0.15s ease;

  &::placeholder {
    color: $slate-400;
    font-weight: 400;
  }

  &:hover {
    background-color: $slate-50;
  }

  &:focus {
    background-color: #ffffff;
    border-color: $detran-300;
  }
}

.detran-quick-templates {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.875rem;
  margin-bottom: 1.25rem;
  background: $detran-50;
  border: 1px dashed $detran-200;
  border-radius: $radius-lg;

  &__label {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    font-size: 0.75rem;
    font-weight: 600;
    color: $detran-800;
    white-space: nowrap;
  }

  &__list {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem;
  }
}

.detran-quick-template-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.35rem 0.75rem;
  border-radius: $radius-full;
  border: 1px solid $slate-200;
  background: #ffffff;
  color: $slate-700;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  transition: $transition-fast;

  .v-icon {
    color: $detran-600 !important;
  }

  &:hover {
    border-color: $detran-400;
    background: $detran-100;
    color: $detran-800;
  }
}

.detran-edit-inline-btn {
  display: inline-flex !important;
  align-items: center !important;
  gap: 0.5rem !important;
  padding: 0.5rem 1rem !important;
  background: $detran-600 !important;
  color: white !important;
  border-radius: $radius-md !important;
  font-size: 0.875rem !important;
  font-weight: 500 !important;
  box-shadow: $shadow-soft !important;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1) !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
  border: none !important;

  .v-icon {
    color: white !important;
  }

  &:hover {
    background: $detran-700 !important;
    box-shadow: 0 4px 12px rgba($detran-500, 0.3) !important;
  }
}

// ---------------------------------------------------------------------------
// BREADCRUMB
// ---------------------------------------------------------------------------
.detran-breadcrumb {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: $slate-500;
  flex-wrap: wrap;
  margin-bottom: 0.5rem;

  &__home {
    display: inline-flex;
    align-items: center;
    cursor: pointer;
    text-decoration: none;
    transition: $transition-fast;

    .v-icon {
      transition: color 0.2s ease, transform 0.2s ease;
    }

    &:hover .v-icon {
      color: $detran-600 !important;
      transform: scale(1.18);
    }
  }

  &__sep {
    color: $slate-400;
    font-size: 0.75rem;
    user-select: none;
  }

  &__item {
    font-weight: 500;
    color: $slate-600;
    text-decoration: none;
    cursor: pointer;
    transition: color 0.2s ease;

    &:hover {
      color: $detran-700;
      text-decoration: underline;
    }

    &.is-current {
      font-weight: 600;
      color: $slate-800;
      cursor: pointer;

      &:hover {
        color: $detran-700;
        text-decoration: none;
      }
    }

    &.is-uncreated {
      color: $slate-400;
      cursor: default;
      user-select: text;

      &:hover {
        color: $slate-500;
        text-decoration: none;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// LAYOUT DO CORPO (artigo + TOC)
// ---------------------------------------------------------------------------
.detran-page-body {
  display: flex;
  gap: 2.5rem;
  align-items: flex-start;

  @include screen-compact {
    flex-direction: column;
    gap: 1.5rem;
  }
  @include mobile { flex-direction: column; }
}

// ---------------------------------------------------------------------------
// ARTIGO
// ---------------------------------------------------------------------------
.detran-article {
  flex: 1;
  min-width: 0;
  background: white;
  border-radius: $radius-xl;
  box-shadow: $shadow-soft;
  padding: 2rem 2.5rem 3rem;
  width: 100%;

  @include medium-screens {
    padding: 1.75rem 1.75rem 2.5rem;
  }

  @include mobile { padding: 1.25rem 1rem; }

  &__header {
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 1.25rem;
    margin-bottom: 2rem;
    padding-bottom: 1.5rem;
    border-bottom: 1px solid $slate-100;

    @include mobile-sm {
      flex-direction: column;
      align-items: flex-start;
      gap: 1rem;
    }
  }

  &__meta-left {
    display: flex;
    align-items: center;
    gap: 1rem;
    flex: 1;
    min-width: 0;
  }

  &__icon {
    width: 48px;
    height: 48px;
    background: $detran-50;
    border-radius: $radius-lg;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }

  &__category {
    font-size: 0.875rem;
    font-weight: 500;
    color: $slate-800;
    margin: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem 0.75rem;
    min-width: 0;
  }

  &__meta-item {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    font-size: 0.75rem;
    color: $slate-500;
    white-space: nowrap;
    flex-shrink: 0;
  }

  &__meta-sep {
    color: $slate-300;
    font-size: 0.625rem;
    user-select: none;
  }

  &__tags {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-top: 0.5rem;
  }

  &__actions {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    flex-shrink: 0;
    margin-left: auto;

    @include mobile-sm {
      width: 100%;
      justify-content: flex-start;
      margin-top: 0.25rem;
      margin-left: 0;
    }
  }

  &__footer {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    padding-top: 1.75rem;
    margin-top: 2.5rem;
    border-top: 1px solid $slate-100;
  }
}

// ---------------------------------------------------------------------------
// BOTÃO VOLTAR (Artigo)
// ---------------------------------------------------------------------------
.detran-back-btn {
  display: inline-flex !important;
  align-items: center !important;
  gap: 0.5rem !important;
  padding: 0.45rem 0.95rem !important;
  background: $detran-50 !important;
  color: $detran-700 !important;
  border: 1px solid $detran-200 !important;
  border-radius: $radius-md !important;
  font-size: 0.8125rem !important;
  font-weight: 500 !important;
  line-height: 1.25 !important;
  cursor: pointer !important;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04) !important;
  transition: all 0.22s cubic-bezier(0.4, 0, 0.2, 1) !important;
  white-space: nowrap !important;
  flex-shrink: 0 !important;
  text-decoration: none !important;

  .v-icon {
    color: $detran-600 !important;
    transition: transform 0.22s cubic-bezier(0.4, 0, 0.2, 1) !important;
  }

  &:hover {
    background: $detran-100 !important;
    border-color: $detran-300 !important;
    color: $detran-800 !important;
    box-shadow: 0 3px 8px rgba($detran-500, 0.12) !important;

    .v-icon {
      color: $detran-700 !important;
      transform: translateX(-3px) !important;
    }
  }

  &:active {
    transform: scale(0.98) !important;
  }

  &--icon-only {
    width: 36px !important;
    height: 36px !important;
    padding: 0 !important;
    justify-content: center !important;
    border-radius: $radius-md !important;
  }
}

// ---------------------------------------------------------------------------
// TAG
// ---------------------------------------------------------------------------
.detran-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.125rem 0.5rem;
  background: $detran-50;
  color: $detran-700;
  font-size: 0.625rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-radius: $radius-sm;
  text-decoration: none;
  transition: $transition-fast;
  white-space: nowrap;
  flex-shrink: 0;

  &:hover {
    background: $detran-100;
    color: $detran-800;
    text-decoration: none;
  }

  &--editable {
    gap: 0.25rem;
    border: 1px solid $detran-200;
    padding-right: 0.25rem;
  }

  &__remove {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    border: none;
    background: transparent;
    color: $detran-700;
    cursor: pointer;
    border-radius: 9999px;
    padding: 0;

    &:hover {
      background: $detran-200;
      color: $detran-900;
    }
  }
}

.detran-tag-add {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  border: 1px dashed $slate-300;
  border-radius: $radius-sm;
  padding: 0 0.375rem;
  background: #ffffff;
  height: 22px;

  &__input {
    width: 74px;
    border: none;
    outline: none;
    background: transparent;
    font-size: 0.6875rem;
    font-weight: 500;
    color: $slate-700;

    &::placeholder {
      color: $slate-400;
    }
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    background: transparent;
    padding: 0;
    cursor: pointer;
  }
}

.detran-article__meta-link {
  text-decoration: none;
  color: inherit;
  transition: $transition-fast;

  &:hover {
    color: $detran-600;
    text-decoration: underline;
  }
}

// ---------------------------------------------------------------------------
// COMENTÁRIOS
// ---------------------------------------------------------------------------
.detran-comments {
  margin-top: 2rem;
  background: white;
  border-radius: $radius-xl;
  padding: 2rem;
  box-shadow: $shadow-soft;
}

// ---------------------------------------------------------------------------
// TOC (Índice lateral)
// ---------------------------------------------------------------------------
.detran-toc {
  width: 280px;
  flex-shrink: 0;
  position: sticky;
  top: $header-height + 24px;

  @include screen-compact {
    width: 100%;
    position: static;
    margin-top: 1rem;

    .detran-toc__list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 0.5rem 1rem;
    }
  }

  @include mobile { display: none; } // Oculto no mobile — acesso via heading links

  &__card {
    background: white;
    border-radius: $radius-xl;
    padding: 1.5rem;
    box-shadow: $shadow-soft;
  }

  &__title {
    font-size: 0.6875rem;
    font-weight: 700;
    color: $slate-400;
    text-transform: uppercase;
    letter-spacing: 0.1em;
    margin: 0 0 1rem;
  }

  &__list {
    list-style: none;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }

  &__item {
    // Indentação por nível de heading
    &--h1 { padding-left: 0; }
    &--h2 { padding-left: 0; }
    &--h3 { padding-left: 1rem; }
    &--h4 { padding-left: 1.75rem; }
    &--h5 { padding-left: 2.5rem; }
    &--h6 { padding-left: 3.25rem; }
  }

  &__link {
    display: flex;
    align-items: center;
    font-size: 0.875rem;
    color: $slate-500;
    text-decoration: none;
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);

    &:hover {
      color: $slate-800;
      transform: translateX(4px);
    }

    &.is-active {
      color: $detran-700;
      font-weight: 600;
      transform: translateX(4px);

      .detran-toc__dot {
        background: $detran-500;
        transform: scale(1.3);
        box-shadow: 0 0 8px rgba(51, 166, 91, 0.45);
      }
    }
  }

  &__dot {
    width: 6px;
    height: 6px;
    border-radius: $radius-full;
    background: $slate-300;
    flex-shrink: 0;
    margin-right: 0.5rem;
    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  }
}

// ---------------------------------------------------------------------------
// SPEED DIAL (Menu Flutuante de Ações)
// DOM fiel ao protótipo, sem v-speed-dial do Vuetify
// ---------------------------------------------------------------------------
.detran-speed-dial {
  position: fixed;
  bottom: 2rem; // Espaçamento elegante acima do rodapé fixo
  right: 2rem;
  z-index: 50;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.75rem;

  @include mobile {
    bottom: 1.5rem;
    right: 1rem;
  }

  // Quando hover no container, exibe as ações
  &:hover .detran-speed-dial__actions {
    opacity: 1;
    transform: translateY(0);
    pointer-events: auto;
  }

  &__actions {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
    opacity: 0;
    transform: translateY(16px);
    pointer-events: none;
    transition: opacity 0.3s ease, transform 0.3s ease;
  }

  &__action {
    width: 44px;
    height: 44px;
    border-radius: $radius-full;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
    transition: $transition-fast;
    background: white;
    border: 1px solid $slate-100;

    &:hover {
      transform: scale(1.1);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    }

    &--danger {
      background: #ef4444;
      border-color: transparent;

      &:hover {
        background: #dc2626;
        box-shadow: 0 4px 16px rgba(239, 68, 68, 0.3);
      }
    }
  }

  // Botão principal de edição
  &__main {
    position: relative !important;
    z-index: 10 !important;
    width: 52px !important;
    height: 52px !important;
    background: $detran-500 !important;
    border-radius: $radius-full !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    box-shadow: $shadow-fab !important;
    transition: background-color 0.2s ease, transform 0.2s ease !important;
    flex-shrink: 0 !important;
    border: none !important;
    cursor: pointer !important;

    .v-icon {
      color: white !important;
    }

    &:hover {
      background: $detran-600 !important;
      transform: scale(1.05);

      .detran-speed-dial__tooltip {
        opacity: 1;
      }

      .detran-speed-dial__main-icon {
        transform: rotate(360deg);
      }
    }
  }

  &__main-icon {
    transition: transform 0.4s cubic-bezier(0.25, 0.8, 0.25, 1);
  }

  &__tooltip {
    position: absolute;
    right: 64px;
    background: $slate-600;
    color: white;
    font-size: 0.8125rem;
    font-weight: 500;
    padding: 0.375rem 0.75rem;
    border-radius: $radius-md;
    opacity: 0;
    transition: opacity 0.2s;
    white-space: nowrap;
    pointer-events: none;
    box-shadow: $shadow-soft;
  }
}

// ---------------------------------------------------------------------------
// ALERTA DE PÁGINA NÃO PUBLICADA
// ---------------------------------------------------------------------------
.detran-unpublished-alert {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.875rem 1.25rem;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-left: 4px solid #ef4444;
  border-radius: $radius-lg;
  margin-bottom: 1.5rem;
  font-size: 0.875rem;
  color: #991b1b;
  box-shadow: $shadow-soft;

  &__icon {
    flex-shrink: 0;
  }

  &__text {
    line-height: 1.5;
  }
}

// ---------------------------------------------------------------------------
// BOTÃO DE IDIOMA NO CABEÇALHO
// ---------------------------------------------------------------------------
.detran-header__action-btn {
  @include glass-panel;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  height: 46px;
  min-width: 46px;
  box-sizing: border-box;
  padding: 0 0.75rem;
  border-radius: $radius-lg;
  border: 1px solid rgba(226, 232, 240, 0.85);
  box-shadow: $shadow-float;
  font-size: 0.75rem;
  font-weight: 600;
  color: #475569;
  cursor: pointer;
  transition: all 0.15s ease;

  &:hover {
    background: #ffffff;
    border-color: #cbd5e1;
    color: #1e293b;
  }

  @include mobile {
    height: 38px;
    min-width: 38px;
    padding: 0 0.5rem;
    border-radius: 0.625rem;
    background: white;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
  }
}

// ---------------------------------------------------------------------------
// RESULTADOS DA BUSCA (search-results do Wiki.js com tema Detran)
// ---------------------------------------------------------------------------
.detran-app {
  .search-results {
    top: 0 !important;
    left: 0 !important;
    width: 100vw !important;
    height: 100vh !important;
    padding-top: 104px !important;
    background: rgba(15, 23, 42, 0.88) !important;
    backdrop-filter: blur(16px) !important;
    -webkit-backdrop-filter: blur(16px) !important;
    z-index: 40 !important;
    animation: detranSearchReveal 0.3s cubic-bezier(0.16, 1, 0.3, 1) !important;

    @include mobile {
      padding-top: 64px !important;
    }

    &-container {
      max-width: 820px !important;
      margin: 0 auto !important;
      padding: 0 1rem !important;
    }

    &-help {
      padding: 40px 0 !important;
      color: #94a3b8 !important;
      font-weight: 500 !important;

      img {
        opacity: 0.7;
        width: 88px !important;
      }
    }

    &-items {
      border-radius: 1rem !important;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.35) !important;
      background: rgba(30, 41, 59, 0.95) !important;
      border: 1px solid rgba(255, 255, 255, 0.08) !important;
      backdrop-filter: blur(12px) !important;

      .v-list-item {
        color: #f8fafc !important;
        border-left: 3px solid transparent;
        transition: all 0.2s ease !important;

        .v-list-item__title {
          color: #ffffff !important;
          font-weight: 600 !important;
        }

        .v-list-item__subtitle {
          color: #94a3b8 !important;
        }

        &.highlighted, &:hover {
          background: rgba(40, 139, 74, 0.22) !important;
          border-left: 3px solid #288b4a !important;
        }
      }

      .v-divider {
        border-color: rgba(255, 255, 255, 0.06) !important;
      }
    }

    &-suggestions {
      border-radius: 1rem !important;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.35) !important;
      background: rgba(30, 41, 59, 0.95) !important;
      border: 1px solid rgba(255, 255, 255, 0.08) !important;
      backdrop-filter: blur(12px) !important;

      .v-list-item {
        color: #f8fafc !important;
        border-left: 3px solid transparent;
        transition: all 0.2s ease !important;

        .v-list-item__title {
          color: #e2e8f0 !important;
          font-weight: 500 !important;
        }

        .v-icon {
          color: #288b4a !important;
        }

        &.highlighted, &:hover {
          background: rgba(40, 139, 74, 0.25) !important;
          border-left: 3px solid #288b4a !important;
        }
      }

      .v-divider {
        border-color: rgba(255, 255, 255, 0.06) !important;
      }
    }
  }
}

@keyframes detranSearchReveal {
  from {
    opacity: 0;
    backdrop-filter: blur(0px);
  }
  to {
    opacity: 1;
    backdrop-filter: blur(16px);
  }
}

// ---------------------------------------------------------------------------
// AJUSTES DE IMPRESSÃO (@media print)
// ---------------------------------------------------------------------------
@media print {
  .detran-sidebar,
  .detran-header,
  .detran-speed-dial,
  .detran-toc,
  .detran-edit-inline-btn,
  .detran-back-btn,
  .detran-mobile-overlay,
  .detran-sidebar-blobs,
  .detran-footer {
    display: none !important;
  }

  .detran-layout {
    display: block !important;
    height: auto !important;
    overflow: visible !important;
  }

  .detran-main {
    padding: 0 !important;
  }

  .detran-content {
    overflow: visible !important;
  }

  .detran-article {
    box-shadow: none !important;
    border: none !important;
    padding: 0 !important;
  }
}
</style>
