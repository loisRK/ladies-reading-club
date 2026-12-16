import { en } from './en'
import { ko, type MessageKey } from './ko'

export type Locale = 'ko' | 'en'
export type { MessageKey }

const dictionaries: Record<Locale, Record<MessageKey, string>> = { ko, en }

export function pickLocale(language: string | undefined): Locale {
  return language?.toLowerCase().startsWith('en') ? 'en' : 'ko'
}

export function currentLocale(): Locale {
  return pickLocale(navigator.language)
}

export function t(
  key: MessageKey,
  vars?: Record<string, string | number>,
  locale: Locale = currentLocale(),
): string {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (match, name: string) =>
    vars?.[name] !== undefined ? String(vars[name]) : match,
  )
}
