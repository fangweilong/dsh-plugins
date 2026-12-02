/**
 * `dsh-sidebar-refined` 的 client 半边（client half of the bundle）。
 *
 * 官方侧边栏本体不改：这一半只用自带样式表重绘它的行，另外占用几个小座——悬停卡片、工作区
 * 列表下方的会话队列、设置页里的「侧边栏（Refined）」一页，以及需要时才接管的两个品牌座
 * （`sidebar.brand.mark` / `sidebar.brand.name`，用来换 Logo 与名称）。
 *
 * 工作区标题行没有可用的扩展座，所以项目/git 徽章用生成的 CSS 画：每个工作区一条规则，
 * 匹配官方稳定的 `data-row-key="workspace:<id>"`，把徽章写进该行的 `::before`/`::after`
 * 盒子里，数据因此从不触碰 DOM。
 *
 * 装饰 bundle 的 client 半边由 Module Loader 以 ES module 加载，不能 import CSS module，
 * 样式表改为渲染一个 React `<style>` 元素；卸载时元素消失，不需要清理代码。
 *
 * 设置不再存在浏览器里：读取来自 host 的 `/state`，写入走 `PUT /dsh-sidebar-refined/settings`，
 * host 半边用 config editor 把值写进 profile 的 `cordis.patch.yml`，因此配置会随 profile 备份。
 */
