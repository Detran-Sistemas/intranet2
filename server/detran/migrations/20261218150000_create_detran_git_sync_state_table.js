/**
 * Detran Git Sync Checkpoint Table Migration:
 * Persists the 3-way sync baseline commit SHA, mirror timestamp, and page digest
 * inventory across container restarts so deletions never resurrect and incremental
 * sync remains 1:1 deterministic.
 */

exports.up = async knex => {
  const hasTable = await knex.schema.hasTable('detranGitSyncState')
  if (!hasTable) {
    await knex.schema.createTable('detranGitSyncState', table => {
      table.increments('id').primary()
      table.string('key', 120).notNullable().unique()
      table.string('branch', 120).notNullable().defaultTo('main')
      table.string('lastSyncedCommit', 64).nullable()
      table.string('mirroredAt', 40).nullable()
      table.text('inventoryJson', 'longtext').nullable()
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()
    })
  }
}

exports.down = async knex => {
  await knex.schema.dropTableIfExists('detranGitSyncState')
}
