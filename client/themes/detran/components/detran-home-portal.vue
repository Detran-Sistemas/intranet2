<template lang="pug">
  .detran-portal
    //- ====================================================================
    //- BLOCO FIXO NO TOPO — BANNER COMPACTO DE BOAS-VINDAS
    //- ====================================================================
    section.detran-portal-hero.anim-hidden.anim-fade-in-up.stagger-2(aria-label='Boas-vindas e acesso rápido')
      .detran-portal-hero__bg-orb.detran-portal-hero__bg-orb--1(aria-hidden='true')
      .detran-portal-hero__bg-orb.detran-portal-hero__bg-orb--2(aria-hidden='true')

      .detran-portal-hero__top
        .detran-portal-hero__intro
          .detran-portal-hero__greeting-row
            h1.detran-portal-hero__title {{ greetingText }}, {{ displayName }}
            span.detran-portal-hero__job-pill(v-if='userJobTitle')
              v-icon(size='13' color='#a7f3d0') mdi-badge-account-outline
              span {{ userJobTitle }}

        .detran-portal-hero__status-pills
          span.detran-portal-hero__pill.detran-portal-hero__pill--date
            v-icon(size='13' color='#a7f3d0') mdi-calendar-today
            span {{ formattedTodayDate }}
          button.detran-portal-hero__pill.detran-portal-hero__pill--ack(
            v-if='isAuthenticated'
            type='button'
            :class='{ "is-pending": pendingAckCount > 0, "is-clear": pendingAckCount === 0 }'
            @click='openPendingAnnouncements'
          )
            v-icon(size='13' :color='pendingAckCount > 0 ? "#fef2f2" : "#a7f3d0"')
              | {{ pendingAckCount > 0 ? 'mdi-bell-alert-outline' : 'mdi-check-circle-outline' }}
            span(v-if='pendingAckCount > 0')
              | {{ pendingAckCount }} {{ pendingAckCount === 1 ? 'comunicado exige ciência' : 'comunicados exigem ciência' }}
            span(v-else) ✓ Tudo lido
          a.detran-portal-hero__pill.detran-portal-hero__pill--guest(
            v-else
            href='/login'
          )
            v-icon(size='13' color='#a7f3d0') mdi-login
            span Entrar

      .detran-portal-hero__actions-bar
        .detran-portal-hero__shortcuts
          a.detran-portal-hero__shortcut(href='/comunicados')
            v-icon(size='15' color='#ffffff') mdi-bullhorn-outline
            span Comunicados
            span.detran-portal-hero__shortcut-badge(v-if='isAuthenticated && pendingAckCount > 0') {{ pendingAckCount }}
          a.detran-portal-hero__shortcut(
            href='#portal-sistemas'
            @click.prevent='scrollToSection("portal-sistemas")'
          )
            v-icon(size='15' color='#ffffff') mdi-apps
            span Sistemas Corporativos
          a.detran-portal-hero__shortcut.detran-portal-hero__shortcut--primary(
            v-if='canCreate'
            :href='newDraftUrl'
          )
            v-icon(size='15' color='#144835') mdi-plus-circle-outline
            span Novo Documento

        button.detran-portal-hero__organize-btn(
          v-if='canManageSystem'
          type='button'
          :class='{ "is-active": isEditingLayout }'
          @click='isEditingLayout ? cancelLayoutEdit() : startLayoutEdit()'
        )
          v-icon(size='15' :color='isEditingLayout ? "#144835" : "#ffffff"')
            | {{ isEditingLayout ? 'mdi-close' : 'mdi-view-dashboard-edit-outline' }}
          span {{ isEditingLayout ? 'Sair da Organização' : 'Organizar Home' }}

    //- ====================================================================
    //- BARRA DE ORGANIZAÇÃO E REDIMENSIONAMENTO DA HOME (ADMINISTRADORES)
    //- ====================================================================
    .detran-layout-editor-bar(v-if='canManageSystem && isEditingLayout' role='region' aria-label='Modo organização e redimensionamento da Home')
      .detran-layout-editor-bar__info
        v-icon(size='20' color='#206e3b') mdi-view-dashboard-edit-outline
        div
          strong Organizar &amp; Redimensionar Cards
          span  — Arraste para reordenar, ajuste a largura (1/3, 1/2, 2/3, 100%) e altura (P, M, G) ou puxe a borda direita.
      .detran-layout-editor-bar__right
        .detran-layout-editor-bar__preview(role='group' aria-label='Pré-visualização responsiva')
          button.detran-layout-editor-bar__vp-btn(
            type='button'
            :class='{ "is-active": previewViewport === "desktop" }'
            title='Visualização Desktop (12 colunas)'
            @click='previewViewport = "desktop"'
          )
            v-icon(size='15') mdi-monitor
            span Desktop
          button.detran-layout-editor-bar__vp-btn(
            type='button'
            :class='{ "is-active": previewViewport === "tablet" }'
            title='Pré-visualização Tablet (grade adaptativa)'
            @click='previewViewport = "tablet"'
          )
            v-icon(size='15') mdi-tablet
            span Tablet
          button.detran-layout-editor-bar__vp-btn(
            type='button'
            :class='{ "is-active": previewViewport === "mobile" }'
            title='Pré-visualização Mobile (1 coluna 100%)'
            @click='previewViewport = "mobile"'
          )
            v-icon(size='15') mdi-cellphone
            span Mobile
        .detran-layout-editor-bar__actions
          button.detran-layout-editor-bar__btn.is-ghost(
            type='button'
            :disabled='savingLayout'
            @click='resetDefaultLayout'
          )
            v-icon(size='15' color='#334155') mdi-restore
            span Restaurar Padrão
          button.detran-layout-editor-bar__btn.is-ghost(
            type='button'
            :disabled='savingLayout'
            @click='cancelLayoutEdit'
          )
            span Cancelar
          button.detran-layout-editor-bar__btn.is-primary(
            type='button'
            :disabled='savingLayout'
            @click='saveHomeLayout'
          )
            v-icon(size='15' color='#ffffff') mdi-content-save-outline
            span {{ savingLayout ? 'Salvando...' : 'Salvar Layout' }}

    .detran-layout-feedback(
      v-if='layoutFeedback.text'
      :class='layoutFeedback.type === "error" ? "is-error" : "is-success"'
      role='status'
    )
      v-icon(size='16' :color='layoutFeedback.type === "error" ? "#dc2626" : "#15803d"')
        | {{ layoutFeedback.type === 'error' ? 'mdi-alert-circle-outline' : 'mdi-check-circle-outline' }}
      span {{ layoutFeedback.text }}

    //- ====================================================================
    //- BLOCOS REORDENÁVEIS E REDIMENSIONÁVEIS PELO ADMINISTRADOR
    //- ====================================================================
    .detran-portal-blocks(
      ref='portalBlocksGrid'
      :class='{ "is-editing-grid": isEditingLayout, "is-preview-tablet": isEditingLayout && previewViewport === "tablet", "is-preview-mobile": isEditingLayout && previewViewport === "mobile" }'
    )
      template(v-for='(blockKey, blockIdx) in activeLayoutList')
        .detran-portal-slot(
          v-if='shouldRenderBlock(blockKey)'
          :key='blockKey'
          :draggable='isEditingLayout && !resizingBlockKey'
          :class='slotClasses(blockKey, blockIdx)'
          @dragstart='onBlockDragStart(blockIdx, $event)'
          @dragover.prevent='onBlockDragOver(blockIdx)'
          @dragleave='onBlockDragLeave(blockIdx)'
          @drop.prevent='onBlockDrop(blockIdx)'
          @dragend='onBlockDragEnd'
        )
          .detran-portal-slot__drag-bar(v-if='isEditingLayout')
            .detran-portal-slot__drag-left
              v-icon(size='18' color='#206e3b') mdi-drag-horizontal-variant
              span.detran-portal-slot__pos {{ blockIdx + 1 }}
              v-icon(size='16' color='#206e3b') {{ blockMeta(blockKey).icon }}
              span.detran-portal-slot__name {{ blockMeta(blockKey).label }}
              span.detran-portal-slot__resp-tag(v-if='resizingBlockKey === blockKey')
                | {{ responsiveSpanSummary(blockKey) }}
            .detran-portal-slot__drag-right
              .detran-portal-slot__size-group(role='group' :aria-label='`Largura do card ${blockMeta(blockKey).label}`')
                v-icon.detran-portal-slot__size-icon(size='14' color='#64748b' title='Largura responsiva do card') mdi-arrow-left-right
                button.detran-portal-slot__size-btn(
                  v-for='opt in spanOptions'
                  :key='`span-${blockKey}-${opt.value}`'
                  type='button'
                  :class='{ "is-active": blockSize(blockKey).span === opt.value }'
                  :title='opt.description'
                  :aria-pressed='blockSize(blockKey).span === opt.value ? "true" : "false"'
                  @click.stop='setBlockSpan(blockKey, opt.value)'
                ) {{ opt.label }}
              .detran-portal-slot__size-group(role='group' :aria-label='`Altura do card ${blockMeta(blockKey).label}`')
                v-icon.detran-portal-slot__size-icon(size='14' color='#64748b' title='Altura / densidade do card') mdi-arrow-up-down
                button.detran-portal-slot__size-btn(
                  v-for='opt in heightOptions'
                  :key='`height-${blockKey}-${opt.value}`'
                  type='button'
                  :class='{ "is-active": blockSize(blockKey).height === opt.value }'
                  :title='`Densidade ${opt.label}`'
                  :aria-pressed='blockSize(blockKey).height === opt.value ? "true" : "false"'
                  @click.stop='setBlockHeight(blockKey, opt.value)'
                ) {{ opt.shortLabel }}
              .detran-portal-slot__order-group
                button.detran-portal-slot__move-btn(
                  type='button'
                  title='Mover bloco para cima'
                  aria-label='Mover bloco para cima'
                  :disabled='blockIdx === 0'
                  @click.stop='moveBlock(blockIdx, blockIdx - 1)'
                )
                  v-icon(size='17') mdi-arrow-up
                button.detran-portal-slot__move-btn(
                  type='button'
                  title='Mover bloco para baixo'
                  aria-label='Mover bloco para baixo'
                  :disabled='blockIdx === activeLayoutList.length - 1'
                  @click.stop='moveBlock(blockIdx, blockIdx + 1)'
                )
                  v-icon(size='17') mdi-arrow-down

          .detran-portal-slot__resize-handle(
            v-if='isEditingLayout && previewViewport === "desktop"'
            draggable='false'
            role='separator'
            aria-orientation='vertical'
            :aria-label='`Arraste para redimensionar ${blockMeta(blockKey).label}`'
            :title='`Arraste para ajustar largura (${responsiveSpanSummary(blockKey)})`'
            @mousedown.stop.prevent='startCardResize(blockKey, $event)'
          )
            span.detran-portal-slot__resize-grip

          //- ==============================================================
          //- BLOCO A — SLIDE / CARROSSEL DE COMUNICADOS EM DESTAQUE
          //- ==============================================================
          template(v-if='blockKey === "featured_slide"')
            section.detran-featured-carousel(
              v-if='isAuthenticated && featuredSlides.length > 0'
              aria-label='Comunicados em Destaque'
              aria-roledescription='carrossel'
              tabindex='0'
              @mouseenter='onCarouselHover(true)'
              @mouseleave='onCarouselHover(false)'
              @focusin='onCarouselHover(true)'
              @focusout='onCarouselHover(false)'
              @keydown.left.prevent='prevSlide'
              @keydown.right.prevent='nextSlide'
              @touchstart.passive='onCarouselTouchStart'
              @touchend.passive='onCarouselTouchEnd'
            )
              .detran-featured-carousel__head
                .detran-featured-carousel__head-left
                  .detran-featured-carousel__icon(aria-hidden='true')
                    v-icon(size='19' color='#d97706') mdi-star-four-points
                  div
                    span.detran-portal-kicker
                      | {{ hasExplicitFeatured ? 'Em Destaque na Intranet' : 'Comunicação Interna' }}
                    h2.detran-featured-carousel__heading Comunicados em Destaque
                  span.detran-featured-carousel__counter(v-if='featuredSlides.length > 1')
                    | {{ activeSlideIndex + 1 }} / {{ featuredSlides.length }}

                .detran-featured-carousel__controls
                  button.detran-featured-carousel__new-btn(
                    v-if='canPublishAnnouncements'
                    type='button'
                    @click='openNewAnnouncement'
                  )
                    v-icon(size='15' color='#206e3b') mdi-plus
                    span Novo Comunicado
                  template(v-if='featuredSlides.length > 1')
                    button.detran-featured-carousel__ctrl-btn(
                      type='button'
                      :title='carouselUserPaused ? "Retomar rotação automática" : "Pausar rotação automática"'
                      :aria-label='carouselUserPaused ? "Retomar rotação automática" : "Pausar rotação automática"'
                      @click='toggleCarouselPause'
                    )
                      v-icon(size='16' color='#334155') {{ carouselUserPaused ? 'mdi-play' : 'mdi-pause' }}
                    button.detran-featured-carousel__ctrl-btn(
                      type='button'
                      title='Slide anterior'
                      aria-label='Slide anterior'
                      @click='prevSlide'
                    )
                      v-icon(size='18' color='#334155') mdi-chevron-left
                    button.detran-featured-carousel__ctrl-btn(
                      type='button'
                      title='Próximo slide'
                      aria-label='Próximo slide'
                      @click='nextSlide'
                    )
                      v-icon(size='18' color='#334155') mdi-chevron-right
                  a.detran-featured-carousel__all-link(href='/comunicados')
                    span Ver todos
                    v-icon(size='14' color='#206e3b') mdi-arrow-right

              .detran-featured-carousel__viewport(v-if='activeSlide')
                transition(name='detran-slide-fade' mode='out-in')
                  article.detran-featured-slide(
                    :key='activeSlide.id'
                    :class='{ "is-critical": activeSlide.category === "urgent_max", "has-media": Boolean(activeSlideCoverImage) }'
                  )
                    .detran-featured-slide__accent-bar(
                      :style='{ backgroundColor: activeSlide.category === "urgent_max" ? "#dc2626" : "#288b4a" }'
                      aria-hidden='true'
                    )

                    .detran-featured-slide__content
                      .detran-featured-slide__meta
                        span.detran-featured-slide__star-pill(v-if='activeSlide.isFeatured')
                          v-icon(size='12' color='#d97706') mdi-star
                          span Destaque
                        span.detran-portal-ann-item__cat(:class='{ "is-critical": activeSlide.category === "urgent_max" }')
                          v-icon(size='12' :color='activeSlide.category === "urgent_max" ? "#ffffff" : "#206e3b"') {{ categoryMeta(activeSlide.category).icon }}
                          span {{ categoryMeta(activeSlide.category).label }}
                        span.detran-featured-slide__poll-pill(v-if='activeSlide.poll')
                          v-icon(size='12' color='#2563eb') mdi-poll
                          span Enquete ativa
                        span.detran-featured-slide__sender(v-if='activeSlide.senderLabel')
                          | {{ activeSlide.senderLabel }}
                          template(v-if='activeSlide.senderRole')  • {{ activeSlide.senderRole }}
                        span.detran-featured-slide__time {{ formatTime(activeSlide.updatedAt || activeSlide.createdAt) }}

                      h3.detran-featured-slide__title
                        a(:href='`/comunicados#comunicado-${activeSlide.id}`') {{ activeSlide.title }}

                      p.detran-featured-slide__excerpt(v-if='activeSlideExcerpt') {{ activeSlideExcerpt }}

                      .detran-featured-slide__actions
                        button.detran-portal-ack-btn(
                          v-if='activeSlide.requireAck'
                          type='button'
                          :class='{ "is-acked": activeSlide.acknowledged, "is-critical": activeSlide.category === "urgent_max" && !activeSlide.acknowledged }'
                          :disabled='activeSlide.acknowledged || ackingId === activeSlide.id'
                          @click='acknowledgeAnnouncement(activeSlide)'
                        )
                          v-icon(size='14' :color='activeSlide.acknowledged ? "#206e3b" : "#ffffff"')
                            | {{ activeSlide.acknowledged ? 'mdi-check-bold' : 'mdi-check' }}
                          span
                            | {{ activeSlide.acknowledged ? ('Ciente (' + (activeSlide.ackCount || 1) + ')') : (ackingId === activeSlide.id ? 'Registrando...' : 'Confirmar Ciência') }}

                        a.detran-featured-slide__cta(:href='`/comunicados#comunicado-${activeSlide.id}`')
                          span Ler comunicado completo
                          v-icon(size='15' color='#ffffff') mdi-arrow-right

                        button.detran-featured-slide__quick-btn(
                          type='button'
                          @click='openAnnouncementsModal("all")'
                        )
                          v-icon(size='15' color='#206e3b') mdi-window-maximize
                          span Leitura rápida

                    .detran-featured-slide__media(v-if='activeSlideCoverImage')
                      button.detran-featured-slide__media-btn(
                        type='button'
                        title='Clique para ampliar a imagem'
                        aria-label='Ampliar imagem do comunicado em destaque'
                        @click='openSlideLightbox(activeSlideCoverImage, activeSlide.title)'
                      )
                        img.detran-featured-slide__img(
                          :src='activeSlideCoverImage.url'
                          :alt='activeSlideCoverImage.caption || activeSlide.title'
                          loading='lazy'
                        )
                        span.detran-featured-slide__zoom-chip
                          v-icon(size='14' color='#ffffff') mdi-magnify-plus-outline
                          span Ampliar
                      span.detran-featured-slide__caption(v-if='activeSlideCoverImage.caption')
                        | {{ activeSlideCoverImage.caption }}

                    .detran-featured-slide__visual-side(v-else aria-hidden='true')
                      .detran-featured-slide__emblem
                        v-icon(size='42' :color='activeSlide.category === "urgent_max" ? "#dc2626" : "#206e3b"') {{ categoryMeta(activeSlide.category).icon }}
                      .detran-featured-slide__side-label {{ categoryMeta(activeSlide.category).shortLabel || categoryMeta(activeSlide.category).label }}

              .detran-featured-carousel__dots(v-if='featuredSlides.length > 1' role='tablist' aria-label='Selecionar comunicado em destaque')
                button.detran-featured-carousel__dot(
                  v-for='(slide, idx) in featuredSlides'
                  :key='"dot-" + slide.id'
                  type='button'
                  role='tab'
                  :aria-selected='idx === activeSlideIndex ? "true" : "false"'
                  :aria-label='`Ir para destaque ${idx + 1}: ${slide.title}`'
                  :title='slide.title'
                  :class='{ "is-active": idx === activeSlideIndex }'
                  @click='goToSlide(idx)'
                )
                  span.detran-featured-carousel__dot-bar

            .detran-portal-placeholder(v-else-if='isEditingLayout')
              v-icon(size='22' color='#d97706') mdi-star-four-points
              span Slide de Comunicados em Destaque (exibe comunicados ativos destacados).

          //- ==============================================================
          //- BLOCO C — HUB DE APLICATIVOS (QUADRO EXPANSÍVEL EM DESTAQUE)
          //- ==============================================================
          template(v-else-if='blockKey === "apps_hub"')
            section#portal-sistemas.detran-apps-hub(
              aria-label='Hub de Aplicativos e Sistemas Corporativos'
              :class='{ "is-expanded": appsHubExpanded }'
            )
              .detran-apps-hub__header(
                role='button'
                tabindex='0'
                :aria-expanded='appsHubExpanded ? "true" : "false"'
                aria-controls='portal-apps-hub-body'
                @click='toggleAppsHub'
                @keydown.enter.prevent='toggleAppsHub'
                @keydown.space.prevent='toggleAppsHub'
              )
                .detran-apps-hub__head-left
                  .detran-apps-hub__icon(aria-hidden='true')
                    v-icon(size='22' color='#ffffff') mdi-apps
                  .detran-apps-hub__titles
                    .detran-apps-hub__eyebrow-row
                      span.detran-apps-hub__kicker Hub de Aplicativos • Ferramentas Integradas
                      span.detran-apps-hub__count-pill(v-if='isAuthenticated && visibleApps.length > 0')
                        | {{ visibleApps.length }} {{ visibleApps.length === 1 ? 'sistema' : 'sistemas' }}
                    h2.detran-apps-hub__title Aplicações &amp; Sistemas Corporativos
                    p.detran-apps-hub__subtitle
                      | Acesso rápido e centralizado aos sistemas com login único (SSO) e links corporativos autorizados ao seu perfil.

                .detran-apps-hub__head-right
                  a.detran-apps-hub__admin-link(
                    v-if='canManageSystem'
                    href='/a/apps'
                    @click.stop
                  )
                    v-icon(size='14' color='#206e3b') mdi-cog-outline
                    span Gerenciar
                  a.detran-apps-hub__all-link(
                    href='/apps'
                    @click.stop
                  )
                    span Página completa
                    v-icon(size='14' color='#206e3b') mdi-open-in-new
                  button.detran-apps-hub__toggle-btn(
                    type='button'
                    :aria-expanded='appsHubExpanded ? "true" : "false"'
                    aria-controls='portal-apps-hub-body'
                    @click.stop='toggleAppsHub'
                  )
                    span {{ appsHubExpanded ? 'Recolher Hub' : 'Expandir Hub' }}
                    v-icon.detran-apps-hub__chevron(size='18' :class='{ "is-rotated": appsHubExpanded }') mdi-chevron-down

              .detran-apps-hub__collapsed-strip(v-if='!appsHubExpanded && isAuthenticated && visibleApps.length > 0')
                template(v-for='app in visibleApps.slice(0, 6)')
                  span.detran-apps-hub__quick-chip.is-coming-soon(
                    v-if='app.isComingSoon'
                    :key='"chip-" + (app.id || app.slug)'
                    aria-disabled='true'
                    title='Aplicação em desenvolvimento — disponível em breve'
                    @click='onComingSoonAppClick(app, "home_hub_chip")'
                  )
                    v-icon(size='15' color='#b45309') mdi-lock-clock
                    span {{ app.nome }}
                    span.detran-apps-hub__chip-soon Em breve
                  a.detran-apps-hub__quick-chip(
                    v-else
                    :key='"chip-" + (app.id || app.slug)'
                    :href='resolveAppHref(app)'
                    :target='app.openInNewTab ? "_blank" : undefined'
                    :rel='app.openInNewTab ? "noopener noreferrer" : undefined'
                    @click='onAppCardClick(app, "home_hub_chip")'
                  )
                    v-icon(size='15' :color='app.authType === "direct" ? "#2563eb" : "#206e3b"') {{ app.icone || 'mdi-application' }}
                    span {{ app.nome }}
                    v-icon(v-if='app.openInNewTab' size='12' color='#64748b') mdi-open-in-new
                button.detran-apps-hub__more-chip(
                  v-if='visibleApps.length > 6'
                  type='button'
                  @click='expandAppsHub'
                )
                  | +{{ visibleApps.length - 6 }} mais

              v-expand-transition
                #portal-apps-hub-body.detran-apps-hub__body(v-show='appsHubExpanded')
                  .detran-portal-loading(v-if='appsLoading')
                    v-progress-linear(indeterminate color='#288b4a' height='3' rounded)

                  .detran-portal-empty.detran-portal-empty--compact(v-else-if='!isAuthenticated')
                    v-icon(size='28' color='#64748b') mdi-key-outline
                    h3.detran-portal-empty__title Sistemas corporativos protegidos
                    p.detran-portal-empty__desc Faça login com sua conta institucional para visualizar e acessar as aplicações autorizadas ao seu perfil.
                    a.detran-portal-cta-btn.mt-3(href='/login')
                      span Fazer login
                      v-icon(size='14' color='#ffffff') mdi-login

                  .detran-portal-empty.detran-portal-empty--compact(v-else-if='visibleApps.length === 0')
                    v-icon(size='28' color='#64748b') mdi-application-outline
                    h3.detran-portal-empty__title Nenhuma aplicação ativa disponível
                    p.detran-portal-empty__desc Não há sistemas configurados para o seu grupo de acesso no momento.

                  template(v-else)
                    .detran-apps-hub__toolbar(v-if='visibleApps.length > 1')
                      .detran-apps-hub__filters(role='tablist' aria-label='Filtrar aplicativos por tipo de acesso')
                        button.detran-apps-hub__filter-pill(
                          type='button'
                          role='tab'
                          :aria-selected='appsHubAuthFilter === "all" ? "true" : "false"'
                          :class='{ "is-active": appsHubAuthFilter === "all" }'
                          @click='appsHubAuthFilter = "all"'
                        )
                          span Todos
                          span.detran-apps-hub__filter-num {{ visibleApps.length }}
                        button.detran-apps-hub__filter-pill(
                          v-if='ssoAppsCount > 0'
                          type='button'
                          role='tab'
                          :aria-selected='appsHubAuthFilter === "sso" ? "true" : "false"'
                          :class='{ "is-active": appsHubAuthFilter === "sso" }'
                          @click='appsHubAuthFilter = "sso"'
                        )
                          v-icon(size='13' color='#206e3b') mdi-shield-check-outline
                          span SSO Integrado
                          span.detran-apps-hub__filter-num {{ ssoAppsCount }}
                        button.detran-apps-hub__filter-pill(
                          v-if='directAppsCount > 0'
                          type='button'
                          role='tab'
                          :aria-selected='appsHubAuthFilter === "direct" ? "true" : "false"'
                          :class='{ "is-active": appsHubAuthFilter === "direct" }'
                          @click='appsHubAuthFilter = "direct"'
                        )
                          v-icon(size='13' color='#2563eb') mdi-link-variant
                          span Acesso Direto
                          span.detran-apps-hub__filter-num {{ directAppsCount }}
                        button.detran-apps-hub__filter-pill(
                          v-if='comingSoonAppsCount > 0'
                          type='button'
                          role='tab'
                          :aria-selected='appsHubAuthFilter === "coming_soon" ? "true" : "false"'
                          :class='{ "is-active": appsHubAuthFilter === "coming_soon" }'
                          @click='appsHubAuthFilter = "coming_soon"'
                        )
                          v-icon(size='13' color='#d97706') mdi-clock-outline
                          span Em breve
                          span.detran-apps-hub__filter-num {{ comingSoonAppsCount }}

                      .detran-apps-hub__search-wrap
                        v-icon(size='16' color='#64748b') mdi-magnify
                        input.detran-apps-hub__search-input(
                          v-model='appsHubQuery'
                          type='search'
                          placeholder='Filtrar aplicativo...'
                          aria-label='Filtrar aplicativos do hub'
                        )
                        button.detran-apps-hub__search-clear(
                          v-if='appsHubQuery'
                          type='button'
                          aria-label='Limpar filtro'
                          @click='appsHubQuery = ""'
                        )
                          v-icon(size='14' color='#64748b') mdi-close

                    .detran-portal-empty.detran-portal-empty--compact(v-if='filteredHubApps.length === 0')
                      v-icon(size='26' color='#64748b') mdi-magnify-close
                      h3.detran-portal-empty__title Nenhum aplicativo encontrado para o filtro
                      p.detran-portal-empty__desc Tente limpar a busca ou alternar para "Todos".

                    .detran-apps-hub__grid(v-else)
                      template(v-for='app in filteredHubApps')
                        .detran-apps-hub__card.is-coming-soon(
                          v-if='app.isComingSoon'
                          :key='app.id || app.slug'
                          aria-disabled='true'
                          title='Aplicativo em desenvolvimento — disponível em breve'
                          @click='onComingSoonAppClick(app, "home_hub_grid")'
                        )
                          .detran-apps-hub__card-top
                            .detran-apps-hub__card-icon.is-coming-soon
                              v-icon(size='22' color='#d97706') {{ app.icone || 'mdi-application' }}
                            span.detran-portal-app-item__badge.is-coming-soon
                              v-icon(size='12' color='#b45309') mdi-clock-outline
                              span Em breve
                          .detran-apps-hub__card-body
                            h3.detran-apps-hub__card-name {{ app.nome }}
                            p.detran-apps-hub__card-desc(v-if='app.descricao') {{ app.descricao }}
                          .detran-apps-hub__card-foot.is-locked
                            span Em desenvolvimento • Bloqueado
                            v-icon(size='15' color='#94a3b8') mdi-lock-outline
                        a.detran-apps-hub__card(
                          v-else
                          :key='app.id || app.slug'
                          :href='resolveAppHref(app)'
                          :target='app.openInNewTab ? "_blank" : undefined'
                          :rel='app.openInNewTab ? "noopener noreferrer" : undefined'
                          @click='onAppCardClick(app, "home_hub_grid")'
                        )
                          .detran-apps-hub__card-top
                            .detran-apps-hub__card-icon(:class='{ "is-direct": app.authType === "direct" }')
                              v-icon(size='22' :color='app.authType === "direct" ? "#2563eb" : "#206e3b"') {{ app.icone || 'mdi-application' }}
                            span.detran-portal-app-item__badge(:class='app.authType === "direct" ? "is-direct" : "is-sso"')
                              | {{ app.authType === 'direct' ? 'Acesso Direto' : 'SSO Integrado' }}
                          .detran-apps-hub__card-body
                            h3.detran-apps-hub__card-name {{ app.nome }}
                            p.detran-apps-hub__card-desc(v-if='app.descricao') {{ app.descricao }}
                          .detran-apps-hub__card-foot
                            span {{ app.openInNewTab ? 'Abrir em nova aba' : 'Acessar sistema' }}
                            v-icon(size='15' color='#206e3b') {{ app.openInNewTab ? 'mdi-open-in-new' : 'mdi-arrow-right' }}

          //- ==============================================================
          //- BLOCO D — VITRINE DE CAPACIDADES
          //- ==============================================================
          template(v-else-if='blockKey === "capabilities"')
            section.detran-portal-showcase(aria-label='O que você encontra e faz na Intranet')
              .detran-portal-section-head
                div
                  span.detran-portal-kicker Recursos da Plataforma
                  h2.detran-portal-section-title O que você encontra e faz na Intranet

              .detran-portal-showcase__grid
                button.detran-portal-cap-card(
                  type='button'
                  @click='triggerGlobalSearch("")'
                )
                  .detran-portal-cap-card__icon.is-emerald
                    v-icon(size='22' color='#15803d') mdi-book-open-page-variant-outline
                  .detran-portal-cap-card__body
                    h3.detran-portal-cap-card__title Normativos &amp; Manuais
                    p.detran-portal-cap-card__desc Consulte portarias, POPs e guias operacionais por busca instantânea ou por área.
                  span.detran-portal-cap-card__action
                    span Pesquisar agora
                    v-icon(size='14' color='#206e3b') mdi-arrow-right

                a.detran-portal-cap-card(href='/comunicados')
                  .detran-portal-cap-card__icon.is-amber
                    v-icon(size='22' color='#d97706') mdi-bullhorn-variant-outline
                  .detran-portal-cap-card__body
                    h3.detran-portal-cap-card__title Comunicados &amp; Enquetes
                    p.detran-portal-cap-card__desc Acompanhe avisos oficiais, alertas urgentes e enquetes com confirmação de ciência.
                  span.detran-portal-cap-card__action
                    span Abrir mural
                    v-icon(size='14' color='#206e3b') mdi-arrow-right

                a.detran-portal-cap-card(
                  href='#portal-sistemas'
                  @click.prevent='scrollToSection("portal-sistemas")'
                )
                  .detran-portal-cap-card__icon.is-blue
                    v-icon(size='22' color='#2563eb') mdi-view-grid-outline
                  .detran-portal-cap-card__body
                    h3.detran-portal-cap-card__title Sistemas &amp; Aplicações
                    p.detran-portal-cap-card__desc Acesse ferramentas com SSO integrado e links corporativos autorizados ao seu perfil.
                  span.detran-portal-cap-card__action
                    span Ver sistemas
                    v-icon(size='14' color='#206e3b') mdi-arrow-right

                a.detran-portal-cap-card(href='/workflow')
                  .detran-portal-cap-card__icon.is-teal
                    v-icon(size='22' color='#0f766e') mdi-file-document-edit-outline
                  .detran-portal-cap-card__body
                    h3.detran-portal-cap-card__title Colaboração &amp; Revisão
                    p.detran-portal-cap-card__desc Edite documentos de forma transparente e acompanhe revisões e aprovações.
                  span.detran-portal-cap-card__action
                    span Central de revisão
                    v-icon(size='14' color='#206e3b') mdi-arrow-right

          //- ==============================================================
          //- BLOCO D2 — ANIVERSARIANTES DO DIA E DO MÊS (LGPD)
          //- ==============================================================
          template(v-else-if='blockKey === "birthdays"')
            aniversariantes-card(v-if='isAuthenticated')

          //- ==============================================================
          //- BLOCO E — ÁREAS PRINCIPAIS (BASE DE CONHECIMENTO)
          //- ==============================================================
          template(v-else-if='blockKey === "knowledge_areas"')
            section#portal-areas.detran-portal-panel(aria-label='Acesso Visual à Base de Conhecimento')
              .detran-portal-panel__header
                .detran-portal-panel__title-group
                  .detran-portal-panel__icon
                    v-icon(size='20' color='#206e3b') mdi-sitemap-outline
                  div
                    span.detran-portal-kicker Base de Conhecimento
                    h2.detran-portal-panel__title Áreas Principais
                span.detran-portal-panel__count(v-if='knowledgeAreas.length > 0') {{ knowledgeAreas.length }} áreas

              .detran-portal-empty(v-if='knowledgeAreas.length === 0')
                v-icon(size='28' color='#64748b') mdi-folder-search-outline
                h3.detran-portal-empty__title Nenhuma área configurada no menu
                p.detran-portal-empty__desc Utilize a busca no topo ou a árvore de diretórios na barra lateral para explorar o conteúdo.

              .detran-portal-areas-grid(v-else)
                template(v-for='area in knowledgeAreas')
                  .detran-portal-area-card(
                    v-if='area.isGroup'
                    :key='area.id'
                  )
                    .detran-portal-area-card__head
                      .detran-portal-area-card__icon
                        v-icon(size='20' color='#206e3b') {{ area.icon }}
                      div
                        h3.detran-portal-area-card__title {{ area.title }}
                        span.detran-portal-area-card__meta {{ area.totalItems }} {{ area.totalItems === 1 ? 'seção' : 'seções' }}
                    ul.detran-portal-area-card__links
                      li(v-for='sub in area.items' :key='sub.id')
                        a.detran-portal-area-card__link(
                          :href='sub.href'
                          :target='sub.openInNewTab ? "_blank" : undefined'
                          :rel='sub.openInNewTab ? "noopener noreferrer" : undefined'
                        )
                          v-icon(size='14' color='#288b4a') {{ sub.icon }}
                          span.detran-portal-area-card__link-text {{ sub.title }}
                          v-icon(size='14' color='#94a3b8') mdi-chevron-right

                  a.detran-portal-area-card.detran-portal-area-card--direct(
                    v-else
                    :key='area.id'
                    :href='area.href'
                    :target='area.openInNewTab ? "_blank" : undefined'
                    :rel='area.openInNewTab ? "noopener noreferrer" : undefined'
                  )
                    .detran-portal-area-card__head
                      .detran-portal-area-card__icon
                        v-icon(size='20' color='#206e3b') {{ area.icon }}
                      .detran-portal-area-card__direct-info
                        h3.detran-portal-area-card__title {{ area.title }}
                        span.detran-portal-area-card__meta Acesso direto ao conteúdo
                      v-icon(size='18' color='#206e3b') mdi-arrow-right

          //- ==============================================================
          //- BLOCO F — DOCUMENTOS ATUALIZADOS RECENTEMENTE
          //- ==============================================================
          template(v-else-if='blockKey === "recent_pages"')
            section.detran-portal-panel(aria-label='Documentos atualizados recentemente')
              .detran-portal-panel__header
                .detran-portal-panel__title-group
                  .detran-portal-panel__icon
                    v-icon(size='20' color='#206e3b') mdi-history
                  div
                    span.detran-portal-kicker Conteúdo Vivo
                    h2.detran-portal-panel__title Atualizados Recentemente

              .detran-portal-loading(v-if='recentPagesLoading')
                v-progress-linear(indeterminate color='#288b4a' height='3' rounded)

              .detran-portal-empty.detran-portal-empty--compact(v-else-if='recentPages.length === 0')
                v-icon(size='26' color='#64748b') mdi-file-clock-outline
                h3.detran-portal-empty__title Nenhuma atualização recente
                p.detran-portal-empty__desc Documentos publicados recentemente aparecerão nesta lista.

              .detran-portal-recent-grid(v-else)
                a.detran-portal-recent-item(
                  v-for='doc in recentPages'
                  :key='doc.id'
                  :href='`/${doc.locale || locale}/${doc.path}`'
                )
                  .detran-portal-recent-item__dot(aria-hidden='true')
                  .detran-portal-recent-item__body
                    h3.detran-portal-recent-item__title {{ doc.title || doc.path }}
                    .detran-portal-recent-item__meta
                      span {{ formatTime(doc.updatedAt || doc.createdAt) }}
                      span(aria-hidden='true') •
                      span.detran-portal-recent-item__path /{{ doc.path }}
                      template(v-if='canViewAuthors && doc.authorName')
                        span(aria-hidden='true') •
                        span.detran-portal-recent-item__author {{ doc.authorName }}
                  v-icon(size='15' color='#94a3b8') mdi-chevron-right

          //- ==============================================================
          //- BLOCO G — PAINEL CONTEXTUAL POR PERFIL
          //- ==============================================================
          template(v-else-if='blockKey === "profile_panel"')
            section.detran-portal-panel.detran-portal-panel--profile(
              v-if='showProfilePanel'
              aria-label='Ações de gestão e governança do perfil'
            )
              .detran-portal-panel__header
                .detran-portal-panel__title-group
                  .detran-portal-panel__icon.is-dark
                    v-icon(size='20' color='#206e3b') mdi-shield-account-outline
                  div
                    span.detran-portal-kicker Painel do Perfil
                    h2.detran-portal-panel__title Governança &amp; Administração

              .detran-portal-profile-actions
                button.detran-portal-profile-btn(
                  v-if='canPublishAnnouncements'
                  type='button'
                  @click='openNewAnnouncement'
                )
                  .detran-portal-profile-btn__icon.is-amber
                    v-icon(size='18' color='#d97706') mdi-bullhorn-outline
                  .detran-portal-profile-btn__text
                    strong Publicar Comunicado
                    span Criar aviso oficial, enquete ou alerta urgente
                  v-icon(size='16' color='#94a3b8') mdi-chevron-right

                a.detran-portal-profile-btn(
                  v-if='canReviewOrApprove'
                  href='/workflow'
                )
                  .detran-portal-profile-btn__icon.is-emerald
                    v-icon(size='18' color='#15803d') mdi-clipboard-check-outline
                  .detran-portal-profile-btn__text
                    strong Fila de Revisão / Aprovação
                    span Analisar rascunhos e validações editoriais
                  v-icon(size='16' color='#94a3b8') mdi-chevron-right

                a.detran-portal-profile-btn(
                  v-if='canManageSystem'
                  href='/a/apps'
                )
                  .detran-portal-profile-btn__icon.is-slate
                    v-icon(size='18' color='#334155') mdi-cog-outline
                  .detran-portal-profile-btn__text
                    strong Configurar Portal &amp; Aplicações
                    span Gerenciar catálogo de sistemas e boas-vindas
                  v-icon(size='16' color='#94a3b8') mdi-chevron-right

                a.detran-portal-profile-btn(
                  v-if='canManageSystem'
                  href='/a/sectors'
                )
                  .detran-portal-profile-btn__icon.is-blue
                    v-icon(size='18' color='#2563eb') mdi-domain
                  .detran-portal-profile-btn__text
                    strong Setores &amp; Unidades
                    span Gerenciar setores oficiais para comunicados e onboarding
                  v-icon(size='16' color='#94a3b8') mdi-chevron-right

    //- Lightbox de mídia dos comunicados
    v-dialog(v-model='lightbox.open' max-width='960')
      v-card.detran-portal-lightbox(rounded='lg')
        .detran-portal-lightbox__bar
          span.detran-portal-lightbox__caption {{ lightbox.caption || 'Imagem do comunicado' }}
          v-btn(icon small color='#ffffff' @click='lightbox.open = false')
            v-icon mdi-close
        .detran-portal-lightbox__stage(@click='lightbox.open = false')
          img.detran-portal-lightbox__img(
            v-if='lightbox.src'
            :src='lightbox.src'
            :alt='lightbox.caption || "Imagem do comunicado"'
          )
