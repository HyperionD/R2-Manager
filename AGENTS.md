# AGENTS.md — Project Memory

Cloudflare Worker 应用，用于通过 S3 兼容 API 管理 Cloudflare R2 存储桶和文件。

## Project

- **栈:** Cloudflare Workers (JavaScript), R2 S3 API (AWS SigV4), wrangler
- **入口:** `src/index.js` — Worker 的 `fetch` 处理器
- **前端:** 单页应用 (HTML/CSS/JS) 嵌入在 Worker 中，访问 `/` 即可加载

## Commands

- `npm run dev` — `wrangler dev` (本地开发, 端口 8787)
- `npm run deploy` — `wrangler deploy` (部署到 Cloudflare)
- `npm run login` — `wrangler login` (登录 Cloudflare)
- `npm run tail` — `wrangler tail` (实时日志)
- 部署前需设置机密: `npx wrangler secret put R2_ACCOUNT_ID` / `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` / `NOTE_PASSWORD`（可选，记事功能）

## Architecture

```
src/
├── index.js   # Worker 入口: 路由 + 嵌入的 HTML 前端
├── signer.js  # AWS SigV4 签名工具
└── s3.js      # S3 API 操作封装
```

### API 路由

| 方法   | 路径             | 功能           |
|--------|------------------|----------------|
| GET    | `/`              | 前端页面        |
| GET    | `/api/buckets`   | 列出存储桶      |
| GET    | `/api/files`     | 列出文件/文件夹  |
| POST   | `/api/folder`    | 新建文件夹      |
| POST   | `/api/upload`    | 上传文件        |
| GET    | `/api/download`  | 下载文件        |
| DELETE | `/api/file`      | 删除文件        |

### 前端功能

- 侧边栏存储桶列表 (点击切换)
- 网格/列表视图切换
- 面包屑导航
- 新建文件夹 (模态框)
- 上传文件 (支持拖拽, 进度条)
- 下载文件 (blob 下载)
- 删除文件 (带确认)
- Toast 通知 / 状态指示器
- 响应式布局 (移动端支持)

## Conventions

- **导入风格:** ES modules (`import`/`export`)
- **命名:** camelCase (JS), kebab-case (文件名)
- **API 响应:** 统一 JSON `{ error: "..." }` 或 `{ ... data }`
- **HTTP 状态:** 2xx 成功, 4xx 客户端错误, 5xx 服务端错误
- **Worker 返回值:** 始终包含 CORS 头 (`Access-Control-Allow-Origin: *`)
- **前端:** 无外部依赖 (vanilla JS + CSS), Unicode 图标

## Notes

- 初始化于 `/init` 技能
- 部署前需设置 R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY 三个机密
- 所有 S3 请求使用 AWS SigV4 签名
