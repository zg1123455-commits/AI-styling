# LookMuse · 私人妆发室

## 本机运行

使用 Node.js 22.14 或更新版本和 npm。在 Mac 上双击 Start.command 或运行 `zsh Start.command`。首次运行自动安装依赖。后端自动读取根目录 .env 或系统环境变量。未配置密钥时可直接使用 12 张预制图片体验造型、混搭和教程。

也可以在项目根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开 http://127.0.0.1:3000 。网页将 /api 请求转发至本机 3100 端口。两个端口都需可用。按 Ctrl+C 停止。生产构建使用 `npm run build`，随后使用 `npm start` 本机运行。

## 工程结构

- apps/web 为 Next.js App Router 和 React 页面。app/use-studio.ts 管理照片会话、并发出图与组合复用，app/photo.ts 在浏览器中校验和压缩图片。
- apps/api 为 NestJS 后端。src/app.ts 负责接口、并发和超时，input.ts 和 http.ts 负责校验及响应大小限制，deepseek.ts 和 qwen.ts 分别调用模型，vision.ts 和 styles.ts 负责分析和生图提示词。
- packages/shared 存放前后端共用的类型和四套风格目录。
- tests 包含 React 交互、图像处理、提示词与 API 回归测试。执行 `npm test` 无需密钥，不调用真实模型。执行 `npm run check` 检查前后端类型。

## 模型和隐私

将 .env.example 复制为根目录 .env，按需配置以下变量，重启服务后生效。勿提交密钥。

- DEEPSEEK_API_KEY 用于 POST /api/analyze，通过 [DeepSeek 官方别名 deepseek-flash](https://api-docs.deepseek.com/updates/) 调用 DeepSeek-V4.1-Flash-1214（别名可能随发布更新），发送自拍和偏好，返回分析或重拍建议。分析成功后仍需用户确认生成。
- QWEN_API_KEY 用于 POST /api/edit，使用 [qwen-image-3.0](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference) 向千问北京接入点发送原图、偏好和所选建议。仅配置千问时使用预设方案。
- GET /api/status 只返回配置状态。页面会在上传预览时获取状态。

浏览器将照片重绘成最长边 1536 像素的 JPEG。确认前不上传。原图和结果仅在本次页面使用，刷新或清除后丢失。请使用本人或获授权的照片。第三方按各自规则处理数据，清除页面无法撤回已发出的请求。

首批四套独立生成，每个新组合或单套重试也可能计费。每个 API 进程最多同时处理 4 个模型请求，每分钟最多 24 个，单次超时 180 秒。建议先在供应商侧设置预算。真实模型权限、效果、速度和费用需另行验证。

## 可选用量记录

默认无需 PostgreSQL 或 Redis。需要记录时在 .env 中设置指向专用 PostgreSQL 库的 DATABASE_URL，执行 `npm run db:deploy` 后启动。修改 schema 后执行 `npm run db:generate` 重新生成 Prisma 客户端。

仅配置数据库时直接写入。额外配置 REDIS_URL 后使用 BullMQ 异步写入，同一事件 ID 重试不重复入库。Usage 表只记录随机事件编号、操作、HTTP 状态、耗时和时间。生图仍同步返回，照片、偏好和模型回复不会进入队列。统计可能因进程退出或服务异常丢失，不能作为扣款依据。

## 上线边界

当前仅供本机开发和验证。公开收费前还需要用户认证与隔离、配额及防滥用、订单与支付对账、幂等扣费与退款、隐私授权和数据删除流程。现有模型输出可能误判，无法保证人脸保真。教程基于风格预设和分析建议。

## 代码规范

使用 npm workspaces，在根目录安装依赖并提交单一 package-lock.json。应用代码启用 TypeScript strict，类型专用依赖使用 import type。跨端共享类型和风格数据放在 packages/shared，供应商调用与密钥仅放在服务端。新增模型或修改请求结构时，同步更新 tests 中的模拟请求和异常用例。

提交前运行 `npm run format` 和 `npm run verify`。验证依次执行 Prettier、ESLint、类型检查、自动化测试和生产构建。测试不需要填写 .env。请勿提交个人照片、密钥、日志或构建产物。