</template>

<script>
import { get } from 'vuex-pathify'
import gql from 'graphql-tag'
import AniversariantesCard from './aniversariantes-card.vue'
import {
  extractAnnouncementImages,
  stripAnnouncementFormatting
} from '../../../helpers/announcement-content'
import { getCategoryMeta } from '../../../helpers/announcements'
import {
  DEFAULT_HOME_CARD_SIZE,
  DEFAULT_HOME_LAYOUT,
  HOME_BLOCK_META,
  HOME_CARD_HEIGHT_OPTIONS,
  HOME_CARD_SPAN_OPTIONS,
  buildKnowledgeAreas,
  buildOneClickNewDraftUrl,
  filterPortalApps,
  formatLongPtBrDate,
  formatRelativePtBrTime,
  getInstitutionalGreeting,
  getResponsiveSpanSummary,
  moveHomeLayoutItem,
  normalizeHomeCardSizes,
  normalizeHomeLayout,
  resolvePortalIcon,
  selectFeaturedAnnouncements,
  snapRatioToCardSpan,
  truncateAnnouncementExcerpt
} from '../../../helpers/detran-portal'
import { syncTelemetryUserContext, trackTelemetryEvent } from '../../../helpers/telemetry'

/* global siteLangs */

const RECENT_PAGES_QUERY = gql`
  query ($locale: String) {
    pages {
      list(limit: 12, orderBy: UPDATED, orderByDirection: DESC, locale: $locale, isPublished: true) {
        id
        locale
        path
        title
        description
        isPublished
        createdAt
        updatedAt
        tags
        authorName
      }
    }
  }
`

