import { build } from 'esbuild'
import { resolve } from 'node:path'

await build({
  entryPoints: [resolve('server/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: resolve('out/server/index.js'),
  target: 'node22',
  packages: 'external',
  alias: {
    '@shared': resolve('shared'),
  },
  logLevel: 'info',
})
