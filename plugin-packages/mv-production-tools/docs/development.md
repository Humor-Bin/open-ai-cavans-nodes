# 开发文档

## 目录边界

`backend/` 保留可迁移的服务端实现和合同测试；当前生产 Web 使用 `web/src/extensions/mv-production-tools/browser-media.ts` 中的 Web Audio/FFmpeg WASM 路径，避免因旧源码 migration 链触发生产数据库降级。`docs/` 保存使用与验收说明。两部分使用同一版本号和稳定节点 ID。

宿主只保留薄接线：插件注册、任务类型分派、资源存储和画布动作。

## 本地测试

```bash
sh plugin-packages/mv-production-tools/scripts/test.sh
cd plugin-packages/mv-production-tools/backend && go test ./...
```

前端测试从仓库根目录挂载完整项目：

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 \
  bun test test/mv-audio-segments-node.test.tsx \
  test/mv-tail-frame-node.test.tsx
```

## 构建接线

- Web Docker 构建必须复制 `plugin-packages/mv-production-tools`。
- Backend Docker 构建必须在 `go mod download` 前复制该目录，并保留 `replace` 相对路径。
- Vite/TypeScript 通过 `@/extensions/mv-production-tools/*` 读取宿主适配层。

## 禁止项

- 开发阶段不提交真实付费生成任务。
- 不在节点、日志或任务正文中保存 API Key。
- 不直接修改源视频或源歌曲。
- 不用数组下标猜首尾帧。
- 当前浏览器路径不执行 Whisper；无歌词时使用“按段均分”，歌词文件模式必须提供有效 LRC/SRT。