export default {
  name: 'DetranHomePortal',
  components: {
    AniversariantesCard
  },
  props: {
    locale: { type: String, default: 'pt-br' },
    sidebarItems: { type: Array, default: () => [] },
    effectivePermissions: { type: Object, default: () => ({}) },
    internalApps: { type: Array, default: () => [] },
    canCreate: { type: Boolean, default: false },
    canManageSystem: { type: Boolean, default: false },
    canViewAuthors: { type: Boolean, default: false }
  },

  data () {
    return {
      portalSettings: {
        welcomeTitle: '',
        welcomeSubtitle: '',
        homeLayout: [...DEFAULT_HOME_LAYOUT],
        homeCardSizes: normalizeHomeCardSizes(null)
      },
      portalUser: {
        name: '',
        jobTitle: ''
      },
      isEditingLayout: false,
      draftLayout: [...DEFAULT_HOME_LAYOUT],
      draftCardSizes: normalizeHomeCardSizes(null),
      previewViewport: 'desktop',
      resizingBlockKey: null,
      resizeCleanup: null,
      spanOptions: HOME_CARD_SPAN_OPTIONS,
      heightOptions: HOME_CARD_HEIGHT_OPTIONS,
      savingLayout: false,
      layoutFeedback: { type: 'success', text: '' },
      dragSourceIndex: null,
      dragOverIndex: null,
      announcements: [],
      pendingAckCount: 0,
      canPublishFromApi: false,
      announcementsLoading: false,
      ackingId: null,
      activeSlideIndex: 0,
      carouselTimer: null,
      carouselHovered: false,
      carouselUserPaused: false,
      touchStartX: null,
      portalApps: [],
      appsLoaded: false,
      appsLoading: false,
      appsHubExpanded: true,
      appsHubAuthFilter: 'all',
      appsHubQuery: '',
      recentPages: [],
      recentPagesLoading: false,
      lightbox: {
        open: false,
        src: '',
        caption: ''
      }
    }
  },

  computed: {
    isAuthenticated: get('user/authenticated'),
    rawUserName: get('user/name'),
    userPermissions: get('user/permissions'),

    locales () {
      return typeof siteLangs !== 'undefined' ? siteLangs : []
    },
    greetingText () {
      return getInstitutionalGreeting()
    },
    displayName () {
      const apiName = this.portalUser && this.portalUser.name ? String(this.portalUser.name).trim() : ''
      if (apiName && apiName !== 'Guest') return apiName
      const storeName = this.rawUserName ? String(this.rawUserName).trim() : ''
      if (this.isAuthenticated && storeName && storeName !== 'Guest') return storeName
      return 'Servidor(a)'
    },
    userJobTitle () {
      return this.portalUser && this.portalUser.jobTitle ? String(this.portalUser.jobTitle).trim() : ''
    },
    formattedTodayDate () {
      return formatLongPtBrDate(new Date())
    },
    newDraftUrl () {
      return buildOneClickNewDraftUrl(this.locale || 'pt-br')
    },
    activeLayoutList () {
      return this.isEditingLayout ?
        normalizeHomeLayout(this.draftLayout) :
        normalizeHomeLayout(this.portalSettings.homeLayout)
    },
    activeCardSizes () {
      return this.isEditingLayout ?
        normalizeHomeCardSizes(this.draftCardSizes) :
        normalizeHomeCardSizes(this.portalSettings.homeCardSizes)
    },
    featuredSelection () {
      return selectFeaturedAnnouncements(this.announcements, 6)
    },
    featuredSlides () {
      return this.featuredSelection.items
    },
    hasExplicitFeatured () {
      return this.featuredSelection.hasExplicitFeatured
    },
    activeSlide () {
      if (!this.featuredSlides.length) return null
      const safeIdx = this.activeSlideIndex % this.featuredSlides.length
      return this.featuredSlides[safeIdx] || this.featuredSlides[0]
    },
    activeSlideCoverImage () {
      if (!this.activeSlide || !this.activeSlide.content) return null
      const imgs = extractAnnouncementImages(this.activeSlide.content)
      return imgs.length > 0 ? imgs[0] : null
    },
    activeSlideExcerpt () {
      if (!this.activeSlide || !this.activeSlide.content) return ''
      const plain = stripAnnouncementFormatting(this.activeSlide.content)
      return truncateAnnouncementExcerpt(plain, this.activeSlideCoverImage ? 220 : 320)
    },
    knowledgeAreas () {
      return buildKnowledgeAreas(this.sidebarItems, resolvePortalIcon, {
        locale: this.locale || 'pt-br',
        locales: this.locales,
        maxSubitems: 4
      })
    },
    visibleApps () {
      const source = this.appsLoaded ?
        this.portalApps :
        (Array.isArray(this.internalApps) ? this.internalApps : [])
      return source.filter(app => app && app.isActive !== false)
    },
    ssoAppsCount () {
      return this.visibleApps.filter(app => !app.isComingSoon && app.authType !== 'direct').length
    },
    directAppsCount () {
      return this.visibleApps.filter(app => !app.isComingSoon && app.authType === 'direct').length
    },
    comingSoonAppsCount () {
      return this.visibleApps.filter(app => Boolean(app.isComingSoon)).length
    },
    filteredHubApps () {
      return filterPortalApps(this.visibleApps, {
        authFilter: this.appsHubAuthFilter,
        query: this.appsHubQuery
      })
    },
    canPublishAnnouncements () {
      const ep = this.effectivePermissions || {}
      const perms = Array.isArray(this.userPermissions) ? this.userPermissions : []
      return Boolean(
        this.canPublishFromApi ||
        this.canManageSystem ||
        (ep.announcements && ep.announcements.publish) ||
        perms.includes('publish:comunicados') ||
        perms.includes('manage:system')
      )
    },
    canReviewOrApprove () {
      const ep = this.effectivePermissions || {}
      const perms = Array.isArray(this.userPermissions) ? this.userPermissions : []
      return Boolean(
        this.canManageSystem ||
        (ep.drafts && (ep.drafts.review || ep.drafts.approve)) ||
        (ep.pages && ep.pages.manage) ||
        perms.includes('review:drafts') ||
        perms.includes('approve:drafts') ||
        perms.includes('review:pages') ||
        perms.includes('approve:pages') ||
        perms.includes('manage:pages') ||
        perms.includes('manage:system')
      )
    },
    showProfilePanel () {
      return this.isAuthenticated && (this.canPublishAnnouncements || this.canReviewOrApprove || this.canManageSystem)
    }
  },

  watch: {
    featuredSlides (nextSlides) {
      if (!Array.isArray(nextSlides) || nextSlides.length === 0) {
        this.activeSlideIndex = 0
        this.stopCarouselAutoplay()
        return
      }
      if (this.activeSlideIndex >= nextSlides.length) {
        this.activeSlideIndex = 0
      }
      this.restartCarouselAutoplay()
    }
  },

  mounted () {
    this.restoreAppsHubPreference()
    this.$root.$on('announcements-updated', this.onAnnouncementsUpdated)
    this.$root.$on('detran-profile-updated', this.onDetranProfileUpdated)
    if (this.isAuthenticated) {
      this.fetchPortalData()
      this.fetchAnnouncements()
      this.fetchApps()
    }
    this.fetchRecentPages()
  },

  beforeDestroy () {
    this.stopCarouselAutoplay()
    this.stopCardResize()
    this.$root.$off('announcements-updated', this.onAnnouncementsUpdated)
    this.$root.$off('detran-profile-updated', this.onDetranProfileUpdated)
  },

  methods: {
    blockMeta (blockKey) {
      return HOME_BLOCK_META[blockKey] || { label: blockKey, icon: 'mdi-view-module' }
    },
    blockSize (blockKey) {
      return (this.activeCardSizes && this.activeCardSizes[blockKey]) || DEFAULT_HOME_CARD_SIZE
    },
    responsiveSpanSummary (blockKey) {
      return getResponsiveSpanSummary(this.blockSize(blockKey).span)
    },
    slotClasses (blockKey, blockIdx) {
      const sz = this.blockSize(blockKey)
      return [
        `is-span-${sz.span}`,
        `is-height-${sz.height}`,
        {
          'is-editing': this.isEditingLayout,
          'is-dragging': this.dragSourceIndex === blockIdx,
          'is-drag-over': this.dragOverIndex === blockIdx && this.dragSourceIndex !== blockIdx,
          'is-resizing': this.resizingBlockKey === blockKey
        }
      ]
    },
    setBlockSpan (blockKey, span) {
      if (!this.isEditingLayout || !blockKey) return
      const current = this.blockSize(blockKey)
      this.$set(this.draftCardSizes, blockKey, {
        ...current,
        span
      })
    },
    setBlockHeight (blockKey, height) {
      if (!this.isEditingLayout || !blockKey) return
      const current = this.blockSize(blockKey)
      this.$set(this.draftCardSizes, blockKey, {
        ...current,
        height
      })
    },
    stopCardResize () {
      if (typeof this.resizeCleanup === 'function') {
        this.resizeCleanup()
        this.resizeCleanup = null
      }
      this.resizingBlockKey = null
    },
    startCardResize (blockKey, evt) {
      if (!this.isEditingLayout || !blockKey) return
      this.stopCardResize()
      const gridEl = this.$refs.portalBlocksGrid
      const handleEl = evt && evt.currentTarget
      const slotEl = handleEl && typeof handleEl.closest === 'function' ?
        handleEl.closest('.detran-portal-slot') :
        null
      if (!gridEl || !slotEl) return

      const gridRect = gridEl.getBoundingClientRect()
      const slotRect = slotEl.getBoundingClientRect()
      if (!gridRect.width) return

      this.resizingBlockKey = blockKey

      const onMouseMove = moveEvt => {
        const proposedWidth = Math.max(120, moveEvt.clientX - slotRect.left)
        const ratio = proposedWidth / gridRect.width
        const nextSpan = snapRatioToCardSpan(ratio)
        if (this.blockSize(blockKey).span !== nextSpan) {
          this.setBlockSpan(blockKey, nextSpan)
        }
      }

      const onMouseUp = () => {
        this.stopCardResize()
      }

      window.addEventListener('mousemove', onMouseMove)
      window.addEventListener('mouseup', onMouseUp)
      document.body.style.userSelect = 'none'
      document.body.style.cursor = 'ew-resize'

      this.resizeCleanup = () => {
        window.removeEventListener('mousemove', onMouseMove)
        window.removeEventListener('mouseup', onMouseUp)
        document.body.style.userSelect = ''
        document.body.style.cursor = ''
      }
    },
    shouldRenderBlock (blockKey) {
      if (this.isEditingLayout) {
        return true
      }
      if (blockKey === 'featured_slide') {
        return this.isAuthenticated && this.featuredSlides.length > 0
      }
      if (blockKey === 'birthdays') {
        return this.isAuthenticated
      }
      if (blockKey === 'profile_panel') {
        return this.showProfilePanel
      }
      return true
    },
    startLayoutEdit () {
      if (!this.canManageSystem) return
      this.layoutFeedback = { type: 'success', text: '' }
      this.previewViewport = 'desktop'
      this.draftLayout = normalizeHomeLayout(this.portalSettings.homeLayout)
      this.draftCardSizes = normalizeHomeCardSizes(this.portalSettings.homeCardSizes)
      this.isEditingLayout = true
    },
    cancelLayoutEdit () {
      this.stopCardResize()
      this.isEditingLayout = false
      this.previewViewport = 'desktop'
      this.dragSourceIndex = null
      this.dragOverIndex = null
      this.draftLayout = normalizeHomeLayout(this.portalSettings.homeLayout)
      this.draftCardSizes = normalizeHomeCardSizes(this.portalSettings.homeCardSizes)
    },
    resetDefaultLayout () {
      this.draftLayout = [...DEFAULT_HOME_LAYOUT]
      this.draftCardSizes = normalizeHomeCardSizes(null)
    },
    moveBlock (fromIdx, toIdx) {
      this.draftLayout = moveHomeLayoutItem(this.draftLayout, fromIdx, toIdx)
    },
    onBlockDragStart (idx, evt) {
      if (!this.isEditingLayout || this.resizingBlockKey) return
      this.dragSourceIndex = idx
      if (evt && evt.dataTransfer) {
        evt.dataTransfer.effectAllowed = 'move'
        evt.dataTransfer.setData('text/plain', String(idx))
      }
    },
    onBlockDragOver (idx) {
      if (!this.isEditingLayout || this.dragSourceIndex === null) return
      this.dragOverIndex = idx
    },
    onBlockDragLeave (idx) {
      if (this.dragOverIndex === idx) {
        this.dragOverIndex = null
      }
    },
    onBlockDrop (targetIdx) {
      if (!this.isEditingLayout || this.dragSourceIndex === null) return
      if (this.dragSourceIndex !== targetIdx) {
        this.draftLayout = moveHomeLayoutItem(this.draftLayout, this.dragSourceIndex, targetIdx)
      }
      this.dragSourceIndex = null
      this.dragOverIndex = null
    },
    onBlockDragEnd () {
      this.dragSourceIndex = null
      this.dragOverIndex = null
    },
    async saveHomeLayout () {
      if (!this.canManageSystem || this.savingLayout) return
      this.stopCardResize()
      this.savingLayout = true
      this.layoutFeedback = { type: 'success', text: '' }
      try {
        const resp = await fetch('/api/detran/portal', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            homeLayout: this.draftLayout,
            homeCardSizes: normalizeHomeCardSizes(this.draftCardSizes)
          })
        })
        const data = await resp.json()
        if (!resp.ok || !data.ok) {
          this.layoutFeedback = {
            type: 'error',
            text: (data && data.error) || 'Não foi possível salvar o layout da Home.'
          }
          return
        }
        const savedLayout = normalizeHomeLayout(data.portal && data.portal.homeLayout)
        const savedSizes = normalizeHomeCardSizes(data.portal && data.portal.homeCardSizes)
        this.portalSettings = {
          ...this.portalSettings,
          homeLayout: savedLayout,
          homeCardSizes: savedSizes
        }
        this.draftLayout = [...savedLayout]
        this.draftCardSizes = normalizeHomeCardSizes(savedSizes)
        this.previewViewport = 'desktop'
        this.isEditingLayout = false
        this.layoutFeedback = {
          type: 'success',
          text: 'Ordem e tamanho dos cards atualizados com sucesso para todos os servidores.'
        }
      } catch (err) {
        this.layoutFeedback = {
          type: 'error',
          text: 'Erro de conexão ao salvar o layout da Home.'
        }
      } finally {
        this.savingLayout = false
      }
    },
    categoryMeta (category) {
      return getCategoryMeta(category)
    },
    formatTime (iso) {
      return formatRelativePtBrTime(iso)
    },
    onAppCardClick (app, surface = 'home_hub') {
      if (!app) return
      trackTelemetryEvent('AppCardClicked', {
        appSlug: app.slug || app.id || '',
        appName: app.nome || '',
        authType: app.authType || 'sso',
        surface
      })
    },
    onComingSoonAppClick (app, surface = 'home_hub') {
      if (!app) return
      trackTelemetryEvent('ComingSoonAppClicked', {
        appSlug: app.slug || app.id || '',
        appName: app.nome || '',
        surface
      })
    },
    resolveAppHref (app) {
      if (!app || app.isComingSoon) return null
      if (app.authType === 'direct') {
        return app.url || app.ssoStartUrl || '#'
      }
      return app.resolvedSsoUrl || app.url || `/apps/${app.id || app.slug}`
    },
    triggerGlobalSearch (query = '') {
      this.$emit('focus-search', query)
    },
    scrollToSection (sectionId) {
      if (sectionId === 'portal-sistemas') {
        this.expandAppsHub()
      }
      this.$nextTick(() => {
        const el = document.getElementById(sectionId)
        if (el && typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }
      })
    },
    restoreAppsHubPreference () {
      try {
        const saved = window.localStorage.getItem('detran_home_apps_hub_expanded')
        if (saved === '0') {
          this.appsHubExpanded = false
        } else if (saved === '1') {
          this.appsHubExpanded = true
        }
      } catch (err) {
        // Ignora caso localStorage esteja indisponível
      }
    },
    persistAppsHubPreference (expanded) {
      try {
        window.localStorage.setItem('detran_home_apps_hub_expanded', expanded ? '1' : '0')
      } catch (err) {
        // Ignora caso localStorage esteja indisponível
      }
    },
    toggleAppsHub () {
      this.appsHubExpanded = !this.appsHubExpanded
      this.persistAppsHubPreference(this.appsHubExpanded)
    },
    expandAppsHub () {
      if (!this.appsHubExpanded) {
        this.appsHubExpanded = true
        this.persistAppsHubPreference(true)
        trackTelemetryEvent('AppsHubExpanded', { totalApps: this.visibleApps.length })
      }
    },
    openPendingAnnouncements () {
      const filter = this.pendingAckCount > 0 ? 'urgente' : 'all'
      this.openAnnouncementsModal(filter)
    },
    openAnnouncementsModal (filter = 'all') {
      this.$root.$emit('open-announcements-modal', { filter })
    },
    openNewAnnouncement () {
      this.$root.$emit('open-new-announcement-modal')
    },
    startCarouselAutoplay () {
      this.stopCarouselAutoplay()
      if (this.featuredSlides.length <= 1 || this.carouselHovered || this.carouselUserPaused) {
        return
      }
      this.carouselTimer = setInterval(() => {
        this.nextSlide(false)
      }, 6500)
    },
    stopCarouselAutoplay () {
      if (this.carouselTimer) {
        clearInterval(this.carouselTimer)
        this.carouselTimer = null
      }
    },
    restartCarouselAutoplay () {
      this.startCarouselAutoplay()
    },
    onCarouselHover (hovered) {
      this.carouselHovered = Boolean(hovered)
      if (this.carouselHovered) {
        this.stopCarouselAutoplay()
      } else {
        this.startCarouselAutoplay()
      }
    },
    toggleCarouselPause () {
      this.carouselUserPaused = !this.carouselUserPaused
      if (this.carouselUserPaused) {
        this.stopCarouselAutoplay()
      } else {
        this.startCarouselAutoplay()
      }
    },
    nextSlide (resetTimer = true) {
      const len = this.featuredSlides.length
      if (len <= 1) return
      this.activeSlideIndex = (this.activeSlideIndex + 1) % len
      if (resetTimer) this.restartCarouselAutoplay()
    },
    prevSlide () {
      const len = this.featuredSlides.length
      if (len <= 1) return
      this.activeSlideIndex = (this.activeSlideIndex - 1 + len) % len
      this.restartCarouselAutoplay()
    },
    goToSlide (idx) {
      const len = this.featuredSlides.length
      if (len <= 0) return
      this.activeSlideIndex = Math.max(0, Math.min(len - 1, Number(idx) || 0))
      this.restartCarouselAutoplay()
    },
    onCarouselTouchStart (evt) {
      if (evt && evt.touches && evt.touches[0]) {
        this.touchStartX = evt.touches[0].clientX
      }
    },
    onCarouselTouchEnd (evt) {
      if (this.touchStartX === null || !evt || !evt.changedTouches || !evt.changedTouches[0]) {
        return
      }
      const deltaX = evt.changedTouches[0].clientX - this.touchStartX
      this.touchStartX = null
      if (Math.abs(deltaX) < 40) return
      if (deltaX < 0) this.nextSlide()
      else this.prevSlide()
    },
    openSlideLightbox (img, fallbackTitle) {
      if (!img || !img.url) return
      this.lightbox = {
        open: true,
        src: img.url,
        caption: img.caption || fallbackTitle || ''
      }
    },
    onDetranProfileUpdated (profile) {
      if (!profile) return
      if (profile.jobTitle !== undefined) {
        this.portalUser = {
          ...this.portalUser,
          jobTitle: profile.jobTitle || ''
        }
      }
      syncTelemetryUserContext(this.$store ? this.$store.state.user : null, {
        department: profile.department || '',
        jobTitle: profile.jobTitle || ''
      })
    },
    onAnnouncementsUpdated (data) {
      if (!data || !data.ok) return
      this.canPublishFromApi = Boolean(data.canPublish)
      this.pendingAckCount = Number(data.pendingAckCount || 0)
      this.announcements = Array.isArray(data.announcements) ? data.announcements : []
    },
    async fetchPortalData () {
      try {
        const resp = await fetch('/api/detran/portal', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && data.ok) {
          if (data.portal) {
            const layout = normalizeHomeLayout(data.portal.homeLayout)
            const sizes = normalizeHomeCardSizes(data.portal.homeCardSizes)
            this.portalSettings = {
              welcomeTitle: data.portal.welcomeTitle || '',
              welcomeSubtitle: data.portal.welcomeSubtitle || '',
              homeLayout: layout,
              homeCardSizes: sizes
            }
            if (!this.isEditingLayout) {
              this.draftLayout = [...layout]
              this.draftCardSizes = normalizeHomeCardSizes(sizes)
            }
          }
          if (data.user) {
            this.portalUser = {
              name: data.user.name || '',
              jobTitle: data.user.jobTitle || ''
            }
            syncTelemetryUserContext(this.$store ? this.$store.state.user : null, {
              department: data.user.department || '',
              jobTitle: data.user.jobTitle || ''
            })
          }
        }
      } catch (err) {
        // Fallback silencioso para defaults institucionais
      }
    },
    async fetchAnnouncements () {
      this.announcementsLoading = true
      try {
        const resp = await fetch('/api/detran/announcements', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return null
        const data = await resp.json()
        if (data && data.ok) {
          this.onAnnouncementsUpdated(data)
        }
        return data
      } catch (err) {
        return null
      } finally {
        this.announcementsLoading = false
      }
    },
    async acknowledgeAnnouncement (item) {
      if (!item || !item.id || item.acknowledged || this.ackingId === item.id) return
      this.ackingId = item.id
      try {
        const resp = await fetch(`/api/detran/announcements/${item.id}/ack`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({})
        })
        if (resp.ok) {
          const data = await this.fetchAnnouncements()
          if (data && data.ok) {
            this.$root.$emit('announcements-updated', data)
          }
        }
      } catch (err) {
        // Silencioso em caso de erro transitório
      } finally {
        this.ackingId = null
      }
    },
    async fetchApps () {
      this.appsLoading = true
      try {
        const resp = await fetch('/api/detran/apps', {
          credentials: 'same-origin',
          headers: { Accept: 'application/json' }
        })
        if (!resp.ok) return
        const data = await resp.json()
        if (data && Array.isArray(data.apps)) {
          this.portalApps = data.apps
          this.appsLoaded = true
        }
      } catch (err) {
        // Mantém fallback de internalApps se houver
      } finally {
        this.appsLoading = false
      }
    },
    async fetchRecentPages () {
      if (!this.$apollo) return
      this.recentPagesLoading = true
      try {
        const resp = await this.$apollo.query({
          query: RECENT_PAGES_QUERY,
          variables: {
            locale: this.locale || 'pt-br'
          },
          fetchPolicy: 'network-only'
        })
        const rawList = resp && resp.data && resp.data.pages && Array.isArray(resp.data.pages.list) ?
          resp.data.pages.list :
          []
        this.recentPages = rawList
          .filter(item => item && item.isPublished !== false && String(item.path || '').trim().toLowerCase() !== 'home')
          .slice(0, 6)
      } catch (err) {
        this.recentPages = []
      } finally {
        this.recentPagesLoading = false
      }
    }
  }
}
</script>

