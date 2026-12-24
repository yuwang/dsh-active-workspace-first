import assert from 'node:assert/strict'
import { test } from 'node:test'
import { apply } from '../index.js'

function createHarness(options = {}) {
  const handlers = new Map()
  const effects = []
  const promotions = []
  const warnings = []
  const sessions = new Map()
  const createCalls = []
  let order = ['one', 'two', 'three']
  const workspaces = new Map([
    ['one', { id: 'one', path: '/one', sessionIds: ['session-one'] }],
    ['two', { id: 'two', path: '/two', sessionIds: ['session-two'] }],
    ['three', { id: 'three', path: '/three', sessionIds: ['session-three'] }],
  ])
  const archivedSessionIds = []
  let failNextInsert = false
  let insertDelay = 0

  const registry = {
    list: () => order.map(id => workspaces.get(id)),
    insertBefore: async (workspaceId, beforeWorkspaceId) => {
      if (insertDelay > 0) await new Promise(resolve => setTimeout(resolve, insertDelay))
      promotions.push({ workspaceId, beforeWorkspaceId })
      if (failNextInsert) {
        failNextInsert = false
        throw new Error('storage unavailable')
      }
      const without = order.filter(id => id !== workspaceId)
      const at = beforeWorkspaceId === undefined ? without.length : without.indexOf(beforeWorkspaceId)
      order = [...without.slice(0, at), workspaceId, ...without.slice(at)]
      return order
    },
    archivedSessionIds,
  }

  class MockSessionController {
    async create(request) {
      createCalls.push(request)
      if (options.failCreate) throw new Error('creation failed')
      const sessionId = request.sessionId ?? 'created-session'
      if (request.workspaceId !== undefined) {
        const workspace = workspaces.get(request.workspaceId)
        if (workspace !== undefined && !workspace.sessionIds.includes(sessionId)) {
          workspace.sessionIds.push(sessionId)
        }
      }
      return { sessionId }
    }
  }
  const sessionController = new MockSessionController()

  const ctx = {
    workspaceRegistry: registry,
    sessions: { get: sessionId => sessions.get(sessionId) },
    sessionController,
    logger: {
      info: () => {},
      warn: (...args) => { warnings.push(args) },
    },
    on: (name, handler) => {
      const list = handlers.get(name) ?? []
      list.push(handler)
      handlers.set(name, list)
      return () => {
        const index = list.indexOf(handler)
        if (index >= 0) list.splice(index, 1)
      }
    },
    effect: (factory) => {
      const dispose = factory()
      effects.push(dispose)
      return dispose
    },
    inject: (deps, callback) => {
      if (deps.every(dep => ctx[dep] !== undefined)) callback(ctx)
    },
  }

  apply(ctx)

  return {
    archivedSessionIds,
    effects,
    promotions,
    sessions,
    sessionController,
    createCalls,
    warnings,
    get order() { return [...order] },
    emit(name, ...args) {
      for (const handler of handlers.get(name) ?? []) handler(...args)
    },
    failNextInsert() { failNextInsert = true },
    setInsertDelay(ms) { insertDelay = ms },
  }
}

async function flush() {
  await new Promise(resolve => setTimeout(resolve, 10))
}

function ordinarySession(id, cwd = '/one', origin = undefined) {
  return {
    id,
    header: {
      cwd,
      ...(origin === undefined ? {} : { origin }),
    },
  }
}

test('a fresh ordinary session promotes the workspace at its cwd', async () => {
  const harness = createHarness()
  harness.emit('agent/created', {
    agent: { session: ordinarySession('new', '/two') },
    source: 'startup',
  })
  await flush()
  assert.deepEqual(harness.order, ['two', 'one', 'three'])
  assert.deepEqual(harness.promotions, [{ workspaceId: 'two', beforeWorkspaceId: 'one' }])
})

test('resuming an existing session does not reorder', async () => {
  const harness = createHarness()
  harness.emit('agent/created', {
    agent: { session: ordinarySession('old', '/two') },
    source: 'resume',
  })
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})

test('subagent and side sessions never promote a workspace', async () => {
  const harness = createHarness()
  for (const origin of ['subagent', 'side']) {
    harness.emit('agent/created', {
      agent: { session: ordinarySession(`child-${origin}`, '/two', origin) },
      source: 'startup',
    })
  }
  harness.sessions.set('side', ordinarySession('side', '/one', 'side'))
  harness.emit('api-session/activity', 'side', Date.now())
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})

test('New Session promotes even when it reuses an existing blank Session', async () => {
  const harness = createHarness()
  const result = await harness.sessionController.create({
    workspaceId: 'three',
    sessionId: 'cold-blank',
  })
  await flush()
  assert.deepEqual(result, { sessionId: 'cold-blank' })
  assert.deepEqual(harness.createCalls, [{ workspaceId: 'three', sessionId: 'cold-blank' }])
  assert.deepEqual(harness.order, ['three', 'one', 'two'])
  assert.deepEqual(harness.promotions, [{ workspaceId: 'three', beforeWorkspaceId: 'one' }])
})

test('New Session promotes by cwd when no Workspace is attached yet', async () => {
  const harness = createHarness()
  const result = await harness.sessionController.create({
    cwd: '/three',
    sessionId: 'scheduled-new-session',
  })
  await flush()
  assert.deepEqual(result, { sessionId: 'scheduled-new-session' })
  assert.deepEqual(harness.order, ['three', 'one', 'two'])
})

