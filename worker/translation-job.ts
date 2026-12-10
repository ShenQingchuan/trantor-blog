import type { Harness, Wake } from '@earendil-works/pi-durable'
import type { TranslationSourceDocument } from '@kawapress/preset-iori/translation'
import type { Env, TranslationKey } from './types'
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context'
import { Harness as DurableHarness } from '@earendil-works/pi-durable'
import { openDurableObjectSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/cloudflare'
import { DurableObject } from 'cloudflare:workers'
import { readProgress } from './sources'
import { setJobStatus } from './store'
import { MODEL, translationModels, translationRegistry, translationRequest, turnBudget } from './translation-agent'

const context = BACKGROUND_CONTEXT
/** Times the model is asked again for segments it left out. */
const MAX_ROUNDS = 3
/** While work runs, the alarm comes back this often, so an evicted object picks it up again. */
const HEARTBEAT_MS = 60_000

interface StoredJob {
  key: TranslationKey
  source: TranslationSourceDocument
  /** How many times the model has been asked. */
  round: number
}

export type StartResult = 'started' | 'running'

/** One object per post version and language: its name is the lock. */
export function translationJobName(key: TranslationKey): string {
  return `${key.slug}:${key.hash}:${key.lang}`
}

/**
 * Runs one translation as a Pi Durable conversation in this object's SQLite
 * storage. The model hands in segments through a tool, which stores them as
 * they come. An alarm keeps the work going across evictions; once the
 * conversation is idle, the alarm asks again for anything left out, then
 * records the outcome and clears the object.
 */
export class TranslationJob extends DurableObject<Env> {
  #job: StoredJob | undefined
  #harness: Harness | undefined

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    void ctx.blockConcurrencyWhile(async () => {
      this.#job = await ctx.storage.get<StoredJob>('job')
      if (this.#job) {
        // A fallback before anything can throw: an object whose open fails is started again.
        await ctx.storage.setAlarm(Date.now() + HEARTBEAT_MS)
        const harness = await this.#open(this.#job)
        await this.#arm(harness.wake())
        harness.resume()
      }
    })
  }

  async start(source: TranslationSourceDocument, lang: string): Promise<StartResult> {
    if (this.#job) {
      return 'running'
    }
    const job: StoredJob = { key: { slug: source.slug, hash: source.hash, lang }, source, round: 0 }
    await this.ctx.storage.put('job', job)
    this.#job = job
    await setJobStatus(this.env.DB, job.key, 'translating')
    await this.#ask(job)
    return 'started'
  }

  override async alarm(): Promise<void> {
    const job = this.#job
    if (!job) {
      await this.ctx.storage.deleteAll()
      return
    }
    const harness = await this.#open(job)
    const wake = harness.wake()
    if (wake.active || wake.at !== undefined) {
      await this.#arm({ ...wake, active: true })
      harness.resume()
      return
    }
    await this.#settle(job)
  }

  /** The conversation is idle: finish, or ask again for what the model left out. */
  async #settle(job: StoredJob): Promise<void> {
    const { missing } = await readProgress(this.env.DB, job.source, job.key.lang)
    if (missing.length === 0) {
      await setJobStatus(this.env.DB, job.key, 'ready')
      await this.#clear()
      return
    }
    if (job.round >= MAX_ROUNDS) {
      await setJobStatus(this.env.DB, job.key, 'failed', `The model left ${missing.length} segments untranslated.`)
      await this.#clear()
      return
    }
    await this.#ask(job)
  }

  /** Asks the model for every segment not translated yet. */
  async #ask(job: StoredJob): Promise<void> {
    const { missing } = await readProgress(this.env.DB, job.source, job.key.lang)
    if (missing.length === 0) {
      await this.#settle(job)
      return
    }
    job.round += 1
    await this.ctx.storage.put('job', job)
    const harness = await this.#open(job)
    const root = await harness.root(context, { agent: { model: MODEL } })
    await root.configure({ maxTurns: turnBudget(missing) }, context)
    // Armed before the submit can start work; `onWake` runs after its commit.
    await this.#arm({ ...harness.wake(), active: true })
    await root.submit({ type: 'input', content: translationRequest(missing), requestId: `round-${job.round}` }, context)
  }

  async #open(job: StoredJob): Promise<Harness> {
    if (this.#harness) {
      return this.#harness
    }
    const apiKey = this.env.OPENCODE_API_KEY
    if (!apiKey) {
      throw new Error('OPENCODE_API_KEY is not set.')
    }
    const storage = await openDurableObjectSqliteStorage(this.ctx.storage)
    this.#harness = await DurableHarness.open(storage, {
      models: translationModels(apiKey),
      registry: translationRegistry({ db: this.env.DB, key: job.key, source: job.source }),
      // A failed alarm write resets the object; it arms again when it next starts.
      onWake: wake => void this.#arm(wake).catch(() => this.ctx.abort('Alarm write failed')),
    }, context)
    return this.#harness
  }

  /**
   * Running work gets a heartbeat, never later than its earliest sleep. An
   * idle conversation gets an alarm right away, which settles the job.
   */
  async #arm(wake: Wake): Promise<void> {
    if (!this.#job) {
      return
    }
    const now = Date.now()
    const at = wake.active
      ? Math.min(now + HEARTBEAT_MS, wake.at ?? Number.POSITIVE_INFINITY)
      : wake.at ?? now
    await this.ctx.storage.setAlarm(at)
  }

  async #clear(): Promise<void> {
    this.#job = undefined
    const harness = this.#harness
    this.#harness = undefined
    await harness?.close(context)
    await this.ctx.storage.deleteAlarm()
    await this.ctx.storage.deleteAll()
  }
}