<style lang="scss" scoped>
@import '../scss/variables';

$font-portal-heading: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;

// Superfícies Material UI em fundo claro ($color-surface) + Hero institucional verde
$glass-text-primary: #ffffff;
$glass-text-secondary: rgba(232, 250, 238, 0.9);
$glass-text-muted: rgba(209, 250, 229, 0.78);
$glass-accent: #a7f3d0;

$card-surface: #ffffff;
$card-tile: #f8fafc;
$card-tile-hover: #f1f5f9;
$card-elev-1: 0 4px 20px -4px rgba(15, 23, 42, 0.08), 0 1px 4px rgba(15, 23, 42, 0.05);
$card-elev-hover: 0 12px 28px -6px rgba(15, 23, 42, 0.12), 0 4px 10px rgba(15, 23, 42, 0.06);
$tile-elev-hover: 0 8px 20px -6px rgba(15, 23, 42, 0.1), 0 2px 6px rgba(15, 23, 42, 0.05);

.detran-portal {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  width: 100%;
  margin-bottom: 2rem;
  font-family: $font-family-base;
  color: $slate-800;
}

.detran-portal-blocks {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  grid-auto-flow: dense;
  gap: 1.25rem;
  align-items: stretch;
  width: 100%;
  transition: max-width 0.25s ease;

  &.is-preview-tablet {
    max-width: 820px;
    margin: 0 auto;
    padding: 14px;
    border-radius: 18px;
    background: rgba(15, 23, 42, 0.035);
    box-shadow: inset 0 0 0 2px rgba(40, 139, 74, 0.22);

    .detran-portal-slot {
      &.is-span-sm,
      &.is-span-md {
        grid-column: span 6;
      }

      &.is-span-lg,
      &.is-span-full {
        grid-column: span 12;
      }
    }

    .detran-featured-slide {
      grid-template-columns: 1fr;
    }

    .detran-featured-slide__visual-side {
      display: none;
    }

    .detran-portal-showcase__grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  &.is-preview-mobile {
    max-width: 410px;
    margin: 0 auto;
    padding: 12px;
    border-radius: 22px;
    background: rgba(15, 23, 42, 0.045);
    box-shadow: inset 0 0 0 2px rgba(40, 139, 74, 0.28);

    .detran-portal-slot {
      &.is-span-sm,
      &.is-span-md,
      &.is-span-lg,
      &.is-span-full {
        grid-column: span 12;
      }
    }

    .detran-featured-slide,
    .detran-portal-showcase__grid,
    .detran-apps-hub__grid,
    .detran-portal-areas-grid,
    .detran-portal-recent-grid,
    .detran-portal-profile-actions {
      grid-template-columns: 1fr;
    }

    .detran-featured-slide__visual-side {
      display: none;
    }

    .detran-apps-hub__toolbar {
      flex-direction: column;
      align-items: stretch;
    }

    .detran-apps-hub__search-wrap {
      min-width: 0;
      width: 100%;
    }

    ::v-deep .detran-bday-today__grid,
    ::v-deep .detran-bday-month__grid {
      grid-template-columns: 1fr;
    }
  }
}

.detran-portal-kicker {
  display: block;
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: $detran-700;
  margin-bottom: 2px;
}

.detran-portal-section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  margin-bottom: 0.9rem;

  .detran-portal-kicker {
    color: $detran-700;
  }
}

