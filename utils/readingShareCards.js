import { localDay } from '~/composables/useBookAnalytics'
import { formatDuration } from '~/utils/analyticsFormat'
import { SHARE_CARDS } from '~/utils/shareCards'

const secondsOf = (day) => (Number(day?.read) || 0) + (Number(day?.listened) || 0)

// The reading cards for a book, from its analytics record. Finished is offered
// only for a finished book. The other two say why when there is nothing to
// share yet.
export function readingShareCards({ book, activity, completed = false, finishedAt = null, today = new Date() }) {
  const days = activity?.days || {}
  const total = Object.values(days).reduce((sum, day) => sum + secondsOf(day), 0)
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 6 + index)
    const seconds = secondsOf(days[localDay(date)])
    return {
      seconds,
      // Under half a minute still counts as a day with reading.
      minutes: seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0,
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
    }
  })
  const weekSeconds = week.reduce((sum, day) => sum + day.seconds, 0)
  const pages = Math.max(0, Math.round(Number(book?.pages) || 0))
  const progress = completed ? 100 : Math.min(99, Math.max(0, Number(book?.progress) || 0))
  const finished = finishedAt ? new Date(finishedAt) : null

  return [
    ...(completed ? [{
      id: 'finished',
      label: SHARE_CARDS.finished.label,
      data: {
        pages,
        timeLabel: total >= 60 ? formatDuration(total) : '',
        finishedLabel: finished && Number.isFinite(finished.getTime())
          ? finished.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
          : '',
      },
      unavailable: '',
    }] : []),
    {
      id: 'pages',
      label: SHARE_CARDS.pages.label,
      data: { pages, progress },
      unavailable: progress > 0 ? '' : 'You can share this card once you start reading.',
    },
    {
      id: 'week',
      label: SHARE_CARDS.week.label,
      data: { week, weekLabel: formatDuration(weekSeconds) },
      unavailable: weekSeconds > 0 ? '' : 'No reading or listening in the last 7 days.',
    },
  ]
}
