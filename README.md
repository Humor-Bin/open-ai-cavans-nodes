# Open AI Canvas Nodes

影策画布自定义节点维护仓库。当前包含 MV 生产工具：

- 歌词分镜切分
- 视频尾帧与自动尾帧
- MV 成片合并、完整歌曲音轨替换与有序素材导出
- 长视频分块补帧、超分及组合后处理

## 外部节点依赖

`external/comfyui-h3-multishot.lock.json` 固定了“全曲音频脊柱多镜 MV”工作流使用的
第三方 ComfyUI 节点包。该节点独立于本仓库维护，安装时应使用 lock 文件中的来源、
commit 和许可证校验，不要复制到 `mv-production-tools/`。

## 目录

```text
plugin-packages/mv-production-tools/         插件 Manifest、后端算法、文档与测试
plugin-packages/mv-production-tools.yingce-plugin  可分发发行包
plugin-packages/mv-long-video-postprocess/   独立 ComfyUI 长视频后处理节点
host-adapter/src/extensions/mv-production-tools/    影策 Web 宿主渲染适配层
host-adapter/tests/                                 宿主适配层专项测试
docs/superpowers/                                   设计与实施计划
```

`plugin-packages/mv-production-tools/` 可独立测试和打包。`host-adapter/` 需要复制到
`open-ai-cavans` 仓库的 `web/src/extensions/mv-production-tools/`，并与该仓库同版本的
画布节点注册表、资源 API 和 FFmpeg 工具一起构建。

## 测试

```bash
sh plugin-packages/mv-production-tools/scripts/test.sh
cd plugin-packages/mv-production-tools/backend && go test ./...
PYTHONPATH=plugin-packages/mv-long-video-postprocess \
  python3 -m unittest discover -s plugin-packages/mv-long-video-postprocess/tests -v
```

宿主适配测试在 `open-ai-cavans` 完整工作区中运行：

```bash
cd web
bun test test/mv-production-tools-registration.test.ts \
  test/mv-audio-segments-node.test.tsx \
  test/mv-tail-frame-node.test.tsx \
  test/mv-video-merge-node.test.tsx \
  test/mv-video-merge-media.test.ts \
  test/mv-browser-media.test.ts
```

## 打包

插件包按 `plugin-packages/mv-production-tools/` 目录构建，产物为
`plugin-packages/mv-production-tools.yingce-plugin`。发布前应执行
`node <app>/plugin-packages/embed-documentation.mjs mv-production-tools`，确保 Manifest
内嵌文档与实际 README、接口文档一致。

## 生产边界

- 当前生产画布节点在浏览器内使用 Web Audio、FFmpeg WASM 与受认证的资源上传 API。
- `mv_audio_segments`、`mv_video_tail_frame` 是可选后端路径，需在 schema 兼容的
  Backend 中启用。
- H3 `reference_to_video` 使用普通参考图，不支持独立首帧角色。
- MV 成片优先流复制，编码不兼容时回退 H.264/AAC 重编码。
