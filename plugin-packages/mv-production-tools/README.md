# MV Production Tools

独立维护的影策 MV 生产节点插件源码。当前版本提供：

- `歌词分镜切分`：LRC/SRT 优先，无歌词时按目标时长均分，输出可独立使用的音频片段节点；配合原声 H3 时建议设为 5–8 秒。
- `视频尾帧`：上游视频生成成功后自动提取真实最后一帧，也可手动重新提取；保存为画布图片并可作为下一镜参考图或兼容模型的首帧。
- `MV 成片`：按可调整顺序合并 2–12 个视频，可连接完整歌曲替换片段音轨，并导出带顺序清单的本地 ZIP 素材包。

这些节点属于受信任的内置扩展。当前部署版在浏览器内使用 Web Audio 和 FFmpeg WASM 完成切分、尾帧、视频拼接和素材打包，再通过现有资源上传接口落库，不接触第三方 API Key。服务端任务实现与 Whisper 路径保留在 `backend/`，供 migration 链兼容的部署后续启用。

开发验证不执行付费或 GPU 模型生成。测试使用短 WAV、小型 MP4、FFmpeg 和纯函数歌词解析。

文档：

- [开发文档](docs/development.md)
- [使用文档](docs/usage.md)
- [验收清单](docs/acceptance.md)
- [宿主适配层说明](docs/host-adapter.md)
- 示例歌词：[LRC](docs/examples/example.lrc) / [SRT](docs/examples/example.srt)
