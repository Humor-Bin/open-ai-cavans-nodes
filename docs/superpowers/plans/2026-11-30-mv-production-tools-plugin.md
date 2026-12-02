# MV Production Tools Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add two trusted canvas nodes for song-to-shot audio segmentation and exact video-tail extraction, plus source-audio-preserving H3 and video post-processing channels, without running paid model generation during development.

**Architecture:** Keep domain code, UI, tests, and documentation in `plugin-packages/mv-production-tools/`. Production uses browser Web Audio/FFmpeg WASM plus authenticated resource upload; host changes are thin registration and canvas action wiring. The backend task path and stubbed Whisper tests are retained for a migration-compatible deployment. GPU generation is deferred to user acceptance.

**Tech Stack:** React 19, TypeScript, Bun Test, Go 1.25, Gin/GORM task queue, ffmpeg/ffprobe, whisper.cpp HTTP, ComfyUI Gateway sidecars

**Spec:** `docs/superpowers/specs/2026-11-30-mv-production-tools-plugin-design.md`

## Execution Status

- [x] Trusted canvas nodes, manifest, browser media pipeline, unit tests, and host wiring.
- [x] Independent `plugin-packages/mv-production-tools/` source package with development, usage, acceptance, interface, and host-adapter documents.
- [x] Source-audio-preserving H3 workflow and channel model integration.
- [x] Separate video interpolation and spatial-enhancement model contracts.
- [x] Production Web deployment without a database migration or production Backend replacement.
- [x] Optional backend media tasks retained as a migration-safe future path; not exposed by the current production Backend.
- [ ] User full acceptance with real paid/GPU generation. Development intentionally does not run it.

Deployment boundary: the current production nodes execute in the browser and upload results through the existing authenticated resource API. The `mv_audio_segments` and `mv_video_tail_frame` task contracts documented below describe the retained backend implementation, not the current production path.

## Global Constraints

- Do not run paid or GPU model generation during implementation.
- Automated fixtures must be synthetic, short, and committed as generators or tiny deterministic files.
- The final MV audio source must remain the untouched uploaded song.
- The existing `h3-r2v-audio-cinematic-upscaled` workflow must not change behavior.
- New H3 sound-preserving behavior uses a new workflow ID: `h3-r2v-audio-cinematic-upscaled-source-audio`.
- Canvas node IDs are stable: `mv-production-tools/audio-segments` and `mv-production-tools/video-tail-frame`.
- Task types are stable: `mv_audio_segments` and `mv_video_tail_frame`.
- All task reads and writes validate current-user resource ownership.
- All temporary files are private, uniquely named, and removed on success, failure, and cancellation.
- Existing task queue, storage quota, draining, rate-limit, and cancellation policy remain authoritative.
- Use `apply_patch` for source edits.
- Frontend formatting uses `cd web && ./node_modules/.bin/prettier --write <files>`.
- Verification uses the repository’s current Bun and Go versions, not package-manager substitutions.
- Current workspace snapshot has no root `.git`; commit steps are executable when run in a real Git checkout.

---

## File Map

### Independent package

- Create `plugin-packages/mv-production-tools/manifest.json` — trusted plugin manifest and two canvas-node declarations.
- Create `plugin-packages/mv-production-tools/README.md` — overview, install/enable, and support boundary.
- Create `plugin-packages/mv-production-tools/docs/development.md` — local development, fixtures, tests, build wiring.
- Create `plugin-packages/mv-production-tools/docs/usage.md` — end-user MV workflow and parameter guidance.
- Create `plugin-packages/mv-production-tools/docs/acceptance.md` — short fixtures and user full-test checklist.
- Create `web/src/extensions/mv-production-tools/register.ts` — plugin registration and host renderer registration.
- Create `web/src/extensions/mv-production-tools/contracts.ts` — shared state, task payloads, defaults.
- Create `web/src/extensions/mv-production-tools/audio-segments-node.tsx` — node UI and task lifecycle.
- Create `web/src/extensions/mv-production-tools/tail-frame-node.tsx` — node UI and first-frame binding.
- Create `web/test/mv-audio-segments-node.test.tsx` — UI state and controls.
- Create `web/test/mv-tail-frame-node.test.tsx` — tail-frame output and binding action.
- Create `plugin-packages/mv-production-tools/backend/go.mod` — independent Go module.
- Create `plugin-packages/mv-production-tools/backend/types.go` — task input/result and segment types.
- Create `plugin-packages/mv-production-tools/backend/lyrics.go` — LRC/SRT parsing and validation.
- Create `plugin-packages/mv-production-tools/backend/segments.go` — partition and merge/split planner.
- Create `plugin-packages/mv-production-tools/backend/audio.go` — ffmpeg segment writing.
- Create `plugin-packages/mv-production-tools/backend/tail_frame.go` — exact final-frame extraction.
- Create `plugin-packages/mv-production-tools/backend/*_test.go` — pure and ffmpeg-backed tests.
- Create `plugin-packages/mv-production-tools/scripts/test.sh` — package-local test entry.

### Host integration

