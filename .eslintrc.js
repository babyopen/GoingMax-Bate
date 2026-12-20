/**
 * ESLint 配置 — 强制 Gemini 项目宪法（Going.md）落地
 *
 * 规则目标：
 *  1. 公共及页面业务层禁止任何 DOM 操作
 *  2. 公共及页面视图层禁止业务计算，允许遍历业务结果进行渲染
 *  3. 事件层（event.js）禁止编写渲染代码
 *  4. 全局禁止内联事件（onclick / onchange）和鼠标事件（mouseover / mouseenter / mouseleave）
 *  5. 强制使用 const、不允许 var
 *  6. no-undef：未登记的全局引用直接报错（拼错全局名不再静默通过）
 *
 * 注意：ESLint override 的同名规则会整段替换基础规则，因此每个 override
 * 都必须展开 BASE_SELECTORS，否则基础禁令会在该目录失效（2026-12-20 地基批修复）。
 *
 * 用法：
 *   npm run lint        # 仅检查
 *   npm run lint:fix    # 自动修复
 */

// 全局基础禁令：内联事件与鼠标悬停事件（所有 override 必须合并此数组）
const BASE_SELECTORS = [
  {
    selector: "MemberExpression[property.name='onclick']",
    message: "❌ 禁止内联 onclick，统一使用 data-action"
  },
  {
    selector: "MemberExpression[property.name='onchange']",
    message: "❌ 禁止内联 onchange，统一使用 data-action / addEventListener"
  },
  {
    selector: "MemberExpression[property.name='onmouseover']",
    message: "❌ 禁止 onmouseover，使用 touch 事件"
  },
  {
    selector: "MemberExpression[property.name='onmouseenter']",
    message: "❌ 禁止 onmouseenter"
  },
  {
    selector: "MemberExpression[property.name='onmouseleave']",
    message: "❌ 禁止 onmouseleave"
  }
];

