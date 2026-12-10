import type { TranslationJob } from './translation-job'

export interface Env {
  ASSETS: Fetcher
  DB: D1Database
  TRANSLATION_JOB: DurableObjectNamespace<TranslationJob>
  OPENCODE_API_KEY?: string
}

/** Languages readers may ask for, with the name the model is told. */
export const ALLOWED_LANGUAGES: Record<string, string> = {
  en: 'English',
  ja: 'Japanese (日本語)',
  ko: 'Korean (한국어)',
  fr: 'French (Français)',
  de: 'German (Deutsch)',
  es: 'Spanish (Español)',
}

/** One version of a post in one language. */
export interface TranslationKey {
  slug: string
  hash: string
  lang: string
}

export type JobStatus = 'translating' | 'ready' | 'failed'

export interface JobRow {
  lang: string
  status: JobStatus
  error_message: string | null
  updated_at: string
}