- Modify `web/tsconfig.json` — include and alias extension frontend.
- Modify `web/vite.config.ts` — resolve extension alias and allow dev-server reads.
- Modify `web/src/lib/plugins/plugin-types.ts` — trusted `host` renderer variant.
- Modify `web/src/lib/plugins/plugin-registry.ts` — host-renderer registration API.
- Modify `web/src/lib/plugins/builtin/index.ts` — load MV production plugin.
- Modify `web/src/components/canvas/canvas-node-content.tsx` — resolve trusted host renderers.
- Modify `web/src/components/canvas/canvas-node-action-context.ts` — add segment-node creation and first-frame binding actions.
- Modify `web/src/pages/canvas/project.tsx` — wire those actions into the active canvas.
- Modify `backend/go.mod` — require/replace the independent backend module.
- Modify `backend/internal/model/timeline_task_type.go` — add two local task types.
- Modify `backend/internal/app/task_worker.go` — dispatch both task types.
- Modify `backend/internal/app/task_creation.go` — allow non-billable local media tasks.
- Create `backend/internal/app/mv_media_tasks.go` — resource I/O and extension package adapters.
- Create `backend/internal/app/mv_media_tasks_test.go` — task admission/execution/error tests.
- Modify `Dockerfile` — copy extension frontend into web build context.
- Modify `backend/Dockerfile` — copy extension backend module into backend build context.

### Workflow and channel integration

- Create in `yingce-local-comfyui/gateway/workflows/`:
  - `h3-r2v-audio-cinematic-upscaled-source-audio.config.json`
  - `h3-r2v-audio-cinematic-upscaled-source-audio.json`
- Add Gateway contract tests in `yingce-local-comfyui/scripts/` and `yingce-local-comfyui/gateway/internal/comfygateway/`.
- Keep existing `video-frame-interpolation-2x` unchanged.
- Document and verify the existing `volcengine-mediakit-enhance-video` processing provider without calling the paid service.

---

### Task 1: Scaffold the independent plugin package

**Files:**
- Create: `plugin-packages/mv-production-tools/manifest.json`
- Create: `plugin-packages/mv-production-tools/README.md`
- Create: `plugin-packages/mv-production-tools/docs/development.md`
- Create: `plugin-packages/mv-production-tools/docs/usage.md`
- Create: `plugin-packages/mv-production-tools/docs/acceptance.md`
- Create: `web/src/extensions/mv-production-tools/contracts.ts`
- Create: `plugin-packages/mv-production-tools/scripts/test.sh`
- Test: `plugin-packages/mv-production-tools/scripts/test.sh`

**Interfaces:**
- Produces: manifest ID `mv-production-tools`
- Produces node IDs `mv-production-tools/audio-segments` and `mv-production-tools/video-tail-frame`
- Produces `MVAudioSegmentationOptions`, `MVAudioSegment`, `MVAudioSegmentsState`, `MVVideoTailFrameState`

- [ ] **Step 1: Write the package-layout test**

Create `scripts/test.sh`:

```bash
#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
test -f "$ROOT/manifest.json"
test -f "$ROOT/README.md"
test -f "$ROOT/docs/development.md"
test -f "$ROOT/docs/usage.md"
test -f "$ROOT/docs/acceptance.md"
test -f "$ROOT/frontend/contracts.ts"
```

- [ ] **Step 2: Run the test to verify the package is absent**

Run:

```bash
sh plugin-packages/mv-production-tools/scripts/test.sh
```

Expected: FAIL because `manifest.json` does not exist.

- [ ] **Step 3: Add the manifest**

```json
{
  "apiVersion": "yingce.plugin/v1",
  "id": "mv-production-tools",
  "name": "MV Production Tools",
  "version": "0.1.0",
  "author": "影策团队",
  "description": "歌曲分镜音频切分、视频真实尾帧提取与视频后处理接入。",
  "permissions": ["canvas.read", "canvas.write", "media.read", "asset.upload"],
  "trusted": true,
  "runtime": { "web": "declarative" },
  "surfaces": ["node"],
  "contributes": {
    "canvasNodes": [
      {
        "id": "mv-production-tools/audio-segments",
        "label": "歌词分镜切分",
        "defaultTitle": "歌词分镜切分",
        "defaultSize": { "width": 420, "height": 340 },
        "schema": {},
        "renderer": "host",
        "acceptsInputKind": ["audio", "text"],
        "maxInputCount": 2,
        "showOutputConnection": false
      },
      {
        "id": "mv-production-tools/video-tail-frame",
        "label": "视频尾帧",
        "defaultTitle": "视频尾帧",
        "defaultSize": { "width": 360, "height": 320 },
        "schema": {},
        "renderer": "host",
        "acceptsInputKind": "video",
        "maxInputCount": 1
      }
    ]
  }
}
```

- [ ] **Step 4: Add contracts with exact defaults**

Implementation must use these names and values:

```ts
export const MV_PLUGIN_ID = "mv-production-tools";
export const MV_AUDIO_SEGMENTS_NODE_TYPE = "mv-production-tools/audio-segments";
export const MV_VIDEO_TAIL_FRAME_NODE_TYPE = "mv-production-tools/video-tail-frame";
export const MV_AUDIO_SEGMENTS_TASK_TYPE = "mv_audio_segments";
export const MV_VIDEO_TAIL_FRAME_TASK_TYPE = "mv_video_tail_frame";

export const DEFAULT_SEGMENT_OPTIONS = {
  sourceMode: "auto",
  lyricsFormat: "auto",
  language: "auto",
  minSegmentSeconds: 4,
  maxSegmentSeconds: 8,
  splitMode: "lyric",
} as const;
```