module.exports = {
  root: true,
  env: {
    browser: true,
    es2021: true,
    node: true
  },
  parserOptions: {
    ecmaVersion: "latest",
    sourceType: "script"
  },
  globals: {
    // 项目全局对象（按 script 标签加载顺序自动挂载 window / 顶层词法作用域）
    // 新增全局模块时必须在此登记，否则 no-undef 报错；删除模块时同步移除登记。
    CONFIG: "readonly",
    Utils: "readonly",
    StateManager: "readonly",
    Storage: "readonly",
    DOM: "readonly",
    Toast: "readonly",
    Render: "readonly",
    DataQuery: "readonly",
    Filter: "readonly",
    Business: "readonly",
    _scheduleIdle: "readonly", // business-main.js 顶层 const，跨文件调用
    BusinessQuickNav: "readonly",
    BusinessCrossExclusion: "readonly",
    BusinessUltimate: "readonly",
    BusinessGiong: "readonly",
    BusinessHotBacktest: "readonly",
    BusinessImpossible: "readonly",
    BusinessCommonSort: "readonly",
    BusinessCommonData: "readonly",
    BusinessCommonSpecials: "readonly",
    BusinessCommonLRU: "readonly",
    BusinessSlidingWindow: "readonly",
    BusinessSlidingWindowHistory: "readonly",
    BusinessSettings: "readonly", // 设置业务层
    BusinessCardManager: "readonly", // 主页卡片管理业务层
    BusinessAuth: "readonly", // 本地账号业务层
    BusinessBookmark: "readonly", // 书签业务层
    CommonCache: "readonly", // core/common
    CommonString: "readonly", // core/common
    CommonPlatform: "readonly", // core/common
    ZodiacPrediction: "readonly",
    ViewCommon: "readonly",
    ViewFilter: "readonly",
    ViewFilterGroup: "readonly",
    ViewExclude: "readonly",
    ViewProfile: "readonly",
    ViewSettings: "readonly", // 设置视图层
    ViewCardManager: "readonly", // 主页卡片应用视图层
    ViewCardMgrPanel: "readonly", // 设置页卡片管理面板视图层
    ViewAuth: "readonly", // 登录/账号视图层
    ViewBookmark: "readonly", // 浏览页视图层
    ViewImpossible: "readonly", // 资料页不可能链路视图（动态加载）
    ViewQuickNav: "readonly",
    ViewBatchModal: "readonly",
    ViewOverlapModal: "readonly",
    ViewAnalysis: "readonly",
    ViewAnalysisHistory: "readonly",
    ViewAnalysisFull: "readonly",
    ViewAnalysisZodiac: "readonly",
    ViewZodiacPredict: "readonly",
    ViewZodiacMain: "readonly",
    ViewZodiacGiong: "readonly",
    ViewZodiacGiongSize: "readonly",
    ViewZodiacGiongOddEven: "readonly",
    ViewZodiacGiongWuxing: "readonly",
    ViewZodiacGiongColor: "readonly",
    ViewZodiacUltimate: "readonly",
    ViewZodiacTongJi: "readonly",
    ViewSlidingWindowHistory: "readonly",
    // platform/web/modals 弹窗全局
    GIONGBETA_INPUT_MODAL: "readonly",
    GIONGBETA_CONFIRM_MODAL: "readonly",
    LiveModal: "readonly",
    ZodiacStatModal: "readonly",
    LevelPredictModal: "readonly",
    ZoneChangeModal: "readonly",
    UnrecSourceModal: "readonly",
    ImpossibleBacktrackModal: "readonly",
    NativeBridge: "readonly", // 平台层：Capacitor 原生能力适配（安全降级）
    EventBinder: "readonly",
    initApp: "readonly",
    // vendor / Capacitor 运行时注入的全局（本地化脚本，非项目代码）
    Hls: "readonly",
    flvjs: "readonly",
    capacitorApp: "readonly",
    capacitorHaptics: "readonly",
    capacitorStatusBar: "readonly",
    capacitorLocalNotifications: "readonly"
  },
  rules: {
    "no-restricted-syntax": ["error", ...BASE_SELECTORS],
    "no-undef": "error",
    "no-var": "error",
    "prefer-const": "warn",
    // 顶层大写驼峰声明是跨文件模块入口，按 load 顺序被其他脚本引用，不视为未使用
    "no-unused-vars": ["warn", { argsIgnorePattern: "^_", varsIgnorePattern: "^[A-Z]" }],
    "no-console": "off",
    "eqeqeq": ["warn", "smart"],
    "no-multi-spaces": "warn"
  },
  overrides: [
    // ========== 业务层：禁止任何 DOM 操作 ==========
    // 注：business/main 作为跨页协调层调用 View/Render/Toast 是现状与宪法 3.1/4.1
    // 的待澄清矛盾（审查 H4），澄清前不在此自动拦截，避免 lint 全面误报。
    {
      files: ["business/**/*.js", "pages/**/business/**/*.js"],
      rules: {
        "no-restricted-globals": [
          "error",
          { name: "document", message: "❌ 业务层禁止使用 document 及所有 DOM 操作" }
          // window 本身不禁：requestIdleCallback 等标准 API 非 DOM 操作；
          // 但 window.document 通过下方 selector 拦截。
        ],
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "MemberExpression[object.name='window'][property.name='document']",
            message: "❌ 业务层禁止 window.document"
          },
          {
            selector: "CallExpression[callee.property.name='getElementById']",
            message: "❌ 业务层禁止获取 DOM 元素"
          },
          {
            selector: "CallExpression[callee.property.name='querySelector']",
            message: "❌ 业务层禁止 querySelector"
          },
          {
            selector: "CallExpression[callee.property.name='querySelectorAll']",
            message: "❌ 业务层禁止 querySelectorAll"
          },
          {
            selector: "CallExpression[callee.property.name='createElement']",
            message: "❌ 业务层禁止 createElement"
          },
          {
            selector: "CallExpression[callee.property.name='appendChild']",
            message: "❌ 业务层禁止 appendChild"
          },
          {
            selector: "MemberExpression[property.name='classList']",
            message: "❌ 业务层禁止操作 classList"
          },
          {
            selector: "MemberExpression[property.name='innerHTML']",
            message: "❌ 业务层禁止使用 innerHTML"
          },
          {
            selector: "MemberExpression[property.name='outerHTML']",
            message: "❌ 业务层禁止使用 outerHTML"
          },
          {
            selector: "MemberExpression[property.name='insertAdjacentHTML']",
            message: "❌ 业务层禁止使用 insertAdjacentHTML"
          }
        ]
      }
    },
    // ========== 事件层（event.js）：禁止编写渲染代码 ==========
    {
      files: ["event.js"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "MemberExpression[property.name='innerHTML']",
            message: "❌ event.js 事件层禁止使用 innerHTML"
          }
          // getElementById / querySelector 不禁：事件层职责含必要的 DOM 查询与手势监听。
        ]
      }
    },
    // ========== 视图层：限制复杂度 ==========
    {
      files: ["views/**/*.js", "pages/**/views/**/*.js"],
      rules: {
        "complexity": ["warn", 8],
        "max-lines-per-function": ["warn", 30],
        // 提示：视图层可调用 Business.*，但禁止做业务计算
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "CallExpression[callee.property.name='sort'][arguments.length=0]",
            message: "💡 视图层建议将 .sort() 封装为业务层函数后调用"
          }
        ]
      }
    },
    // ========== 核心层（core/）：仅配置、状态、工具 ==========
    // state.js / utils.js / common-platform.js 含已登记的 DOM 债务（宪法 4.3），
    // 本组只守住 getElementById 红线；干净文件由下一组收紧，债务文件不得扩大 DOM 依赖。
    {
      files: ["core/**/*.js"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "CallExpression[callee.property.name='getElementById']",
            message: "❌ 核心层禁止 getElementById（DOM 工具应放 platform/）"
          }
        ]
      }
    },
    // ========== 核心层干净文件：禁止任何 DOM ==========
    {
      files: [
        "core/config.js",
        "core/storage.js",
        "core/common/common-cache.js",
        "core/common/common-string.js"
      ],
      rules: {
        "no-restricted-globals": [
          "error",
          { name: "document", message: "❌ 核心层干净文件禁止使用 document" }
        ],
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "MemberExpression[object.name='window'][property.name='document']",
            message: "❌ 核心层干净文件禁止 window.document"
          },
          {
            selector: "CallExpression[callee.property.name='querySelector']",
            message: "❌ 核心层干净文件禁止 querySelector"
          },
          {
            selector: "CallExpression[callee.property.name='querySelectorAll']",
            message: "❌ 核心层干净文件禁止 querySelectorAll"
          },
          {
            selector: "MemberExpression[property.name='innerHTML']",
            message: "❌ 核心层干净文件禁止 innerHTML"
          }
        ]
      }
    },
    // ========== 纯计算业务层（business/common）：不得调用视图/渲染/Toast ==========
    // 宪法 4.5 定性：business/main 是协调层可编排渲染，business/common 只返回数据。
    {
      files: ["business/common/**/*.js"],
      rules: {
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "MemberExpression[object.name=/^View[A-Z]/]",
            message: "❌ 纯计算业务层禁止调用 View*，只返回数据结果"
          },
          {
            selector: "MemberExpression[object.name='Render']",
            message: "❌ 纯计算业务层禁止调用 Render"
          },
          {
            selector: "MemberExpression[object.name='Toast']",
            message: "❌ 纯计算业务层禁止调用 Toast，反馈由事件/协调层触发"
          },
          {
            selector: "CallExpression[callee.property.name='getElementById']",
            message: "❌ 业务层禁止获取 DOM 元素"
          },
          {
            selector: "CallExpression[callee.property.name='querySelector']",
            message: "❌ 业务层禁止 querySelector"
          },
          {
            selector: "CallExpression[callee.property.name='querySelectorAll']",
            message: "❌ 业务层禁止 querySelectorAll"
          },
          {
            selector: "MemberExpression[property.name='innerHTML']",
            message: "❌ 业务层禁止使用 innerHTML"
          },
          // 以下与业务层通用禁令保持一致（override 同名规则整段替换，必须全量重复）
          {
            selector: "MemberExpression[object.name='window'][property.name='document']",
            message: "❌ 业务层禁止 window.document"
          },
          {
            selector: "CallExpression[callee.property.name='createElement']",
            message: "❌ 业务层禁止 createElement"
          },
          {
            selector: "CallExpression[callee.property.name='appendChild']",
            message: "❌ 业务层禁止 appendChild"
          },
          {
            selector: "MemberExpression[property.name='classList']",
            message: "❌ 业务层禁止操作 classList"
          },
          {
            selector: "MemberExpression[property.name='outerHTML']",
            message: "❌ 业务层禁止使用 outerHTML"
          },
          {
            selector: "MemberExpression[property.name='insertAdjacentHTML']",
            message: "❌ 业务层禁止使用 insertAdjacentHTML"
          }
        ]
      }
    },
    // ========== 数据层（data/）：只做数据访问与转换，不渲染 ==========
    // 注：data/filter.js 现调 Toast 并改 DOM 控件属已登记越层（审查 M11），
    // 清理前只拦截 document/innerHTML，不扩大。
    {
      files: ["data/**/*.js"],
      rules: {
        "no-restricted-globals": [
          "error",
          { name: "document", message: "❌ 数据层禁止使用 document" }
        ],
        "no-restricted-syntax": [
          "error",
          ...BASE_SELECTORS,
          {
            selector: "MemberExpression[property.name='innerHTML']",
            message: "❌ 数据层禁止使用 innerHTML"
          }
        ]
      }
    }
  ]
};
