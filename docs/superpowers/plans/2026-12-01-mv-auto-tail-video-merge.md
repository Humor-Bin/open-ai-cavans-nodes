# MV Auto Tail Frame and Video Merge Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add automatic tail-frame extraction, a multi-video merge node, and an ordered local export package to the MV production plugin.

**Architecture:** Continue the production browser-first path: Web Audio, FFmpeg WASM, authenticated resource upload, and derived canvas nodes. No database migration or production Backend replacement is required. Native Jianying draft generation remains out of scope until a generic Backend export API is deployed.

**Tech Stack:** React 19, TypeScript, Bun Test, FFmpeg WASM, fflate, file-saver, existing canvas resource APIs.

**Spec:** `docs/superpowers/specs/2026-11-30-mv-production-tools-plugin-design.md`

## Global Constraints

- Do not run paid or GPU generation during development or acceptance.
- The existing `h3-r2v-audio-cinematic-upscaled-source-audio` workflow must not change.
- H3 `reference_to_video` uses ordinary reference images and never explicit first-frame metadata.
- Browser processing must upload results only through the authenticated resource API.
- Source videos and source audio remain unchanged.
- Video merge preserves visual source order and never silently drops a source.
- Ordered export contains the selected clips, an explicit order manifest, and no invented Jianying draft protocol.
- The independent plugin package remains the source of truth for manifest and documentation.

---

### Task 1: H3 Reference-Mode Frame Binding

**Files:**
- Modify: `web/src/lib/canvas/canvas-project-generation.ts`
- Modify: `web/src/lib/model-selection.ts`
- Modify: `web/src/components/canvas/canvas-node-prompt-panel.tsx`
- Modify: `web/src/pages/canvas/project.tsx`
- Modify: `web/test/canvas-model-policy.test.ts`
- Modify: `web/test/mv-tail-frame-node.test.tsx`

**Interfaces:**
- Produces: `videoFrameReferenceMode(profile, input, storedOperation): "all" | "frames"`.
- Produces: H3 context with `videoStartFrameNodeId=undefined`.
- Produces: tail-frame UI action label `绑定到下一镜`.

- [x] **Step 1: Write a failing regression test for stale frame metadata**

Assert that `buildVideoGenerationMetadata` returns no explicit frame IDs when the resolved operation is `reference_to_video`.

- [x] **Step 2: Run the test and confirm the current “首帧不可用” error**

Run: `bun test test/canvas-model-policy.test.ts -t '参考生视频忽略已失效的独立首帧元数据'`
Expected before the fix: FAIL with `已配置的首帧参考图未连接或不可用`.

- [x] **Step 3: Skip explicit frame validation for reference-to-video**

Resolve the operation before frame validation and only validate frame IDs outside `reference_to_video`.

- [x] **Step 4: Add model-aware frame controls**

Run: `bun test test/canvas-model-policy.test.ts test/mv-tail-frame-node.test.tsx`
Expected: PASS.

- [x] **Step 5: Build and deploy the Web image**

Build `open-ai-canvas-web:mv-tail-frame-r2v-fix-20261201`, replace only the Web container, and verify `/api/health`.

---

### Task 2: Automatic Tail-Frame Extraction

**Files:**
- Modify: `web/src/extensions/mv-production-tools/contracts.ts`
- Modify: `web/src/extensions/mv-production-tools/tail-frame-node.tsx`
- Modify: `web/test/mv-tail-frame-node.test.tsx`
- Modify: `plugin-packages/mv-production-tools/docs/usage.md`

**Interfaces:**
- Produces: `MVVideoTailFrameState.autoExtract: boolean`.
- Produces: automatic extraction after a connected upstream video is successful.
- Keeps: manual `提取尾帧` action.

- [x] **Step 1: Write a failing UI/state test**

Assert the default state enables exact tail extraction and the node renders an `自动提取` checkbox.

- [x] **Step 2: Run the test to verify it fails**

Run: `bun test test/mv-tail-frame-node.test.tsx`
Expected: FAIL because the checkbox/default state does not exist.

- [x] **Step 3: Add persisted auto-extract state and UI**

Default `autoExtract=true`; the checkbox updates node metadata without starting paid generation.

- [x] **Step 4: Implement idempotent automatic scheduling**

When the upstream video fingerprint changes and the video is `success`, invoke the same FFmpeg WASM extraction used by the manual button once. Guard with a source fingerprint so re-renders do not duplicate uploads.

- [x] **Step 5: Verify**

Run: `bun test test/mv-tail-frame-node.test.tsx`
Expected: PASS.

---

### Task 3: Multi-Video Merge Node

**Files:**
- Modify: `web/src/extensions/mv-production-tools/contracts.ts`
- Create: `web/src/extensions/mv-production-tools/video-merge-node.tsx`
- Modify: `web/src/extensions/mv-production-tools/browser-media.ts`
- Modify: `web/src/extensions/mv-production-tools/register.ts`
- Modify: `web/src/components/canvas/canvas-node-action-context.ts`
- Modify: `web/src/pages/canvas/project.tsx`
- Modify: `plugin-packages/mv-production-tools/manifest.json`
- Modify: `plugin-packages/mv-production-tools/README.md`
- Create: `web/test/mv-video-merge-node.test.tsx`
- Modify: `web/test/mv-browser-media.test.ts`

