/**
 * Detran-MG Announcements Enhancement Migration (Prototype Alignment):
 * Adds `senderRole`, `requireAck`, `pollOptions` to `detranAnnouncements`
 * and creates `detranAnnouncementReactions` and `detranAnnouncementVotes`.
 */

exports.up = async knex => {
  const hasSenderRole = await knex.schema.hasColumn('detranAnnouncements', 'senderRole')
  const hasRequireAck = await knex.schema.hasColumn('detranAnnouncements', 'requireAck')
  const hasPollOptions = await knex.schema.hasColumn('detranAnnouncements', 'pollOptions')

  if (!hasSenderRole || !hasRequireAck || !hasPollOptions) {
    await knex.schema.alterTable('detranAnnouncements', table => {
      if (!hasSenderRole) table.string('senderRole', 140).nullable()
      if (!hasRequireAck) table.boolean('requireAck').notNullable().defaultTo(false)
      if (!hasPollOptions) table.text('pollOptions').nullable()
    })
  }

  const hasReactions = await knex.schema.hasTable('detranAnnouncementReactions')
  if (!hasReactions) {
    await knex.schema.createTable('detranAnnouncementReactions', table => {
      table.increments('id').primary()
      table.integer('announcementId').unsigned().notNullable()
        .references('id').inTable('detranAnnouncements').onDelete('CASCADE')
      table.integer('userId').notNullable()
      table.string('emoji', 16).notNullable()
      table.string('createdAt', 40).notNullable()

      table.unique(['announcementId', 'userId', 'emoji'], 'uq_detran_ann_reaction')
      table.index(['announcementId'], 'idx_detran_ann_reaction_ann')
    })
  }

  const hasVotes = await knex.schema.hasTable('detranAnnouncementVotes')
  if (!hasVotes) {
    await knex.schema.createTable('detranAnnouncementVotes', table => {
      table.increments('id').primary()
      table.integer('announcementId').unsigned().notNullable()
        .references('id').inTable('detranAnnouncements').onDelete('CASCADE')
      table.integer('userId').notNullable()
      table.string('optionId', 40).notNullable()
      table.string('votedAt', 40).notNullable()

      table.unique(['announcementId', 'userId'], 'uq_detran_ann_vote_user')
      table.index(['announcementId'], 'idx_detran_ann_vote_ann')
    })
  }
}

exports.down = async knex => {
  await knex.schema.dropTableIfExists('detranAnnouncementVotes')
  await knex.schema.dropTableIfExists('detranAnnouncementReactions')
}
