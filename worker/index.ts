import type { TranslationListResponse, TranslationRequestBody, TranslationResponse, TranslationSourceDocument } from '@kawapress/preset-iori/translation'
import type { Env, TranslationKey } from './types'
import { distinctHashes, loadSource, readProgress } from './sources'
import { consumeRateLimit, countSegmentsByLang, getJob, isStaleJob, listJobs } from './store'
import { translationJobName } from './translation-job'
import { ALLOWED_LANGUAGES } from './types'

export { TranslationJob } from './translation-job'

function json(data: TranslationResponse | TranslationListResponse | { status: 'error', message: string }, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

function failure(message: string, status: number): Response {
  return json({ status: 'error', message }, status)
}

function sanitizeSlug(raw: string | null | undefined): string | null {
  if (!raw) {
    return null
  }
  const slug = raw.trim().replace(/^\/+|\/+$/g, '')
  if (!slug || slug.includes('..') || /[\\?#%\0]/.test(slug) || slug.length > 200) {
    return null
  }
  return slug
}

/** The translation of `source` into `lang` as far as it goes, and whether a job still runs. */
async function translationState(env: Env, source: TranslationSourceDocument, lang: string): Promise<TranslationResponse> {
  const key: TranslationKey = { slug: source.slug, hash: source.hash, lang }
  const [progress, job] = await Promise.all([readProgress(env.DB, source, lang), getJob(env.DB, key)])
  if (progress.missing.length === 0) {
    return { status: 'ready', lang, segments: progress.segments }
  }
  if (job?.status === 'translating' && !isStaleJob(job)) {
    return { status: 'translating', lang, segments: progress.segments, total: progress.total }
  }
  if (job?.status === 'failed') {
    return { status: 'error', lang, ...(job.error_message ? { message: job.error_message } : {}) }
  }
  return { status: 'missing', lang }
}

/** GET /api/translations?slug=<slug> -> languages that are complete or running. */
async function handleList(env: Env, url: URL): Promise<Response> {
  const slug = sanitizeSlug(url.searchParams.get('slug'))
  if (!slug) {
    return failure('Invalid slug', 400)
  }
  const source = await loadSource(env.ASSETS, url.origin, slug)
  if (!source) {
    return json({ slug, available: [], pending: [] })
  }
  const hashes = distinctHashes(source)
  const [counts, jobs] = await Promise.all([countSegmentsByLang(env.DB, hashes), listJobs(env.DB, slug, source.hash)])
  const available = [...counts].filter(([, count]) => count === hashes.length).map(([lang]) => lang)
  const pending = jobs
    .filter(job => job.status === 'translating' && !isStaleJob(job) && !available.includes(job.lang))
    .map(job => job.lang)
  return json({ slug, available, pending })
}

/** GET /api/translations/:lang?slug=<slug> -> the translation so far. */
async function handleGet(env: Env, url: URL, lang: string): Promise<Response> {
  const slug = sanitizeSlug(url.searchParams.get('slug'))
  if (!slug || !ALLOWED_LANGUAGES[lang]) {
    return failure('Invalid slug or unsupported language', 400)
  }
  const source = await loadSource(env.ASSETS, url.origin, slug)
  if (!source) {
    return json({ status: 'missing', lang }, 404)
  }
  return json(await translationState(env, source, lang))
}

/** POST /api/translations { slug, lang } -> hands the translation to its Durable Object. */
async function handleCreate(env: Env, url: URL, request: Request): Promise<Response> {
  let body: Partial<TranslationRequestBody>
  try {
    body = await request.json() as Partial<TranslationRequestBody>
  }
  catch {
    return failure('Invalid JSON body', 400)
  }
  const slug = sanitizeSlug(body.slug)
  const lang = body.lang?.toLowerCase().trim()
  if (!slug || !lang || !ALLOWED_LANGUAGES[lang]) {
    return failure('Invalid slug or unsupported language', 400)
  }
  const source = await loadSource(env.ASSETS, url.origin, slug)
  if (!source) {
    return failure('Post not found', 404)
  }

  const state = await translationState(env, source, lang)
  if (state.status === 'ready' || state.status === 'translating') {
    return json(state, state.status === 'ready' ? 200 : 202)
  }
  if (!env.OPENCODE_API_KEY) {
    return failure('Translation service is not configured yet (missing OPENCODE_API_KEY).', 503)
  }
  if (!await consumeRateLimit(env.DB, request)) {
    return failure('Too many translation requests. Please try again later.', 429)
  }

  const key: TranslationKey = { slug, hash: source.hash, lang }
  const job = env.TRANSLATION_JOB.get(env.TRANSLATION_JOB.idFromName(translationJobName(key)))
  await job.start(source, lang)
  return json(await translationState(env, source, lang), 202)
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/translations')) {
      return env.ASSETS.fetch(request)
    }

    if (url.pathname === '/api/translations') {
      if (request.method === 'GET') {
        return handleList(env, url)
      }
      if (request.method === 'POST') {
        return handleCreate(env, url, request)
      }
    }

    const langMatch = url.pathname.match(/^\/api\/translations\/([a-z-]+)$/i)
    if (request.method === 'GET' && langMatch) {
      return handleGet(env, url, langMatch[1]!.toLowerCase())
    }

    return failure('Not found', 404)
  },
} satisfies ExportedHandler<Env>
