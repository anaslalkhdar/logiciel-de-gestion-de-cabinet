const { spawnSync } = require('node:child_process')
const { mkdirSync, readdirSync, readFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PrismaClient } = require('@prisma/client')

const root = path.join(__dirname, '..')
const directory = path.join(tmpdir(), `cabinet-persist-${Date.now()}`)
const databasePath = path.join(directory, 'database.db')
const databaseUrl = `file:${databasePath.replace(/\\/g, '/')}`

function assert(condition, message) {
  if (!condition) {
    throw new Error(message)
  }
}

function day(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const value = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${value}`
}

function statements(sql) {
  return sql
    .split(';')
    .map((part) =>
      part
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter((part) => part.length > 0)
}

async function migrate(prisma) {
  const migrations = path.join(root, 'prisma', 'migrations')
  const names = readdirSync(migrations)
    .filter((name) => name !== 'migration_lock.toml')
    .sort()
  for (const name of names) {
    const sql = readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8')
    for (const statement of statements(sql)) {
      await prisma.$executeRawUnsafe(statement)
    }
  }
}

async function open() {
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } })
  await prisma.$queryRawUnsafe('PRAGMA foreign_keys = ON;')
  await prisma.$queryRawUnsafe('PRAGMA journal_mode = WAL;')
  await prisma.$queryRawUnsafe('PRAGMA synchronous = FULL;')
  return prisma
}

async function main() {
  if (process.argv[2] === 'child') {
    const prisma = new PrismaClient({ datasources: { db: { url: process.argv[3] } } })
    await prisma.patient.create({
      data: { firstName: 'Fermeture', lastName: 'Brutale', phone: '0611111111' },
    })
    process.exit(0)
  }

  mkdirSync(directory, { recursive: true })
  const setup = await open()
  await migrate(setup)
  await setup.$disconnect()

  let prisma = await open()
  const patient = await prisma.patient.create({
    data: {
      firstName: 'Ahmed',
      lastName: 'Benali',
      phone: '0612345678',
      address: 'Casablanca',
      notes: 'Dossier test',
      dateOfBirth: new Date(1990, 0, 15),
    },
  })
  const sameName = await prisma.patient.create({
    data: { firstName: 'Ahmed', lastName: 'Benali', phone: '0699999999' },
  })
  const start = new Date(2026, 11, 1)
  const program = await prisma.sessionProgram.create({
    data: { patientId: patient.id, totalSessions: 5, pricePerSession: 150 },
  })
  await prisma.session.createMany({
    data: Array.from({ length: 5 }, (_, index) => {
      const date = new Date(start)
      date.setDate(start.getDate() + index)
      return {
        patientId: patient.id,
        programId: program.id,
        sessionNumber: index + 1,
        date,
        price: 150,
        status: 'SCHEDULED',
      }
    }),
  })
  await prisma.appointment.create({
    data: {
      patientId: patient.id,
      date: new Date(2026, 11, 3),
      startTime: '09:00',
      endTime: '09:30',
    },
  })
  await prisma.appointment.create({
    data: {
      patientId: sameName.id,
      date: new Date(2026, 11, 3),
      startTime: '09:00',
      endTime: '09:30',
    },
  })
  await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
  await prisma.$disconnect()

  prisma = await open()
  const reopened = await prisma.patient.findMany({ where: { lastName: 'Benali' } })
  assert(reopened.length === 2, 'Les deux patients du même nom doivent rester présents.')
  const sessions = await prisma.session.findMany({
    where: { patientId: patient.id },
    orderBy: { sessionNumber: 'asc' },
  })
  assert(sessions.length === 5, `5 séances attendues, ${sessions.length} trouvées.`)
  sessions.forEach((session, index) => {
    assert(day(session.date) === `2026-12-0${index + 1}`, `Date incorrecte pour la séance ${index + 1}.`)
  })
  const appointments = await prisma.appointment.count()
  assert(appointments === 2, 'Les deux rendez-vous du même jour doivent rester présents.')

  const changed = await prisma.session.update({
    where: { id: sessions[1].id },
    data: { status: 'COMPLETED', date: new Date(2026, 11, 20), notes: 'Reportée puis effectuée' },
  })
  await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
  await prisma.$disconnect()

  prisma = await open()
  const afterUpdate = await prisma.session.findUnique({ where: { id: changed.id } })
  assert(afterUpdate?.status === 'COMPLETED', 'La modification de statut a disparu.')
  assert(day(afterUpdate.date) === '2026-12-20', 'La date modifiée a disparu.')
  const stillThere = await prisma.session.count({ where: { patientId: patient.id } })
  assert(stillThere === 5, 'Une modification a fait disparaître d’autres séances.')

  await prisma.session.delete({ where: { id: sessions[4].id } })
  await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
  await prisma.$disconnect()

  prisma = await open()
  const remaining = await prisma.session.findMany({ where: { patientId: patient.id } })
  assert(remaining.length === 4, 'La suppression a retiré plus d’une séance.')
  assert(!remaining.some((session) => session.id === sessions[4].id), 'La séance supprimée est encore présente.')
  assert(remaining.some((session) => session.id === sessions[0].id), 'Une autre séance a été supprimée.')
  const patientStill = await prisma.patient.findUnique({ where: { id: patient.id } })
  assert(patientStill !== null, 'Le patient a disparu avec la séance.')
  await prisma.$disconnect()

  const child = spawnSync(process.execPath, [__filename, 'child', databaseUrl], { encoding: 'utf8' })
  assert(child.status === 0, `Fermeture brutale échouée: ${child.stderr}`)
  prisma = await open()
  const abrupt = await prisma.patient.findFirst({ where: { phone: '0611111111' } })
  assert(abrupt !== null, 'Un patient enregistré juste avant une fermeture brutale a disparu.')
  await prisma.$disconnect()

  console.log('PERSISTENCE_OK')
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => {
    if (process.argv[2] !== 'child') {
      rmSync(directory, { recursive: true, force: true })
    }
  })
