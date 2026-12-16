export function getAnnouncementNotifId (ann) {
  if (!ann || !ann.id) return ''
  return `ann-${ann.id}-${ann.cycleKey || 'single'}`
}

export function buildAnnouncementNotificationItem (ann) {
  if (!ann || !ann.id) return null
  const isUrgentMax = ann.category === 'urgent_max'
  const requireAck = Boolean(ann.requireAck || isUrgentMax)
  const acknowledged = Boolean(ann.acknowledged)
  return {
    id: getAnnouncementNotifId(ann),
    announcementId: ann.id,
    type: 'announcement',
    state: 'announcement',
    category: ann.category || 'info',
    title: ann.title || 'Comunicado Institucional',
    senderLabel: ann.senderLabel || 'Comunicação Interna',
    senderRole: ann.senderRole || '',
    requireAck,
    acknowledged,
    isFeatured: Boolean(ann.isFeatured),
    href: `/comunicados#comunicado-${ann.id}`,
    createdAt: ann.createdAt || null,
    updatedAt: ann.updatedAt || ann.createdAt || null,
    isPending: Boolean(requireAck && !acknowledged)
  }
}

export function isNotificationItemRead (item, readMap = {}) {
  if (!item || !item.id) return true
  if (item.type === 'announcement' && item.acknowledged) {
    return true
  }
  const map = readMap && typeof readMap === 'object' ? readMap : {}
  const readTimestamp = map[item.id]
  if (!readTimestamp) return false
  if (item.updatedAt) {
    return new Date(readTimestamp).getTime() >= new Date(item.updatedAt).getTime()
  }
  return true
}

export function mergeNotificationItems ({ pendingTasks = [], recentTasks = [], announcements = [] } = {}) {
  const workflowMap = new Map()
  for (const t of (Array.isArray(pendingTasks) ? pendingTasks : [])) {
    if (t && t.id) {
      workflowMap.set(`wf-${t.id}`, { ...t, type: t.type || 'workflow', isPending: true })
    }
  }
  for (const t of (Array.isArray(recentTasks) ? recentTasks : [])) {
    if (t && t.id && !workflowMap.has(`wf-${t.id}`)) {
      workflowMap.set(`wf-${t.id}`, { ...t, type: t.type || 'workflow', isPending: false })
    }
  }

  const annItems = []
  const seenAnn = new Set()
  for (const ann of (Array.isArray(announcements) ? announcements : [])) {
    if (!ann || ann.isActive === false || ann.currentlyActive === false) continue
    const built = buildAnnouncementNotificationItem(ann)
    if (built && !seenAnn.has(built.id)) {
      seenAnn.add(built.id)
      annItems.push(built)
    }
  }

  const merged = [...annItems, ...Array.from(workflowMap.values())]
  merged.sort((a, b) => {
    const aCrit = a.type === 'announcement' && a.category === 'urgent_max' && !a.acknowledged ? 1 : 0
    const bCrit = b.type === 'announcement' && b.category === 'urgent_max' && !b.acknowledged ? 1 : 0
    if (aCrit !== bCrit) return bCrit - aCrit
    return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)
  })
  return merged
}

export function filterMergedNotifications (items = [], notifTab = 0) {
  if (!Array.isArray(items)) return []
  if (notifTab === 1) {
    return items.filter(t => t && t.type === 'announcement')
  }
  if (notifTab === 2) {
    return items.filter(t => t && t.type !== 'announcement' && t.state !== 'published')
  }
  if (notifTab === 3) {
    return items.filter(t => t && t.type !== 'announcement' && (t.state === 'published' || t.type === 'news'))
  }
  return items
}

export function countUnreadNotifications (items = [], readMap = {}) {
  if (!Array.isArray(items)) return 0
  return items.filter(item => (
    (item && (item.type === 'announcement' || item.isPending)) &&
    !isNotificationItemRead(item, readMap)
  )).length
}

export function countUnreadAnnouncements (items = [], readMap = {}) {
  if (!Array.isArray(items)) return 0
  return items.filter(item => (
    item &&
    item.type === 'announcement' &&
    !isNotificationItemRead(item, readMap)
  )).length
}
