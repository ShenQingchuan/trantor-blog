import { bindings, defineConfig, exports } from 'cf/config'

const WORKER_NAME = 'trantor-blog'

export default defineConfig({
  accountId: '532fddab1ff1a6c161e6ba9adfc64c92',
  worker: {
    name: WORKER_NAME,
    entrypoint: './worker/index.ts',
    compatibilityDate: '2026-12-07',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['trantor.dokduk.cc'],
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
      runWorkerFirst: ['/api/*'],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({
        id: 'a696f7c2-c3ec-4f90-8be5-edb4cc2b2a6b',
        name: 'trantor-blog-translations',
      }),
      TRANSLATION_JOB: bindings.durableObject({
        worker: WORKER_NAME,
        exportName: 'TranslationJob',
      }),
      OPENCODE_API_KEY: bindings.secret(),
    },
    exports: {
      TranslationJob: exports.durableObject({ storage: 'sqlite' }),
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
})
