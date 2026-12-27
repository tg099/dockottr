import timers from 'node:timers/promises'
import { TemporaryDockerError, type Engine } from './docker.ts'

function registryHost(image: string) {
  const [first, path] = image.split('/', 2)
  return path && (first.includes('.') || first.includes(':') || first === 'localhost')
    ? first
    : 'docker.io'
}

// Share retries across containers using the same tag. Bound the wait across
// the whole scan so an outage doesn't add minutes for every image.
export class RegistryChecks {
  private results = new Map<string, ReturnType<Engine['distribution']>>()
  private pausedUntil = new Map<string, number>()
  private deadline?: number
  private api: Engine
  constructor(api: Engine) {
    this.api = api
  }

  get(image: string) {
    if (!this.results.has(image)) this.results.set(image, this.lookup(image))
    return this.results.get(image)!
  }

  private async lookup(image: string) {
    const host = registryHost(image)
    for (let attempt = 0; ; attempt++) {
      // Another worker may have extended the pause while we were asleep.
      let remaining: number
      while ((remaining = (this.pausedUntil.get(host) ?? 0) - Date.now()) > 0)
        await timers.setTimeout(remaining)
      try {
        return await this.api.distribution(image)
      } catch (error) {
        if (!(error instanceof TemporaryDockerError) || attempt >= 2) throw error
        const now = Date.now()
        this.deadline ??= now + 90_000
        const delay = error.retryAfter ?? (error.limited ? 60_000 : attempt === 0 ? 5_000 : 15_000)
        if (now + delay > this.deadline) throw error
        if (error.limited) {
          const until = this.pausedUntil.get(host)
          if (until && until <= now) throw error
          this.pausedUntil.set(host, Math.max(until ?? 0, now + delay))
        } else {
          await timers.setTimeout(delay)
        }
      }
    }
  }
}