- [ ] **Step 5: Write README and the three docs**

`README.md` must state:

- nodes are trusted built-in extensions, not arbitrary sandbox plugins
- no paid model runs are required for development tests
- output must use original song audio
- link to all three docs

`docs/development.md` must include local setup, test commands, Docker-copy requirements, and no-model acceptance.

`docs/usage.md` must document:

```text
歌曲节点 + 可选 LRC/SRT -> 歌词分镜切分 -> 多个音频节点
分镜视频 -> 视频尾帧 -> 图片节点 -> 下一镜首帧
成片视频 -> 补帧/画质增强 -> 新视频节点
```

`docs/acceptance.md` must include the 12 acceptance criteria from the spec.

- [ ] **Step 6: Run the package-layout test**

Run:

```bash
sh plugin-packages/mv-production-tools/scripts/test.sh
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add plugin-packages/mv-production-tools
git commit -m "feat(mv-tools): 初始化独立MV生产工具插件"
```

---

### Task 2: Add trusted host renderer registration

**Files:**
- Modify: `web/src/lib/plugins/plugin-types.ts`
- Modify: `web/src/lib/plugins/plugin-registry.ts`
- Modify: `web/src/components/canvas/canvas-node-content.tsx`
- Create: `web/src/extensions/mv-production-tools/register.ts`
- Modify: `web/src/lib/plugins/builtin/index.ts`
- Modify: `web/tsconfig.json`
- Modify: `web/vite.config.ts`
- Test: `web/test/mv-production-tools-registration.test.ts`

**Interfaces:**
- Produces `registerPluginCanvasNodeRenderer(pluginId, nodeType, component)`
- Produces `unregisterPluginCanvasNodeRenderers(pluginId)`
- Consumes `PluginCanvasNodeContribution.renderer` with `"host"`

- [ ] **Step 1: Write the failing registration test**

```ts
import { expect, test } from "bun:test";
import { registerPluginCanvasNodeRenderer, resolvePluginCanvasNodeRenderer } from "@/lib/plugins/plugin-registry";

test("trusted host renderer is scoped to its plugin", () => {
  const Component = () => null;
  registerPluginCanvasNodeRenderer("mv-production-tools", "mv-production-tools/audio-segments", Component);
  expect(resolvePluginCanvasNodeRenderer("mv-production-tools", "mv-production-tools/audio-segments")).toBe(Component);
  expect(resolvePluginCanvasNodeRenderer("other", "mv-production-tools/audio-segments")).toBeUndefined();
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 \
  bun test test/mv-production-tools-registration.test.ts
```

Expected: FAIL because the registration functions do not exist.

- [ ] **Step 3: Add the renderer type and registry**

Change the renderer union to:

```ts
renderer: "declarative" | "sandbox" | "host";
```

Add a renderer map in `plugin-registry.ts`. Reject `"host"` renderers unless `manifest.trusted === true`.

- [ ] **Step 4: Resolve host renderers in canvas content**

Before the declarative `PluginCanvasNodeContent` branch:

```tsx
const hostRenderer = resolvePluginCanvasNodeRenderer(
  pluginDefinition.pluginId,
  props.node.type,
);
if (hostRenderer) return hostRenderer(props);
```

- [ ] **Step 5: Add Vite and TypeScript alias**

The implemented host adapter lives under `web/src/extensions/mv-production-tools/`,
so TypeScript continues using the existing `@/*` path alias. `web/vite.config.ts`
allows the dev server to read the external manifest JSON from
`plugin-packages/mv-production-tools/`.

Allow dev-server access to the extension directory:

```ts
server: {
  fs: { allow: [webDir, resolve(webDir, "../plugin-packages/mv-production-tools")] },
}
```

- [ ] **Step 6: Register the extension plugin**

`frontend/register.ts` imports the package manifest and calls:

```ts
registerPlugin({
  manifest,
});
registerPluginCanvasNodeRenderer(MV_PLUGIN_ID, MV_AUDIO_SEGMENTS_NODE_TYPE, MVAudioSegmentsNode);
registerPluginCanvasNodeRenderer(MV_PLUGIN_ID, MV_VIDEO_TAIL_FRAME_NODE_TYPE, MVVideoTailFrameNode);
```

`web/src/lib/plugins/builtin/index.ts` adds:

```ts
import "@/extensions/mv-production-tools/register";
```

