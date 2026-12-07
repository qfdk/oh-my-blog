# CLAUDE.md

This file provides guidance when working with code in this repository.

## Project Overview

oh-my-blog 是一个基于 Next.js 的个人博客系统，通过 **vinext** (Vite-based Next.js reimplementation) 部署到 **Cloudflare Workers**。文章和分类数据存储在 Cloudflare KV 中，后台管理界面支持文章的增删改查和动态分类管理。

## Development Commands

```bash
# 安装依赖
pnpm install

# 本地开发
pnpm dev

# 构建
pnpm build

# 本地生产预览（缓存、404、Link 预取只能在这里验证；读写 .wrangler/state 里的本地 KV）
# 边缘缓存在这里只能看响应头，命中、过期、清缓存只能在线上验证
pnpm exec vite preview --port 4173

# 上传本地文章到 KV：不带 --local 会写线上并整体覆盖 posts:index（后台新建的文章会丢），本地验证只用 --local
# 写线上不经过 Worker，清不了边缘缓存：页面最多 5 分钟过期后才更新（或重新部署）
node scripts/upload-posts.mjs --local   # 写本地 .wrangler/state
pnpm run upload-posts                   # 写线上

# 部署到 Cloudflare Workers
pnpm run deploy
```

## Architecture

### 运行时

- **vinext**: Vite-based Next.js reimplementation，将 Next.js App Router 运行在 Cloudflare Workers 上
- **Vite 插件**: `vinext()` + `cloudflare()` (在 `vite.config.ts` 中配置)
- **Worker 入口**: `worker/index.ts` — CSRF 校验 + 图片优化 + vinext 委托 + 安全头（CSP 放行了 Cloudflare Web Analytics 的统计脚本）+ 修正 Link 预加载头里的空 `crossorigin` + 边缘缓存策略和清缓存（见下节）

### 边缘缓存 (Workers Caching)

- `wrangler.jsonc` 的 `cache.enabled` 打开 Workers Caching：Cloudflare 在 Worker 前面查缓存，命中时 Worker 不运行、不读 KV。缓存键带 Worker 版本，每次部署都从空缓存开始
- 只缓存公开页面的 HTML（`worker/index.ts` 的 `isCacheablePageRequest` + `applyEdgeCachePolicy`）：GET、200、`text/html`、没有 `Set-Cookie`，不是 RSC 请求（`RSC` 头或 `_rsc` 参数），路径不在 `/admin`、`/api/`、`/_vinext/` 下。新鲜期 5 分钟，过期后一周内先返回旧页面、同时在后台重新渲染
- 其余响应一律标 `Cloudflare-CDN-Cache-Control: no-store`。不标的话，没带 `Cache-Control` 的 200（比如后台 API 的 JSON）会被默认缓存 2 小时
- RSC 不能按网址缓存：同一个 `_rsc` 网址的内容还取决于没算进 `_rsc` 哈希的请求头（已挂载的布局）
- 缓存头用 `Cloudflare-CDN-Cache-Control`，Cloudflare 用完就去掉，浏览器看不到。浏览器仍按 vinext 的 `Cache-Control: private, no-cache, no-store…` 不缓存页面；线上实测这个头不妨碍边缘缓存
- 后台 API 写操作（POST/PUT/PATCH/DELETE）成功后 `ctx.cache.purge({ tags: ["pages"] })` 清掉所有页面。清缓存每分钟限 5 次（可以攒到 25 次），被限流时返回 `success: false`、不抛异常，只记日志。以后新增写 KV 的入口（比如 Server Actions）也要清缓存
- `next.config.ts` 的 `htmlLimitedBots: /.*/` 不能删：vinext 默认只给爬虫在 `<head>` 里输出标题和描述，给浏览器的版本把它们流式输出在 body 里。缓存一个网址只存一份，存到浏览器版时爬虫就拿不到标题。没有 User-Agent 的请求 vinext 仍按浏览器版输出，这种响应不存进缓存
- 页面渲染不能读请求头或 Cookie（`headers()`、`cookies()`），也不能按访客输出不同内容，否则一个人的页面会被缓存给所有人
- 计费：开缓存后所有请求都按 Worker 请求计数，包括原本免费的静态文件；命中缓存不算 CPU 时间。2026-12 每天 500–3000 次 Worker 请求，离免费套餐每天 10 万次很远
- 验证：本地 `vite preview` 没有 Workers Caching（`ctx.cache` 不存在，清缓存会记一条警告后跳过），只能看响应头。线上看 `cf-cache-status`：公开页面第一次 MISS、之后 HIT；RSC、404、`/api/` 是 BYPASS

