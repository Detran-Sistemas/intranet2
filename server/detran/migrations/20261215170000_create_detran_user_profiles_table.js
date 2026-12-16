/**
 * Detran-MG User Profiles & Avatars Migration
 * Creates `detranUserProfiles` (extended onboarding/profile/birthday/preferences data)
 * and `detranUserAvatars` (persistent raster avatar storage fallback alongside local disk).
 * Supports both PostgreSQL and SQLite.
 */

exports.up = async knex => {
  const hasProfiles = await knex.schema.hasTable('detranUserProfiles')
  if (!hasProfiles) {
    await knex.schema.createTable('detranUserProfiles', table => {
      table.increments('id').primary()
      table.integer('userId').unsigned().notNullable().unique().references('id').inTable('users').onDelete('CASCADE')
      table.string('birthDate', 10).nullable()
      table.boolean('showBirthday').notNullable().defaultTo(true)
      table.integer('sectorId').unsigned().nullable().references('id').inTable('detranSectors').onDelete('SET NULL')
      table.string('department', 160).nullable()
      table.string('jobTitle', 160).nullable()
      table.string('phoneExtension', 40).nullable()
      table.text('bio').nullable()
      table.string('avatarUrl', 255).nullable()
      table.text('interests').nullable()
      table.text('preferredUnits').nullable()
      table.string('onboardingStatus', 20).notNullable().defaultTo('pending')
      table.string('onboardingCompletedAt', 40).nullable()
      table.string('onboardingSkippedAt', 40).nullable()
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()

      table.index(['onboardingStatus'], 'idx_detran_user_profiles_onboarding')
      table.index(['showBirthday', 'birthDate'], 'idx_detran_user_profiles_birthday')
      table.index(['sectorId'], 'idx_detran_user_profiles_sector')
    })
  }

  const hasAvatars = await knex.schema.hasTable('detranUserAvatars')
  if (!hasAvatars) {
    await knex.schema.createTable('detranUserAvatars', table => {
      table.increments('id').primary()
      table.integer('userId').unsigned().notNullable().unique().references('id').inTable('users').onDelete('CASCADE')
      table.string('filename', 120).notNullable().unique()
      table.string('mimeType', 40).notNullable()
      table.integer('fileSize').notNullable()
      table.binary('data').notNullable()
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()

      table.index(['filename'], 'idx_detran_user_avatars_filename')
    })
  }
}

exports.down = async knex => {
  await knex.schema.dropTableIfExists('detranUserAvatars')
  await knex.schema.dropTableIfExists('detranUserProfiles')
}
