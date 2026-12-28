const { cpSync } = require('node:fs')
const path = require('node:path')

module.exports = async function afterPack(context) {
  const source = path.join(context.packager.projectDir, 'node_modules', '.prisma')
  const target = path.join(
    context.appOutDir,
    'resources',
    'app.asar.unpacked',
    'node_modules',
    '.prisma',
  )
  cpSync(source, target, { recursive: true })
}