- [ ] **Step 7: Run focused typecheck and test**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace oven/bun:1.3.5 \
  sh -lc 'cd web && bun run typecheck && bun test test/mv-production-tools-registration.test.ts'
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add web/vite.config.ts web/src/lib/plugins web/src/components/canvas/canvas-node-content.tsx web/src/extensions/mv-production-tools web/test/mv-production-tools-registration.test.ts
git commit -m "feat(mv-tools): 注册受信任画布节点渲染器"
```

---

### Task 3: Implement lyric parsing and segment planning

**Files:**
- Create: `plugin-packages/mv-production-tools/backend/go.mod`
- Create: `plugin-packages/mv-production-tools/backend/types.go`
- Create: `plugin-packages/mv-production-tools/backend/lyrics.go`
- Create: `plugin-packages/mv-production-tools/backend/segments.go`
- Create: `plugin-packages/mv-production-tools/backend/lyrics_test.go`
- Create: `plugin-packages/mv-production-tools/backend/segments_test.go`

**Interfaces:**
- Produces `ParseLRC([]byte) ([]TimedLyric, error)`
- Produces `ParseSRT([]byte) ([]TimedLyric, error)`
- Produces `PlanSegments(lyrics []TimedLyric, durationMs int64, opts SegmentOptions) ([]SegmentPlan, error)`
- Produces `TimedLyric{StartMs, EndMs int64; Text string}`
- Produces `SegmentPlan{Index int; StartMs, EndMs int64; Text string}`

- [ ] **Step 1: Write parser and partition tests**

Tests must include:

```go
func TestPlanSegmentsPartitionsSourceExactly(t *testing.T) {
	lyrics := []TimedLyric{
		{StartMs: 0, EndMs: 2500, Text: "第一句"},
		{StartMs: 2800, EndMs: 5900, Text: "第二句"},
		{StartMs: 6400, EndMs: 12000, Text: "第三句"},
	}
	got, err := PlanSegments(lyrics, 20000, SegmentOptions{
		MinDurationMs: 4000,
		MaxDurationMs: 8000,
		SplitMode: "lyric",
	})
	if err != nil { t.Fatal(err) }
	if got[0].StartMs != 0 || got[len(got)-1].EndMs != 20000 {
		t.Fatalf("segments do not cover source: %+v", got)
	}
	for i := 1; i < len(got); i++ {
		if got[i].StartMs != got[i-1].EndMs {
			t.Fatalf("gap or overlap at %d: %+v", i, got[i-1:i+1])
		}
	}
}
```

Additional tests:

- BOM and CRLF.
- LRC centiseconds.
- SRT comma milliseconds.
- Reversed range rejection.
- Overlap rejection.
- Oversized line balanced split.
- Adjacent short lyric merge.
- Empty lyrics rejection.
- Last segment extends to source duration.

- [ ] **Step 2: Run the package tests to verify they fail**

```bash
cd plugin-packages/mv-production-tools/backend && go test ./...
```

Expected: FAIL because parsers and planner are undefined.

- [ ] **Step 3: Implement parsing**

Parser rules:

```text
LRC: [mm:ss.xx] or [mm:ss.xxx]
SRT: hh:mm:ss,mmm --> hh:mm:ss,mmm
```

Return errors containing source line numbers.

- [ ] **Step 4: Implement planning**

Algorithm:

1. Sort lyrics by start time.
2. Fill missing LRC end from next start or source end.
3. Merge adjacent phrases while total <= max duration.
4. Split oversized groups at the closest whitespace or punctuation midpoint.
5. Choose boundaries inside lyric gaps when within min/max constraints.
6. Force final boundary to source duration.
7. Reject non-partitioning or limit-violating results.

- [ ] **Step 5: Run tests**

```bash
cd plugin-packages/mv-production-tools/backend && go test ./...
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add plugin-packages/mv-production-tools/backend
git commit -m "feat(mv-tools): 增加歌词解析与分镜音频切分算法"
```

---

### Task 4: Implement audio segmentation backend task

**Files:**
- Create: `plugin-packages/mv-production-tools/backend/audio.go`
- Create: `plugin-packages/mv-production-tools/backend/audio_test.go`
- Modify: `backend/go.mod`
- Modify: `backend/internal/model/timeline_task_type.go`
- Modify: `backend/internal/app/task_worker.go`
- Modify: `backend/internal/app/task_creation.go`
- Create: `backend/internal/app/mv_media_tasks.go`
- Create: `backend/internal/app/mv_media_tasks_test.go`

**Interfaces:**
- Consumes package functions `ParseLRC`, `ParseSRT`, `PlanSegments`.
- Produces host task type `mv_audio_segments`.
- Produces result `{detectedLanguage, segments[]}`.
- Reuses existing `whisperClient` and resource storage.

- [ ] **Step 1: Add failing worker test with stub Whisper**

The test creates:

```text
input.wav: 12 seconds, 48 kHz stereo
lyrics.srt: 3 entries covering all lyric ranges
```

It asserts:

```go
if task.Type != "mv_audio_segments" || task.Status != model.TaskStatusSucceeded {
	t.Fatalf("task = %+v", task)
}
if result.Segments[0].StartMs != 0 || result.Segments[len(result.Segments)-1].EndMs != 12000 {
	t.Fatalf("bad partition: %+v", result.Segments)
}
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
cd backend && go test ./internal/app -run TestMVMediaTasksAudioSegments -count=1
```

Expected: FAIL because the task type and executor do not exist.

- [ ] **Step 3: Add the local task type and non-billable admission**

Task constant:

```go
TaskTypeMVAudioSegments = "mv_audio_segments"
TaskTypeMVVideoTailFrame = "mv_video_tail_frame"
```

In task creation, allow these task types only through the extension node API input and mark them `NonBillable=true`. Reject missing/foreign resource IDs before queueing.

- [ ] **Step 4: Add ffmpeg segment writing**

For every plan:

```bash
ffmpeg -nostdin -y -ss <start_seconds> -to <end_seconds> -i input \
  -vn -ac 2 -ar 48000 -c:a pcm_s16le output.wav
