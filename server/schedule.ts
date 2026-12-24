import { Temporal } from '@js-temporal/polyfill'
import { z } from 'zod'
import type { Policy } from '../shared.ts'

export const startSchema = z.object({
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  date: z.iso.date(),
  timeZone: z
    .string()
    .min(1)
    .max(100)
    .refine((zone) => {
      try {
        Temporal.Now.zonedDateTimeISO(zone)
        return true
      } catch {
        return false
      }
    }),
})

// Use wall-clock minutes for anchored schedules so e.g. 16:00 stays 16:00
// across daylight saving changes. Only the first occurrence of a repeated
// minute counts. Skip nonexistent times during the spring transition.
export function nextCheck(
  policy: Pick<Policy, 'minutes' | 'start'>,
  lastCheck: number,
  from: number,
): number | null {
  const { minutes, start } = policy
  if (!minutes) return null
  if (!start) return lastCheck ? lastCheck + minutes * 60000 : 0
  const { date, time, timeZone } = start
  const first = Temporal.PlainDateTime.from(date + 'T' + time)
  const local = Temporal.Instant.fromEpochMilliseconds(from)
    .toZonedDateTimeISO(timeZone)
    .toPlainDateTime()
  const elapsed = local.since(first, { largestUnit: 'minutes' }).minutes
  const cycles = Math.max(0, Math.floor(elapsed / minutes))
  let slot = first.add({ minutes: cycles * minutes })
  while (true) {
    const instant = slot.toZonedDateTime(timeZone)
    if (instant.epochMilliseconds >= from && slot.equals(instant.toPlainDateTime()))
      return instant.epochMilliseconds
    slot = slot.add({ minutes })
  }
}
