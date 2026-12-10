import type { TranslatedSegments, TranslationSegment, TranslationSourceDocument } from '@kawapress/preset-iori/translation'
import { translationSourceFile } from '@kawapress/preset-iori/translation'
import { loadSegmentTexts } from './store'

/** The segments of a post the build wrote, or `null` when the post does not exist. */
export async function loadSource(assets: Fetcher, origin: string, slug: string): Promise<TranslationSourceDocument | null> {
  const res = await assets.fetch(new URL(`/${translationSourceFile(slug)}`, origin))
  return res.ok ? await res.json() as TranslationSourceDocument : null
}

/** Every distinct segment hash of a post; a text that repeats, such as a title repeated as a heading, counts once. */
export function distinctHashes(source: TranslationSourceDocument): string[] {
  return [...new Set(source.segments.map(segment => segment.hash))]
}

export interface Progress {
  /** Translated segment texts by segment ID. */
  segments: TranslatedSegments
  /** Segments with no translation yet, one per distinct text. */
  missing: TranslationSegment[]
  total: number
}

/** What of `source` is translated into `lang`, reusing any segment translated before. */
export async function readProgress(db: D1Database, source: TranslationSourceDocument, lang: string): Promise<Progress> {
  const texts = await loadSegmentTexts(db, lang, distinctHashes(source))
  const segments: TranslatedSegments = {}
  const missing = new Map<string, TranslationSegment>()
  for (const segment of source.segments) {
    const text = texts.get(segment.hash)
    if (text === undefined) {
      missing.set(segment.hash, missing.get(segment.hash) ?? segment)
    }
    else {
      segments[segment.id] = text
    }
  }
  return { segments, missing: [...missing.values()], total: source.segments.length }
}