```

Validate:

- output exists
- output duration is within 20 ms of plan
- total planned duration equals source duration
- no segment exceeds limits

- [ ] **Step 5: Persist segment resources and results**

Use the existing resource storage service. If any upload fails:

- fail the task
- leave the source untouched
- do not mark completion

- [ ] **Step 6: Wire worker dispatch and timeout**

At the top of the local-task branch:

```go
if task.Type == model.TaskTypeMVAudioSegments {
	return w.processMVAudioSegments(task, ctx)
}
if task.Type == model.TaskTypeMVVideoTailFrame {
	return w.processMVVideoTailFrame(task, ctx)
}
```

Timeout:

```go
case task.Type == model.TaskTypeMVAudioSegments:
	return 20 * time.Minute
case task.Type == model.TaskTypeMVVideoTailFrame:
	return 10 * time.Minute
```

- [ ] **Step 7: Run tests**

```bash
cd plugin-packages/mv-production-tools/backend && go test ./...
cd ../../../backend && go test ./internal/app -run 'TestMVMediaTasks' -count=1
```

Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add backend/go.mod backend/internal/model backend/internal/app/mv_media_tasks.go backend/internal/app/mv_media_tasks_test.go backend/internal/app/task_worker.go backend/internal/app/task_creation.go plugin-packages/mv-production-tools/backend
git commit -m "feat(mv-tools): 增加歌曲分镜音频后台任务"
```

---

### Task 5: Implement the audio-segments canvas node

**Files:**
- Create: `web/src/extensions/mv-production-tools/audio-segments-node.tsx`
- Create: `web/test/mv-audio-segments-node.test.tsx`
- Modify: `web/src/components/canvas/canvas-node-action-context.ts`
- Modify: `web/src/pages/canvas/project.tsx`
- Modify: `web/src/lib/canvas/canvas-connection-policy.ts`

**Interfaces:**
- Consumes `createGenerationTask`, `queryGenerationTask`
- Consumes `useUpstreamNodes`, `useCanvasNodeActions`
- Produces action `addAudioSegmentNodes(actionNode, segments)`
- Stores state in `metadata.mvAudioSegments`

- [ ] **Step 1: Write UI tests**

Tests:

```tsx
test("requires an audio input before submit", async () => {
  const node = mvAudioNode({});
  render(<MVAudioSegmentsNode node={node} />, { upstream: [] });
  expect(screen.getByText("请先连接歌曲音频")).toBeTruthy();
});

test("creates one audio child per returned segment", async () => {
  const addAudioSegmentNodes = mock(() => {});
  const node = mvAudioNode({});
  render(<MVAudioSegmentsNode node={node} />, {
    upstream: [audioNode],
    actions: { addAudioSegmentNodes },
    taskResult: twoSegments,
  });
  await click("开始切分");
  expect(addAudioSegmentNodes).toHaveBeenCalledWith(node, twoSegments);
});
```

- [ ] **Step 2: Run tests to verify failure**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 \
  bun test ../web/test/mv-audio-segments-node.test.tsx
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement node controls**

Controls:

- source mode
- lyrics format
- language
- min duration
- max duration
- split mode
- start/cancel button
- segment count and time range summary

Disable submit unless exactly one audio input is connected and at most one text input is connected.

- [ ] **Step 4: Implement task lifecycle**

On submit:

1. Resolve audio resource ID and optional lyric text resource ID.
2. Create `mv_audio_segments` task.
3. Poll to terminal.
4. On success, update node state and call `addAudioSegmentNodes`.
5. On cancel/fail, preserve previous completed segments and show current error.

- [ ] **Step 5: Add the host action**

Extend `CanvasNodeActionContextValue`:

```ts
addAudioSegmentNodes?: (
  source: CanvasNodeData,
  segments: MVAudioSegment[],
) => Promise<void> | void;
bindTailFrameAsFirstFrame?: (
  tailFrameNode: CanvasNodeData,
  segmentResource: { resourceId: string; storageKey: string },
) => Promise<void> | void;
```

In `project.tsx`, create deterministic child audio nodes to the right and below the action node, with no duplicate IDs and no automatic deletion of old segment nodes.

- [ ] **Step 6: Run tests and typecheck**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace oven/bun:1.3.5 \
  sh -lc 'cd web && bun run typecheck && bun test ../web/test/mv-audio-segments-node.test.tsx'
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/src/extensions/mv-production-tools/audio-segments-node.tsx web/test/mv-audio-segments-node.test.tsx web/src/components/canvas/canvas-node-action-context.ts web/src/pages/canvas/project.tsx web/src/lib/canvas/canvas-connection-policy.ts
git commit -m "feat(mv-tools): 增加歌词分镜切分画布节点"
```

---

### Task 6: Implement exact video-tail extraction backend

**Files:**
- Create: `plugin-packages/mv-production-tools/backend/tail_frame.go`
- Create: `plugin-packages/mv-production-tools/backend/tail_frame_test.go`
- Modify: `backend/internal/app/mv_media_tasks.go`
- Modify: `backend/internal/app/mv_media_tasks_test.go`

**Interfaces:**
- Produces `ExtractTailFrame(ctx, inputPath, outputPath string) (TailFrameInfo, error)`
- Produces task result `{resourceId, storageKey, mimeType, width, height, timestampMs}`

- [ ] **Step 1: Create a deterministic 10-frame fixture**

Test helper:

```bash
ffmpeg -y -f lavfi -i testsrc=size=160x96:rate=10 \
  -frames:v 10 -c:v libx264 -pix_fmt yuv420p fixture.mp4
