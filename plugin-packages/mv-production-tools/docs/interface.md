# MV Production Tools Interface

## Canvas Nodes

### `mv-production-tools/audio-segments`

- Inputs: one audio, optional one text file containing LRC/SRT.
- Output: derived canvas audio nodes created by the host.
- Current runtime: browser Web Audio slicing plus resource upload.
- Optional backend task type: `mv_audio_segments`.
- State key: `metadata.mvAudioSegments`.

### `mv-production-tools/video-tail-frame`

- Input: one video.
- Output: one PNG image resource exposed as `resourceKind=image`.
- Current runtime: browser FFmpeg WASM final-frame extraction plus resource upload.
- Automatic extraction runs once per successful upstream video fingerprint.
- Optional backend task type: `mv_video_tail_frame`.
- State key: `metadata.mvTailFrame`.

### `mv-production-tools/video-merge`

- Inputs: 2–12 videos and one optional full-song audio.
- Output: one derived canvas video node.
- Current runtime: browser FFmpeg WASM concat with copy-first and re-encode fallback.
- Full-song mode replaces segment audio with the connected complete song.
- Export: ZIP containing numbered clips, optional full-song audio, and `素材顺序.json`.
- State key: `metadata.mvVideoMerge`.

## Local Task Results

Audio segmentation:

```json
{
  "detectedLanguage": "zh",
  "segments": [
    {
      "index": 1,
      "startMs": 0,
      "endMs": 5000,
      "durationMs": 5000,
      "text": "歌词",
      "resourceId": "resource-id",
      "storageKey": "resource:resource-id",
      "mimeType": "audio/wav"
    }
  ]
}
```

Tail frame:

```json
{
  "resourceId": "image-resource-id",
  "storageKey": "resource:image-resource-id",
  "mimeType": "image/png",
  "width": 960,
  "height": 1728,
  "timestampMs": 5000
}
```

## Security

The production browser path reads connected canvas media inside the current page and uploads every derived result through the authenticated resource API. The optional backend tasks validate current-user ownership of every source resource, use no model credentials, and do not expose temporary filesystem paths in task results.

<!-- YINGCE_MANIFEST_CONTRACT_START -->
## Manifest 完整接口定义

以下 JSON 与插件包内实际 `manifest.json` 逐字段一致，覆盖插件身份、权限、配置、鉴权、参数、校验、创建、Agent、查询、取消、结果下载、响应和 Agent 响应映射。`documentation` 字段的值就是当前完整文档；为避免文档在自身内部无限递归，JSON 中仅用等义占位文本表示正文。

```json
{
  "apiVersion": "yingce.plugin/v1",
  "id": "mv-production-tools",
  "name": "MV Production Tools",
  "version": "0.2.0",
  "author": "影策团队",
  "description": "歌曲分镜音频切分、视频真实尾帧、自动尾帧、视频成片合并与有序素材导出。",
  "permissions": [
    "canvas.read",
    "canvas.write",
    "media.read",
    "asset.upload"
  ],
  "trusted": true,
  "surfaces": [
    "node"
  ],
  "contributes": {
    "canvasNodes": [
      {
        "id": "mv-production-tools/audio-segments",
        "label": "歌词分镜切分",
        "defaultTitle": "歌词分镜切分",
        "defaultSize": {
          "width": 420,
          "height": 340
        },
        "schema": {},
        "renderer": "host",
        "acceptsInputKind": [
          "audio",
          "text"
        ],
        "maxInputCount": 2,
        "showOutputConnection": false
      },
      {
        "id": "mv-production-tools/video-tail-frame",
        "label": "视频尾帧",
        "defaultTitle": "视频尾帧",
        "defaultSize": {
          "width": 360,
          "height": 320
        },
        "schema": {},
        "renderer": "host",
        "acceptsInputKind": "video",
        "maxInputCount": 1,
        "resourceKind": "image",
        "inputKind": "image"
      },
      {
        "id": "mv-production-tools/video-merge",
        "label": "MV 成片",
        "defaultTitle": "MV 成片",
        "defaultSize": {
          "width": 460,
          "height": 420
        },
        "schema": {},
        "renderer": "host",
        "acceptsInputKind": [
          "video",
          "audio"
        ],
        "maxInputCount": 13,
        "showOutputConnection": false
      }
    ]
  },
  "documentation": "<当前插件的完整 documentation，由 README.md 与 docs/interface.md 拼接而成；为避免 JSON 递归，此处不重复展开正文。>"
}
```
<!-- YINGCE_MANIFEST_CONTRACT_END -->
