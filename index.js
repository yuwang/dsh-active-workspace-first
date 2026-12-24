/**
 * Keeps the workspace of the conversation the user is working in at the front
 * of the durable Workspace order.
 *
 * Three actions promote a Workspace:
 * - a fresh ordinary Session is created in it (for example, New Session);
 * - a user-authored message is committed in one of its ordinary Sessions;
 * - an automation task (Schedule) delivers an instruction into one of its
 *   ordinary Sessions.
 *
 * Resuming or merely opening an existing Session never promotes its Workspace,
 * and automation-task change notices, archived, subagent, and side Sessions
 * are ignored.
 */

const PLUGIN_NAME = 'dsh-active-workspace-first'
const SESSION_CREATE_WRAPPER = Symbol('dsh-active-workspace-first.session-create')

/** Only ordinary, top-level conversations may change the Workspace order. */
function isOrdinarySession(session) {
  return session !== undefined
    && session !== null
    && typeof session === 'object'
    && session.header?.origin === undefined
}

/**
 * Resolve the Workspace that accounts one Session.
 * @param registry - the Host Workspace registry.
 * @param sessionId - Session identity.
 * @returns the owning Workspace, when one accounts the Session.
 */
function workspaceForSession(registry, sessionId) {
  return registry.list().find(workspace => workspace.sessionIds.includes(sessionId))
}

/**
 * Resolve the Workspace registered for one canonical directory.
 * @param registry - the Host Workspace registry.
 * @param path - Session cwd, already canonical in the Session header.
 * @returns the matching Workspace, when one is registered.
 */
function workspaceForPath(registry, path) {
  if (typeof path !== 'string' || path === '') return undefined
  return registry.list().find(workspace => workspace.path === path)
}

/**
 * Register the Workspace-ordering listeners.
 * @param ctx - the owning plugin context.
 */
export function apply(ctx) {
  const registry = ctx.workspaceRegistry
  let tail = Promise.resolve()
  let disposed = false

  /**
   * Serialize promotions so overlapping activities in different Workspaces
   * settle in the order their triggers arrived.
   * @param workspaceId - Workspace to move to the front.
   * @param cause - short description used only in failure logs.
   */
  function promote(workspaceId, cause) {
    tail = tail.then(async () => {
      if (disposed) return
      const current = registry.list()
      if (current.length < 2) return
      if (current[0]?.id === workspaceId) return
      if (!current.some(workspace => workspace.id === workspaceId)) return
      await registry.insertBefore(workspaceId, current[0].id)
      ctx.logger?.info?.(`${PLUGIN_NAME}: moved workspace to the front (${cause})`)
    }).catch((error) => {
      if (!disposed) {
        ctx.logger?.warn?.(`${PLUGIN_NAME}: could not promote workspace "${String(workspaceId)}": ${String(error)}`)
      }
    })
  }

  ctx.effect(() => () => {
    disposed = true
  }, `${PLUGIN_NAME}.dispose`)

  // A fresh top-level Session exists before the Session controller attaches it
  // to its Workspace. Resolve by the canonical cwd already in its header.
  ctx.on('agent/created', ({ agent, source }) => {
    if (source !== 'startup') return
    const session = agent?.session
    if (!isOrdinarySession(session)) return
    const workspace = workspaceForPath(registry, session.header.cwd)
    if (workspace !== undefined) promote(workspace.id, 'new session')
  })

  // The Session controller emits this after committing one user-authored
  // user/message, covering both the first prompt and later replies.
  ctx.on('api-session/activity', (sessionId) => {
    const session = ctx.sessions.get(sessionId)
    if (!isOrdinarySession(session)) return
    if (registry.archivedSessionIds.includes(sessionId)) return
    const workspace = workspaceForSession(registry, sessionId)
    if (workspace !== undefined) promote(workspace.id, 'user message')
  })

  // An automation task (Schedule) delivers its instruction with followup(),
  // which appends a "schedule" message to the target Session's next-turn
  // inbox. Schedule-change notices also use the "schedule" source but are
  // injected into next-step, so the inbox target keeps notices from promoting
  // a Workspace.
  ctx.on('session/event', (session, event) => {
    if (event?.type !== 'agent/inbox/spliced') return
    if (event.data?.target !== 'next-turn') return
    if (!event.data.inserted?.some(message => message?.source?.kind === 'schedule')) return
    if (!isOrdinarySession(session)) return
    if (registry.archivedSessionIds.includes(session.id)) return
    const workspace = workspaceForSession(registry, session.id)
    if (workspace !== undefined) promote(workspace.id, 'automation task')
  })

  // New Session goes through the Session controller's create RPC even when it
  // reuses an existing live or cold blank Session. That reuse can emit no
  // agent/created event (or only a resume), so observing Session events alone
  // misses clicks on +. Observe the successful create result instead; the
  // owning Workspace is already a member by then, independent of path spelling.
  ctx.inject(['sessionController'], (sessionCtx) => {
    const controller = sessionCtx.sessionController
    const hadOwnCreate = Object.prototype.hasOwnProperty.call(controller, 'create')
    const originalCreate = controller.create
    const wrappedCreate = async function create(request) {
      const result = await originalCreate.apply(this, arguments)
      const workspace = workspaceForSession(registry, result?.sessionId)
        ?? workspaceForPath(registry, request?.cwd)
      if (workspace !== undefined) promote(workspace.id, 'new session')
      return result
    }
    wrappedCreate[SESSION_CREATE_WRAPPER] = wrappedCreate
    controller.create = wrappedCreate
    sessionCtx.effect(() => () => {
      if (controller.create?.[SESSION_CREATE_WRAPPER] !== wrappedCreate) return
      if (hadOwnCreate) controller.create = originalCreate
      else delete controller.create
    }, `${PLUGIN_NAME}.session-create`)
  })
}

export const inject = ['workspaceRegistry', 'sessions']
