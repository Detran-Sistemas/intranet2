/**
 * Detran-MG Apps & Portal Settings Migration:
 * Creates `detranApps` and `detranPortalSettings` tables.
 */

exports.up = async knex => {
  const hasApps = await knex.schema.hasTable('detranApps')
  if (!hasApps) {
    await knex.schema.createTable('detranApps', table => {
      table.increments('id').primary()
      table.string('slug', 80).notNullable().unique()
      table.string('nome', 120).notNullable()
      table.string('descricao', 255).nullable()
      table.string('icone', 80).notNullable().defaultTo('mdi-application')
      table.string('url', 500).notNullable()
      table.string('authType', 16).notNullable().defaultTo('sso')
      table.boolean('openInNewTab').notNullable().defaultTo(true)
      table.text('allowedGroups').nullable()
      table.integer('sortOrder').notNullable().defaultTo(0)
      table.boolean('isActive').notNullable().defaultTo(true)
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()

      table.index(['isActive', 'sortOrder'], 'idx_detran_apps_active_order')
    })
  }

  const hasPortalSettings = await knex.schema.hasTable('detranPortalSettings')
  if (!hasPortalSettings) {
    await knex.schema.createTable('detranPortalSettings', table => {
      table.increments('id').primary()
      table.string('key', 64).notNullable().unique()
      table.string('welcomeTitle', 200).nullable()
      table.text('welcomeSubtitle').nullable()
      table.boolean('appsSeeded').notNullable().defaultTo(false)
      table.integer('updatedBy').nullable()
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()
    })
  }
}

exports.down = async knex => {
  await knex.schema.dropTableIfExists('detranPortalSettings')
  await knex.schema.dropTableIfExists('detranApps')
}