### 数据存储 (Cloudflare KV)

- 命名空间绑定: `BLOG_POSTS` (在 `wrangler.jsonc` 中配置)
- KV 访问方式: `import { env } from "cloudflare:workers"`
- Key 结构:
  - `posts:index` — 文章元数据 JSON 数组
  - `posts:content:{id}` — 渲染后的 HTML
  - `posts:raw:{id}` — 原始 Markdown
  - `categories:index` — 分类列表 `[{slug, name}]`

### 核心模块

| 文件 | 说明 |
|------|------|
| `src/lib/posts.server.ts` | 前台文章读取 — `fetchPostIndex()` 并行读取文章和分类，注入 `categoryName`；KV 读取用 React `cache()` 按请求去重（不要用模块级缓存） |
| `src/lib/admin.server.ts` | 后台 CRUD — 文章增删改查 + 分类管理 |
| `src/lib/markdown-utils.ts` | Markdown 渲染 (markdown-it + shiki，github-light/dark 主题) |
| `src/lib/constants.ts` | 站点配置 (导航、默认分类、友链) |

### 动态分类

- 分类存储在 KV `categories:index`，当 KV 为空时回退到 `siteConfig.categories`
- `fetchPostIndex()` 并行读取文章和分类，为每篇文章注入 `categoryName` 字段
- 后台 `/admin/categories` 可动态增删分类
- 前台侧边栏、分类页、文章详情页均通过 props 接收动态分类数据

### 后台管理 (`/admin`)

- **路由**: `/admin` (文章列表)、`/admin/new` (新建)、`/admin/edit/[id]` (编辑)、`/admin/categories` (分类)
- **API**: `/api/admin/posts` (GET/POST)、`/api/admin/posts/[id]` (GET/PUT/DELETE)、`/api/admin/categories` (GET/PUT)
- **架构**: 服务端页面提供初始数据，客户端组件通过 `useEffect` 从 API 获取最新数据
- **认证**: Cloudflare Access（在 Worker 之前拦截未授权请求）
  - 通过 Zero Trust 控制面板配置 Access Application，保护 `/admin` 和 `/api/admin`
  - 认证方式：邮箱 One-Time PIN
  - Worker 层保留 CSRF Origin 校验（`worker/index.ts`）

### 前台页面

- **首页** (`/`): 文章列表 + 分页
- **文章** (`/posts/[id]`): 文章详情 + Markdown 渲染
- **分类** (`/category/[slug]`): 按分类筛选文章
- **归档** (`/archive`): 按年份归档
- **关于** (`/about`): 关于页面
- **友链** (`/friends`): 友情链接
- **预取**: 文章列表、导航的 `Link` 用 `prefetch={true}`；侧栏分类用 `prefetch={false}`；分页是普通 `<a>`（iOS 点击问题），由根 layout `<head>` 里的 Speculation Rules 在悬停时预取（只对 Chromium 生效）

### UI 组件

- **主题**: next-themes + ThemeToggle，暗黑模式使用内联脚本防止闪烁（只加 class，不隐藏页面）。ThemeToggle 在服务端直接输出，显示太阳还是月亮、滑块在哪边都由 CSS 按 `<html>` 上的 `dark` 类决定；不要改回挂载后才渲染，那样首屏先缺开关、过一会儿才冒出来
- **动画**: 内容区（`#content-area`）不做入场动画，首屏也不要隐藏页面。`#content-area` 在根 layout 里，站内跳转不会重新创建，入场动画只会在整页加载（打开、刷新）时播一次：淡入会推迟 LCP（Chrome 要等透明度动画结束才记），只做位移会让内容比侧栏低一截再滑上来，刷新时看着像抖动（位移动画不算布局偏移，CLS 测不出来）
- **导航**: `Navigation/` 组件，移动端响应式。当前页高亮在服务端按 `usePathname()` 直接输出，不要等挂载后再加
- **加载**: NavigationLoading (NProgress 进度条) + PageReady (内容就绪信号)；内容区不包 Suspense，没有 spinner 卡片。进度条在点击 150ms 后还没跳完才显示（站内跳转一般 40–60ms）；按着修饰键点击、`target` 指向别的窗口、下载链接不启动进度条
- **样式**: Tailwind CSS + CSS Modules (`admin.module.css`, `layout.module.css` 等)

## vinext 注意事项