.detran-portal-section-title {
  margin: 0;
  font-family: $font-portal-heading;
  font-size: 1.16rem;
  font-weight: 800;
  color: $slate-900;
}

// ============================================================================
// BANNER COMPACTO DE BOAS-VINDAS (TOPO FIXO, SEM TEXTO DESCRITIVO)
// ============================================================================
.detran-portal-hero {
  position: relative;
  overflow: hidden;
  border-radius: 16px;
  padding: 1rem 1.35rem;
  background: linear-gradient(135deg, #164828 0%, #206e3b 52%, #288b4a 100%);
  color: #ffffff;
  box-shadow: 0 12px 26px -12px rgba(22, 72, 40, 0.42), 0 3px 8px rgba(15, 23, 42, 0.07);

  @media (max-width: 760px) {
    padding: 0.9rem 1rem;
  }

  &__bg-orb {
    position: absolute;
    border-radius: 999px;
    pointer-events: none;
    background: radial-gradient(circle, rgba(110, 231, 183, 0.2) 0%, rgba(110, 231, 183, 0) 70%);

    &--1 {
      width: 240px;
      height: 240px;
      top: -110px;
      right: -50px;
    }

    &--2 {
      width: 180px;
      height: 180px;
      bottom: -95px;
      left: 38%;
    }
  }

  &__top {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.65rem 1rem;
  }

  &__intro {
    flex: 1 1 280px;
    min-width: 0;
  }

  &__greeting-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__title {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: clamp(1.18rem, 1.75vw, 1.48rem);
    font-weight: 800;
    line-height: 1.2;
    color: #ffffff;
  }

  &__job-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    font-size: 0.72rem;
    font-weight: 600;
    color: #e1f6e8;
  }

  &__status-pills {
    display: flex;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }

  &__pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 4px 11px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    font-size: 0.73rem;
    font-weight: 600;
    border: none;
    text-decoration: none;
    white-space: nowrap;

    &--ack {
      cursor: pointer;
      transition: background-color 0.18s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.24);
      }

      &.is-pending {
        background: rgba(220, 38, 38, 0.85);
        color: #ffffff;
      }
    }
  }

  &__actions-bar {
    position: relative;
    z-index: 1;
    margin-top: 0.7rem;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.6rem;
  }

  &__shortcuts {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__shortcut {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0.42rem 0.85rem;
    border-radius: 9px;
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff !important;
    font-size: 0.76rem;
    font-weight: 700;
    text-decoration: none;
    transition: background-color 0.18s ease, transform 0.18s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.24);
      transform: translateY(-1px);
    }

    &--primary {
      background: #ffffff;
      color: #144835 !important;
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.16);

      &:hover {
        background: #ecfdf5;
      }
    }
  }

  &__shortcut-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 17px;
    height: 17px;
    padding: 0 5px;
    border-radius: 999px;
    background: #ef4444;
    color: #ffffff;
    font-size: 0.66rem;
    font-weight: 800;
  }

  &__organize-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0.42rem 0.88rem;
    border-radius: 9px;
    border: none;
    background: rgba(255, 255, 255, 0.16);
    color: #ffffff;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    transition: background-color 0.18s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.26);
    }

    &.is-active {
      background: #fef3c7;
      color: #144835;
    }
  }
}

