import { useSyncExternalStore } from 'react'
import { english } from './english.ts'
import { englishMessage } from '../server/language.ts'

type Language = 'de' | 'en'
type Preference = Language | 'system'

function parse(value: string | null): Preference {
  return value === 'de' || value === 'en' ? value : 'system'
}

export function resolveLanguage(choice: Preference, languages: readonly string[]): Language {
  if (choice !== 'system') return choice
  for (const tag of languages) {
    const base = tag.split('-')[0].toLowerCase()
    if (base === 'de' || base === 'en') return base
  }
  return 'en'
}

function read() {
  try {
    return parse(window.localStorage.getItem('language'))
  } catch {
    return 'system'
  }
}

export let preference: Preference = 'system'
export let language: Language = 'de'
export let locale = 'de-DE'
const listeners = new Set<() => void>()

function apply(choice: Preference) {
  preference = choice
  language = resolveLanguage(
    choice,
    navigator.languages?.length ? navigator.languages : [navigator.language],
  )
  locale = language === 'de' ? 'de-DE' : 'en-GB'
  document.documentElement.lang = language
  for (const listener of listeners) listener()
}

if (typeof window !== 'undefined') {
  apply(read())
  window.addEventListener('languagechange', () => apply(preference))
  window.addEventListener('storage', (event) => {
    if (event.key === 'language' || event.key === null) apply(read())
  })
}

export function chooseLanguage(value: string) {
  const choice = parse(value)
  try {
    window.localStorage.setItem('language', choice)
  } catch {
    // The preference still works for the current page with storage disabled.
  }
  apply(choice)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Subscribe at the root so changing languages keeps form inputs and open views intact.
export function useLanguage() {
  return useSyncExternalStore(subscribe, () => preference + '/' + language)
}

// One argument per placeholder. Substitutions can contain arbitrary names, including "$&" and "{}".
type Values<S extends string> = S extends `${string}{}${infer Rest}`
  ? [string | number, ...Values<Rest>]
  : []
export function tr<Key extends keyof typeof english>(key: Key, ...values: Values<Key>): string {
  const pattern = language === 'en' ? english[key] : key
  let index = 0
  return values.length ? pattern.replaceAll('{}', () => String(values[index++])) : pattern
}

export function containerCount(count: number) {
  return count + ' ' + (language === 'de' ? 'Container' : count === 1 ? 'container' : 'containers')
}

export function msg(text = ''): string {
  return language === 'en' ? englishMessage(text) : text
}
