import { cp, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const assetsTarget = resolve('.cloudflare/output/v1/workers/default/assets')
await rm(assetsTarget, { recursive: true, force: true })
await cp(resolve('dist'), assetsTarget, { recursive: true })
console.log('Copied dist/ -> .cloudflare/output/v1/workers/default/assets')
