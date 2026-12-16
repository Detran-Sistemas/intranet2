/**
 * Detran-MG Sectors Table Migration:
 * Creates `detranSectors` to store official institutional sectors/units,
 * consumed by Announcements (Setor do Emissor), Admin management (/a/sectors),
 * and the upcoming first-login onboarding flow.
 */

const INITIAL_SECTORS = [
  { name: 'Diretoria Geral', acronym: 'DG', description: 'Gabinete e Direção Geral do Detran-MG', sortOrder: 1 },
  { name: 'Assessoria de Comunicação', acronym: 'ASCOM', description: 'Comunicação Institucional e Imprensa', sortOrder: 2 },
  { name: 'Diretoria de Gestão de Pessoas', acronym: 'DGP', description: 'Recursos Humanos e Gestão de Pessoas', sortOrder: 3 },
  { name: 'Diretoria de Tecnologia da Informação', acronym: 'DTI', description: 'Sistemas, Infraestrutura e Suporte de TI', sortOrder: 4 },
  { name: 'Diretoria de Habilitação', acronym: 'DH', description: 'Processos e Normativos de CNH', sortOrder: 5 },
  { name: 'Diretoria de Veículos', acronym: 'DV', description: 'Registro, Licenciamento e Frota', sortOrder: 6 }
]

exports.up = async knex => {
  const hasTable = await knex.schema.hasTable('detranSectors')
  if (!hasTable) {
    await knex.schema.createTable('detranSectors', table => {
      table.increments('id').primary()
      table.string('name', 140).notNullable()
      table.string('acronym', 32).nullable()
      table.string('description', 255).nullable()
      table.boolean('isActive').notNullable().defaultTo(true)
      table.integer('sortOrder').notNullable().defaultTo(0)
      table.string('createdAt', 40).notNullable()
      table.string('updatedAt', 40).notNullable()

      table.index(['isActive', 'sortOrder'], 'idx_detran_sectors_active_order')
    })

    const now = new Date().toISOString()
    await knex('detranSectors').insert(
      INITIAL_SECTORS.map(item => ({
        ...item,
        isActive: true,
        createdAt: now,
        updatedAt: now
      }))
    )
  }
}

exports.down = async knex => {
  await knex.schema.dropTableIfExists('detranSectors')
}