// ============================================================================
// BARRA E SLOTS DE ORGANIZAÇÃO & REDIMENSIONAMENTO RESPONSIVO (ADMIN)
// ============================================================================
.detran-layout-editor-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  padding: 0.9rem 1.2rem;
  border-radius: 16px;
  background: #ecfdf5;
  box-shadow: $card-elev-1;

  &__info {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 0.82rem;
    color: #144835;
    flex: 1 1 320px;
  }

  &__right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }

  &__preview {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px;
    border-radius: 10px;
    background: rgba(20, 72, 53, 0.08);
  }

  &__vp-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 5px 10px;
    border-radius: 8px;
    border: none;
    background: transparent;
    color: $slate-700;
    font-size: 0.74rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.15s ease;

    &:hover {
      color: $detran-800;
    }

    &.is-active {
      background: #ffffff;
      color: $detran-700;
      box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
    }
  }

  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 7px 14px;
    border-radius: 10px;
    border: none;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.16s ease;

    &.is-ghost {
      background: #ffffff;
      color: $slate-700;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08);

      &:hover:not(:disabled) {
        background: $slate-100;
      }
    }

    &.is-primary {
      background: $detran-700;
      color: #ffffff;
      box-shadow: 0 4px 12px rgba(32, 110, 59, 0.24);

      &:hover:not(:disabled) {
        background: $detran-800;
      }
    }

    &:disabled {
      opacity: 0.55;
      cursor: default;
    }
  }
}

.detran-layout-feedback {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-radius: 12px;
  font-size: 0.82rem;
  font-weight: 600;
  box-shadow: $card-elev-1;

  &.is-success {
    background: #ecfdf5;
    color: #166534;
  }

  &.is-error {
    background: #fef2f2;
    color: #b91c1c;
  }
}