window.__ModuleLoader__.load({
  id: 'dsh-sidebar-refined',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NAMESPACE = 'dsh-sidebar-refined'
    const STATE_URL = '/dsh-sidebar-refined/state'
    const REFRESH_INTERVAL_MS = 20_000

    /**
     * 等待 `/state` 的设置 store（由 `apply` 登记）。
     *
     * 快照 store 是整个模块共用的，设置 store 却每个 client context 一个；轮询拿到新配置时，
     * 这一组 store 一起采用，设置页与侧边栏因此同时重绘。
     * @type {Set<{ adopt: (remote: unknown) => void }>}
     */
    const remoteSettingsStores = new Set()

    /** 语言中立的项目标签：每个 locale 下读起来都一样。 */
    const KIND_LABELS = {
      rust: 'Rust',
      java: 'Java',
      frontend: 'Front',
      node: 'Node',
      python: 'Py',
      go: 'Go',
      dotnet: '.NET',
      php: 'PHP',
      ruby: 'Ruby',
      cpp: 'C++',
    }

    /** Kind colours, mirrored in the generated per-workspace rules. */
    const KIND_COLORS = {
      rust: '#d9785a',
      java: '#d0833a',
      frontend: '#5b7cfa',
      node: '#63a85f',
      python: '#4b8bbe',
      go: '#2fb6d4',
      dotnet: '#8b7bd8',
      php: '#7d86c9',
      ruby: '#cc5b52',
      cpp: '#d15b8e',
    }

    /**
     * Glyphs used in the workspace badge. Text rather than images, because generated CSS content
     * cannot be tinted per theme segment and must stay readable in both light and dark themes.
     * Every glyph here lives in the Arrows, Latin-1, or Miscellaneous Symbols blocks that Windows and
     * macOS system fonts cover, so no bundled icon font is needed and nothing renders as tofu.
     */
    const GIT_GLYPHS = {
      branch: '↳',
      dirty: '±',
      ahead: '↑',
      behind: '↓',
      missing: '⚠',
      detached: 'HEAD',
    }

    /** Longest branch name drawn in the workspace badge before it is elided. */
    const MAX_BRANCH_CHARS = 18

    const DICTS = {
      en: {
        workspace: 'Workspace',
        project: 'Project',
        git: 'Git',
        noGit: 'Not a git repository',
        detached: 'detached HEAD',
        changed: '{count} changed',
        ahead: '{count} to push',
        behind: '{count} to pull',
        missing: 'Folder is missing',
        activeSessions: 'Session queue',
        activeRunning: 'Running',
        activeApproval: 'Approval',
        activePlan: 'Plan review',
        activeQuestion: 'Answer',
        activeUntitled: 'Untitled session',
        activeDone: 'Finished',
        activeCollapse: 'Collapse the session queue',
        activeExpand: 'Expand the session queue',
        settingsTitle: 'Sidebar (Refined)',
        settingsSummary: 'Cards, live-state indicators and the session queue of the refined sidebar.',
        settingsNote: 'These choices are written into this profile\'s DSH configuration, so a configuration backup or a sync carries them to another machine. Saving one reloads the plugin once.',
        settingsSaving: 'Saving to the configuration file…',
        settingsFailed: 'Could not save:',
        settingsStale: 'Reload the plugin or restart the app once: the running host half has no settings route yet, so nothing can be written.',
        copyLanguage: 'Copy language',
        copyLanguageZh: 'Chinese, fixed',
        copyLanguageAuto: 'Follow the app',
        settingsLook: 'Look',
        settingsStartup: 'Startup',
        settingsStatus: 'Live state',
        settingsBadges: 'Workspace badges',
        settingsQueue: 'Session queue',
        workspaceStyle: 'Workspace style',
        workspaceStyleCard: 'Cards',
        workspaceStylePlain: 'Flat list (shipped)',
        spine: 'Nesting lines',
        statusIndicator: 'Running indicator',
        statusIndicatorRing: 'Rotating ring',
        statusIndicatorNative: 'Shipped dot',
        statusIndicatorNone: 'Hidden',
        pendingBadge: 'Pending badge',
        kindChip: 'Project type',
        gitBranch: 'Branch',
        gitChanges: 'Changed files',
        gitSync: 'Push / pull counts',
        hoverCard: 'Hover card',
        queue: 'Show the session queue',
        queueFinished: 'Keep finished sessions until opened',
        compactAccount: 'Compact account row (avatar and name become …)',
        skipStartupGate: 'Skip the startup welcome / sign-in layer',
        maximizeOnStartup: 'Maximize the window on startup (desktop app)',
        settingsBrand: 'Brand',
        brandMark: 'Logo image',
        brandMarkHint: 'An https image URL, or pick a file below',
        brandPick: 'Choose image…',
        brandClear: 'Clear',
        brandPickFailed: 'That file could not be read as an image.',
        brandMarkUnreachable: 'That image could not be loaded.',
        brandMarkSize: 'Square works best — 128 × 128 px stays sharp at the 24 px logo slot (bigger images are downscaled).',
        brandName: 'Name',
        brandNameHint: 'Leave empty for the shipped name',
      },
      zh: {
        workspace: '工作区',
        project: '项目',
        git: 'Git',
        noGit: '不是 Git 仓库',
        detached: '游离 HEAD',
        changed: '{count} 处待提交',
        ahead: '{count} 待推送',
        behind: '{count} 待拉取',
        missing: '目录不存在',
        activeSessions: '待处理会话',
        activeRunning: '运行中',
        activeApproval: '待审批',
        activePlan: '待审计划',
        activeQuestion: '待回答',
        activeUntitled: '未命名会话',
        activeDone: '已完成',
        activeCollapse: '收起待处理会话',
        activeExpand: '展开待处理会话',
        settingsTitle: '侧边栏（精修）',
        settingsSummary: '精修侧边栏的卡片、运行状态指示与会话队列选项。',
        settingsNote: '这些选项会写进当前 profile 的 DSH 配置文件（cordis.patch.yml），所以配置备份或同步能带到另一台机器。保存一次会重载本插件一次。',
        settingsSaving: '正在写入配置文件…',
        settingsFailed: '保存失败：',
        settingsStale: '需要重载插件或重启应用一次：正在运行的 host 半边还没有设置路由，现在写不进去。',
        copyLanguage: '文案语言',
        copyLanguageZh: '固定中文',
        copyLanguageAuto: '跟随应用',
        settingsLook: '外观',
        settingsStartup: '启动',
        settingsStatus: '运行状态',
        settingsBadges: '工作区徽章',
        settingsQueue: '会话队列',
        workspaceStyle: '工作区样式',
        workspaceStyleCard: '卡片',
        workspaceStylePlain: '平铺（原版）',
        spine: '层级连线',
        statusIndicator: '运行指示',
        statusIndicatorRing: '转环',
        statusIndicatorNative: '官方圆点',
        statusIndicatorNone: '不显示',
        pendingBadge: '待审批/待回答徽标',
        kindChip: '项目类型',
        gitBranch: '分支',
        gitChanges: '改动数',
        gitSync: '推送/拉取数',
        hoverCard: '悬停卡片',
        queue: '显示会话队列',
        queueFinished: '已完成会话保留到打开为止',
        compactAccount: '账号行简化（头像与昵称收成「…」）',
        skipStartupGate: '跳过启动时的欢迎 / 登录层',
        maximizeOnStartup: '启动时最大化窗口（桌面端）',
        settingsBrand: '品牌',
        brandMark: 'Logo 图片',
        brandMarkHint: 'https 图片地址，或点下方按钮选本地图片',
        brandPick: '选择图片…',
        brandClear: '清除',
        brandPickFailed: '这个文件读不出图片内容。',
        brandMarkUnreachable: '这张图片加载不出来。',
        brandMarkSize: '建议用正方形图片：128 × 128 px 在 24 px 的 Logo 位最清晰（更大的会自动缩小）。',
        brandName: '名称',
        brandNameHint: '留空则使用官方名称',
      },
    }

    /**
     * Locale feed for this page.
     *
     * The locale service can arrive after this bundle applies: its own `apply` awaits a host bridge
     * before calling `provide('locale')`, and a client bundle is never applied a second time. A
     * component that rendered inside that window would keep its first (fallback) strings for the
     * whole life of the page, so this feed watches for the service, binds as soon as it exists, and
     * notifies subscribers both on arrival and on every later language change.
     *
     * @param ctx - Client context.
     * @param settings - Settings store; its `copyLanguage` decides whether the service is used at all.
     * @returns Translator, a stable snapshot for `useSyncExternalStore`, subscribe and dispose.
     */
    function createLocaleFeed(ctx, settings) {
      let revision = 0
      let face = null
      let stopFace = null
      let timer = null
      let attempts = 0
      const listeners = new Set()

      /**
       * The pinned language, or `''` when the copy follows the app.
       * @returns A language id present in this bundle's dictionaries, or `''`.
       */
      const pinned = () => {
        const language = settings.getSnapshot().copyLanguage
        return language && DICTS[language] ? language : ''
      }

      const emit = () => {
        revision += 1
        for (const listener of [...listeners]) {
          try { listener() } catch { /* one listener must not strand the rest */ }
        }
      }

      /** Bind to the locale service as soon as it is provided. */
      const adopt = () => {
        const candidate = ctx.get('locale')
        if (!candidate) return false
        if (candidate !== face) {
          face = candidate
          try { face.register(NAMESPACE, DICTS) } catch { /* a hot re-apply registered these */ }
          if (typeof face.subscribe === 'function') {
            if (stopFace) stopFace()
            stopFace = face.subscribe(emit)
          }
        }
        return true
      }

      /** Wait for a service that is legitimately provided a few frames after apply. */
      const watch = () => {
        // A pinned copy language never reads the service, so there is nothing to wait for.
        if (pinned()) return
        if (timer !== null || stopFace !== null || adopt()) return
        timer = setInterval(() => {
          if (adopt()) {
            clearInterval(timer)
            timer = null
            emit()
            return
          }
          if (++attempts >= 120) {
            clearInterval(timer)
            timer = null
          }
        }, 250)
        if (typeof timer?.unref === 'function') timer.unref()
      }

      return {
        /**
         * Translate through the service once bound, else through the dictionaries in this bundle.
         * @param key - Dictionary key.
         * @param params - Placeholder values.
         * @returns Localized text.
         */
        translate(key, params) {
          // A pinned copy language skips the whole dance: the queue is one fixed block, and it must
          // not change language behind the person reading it.
          const language = pinned()
          if (language) return dictionaryTranslate(language, key, params)
          // First paint runs before any subscription exists, so try once here as well: a service
          // that is already provided should answer the very first label, not the second frame.
          if (face === null) adopt()
          if (face === null) watch()
          if (face !== null) {
            try {
              const text = face.bind(NAMESPACE)(key, params)
              // A service that never accepted this namespace answers with the key itself; the
              // bundle's own dictionary still has a word for it, so do not show the identifier.
              if (text !== key) return text
            } catch { /* fall through to the bundle */ }
          }
          return fallbackTranslate(key, params)
        },
        /** Snapshot for `useSyncExternalStore`; a revision bump means "re-read the strings". */
        getSnapshot: () => revision,
        /** Subscribe, and start watching for a service that is still missing. */
        subscribe: (listener) => {
          listeners.add(listener)
          watch()
          return () => { listeners.delete(listener) }
        },
        /** Release the service subscription and the watch timer. */
        dispose() {
          if (stopFace) { stopFace(); stopFace = null }
          if (timer !== null) { clearInterval(timer); timer = null }
        },
      }
    }

    /**
     * Translate one key from the dictionaries in this bundle.
     *
     * @param language - Language id to read first.
     * @param key - Dictionary key.
     * @param params - Placeholder values.
     * @returns Localized text.
     */
    function dictionaryTranslate(language, key, params) {
      const dictionary = DICTS[language] ?? DICTS.en
      const template = dictionary[key] ?? DICTS.en[key] ?? key
      if (!params) return template
      return template.replace(/\{(\w+)\}/g, (match, name) => name in params ? String(params[name]) : match)
    }

    /**
     * Translate from the dictionaries shipped with this bundle, for the page's own language.
     *
     * Used while the locale service is missing — a client bundle can apply before that service is
     * provided, and the plugin is not re-applied afterwards, so a key-only translator would leave
     * every label in its raw dictionary key for the rest of the page's life.
     *
     * @param key - Dictionary key.
     * @param params - Placeholder values.
     * @returns Localized text.
     */
    function fallbackTranslate(key, params) {
      const root = typeof document === 'undefined' ? null : document.documentElement
      const language = (root && root.lang) || (typeof navigator === 'undefined' ? '' : navigator.language) || 'en'
      const picked = /^zh(?:-|$)/i.test(language) ? 'zh' : 'en'
      return dictionaryTranslate(picked, key, params)
    }

    /** 设置写入的 host 路由（the host route that owns the settings document）。 */
    const SETTINGS_URL = '/dsh-sidebar-refined/settings'

    /** 本地 Logo 图片的 host 路由；线上图片由 `<img>` 直接加载，不走这条。 */
    const BRAND_MARK_URL = '/dsh-sidebar-refined/brand-mark'

    /** 旧版本把设置存在浏览器里；这个键只用于一次性迁移，迁移后就删掉。 */
    const LEGACY_SETTINGS_KEY = 'dsh-sidebar-refined.settings.v1'

    /**
     * 所有可配置项与默认值（every choice, with the value used until someone changes it）。
     *
     * 键同时是标签的字典键，设置页按键渲染控件；host 半边的 `index.js` 里有一份同样的
     * `SETTINGS_DEFAULTS` 用于校验与落盘，两边必须逐键一致。
     */
    const SETTINGS_DEFAULTS = {
      /** `card` 给每个工作区画一张卡片；`plain` 保留官方平铺列表。 */
      workspaceStyle: 'card',
      /** 连接工作区与它下面会话的竖线和刻度。 */
      spine: true,
      /** `ring` 自绘转环，`native` 保留官方状态点，`none` 腾空该格。 */
      statusIndicator: 'ring',
      /** 等待人工处理的会话上用实心徽标写 `!` / `?`。 */
      pendingBadge: true,
      /** 工作区标题里的项目类型 chip。 */
      kindChip: true,
      /** 工作区标题里的分支名。 */
      gitBranch: true,
      /** 工作区标题里的 `±n` 改动数。 */
      gitChanges: true,
      /** 工作区标题里的 `↑n` / `↓n` 推送与拉取数。 */
      gitSync: true,
      /** 悬停会话行时弹出的项目/git 小卡片。 */
      hoverCard: true,
      /** 工作区列表下方的会话队列。 */
      queue: true,
      /** 跑完但还没打开的会话是否留在队列里。 */
      queueFinished: true,
      /** 底部账号行只留一个 `⋯`，不显示登录用户的头像与昵称。 */
      compactAccount: true,
      /** 启动时把桌面欢迎/登录引导标成已完成，直接进主界面（写 DSH 设置文档）。 */
      skipStartupGate: true,
      /** 启动时把桌面主窗口最大化（等价于点标题栏上的最大化，不是全屏）；Web 端无窗口可操作。 */
      maximizeOnStartup: true,
      /** 本插件自己的文案语言：固定语言 id，或 `auto` 跟随应用。 */
      copyLanguage: 'zh',
      /** 自定义品牌图案：`http(s)` 图片地址、`data:image/...`，或本地图片的绝对路径。 */
      brandMark: '',
      /** 自定义品牌名称；留空则沿用官方名称。 */
      brandName: '',
    }

    /** 枚举型选项的白名单，用于校验配置里读到的值。 */
    const SETTINGS_ENUMS = {
      workspaceStyle: ['card', 'plain'],
      statusIndicator: ['ring', 'native', 'none'],
      copyLanguage: ['zh', 'auto'],
    }

    /**
     * 文本型选项的长度上限：配置是用户可手改的文件，超长的值既不该进界面也不该进请求。
     * 键不存在表示该文本项没有上限（当前没有这种项）。
     */
    const SETTINGS_TEXT_LIMITS = {
      // 选图会把图片压成 data URL 存进配置，上限留给 128px 的 PNG（约几十 KB）。
      brandMark: 262_144,
      brandName: 64,
    }

    /**
     * 把配置里读到的片段补全成完整、合法的设置。
     *
     * 配置补丁是用户可手改的文件，可能留着旧版本的键或写错类型：这里丢弃未知键、把越界的
     * 枚举值退回默认、缺失的开关保持默认，避免一份坏配置把侧边栏弄坏。
     * @param raw - 配置里的设置片段，可能为 null 或任意值。
     * @returns 完整设置。
     */
    function sanitizeSettings(raw) {
      const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
      const settings = {}
      for (const [key, fallback] of Object.entries(SETTINGS_DEFAULTS)) {
        const value = source[key]
        if (typeof fallback === 'boolean') {
          settings[key] = typeof value === 'boolean' ? value : fallback
        } else if (SETTINGS_ENUMS[key]) {
          settings[key] = SETTINGS_ENUMS[key].includes(value) ? value : fallback
        } else {
          const limit = SETTINGS_TEXT_LIMITS[key]
          settings[key] = typeof value === 'string'
            ? value.trim().slice(0, limit ?? value.length)
            : fallback
        }
      }
      return settings
    }

    /**
     * 两份设置是否逐键相同。
     * @param a - 设置。
     * @param b - 设置。
     * @returns 是否完全一致。
     */
    function sameSettings(a, b) {
      return Object.keys(SETTINGS_DEFAULTS).every((key) => a[key] === b[key])
    }

    /**
     * 读一个响应体为 JSON；空的或非 JSON 的响应返回 null。
     * @param response - fetch 的响应。
     * @returns 解析后的 JSON，或 null。
     */
    async function readJSON(response) {
      try { return await response.json() } catch { return null }
    }

    /**
     * 写设置后回读 `/state`，确认 host 真的把值写进去了。
     *
     * 保存会让 host 半边重载一次，`PUT` 的响应可能因此断开；这时不能凭异常就回滚界面，
     * 得先看一眼配置文件里的真实值。重试几次是因为重载期间路由会短暂不可用。
     * @param desired - 期望生效的设置。
     * @returns 是否已生效。
     */
    async function verifyApplied(desired) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
        try {
          const response = await fetch(STATE_URL, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          if (!response.ok) continue
          const payload = await response.json()
          if (!payload || typeof payload !== 'object' || !payload.settings) continue
          if (sameSettings(sanitizeSettings(payload.settings), desired)) return true
        } catch {
          // host 正在重启：再试一次。
        }
      }
      return false
    }

    /**
     * 设置 store：数据来自 host 的配置文档，写入通过 `PUT /dsh-sidebar-refined/settings`。
     *
     * 浏览器不再保存副本，所以设置会随 profile 配置一起备份、换机也还在。写入会让 host
     * 半边重载一次，因此失败时先回读判定真实结果，确实没写进去才回滚界面。
     * @returns Snapshot、订阅、写入与保存状态。
     */
    function createSettingsStore() {
      let current = sanitizeSettings(null)
      let saving = false
      let error = ''
      let migrated = false
      /** host 半边是否已经带上了设置路由；没带时（旧构建）连读都读不到。 */
      let stale = false
      const listeners = new Set()

      /**
       * 通知所有订阅者；一个订阅者出错不能拖住其它的。
       */
      const emit = () => {
        for (const listener of [...listeners]) {
          try { listener() } catch { /* 忽略单个订阅者的异常 */ }
        }
      }

      /**
       * 把旧版本存在浏览器里的设置搬进配置，只尝试一次。
       */
      const migrateLegacy = () => {
        if (migrated) return
        migrated = true
        let legacy = null
        try { legacy = JSON.parse(window.localStorage.getItem(LEGACY_SETTINGS_KEY) ?? 'null') } catch { legacy = null }
        if (!legacy || typeof legacy !== 'object') return
        void store.update(legacy)
        try { window.localStorage.removeItem(LEGACY_SETTINGS_KEY) } catch { /* 忽略 */ }
      }

      const store = {
        getSnapshot: () => current,
        /**
         * 保存状态，供设置页显示。
         * @returns 是否正在写、上一次失败的原因，以及 host 半边是否缺少设置路由。
         */
        status: () => ({ saving, error, stale }),
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        /**
         * 采用 host 读到的设置；读到空文档时顺手迁移旧浏览器副本。
         * @param remote - `/state` 里的 `settings` 字段。
         * @param fromHost - `payload` 里是否真的有 `settings` 字段；没有说明 host 是旧构建。
         */
        adopt(remote, fromHost = true) {
          if (fromHost === false) {
            // 旧构建没有这条路由：保留本地默认值，但让设置页说明为什么保存会失败。
            if (!stale) { stale = true; emit() }
            return
          }
          if (!remote || typeof remote !== 'object' || Array.isArray(remote)) { migrateLegacy(); return }
          if (Object.keys(remote).length === 0) { migrateLegacy(); return }
          const next = sanitizeSettings(remote)
          if (sameSettings(next, current)) return
          current = next
          emit()
        },
        /**
         * 写一项改动：先乐观更新界面，再交给 host 落盘；失败时回读，确实没写进去才回滚。
         * @param patch - 改动的键。
         */
        async update(patch) {
          const before = current
          const desired = sanitizeSettings({ ...before, ...patch })
          current = desired
          saving = true
          error = ''
          let status = 0
          emit()
          try {
            const response = await fetch(SETTINGS_URL, {
              method: 'PUT',
              credentials: 'same-origin',
              cache: 'no-store',
              headers: { 'content-type': 'application/json', accept: 'application/json' },
              body: JSON.stringify(patch),
            })
            status = response.status
            const payload = await readJSON(response)
            if (!response.ok) throw new Error((payload && payload.message) || ('HTTP ' + response.status))
            if (payload && payload.settings) current = sanitizeSettings(payload.settings)
          } catch (failure) {
            // 写入会让 host 重载一次，连接可能在中途断掉：回读一次再决定要不要回滚。
            const applied = await verifyApplied(desired)
            if (!applied) {
              current = before
              // 404 不是配置写错，而是这一版 host 半边还没有设置路由（需要重载才会出现）。
              error = status === 404 ? 'stale-host' : String((failure && failure.message) || failure)
            }
          } finally {
            saving = false
            emit()
            if (sameSettings(current, desired)) setTimeout(() => { void refresh() }, 400)
          }
        },
      }
      return store
    }

    /**
     * Sidebar restyle. Every rule is scoped to the shipped list area (`[data-sidebar-list-area]`)
     * so nothing leaks into other panels, and shipped class names are matched by their stable
     * local suffix because the build hash prefix changes between releases.
     */
    const CSS = `
/* Shared tokens. The footer lives outside \`[data-sidebar-list-area]\`, so the dock carries the
   same palette from this rule. Deliberately not \`--dsw-alias-brand-primary\`: dark themes can
   define that token as near-white, which turned every accent into a white pill. */
[data-sidebar-list-area],
.refined-dock {
  --refined-accent: #5b7cfa;
  --refined-warn: var(--dsw-alias-state-warn-primary, #d9a441);
  --refined-done: var(--dsw-alias-state-success-primary, #3f9e6a);
  --refined-muted: var(--dsw-alias-label-tertiary, #8a8f98);
  --refined-card-bg: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #ffffff) 46%, transparent);
  --refined-card-border: color-mix(in srgb, var(--dsw-alias-border-l1, #7f7f7f) 40%, transparent);
}

[data-sidebar-list-area] {
  --refined-spine: color-mix(in srgb, var(--dsw-alias-label-primary, #808080) 26%, transparent);
  /* The axis the tree runs on: the centre of the workspace row's disclosure arrow, in the
     coordinates of a row's own padding box. */
  --refined-spine-x: calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px) + 12px);
  /* Where a session's leading cell starts: just past the spine, not a wide gutter. */
  --refined-session-inset: 12px;
}

/* One card per workspace: the card is what separates workspaces from each other, and its offset
   carries the nesting depth of a workspace tree. */
[data-sidebar-list-area] [class*="groupSection"] {
  position: relative;
  margin: 2px 0 2px var(--dsh-workspace-indent, 0px);
  padding: 2px 2px 3px;
  border: 1px solid var(--refined-card-border);
  border-radius: 13px;
  background: var(--refined-card-bg);
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.03), 0 8px 16px -12px rgba(0, 0, 0, 0.45);
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
[data-sidebar-list-area] [class*="groupSection"] + [class*="groupSection"] { margin-top: 6px; }
[data-sidebar-list-area] [class*="groupSection"]:hover {
  border-color: color-mix(in srgb, var(--refined-accent) 26%, var(--refined-card-border));
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.04), 0 10px 20px -12px rgba(0, 0, 0, 0.5);
}

/* The tree spine: a hairline hanging from the workspace row down to the card's foot. Every session
   ticks off it, so the card reads as a parent with children rather than as a peer list. */
[data-sidebar-list-area] [class*="groupSection"]::after {
  content: '';
  position: absolute;
  top: 28px;
  bottom: 8px;
  left: calc(3px + var(--refined-spine-x));
  width: 1px;
  background: linear-gradient(to bottom, var(--refined-spine), transparent 95%);
  pointer-events: none;
}

/* Level one: the workspace title. The disclosure arrow is always visible and the folder icon
   yields its cell to it, so the row reads as a tree node even when the pointer is elsewhere. */
[data-sidebar-list-area] [class*="projectRow"] {
  position: relative;
  height: 30px;
  border-radius: 11px;
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--dsw-alias-label-primary, inherit);
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px) + 4px);
}
[data-sidebar-list-area] [class*="projectRow"] [class*="chevron"] { display: inline-flex !important; }
[data-sidebar-list-area] [class*="projectRow"] [class*="folder"] { display: none !important; }
[data-sidebar-list-area] [class*="projectRow"] [class*="arrow"] {
  color: var(--refined-muted);
  transition: transform 150ms ease, color 150ms ease;
}
[data-sidebar-list-area] [class*="projectRow"][aria-expanded="true"] [class*="arrow"] {
  color: var(--refined-accent);
}

/* Level two: sessions hang off the spine, slightly lighter and quieter than their workspace. */
[data-sidebar-list-area] [class*="groupSection"] > [class*="sessionRow"] {
  position: relative;
  height: 28px;
  border-radius: 8px;
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px) + var(--refined-session-inset));
}
/* The tick is skipped while the row shows the shipped drag-and-drop indicator, which draws into
   the same pseudo-element. */
[data-sidebar-list-area] [class*="groupSection"] > [class*="sessionRow"]:not([class*="dropBefore"])::before {
  content: '';
  position: absolute;
  left: var(--refined-spine-x);
  top: 50%;
  /* Runs from the spine to the middle of the session's leading cell, so a status dot sits on the
     line rather than beside it. */
  width: calc(var(--refined-session-inset) - 4px);
  height: 1px;
  background: var(--refined-spine);
  pointer-events: none;
}
/* The "show more" row is part of the same block, so it lines up with the session titles. */
[data-sidebar-list-area] [class*="sessionOverflowButton"] {
  padding-inline-start: calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px) + var(--refined-session-inset));
}
[data-sidebar-list-area] [class*="sessionRow"] [class*="title"] {
  font-size: 13px;
  line-height: 19px;
  color: var(--dsw-alias-label-secondary, inherit);
}
[data-sidebar-list-area] [class*="sessionRow"]:hover {
  background: color-mix(in srgb, var(--refined-accent) 9%, transparent);
}
[data-sidebar-list-area] [class*="sessionRow"][aria-selected="true"] {
  background: color-mix(in srgb, var(--refined-accent) 15%, transparent);
}
[data-sidebar-list-area] [class*="sessionRow"][aria-selected="true"] [class*="title"] {
  color: var(--dsw-alias-label-primary, inherit);
  font-weight: 500;
}
/* The marker for the open session sits in front of its title, so it travels with the text instead
   of hanging at the row's own left edge. */
[data-sidebar-list-area] [class*="sessionRow"][aria-selected="true"] [class*="title"]::before {
  content: '';
  display: inline-block;
  width: 3px;
  height: 12px;
  margin-right: 6px;
  border-radius: 2px;
  background: var(--refined-accent);
  vertical-align: -1px;
}

/* Live status indicators. The shipped status dot is an 8px half-moon loader that is hard to read
   at a glance, so each live session's leading cell is repainted by a generated rule (see
   \`statusRules\`): a rotating ring while the turn runs, and a filled badge while an interaction is
   pending. The rules keep the cell's own geometry and only hide the shipped dot underneath, so
   nothing is drawn on sessions that have no status. */
@keyframes refined-spin {
  to { transform: rotate(360deg); }
}
@keyframes refined-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.55; }
}
[data-sidebar-list-area] [class*="sessionRow"] > [class*="slot"]:first-child {
  position: relative;
}
/* The open session's marker and the shipped dot both live in this cell; the marker is drawn on the
   title, so only the dot's contents are hidden per live session. */
[data-sidebar-list-area] [class*="sessionRow"] > [class*="slot"]:first-child::before,
[data-sidebar-list-area] [class*="sessionRow"] > [class*="slot"]:first-child::after {
  z-index: 1;
}

/* One menu trigger per row: the quick-action strip folds into the row's own "…" menu. */
[data-sidebar-list-area] [class*="rowQuickActions"] { display: none !important; }
[data-sidebar-list-area] [class*="sessionRow"] [class*="rowActions"] { gap: 4px; }
[data-sidebar-list-area] [class*="sessionRow"] [class*="rowActions"] > * {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
}
[data-sidebar-list-area] [class*="projectRow"] [class*="rowActions"] { gap: 6px; }

/* The workspace badge lives in the header row's own pseudo-elements: the kind chip first, then the
   git summary. Text and position come from the generated rules below; this block is geometry. */
[data-sidebar-list-area] [class*="projectRow"]::before,
[data-sidebar-list-area] [class*="projectRow"]::after {
  content: none;
  flex: none;
  align-self: center;
  max-width: 42%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 10px;
  line-height: 16px;
  font-weight: 500;
  letter-spacing: 0;
  pointer-events: none;
}
[data-sidebar-list-area] [class*="projectRow"]::before {
  order: 1;
  margin-left: 6px;
  padding: 0 5px;
  border-radius: 5px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
[data-sidebar-list-area] [class*="projectRow"]::after {
  order: 2;
  margin-left: 6px;
  color: var(--refined-muted);
  font-variant-numeric: tabular-nums;
}

/* Hover-card section: the full project and git story for the Session's workspace. */
.refined-hover {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 214px;
  max-width: 320px;
  padding: 1px 0 2px;
}
.refined-hover-head {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-hovercard-label-primary, var(--dsw-alias-label-primary, inherit));
}
.refined-hover-path {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
  font-size: 10.5px;
  color: var(--dsw-alias-hovercard-label-tertiary, var(--refined-muted));
  word-break: break-all;
}
.refined-hover-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  font-size: 11px;
  color: var(--dsw-alias-hovercard-label-secondary, var(--dsw-alias-label-secondary, inherit));
}
.refined-hover-key {
  font-size: 10.5px;
  color: var(--dsw-alias-hovercard-label-tertiary, var(--refined-muted));
}
.refined-hover-warn { color: var(--refined-warn); }
.refined-kind {
  --refined-kind-color: #8a8f98;
  padding: 0 4px;
  border-radius: 4px;
  font-size: 9.5px;
  line-height: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--refined-kind-color);
  background: color-mix(in srgb, var(--refined-kind-color) 16%, transparent);
}
.refined-kind[data-kind="rust"] { --refined-kind-color: #d9785a; }
.refined-kind[data-kind="java"] { --refined-kind-color: #d0833a; }
.refined-kind[data-kind="frontend"] { --refined-kind-color: #5b7cfa; }
.refined-kind[data-kind="node"] { --refined-kind-color: #63a85f; }
.refined-kind[data-kind="python"] { --refined-kind-color: #4b8bbe; }
.refined-kind[data-kind="go"] { --refined-kind-color: #2fb6d4; }
.refined-kind[data-kind="dotnet"] { --refined-kind-color: #8b7bd8; }
.refined-kind[data-kind="php"] { --refined-kind-color: #7d86c9; }
.refined-kind[data-kind="ruby"] { --refined-kind-color: #cc5b52; }
.refined-kind[data-kind="cpp"] { --refined-kind-color: #d15b8e; }

/* ---- Active-sessions dock ---------------------------------------------------------------
   The workspace list ends where the sidebar's foot begins, and the only seat on that foot is
   \`sidebar.footer.action\`. The dock takes a full row of that flex container (order -1, 100%
   basis) so it reads as its own block between the workspace tree and the settings control, not
   as another button beside them. A wrapper is tolerated in case the slot machinery adds one. */
[class*="footerActions"]:has(.refined-dock) {
  flex-wrap: wrap;
  align-items: stretch;
  padding: 2px 6px 6px;
}
[class*="footerActions"] > *:has(.refined-dock) {
  display: flex;
  flex: 1 1 100%;
  order: -1;
  min-width: 0;
}

.refined-dock {
  display: flex;
  flex: 1 1 100%;
  flex-direction: column;
  order: -1;
  min-width: 0;
  /* The dock sits in the sidebar's foot, so it must never eat the workspace list: it yields to a
     short window instead of pushing the tree out of view. */
  min-height: 0;
  max-height: min(40vh, 300px);
  margin: 2px 2px 3px;
  padding: 4px 5px 5px;
  border: 1px solid var(--refined-card-border);
  border-radius: 12px;
  background: var(--refined-card-bg);
  box-shadow: 0 1px 1px rgba(0, 0, 0, 0.03), 0 8px 16px -12px rgba(0, 0, 0, 0.45);
}
/* The rail has no room for a list; the seat's wide prop already suppresses the dock there. */

.refined-dock-head {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 1px 4px 2px;
  border: 0;
  border-radius: 7px;
  background: none;
  color: var(--refined-muted);
  font: inherit;
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-align: left;
  cursor: pointer;
}
.refined-dock-head:hover { color: var(--dsw-alias-label-secondary, inherit); }
.refined-dock-title { flex: none; }
.refined-dock-count {
  flex: none;
  padding: 0 4px;
  border-radius: 5px;
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--refined-accent);
  background: color-mix(in srgb, var(--refined-accent) 16%, transparent);
}
.refined-dock-chevron {
  flex: none;
  margin-left: auto;
  font-size: 9px;
  line-height: 1;
  transition: transform 150ms ease;
}
.refined-dock-chevron[data-collapsed="true"] { transform: rotate(-90deg); }

.refined-dock-list {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 1px;
  min-height: 0;
  max-height: min(168px, 30vh);
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  padding-top: 2px;
}
.refined-dock-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 24px;
  padding: 0 5px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--dsw-alias-label-secondary, inherit);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.refined-dock-row:hover {
  color: var(--dsw-alias-label-primary, inherit);
  background: color-mix(in srgb, var(--refined-accent) 10%, transparent);
}
.refined-dock-row:focus-visible {
  outline: 1px solid var(--refined-accent);
  outline-offset: -1px;
}
.refined-dock-dot {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--refined-accent);
}
.refined-dock-row[data-state="running"] .refined-dock-dot {
  animation: refined-pulse 1.8s ease-in-out infinite;
}
.refined-dock-row[data-state="approval"] .refined-dock-dot {
  background: var(--refined-warn);
  animation: refined-pulse 1.4s ease-in-out infinite;
}
.refined-dock-row[data-state="plan-review"] .refined-dock-dot { background: #8b7bd8; }
.refined-dock-row[data-state="question"] .refined-dock-dot { background: var(--refined-accent); }
/* A finished session stays listed until it is opened, so its dot is steady: nothing is happening,
   the entry is a to-do. */
.refined-dock-row[data-state="done"] .refined-dock-dot { background: var(--refined-done); }
.refined-dock-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.refined-dock-state {
  flex: none;
  font-size: 10px;
  color: var(--refined-muted);
}
.refined-dock-row[data-state="approval"] .refined-dock-state { color: var(--refined-warn); }

@media (prefers-reduced-motion: reduce) {
  [data-sidebar-list-area] [class*="sessionRow"] > [class*="slot"]:first-child::before,
  [data-sidebar-list-area] [class*="sessionRow"] > [class*="slot"]:first-child::after,
  .refined-dock-dot,
  .refined-dock-chevron {
    animation: none;
    transition: none;
  }
}

/* 品牌的预览与选图控件在设置页里，类名自带 refined- 前缀，不碰官方选择器（样式见 SETTINGS_CSS）。 */
`

    /**
     * 设置页的样式表（stylesheet of the settings page）。
     *
     * 这一页在设置界面里，位于 `[data-sidebar-list-area]` 之外，所以它自带所需的调色板，
     * 不依赖侧边栏的令牌块。
     */
    const SETTINGS_CSS = `
.refined-settings {
  --refined-accent: #5b7cfa;
  --refined-muted: var(--dsw-alias-label-tertiary, #8a8f98);
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 2px 0 4px;
  font-size: 12.5px;
  color: var(--dsw-alias-label-secondary, inherit);
}
.refined-settings-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary, inherit);
}
.refined-settings-note {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--refined-muted);
}
.refined-settings-status {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--refined-muted);
}
.refined-settings-status[data-tone="error"] {
  color: var(--dsw-alias-state-error-primary, #d05555);
}
.refined-settings-group { display: flex; flex-direction: column; }
.refined-settings-group-title {
  margin-bottom: 2px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--refined-muted);
}
.refined-settings-row {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 30px;
  padding: 0 2px;
}
.refined-settings-row + .refined-settings-row {
  border-top: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1, #7f7f7f) 20%, transparent);
}
.refined-settings-row[data-disabled="true"] { opacity: 0.5; }
.refined-settings-label { flex: 1 1 auto; min-width: 0; }
.refined-settings-row input[type="checkbox"] {
  flex: none;
  width: 14px;
  height: 14px;
  accent-color: var(--refined-accent);
}
.refined-settings-row select,
.refined-settings-input {
  flex: none;
  width: 200px;
  max-width: 55%;
  padding: 2px 4px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1, #7f7f7f) 40%, transparent);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 12px;
}
.refined-settings-input:focus-visible {
  outline: 2px solid var(--refined-accent);
  outline-offset: -1px;
}
.refined-settings-row-brand {
  flex-wrap: wrap;
  row-gap: 6px;
  align-items: center;
  padding-bottom: 4px;
}
.refined-brand-tools {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 6px;
}
.refined-brand-preview {
  display: inline-flex;
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border-radius: 5px;
  background: color-mix(in srgb, var(--dsw-alias-border-l1, #7f7f7f) 18%, transparent);
}
.refined-brand-preview img {
  display: block;
  max-width: 24px;
  max-height: 24px;
  object-fit: contain;
  border-radius: 4px;
}
.refined-brand-pick,
.refined-brand-clear {
  padding: 2px 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1, #7f7f7f) 40%, transparent);
  border-radius: 6px;
  background: var(--dsw-alias-bg-layer-1, #ffffff);
  color: var(--dsw-alias-label-primary, inherit);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.refined-brand-pick:hover,
.refined-brand-clear:hover { background: color-mix(in srgb, var(--refined-accent) 12%, transparent); }
.refined-brand-file { display: none; }
.refined-brand-url { flex: 1 1 100%; width: auto; max-width: none; }
.refined-brand-hint { flex: 1 1 100%; font-size: 11px; color: var(--refined-muted, #8a8f98); }
.refined-brand-error { flex: 1 1 100%; font-size: 11px; color: var(--dsw-alias-state-error-primary, #d05555); }
`

    const EMPTY_SNAPSHOT = { generatedAt: '', workspaces: {}, sessions: {} }

    let snapshot = EMPTY_SNAPSHOT
    const listeners = new Set()
    let refreshTimer = null
    let inflight = null
    let watching = false

    /**
     * Read the host half's snapshot once. Concurrent callers share one request.
     * @returns The in-flight request.
     */
    function refresh() {
      if (inflight) return inflight
      inflight = (async () => {
        try {
          const response = await fetch(STATE_URL, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { accept: 'application/json' },
          })
          if (!response.ok) return
          const payload = await response.json()
          if (!payload || typeof payload !== 'object') return
          if (!payload.workspaces || !payload.sessions) return
          // 设置与工作区快照同源，一起采用：配置被手改后下一次轮询就会生效。
          // `settings` 字段本身缺失时是旧版 host（还没有保存路由），传给 store 让设置页说明原因。
          const hasSettings = Object.prototype.hasOwnProperty.call(payload, 'settings')
          for (const store of remoteSettingsStores) store.adopt(payload.settings, hasSettings)
          snapshot = {
            generatedAt: String(payload.generatedAt ?? ''),
            workspaces: payload.workspaces,
            sessions: payload.sessions,
          }
          for (const listener of [...listeners]) {
            try { listener() } catch { /* a broken subscriber must not stop the others */ }
          }
        } catch {
          // Host half not loaded yet, or a transient failure: keep the previous snapshot and let
          // the next poll retry.
        } finally {
          inflight = null
        }
      })()
      return inflight
    }

    /**
     * Start background refreshes while at least one component is mounted.
     */
    function startWatching() {
      if (watching) return
      watching = true
      refresh()
      refreshTimer = setInterval(refresh, REFRESH_INTERVAL_MS)
      document.addEventListener('visibilitychange', onVisibilityChange)
    }

    /**
     * Stop background refreshes once the last subscriber unmounts.
     */
    function stopWatching() {
      if (!watching) return
      watching = false
      if (refreshTimer !== null) clearInterval(refreshTimer)
      refreshTimer = null
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }

    /**
     * A sidebar that comes back into view may be out of date, so refresh immediately.
     */
    function onVisibilityChange() {
      if (document.visibilityState === 'visible') refresh()
    }

    /**
     * Subscribe to snapshot changes.
     * @param listener - Called after every snapshot replacement.
     * @returns Unsubscribe.
     */
    function subscribe(listener) {
      listeners.add(listener)
      if (listeners.size === 1) startWatching()
      // 新挂载的组件（例如刚打开设置页）应当看到最新的配置，而不是等下一轮轮询。
      else refresh()
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) stopWatching()
      }
    }

    /**
     * @returns The current snapshot.
     */
    function getSnapshot() {
      return snapshot
    }

    /**
     * Read a HostObservable-shaped store (`getSnapshot`/`subscribe`) through React, tolerating
     * builds without `useSyncExternalStore`.
     * @param store - The store to follow.
     * @returns The current value.
     */
    function useStore(store) {
      if (typeof React.useSyncExternalStore === 'function') {
        return React.useSyncExternalStore(
          (listener) => store.subscribe(listener),
          () => store.getSnapshot(),
        )
      }
      const [value, setValue] = React.useState(() => store.getSnapshot())
      React.useEffect(() => store.subscribe(() => setValue(store.getSnapshot())), [store])
      return value
    }

    /**
     * 一个永不变化、也永远为空的 store：给这一版没提供某服务的构建用。座照旧注册，只是渲染不出
     * 东西——好过整个 client 半边在 apply 阶段抛错。
     */
    const EMPTY_STORE = {
      subscribe: () => () => {},
      getSnapshot: () => undefined,
    }

    /** The workspace snapshot as a store, so components can share the polling subscription. */
    const snapshotStore = {
      subscribe: (listener) => subscribe(listener),
      getSnapshot: () => getSnapshot(),
    }

    /**
     * @returns The current workspace snapshot.
     */
    function useSnapshot() {
      return useStore(snapshotStore)
    }

    /**
     * The workspace a Session belongs to.
     * @param data - Route snapshot.
     * @param sessionId - Session to look up.
     * @returns Workspace description, or null.
     */
    function workspaceOf(data, sessionId) {
      const workspaceId = data.sessions[sessionId]
      if (!workspaceId) return null
      return data.workspaces[workspaceId] ?? null
    }

    /** Pending kinds the sidebar can show, in the order a person should handle them. */
    const PENDING_RANK = { approval: 0, 'plan-review': 1, question: 2 }

    /** Whether the dock remembers its collapsed state between reloads. */
    const DOCK_COLLAPSED_KEY = 'dsh-sidebar-refined.dock-collapsed'

    /**
     * Normalize a domain-owned pending kind to one this plugin renders.
     * @param kind - `SessionPendingInteraction['kind']`.
     * @returns The kind, or undefined when it has no sidebar presentation.
     */
    function pendingKindOf(kind) {
      return kind === 'approval' || kind === 'plan-review' || kind === 'question' ? kind : undefined
    }

    /**
     * Last path segment, used as a title of last resort for a session that has none.
     * @param path - Absolute path.
     * @returns The final segment.
     */
    function baseName(path) {
      const trimmed = String(path ?? '').replace(/[\\/]+$/, '')
      const parts = trimmed.split(/[\\/]/)
      return parts[parts.length - 1] ?? ''
    }

    /**
     * Everything the dock lists: sessions that run now, wait for a person, or finished while the
     * person looked elsewhere.
     *
     * A pending interaction outranks running activity because it is the only state that needs the
     * person; a finished-but-unread session comes last, because it is the one entry that stops
     * being interesting once opened. Within the same rank the most recently updated session comes
     * first, so the row the person just left stays at the top.
     *
     * @param statuses - `SessionStatusSnapshot`.
     * @param list - `SessionListState` (titles and freshness).
     * @param t - Translator.
     * @returns Entries ready to render, most urgent first.
     */
    function activeEntries(statuses, list, t) {
      const byId = list && list.byId ? list.byId : {}
      const entries = []
      for (const [id, status] of statuses || []) {
        if (!status) continue
        const pending = status.pendingInteraction ? pendingKindOf(status.pendingInteraction.kind) : undefined
        const finished = pending === undefined && status.running !== true && status.completionUnread === true
        if (pending === undefined && status.running !== true && !finished) continue
        const summary = byId[id]
        // A subagent's own Session is reachable through its parent in the tree; listing it here
        // would show the same work twice and bury the conversation a person actually opens.
        if (summary && summary.origin === 'subagent') continue
        const title = summary && summary.title ? summary.title.trim() : ''
        entries.push({
          id,
          kind: pending ?? (finished ? 'done' : undefined),
          title: title || (summary && summary.cwd ? baseName(summary.cwd) : '') || t('activeUntitled'),
          updatedAt: summary && Number.isFinite(summary.updatedAt) ? summary.updatedAt : 0,
        })
      }
      const rank = (entry) => entry.kind === undefined ? 3 : entry.kind === 'done' ? 4 : PENDING_RANK[entry.kind]
      entries.sort((a, b) => rank(a) - rank(b)
        || b.updatedAt - a.updatedAt
        || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      return entries
    }

    /**
     * The dock row's state label.
     * @param entry - Entry from `activeEntries`.
     * @param t - Translator.
     * @returns Localized label.
     */
    function entryLabel(entry, t) {
      switch (entry.kind) {
        case 'approval': return t('activeApproval')
        case 'plan-review': return t('activePlan')
        case 'question': return t('activeQuestion')
        case 'done': return t('activeDone')
        default: return t('activeRunning')
      }
    }

    /**
     * Generated rules that draw the live-session indicator in place of the shipped status dot.
     *
     * The leading cell of a session row holds the shipped dots only while the session is not idle,
     * so one rule per live session can hide those dots and paint this plugin's indicator into the
     * same cell with pseudo-elements: a rotating ring while a turn runs, a filled badge with `!`
     * or `?` while an interaction is pending. Attributes are never written to the DOM, which keeps
     * the shipped rows untouched; React replacing the cell content does not affect pseudo-elements.
     *
     * The settings page decides what is drawn: the shipped dot can stay (`native`), the cell can be
     * left empty (`none`), and the pending badge can be turned off on its own.
     *
     * @param statuses - `SessionStatusSnapshot`.
     * @param settings - Indicator choices.
     * @returns CSS rules, one group per session that has a live state.
     */
    function statusRules(statuses, settings) {
      const mode = settings.statusIndicator
      // `native` means "do not touch the cell": the shipped dot is the whole indicator.
      if (mode === 'native') return ''
      const rules = []
      for (const [id, status] of statuses || []) {
        if (!status) continue
        const kind = status.pendingInteraction ? pendingKindOf(status.pendingInteraction.kind) : undefined
        if (kind === undefined && status.running !== true) continue
        const cell = '[data-sidebar-list-area] [data-row-key=' + cssAttribute('session:' + id)
          + '] > [class*="slot"]:first-child'
        const hideShipped = () => {
          rules.push(cell + '{position:relative}')
          rules.push(cell + ' > *{opacity:0}')
        }
        if (kind === undefined) {
          // A running turn without a badge wanted: either the ring, or an empty cell.
          if (mode === 'none') { hideShipped(); continue }
          hideShipped()
          rules.push(cell + '::before{content:"";position:absolute;inset:0;margin:auto;box-sizing:border-box;'
            + 'width:10px;height:10px;'
            + 'border:2px solid color-mix(in srgb, var(--refined-accent) 20%, transparent);'
            + 'border-top-color:var(--refined-accent);border-radius:50%;'
            + 'animation:refined-spin .9s linear infinite}')
          continue
        }
        // A pending interaction with its badge turned off: keep the shipped dot (or the empty cell
        // when nothing at all is wanted), because that dot still tells the user something waits.
        if (!settings.pendingBadge) {
          if (mode === 'none') hideShipped()
          continue
        }
        hideShipped()
        const color = kind === 'approval'
          ? 'var(--refined-warn)'
          : kind === 'plan-review' ? '#8b7bd8' : 'var(--refined-accent)'
        const glyph = kind === 'question' ? '?' : '!'
        rules.push(cell + '::before{content:"";position:absolute;inset:0;margin:auto;box-sizing:border-box;'
          + 'width:13px;height:13px;'
          + 'border-radius:50%;background:' + color
          + ';animation:refined-pulse 1.6s ease-in-out infinite}')
        rules.push(cell + '::after{content:' + cssString(glyph)
          + ';position:absolute;inset:0;margin:auto;box-sizing:border-box;width:13px;height:13px;display:flex;'
          + 'align-items:center;justify-content:center;font-size:9px;font-weight:700;line-height:1;'
          + 'color:#fff;pointer-events:none}')
      }
      return rules.join('\n')
    }

    /**
     * Generated rules that undo the card decoration when the settings page asks for the shipped
     * flat list.
     *
     * The stylesheet always paints cards, because that is the default; turning cards off has to
     * remove what the base rules add rather than ship a second stylesheet, and a later switch back
     * needs no reload.
     *
     * @param settings - Layout choices.
     * @returns CSS rules, empty for the default card layout.
     */
    function layoutRules(settings) {
      if (settings.workspaceStyle !== 'plain' && settings.spine) return ''
      const rules = []
      if (settings.workspaceStyle === 'plain') {
        rules.push('[data-sidebar-list-area] [class*="groupSection"]{margin:0;padding:0;border:0;'
          + 'border-radius:0;background:none;box-shadow:none}')
        rules.push('[data-sidebar-list-area] [class*="groupSection"] + [class*="groupSection"]{margin-top:0}')
        // Back to the shipped inset, so the flat list aligns with the rows above it.
        rules.push('[data-sidebar-list-area] [class*="groupSection"] > [class*="sessionRow"]{'
          + 'padding-inline-start:calc(var(--dsh-sidebar-row-padding, 8px) - var(--dsh-sidebar-paint-inset, 0px))}')
      }
      if (settings.workspaceStyle === 'plain' || !settings.spine) {
        rules.push('[data-sidebar-list-area] [class*="groupSection"]::after{content:none}')
        rules.push('[data-sidebar-list-area] [class*="groupSection"] > [class*="sessionRow"]::before{content:none}')
      }
      return rules.join('\n')
    }

    /**
     * @returns Whether the dock was collapsed the last time it was toggled.
     */
    function readDockCollapsed() {
      try { return window.localStorage.getItem(DOCK_COLLAPSED_KEY) === '1' } catch { return false }
    }

    /**
     * Remember the dock's collapsed state; storage can be unavailable, which only loses the memory.
     * @param collapsed - New state.
     */
    function writeDockCollapsed(collapsed) {
      try { window.localStorage.setItem(DOCK_COLLAPSED_KEY, collapsed ? '1' : '0') } catch { /* not persisted */ }
    }

    /**
     * Human summary of everything the git probe found.
     * @param git - Git status.
     * @param t - Translator.
     * @returns Parts of the tooltip, in reading order.
     */
    function gitSummary(git, t) {
      const parts = []
      if (git.detached) parts.push(t('detached'))
      else if (git.branch) parts.push(git.branch)
      if (git.dirty > 0) parts.push(t('changed', { count: git.dirty }))
      if (git.ahead > 0) parts.push(t('ahead', { count: git.ahead }))
      if (git.behind > 0) parts.push(t('behind', { count: git.behind }))
      return parts
    }

    /**
     * A CSS string literal, escaped the way the CSS syntax requires.
     * @param value - Raw text.
     * @returns Quoted, escaped literal.
     */
    function cssString(value) {
      const escaped = String(value)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/[\r\n]+/g, ' ')
      return '"' + escaped + '"'
    }

    /**
     * An attribute selector value, escaped like a CSS identifier string.
     * @param value - Raw attribute value.
     * @returns Quoted, escaped literal.
     */
    function cssAttribute(value) {
      return cssString(value)
    }

    /**
     * The kind chip text, e.g. `Front`, or empty when nothing was detected.
     * @param workspace - Workspace description.
     * @returns Chip text.
     */
    function kindChipText(workspace) {
      const kind = workspace.primary
      if (!kind) return ''
      return KIND_LABELS[kind] ?? kind
    }

    /**
     * The git badge text, e.g. `↳ main ±3 ↑1 ↓2`, or empty when nothing was asked for or git says
     * nothing.
     * @param git - Git status.
     * @param settings - Badge choices; a disabled part is simply left out.
     * @returns Badge text.
     */
    function gitBadgeText(git, settings) {
      const parts = []
      if (settings.gitBranch) {
        if (git.detached) parts.push(GIT_GLYPHS.branch + ' ' + GIT_GLYPHS.detached)
        else if (git.branch) {
          const branch = git.branch.length > MAX_BRANCH_CHARS
            ? git.branch.slice(0, MAX_BRANCH_CHARS - 1) + '…'
            : git.branch
          parts.push(GIT_GLYPHS.branch + ' ' + branch)
        }
      }
      if (settings.gitChanges && git.dirty > 0) parts.push(GIT_GLYPHS.dirty + git.dirty)
      if (settings.gitSync && git.ahead > 0) parts.push(GIT_GLYPHS.ahead + git.ahead)
      if (settings.gitSync && git.behind > 0) parts.push(GIT_GLYPHS.behind + git.behind)
      return parts.join(' ')
    }

    /**
     * Generated rules that write the project/git badge into one workspace header row each.
     *
     * The header row renders no seat, so the badge is data-driven CSS: the shipped row carries
     * `data-row-key="workspace:<id>"`, and one rule per workspace fills its `::before` (kind chip,
     * tinted with the kind colour) and `::after` (git summary, muted). No DOM is written, and a
     * part turned off on the settings page simply generates no rule for it.
     *
     * @param data - Route snapshot.
     * @param settings - Badge choices.
     * @returns CSS rules, one per workspace part that has something to show.
     */
    function headerRules(data, settings) {
      const rules = []
      for (const workspace of Object.values(data.workspaces)) {
        const selector = '[data-sidebar-list-area] [data-row-key=' + cssAttribute('workspace:' + workspace.id) + ']'
        const chip = settings.kindChip ? kindChipText(workspace) : ''
        const git = workspace.git ?? null
        const badge = (workspace.missing ? GIT_GLYPHS.missing + ' ' : '') + (git ? gitBadgeText(git, settings) : '')
        if (chip) {
          const color = KIND_COLORS[workspace.primary] ?? '#8a8f98'
          rules.push(selector + '::before{content:' + cssString(chip)
            + ';color:' + color
            + ';background:color-mix(in srgb, ' + color + ' 16%, transparent)}')
        }
        if (badge.trim()) {
          rules.push(selector + '::after{content:' + cssString(badge) + '}')
        }
      }
      return rules.join('\n')
    }

    /**
     * The hover card's project section: full workspace path, every detected kind, and git state.
     * @param props - Seat props carrying the Session id and this plugin's translator.
     * @returns Hover section, or null when the Session's workspace is unknown.
     */
    function SessionHover(props) {
      const data = useSnapshot()
      const settings = useStore(props.settings)
      if (!settings.hoverCard) return null
      const workspace = props.sessionId ? workspaceOf(data, props.sessionId) : null
      if (!workspace) return null
      const t = props.t
      const git = workspace.git
      const kinds = Array.isArray(workspace.kinds) && workspace.kinds.length
        ? workspace.kinds
        : (workspace.primary ? [workspace.primary] : [])
      const summary = git ? gitSummary(git, t) : []
      return h('div', { className: 'refined-hover' },
        h('div', { className: 'refined-hover-head' },
          h('span', null, workspace.title || workspace.path),
          workspace.missing ? h('span', { className: 'refined-hover-warn' }, t('missing')) : null),
        h('div', { className: 'refined-hover-path' }, workspace.path),
        kinds.length
          ? h('div', { className: 'refined-hover-row' },
            h('span', { className: 'refined-hover-key' }, t('project')),
            ...kinds.map((kind) => h('span', { key: kind, className: 'refined-kind', 'data-kind': kind }, KIND_LABELS[kind] ?? kind)))
          : null,
        h('div', { className: 'refined-hover-row' },
          h('span', { className: 'refined-hover-key' }, t('git')),
          h('span', null, summary.length ? summary.join(' · ') : t('noGit'))))
    }

    /**
     * The dock above the settings control: every session that is running now, waits for a person, or
     * finished while the person was elsewhere — most urgent first, one click from the conversation.
     *
     * A finished session leaves the list by itself: opening it makes it the main view, and the
     * shipped status service drops its "completion unread" flag once a session is on screen. There is
     * therefore no local bookkeeping to keep in step with the real state.
     *
     * It renders nothing while every session is idle, so the sidebar keeps its space when there is
     * no work to show; the collapsed state is remembered because a narrow sidebar may prefer the
     * count over the list.
     *
     * @param props - Seat props (`wide`), the status/list stores, the translator, and navigation.
     * @returns The dock, or null when it has nothing to say.
     */
    function ActiveSessions(props) {
      const statuses = useStore(props.statusStore)
      const list = useStore(props.listStore)
      // Subscribed so an arriving locale service re-renders the labels instead of freezing the
      // fallback strings this component happened to paint first.
      useStore(props.localeFeed)
      const settings = useStore(props.settings)
      const data = useSnapshot()
      const [collapsed, setCollapsed] = React.useState(readDockCollapsed)
      const t = props.t
      const entries = activeEntries(statuses, list, t)
        .filter((entry) => settings.queueFinished || entry.kind !== 'done')
      if (props.wide === false || !settings.queue || entries.length === 0) return null

      const toggle = () => {
        setCollapsed((value) => {
          const next = !value
          writeDockCollapsed(next)
          return next
        })
      }

      return h('div', { className: 'refined-dock' },
        h('button', {
          type: 'button',
          className: 'refined-dock-head',
          onClick: toggle,
          'aria-expanded': collapsed ? 'false' : 'true',
          title: t(collapsed ? 'activeExpand' : 'activeCollapse'),
        },
          h('span', { className: 'refined-dock-title' }, t('activeSessions')),
          h('span', { className: 'refined-dock-count' }, String(entries.length)),
          h('span', {
            className: 'refined-dock-chevron',
            'data-collapsed': collapsed ? 'true' : 'false',
          }, '▾')),
        collapsed ? null : h('div', { className: 'refined-dock-list' },
          entries.map((entry) => {
            const workspace = workspaceOf(data, entry.id)
            const label = entryLabel(entry, t)
            const name = workspace ? (workspace.title || workspace.path) : ''
            return h('button', {
              key: entry.id,
              type: 'button',
              className: 'refined-dock-row',
              'data-state': entry.kind ?? 'running',
              onClick: () => props.openSession(entry.id),
              title: entry.title + ' — ' + label + (name ? ' · ' + name : ''),
            },
              h('span', { className: 'refined-dock-dot' }),
              h('span', { className: 'refined-dock-name' }, entry.title),
              h('span', { className: 'refined-dock-state' }, label))
          })))
    }

    /**
     * 自定义 Logo 的图片来源（image source of the configured mark）。
     *
     * `http(s)` 地址与内联的 `data:image/...` 交给 `<img>` 直接加载；其余值按本地图片路径处理，
     * 由 host 路由回传字节——浏览器不能读本地文件，这一步只能由 host 半边做。
     * @param mark - `brandMark` 设置值。
     * @returns `<img>` 的 src；空字符串表示没有配置。
     */
    function brandImageSrc(mark) {
      const value = mark.trim()
      if (!value) return ''
      if (/^(?:https?:)?\/\//i.test(value) || /^data:image\//i.test(value)) return value
      return `${BRAND_MARK_URL}?path=${encodeURIComponent(value)}`
    }

    /**
     * 图片地址能否真的加载（whether the configured image loads）。
     *
     * 覆盖规则会先把官方图形藏起来：如果地址是错的，屏幕上就只剩一块空白。所以先用一个离屏
     * `<img>` 探一次，失败时撤掉规则、让官方鱼标回来。没有 `Image` 的环境（测试、SSR）按可用处理。
     * @param src - 图片来源；空字符串表示没有配置。
     * @returns 可以安全覆盖时为 `true`。
     */
    function useImageReady(src) {
      const [ready, setReady] = React.useState(Boolean(src))
      React.useEffect(() => {
        if (!src || typeof Image === 'undefined') return undefined
        let alive = true
        setReady(true)
        const probe = new Image()
        probe.onload = () => { if (alive) setReady(true) }
        probe.onerror = () => { if (alive) setReady(false) }
        probe.src = src
        return () => { alive = false }
      }, [src])
      return src !== '' && ready
    }

    /**
     * 账号行的简化规则（compact account row）。
     *
     * 官方账号按钮登录后显示头像与昵称，占掉 footer 一大块；未登录时它本来就只是一个 `⋯` 图标。
     * 这里把登录态也收成同样的样子：头像与昵称藏起来，按钮上用 `::after` 画三个点。按钮本身、
     * 点击展开的菜单、未读提示都不动——只是不再暴露"谁在用"。
     *
     * 选择器挂在官方按钮稳定的 `data-signed-out` 属性上，不依赖 hash 类名的前缀。
     * @param settings - 当前设置。
     * @returns 需要的 CSS；关闭该项时为空。
     */
    function accountRules(settings) {
      if (!settings.compactAccount) return ''
      return [
        'button[data-signed-out] [class*="avatar"] { display: none; }',
        'button[data-signed-out] [class*="label"] { display: none; }',
        // 未登录时官方已经在按钮里画好省略号图标，登录态才需要补这一个。
        "button[data-signed-out='false']:not([data-collapsed='true']) { height: 32px; }",
        "button[data-signed-out='false']::after {",
        "  content: '⋯';",
        '  font-size: 14px;',
        '  line-height: 20px;',
        '  color: var(--dsw-alias-label-primary, inherit);',
        '}',
      ].join('\n')
    }

    /**
     * 品牌位的覆盖规则（brand overrides）。
     *
     * `sidebar.brand.mark` / `sidebar.brand.name` 是 single 座，官方组件先占了位，第三方注册在
     * 运行版本里不一定能盖掉它。这里改用样式表：官方的 mark 元素仍渲染，但把它的图形藏起来、
     * 用背景图显示自定义图片；名字元素清空文字后用 `::after` 写入自定义名称。清空设置时不出
     * 任何规则，官方品牌原样可见——这也让预览与侧边栏在同一次提交里同时更新。
     *
     * @param settings - 当前设置。
     * @param markReady - 配置的图片已经加载成功；`false` 时不出 Logo 规则。
     * @returns 该设置需要的 CSS，空字符串表示沿用官方品牌。
     */
    function brandRules(settings, markReady) {
      const mark = markReady ? brandImageSrc(settings.brandMark) : ''
      const name = settings.brandName.trim()
      if (!mark && !name) return ''
      const parts = []
      if (mark) {
        // 图片 URL 里可能有引号或反斜杠，统一走 cssString 转义后再塞进 url()。
        const url = `url(${cssString(mark)})`
        parts.push(
          `[class*="logoRow"] [class*="brandMark"], [class*="railMark"] {`,
          `  background-image: ${url};`,
          '  background-position: center;',
          '  background-size: contain;',
          '  background-repeat: no-repeat;',
          '}',
          // 官方图形可能包在好几层里，所以用后代选择器而不是直接子元素；`!important` 是为了压过
          // 官方组件的行内样式。用 opacity 而不是 display：图形继续占着 24px，容器尺寸不会塌。
          `[class*="logoRow"] [class*="brandMark"] *, [class*="railMark"] * {`,
          '  opacity: 0 !important;',
          '}',
        )
      }
      if (name) {
        parts.push(
          `[class*="logoRow"] [class*="brandName"] { font-size: 0 !important; letter-spacing: 0 !important; }`,
          // 官方名称可能是文字、也可能是带 `fill` 的 SVG 字标，两种都要拿走。这里用 display
          // 而不是 visibility：visibility 会把原文字的位置留着，自定义名称就被挤到它后面，
          // 看起来像"追加"；display 之后容器里只剩 `::after`，才是真正的替换。
          `[class*="logoRow"] [class*="brandName"] * {`,
          '  display: none !important;',
          '}',
          `[class*="logoRow"] [class*="brandName"]::after {`,
          `  content: ${cssString(name)};`,
          '  display: block;',
          '  min-width: 0;',
          '  overflow: hidden;',
          '  text-overflow: ellipsis;',
          '  white-space: nowrap;',
          '  font-size: 18px !important;',
          '  font-weight: 600;',
          '  letter-spacing: 0.04em;',
          '  line-height: 24px;',
          '  color: var(--dsw-alias-label-primary, #ffffff);',
          '}',
        )
      }
      return parts.join('\n')
    }

    /**
     * 把用户选中的本地图片压成一张小图（data URL），让它能直接存进配置。
     *
     * 配置会写进 profile 的 `cordis.patch.yml`，原图动辄几百 KB 不适合入档；128px 以内足够
     * 24px 的 Logo 位与视网膜屏使用，又能让配置保持可读。
     * @param file - 文件输入框选中的图片。
     * @returns 压缩后的 `data:image/png;base64,...`，失败时为 `null`。
     */
    async function shrinkImage(file) {
      if (typeof document === 'undefined' || typeof FileReader === 'undefined') return null
      const dataUrl = await new Promise((resolve) => {
        const reader = new FileReader()
        reader.onerror = () => resolve(null)
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
        reader.readAsDataURL(file)
      })
      if (!dataUrl) return null
      const image = await new Promise((resolve) => {
        const node = new Image()
        node.onerror = () => resolve(null)
        node.onload = () => resolve(node)
        node.src = dataUrl
      })
      if (!image) return null
      const canvas = document.createElement('canvas')
      const context = canvas.getContext('2d')
      if (!context) return null
      /**
       * 把图片按边长上限重画一次并编码。
       *
       * 优先 WebP：同样的观感只有 PNG 的几分之一，配置里少几十 KB；浏览器不支持时回落 PNG。
       * @param limit - 最长边像素。
       * @returns data URL，失败时为 `null`。
       */
      const encode = (limit) => {
        const natural = Math.max(image.naturalWidth || limit, image.naturalHeight || limit)
        const scale = Math.min(1, limit / natural)
        canvas.width = Math.max(1, Math.round((image.naturalWidth || limit) * scale))
        canvas.height = Math.max(1, Math.round((image.naturalHeight || limit) * scale))
        context.clearRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        try {
          const webp = canvas.toDataURL('image/webp', 0.9)
          return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png')
        } catch {
          return null
        }
      }
      // 配置是写进 YAML 的，别让一张图把它撑到几 MB：先在 128px 上试，超预算就继续降。
      for (const limit of [128, 96, 64]) {
        const encoded = encode(limit)
        if (encoded && encoded.length <= 200_000) return encoded
      }
      return encode(64)
    }

    /**
     * Logo 设置行：预览 + 选图按钮 + 图片地址输入框 + 清除。
     *
     * 地址仍可手填（线上图片或 `data:`），但本地图片走文件选择，避免让用户自己找路径。
     * @param props - 设置 store 与翻译函数。
     * @returns 一行 Logo 设置。
     */
    function BrandMarkRow(props) {
      const settings = useStore(props.settings)
      const [draft, setDraft] = React.useState(settings.brandMark)
      const [editing, setEditing] = React.useState(false)
      const [error, setError] = React.useState('')
      const fileInput = React.useRef(null)
      React.useEffect(() => { if (!editing) setDraft(settings.brandMark) }, [settings.brandMark, editing])

      /**
       * 把输入框里的地址写进配置（与当前值相同就不写，省掉一次 host 重载）。
       * @param event - 失焦事件。
       */
      const commit = (event) => {
        setEditing(false)
        const typed = event && event.target ? String(event.target.value ?? '') : draft
        const next = typed.trim()
        if (next !== settings.brandMark) props.settings.update({ brandMark: next })
      }

      /**
       * 读取选中的文件，压缩成 data URL 后直接保存。
       * @param event - 文件输入框的 change 事件。
       */
      const pick = async (event) => {
        const file = event && event.target && event.target.files ? event.target.files[0] : null
        if (event && event.target) event.target.value = ''
        if (!file) return
        setError('')
        const value = await shrinkImage(file)
        if (!value) {
          setError(props.t('brandPickFailed'))
          return
        }
        props.settings.update({ brandMark: value })
      }

      const src = brandImageSrc(settings.brandMark)
      const reachable = useImageReady(src)
      // 地址写错时不再静默：盖不到官方图形，用户至少要知道是图没加载出来。
      const notice = error || (settings.brandMark.trim() !== '' && !reachable ? props.t('brandMarkUnreachable') : '')
      return h('div', { className: 'refined-settings-row refined-settings-row-brand' },
        h('span', { className: 'refined-settings-label' }, props.t('brandMark')),
        h('span', { className: 'refined-brand-tools' },
          h('span', { className: 'refined-brand-preview' },
            src ? h('img', { src, alt: '', draggable: false }) : null),
          h('button', {
            type: 'button',
            className: 'refined-brand-pick',
            onClick: () => { if (fileInput.current) fileInput.current.click() },
          }, props.t('brandPick')),
          h('input', {
            ref: fileInput,
            type: 'file',
            accept: 'image/*',
            className: 'refined-brand-file',
            onChange: pick,
          }),
          settings.brandMark
            ? h('button', {
              type: 'button',
              className: 'refined-brand-clear',
              onClick: () => props.settings.update({ brandMark: '' }),
            }, props.t('brandClear'))
            : null,
        ),
        h('input', {
          type: 'text',
          className: 'refined-settings-input refined-brand-url',
          value: draft,
          placeholder: props.t('brandMarkHint'),
          spellCheck: false,
          onChange: (event) => {
            setEditing(true)
            setDraft(event.target.value)
          },
          onBlur: commit,
          onKeyDown: (event) => { if (event.key === 'Enter') event.currentTarget.blur() },
        }),
        notice ? h('span', { className: 'refined-brand-error' }, notice) : null,
        h('span', { className: 'refined-brand-hint' }, props.t('brandMarkSize')))
    }

    /**
     * 一个文本设置行（one text setting row）。
     *
     * 输入过程中只更新本地草稿：每次按键都写配置会让 host 重载很多次，所以只有失焦或回车
     * 才提交一次。外部值变化（别的窗口改了配置）时，只要没在编辑就同步回草稿。
     * @param props - `settingKey`、占位提示键、设置 store 与翻译函数。
     * @returns 一行标签 + 输入框。
     */
    function TextSettingRow(props) {
      const current = useStore(props.settings)[props.settingKey] ?? ''
      const [draft, setDraft] = React.useState(current)
      const [editing, setEditing] = React.useState(false)
      React.useEffect(() => { if (!editing) setDraft(current) }, [current, editing])
      /**
       * 提交草稿：与当前值相同就不写配置，避免一次无意义的重载。
       * 值从事件的目标读，不依赖这次渲染闭包里的草稿——输入框的真实内容永远是最新的。
       * @param event - 失焦事件，可带输入框。
       */
      const commit = (event) => {
        setEditing(false)
        const typed = event && event.target ? String(event.target.value ?? '') : draft
        const next = typed.trim()
        if (next !== current) props.settings.update({ [props.settingKey]: next })
      }
      return h('label', { className: 'refined-settings-row refined-settings-row-text' },
        h('span', { className: 'refined-settings-label' }, props.t(props.settingKey)),
        h('input', {
          type: 'text',
          className: 'refined-settings-input',
          value: draft,
          placeholder: props.t(props.hintKey),
          spellCheck: false,
          onChange: (event) => {
            setEditing(true)
            setDraft(event.target.value)
          },
          onBlur: commit,
          onKeyDown: (event) => { if (event.key === 'Enter') event.currentTarget.blur() },
        }))
    }

    /**
     * 插件自己的设置页（the plugin's own settings page）。
     *
     * 只改本插件的设置：每次改动都写进 profile 配置并立刻广播，所以身后的侧边栏会边改边重绘。
     * 页面同时回答 `summary` 视图的一句话摘要，因为设置列表先渲染折叠标题再渲染正文。
     *
     * @param props - 座参数：`view`、设置 store、翻译函数。
     * @returns 设置页，或一句话摘要。
     */
    function RefinedSettings(props) {
      const settings = useStore(props.settings)
      const status = props.settings.status()
      const t = props.t
      if (props.view === 'summary') return h('span', null, t('settingsSummary'))

      /**
       * @param key - 设置键，同时也是标签的字典键。
       * @param value - 新值。
       */
      const patch = (key, value) => props.settings.update({ [key]: value })

      /**
       * @param key - Settings key.
       * @param disabled - Render it as unavailable (its parent choice is off).
       * @returns One labeled checkbox row.
       */
      const toggleRow = (key, disabled) => h('label', {
        key,
        className: 'refined-settings-row',
        'data-disabled': disabled ? 'true' : 'false',
      },
        h('span', { className: 'refined-settings-label' }, t(key)),
        h('input', {
          type: 'checkbox',
          checked: disabled !== true && settings[key] === true,
          disabled: disabled === true,
          onChange: (event) => patch(key, event.target.checked),
        }))

      /**
       * @param key - Settings key.
       * @param options - Allowed values, each with the dictionary key of its label.
       * @returns One labeled select row.
       */
      const selectRow = (key, options) => h('label', { key, className: 'refined-settings-row' },
        h('span', { className: 'refined-settings-label' }, t(key)),
        h('select', {
          value: settings[key],
          onChange: (event) => patch(key, event.target.value),
        }, options.map((option) => h('option', { key: option[0], value: option[0] }, t(option[1])))))

      /**
       * @param key - Settings key, also the dictionary key of its label.
       * @param hintKey - Dictionary key of the input's placeholder.
       * @returns One labeled text row.
       */
      const textRow = (key, hintKey) => h(TextSettingRow, {
        key,
        settingKey: key,
        hintKey,
        settings: props.settings,
        t,
      })

      /**
       * @param titleKey - Dictionary key of the group heading.
       * @param rows - Rows of the group.
       * @returns One titled group.
       */
      const group = (titleKey, rows) => h('div', { className: 'refined-settings-group' },
        h('div', { className: 'refined-settings-group-title' }, t(titleKey)),
        ...rows)

      return h('div', { className: 'refined-settings' },
        h('style', null, SETTINGS_CSS),
        h('h2', { className: 'refined-settings-title' }, t('settingsTitle')),
        h('p', { className: 'refined-settings-note' }, t('settingsNote')),
        status.saving ? h('p', { className: 'refined-settings-status' }, t('settingsSaving')) : null,
        status.stale
          ? h('p', { className: 'refined-settings-status', 'data-tone': 'error' }, t('settingsStale'))
          : null,
        status.error
          ? h('p', { className: 'refined-settings-status', 'data-tone': 'error' },
            t('settingsFailed') + ' ' + (status.error === 'stale-host' ? t('settingsStale') : status.error))
          : null,
        group('settingsBrand', [
          h(BrandMarkRow, { key: 'brandMark', settings: props.settings, t }),
          textRow('brandName', 'brandNameHint'),
        ]),
        group('settingsLook', [
          selectRow('workspaceStyle', [['card', 'workspaceStyleCard'], ['plain', 'workspaceStylePlain']]),
          toggleRow('spine'),
          toggleRow('hoverCard'),
          toggleRow('compactAccount'),
          selectRow('copyLanguage', [['zh', 'copyLanguageZh'], ['auto', 'copyLanguageAuto']]),
        ]),
        group('settingsStartup', [
          toggleRow('skipStartupGate'),
          toggleRow('maximizeOnStartup'),
        ]),
        group('settingsStatus', [
          selectRow('statusIndicator', [
            ['ring', 'statusIndicatorRing'],
            ['native', 'statusIndicatorNative'],
            ['none', 'statusIndicatorNone'],
          ]),
          toggleRow('pendingBadge'),
        ]),
        group('settingsBadges', [
          toggleRow('kindChip'),
          toggleRow('gitBranch'),
          toggleRow('gitChanges'),
          toggleRow('gitSync'),
        ]),
        group('settingsQueue', [
          toggleRow('queue'),
          toggleRow('queueFinished', settings.queue !== true),
        ]))
    }

    /**
     * Mounts the sidebar stylesheet plus the generated workspace badges and live-status rules.
     * Registered on an always-mounted sidebar seat, so both the styling and the polling follow the
     * sidebar's life; a <style> element rendered by React disappears with the component, so no
     * cleanup is needed.
     * @param props - Seat props carrying the status store.
     * @returns The stylesheet element.
     */
    function SidebarStyles(props) {
      const data = useSnapshot()
      const statuses = useStore(props.statusStore)
      const settings = useStore(props.settings)
      const markReady = useImageReady(brandImageSrc(settings.brandMark))
      return h('style', { 'data-dsh-plugin': NAMESPACE },
        [CSS, layoutRules(settings), accountRules(settings), headerRules(data, settings), statusRules(statuses, settings), brandRules(settings, markReady)].join('\n'))
    }

    return {
      inject: ['slots', 'locale', 'sessions', 'uiSession', 'uiWorkspace'],
      /**
       * Register this plugin's seats.
       * @param ctx - Client context.
       */
      apply(ctx) {
        // 服务缺失时不抛错：inject 已经保证这一版有它们，但座约定了变（或构建被裁剪）时，
        // 侧边栏的其余部分仍应工作，只是队列与徽章画不出来。
        const statusStore = ctx.uiSession?.sessionStatus ?? EMPTY_STORE
        const listStore = ctx.sessions?.list ?? EMPTY_STORE
        const settingsStore = createSettingsStore()
        // 快照轮询拿到配置后交给设置 store：手改 profile 文件也能在下一轮生效。
        remoteSettingsStores.add(settingsStore)
        /**
         * Translate lazily through the feed: it binds to the locale service as soon as that service
         * is provided, and the components subscribe to the same feed so an arriving language
         * re-renders them instead of leaving the first fallback strings in place. The settings store
         * decides whether a pinned language bypasses the service entirely.
         * @param key - Dictionary key.
         * @param params - Placeholder values.
         * @returns Localized text.
         */
        const localeFeed = createLocaleFeed(ctx, settingsStore)
        ctx.effect(() => () => localeFeed.dispose(), 'sidebar-refined: locale feed')
        const t = (key, params) => localeFeed.translate(key, params)

        /**
         * Reveal a session from the dock. Navigation refuses a target that is gone, which is a
         * transient race and needs no report of its own.
         * @param sessionId - Session to open.
         */
        const openSession = (sessionId) => {
          try { ctx.uiWorkspace.openSession(sessionId) } catch { /* the session disappeared */ }
        }

        const seats = [
          {
            name: 'sidebar.footer.action',
            id: 'refined-styles',
            order: 900,
            component: (props) => h(SidebarStyles, { ...props, statusStore, settings: settingsStore }),
          },
          {
            name: 'sidebar.footer.action',
            id: 'refined-dock',
            order: 800,
            component: (props) => h(ActiveSessions, {
              ...props, t, localeFeed, openSession, statusStore, listStore, settings: settingsStore,
            }),
          },
          {
            name: 'sidebar.session.row.hover',
            id: 'refined-hover',
            order: 30,
            component: (props) => h(SessionHover, { ...props, t, settings: settingsStore }),
          },
        ]
        for (const seat of seats) {
          ctx.slots.inject(seat.name, () => ctx.slots.register(
            { name: seat.name, id: seat.id, order: seat.order },
            seat.component,
          ))
        }
        // 设置页单开一页：`settings.section` 是设置左侧导航的列表座，自有 id 会新增一页。
        // 整段包 try/catch —— 座约定了变或这一版没有设置页时，侧边栏本身仍应工作。
        try {
          ctx.slots.inject('settings.section', () => ctx.slots.register(
            {
              name: 'settings.section',
              id: 'sidebar-refined',
              order: 60,
              label: () => t('settingsTitle'),
            },
            (props) => h(RefinedSettings, { ...props, t, settings: settingsStore }),
          ))
        } catch (error) {
          console.warn('[dsh-sidebar-refined] settings section was not registered:', error)
        }
      },
    }

  },
})