test('a failed New Session request does not promote', async () => {
  const harness = createHarness({ failCreate: true })
  await assert.rejects(
    harness.sessionController.create({ workspaceId: 'three' }),
    /creation failed/,
  )
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})

test('disposing restores the Session controller create method', () => {
  const harness = createHarness()
  assert.equal(Object.hasOwn(harness.sessionController, 'create'), true)
  for (const dispose of [...harness.effects].reverse()) dispose?.()
  assert.equal(Object.hasOwn(harness.sessionController, 'create'), false)
})

test('a user message in an accounted session promotes its workspace', async () => {
  const harness = createHarness()
  harness.sessions.set('session-one', ordinarySession('session-one', '/one'))
  harness.emit('api-session/activity', 'session-one', Date.now())
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)

  harness.sessions.set('session-three', ordinarySession('session-three', '/three'))
  harness.emit('api-session/activity', 'session-three', Date.now())
  await flush()
  assert.deepEqual(harness.order, ['three', 'one', 'two'])
  assert.deepEqual(harness.promotions, [{ workspaceId: 'three', beforeWorkspaceId: 'one' }])
})

test('an automation task delivery promotes its workspace', async () => {
  const harness = createHarness()
  const session = ordinarySession('session-three', '/three')
  harness.emit('session/event', session, {
    type: 'agent/inbox/spliced',
    data: {
      target: 'next-turn',
      inserted: [{ id: 'delivery', source: { kind: 'schedule' } }],
    },
  })
  await flush()
  assert.deepEqual(harness.order, ['three', 'one', 'two'])
  assert.deepEqual(harness.promotions, [{ workspaceId: 'three', beforeWorkspaceId: 'one' }])
})

test('automation change notices and non-schedule inbox messages do not promote', async () => {
  const harness = createHarness()
  harness.emit('session/event', ordinarySession('session-two', '/two'), {
    type: 'agent/inbox/spliced',
    data: {
      target: 'next-step',
      inserted: [{ id: 'notice', source: { kind: 'schedule' } }],
    },
  })

  harness.emit('session/event', ordinarySession('session-three', '/three'), {
    type: 'agent/inbox/spliced',
    data: {
      target: 'next-turn',
      inserted: [{ id: 'other', source: { kind: 'user' } }],
    },
  })

  harness.emit('session/event', ordinarySession('session-two', '/two'), {
    type: 'assistant/message',
  })
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})

test('automation deliveries in archived, subagent, and side sessions do not promote', async () => {
  const harness = createHarness()
  harness.archivedSessionIds.push('session-two')
  for (const [id, cwd, origin] of [
    ['session-two', '/two', undefined],
    ['session-side', '/two', 'side'],
    ['session-child', '/two', 'subagent'],
  ]) {
    harness.emit('session/event', ordinarySession(id, cwd, origin), {
      type: 'agent/inbox/spliced',
      data: {
        target: 'next-turn',
        inserted: [{ id: `delivery-${id}`, source: { kind: 'schedule' } }],
      },
    })
  }
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})

test('archived and unaccounted sessions never reorder', async () => {
  const harness = createHarness()
  harness.sessions.set('session-two', ordinarySession('session-two', '/two'))
  harness.archivedSessionIds.push('session-two')
  harness.emit('api-session/activity', 'session-two', Date.now())

  harness.sessions.set('session-orphan', ordinarySession('session-orphan', '/two'))
  harness.emit('api-session/activity', 'session-orphan', Date.now())
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})

test('overlapping activities promote in arrival order', async () => {
  const harness = createHarness()
  harness.setInsertDelay(2)
  harness.sessions.set('session-two', ordinarySession('session-two', '/two'))
  harness.sessions.set('session-three', ordinarySession('session-three', '/three'))
  harness.emit('api-session/activity', 'session-two', Date.now())
  harness.emit('api-session/activity', 'session-three', Date.now())
  await new Promise(resolve => setTimeout(resolve, 30))
  assert.deepEqual(harness.order, ['three', 'two', 'one'])
  assert.deepEqual(harness.promotions, [
    { workspaceId: 'two', beforeWorkspaceId: 'one' },
    { workspaceId: 'three', beforeWorkspaceId: 'two' },
  ])
})

test('a failed promotion is reported and later activities still run', async () => {
  const harness = createHarness()
  harness.sessions.set('session-two', ordinarySession('session-two', '/two'))
  harness.sessions.set('session-three', ordinarySession('session-three', '/three'))
  harness.failNextInsert()
  harness.emit('api-session/activity', 'session-two', Date.now())
  harness.emit('api-session/activity', 'session-three', Date.now())
  await flush()
  assert.equal(harness.warnings.length, 1)
  assert.match(harness.warnings[0][0], /storage unavailable/)
  assert.deepEqual(harness.order, ['three', 'one', 'two'])
})

test('disposal stops queued promotions', async () => {
  const harness = createHarness()
  harness.setInsertDelay(5)
  harness.sessions.set('session-two', ordinarySession('session-two', '/two'))
  harness.emit('api-session/activity', 'session-two', Date.now())
  harness.effects[0]()
  await flush()
  assert.deepEqual(harness.order, ['one', 'two', 'three'])
  assert.equal(harness.promotions.length, 0)
})