.detran-portal-slot {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  grid-column: span 12;
  border-radius: 18px;
  transition: transform 0.2s ease, box-shadow 0.2s ease, opacity 0.2s ease;

  > section,
  > .detran-portal-placeholder {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
  }

  ::v-deep .detran-bday-panel {
    flex: 1 1 auto;
    width: 100%;
    height: 100%;
    border: none;
  }

  &.is-span-sm {
    grid-column: span 4;

    @media (max-width: 1199px) {
      grid-column: span 6;
    }

    @media (max-width: 767px) {
      grid-column: span 12;
    }

    .detran-featured-slide {
      grid-template-columns: 1fr;
    }

    .detran-featured-slide__visual-side {
      display: none;
    }

    .detran-portal-showcase__grid,
    .detran-apps-hub__grid,
    .detran-portal-areas-grid,
    .detran-portal-recent-grid,
    .detran-portal-profile-actions {
      grid-template-columns: 1fr;
    }

    .detran-apps-hub__toolbar {
      flex-direction: column;
      align-items: stretch;
    }

    .detran-apps-hub__search-wrap {
      min-width: 0;
      width: 100%;
    }

    ::v-deep .detran-bday-today__grid,
    ::v-deep .detran-bday-month__grid {
      grid-template-columns: 1fr;
    }
  }

  &.is-span-md {
    grid-column: span 6;

    @media (max-width: 767px) {
      grid-column: span 12;
    }

    .detran-featured-slide {
      grid-template-columns: 1fr;
    }

    .detran-featured-slide__visual-side {
      display: none;
    }

    .detran-portal-showcase__grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));

      @media (max-width: 600px) {
        grid-template-columns: 1fr;
      }
    }

    .detran-portal-recent-grid {
      grid-template-columns: 1fr;
    }

    .detran-apps-hub__grid,
    .detran-portal-areas-grid,
    .detran-portal-profile-actions {
      grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
    }
  }

  &.is-span-lg {
    grid-column: span 8;

    @media (max-width: 1199px) {
      grid-column: span 12;
    }

    .detran-portal-showcase__grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));

      @media (max-width: 600px) {
        grid-template-columns: 1fr;
      }
    }
  }

  &.is-span-full {
    grid-column: span 12;
  }

  &.is-height-compact {
    .detran-featured-carousel,
    .detran-portal-panel {
      padding: 0.95rem 1.15rem;
    }

    .detran-featured-slide {
      padding: 1rem 1.15rem 1rem 1.4rem;
      gap: 1rem;
    }

    .detran-featured-slide__title {
      font-size: 1.08rem;
    }

    .detran-featured-slide__img {
      height: 150px;
    }

    .detran-apps-hub__header {
      padding: 0.9rem 1.15rem;
    }

    .detran-apps-hub__body {
      padding: 0.25rem 1.15rem 1rem;
    }

    .detran-apps-hub__card,
    .detran-portal-cap-card,
    .detran-portal-area-card {
      padding: 0.85rem 0.95rem;
    }

    ::v-deep .detran-bday-panel {
      padding: 14px 16px;
    }
  }

  &.is-height-tall {
    .detran-featured-carousel,
    .detran-portal-panel,
    .detran-apps-hub {
      min-height: 360px;
    }

    .detran-featured-slide {
      padding: 1.7rem 1.8rem 1.7rem 2.05rem;
      min-height: 255px;
    }

    .detran-featured-slide__img {
      height: 265px;
    }

    .detran-portal-cap-card {
      padding: 1.55rem 1.4rem;
      min-height: 215px;
    }

    ::v-deep .detran-bday-panel {
      padding: 26px 28px;
      min-height: 340px;
    }
  }

  ::v-deep .detran-urgent-strip {
    margin-bottom: 0;
  }

  &.is-editing {
    cursor: grab;
    padding: 10px 14px 10px 10px;
    background: rgba(40, 139, 74, 0.06);
    box-shadow: 0 0 0 2px rgba(40, 139, 74, 0.28), $card-elev-1;

    &:active {
      cursor: grabbing;
    }
  }

  &.is-resizing {
    cursor: ew-resize;
    box-shadow: 0 0 0 3px $detran-600, $card-elev-hover;
  }

  &.is-dragging {
    opacity: 0.45;
    transform: scale(0.99);
  }

  &.is-drag-over {
    box-shadow: 0 0 0 3px $detran-500, $card-elev-hover;
  }

  &__drag-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    margin-bottom: 10px;
    padding: 6px 10px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
  }

  &__drag-left {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
    min-width: 0;
  }

  &__pos {
    width: 22px;
    height: 22px;
    border-radius: 999px;
    background: $detran-700;
    color: #ffffff;
    font-size: 0.72rem;
    font-weight: 800;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__name {
    font-size: 0.79rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__resp-tag {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    background: #e8f5ec;
    color: $detran-700;
    font-size: 0.68rem;
    font-weight: 700;
  }

  &__drag-right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__size-group {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px 4px;
    border-radius: 8px;
    background: $slate-100;
  }

  &__size-icon {
    margin: 0 3px;
  }

  &__size-btn {
    min-width: 26px;
    height: 24px;
    padding: 0 6px;
    border-radius: 6px;
    border: none;
    background: transparent;
    color: $slate-600;
    font-size: 0.69rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.14s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.8);
      color: $slate-900;
    }

    &.is-active {
      background: $detran-700;
      color: #ffffff;
      box-shadow: 0 1px 3px rgba(32, 110, 59, 0.25);
    }
  }

  &__order-group {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }

  &__move-btn {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    border: none;
    background: $slate-100;
    color: $slate-700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;

    &:hover:not(:disabled) {
      background: #e8f5ec;
      color: $detran-700;
    }

    &:disabled {
      opacity: 0.35;
      cursor: default;
    }
  }

  &__resize-handle {
    position: absolute;
    top: 44px;
    right: 2px;
    bottom: 12px;
    width: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: ew-resize;
    z-index: 4;
    border-radius: 6px;
    transition: background-color 0.15s ease;

    &:hover,
    .detran-portal-slot.is-resizing & {
      background: rgba(40, 139, 74, 0.16);

      .detran-portal-slot__resize-grip {
        background: $detran-700;
        height: 44px;
      }
    }

    @media (max-width: 1199px) {
      display: none;
    }
  }

  &__resize-grip {
    width: 4px;
    height: 28px;
    border-radius: 999px;
    background: rgba(40, 139, 74, 0.45);
    transition: all 0.15s ease;
  }
}

.detran-portal-placeholder {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 18px 20px;
  border-radius: 14px;
  background: #ffffff;
  color: $slate-600;
  box-shadow: $card-elev-1;
  font-size: 0.84rem;
  font-weight: 600;
}

// ============================================================================
// SLIDE / CARROSSEL DE COMUNICADOS EM DESTAQUE (CARD BRANCO MATERIAL UI)
// ============================================================================
.detran-featured-carousel {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: $card-surface;
  border-radius: 18px;
  box-shadow: $card-elev-1;
  padding: 1.35rem 1.5rem 1.2rem;
  color: $slate-800;
  outline: none;

  &:focus-visible {
    box-shadow: 0 0 0 2px $detran-600, $card-elev-hover;
  }

  &__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  &__head-left {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
  }

  &__icon {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: #fef3c7;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__heading {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: 1.08rem;
    font-weight: 800;
    color: $slate-900;
    line-height: 1.2;
  }

  &__counter {
    display: inline-flex;
    align-items: center;
    padding: 3px 10px;
    border-radius: 999px;
    background: $slate-100;
    color: $slate-700;
    font-size: 0.72rem;
    font-weight: 700;
  }

  &__controls {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__new-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 6px 12px;
    border-radius: 10px;
    border: none;
    background: #ecfdf5;
    color: $detran-700;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;

    &:hover {
      background: #d1fae5;
    }
  }

  &__ctrl-btn {
    width: 34px;
    height: 34px;
    border-radius: 999px;
    border: none;
    background: $slate-100;
    color: $slate-700;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: background-color 0.16s ease;

    &:hover {
      background: $slate-200;
    }
  }

  &__all-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    margin-left: 6px;
    font-size: 0.78rem;
    font-weight: 700;
    color: $detran-700 !important;
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  &__viewport {
    position: relative;
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  &__dots {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 0.95rem;
  }

  &__dot {
    padding: 4px 0;
    border: none;
    background: transparent;
    cursor: pointer;
    display: inline-flex;
    align-items: center;

    &-bar {
      display: block;
      width: 20px;
      height: 5px;
      border-radius: 999px;
      background: $slate-200;
      transition: all 0.25s ease;
    }

    &:hover &-bar {
      background: $slate-400;
    }

    &.is-active &-bar {
      width: 40px;
      background: $detran-600;
    }
  }
}

.detran-featured-slide {
  position: relative;
  flex: 1 1 auto;
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(220px, 0.85fr);
  gap: 1.5rem;
  align-items: stretch;
  padding: 1.4rem 1.5rem 1.4rem 1.8rem;
  border-radius: 14px;
  background: $card-tile;
  overflow: hidden;

  &.is-critical {
    background: #fef2f2;
  }

  @media (max-width: 820px) {
    grid-template-columns: 1fr;
    padding: 1.2rem 1.2rem 1.2rem 1.4rem;
  }

  &__accent-bar {
    position: absolute;
    left: 0;
    top: 0;
    bottom: 0;
    width: 5px;
  }

  &__content {
    display: flex;
    flex-direction: column;
    gap: 0.7rem;
    min-width: 0;
    height: 100%;
  }

  &__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__star-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    background: #fef3c7;
    color: #b45309;
    font-size: 11px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }

  &__poll-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    background: #eff6ff;
    color: #1d4ed8;
    font-size: 11px;
    font-weight: 700;
  }

  &__sender {
    font-size: 0.76rem;
    font-weight: 600;
    color: $slate-600;
  }

  &__time {
    font-size: 0.74rem;
    color: $slate-500;
  }

  &__title {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: 1.32rem;
    font-weight: 800;
    line-height: 1.25;
    color: $slate-900;

    a {
      color: inherit;
      text-decoration: none;

      &:hover {
        color: $detran-700;
      }
    }
  }

  &__excerpt {
    margin: 0;
    font-size: 0.89rem;
    line-height: 1.6;
    color: $slate-600;
  }

  &__actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: auto;
    padding-top: 0.65rem;
  }

  &__cta {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 0.54rem 1.05rem;
    border-radius: 10px;
    background: $detran-700;
    color: #ffffff !important;
    font-size: 0.78rem;
    font-weight: 700;
    text-decoration: none;
    box-shadow: 0 4px 12px rgba(32, 110, 59, 0.24);
    transition: all 0.18s ease;

    &:hover {
      background: $detran-800;
      transform: translateY(-1px);
    }
  }

  &__quick-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0.52rem 0.9rem;
    border-radius: 10px;
    border: none;
    background: #ffffff;
    color: $slate-700;
    font-size: 0.76rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);

    &:hover {
      background: $slate-100;
    }
  }

  &__media {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }

  &__media-btn {
    position: relative;
    display: block;
    width: 100%;
    padding: 0;
    border: none;
    border-radius: 12px;
    overflow: hidden;
    background: $slate-100;
    cursor: zoom-in;
    box-shadow: $tile-elev-hover;

    &:hover .detran-featured-slide__img {
      transform: scale(1.03);
    }
  }

  &__img {
    display: block;
    width: 100%;
    height: 210px;
    object-fit: cover;
    transition: transform 0.28s ease;
  }

  &__zoom-chip {
    position: absolute;
    right: 10px;
    bottom: 10px;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.74);
    color: #ffffff;
    font-size: 11px;
    font-weight: 600;
  }

  &__caption {
    font-size: 0.74rem;
    color: $slate-500;
    font-style: italic;
    text-align: center;
  }

  &__visual-side {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 170px;
    padding: 1.25rem;
    border-radius: 14px;
    background: #f1f5f9;

    @media (max-width: 820px) {
      display: none;
    }
  }

  &__emblem {
    width: 82px;
    height: 82px;
    border-radius: 20px;
    background: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    box-shadow: $tile-elev-hover;
  }

  &__side-label {
    font-size: 0.78rem;
    font-weight: 700;
    color: $slate-600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    text-align: center;
  }
}

.detran-portal-ann-item__cat {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  background: #e8f5ec;
  color: $detran-700;
  font-size: 11px;
  font-weight: 700;

  &.is-critical {
    background: #dc2626;
    color: #ffffff;
  }
}

.detran-portal-ack-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0.54rem 1.05rem;
  border-radius: 10px;
  border: none;
  background: #16a34a;
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(22, 163, 74, 0.22);
  transition: all 0.18s ease;

  &:hover:not(:disabled) {
    background: #15803d;
    transform: translateY(-1px);
  }

  &.is-critical {
    background: #dc2626;
    box-shadow: 0 4px 12px rgba(220, 38, 38, 0.24);

    &:hover:not(:disabled) {
      background: #b91c1c;
    }
  }

  &.is-acked {
    background: #e8f5ec;
    color: $detran-700;
    box-shadow: none;
    cursor: default;
  }
}

