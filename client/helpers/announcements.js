export const CATEGORY_META = {
  urgent_max: {
    label: 'Extremamente Urgente',
    shortLabel: 'Extremamente Urgente',
    color: '#b91c1c',
    accent: '#ef4444',
    bg: '#fef2f2',
    iconBg: '#fee2e2',
    border: '#fecaca',
    dot: '#ef4444',
    icon: 'mdi-alarm-light'
  },
  urgent: {
    label: 'Oficial / Urgente',
    shortLabel: 'Oficial',
    color: '#b45309',
    accent: '#f59e0b',
    bg: '#fffbeb',
    iconBg: '#fef3c7',
    border: '#fde68a',
    dot: '#f59e0b',
    icon: 'mdi-alert-circle-outline'
  },
  ti: {
    label: 'TI & Sistemas',
    shortLabel: 'TI & Sistemas',
    color: '#1d4ed8',
    accent: '#3b82f6',
    bg: '#eff6ff',
    iconBg: '#dbeafe',
    border: '#bfdbfe',
    dot: '#3b82f6',
    icon: 'mdi-desktop-classic'
  },
  rh: {
    label: 'RH & Gestão de Pessoas',
    shortLabel: 'RH',
    color: '#206e3b',
    accent: '#33a65b',
    bg: '#f2fbf5',
    iconBg: '#e1f6e8',
    border: '#c3ebce',
    dot: '#33a65b',
    icon: 'mdi-account-group-outline'
  },
  event: {
    label: 'Eventos & Clima',
    shortLabel: 'Eventos',
    color: '#206e3b',
    accent: '#288b4a',
    bg: '#f2fbf5',
    iconBg: '#e1f6e8',
    border: '#c3ebce',
    dot: '#288b4a',
    icon: 'mdi-calendar-star'
  },
  info: {
    label: 'Informativo',
    shortLabel: 'Informativo',
    color: '#206e3b',
    accent: '#33a65b',
    bg: '#f2fbf5',
    iconBg: '#e1f6e8',
    border: '#c3ebce',
    dot: '#33a65b',
    icon: 'mdi-information-outline'
  }
}

export const RECURRENCE_LABELS = {
  none: 'Publicação Única',
  daily: 'Diário',
  weekly: 'Semanal',
  monthly: 'Mensal'
}

export const REACTION_EMOJIS = ['👍', '👏', '👀']

export const WEEKDAY_OPTIONS = [
  { value: 1, label: 'Seg' },
  { value: 2, label: 'Ter' },
  { value: 3, label: 'Qua' },
  { value: 4, label: 'Qui' },
  { value: 5, label: 'Sex' },
  { value: 6, label: 'Sáb' },
  { value: 0, label: 'Dom' }
]

const WEEKDAY_MAP = WEEKDAY_OPTIONS.reduce((acc, w) => {
  acc[w.value] = w.label
  return acc
}, {})

export function getCategoryMeta(category) {
  return CATEGORY_META[category] || CATEGORY_META.info
}

export function getRecurrenceLabel(recurrenceType) {
  return RECURRENCE_LABELS[recurrenceType] || RECURRENCE_LABELS.none
}

export function getInitials(name) {
  const parts = String(name || 'AS').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'AS'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase()
}

export function formatSenderBadge(item) {
  if (!item) return ''
  const label = item.senderLabel || 'Comunicação Interna'
  return item.category === 'urgent_max' ? `${label}` : label
}

export function formatRelativeTime(iso) {
  if (!iso) return ''
  const dt = new Date(iso)
  if (Number.isNaN(dt.getTime())) return ''
  const diffMs = Date.now() - dt.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'Agora mesmo'
  if (diffMin < 60) return `Há ${diffMin} min`
  const now = new Date()
  const isToday = dt.toDateString() === now.toDateString()
  const hhmm = dt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  if (isToday) return `Hoje às ${hhmm}`
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (dt.toDateString() === yesterday.toDateString()) return `Ontem às ${hhmm}`
  return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function formatRecurrenceSummary(item) {
  if (!item || !item.recurrenceType || item.recurrenceType === 'none') {
    return ''
  }
  const cfg = item.recurrenceConfig || {}
  const timeSuffix = (cfg.startTime || cfg.endTime) ?
    ` • ${cfg.startTime || '00:00'}–${cfg.endTime || '23:59'}` :
    ''

  if (item.recurrenceType === 'daily') {
    return `Diário${timeSuffix}`
  }
  if (item.recurrenceType === 'weekly') {
    const days = Array.isArray(cfg.daysOfWeek) ?
      cfg.daysOfWeek.map(d => WEEKDAY_MAP[d]).filter(Boolean) :
      []
    const dayStr = days.length > 0 ? ` (${days.join(', ')})` : ''
    return `Semanal${dayStr}${timeSuffix}`
  }
  if (item.recurrenceType === 'monthly') {
    const dom = Number(cfg.dayOfMonth) || 1
    return `Mensal (dia ${dom})${timeSuffix}`
  }
  return getRecurrenceLabel(item.recurrenceType)
}

export function computeExpiryFromPreset(preset) {
  const now = new Date()
  if (preset === 'today') {
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59)
    return end.toISOString()
  }
  if (preset === '3d') {
    return new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000).toISOString()
  }
  if (preset === '7d') {
    return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString()
  }
  return null
}
