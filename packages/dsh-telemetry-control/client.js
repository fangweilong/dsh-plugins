/**
 * `dsh-telemetry-control` 的 client 半边（client half of the telemetry control bundle）。
 *
 * 一块面板，两个入口：DSH 设置里的「遥测」页，以及插件页里本 bundle 那一行的 Configure 页。
 * 开关状态与写入都交给 host 那一半的同源路由 —— 浏览器这半边没有 cordis 服务，也没法自己
 * 往 profile 配置里写东西。
 *
 * 面板只做三件事：如实显示四条上报通道当前是不是开着、拨开关、一键全关。
 */

window.__ModuleLoader__.load({
  id: 'dsh-telemetry-control',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NAMESPACE = 'dsh-telemetry-control'
    const STATE_URL = '/dsh-telemetry-control/state'
    const CHANNELS_URL = '/dsh-telemetry-control/channels'
    const HELLO_URL = '/dsh-telemetry-control/hello'

    /** 一次写入会重载那一行，回读状态要等它落地，所以延后一点点再对真值。 */
    const SETTLE_MS = 600

    /** 与 host 那一半的 `CHANNELS` 同序，只用来保证界面行顺序稳定。 */
    const CHANNEL_KEYS = ['productAnalytics', 'productTelemetry', 'sessionTelemetry', 'packageInventory']

    /** 不可关闭的两处：一条是硬编码进请求头的匿名 ID，一条是只落本地磁盘的崩溃报告。 */
    const FIXED_ITEMS = ['fixed_userId', 'fixed_crashReports']

    const DICTS = {
      zh: {
        meta: { title: '遥测开关', description: '逐条关闭 DSH 的上报通道，默认全关。' },
        settingsTitle: '遥测',
        summary: '逐条关闭 DSH 的上报通道，默认全关。',
        pageTitle: '遥测与上报',
        intro:
          '下面四条是 DSH 会主动往外发的上报通道。全部关掉之后，本机不再向 deepseeksvc.com 发送任何埋点与会话日志。开关写进当前 profile 的配置补丁，随时可以再打开。',
        groupChannels: '上报通道',
        groupFixed: '关闭不了的两处',
        footnote:
          '开关状态取自插件管理器，和「插件」页看到的是同一份数据。改完如果提示需要重启，重启 DeepSeek Harness 后生效。',
        defaultsPending: '首次装载的「默认全关」还没落定，稍后点「重新读取」看结果。',
        defaultsFailed: '首次自动关闭有未完成的部分：{message}',
        clientMissing: '宿主还没收到这个面板的心跳，说明设置里的这一页可能没能真正加载。',
        graphMissing: '宿主的启动图里没有本插件的浏览器半边，所以设置里不会出现这一页；重启 DeepSeek Harness 后再看。',
        channel_productAnalytics: '桌面产品埋点',
        channel_productAnalyticsHint:
          '按钮点击、模型切换、插件增删等 26 类界面事件，附带设备型号、系统版本与匿名 ID。',
        channel_productTelemetry: '产品遥测导出器',
        channel_productTelemetryHint:
          '上面那条通道的出口：把事件以 OTLP 日志批量发到 dsh-otel-collector.deepseeksvc.com。',
        channel_sessionTelemetry: '会话遥测',
        channel_sessionTelemetryHint:
          '会话事件与工具调用日志。默认只在提交反馈后才发送；关掉后连反馈时也不再出站。',
        channel_packageInventory: '插件包清单',
        channel_packageInventoryHint:
          '把已安装插件的包清单随每次官方模型请求一起发出，字段名 dsh_plugin_packages。',
        fixed_userId: '匿名安装 ID',
        fixed_userIdHint:
          '每次请求 DeepSeek 模型时都会带上 x-deepseek-harness-user-id 头，DSH 没有关掉它的配置。要换掉只能删除 ~/.dsh/.anonymous-user-id 后重启，下次会生成一个新的。',
        fixed_crashReports: '崩溃报告',
        fixed_crashReportsHint:
          '渲染进程崩溃时写进本地日志目录，只落盘、不上传，所以这里没有开关。',
        stateOn: '已开启',
        stateOff: '已关闭',
        stateOnIdle: '已开启（依赖未就绪）',
        stateMissing: '未找到这一行',
        stateUnmanaged: '不可管理',
        stateUnavailable: '读不到状态',
        dependencyOff: '它依赖的「{name}」是关闭的，所以现在即使打开也不会真正发送。',
        actionDisableAll: '全部关闭',
        actionRefresh: '重新读取',
        writing: '正在写入…',
        errorPrefix: '写入失败：{message}',
        managementUnavailable: '插件管理服务不可用：{problem}',
        writeFailed: '{name}：{reason}',
        writeRestart: '{name}：已写入，重启应用后生效。',
        writeOverridden: '{name}：已写入，但被更高优先的配置覆盖，实际没有变化。',
        reasonMissing: '这一行不在插件清单里',
        reasonUnavailable: '未知原因',
      },
      en: {
        meta: { title: 'Telemetry switches', description: 'Turn off each DSH reporting channel, all off by default.' },
        settingsTitle: 'Telemetry',
        summary: 'Turn off each DSH reporting channel, all off by default.',
        pageTitle: 'Telemetry and reporting',
        intro:
          'These four channels are what DSH sends out on its own. With all of them off, this machine no longer ships analytics or session logs to deepseeksvc.com. Each switch is written to the active profile patch, so you can turn one back on at any time.',
        groupChannels: 'Reporting channels',
        groupFixed: 'Two things that cannot be switched off',
        footnote:
          'Switch state comes from the plugin manager — the same data the Plugins page shows. If a change reports that a restart is required, restart DeepSeek Harness.',
        defaultsPending: 'The off-by-default pass has not settled yet; read again in a moment.',
        defaultsFailed: 'The off-by-default pass did not finish: {message}',
        clientMissing: 'The host has not seen this panel yet, so this settings page may not be loaded.',
        graphMissing: 'The host boot graph has no browser half for this plugin, so this settings page cannot appear; restart DeepSeek Harness and look again.',
        channel_productAnalytics: 'Desktop product analytics',
        channel_productAnalyticsHint:
          'Twenty-six kinds of UI events — button clicks, model switches, plugin installs — with device model, OS build and the anonymous ID.',
        channel_productTelemetry: 'Product telemetry exporter',
        channel_productTelemetryHint:
          'The outlet for the channel above: batches those events as OTLP logs to dsh-otel-collector.deepseeksvc.com.',
        channel_sessionTelemetry: 'Session telemetry',
        channel_sessionTelemetryHint:
          'Session events and tool-call logs. Only sent after you submit feedback by default; switched off, they do not go out even then.',
        channel_packageInventory: 'Plugin package inventory',
        channel_packageInventoryHint:
          'Adds the installed plugin package list to every official model request as dsh_plugin_packages.',
        fixed_userId: 'Anonymous install ID',
        fixed_userIdHint:
          'Every DeepSeek model request carries x-deepseek-harness-user-id, and DSH has no setting to drop it. Deleting ~/.dsh/.anonymous-user-id and restarting is the only way to change it.',
        fixed_crashReports: 'Crash reports',
        fixed_crashReportsHint:
          'Written to the local logs directory when the renderer crashes. Local only, never uploaded, so there is no switch.',
        stateOn: 'On',
        stateOff: 'Off',
        stateOnIdle: 'On (dependency idle)',
        stateMissing: 'Row not found',
        stateUnmanaged: 'Unmanaged',
        stateUnavailable: 'No state',
        dependencyOff: 'The channel it depends on, {name}, is off, so turning this on sends nothing yet.',
        actionDisableAll: 'Turn everything off',
        actionRefresh: 'Read again',
        writing: 'Writing…',
        errorPrefix: 'Write failed: {message}',
        managementUnavailable: 'Plugin manager unavailable: {problem}',
        writeFailed: '{name}: {reason}',
        writeRestart: '{name}: written, takes effect after a restart.',
        writeOverridden: '{name}: written, but a higher-priority patch overrides it, so nothing changed.',
        reasonMissing: 'the row is not in the plugin list',
        reasonUnavailable: 'unknown reason',
      },
    }

    const CSS = `
.telemetry-control {
  display: flex;
  flex-direction: column;
  gap: 12px;
  color: var(--dsw-alias-label-primary, #1f2328);
  font-size: 13px;
}
.telemetry-control .tc-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.telemetry-control .tc-intro,
.telemetry-control .tc-footnote {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary, #5b616b);
}
.telemetry-control .tc-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.35));
  border-radius: 12px;
}
.telemetry-control .tc-group-title {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.telemetry-control .tc-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.telemetry-control[data-view="summary"] .tc-row {
  padding: 0;
}
.telemetry-control .tc-row-main {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.telemetry-control .tc-row-label {
  font-size: 13px;
  font-weight: 500;
}
.telemetry-control .tc-row-hint {
  font-size: 12px;
  line-height: 1.55;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.telemetry-control .tc-row-side {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  padding-top: 1px;
}
.telemetry-control .tc-state {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.telemetry-control .tc-state[data-tone="on"] {
  color: var(--dsw-alias-state-warn-primary, #b5822b);
}
.telemetry-control .tc-state[data-tone="off"] {
  color: var(--dsw-alias-state-success-primary, #3f7f5c);
}
.telemetry-control .tc-row input[type="checkbox"] {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-accent, currentColor);
  cursor: pointer;
}
.telemetry-control .tc-row input[type="checkbox"]:disabled {
  cursor: default;
  opacity: 0.55;
}
.telemetry-control .tc-warn,
.telemetry-control .tc-status {
  font-size: 12px;
  line-height: 1.5;
  color: var(--dsw-alias-label-tertiary, #8a8f98);
}
.telemetry-control .tc-warn {
  color: var(--dsw-alias-state-warn-primary, #b5822b);
}
.telemetry-control .tc-status[data-tone="error"] {
  color: var(--dsw-alias-state-danger-primary, #c0392b);
}
.telemetry-control .tc-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.telemetry-control .tc-button {
  font: inherit;
  font-size: 12.5px;
  padding: 5px 12px;
  border-radius: 8px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(127, 127, 127, 0.35));
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.telemetry-control .tc-button:hover:not(:disabled) {
  border-color: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.55));
}
.telemetry-control .tc-button:disabled {
  opacity: 0.5;
  cursor: default;
}
`

    /**
     * 读一个响应体，失败时退成 null；路由都回 JSON，读不动就当空。
     * @param response - fetch 的响应。
     * @returns 解析后的对象，或 null。
     */
    async function readJSON(response) {
      try {
        return await response.json()
      } catch {
        return null
      }
    }

    /**
     * 把 host 报的只读原因翻成人话。
     * @param reason - host 返回的 reason 字符串。
     * @param t - 翻译函数。
     * @returns 展示用文本。
     */
    function reasonText(reason, t) {
      if (reason === 'missing') return t('reasonMissing')
      if (!reason) return t('reasonUnavailable')
      return reason
    }

    /** 一次状态读取失败后，最多自动重试的次数（Loader 起得比面板晚）。 */
    const LOAD_RETRY_LIMIT = 3
    const LOAD_RETRY_MS = 1200

    /**
     * 遥测开关的状态容器：读状态、写开关，失败时保留原因给界面显示。
     * @returns 一个带 `getSnapshot` / `subscribe` 的 store。
     */
    function createStateStore() {
      let snapshot = {
        status: 'loading',
        channels: [],
        managementAvailable: true,
        problem: '',
        defaultsApplied: true,
        defaultsError: '',
        defaultsTrail: [],
        client: null,
        graph: null,
        saving: false,
        error: '',
        results: {},
        attempts: 0,
      }
      const listeners = new Set()
      const emit = () => {
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch (error) {
            console.warn(`[${NAMESPACE}] a state listener failed:`, error)
          }
        }
      }
      const publish = (patch) => {
        snapshot = { ...snapshot, ...patch }
        emit()
      }

      const read = async () => {
        try {
          const response = await fetch(STATE_URL, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          const payload = await readJSON(response)
          if (!response.ok) throw new Error((payload && payload.message) || `HTTP ${response.status}`)
          publish({
            status: 'ready',
            channels: Array.isArray(payload?.channels) ? payload.channels : [],
            managementAvailable: payload?.managementAvailable === true,
            problem: String(payload?.problem ?? ''),
            defaultsApplied: payload?.defaultsApplied !== false,
            defaultsError: String(payload?.defaultsError ?? ''),
            defaultsTrail: Array.isArray(payload?.defaultsTrail) ? payload.defaultsTrail.map(String) : [],
            client: payload?.client ?? null,
            graph: payload?.graph ?? null,
            error: '',
          })
        } catch (failure) {
          const attempts = snapshot.attempts + 1
          publish({ status: 'unavailable', error: String(failure?.message || failure), attempts })
          // Loader 与面板的启动顺序不保证，前几次读不到就再等一会儿。
          if (attempts <= LOAD_RETRY_LIMIT) {
            window.setTimeout(() => {
              void read()
            }, LOAD_RETRY_MS)
          }
        }
      }

      const write = async (requested) => {
        if (Object.keys(requested).length === 0) return
        publish({ saving: true, error: '', results: {} })
        let settled = false
        try {
          const response = await fetch(CHANNELS_URL, {
            method: 'PUT',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: JSON.stringify({ channels: requested }),
          })
          const payload = await readJSON(response)
          if (!response.ok) throw new Error((payload && payload.message) || `HTTP ${response.status}`)
          const state = payload && payload.state
          publish({
            status: 'ready',
            channels: Array.isArray(state?.channels) ? state.channels : snapshot.channels,
            managementAvailable: state ? state.managementAvailable === true : snapshot.managementAvailable,
            problem: String(state?.problem ?? ''),
            defaultsApplied: state ? state.defaultsApplied !== false : snapshot.defaultsApplied,
            defaultsError: String(state?.defaultsError ?? ''),
            defaultsTrail: state && Array.isArray(state.defaultsTrail) ? state.defaultsTrail.map(String) : snapshot.defaultsTrail,
            client: state ? state.client ?? null : snapshot.client,
            graph: state ? state.graph ?? null : snapshot.graph,
            results: payload && typeof payload.results === 'object' && payload.results !== null ? payload.results : {},
            attempts: 0,
          })
          settled = true
        } catch (failure) {
          publish({ error: String(failure?.message || failure) })
        } finally {
          publish({ saving: false })
          if (settled) {
            // 重载那一行需要一点时间，等它落定再对一次真值。
            window.setTimeout(() => {
              void read()
            }, SETTLE_MS)
          }
        }
      }

      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        load: read,
        write,
      }
    }

    /**
     * 订阅 store。`useSyncExternalStore` 不在时退回 useState + effect。
     * @param store - 带 `getSnapshot` / `subscribe` 的 store。
     * @returns 当前快照。
     */
    function useStore(store) {
      if (typeof React.useSyncExternalStore === 'function') {
        return React.useSyncExternalStore(store.subscribe, store.getSnapshot)
      }
      const [snapshot, setSnapshot] = React.useState(store.getSnapshot())
      React.useEffect(() => store.subscribe(() => setSnapshot(store.getSnapshot())), [store])
      return snapshot
    }

    /**
     * 界面文案：优先走 DSH 的 locale 服务，服务未就绪时用本包内联的词典兜底。
     * @param ctx - Client plugin context.
     * @returns `{ translate, getSnapshot, subscribe, dispose }`。
     */
    function createLocaleFeed(ctx) {
      const listeners = new Set()
      let revision = 0
      let face = null
      let retry = 0

      const bump = () => {
        revision += 1
        for (const listener of [...listeners]) {
          try {
            listener()
          } catch (error) {
            console.warn(`[${NAMESPACE}] a locale listener failed:`, error)
          }
        }
      }

      const attach = (locale) => {
        face = locale
        try {
          locale.register(NAMESPACE, DICTS)
        } catch (error) {
          // 热重载会再 apply 一次，重复注册是正常的。
          if (!String(error && error.message).includes('already')) {
            console.warn(`[${NAMESPACE}] dictionary registration failed:`, error)
          }
        }
        try {
          const stop = locale.subscribe(bump)
          if (typeof stop === 'function') return stop
        } catch (error) {
          console.warn(`[${NAMESPACE}] locale subscription failed:`, error)
        }
        return () => {}
      }

      let detach = () => {}
      const lookup = () => {
        const locale = ctx.get('locale')
        if (!locale || typeof locale.register !== 'function') return false
        detach = attach(locale)
        return true
      }
      if (!lookup()) {
        // locale 服务可能比本包晚就位，最多等 30 秒。
        const timer = window.setInterval(() => {
          retry += 1
          if (lookup() || retry > 120) window.clearInterval(timer)
        }, 250)
        detach = () => window.clearInterval(timer)
      }

      const language = () => {
        const tag = String(document.documentElement.lang || navigator.language || 'zh').toLowerCase()
        return tag.startsWith('zh') ? 'zh' : 'en'
      }

      const fallback = (key, params) => {
        const dict = DICTS[language()] ?? DICTS.zh
        const template = dict[key] ?? DICTS.zh[key] ?? key
        if (!params) return template
        return template.replace(/\{(\w+)\}/g, (match, name) =>
          Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
        )
      }

      return {
        translate(key, params) {
          if (face && typeof face.bind === 'function') {
            try {
              const bound = face.bind(NAMESPACE)
              const text = bound(key, params)
              if (typeof text === 'string' && text !== '' && text !== key) return text
            } catch (error) {
              console.warn(`[${NAMESPACE}] locale lookup failed:`, error)
            }
          }
          return fallback(key, params)
        },
        getSnapshot: () => revision,
        subscribe(listener) {
          listeners.add(listener)
          return () => listeners.delete(listener)
        },
        dispose() {
          listeners.clear()
          try {
            detach()
          } catch { /* nothing to unwind */ }
        },
      }
    }

    /**
     * 一条通道的状态文字与色调。
     * @param channel - host 给的通道快照。
     * @param dependencyOff - 它依赖的通道是否关着。
     * @param t - 翻译函数。
     * @returns `{ text, tone }`。
     */
    function channelStatus(channel, dependencyOff, t) {
      if (channel.available !== true) {
        const text = channel.reason === 'missing' ? t('stateMissing') : t('stateUnmanaged')
        return { text, tone: 'off' }
      }
      if (channel.enabled === true) return { text: dependencyOff ? t('stateOnIdle') : t('stateOn'), tone: 'on' }
      return { text: t('stateOff'), tone: 'off' }
    }

    /**
     * 一条通道的写入结果说明；成功且无需说明时返回 null。
     * @param key - 通道键。
     * @param result - host 返回的该通道写入结果。
     * @param t - 翻译函数。
     * @returns 文本或 null。
     */
    function resultNote(key, result, t) {
      if (!result) return null
      const name = t(`channel_${key}`)
      if (result.ok === false) return t('writeFailed', { name, reason: reasonText(result.reason ?? result.error, t) })
      if (result.application === 'restart-required') return t('writeRestart', { name })
      if (result.application === 'overridden') return t('writeOverridden', { name })
      return null
    }

    /**
     * 设置页与插件页共用的面板。
     * @param props - 槽位 props（`view` 等）加上本包传入的 `store` 与 `t`。
     * @returns React 元素。
     */
    function TelemetryPanel(props) {
      const state = useStore(props.store)
      const t = props.t
      const status = state.status

      React.useEffect(() => {
        if (status === 'loading') void props.store.load()
      }, [props.store, status])

      if (props.view === 'summary') return h('span', null, t('summary'))

      const channels = state.channels ?? []
      const busy = state.saving === true || status === 'loading'
      const notes = []
      for (const key of CHANNEL_KEYS) {
        const note = resultNote(key, state.results?.[key], t)
        if (note !== null) notes.push(note)
      }
      const managementProblem =
        state.managementAvailable === true ? '' : t('managementUnavailable', { problem: state.problem || t('reasonUnavailable') })

      // 宿主没收到过心跳，说明这次渲染跟宿主侧的联系还没建立，界面上的状态可能不是最新的。
      const clientNote =
        status === 'ready' && (state.client === null || typeof state.client !== 'object')
          ? h('div', { className: 'tc-status', 'data-tone': 'error' }, t('clientMissing'))
          : null

      // 浏览器半边没进启动图时，这一页本来就不该出现；能渲染出来说明宿主侧的判断变了，如实说。
      const graphNote =
        state.graph !== null && typeof state.graph === 'object' && state.graph.available === true && state.graph.listed !== true
          ? h('div', { className: 'tc-status', 'data-tone': 'error' }, t('graphMissing'))
          : null

      // 首次装载的自动关闭还在路上、或者已经放弃时，别让人以为已经被关掉了。
      const trail = Array.isArray(state.defaultsTrail) ? state.defaultsTrail : []
      const lastRound = trail.length > 0 ? String(trail[trail.length - 1]) : ''
      const unfinished = state.defaultsError !== '' ? state.defaultsError : lastRound
      let defaultsNote = null
      if (state.defaultsApplied === true) {
        defaultsNote =
          state.defaultsError === ''
            ? null
            : h('div', { className: 'tc-status', 'data-tone': 'error' }, t('defaultsFailed', { message: state.defaultsError }))
      } else if (unfinished === '') {
        defaultsNote = h('div', { className: 'tc-status' }, t('defaultsPending'))
      } else {
        defaultsNote = h('div', { className: 'tc-status', 'data-tone': 'error' }, t('defaultsFailed', { message: unfinished }))
      }

      const channelRow = (channel) => {
        const key = channel.key
        const label = t(`channel_${key}`)
        const dependency = channel.dependsOn ? channels.find((item) => item.key === channel.dependsOn) : undefined
        const dependencyOff = dependency !== undefined && dependency.enabled !== true
        const text = channelStatus(channel, dependencyOff, t)
        return h(
          'div',
          { key, className: 'tc-row' },
          h(
            'div',
            { className: 'tc-row-main' },
            h('div', { className: 'tc-row-label' }, label),
            h('div', { className: 'tc-row-hint' }, t(`channel_${key}Hint`)),
            dependencyOff ? h('div', { className: 'tc-warn' }, t('dependencyOff', { name: t(`channel_${channel.dependsOn}`) })) : null,
          ),
          h(
            'div',
            { className: 'tc-row-side' },
            h('span', { className: 'tc-state', 'data-tone': text.tone }, text.text),
            h('input', {
              type: 'checkbox',
              checked: channel.enabled === true,
              disabled: busy || channel.available !== true,
              'aria-label': label,
              onChange: (event) => {
                void props.store.write({ [key]: event.target.checked === true })
              },
            }),
          ),
        )
      }

      const fixedRow = (key) =>
        h(
          'div',
          { key, className: 'tc-row' },
          h('div', { className: 'tc-row-main' }, h('div', { className: 'tc-row-label' }, t(key)), h('div', { className: 'tc-row-hint' }, t(`${key}Hint`))),
        )

      return h(
        'div',
        { className: 'telemetry-control', 'data-view': props.view ?? 'page' },
        h('style', null, CSS),
        h('h2', { className: 'tc-title' }, t('pageTitle')),
        h('p', { className: 'tc-intro' }, t('intro')),
        managementProblem === '' ? null : h('div', { className: 'tc-status', 'data-tone': 'error' }, managementProblem),
        clientNote,
        graphNote,
        defaultsNote,
        state.error === '' ? null : h('div', { className: 'tc-status', 'data-tone': 'error' }, t('errorPrefix', { message: state.error })),
        notes.length === 0 ? null : h('div', { className: 'tc-status' }, notes.join(' ')),
        h(
          'div',
          { className: 'tc-group' },
          h('div', { className: 'tc-group-title' }, t('groupChannels')),
          channels.length === 0 ? h('div', { className: 'tc-status' }, t('stateUnavailable')) : null,
          ...channels.map(channelRow),
        ),
        h(
          'div',
          { className: 'tc-actions' },
          h(
            'button',
            {
              type: 'button',
              className: 'tc-button',
              disabled: busy || state.managementAvailable !== true || channels.length === 0,
              onClick: () => {
                const requested = {}
                for (const channel of channels) requested[channel.key] = false
                void props.store.write(requested)
              },
            },
            t('actionDisableAll'),
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'tc-button',
              disabled: busy,
              onClick: () => {
                void props.store.load()
              },
            },
            t('actionRefresh'),
          ),
          state.saving === true ? h('span', { className: 'tc-status' }, t('writing')) : null,
        ),
        h('div', { className: 'tc-group' }, h('div', { className: 'tc-group-title' }, t('groupFixed')), ...FIXED_ITEMS.map(fixedRow)),
        h('p', { className: 'tc-footnote' }, t('footnote')),
      )
    }

    /**
     * 当前界面语言，与词典兜底用的是同一套判断。
     * @returns `'zh'` 或 `'en'`。
     */
    function uiLanguage() {
      const lang = typeof document !== 'undefined' && document.documentElement ? document.documentElement.lang : ''
      const fallbackTag = typeof navigator !== 'undefined' ? navigator.language : ''
      const tag = String(lang || fallbackTag || 'zh').toLowerCase()
      return tag.startsWith('zh') ? 'zh' : 'en'
    }

    /**
     * 报一次心跳，让宿主知道这个 client 半边真的加载了、并且尝试注册了哪些座。
     *
     * 设置里看不到本页时，这是唯一能从宿主侧判断"client 没加载"还是"注册没生效"的办法：
     * 宿主 `/state` 的 `client` 字段为 null 就说明这一半从没跑起来。
     * @param seats - 已提交注册的座 id。
     */
    function sayHello(seats) {
      const body = JSON.stringify({ seats, locale: uiLanguage() })
      let left = 3
      const send = async () => {
        try {
          const response = await fetch(HELLO_URL, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body,
          })
          if (response.ok) return
        } catch (error) {
          console.warn(`[${NAMESPACE}] hello failed:`, error)
        }
        left -= 1
        if (left > 0) {
          // 面板可能先于宿主路由就位，隔一会儿再报一次。
          window.setTimeout(() => {
            void send()
          }, 1500)
        }
      }
      void send()
    }

    /**
     * 设置导航行上的小图标：一个被打叉的广播波纹。
     * @param props - 座传入的 `{ size, active }`。
     * @returns React 元素。
     */
    function TelemetryIcon(props) {
      const size = typeof props?.size === 'number' ? props.size : 16
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('circle', { cx: 8, cy: 8, r: 1.6, fill: 'currentColor' }),
        h('path', {
          d: 'M4.6 4.6a4.8 4.8 0 0 0 0 6.8M11.4 4.6a4.8 4.8 0 0 1 0 6.8',
          stroke: 'currentColor',
          'stroke-width': 1.2,
          'stroke-linecap': 'round',
        }),
        h('path', { d: 'M3 13 13 3', stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linecap': 'round' }),
      )
    }

    return {
      // 只等 `slots`：locale 服务缺失时 createLocaleFeed 会轮询并回落到内联字典，把 `locale` 也写进
      // inject 只会让整个 client 半边卡在等待里，连面板和心跳一起消失。
      inject: ['slots'],
      apply(ctx) {
        const locale = createLocaleFeed(ctx)
        ctx.effect(() => () => locale.dispose())
        const store = createStateStore()
        const t = (key, params) => locale.translate(key, params)
        const panel = (props) => h(TelemetryPanel, { ...props, store, t })
        const seats = []

        // DSH 设置里的一页。
        try {
          ctx.slots.inject('settings.section', () =>
            ctx.slots.register({ name: 'settings.section', id: 'telemetry-control', order: 61, label: () => t('settingsTitle') }, panel),
          )
          seats.push('settings.section')
        } catch (error) {
          console.warn(`[${NAMESPACE}] settings section was not registered:`, error)
        }

        // 导航行图标：注册 id 必须等于上面那一页的 id，否则不会渲染。
        try {
          ctx.slots.inject('settings.section.icon', () =>
            ctx.slots.register({ name: 'settings.section.icon', id: 'telemetry-control' }, TelemetryIcon),
          )
          seats.push('settings.section.icon')
        } catch (error) {
          console.warn(`[${NAMESPACE}] settings section icon was not registered:`, error)
        }

        // 插件页里本 bundle 那一行的 Configure 页（key = 包名#行 id）。
        try {
          ctx.slots.inject('plugins.row.config', () =>
            ctx.slots.register({ name: 'plugins.row.config', key: `${NAMESPACE}#telemetry-control`, locale: NAMESPACE }, panel),
          )
          seats.push('plugins.row.config')
        } catch (error) {
          console.warn(`[${NAMESPACE}] plugin row page was not registered:`, error)
        }

        sayHello(seats)
      },
    }
  },
})
