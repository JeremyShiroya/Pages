// Time wording shared by every analytics page.

// "0 min", "40 sec", "12 min", "2 hrs 5 min"
export function formatDuration(seconds) {
  const value = Number(seconds) || 0
  if (value <= 0) return '0 min'
  if (value < 60) return `${Math.round(value)} sec`
  const minutes = Math.round(value / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `${hours} hr${hours === 1 ? '' : 's'}${minutes % 60 ? ` ${minutes % 60} min` : ''}`
}

// "0m", "40s", "12m", "1h 08m", "120h"
export function clockDuration(seconds) {
  const value = Number(seconds) || 0
  if (value <= 0) return '0m'
  if (value < 60) return `${Math.max(1, Math.round(value))}s`
  const minutes = Math.round(value / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours >= 100) return `${hours}h`
  return `${hours}h ${String(minutes % 60).padStart(2, '0')}m`
}

// The top of a time axis, in seconds: the first round step at or above the
// tallest bar, chosen so that half of it is a round number too.
const AXIS_STEPS_MINUTES = [2, 4, 10, 20, 30, 60, 120, 180, 240, 360, 480, 600, 960, 1200, 1800, 2400, 3600, 6000, 12000]
export function timeAxisTop(peakSeconds) {
  const minutes = (Number(peakSeconds) || 0) / 60
  const step = AXIS_STEPS_MINUTES.find((candidate) => candidate >= minutes)
  return (step || Math.ceil(minutes / 6000) * 6000) * 60
}

export function axisLabel(seconds) {
  const minutes = Math.round((Number(seconds) || 0) / 60)
  if (!minutes) return '0'
  if (minutes < 60) return `${minutes}m`
  const hours = minutes / 60
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)}h`
}
