/**
 * Detran-MG Announcements Migration:
 * Creates `detranAnnouncements` and `detranAnnouncementAcks` tables.
 */

exports.up = async knex => {
  const hasAnnouncements = await knex.schema.hasTable('detranAnnouncements')
  if (!hasAnnouncements) {
    await knex.schema.createTable('detranAnnouncements', table => {
      table.increments('id').primary()
      table.string('title', 255).notNullable()
      table.text('content').notNullable()
      table.string('category', 32).notNullable().defaultTo('info')
      table.string('senderLabel', 120).nullable()
      table.integer('authorId').notNullable()
      table.boolean('isActive').notNullable().defaultTo(true)
      table.string('startsAt', 40).nullable()
      table.string('endsAt', 40).nullable()
      table.string('recurrenceType', 24).notNullable().defaultTo('none')
      table.text('recurrenceConfig').nullable()
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()

      table.index(['isActive', 'category'], 'idx_detran_ann_active_cat')
      table.index(['authorId'], 'idx_detran_ann_author')
    })
  }

  const hasAcks = await knex.schema.hasTable('detranAnnouncementAcks')
  if (!hasAcks) {
    await knex.schema.createTable('detranAnnouncementAcks', table => {
      table.increments('id').primary()
      table.integer('announcementId').unsigned().notNullable()
        .references('id').inTable('detranAnnouncements').onDelete('CASCADE')
      table.integer('userId').notNullable()
      table.string('cycleKey', 32).notNullable()
      table.string('acknowledgedAt', 40).notNullable()

      table.unique(['announcementId', 'userId', 'cycleKey'], 'uq_detran_ann_ack_cycle')
      table.index(['userId', 'cycleKey'], 'idx_detran_ann_ack_user_cycle')
    })
  }
}

exports.down = async knex => {
  await knex.schema.dropTableIfExists('detranAnnouncementAcks')
  await knex.schema.dropTableIfExists('detranAnnouncements')
}
