# 咕嘟小厨房（做菜复盘记录工具 / cooking-demo）

给做饭新手用的手机网页 PWA（安装到桌面后显示为「咕嘟小厨房」，底部三栏为 美食 · 想吃 · 我的）：做饭前记菜名和来源链接，做完用输入法语音转文字记关键点并打分，下次搜菜名优先看「成功」的那次照着复现。

- 纯静态、无需构建：`index.html` + `css/` + `js/` + `sw.js` + `manifest.webmanifest` + `assets/` + `icons/`。
- 数据层双模式：`js/config.js` 的 `cloudbase.appEnvId` 为空时用本机 IndexedDB（本地演示）；填写环境 ID 后走云开发（匿名登录 + 云数据库 + 云存储），云端不可用时提示并回退本地模式。
- 部署方式：推送到 `main` 由 GitHub Actions 用 `@cloudbase/cli` 上传到云开发静态托管（见 `.github/workflows/deploy.yml`）。

## 本地预览

```bash
python3 -m http.server 4173
```

浏览器打开 <http://127.0.0.1:4173/>。Service Worker / PWA 安装只在 `https` 或 `localhost` 下生效，用 IP 访问时离线缓存不启用。

## 需要配置的三个 Secret

位置：GitHub 仓库 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**，逐个新增以下三个（名称必须完全一致）：

| 名称 | 填什么 | 示例（占位，非真实值） |
| --- | --- | --- |
| `CLOUD_ENV_ID` | 云开发环境 ID | `cooking-demo-xxxxxxxxxxxx` |
| `TENCENTCLOUD_SECRETID` | 腾讯云 API 密钥 SecretId | `AKIDxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` |
| `TENCENTCLOUD_SECRETKEY` | 腾讯云 API 密钥 SecretKey | `xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx` |

- 密钥在[云 API 密钥管理](https://console.cloud.tencent.com/cam/capi)创建；建议单独建一个子账号只授权云开发，别直接用主账号密钥。
- 工作流里不写任何密钥，只在运行时从 Secret 读取；三个缺任意一个都会在「检查必需 Secret」步骤直接失败并指明缺哪个。
- 配好后推送到 `main` 即自动部署，也可在仓库 **Actions** → 「部署到云开发静态托管」→ **Run workflow** 手动触发。
- 部署时忽略 `.git/`、`.github/`、`docs/` 和本 `README.md`，只上传前端文件（共 12 个）。

## 部署后拿到默认域名

部署成功后，在[云开发控制台](https://tcb.cloud.tencent.com/dev)进入该环境 → **静态网站托管** → 「默认域名」（形如 `https://<envId>-<随机串>.tcloudbaseapp.com`）。这就是手机访问地址。

控制台暂时打不开时，也可以在 Actions 日志或本地执行下面命令查看：

```bash
tcb hosting detail -e <环境ID>
```

## 拿到域名后必须做：加 Web 安全域名

手机要用云端共享（匿名登录）时，域名必须先加进白名单：云开发控制台 → 该环境 → **环境设置 / 登录授权** → **Web 安全域名**，把上面的默认域名加进去（只填域名，不带路径）。不加会出现匿名登录失败、页面回退到「本地演示」模式。

同时确认该环境已开启**匿名登录**、已创建集合 `cooking_records`（含 `room` 索引）。

## 已知限制：照片上传可能要后补配置

照片目前先在本地压缩（长边 ≤1280px、≤300KB）。云端模式下上传到云存储目录 `cooking-photos`，受**存储桶权限与跨域配置**影响：当前桶为「所有用户可读、仅创建者可读写」，上传可能被拒或图片打不开，需要到控制台存储 → 权限设置里补齐后再回归。在补齐之前，照片相关功能按本地模式验证，云端跨设备共享文字记录不受影响。

## 目录说明

| 路径 | 说明 |
| --- | --- |
| `index.html` | 单页入口，六个页面：启动、进入房间、列表、新增/编辑、详情、设置 |
| `js/config.js` | 环境 ID、到期日、集合名、照片压缩上限 |
| `js/store.js` | 本地 IndexedDB + BroadcastChannel，及云开发适配层 |
| `js/app.js` | 交互逻辑：房间、增删改查、搜索筛选、压缩、导入导出、PWA |
| `sw.js` | Service Worker，缓存应用外壳，断网可打开 |
| `.github/workflows/deploy.yml` | 推送 `main` 自动部署静态托管 |
