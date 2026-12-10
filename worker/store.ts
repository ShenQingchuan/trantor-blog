import type { JobRow, JobStatus, TranslationKey } from './types'

const RATE_LIMIT_MAX_PER_HOUR = 10
/** A running job that has not moved for this long was lost; its post can be translated again. */
const STALE_JOB_MS = 15 * 60_000
/** D1 binds at most 100 parameters per statement. */
const HASHES_PER_QUERY = 90

function chunks<T>(items: readonly T[], size: number): T[][] {
  const result: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size))
  }
  return result
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ')
}

export function isStaleJob(row: Pick<JobRow, 'status' | 'updated_at'>): boolean {
  const updated = Date.parse(row.updated_at)
  return row.status === 'translating' && Number.isFinite(updated) && Date.now() - updated > STALE_JOB_MS
}

/** The translated texts of `lang` among `hashes`, by hash. */
export async function loadSegmentTexts(db: D1Database, lang: string, hashes: readonly string[]): Promise<Map<string, string>> {
  const texts = new Map<string, string>()
  for (const part of chunks(hashes, HASHES_PER_QUERY)) {
    const { results } = await db.prepare(
      `SELECT hash, text FROM segment_translations WHERE lang = ? AND hash IN (${placeholders(part.length)})`,
    ).bind(lang, ...part).all<{ hash: string, text: string }>()
    for (const row of results) {
      texts.set(row.hash, row.text)
    }
  }
  return texts
}

/** How many of `hashes` each language has translated. */
export async function countSegmentsByLang(db: D1Database, hashes: readonly string[]): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  for (const part of chunks(hashes, HASHES_PER_QUERY)) {
    const { results } = await db.prepare(
      `SELECT lang, COUNT(*) AS n FROM segment_translations WHERE hash IN (${placeholders(part.length)}) GROUP BY lang`,
    ).bind(...part).all<{ lang: string, n: number }>()
    for (const row of results) {
      counts.set(row.lang, (counts.get(row.lang) ?? 0) + row.n)
    }
  }
  return counts
}

export async function saveSegmentTexts(
  db: D1Database,
  lang: string,
  model: string,
  segments: readonly { hash: string, text: string }[],
): Promise<void> {
  if (segments.length === 0) {
    return
  }
  const now = new Date().toISOString()
  const statement = db.prepare(
    `INSERT INTO segment_translations (lang, hash, text, model, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(lang, hash) DO UPDATE SET text = excluded.text, model = excluded.model, updated_at = excluded.updated_at`,
  )
  await db.batch(segments.map(segment => statement.bind(lang, segment.hash, segment.text, model, now)))
}

export async function listJobs(db: D1Database, slug: string, hash: string): Promise<JobRow[]> {
  const { results } = await db.prepare(
    'SELECT lang, status, error_message, updated_at FROM translation_jobs WHERE slug = ? AND content_hash = ?',
  ).bind(slug, hash).all<JobRow>()
  return results
}

export async function getJob(db: D1Database, key: TranslationKey): Promise<JobRow | null> {
  return await db.prepare(
    'SELECT lang, status, error_message, updated_at FROM translation_jobs WHERE slug = ? AND content_hash = ? AND lang = ?',
  ).bind(key.slug, key.hash, key.lang).first<JobRow>()
}

/** Records the job's status; a running job calls it as it makes progress, so it does not look lost. */
export async function setJobStatus(db: D1Database, key: TranslationKey, status: JobStatus, message: string | null = null): Promise<void> {
  await db.prepare(
    `INSERT INTO translation_jobs (slug, content_hash, lang, status, error_message, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(slug, content_hash, lang)
     DO UPDATE SET status = excluded.status, error_message = excluded.error_message, updated_at = excluded.updated_at`,
  ).bind(key.slug, key.hash, key.lang, status, message, new Date().toISOString()).run()
}

/** Counts one translation request against the caller's hourly budget; returns false when it is spent. */
export async function consumeRateLimit(db: D1Database, request: Request): Promise<boolean> {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown'
  const hourBucket = Math.floor(Date.now() / 3_600_000)
  const bucketKey = `${ip}:${hourBucket}`
  const expiresAt = (hourBucket + 1) * 3600

  const row = await db.prepare(
    'SELECT count FROM rate_limits WHERE bucket_key = ?',
  ).bind(bucketKey).first<{ count: number }>()
  if ((row?.count ?? 0) >= RATE_LIMIT_MAX_PER_HOUR) {
    return false
  }

  await db.prepare(
    `INSERT INTO rate_limits (bucket_key, count, expires_at)
     VALUES (?, 1, ?)
     ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1`,
  ).bind(bucketKey, expiresAt).run()
  return true
}