```

The expected last frame is extracted independently with:

```bash
ffmpeg -y -i fixture.mp4 -vf "select='eq(n,9)'" -frames:v 1 expected.png
```

- [ ] **Step 2: Write the failing tail-frame test**

```go
func TestExtractTailFrameSelectsFinalDecodedFrame(t *testing.T) {
	dir := t.TempDir()
	video := filepath.Join(dir, "fixture.mp4")
	expected := filepath.Join(dir, "expected.png")
	actual := filepath.Join(dir, "tail.png")
	buildTenFrameFixture(t, video)
	extractNthFrame(t, video, 9, expected)

	if _, err := ExtractTailFrame(context.Background(), video, actual); err != nil {
		t.Fatal(err)
	}
	if imagePixelHash(t, actual) != imagePixelHash(t, expected) {
		t.Fatal("tail frame differs from expected final decoded frame")
	}
}
```

- [ ] **Step 3: Run test to verify failure**

```bash
cd plugin-packages/mv-production-tools/backend && go test -run TestExtractTailFrame -v
```

Expected: FAIL because `ExtractTailFrame` is undefined.

- [ ] **Step 4: Implement two-pass final-frame extraction**

Implementation:

1. Probe duration and video stream.
2. Decode the last up to 2 seconds into private numbered PNGs.
3. Sort filenames numerically.
4. Select the last PNG.
5. Probe dimensions and final timestamp.
6. Copy the selected PNG to the requested output path.
7. Remove the temporary directory.

Use `exec.CommandContext` so cancellation terminates ffmpeg.

- [ ] **Step 5: Run package and host tests**

```bash
cd plugin-packages/mv-production-tools/backend && go test ./...
cd ../../../backend && go test ./internal/app -run TestMVMediaTasksVideoTailFrame -count=1
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add plugin-packages/mv-production-tools/backend/tail_frame.go plugin-packages/mv-production-tools/backend/tail_frame_test.go backend/internal/app/mv_media_tasks.go backend/internal/app/mv_media_tasks_test.go
git commit -m "feat(mv-tools): 增加精确视频尾帧提取"
```

---

### Task 7: Implement the video-tail canvas node

**Files:**
- Create: `web/src/extensions/mv-production-tools/tail-frame-node.tsx`
- Create: `web/test/mv-tail-frame-node.test.tsx`
- Modify: `web/src/pages/canvas/project.tsx`
- Modify: `web/src/lib/canvas/node-registry/node-definition.ts`
- Modify: `web/src/lib/canvas/tool-registry/definitions/add-node-menu-tools.tsx`

**Interfaces:**
- Consumes `mv_video_tail_frame`
- Produces `metadata.mvTailFrame`
- Produces image resource metadata `{content, storageKey, mimeType, naturalWidth, naturalHeight}`
- Exposes `resourceKind="image"` and `inputKind="image"`

- [ ] **Step 1: Write UI test for extraction and first-frame binding**

```tsx
test("tail frame becomes an image resource and can bind to a video", async () => {
  const bind = mock(() => {});
  render(<MVVideoTailFrameNode node={node} />, {
    upstream: [videoNode],
    actions: { bindTailFrameAsFirstFrame: bind },
    taskResult: tailImage,
  });
  await click("提取尾帧");
  expect(await findByAltText("视频尾帧结果")).toBeTruthy();
  await click("设为下一镜首帧");
  expect(bind).toHaveBeenCalledWith(node, tailImage);
});
```

- [ ] **Step 2: Run test to verify failure**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 \
  bun test ../web/test/mv-tail-frame-node.test.tsx
```

Expected: FAIL because the component does not exist.

- [ ] **Step 3: Implement the node**

UI states:

- no source
- ready
- extracting
- extracted
- stale
- error

The node displays the extracted frame and source dimensions. It never creates a hidden second image node automatically; the host binds its resource metadata directly.

- [ ] **Step 4: Implement first-frame binding**

`bindTailFrameAsFirstFrame`:

1. Resolve a compatible selected downstream/adjacent video node.
2. Reject if none or more than one candidate exists.
3. Write the tail image node ID to `metadata.videoStartFrameNodeId`.
4. Ensure the graph has a direct connection from tail node to video node.
5. Report a visible error if the video model does not accept `image_to_video`.

- [ ] **Step 5: Mark output as image**

Node definition:

```ts
resourceKind: (node) =>
  node.metadata?.mvTailFrame?.status === "completed" ? "image" : null,
inputKind: "image",
acceptsInputKind: "video",
maxInputCount: 1,
```

