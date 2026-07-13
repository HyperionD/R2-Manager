<div align="center">
  <br/>
  <img src="https://img.icons8.com/clouds/200/cloud.png" width="80" alt="logo"/>
  <h1>R2 Manager</h1>
  <p><strong>Cloudflare R2 可视化管理工具</strong></p>
  <p>基于 Cloudflare Workers 的轻量级 R2 存储桶文件管理器</p>
  <br/>
</div>

## 📦 简介

R2 Manager 是一个部署在 Cloudflare Workers 上的单页应用，让您通过浏览器直接管理 Cloudflare R2 存储桶中的文件，无需安装任何客户端。

### 功能特性

- 📋 **存储桶管理** — 列出所有 R2 存储桶，一键切换
- 📁 **文件夹操作** — 创建、浏览文件夹结构
- 📤 **文件上传** — 支持拖拽上传，进度条显示，最大 100MB
- ⬇️ **文件下载** — 单个文件直接下载
- 🗑️ **文件删除** — 确认后删除，防止误操作
- 👁️ **文件预览** — 图片预览、文本/代码文件查看
- ⊞ **多视图** — 网格视图 / 列表视图，自由切换
- 📱 **响应式** — 桌面和移动端完美适配
- 📝 **创建记事** — 创建纯文本记事，支持可选密码保护
- 🔐 **加密记事** — 受密码保护的记事（.snote），需密码查看
- 🔒 **安全认证** — AWS SigV4 签名认证，安全访问 R2 S3 API

## 🖥️ 截图

| 列表视图 | 网格视图 | 预览 |
|---------|---------|------|
| 文件列表以表格行展示 | 文件以卡片网格展示 | 图片/文本内联预览 |

## 🛠️ 技术栈

| 层 | 技术 |
|---|------|
| 运行时 | Cloudflare Workers |
| 存储 API | R2 S3 兼容 API (AWS SigV4) |
| 前端 | 纯 HTML + CSS + JavaScript (无框架) |
| 图标 | 统一风格 SVG 图标系统 |
| 部署 | Wrangler CLI |

## 📁 项目结构

```
r2-manager/
├── src/
│   ├── index.js   # Worker 入口: HTTP 路由 + 嵌入式前端 SPA
│   ├── signer.js  # AWS SigV4 签名实现
│   └── s3.js      # R2 S3 API 操作封装
├── wrangler.toml           # Cloudflare Worker 配置
├── .dev.vars.example       # 本地环境变量模板
└── package.json            # 依赖与脚本
```

## 🚀 部署指南

### 前置要求

1. [Cloudflare 账号](https://dash.cloudflare.com/)
2. [Node.js](https://nodejs.org/) 18+
3. 已创建至少一个 R2 存储桶

### 第一步：获取 R2 API 凭据

1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/)
2. 右侧找到 **账户 ID**，复制备用
3. 进入 **R2 → 管理 R2 API 令牌 → 创建 API 令牌**
4. 权限选择 **管理员读/写**，创建后保存 **Access Key ID** 和 **Secret Access Key**

### 第二步：本地配置

```bash
# 1. 安装依赖
npm install

# 2. 配置本地环境变量
cp .dev.vars.example .dev.vars

# 3. 编辑 .dev.vars，填入你的凭据
#    R2_ACCOUNT_ID=你的账户ID
#    R2_ACCESS_KEY_ID=你的访问密钥
#    R2_SECRET_ACCESS_KEY=你的机密密钥

# 4. 本地启动开发服务器
XDG_CONFIG_HOME=/tmp/xdg-config npm run dev

# 5. 打开 http://localhost:8787
```

> **注意**：`XDG_CONFIG_HOME=/tmp/xdg-config` 仅在环境 home 目录为只读时需要。正常情况下直接运行 `npm run dev` 即可。

### 第三步：部署到 Cloudflare

```bash
# 1. 登录 Cloudflare
npx wrangler login

# 2. 设置生产环境机密
npx wrangler secret put R2_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID
# （可选）设置记事加密密码
npx wrangler secret put NOTE_PASSWORD
npx wrangler secret put R2_SECRET_ACCESS_KEY

# 3. 部署
npm run deploy
```

### 第四步：访问

部署完成后，终端会输出 Worker 的访问 URL，例如 `https://r2-manager.你的子域名.workers.dev`。在浏览器中打开即可使用。

## 📖 API 参考

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/` | 前端页面 |
| `GET` | `/api/buckets` | 列出所有存储桶 |
| `GET` | `/api/files?bucket=X&prefix=Y` | 列出文件/文件夹 |
| `POST` | `/api/folder` | 新建文件夹 |
| `POST` | `/api/upload` | 上传文件 (multipart/form-data) |
| `POST` | `/api/note` | 创建记事（支持可选密码保护） |
| `GET` | `/api/note?bucket=X&key=Y&password=Z` | 查看记事内容（加密记事需密码） |
| `GET` | `/api/download?bucket=X&key=Y` | 下载文件 |
| `DELETE` | `/api/file` | 删除文件 |

## ⚙️ 环境变量

| 变量 | 必填 | 说明 |
|------|------|------|
| `R2_ACCOUNT_ID` | ✅ | Cloudflare 账户 ID |
| `R2_ACCESS_KEY_ID` | ✅ | R2 API 令牌 Access Key |
| `NOTE_PASSWORD` | ❌ | 记事加密密码（可选，创建加密记事需先设置） |
| `R2_SECRET_ACCESS_KEY` | ✅ | R2 API 令牌 Secret Key |
| `R2_ENDPOINT` | ❌ | 可选，自定义 S3 端点 |

## 🧪 本地开发

```bash
# 开发模式（热重载）
npm run dev

# 查看实时日志
npm run tail

# 语法检查
node --check src/index.js
node --check src/signer.js
node --check src/s3.js
```

## 🤝 贡献

欢迎提交 Issue 和 Pull Request！

## 📄 许可证

MIT
