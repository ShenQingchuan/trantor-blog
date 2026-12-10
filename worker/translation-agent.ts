import type { TranslationSegment, TranslationSourceDocument } from '@kawapress/preset-iori/translation'
import type { TranslationKey } from './types'
import { createModels } from '@earendil-works/pi-ai'
import { opencodeGoProvider } from '@earendil-works/pi-ai/providers/opencode-go'
import { createRegistry, defineExtension, defineTool, section } from '@earendil-works/pi-durable'
import { arr, obj, str } from '@earendil-works/pi-schema'
import { checkTranslatedSegment } from '@kawapress/preset-iori/translation'
import { readProgress } from './sources'
import { saveSegmentTexts, setJobStatus } from './store'
import { ALLOWED_LANGUAGES } from './types'

export const MODEL = { provider: 'opencode-go', modelId: 'deepseek-v4.1-flash' } as const
const MODEL_NAME = `${MODEL.provider}/${MODEL.modelId}`
/**
 * Segments the model sees at a time. It gets the next batch only by
 * submitting the current one, so it cannot translate ahead in one long reply,
 * and the page fills in batch by batch.
 */
const BATCH_SIZE = 8

export interface TranslationRun {
  db: D1Database
  key: TranslationKey
  source: TranslationSourceDocument
}

/** Models that send requests with the site's OpenCode API key. */
export function translationModels(apiKey: string): ReturnType<typeof createModels> {
  const models = createModels({
    authContext: {
      env: async name => (name === 'OPENCODE_API_KEY' ? apiKey : undefined),
      fileExists: async () => false,
    },
  })
  models.setProvider(opencodeGoProvider())
  return models
}

function instructions(lang: string): string {
  const language = ALLOWED_LANGUAGES[lang] ?? lang
  return [
    `You translate a personal blog post into ${language}, faithfully and naturally: no summary, no additions, no commentary.`,
    'The post comes in batches of segments, each with an `id` and a `text`; the segment `title` is the post title.',
    'Markers in a text stand for its inline elements. A pair such as `<x1>…</x1>` wraps text that is translated with the segment, such as a link or bold text: translate the text inside and keep the pair around it. A single marker such as `<x2/>` stands for an element that stays as it is, such as inline code or an image. Keep every marker of a segment exactly once; move markers where the translated sentence needs them.',
    'Texts are HTML-escaped: keep `&lt;`, `&gt;` and `&amp;` escaped. Leave code, identifiers, URLs and product names as they are.',
    'Translate the batch you are given and submit it with one `submit_translations` call. Its result gives the next batch, with any segment that was rejected and why; go on until it says every segment is translated. Do not reply in prose.',
  ].join('\n\n')
}

function batchOf(missing: readonly TranslationSegment[]): string {
  const batch = missing.slice(0, BATCH_SIZE).map(({ id, text }) => ({ id, text }))
  return `Next batch, ${batch.length} of ${missing.length} segments left:\n${JSON.stringify(batch)}`
}

/** The message that starts a run over the `missing` segments. */
export function translationRequest(missing: readonly TranslationSegment[]): string {
  return batchOf(missing)
}

/** Tool rounds a run over `missing` segments may take: two tries per batch, and a few to spare. */
export function turnBudget(missing: readonly TranslationSegment[]): number {
  return Math.ceil(missing.length / BATCH_SIZE) * 2 + 4
}

/**
 * The registry of a translation: its instructions, and the tool through
 * which the model hands in segments. Each accepted segment is stored at once,
 * so readers see the post change as the model works; the last one ends the run.
 */
export function translationRegistry(run: TranslationRun): ReturnType<typeof createRegistry> {
  const byId = new Map(run.source.segments.map(segment => [segment.id, segment]))

  const submit = defineTool({
    name: 'submit_translations',
    description: 'Hand in translated segments. Each is checked against its source and stored when it keeps every marker.',
    parameters: obj({
      translations: arr(obj({ id: str(), text: str() }), { minItems: 1 }),
    }),
    replay: 'safe',
    async execute({ translations }) {
      const accepted: { hash: string, text: string }[] = []
      const rejected: string[] = []
      for (const { id, text } of translations) {
        const segment = byId.get(id)
        const problem = segment ? checkTranslatedSegment(segment.text, text) : 'No segment has this id.'
        if (segment && problem === undefined) {
          accepted.push({ hash: segment.hash, text })
        }
        else {
          rejected.push(`- ${id}: ${problem}`)
        }
      }
      await saveSegmentTexts(run.db, run.key.lang, MODEL_NAME, accepted)
      const { missing } = await readProgress(run.db, run.source, run.key.lang)
      if (missing.length === 0) {
        await setJobStatus(run.db, run.key, 'ready')
        return { output: [{ type: 'text', text: 'Every segment is translated.' }], control: { terminate: true } }
      }
      await setJobStatus(run.db, run.key, 'translating')
      const lines = [
        `Accepted ${accepted.length}.`,
        ...(rejected.length ? ['Rejected, translate again in this batch:', ...rejected] : []),
        batchOf(missing),
      ]
      return { output: [{ type: 'text', text: lines.join('\n') }], isError: accepted.length === 0 }
    },
  })

  const registry = createRegistry()
  registry.install(defineExtension({
    name: 'trantor-translation',
    tools: [submit],
    sections: [section('translation', () => instructions(run.key.lang), { tag: false })],
  }))
  return registry
}
