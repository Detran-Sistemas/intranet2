/**
 * Detran-MG Apps Migration:
 * Adds `isComingSoon` boolean column to `detranApps` for applications still
 * in development ("Em breve") that must stay blocked from user access.
 */

exports.up = async knex => {
  const hasApps = await knex.schema.hasTable('detranApps')
  if (!hasApps) {
    return
  }

  const hasCol = await knex.schema.hasColumn('detranApps', 'isComingSoon')
  if (!hasCol) {
    await knex.schema.table('detranApps', table => {
      table.boolean('isComingSoon').notNullable().defaultTo(false)
    })
  }
}

exports.down = async knex => {
  const hasApps = await knex.schema.hasTable('detranApps')
  if (!hasApps) {
    return
  }

  const hasCol = await knex.schema.hasColumn('detranApps', 'isComingSoon')
  if (hasCol) {
    await knex.schema.table('detranApps', table => {
      table.dropColumn('isComingSoon')
    })
  }
}
