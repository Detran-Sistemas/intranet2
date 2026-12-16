/**
 * Detran-MG Institutional Sectors Service
 * Validation, formatting, and serialization helpers for `detranSectors`.
 */

function formatSectorLabel(sector) {
  if (!sector) return ''
  const name = String(sector.name || '').trim()
  const acronym = String(sector.acronym || '').trim()
  if (!name) return acronym
  if (!acronym) return name
  if (name.toLowerCase().includes(acronym.toLowerCase())) {
    return name
  }
  return `${name} (${acronym})`
}

function validateAndSanitizeSectorInput(payload = {}) {
  const name = typeof payload.name === 'string' ? payload.name.trim() : ''
  if (name.length < 2 || name.length > 140) {
    throw new Error('Informe o nome do setor (entre 2 e 140 caracteres).')
  }

  const rawAcronym = typeof payload.acronym === 'string' ? payload.acronym.trim() : ''
  if (rawAcronym.length > 32) {
    throw new Error('A sigla do setor deve ter no máximo 32 caracteres.')
  }
  const acronym = rawAcronym ? rawAcronym.toUpperCase() : null

  const rawDescription = typeof payload.description === 'string' ? payload.description.trim() : ''
  const description = rawDescription ? rawDescription.slice(0, 255) : null

  const parsedOrder = Number(payload.sortOrder)
  const sortOrder = Number.isInteger(parsedOrder) && parsedOrder >= 0 ? parsedOrder : 0

  const isActive = payload.isActive === undefined ? true : Boolean(payload.isActive)

  return {
    name,
    acronym,
    description,
    sortOrder,
    isActive
  }
}

function serializeSector(row) {
  if (!row) return null
  return {
    id: Number(row.id),
    name: String(row.name || '').trim(),
    acronym: row.acronym ? String(row.acronym).trim() : '',
    displayName: formatSectorLabel(row),
    description: row.description ? String(row.description).trim() : '',
    isActive: Boolean(row.isActive),
    sortOrder: Number(row.sortOrder || 0),
    createdAt: row.createdAt || null,
    updatedAt: row.updatedAt || null
  }
}

module.exports = {
  formatSectorLabel,
  validateAndSanitizeSectorInput,
  serializeSector
}