// ============================================================================
// HUB DE APLICATIVOS — QUADRO EXPANSÍVEL EM DESTAQUE (CARD BRANCO MATERIAL UI)
// ============================================================================
.detran-apps-hub {
  background: $card-surface;
  border-radius: 18px;
  box-shadow: $card-elev-1;
  color: $slate-800;
  overflow: hidden;
  transition: box-shadow 0.2s ease;

  &.is-expanded {
    box-shadow: $card-elev-hover;
  }

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1rem;
    padding: 1.25rem 1.5rem;
    background: #ffffff;
    cursor: pointer;
    outline: none;
    transition: background-color 0.16s ease;

    &:hover {
      background: #f8fafc;
    }
  }

  &__head-left {
    display: flex;
    align-items: center;
    gap: 0.95rem;
    flex: 1 1 320px;
    min-width: 0;
  }

  &__icon {
    width: 46px;
    height: 46px;
    border-radius: 12px;
    background: linear-gradient(135deg, $detran-700 0%, $detran-500 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-shadow: 0 4px 12px rgba(32, 110, 59, 0.26);
  }

  &__titles {
    min-width: 0;
  }

  &__eyebrow-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 2px;
  }

  &__kicker {
    font-size: 0.7rem;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.07em;
    color: $detran-700;
  }

  &__count-pill {
    display: inline-flex;
    align-items: center;
    padding: 2px 9px;
    border-radius: 999px;
    background: #e8f5ec;
    color: $detran-700;
    font-size: 0.68rem;
    font-weight: 800;
  }

  &__title {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: 1.14rem;
    font-weight: 800;
    color: $slate-900;
    line-height: 1.25;
  }

  &__subtitle {
    margin: 3px 0 0;
    font-size: 0.8rem;
    color: $slate-600;
    line-height: 1.45;
  }

  &__head-right {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  &__admin-link,
  &__all-link {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 7px 12px;
    border-radius: 10px;
    background: $slate-100;
    color: $slate-700 !important;
    font-size: 0.75rem;
    font-weight: 700;
    text-decoration: none;
    transition: background-color 0.16s ease;

    &:hover {
      background: $slate-200;
    }
  }

  &__toggle-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border-radius: 10px;
    border: none;
    background: $detran-700;
    color: #ffffff;
    font-size: 0.78rem;
    font-weight: 700;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(32, 110, 59, 0.24);

    &:hover {
      background: $detran-800;
    }
  }

  &__chevron {
    color: #ffffff !important;
    transition: transform 0.24s ease;

    &.is-rotated {
      transform: rotate(180deg);
    }
  }

  &__collapsed-strip {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 0.85rem 1.5rem 1.1rem;
  }

  &__quick-chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 6px 13px;
    border-radius: 999px;
    background: $card-tile;
    color: $slate-800 !important;
    font-size: 0.76rem;
    font-weight: 600;
    text-decoration: none;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.06);
    transition: all 0.16s ease;

    &:hover {
      background: #e8f5ec;
      color: $detran-800 !important;
      transform: translateY(-1px);
    }

    &.is-coming-soon {
      background: #fffbeb;
      color: #92400e !important;
      cursor: not-allowed;
      opacity: 0.9;

      &:hover {
        background: #fffbeb;
        color: #92400e !important;
        transform: none;
      }
    }
  }

  &__chip-soon {
    padding: 1px 7px;
    border-radius: 999px;
    background: #fef3c7;
    color: #b45309;
    font-size: 0.65rem;
    font-weight: 800;
    text-transform: uppercase;
  }

  &__more-chip {
    display: inline-flex;
    align-items: center;
    padding: 6px 13px;
    border-radius: 999px;
    border: none;
    background: #e8f5ec;
    color: $detran-700;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;

    &:hover {
      background: #d1fae5;
    }
  }

  &__body {
    padding: 0.4rem 1.5rem 1.45rem;
  }

  &__toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 1rem;
  }

  &__filters {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  &__filter-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 6px 12px;
    border-radius: 999px;
    border: none;
    background: $slate-100;
    color: $slate-600;
    font-size: 0.75rem;
    font-weight: 700;
    cursor: pointer;
    transition: all 0.16s ease;

    &:hover {
      background: $slate-200;
      color: $slate-900;
    }

    &.is-active {
      background: #e8f5ec;
      color: $detran-700;
    }
  }

  &__filter-num {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.08);
    font-size: 0.68rem;
    font-weight: 800;
  }

  &__search-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 220px;
    padding: 6px 12px;
    border-radius: 10px;
    background: $slate-100;

    &:focus-within {
      background: #ffffff;
      box-shadow: 0 0 0 2px rgba(40, 139, 74, 0.28);
    }

    @media (max-width: 600px) {
      width: 100%;
    }
  }

  &__search-input {
    border: none;
    outline: none;
    background: transparent;
    font-size: 0.78rem;
    color: $slate-800;
    width: 100%;

    &::placeholder {
      color: $slate-400;
    }
  }

  &__search-clear {
    border: none;
    background: transparent;
    padding: 2px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(255px, 1fr));
    gap: 1rem;
  }

  &__card {
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    padding: 1.05rem 1.15rem;
    border-radius: 14px;
    background: $card-tile;
    text-decoration: none;
    color: inherit;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.05);
    transition: all 0.2s ease;

    &:hover {
      background: #ffffff;
      box-shadow: $tile-elev-hover;
      transform: translateY(-2px);
    }

    &.is-coming-soon {
      background: #f8fafc;
      cursor: not-allowed;
      opacity: 0.88;
      box-shadow: inset 0 0 0 1px rgba(217, 119, 6, 0.22), 0 1px 4px rgba(15, 23, 42, 0.04);

      &:hover {
        background: #f8fafc;
        box-shadow: inset 0 0 0 1px rgba(217, 119, 6, 0.22), 0 1px 4px rgba(15, 23, 42, 0.04);
        transform: none;
      }
    }
  }

  &__card-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  &__card-icon {
    width: 42px;
    height: 42px;
    border-radius: 11px;
    background: #e8f5ec;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &.is-direct {
      background: #eff6ff;
    }

    &.is-coming-soon {
      background: #fef3c7;
    }
  }

  &__card-body {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__card-name {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: 0.94rem;
    font-weight: 800;
    color: $slate-900;
    line-height: 1.25;
  }

  &__card-desc {
    margin: 4px 0 0;
    font-size: 0.78rem;
    line-height: 1.45;
    color: $slate-600;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  &__card-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: auto;
    padding-top: 0.5rem;
    font-size: 0.74rem;
    font-weight: 700;
    color: $detran-700;

    &.is-locked {
      color: $slate-500;
    }
  }
}

.detran-portal-app-item__badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 800;

  &.is-sso {
    background: #e8f5ec;
    color: $detran-700;
  }

  &.is-direct {
    background: #eff6ff;
    color: #1d4ed8;
  }

  &.is-coming-soon {
    background: #fef3c7;
    color: #b45309;
  }
}

// ============================================================================
// VITRINE DE CAPACIDADES (CARDS BRANCOS MATERIAL UI SEM BORDAS)
// ============================================================================
.detran-portal-showcase {
  &__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1rem;

    @media (max-width: 1100px) {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    @media (max-width: 600px) {
      grid-template-columns: 1fr;
    }
  }
}

.detran-portal-cap-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  text-align: left;
  gap: 0.75rem;
  padding: 1.25rem;
  border-radius: 16px;
  border: none;
  background: $card-surface;
  color: $slate-800;
  text-decoration: none;
  cursor: pointer;
  box-shadow: $card-elev-1;
  transition: transform 0.2s ease, box-shadow 0.2s ease;

  &:hover {
    transform: translateY(-3px);
    box-shadow: $card-elev-hover;
  }

  &__icon {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;

    &.is-emerald { background: #ecfdf5; }
    &.is-amber { background: #fef3c7; }
    &.is-blue { background: #eff6ff; }
    &.is-teal { background: #f0fdfa; }
  }

  &__body {
    flex: 1 1 auto;
  }

  &__title {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: 0.96rem;
    font-weight: 800;
    color: $slate-900;
  }

  &__desc {
    margin: 5px 0 0;
    font-size: 0.8rem;
    line-height: 1.5;
    color: $slate-600;
  }

  &__action {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-top: auto;
    padding-top: 0.25rem;
    font-size: 0.78rem;
    font-weight: 700;
    color: $detran-700;
  }
}

// ============================================================================
// PAINÉIS GERAIS (ÁREAS, RECENTES, PERFIL — CARDS BRANCOS MATERIAL UI)
// ============================================================================
.detran-portal-panel {
  background: $card-surface;
  border-radius: 18px;
  padding: 1.4rem 1.5rem;
  color: $slate-800;
  box-shadow: $card-elev-1;

  &--profile {
    background: $card-surface;
  }

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1.1rem;
  }

  &__title-group {
    display: flex;
    align-items: center;
    gap: 0.75rem;
  }

  &__icon {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: #e8f5ec;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &.is-dark {
      background: #e8f5ec;
    }
  }

  &__title {
    margin: 0;
    font-family: $font-portal-heading;
    font-size: 1.06rem;
    font-weight: 800;
    color: $slate-900;
  }

  &__count {
    padding: 4px 10px;
    border-radius: 999px;
    background: $slate-100;
    color: $slate-600;
    font-size: 0.72rem;
    font-weight: 700;
  }
}

.detran-portal-empty {
  text-align: center;
  padding: 2rem 1.25rem;
  border-radius: 14px;
  background: $card-tile;

  &--compact {
    padding: 1.4rem 1rem;
  }

  &__title {
    margin: 8px 0 4px;
    font-size: 0.92rem;
    font-weight: 700;
    color: $slate-800;
  }

  &__desc {
    margin: 0;
    font-size: 0.8rem;
    color: $slate-500;
  }
}

.detran-portal-cta-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0.5rem 1rem;
  border-radius: 10px;
  background: $detran-700;
  color: #ffffff !important;
  font-size: 0.78rem;
  font-weight: 700;
  text-decoration: none;
  box-shadow: 0 4px 12px rgba(32, 110, 59, 0.24);
}

.detran-portal-areas-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 1rem;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
}

.detran-portal-area-card {
  padding: 1.1rem 1.15rem;
  border-radius: 14px;
  background: $card-tile;
  color: inherit;
  text-decoration: none;
  box-shadow: 0 2px 6px rgba(15, 23, 42, 0.05);
  transition: transform 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease;

  &:hover {
    background: #ffffff;
    transform: translateY(-2px);
    box-shadow: $tile-elev-hover;
  }

  &__head {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  &__icon {
    width: 38px;
    height: 38px;
    border-radius: 10px;
    background: #e8f5ec;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  &__direct-info {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__title {
    margin: 0;
    font-size: 0.92rem;
    font-weight: 800;
    color: $slate-900;
  }

  &__meta {
    font-size: 0.72rem;
    color: $slate-500;
  }

  &__links {
    list-style: none;
    margin: 0.85rem 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  &__link {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border-radius: 8px;
    color: $slate-700 !important;
    font-size: 0.8rem;
    font-weight: 600;
    text-decoration: none;
    transition: background-color 0.15s ease, color 0.15s ease;

    &:hover {
      background: #e8f5ec;
      color: $detran-800 !important;
    }
  }

  &__link-text {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.detran-portal-recent-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 0.75rem;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
}

.detran-portal-recent-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0.85rem 1rem;
  border-radius: 12px;
  background: $card-tile;
  color: inherit;
  text-decoration: none;
  transition: background-color 0.16s ease, box-shadow 0.16s ease, transform 0.16s ease;

  &:hover {
    background: #ffffff;
    box-shadow: $tile-elev-hover;
    transform: translateY(-1px);
  }

  &__dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: $detran-500;
    flex-shrink: 0;
  }

  &__body {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__title {
    margin: 0;
    font-size: 0.86rem;
    font-weight: 700;
    color: $slate-900;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 3px;
    font-size: 0.72rem;
    color: $slate-500;
  }
}

.detran-portal-profile-actions {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 0.85rem;

  @media (max-width: 600px) {
    grid-template-columns: 1fr;
  }
}

.detran-portal-profile-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  text-align: left;
  padding: 0.95rem 1.05rem;
  border-radius: 14px;
  border: none;
  background: $card-tile;
  color: inherit !important;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.18s ease, box-shadow 0.18s ease, transform 0.18s ease;

  &:hover {
    background: #ffffff;
    box-shadow: $tile-elev-hover;
    transform: translateY(-2px);
  }

  &__icon {
    width: 40px;
    height: 40px;
    border-radius: 11px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    &.is-amber { background: #fef3c7; }
    &.is-emerald { background: #ecfdf5; }
    &.is-slate { background: #f1f5f9; }
    &.is-blue { background: #eff6ff; }
  }

  &__text {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;

    strong {
      font-size: 0.86rem;
      font-weight: 800;
      color: $slate-900;
    }

    span {
      font-size: 0.74rem;
      color: $slate-500;
      margin-top: 2px;
    }
  }
}

.detran-slide-fade-enter-active,
.detran-slide-fade-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.detran-slide-fade-enter {
  opacity: 0;
  transform: translateX(14px);
}

.detran-slide-fade-leave-to {
  opacity: 0;
  transform: translateX(-14px);
}

// ============================================================================
// LIGHTBOX DE MÍDIA
// ============================================================================
.detran-portal-lightbox {
  background: #0f172a !important;
  overflow: hidden;

  &__bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 16px;
    background: rgba(15, 23, 42, 0.94);
  }

  &__caption {
    font-size: 0.875rem;
    font-weight: 600;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__stage {
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    max-height: 82vh;
    cursor: zoom-out;
  }

  &__img {
    max-width: 100%;
    max-height: 76vh;
    border-radius: 8px;
    object-fit: contain;
  }
}
</style>

<style lang="scss">
@import '../scss/announcement-media';
</style>
