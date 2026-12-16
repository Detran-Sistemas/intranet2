/**
 * Detran-MG Home Portal Layout Migration:
 * Adds `homeLayout` JSON text column to `detranPortalSettings` so administrators
 * can persist the custom ordering of Home blocks for all users.
 */

exports.up = async knex => {
  const hasCol = await knex.schema.hasColumn('detranPortalSettings', 'homeLayout')
  if (!hasCol) {
    await knex.schema.alterTable('detranPortalSettings', table => {
      table.text('homeLayout').nullable()
    })
  }
}

exports.down = async knex => {
  const hasCol = await knex.schema.hasColumn('detranPortalSettings', 'homeLayout')
  if (hasCol) {
    await knex.schema.alterTable('detranPortalSettings', table => {
      table.dropColumn('homeLayout')
    })
  }
}
