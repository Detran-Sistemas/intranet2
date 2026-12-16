/**
 * Detran-MG Announcements Featured Slide Migration:
 * Adds `isFeatured` boolean column to `detranAnnouncements` so publishers can
 * pin/highlight announcements in the Home institutional featured slider.
 */

exports.up = async knex => {
  const hasIsFeatured = await knex.schema.hasColumn('detranAnnouncements', 'isFeatured')
  if (!hasIsFeatured) {
    await knex.schema.alterTable('detranAnnouncements', table => {
      table.boolean('isFeatured').notNullable().defaultTo(false)
    })
  }
}

exports.down = async knex => {
  const hasIsFeatured = await knex.schema.hasColumn('detranAnnouncements', 'isFeatured')
  if (hasIsFeatured) {
    await knex.schema.alterTable('detranAnnouncements', table => {
      table.dropColumn('isFeatured')
    })
  }
}