- [ ] **Step 6: Run UI tests and typecheck**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace oven/bun:1.3.5 \
  sh -lc 'cd web && bun run typecheck && bun test ../web/test/mv-tail-frame-node.test.tsx'
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add web/src/extensions/mv-production-tools/tail-frame-node.tsx web/test/mv-tail-frame-node.test.tsx web/src/pages/canvas/project.tsx web/src/lib/canvas/node-registry/node-definition.ts web/src/lib/canvas/tool-registry/definitions/add-node-menu-tools.tsx
git commit -m "feat(mv-tools): 增加可绑定首帧的视频尾帧节点"
```

---

### Task 8: Add source-audio-preserving H3 workflow

**Files:**
- Create: `yingce-local-comfyui/gateway/workflows/h3-r2v-audio-cinematic-upscaled-source-audio.config.json`
- Create: `yingce-local-comfyui/gateway/workflows/h3-r2v-audio-cinematic-upscaled-source-audio.json`
- Create: `yingce-local-comfyui/scripts/test_source_audio_cinematic_workflow.py`
- Modify: `yingce-local-comfyui/gateway/internal/comfygateway/registry_test.go`
- Modify: `yingce-local-comfyui/gateway/internal/comfygateway/repository_workflows_test.go`
- Modify: `yingce-local-comfyui/gateway/workflows/README.md`
- Modify: `yingce-local-comfyui/docs/model-step-contract.md`

**Interfaces:**
- Produces workflow ID `h3-r2v-audio-cinematic-upscaled-source-audio`
- Inputs: 1–9 images, one optional source audio, prompt, ratio, resolution, duration, fps, seed
- Output: H3 video frames, original source audio, H.264/AAC

- [ ] **Step 1: Write graph contract test**

Test must assert:

```python
self.assertEqual(config["id"], "h3-r2v-audio-cinematic-upscaled-source-audio")
self.assertEqual(linked_node(graph[FINAL_VIDEO]["inputs"]["audio"]), SOURCE_AUDIO_NODE)
self.assertEqual(linked_node(graph[H3_NODE]["inputs"]["ref_audios.ref_audio_0"]), SOURCE_AUDIO_NODE)
self.assertNotEqual(linked_node(graph[FINAL_VIDEO]["inputs"]["audio"]), GENERATED_AUDIO_NODE)
```

Also assert the H3 latent upscaler node remains present.

- [ ] **Step 2: Run test to verify failure**

```bash
cd /home/caoxiaowei/Project/yingce-local-comfyui
python3 scripts/test_source_audio_cinematic_workflow.py
```

Expected: FAIL because the workflow does not exist.

- [ ] **Step 3: Clone and modify the existing workflow graph**

Start from:

```text
h3-r2v-audio-cinematic-upscaled.json
```

Required graph:

```text
LoadAudio(source segment)
  ├─> MiniMaxH3ReferenceToVideo.ref_audios.ref_audio_0
  └─> CreateVideo.audio
```

Do not route `VAEDecodeAudio` into `CreateVideo`.

- [ ] **Step 4: Add sidecar configuration**

Use:

```json
{
  "id": "h3-r2v-audio-cinematic-upscaled-source-audio",
  "title": "MiniMax H3 原声电影级 + Latent 2x",
  "capability": "video",
  "protocol": "local-comfyui-video",
  "operations": ["reference_to_video"],
  "pool": "h3-video",
  "catalog_status": "candidate"
}
```

Include the same image, audio, ratio, resolution, duration, fps, and seed fields as the existing model.

- [ ] **Step 5: Add registry tests**

```bash
cd /home/caoxiaowei/Project/yingce-local-comfyui
go test ./gateway/internal/comfygateway \
  -run 'TestRepositorySourceAudioCinematicWorkflow|TestRepositoryWorkflowsLoadWithOfficialModelsAndOperations' \
  -count=1
```

Expected: PASS.

- [ ] **Step 6: Commit in the Gateway repository**

```bash
git add gateway/workflows/h3-r2v-audio-cinematic-upscaled-source-audio* scripts/test_source_audio_cinematic_workflow.py gateway/internal/comfygateway gateway/workflows/README.md docs/model-step-contract.md
git commit -m "feat(h3): 增加保留源歌曲音轨的电影级工作流"
```

---

### Task 9: Verify video post-processing channels without generation

**Files:**
- Modify: `plugin-packages/mv-production-tools/docs/usage.md`
- Modify: `plugin-packages/mv-production-tools/docs/acceptance.md`
- Test: `web/test/model-capabilities.test.ts`
- Test: `web/test/workbench-tools.test.ts`

**Interfaces:**
- Consumes existing `video-frame-interpolation-2x`
- Consumes existing `volcengine-mediakit-enhance-video`
- Produces no new paid API call

- [ ] **Step 1: Add capability tests**

Assert:

```ts
expect(processingModelIDs(config, "enhance")).toContain(
  "volcengine-mediakit-enhance-video",
);
expect(processingModelIDs(config, "interpolate")).not.toContain(
  "h3-r2v-audio-cinematic-upscaled-source-audio",
);
```

Add an interpolation helper test for source one-input/no-audio contract. If the current FILM model is not represented as `kind=processing`, add the smallest capability mapping needed so the node toolbar can select it without exposing it as a generation model.

- [ ] **Step 2: Run focused tests**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 \
  bun test test/model-capabilities.test.ts test/workbench-tools.test.ts
```

