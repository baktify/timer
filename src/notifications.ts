import type { Frame } from './schedule'

const displayDuration = 10_000

export function notificationPermission() {
  if (!window.isSecureContext || !('Notification' in window)) return 'unavailable'
  return Notification.permission
}

export function showCloseNotification(primary: Frame, otherFrames: readonly Frame[], onDelivery: (delivered: boolean) => void) {
  if (notificationPermission() !== 'granted') return

  try {
    const interval = primary.minutes < 60 ? `${primary.minutes} minute` : `${primary.minutes / 60} hour`
    const notice = new Notification(`${interval} candle closed`, {
      body: otherFrames.length ? `Also ${otherFrames.map(frame => frame.id).join(', ')}` : undefined,
      icon: `${import.meta.env.BASE_URL}favicon.svg`,
      requireInteraction: true,
      silent: true,
    })
    const timeout = window.setTimeout(() => notice.close(), displayDuration)
    notice.addEventListener('close', () => window.clearTimeout(timeout), { once: true })
    notice.addEventListener('show', () => onDelivery(true), { once: true })
    notice.addEventListener('error', () => {
      window.clearTimeout(timeout)
      onDelivery(false)
    }, { once: true })
    notice.addEventListener('click', () => {
      window.focus()
      notice.close()
    })
  } catch {
    onDelivery(false)
  }
}
