# Gemini

> Gomini 架构标准实现 / 多层单向依赖 / 严格分层

## 项目简介

本项目是一个面向生肖彩票数据的预测分析前端，基于 **Gomini 架构**（平台层 / 核心层 / 业务层 / 视图层 / 事件层 / 入口层）实现，支持：

- 生肖号码排除 / 标记 / 锁定
- 多窗口频率评级（12/24/36 期滑动窗口）
- 全维度分析（号码统计 / 冷热 / 遗漏 / 跟随）
- 生肖关联分析
- 终极算法预测
- 历史开奖数据回测

## 架构宪法

完整规则见 [.trae/rules/Going.md](file:///Users/macbook/Documents/Gemini-app/Bate/1.2版本/-3-1/.trae/rules/Going.md)，核心红线：

| 层级 | 允许 | 禁止 |
|---|---|---|
| 平台层 `platform/web/` | DOM / 弹窗 / Toast | 业务计算 |
| 核心层 `core/` | 配置 / 工具 / 状态 / 存储 | DOM 操作 |
| 业务层 `business/` | 计算 / 算法 / 数据处理 | **任何 DOM 操作** |
| 视图层 `views/` | 渲染 DOM / 调用业务数据 | 业务计算 |
| 事件层 `event.js` | 事件委托（data-action） | 渲染代码 |
| 入口层 `app.js` | 初始化 / 注册路由 | 业务逻辑 |



## 目录结构

```
项目根目录/
├── index.html              # 入口 HTML（只读）
├── app.js                  # 入口层
├── event.js                # 事件层
│
├── platform/               # 平台层（替换此层即可迁移到 APP）
│   └── web/
│       ├── dom.js
│       ├── render.js
│       ├── toast.js
│       ├── input-modal.js
│       └── modals/
│
├── core/                   # 核心层（只读）
│   ├── config.js
│   ├── utils.js
│   ├── state.js
│   ├── storage.js
│   └── common/             # 通用工具（cache/string/platform）
│
├── business/               # 业务层（禁止 DOM）
│   ├── main/               # 主业务（事件总线/quick-nav/view-helper 等）
│   ├── common/             # 通用业务（data/lru/sort/specials/hot-backtest）
│   ├── exclude/            # 排除号码（exclude + impossible）
│   ├── analysis/           # 分析模块
│   ├── filter/             # 方案管理
│   ├── bookmark/           # 书签
│   ├── giong/              # Giong 算法
│   ├── sliding-window/    # 滑动窗口
│   ├── ultimate/           # 终极算法
│   └── zodiac/             # 生肖类业务
│
├── data/                   # 数据层
│   ├── data-query.js
│   └── filter.js
│
├── views/                  # 视图层（目录与文件名统一使用中文拼音）
│   ├── FenXi/              # 分析页（FenXi / FenXiLiShi / FenXiQuanWeiDu / FenXiShengXiaoGuanLian）
│   ├── TongYong/           # 通用视图（TongYong / TongYongGiong）
│   ├── PaiChu/             # 排除页（PaiChu / BuKeNeng）
│   ├── ZhuYe/              # 主页（ZhuYe / ZhuYeFenZu）
│   ├── TanChuang/          # 弹窗（PiLiangTanChuang / ChongDieTanChuang）
│   ├── WoDe/               # 我的（WoDe / ShuQian）
│   ├── KuaiJieDaoHang/     # 快捷导航（KuaiJieDaoHang）
│   ├── HuaDongChuangKou/   # 滑动窗口（HuaDongChuangKouLiShi）
│   └── ShengXiao/          # 生肖页（TuiJian / ZhuTui / Giong / DaXiao / DanShuang / WuXing / BoSe / TongJi / ZhongJi）
│
├── docs/                   # 项目文档
│   └── 事件总线使用说明.md  # API参考
│
├── .trae/rules/            # 架构宪法与规则
├── .eslintrc.js            # ESLint 强制校验
├── .eslintignore
└── package.json
```

## 修改规范

1. **只能新增，禁止破坏**：禁止删除 / 重构 / 覆盖原有功能
2. **单向依赖**：上层调用下层，禁止反向
3. **单一职责**：一个文件只做一件事
4. **不破坏只读文件**：`index.html` / `style.css` / `core/config.js` / `core/state.js` / `core/storage.js`

## 文档

### 核心文档
- [事件总线使用说明](file:///Users/macbook/Documents/Gemini-app/MiniMax/Safil%20UI/docs/事件总线使用说明.md) - API参考

### 参考资料
- [架构宪法](file:///Users/macbook/Documents/Gemini-app/MiniMax/Safil%20UI/.trae/rules/Going.md)