- vinext 是实验性框架。`loading.tsx` 是真正的 Suspense boundary：页面外只要有一层 Suspense（当前段或上层的 `loading.tsx`、layout 里包住 `{children}` 的 `<Suspense>`），`notFound()` 就只能返回 200 + noindex，所以根目录和前台路由不放 `loading.tsx`
- 根 `src/app/layout.tsx` 必须保留 `export const dynamic = "force-dynamic"`：vinext 1.x 生产构建会把页面缓存在 isolate 内存里，dev 模式测不出来
- `useSearchParams` 在 vinext 中会导致无限循环 — 避免使用
- `vite.config.ts` 必须包含 `cloudflare()` 插件才能正常部署
- ~~新增路由文件后需要重启 dev server~~ (vinext 0.0.19 已修复)
- 客户端导航不会重新执行服务端组件 — 后台客户端组件需要通过 `useEffect` 从 API 获取最新数据
- Link 预取只在生产构建里运行（dev 不预取）。所有路由都是 force-dynamic：默认（auto）只预取路由外壳，点击时仍要请求完整 RSC；`prefetch={true}` 预取完整 RSC（视口内低优先级、悬停或触摸高优先级，客户端缓存 300 秒，爬虫 UA 跳过），每个 URL 还会多发一个不读 KV 的外壳请求；`prefetch={false}` 视口和悬停都不预取
- 请求内去重用 React `cache()`：plugin-rsc 给 React 注入了 AsyncLocalStorage，`await` 之后也能命中；generateMetadata、layout、page 在同一次 RSC 渲染里共用缓存。不要用模块级变量缓存 KV 结果
- Speculation Rules 必须服务端渲染在根 layout 的 `<head>` 里（客户端插入的 script 不生效），只匹配普通 `<a>`；不要匹配 `Link`，因为 Link 点击走客户端路由，文档预取会被丢弃，白白多一次 SSR
- Early Hints：React 按页面里的样式表生成 Link 预加载头，Cloudflare 按 URL 缓存这些头，下次请求先回 103。客户端组件 CSS 渲染成 `<link crossorigin="">`，生成的头带空 `crossorigin`，Chrome 会丢掉这类预加载，`worker/index.ts` 统一改写成 `anonymous`。本地 `vite preview` 的响应不带 Link 头，Early Hints 只能在线上验证；改动后每个 URL 的第一次请求拿到的是旧的 103 或没有 103

## File Organization

```
src/
├── app/
│   ├── layout.tsx              # 全局布局
│   ├── page.tsx                # 首页
│   ├── posts/[id]/page.tsx     # 文章详情
│   ├── category/[slug]/page.tsx # 分类页
│   ├── archive/page.tsx        # 归档
│   ├── about/page.tsx          # 关于
│   ├── friends/page.tsx        # 友链
│   ├── admin/                  # 后台管理
│   │   ├── layout.tsx          # 后台布局 (AdminNav)
│   │   ├── admin.module.css    # 后台样式
│   │   └── components/         # 后台客户端组件
│   └── api/admin/              # 后台 API
├── components/                 # 前台可复用组件
└── lib/                        # 核心工具库
```

## Harness: 全栈开发与运维

**目标:** 通过 planner → developer → reviewer 流水线，自动化博客项目的需求分析、全栈实现和代码审查。

**Agent 团队:**
| Agent | 角色 |
|-------|------|
| planner | 需求分析、方案设计、影响评估 |
| developer | 全栈实现: 前端 UI + 后端 API + Worker + KV |
| reviewer | 代码审查、构建验证、部署就绪评估 |

**Skill:**
| Skill | 用途 | 使用 Agent |
|-------|------|-----------|
| blog-orchestrator | 统筹全流程的入口 skill | Orchestrator (主线程) |
| blog-dev | vinext/KV/Worker 开发规范 | developer |
| blog-review | 审查清单 + 部署验证 | reviewer |

**实行规则:**
- 开发/修复/重构/部署相关任务请求时，通过 `blog-orchestrator` skill 启动 agent 流水线
- 简单问题/确认可直接回答，无需启动 agent
- 所有 agent 使用 `model: "opus"`
- 中间产出物: `_workspace/` 目录

**目录结构:**
```
.claude/
├── agents/
│   ├── planner.md
│   ├── developer.md
│   └── reviewer.md
└── skills/
    ├── blog-orchestrator/
    │   └── SKILL.md
    ├── blog-dev/
    │   └── SKILL.md
    └── blog-review/
        └── SKILL.md
```

**变更履历:**
| 日期 | 变更内容 | 对象 | 事由 |
|------|----------|------|------|
| 2026-04-11 | 初始构成 | 全体 | - |