**Interfaces:**
- Produces node ID: `mv-production-tools/video-merge`.
- Produces: `mergeVideoBlobs(videos, options): Promise<Blob>`.
- Consumes: 2–12 video inputs and one optional audio input.
- Consumes: optional full-song audio replaces segment audio in the merged result.
- Produces: one derived video resource and canvas video node.
- State key: `metadata.mvVideoMerge`.

- [x] **Step 1: Write failing planner and UI tests**

Assert source ordering, a maximum of 12 videos, optional full-song audio, and the generated result contract.

- [x] **Step 2: Run tests and confirm missing node/contract failures**

Run: `bun test test/mv-video-merge-node.test.tsx test/mv-browser-media.test.ts`
Expected: FAIL because the merge node and functions do not exist.

- [x] **Step 3: Implement browser FFmpeg merge**

Use stream-copy concat first; when incompatible, retry with H.264/AAC normalization. If a full song is connected, map only the merged video and the full-song audio.

- [x] **Step 4: Persist and create the result node**

Upload the MP4 through the resource API and create one video node with duration and source-order metadata.

- [x] **Step 5: Add order controls**

Let the user move shots up/down; persist `orderedNodeIds` in node metadata and mark results stale when source order changes.

- [x] **Step 6: Verify**

Run: `bun test test/mv-video-merge-node.test.tsx test/mv-browser-media.test.ts`
Expected: PASS.

---

### Task 4: Ordered Local Export Package

**Files:**
- Modify: `web/src/extensions/mv-production-tools/video-merge-node.tsx`
- Modify: `web/src/extensions/mv-production-tools/browser-media.ts`
- Modify: `web/test/mv-browser-media.test.ts`
- Modify: `plugin-packages/mv-production-tools/docs/usage.md`

**Interfaces:**
- Produces: `buildOrderedVideoPackage(videos, audio?)` returning a ZIP Blob.
- Package contents: `001-<safe-title>.mp4`, optional `full-song.<ext>`, `素材顺序.json`.
- The order manifest records source node IDs, titles, file names, duration and MIME type.

- [x] **Step 1: Write a failing ZIP contract test**

Build two tiny fake video blobs and assert the ZIP contains files in stable numbered order and a parseable order manifest.

- [x] **Step 2: Run the test to verify it fails**

Run: `bun test test/mv-browser-media.test.ts -t 'ordered export package'`
Expected: FAIL because the helper does not exist.

- [x] **Step 3: Implement ZIP export**

Use `fflate` with store-mode compression for already-compressed videos. Sanitize filenames and preserve explicit order.

- [x] **Step 4: Verify**

Run: `bun test test/mv-browser-media.test.ts`
Expected: PASS.

---

### Task 5: Documentation, Package, Build, and Production Acceptance

**Files:**
- Modify: `plugin-packages/mv-production-tools/docs/usage.md`
- Modify: `plugin-packages/mv-production-tools/docs/acceptance.md`
- Modify: `plugin-packages/mv-production-tools/manifest.json`
- Regenerate: `plugin-packages/mv-production-tools.yingce-plugin`

**Interfaces:**
- Produces updated operator guidance for auto-tail, merge, full-song audio, and package export.

- [x] **Step 1: Document behaviors and limitations**

State that browser merge prefers stream copy and may fall back to slower re-encoding; native Jianying draft remains deferred.

- [x] **Step 2: Rebuild plugin documentation and package**

Run:

```bash
node plugin-packages/embed-documentation.mjs mv-production-tools
sh plugin-packages/mv-production-tools/scripts/test.sh
```

- [x] **Step 3: Run focused tests, typecheck, lint, and Web build**

Run:

```bash
bun test test/mv-tail-frame-node.test.tsx test/mv-video-merge-node.test.tsx test/mv-browser-media.test.ts test/canvas-model-policy.test.ts
bun run typecheck
bun run lint
docker build -t open-ai-canvas-web:mv-auto-tail-merge-20261201 .
```

- [x] **Step 4: Deploy Web only and verify**

Transfer the image, update only `CANVAS_WEB_IMAGE`, recreate only `web`, and verify `/api/health`, the new bundle, the three MV menu entries, auto-tail checkbox, merge node creation, and no new browser errors.

- [x] **Step 5: Record user acceptance boundary**

No GPU generation is executed. The user performs full merge tests with their real clips.

## Self-Review

- H3 frame compatibility is covered by Task 1.
- Automatic tail extraction is covered by Task 2.
- Multi-video merge and full-song audio are covered by Task 3.
- Ordered export package is covered by Task 4.
- Packaging, deployment, and browser acceptance are covered by Task 5.
- Native Jianying draft export is explicitly deferred because it requires a generic Backend API.