Expected: PASS.

- [ ] **Step 3: Document the two-step order**

Recommended:

```text
final video
  -> MediaKit spatial enhancement
  -> FILM 2x interpolation
```

Document that interpolation is optional and off by default.

- [ ] **Step 4: Commit**

```bash
git add web/test/model-capabilities.test.ts web/test/workbench-tools.test.ts plugin-packages/mv-production-tools/docs
git commit -m "feat(mv-tools): 接入视频补帧与画质增强工具合同"
```

---

### Task 10: Build wiring, full no-generation verification, and handoff docs

**Files:**
- Modify: `Dockerfile`
- Modify: `backend/Dockerfile`
- Modify: `plugin-packages/mv-production-tools/README.md`
- Modify: `plugin-packages/mv-production-tools/docs/development.md`
- Modify: `plugin-packages/mv-production-tools/docs/acceptance.md`
- Test: `plugin-packages/mv-production-tools/scripts/test.sh`

**Interfaces:**
- Produces production-builder visibility of the independent package.
- Produces exact user test commands and rollback steps.

- [ ] **Step 1: Wire web Docker build**

Before `COPY web ./`, add:

```dockerfile
COPY plugin-packages/mv-production-tools /app/plugin-packages/mv-production-tools
```

- [ ] **Step 2: Wire backend Docker build and local module**

In `backend/Dockerfile`, before `go mod download`:

```dockerfile
COPY plugin-packages/mv-production-tools /src/plugin-packages/mv-production-tools
```

In `backend/go.mod`:

```text
require yingce/mv-production-tools/backend v0.0.0
replace yingce/mv-production-tools/backend => ../plugin-packages/mv-production-tools/backend
```

- [ ] **Step 3: Run package tests**

```bash
sh plugin-packages/mv-production-tools/scripts/test.sh
cd plugin-packages/mv-production-tools/backend && go test ./...
```

Expected: PASS.

- [ ] **Step 4: Run frontend focused tests**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 \
  bun test test/mv-production-tools-registration.test.ts \
  ../web/test/mv-audio-segments-node.test.tsx \
  ../web/test/mv-tail-frame-node.test.tsx
```

Expected: PASS.

- [ ] **Step 5: Run backend focused tests**

```bash
cd backend
go test ./internal/app ./internal/handler ./internal/model -count=1
```

Expected: PASS.

- [ ] **Step 6: Run frontend typecheck and production build**

```bash
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 bun run typecheck
docker run --rm -v "$PWD:/workspace" -w /workspace/web oven/bun:1.3.5 sh -lc \
  'bun install --frozen-lockfile >/dev/null && bun run build'
```

Expected: PASS.

- [ ] **Step 7: Run repository verification without pushing**

```bash
bun scripts/verify-before-push.mjs
```

If `bun` is unavailable on the host, run the same command in the project’s Bun container with the full repository mounted.

- [ ] **Step 8: Update usage and acceptance docs**

`usage.md` must include:

```text
1. Upload song.
2. Add LRC/SRT text if available.
3. Run 歌词分镜切分.
4. Generate each 5-second segment with h3-r2v-audio-cinematic-upscaled-source-audio.
5. Use 视频尾帧 to connect continuous shots, or hard-cut when the scene changes.
6. Assemble clips and bind the untouched full song.
7. Optionally run MediaKit enhancement, then FILM interpolation.
```

`acceptance.md` must include a cancellation check:

```text
Submit one short H3 task through the new workflow and cancel immediately.
Expected: task reaches cancelled, queue drains, no partial asset becomes the node result.
```

- [ ] **Step 9: Commit**

```bash
git add Dockerfile backend/Dockerfile backend/go.mod backend/go.sum plugin-packages/mv-production-tools docs/superpowers/specs/2026-11-30-mv-production-tools-plugin-design.md docs/superpowers/plans/2026-11-30-mv-production-tools-plugin.md
git commit -m "feat(mv-tools): 完成构建接线与验收文档"
```

---

## Self-Review

### Spec coverage

- Audio segment node: Tasks 1, 3, 4, 5.
- Tail-frame node: Tasks 1, 6, 7.
- Original-audio H3 workflow: Task 8.
- Interpolation/enhancement channels: Task 9.
- Independent package and docs: Tasks 1, 10.
- Security/cancellation/resource ownership: Tasks 4, 6, 7, 10.
- No paid generation during development: Global constraints and Tasks 3–7 use synthetic/stub media only.

### Placeholder scan

No TBD, deferred implementation, or unspecified test step remains.

### Type consistency

- Node IDs are identical in manifest, frontend contracts, host tests, and acceptance.
- Task types are identical in frontend contracts, model constants, worker dispatch, and tests.
- `audioResourceId`/`resourceId` and `resultStorageKey`/`storageKey` are intentionally distinguished: backend persisted resources use both IDs and storage keys; frontend node state stores both for immediate use and API calls.
- `minSegmentSeconds`/`maxSegmentSeconds` map to backend `MinDurationMs`/`MaxDurationMs` only at the adapter boundary.
