# MV Production Tools Plugin Design

> Status: Implemented; backend media tasks remain an optional deployment path  
> Date: 2026-11-30  
> Scope: Canvas nodes, media-processing tasks, independent plugin source package, and source-audio-preserving H3 workflow

> Deployment note (2026-12-01): production currently runs both nodes in the
> browser with Web Audio and FFmpeg WASM, then uploads results through the
> existing authenticated resource API. The server-side task implementation is
> retained and tested for a source branch whose migration chain is not older
> than the production schema. It is not enabled in the current production
> backend because deploying that older source would risk a schema downgrade.

## 1. Goal

Provide two reusable canvas nodes and two optional video post-processing channels for a 30–40 second singing MV:

1. Split one song into editable 4–8 second shot audio segments, using LRC/SRT timestamps when available and deterministic balanced splitting otherwise. Whisper recognition remains an optional backend-path enhancement.
2. Extract the exact last frame of a generated video and expose it as an image resource that can be used as another video's `first_frame`.
3. Expose video frame interpolation and video spatial enhancement as processing channels that operate on existing video rather than appearing in the normal generation model selector.
4. Preserve the uploaded song as the final audio source when using `h3-r2v-audio-cinematic-upscaled-source-audio` for generation.

The implementation must support development without paid model generation. Automated verification may use synthetic WAV/video fixtures and a local Whisper stub.

## 2. Non-goals

- This phase does not change the existing H3 model itself.
- This phase does not promise exact phoneme-level lip sync for every language, singing rate, face angle, or song.
- This phase does not add arbitrary third-party backend execution to the general plugin runtime.
- This phase does not perform a full 30–40 second GPU generation during development.
- This phase does not remove existing media-conversion or video-enhancement tooling.
- This phase does not add an in-app multi-track editor.

## 3. Verified Current Constraints

### 3.1 Plugin system

- `yingce.plugin/v1` manifests already support `canvasNodes`, including accepted input kinds and maximum input count.
- Built-in trusted plugin registration already supports declarative canvas nodes.
- The current generic plugin renderer only displays schema fields; it cannot execute a trusted rich node renderer or a media-processing backend.
- The existing media-conversion node demonstrates the required host pattern: a trusted node may access `CanvasNodeActionContext`, upstream nodes, resource storage, and local media processors.

Therefore the new nodes must be a trusted built-in plugin with a host renderer. They must not be advertised as an arbitrary installable sandbox plugin in this phase.

### 3.2 Backend media pipeline

- Backend Docker already installs `ffmpeg` and `ffprobe`.
- A local whisper.cpp client and WAV preprocessing path already exist internally, although the old manual editor route has been retired.
- The task worker already has a precedent for local tasks that bypass model routing and billing.
- Resource creation and task progress/terminal handling already exist and must be reused.

### 3.3 H3 audio behavior

`h3-r2v-audio-cinematic-upscaled` uses source audio as a conditioning input but currently decodes and packages H3-generated audio.

The desired sound-preservation contract is:

```text
source song segment
  -> H3 audio condition for singing/lip performance
  -> generated video frames
  -> discard generated audio
  -> mux the same source song segment
```

This requires a separate Gateway workflow rather than silently changing the existing model behavior.

### 3.4 Post-processing

- `video-frame-interpolation-2x` already exists as a FILM workflow.
- `volcengine-mediakit-enhance-video` already exists as a declarative `kind: processing` provider and can provide spatial enhancement/fps options.
- Processing models must not appear in the ordinary text-to-video/image-to-video model picker.
- Frame interpolation and spatial enhancement remain separate steps because they have independent failures, costs, parameter contracts, and quality risks.

## 4. Architecture

Current production path:

```text
Canvas plugin node
  -> browser Web Audio / FFmpeg WASM
  -> authenticated resource upload
  -> canvas node metadata + derived nodes
```

Optional backend path for a migration-compatible deployment:

```text
Canvas plugin node
  -> host task API
  -> backend extension package
  -> ffmpeg / ffprobe / whisper.cpp
  -> resource storage
  -> canvas node metadata + derived nodes
```

The plugin source package is independently maintainable, but all execution stays under platform authority:

- no plugin-held API keys
- no plugin-defined database models
- no plugin-defined routes
- no arbitrary filesystem access
- every uploaded result still uses the authenticated resource API
- the optional backend path validates current user and resource ownership
- cancellation and cleanup use the existing task lease and resource lifecycle

## 5. Independent Package

Create:

```text
plugin-packages/mv-production-tools/
├── manifest.json
├── README.md
├── docs/
│   ├── development.md
│   ├── usage.md
│   ├── interface.md
│   └── acceptance.md
├── backend/
│   ├── go.mod
│   ├── audio_segments.go
│   ├── lyrics.go
│   ├── tail_frame.go
│   ├── *.go tests
│   └── testdata/
└── scripts/
    └── test.sh
```

The package is the source of truth for the manifest, domain algorithms, tests, and operator documentation. Because Vite/Bun must resolve React from inside the Web package, the trusted host renderer adapter lives in `web/src/extensions/mv-production-tools/`; its tests live in `web/test/`. Host files outside that adapter contain only generic registration and dependency wiring.

The directory is suitable for later extraction into its own Git repository. Until extraction, host Docker builds must copy this directory before frontend/backend builds.

## 6. Node Contracts

### 6.1 Audio Segment Node

Node ID:

```text
mv-production-tools/audio-segments
```

Inputs:

- required: one audio node
- optional: one text node containing LRC or SRT lyrics

Editable options:

```ts
type MVAudioSegmentationOptions = {
  sourceMode: "auto" | "lyrics-file" | "uniform";
  lyricsFormat: "auto" | "lrc" | "srt";
  language: string;
  minSegmentSeconds: number;
  maxSegmentSeconds: number;
  splitMode: "lyric" | "balanced";
};
```

Defaults:

```text
sourceMode=auto
lyricsFormat=auto
language=auto
minSegmentSeconds=4
maxSegmentSeconds=8
splitMode=lyric
```

State:

```ts
type MVAudioSegment = {
  id: string;
  index: number;
  startMs: number;
  endMs: number;
  durationMs: number;
  text: string;
  audioResourceId: string;
  storageKey: string;
  mimeType: string;
};

type MVAudioSegmentsState = {
  schemaVersion: 1;
  status: "idle" | "processing" | "completed" | "stale" | "error";
  sourceNodeId?: string;
  lyricsNodeId?: string;
  sourceFingerprint?: string;
  options: MVAudioSegmentationOptions;
  segments: MVAudioSegment[];
  detectedLanguage?: string;
  errorCode?: string;
  errorMessage?: string;
  taskId?: string;
  updatedAt?: string;
};
```

Source precedence:

1. Valid connected LRC/SRT file.
2. “按段均分” when no usable lyrics are connected.
3. In the optional backend path, Whisper transcription when configured.
4. Explicit actionable error; never invent timestamps.

Segmentation rules:

- Parse timestamps into milliseconds.
- Normalize CRLF and BOM.
- Sort entries and reject overlapping timestamps.
- Compute missing LRC end times from the next line start.
- Prefer boundaries in lyric gaps.
- Keep one complete lyric line together when it fits within the maximum duration.
- Split oversized lines at balanced points only when unavoidable.
- Close gaps so all segments exactly partition `[0, sourceDuration)`.
- Enforce 4–8 seconds by default after merging adjacent short phrases.
- Never produce zero-duration, reversed, overlapping, or out-of-range segments.

Output:

- In the current browser path, encode each segment as 16-bit PCM WAV with the
  decoded source sample rate and up to two channels. The optional backend path
  normalizes to 48 kHz stereo for predictable H3 compatibility.
- Create one audio node per segment, to the right of the segmentation node.
- Preserve `startMs`, `endMs`, lyric text, and the source audio ID in segment metadata.
- Keep the full original audio node unchanged for final assembly.

Invalidation:

- Source audio, fingerprint, or lyric input changes mark the result stale.
- Regeneration creates a new segment set and leaves old resources for reference until normal asset cleanup rules apply.

### 6.2 Video Tail Frame Node

Node ID:

```text
mv-production-tools/video-tail-frame
```

Input:

- exactly one video node

State:

```ts
type MVVideoTailFrameState = {
  schemaVersion: 1;
  status: "idle" | "processing" | "completed" | "stale" | "error";
  sourceNodeId?: string;
  sourceFingerprint?: string;
  resultStorageKey?: string;
  resultResourceId?: string;
  width?: number;
  height?: number;
  timestampMs?: number;
  taskId?: string;
  errorCode?: string;
  errorMessage?: string;
  updatedAt?: string;
};
```

Behavior:

- Read the connected video as a current-page Blob. The optional backend path
  may copy it to a private temporary file under its existing resource policy.
- Decode a bounded tail window and select the final decoded frame.
- Encode it as a lossless PNG and upload it to the current user's resource storage.
- Expose the node as an image source through `resourceKind="image"` and `inputKind="image"`.
- Provide a “set as first frame” action when a compatible downstream video node is selected; the action writes `videoStartFrameNodeId` through the host.
- Never mutate the source video or create a new video.

Cancellation:

- Abort browser decoding through the node's `AbortController`; the optional
  backend path terminates ffmpeg through task context.
- Release Blobs/temporary files through their owning lifecycle.
- Do not create an image node or update completion state.

## 7. Optional Backend Task Contracts

These contracts are implemented and tested for a migration-compatible backend build. They are not the current production execution path:

```text
mv_audio_segments
mv_video_tail_frame
```

Audio segment input:

```json
{
  "resourceId": "resource-id",
  "lyricsResourceId": "optional-text-resource-id",
  "sourceMode": "auto",
  "lyricsFormat": "auto",
  "language": "auto",
  "minSegmentSeconds": 4,
  "maxSegmentSeconds": 8,
  "splitMode": "lyric"
}
```

Audio segment result:

```json
{
  "detectedLanguage": "zh",
  "segments": [
    {
      "index": 1,
      "startMs": 0,
      "endMs": 6000,
      "text": "歌词文本",
      "resourceId": "segment-resource-id",
      "storageKey": "resource:segment-resource-id",
      "mimeType": "audio/wav"
    }
  ]
}
```

Tail-frame input:

```json
{
  "resourceId": "video-resource-id"
}
```

Tail-frame result:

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

## 8. Source-Audio-Preserving H3 Workflow

Add a new Gateway workflow in the local ComfyUI repository:

```text
h3-r2v-audio-cinematic-upscaled-source-audio
```

It is derived from the existing `h3-r2v-audio-cinematic-upscaled` graph.

Differences:

- Keep source audio connected to `ref_audios.ref_audio_0`.
- Keep cinematic LoRA, ManualSigmas, and H3 latent 2x unchanged.
- Do not connect H3 decoded audio to the final video output.
- Mux the same source audio segment into the final video.
- Expose source audio duration as the authoritative duration.

The existing workflow remains unchanged and selectable for generated-audio use cases.

Final MV assembly must always use the untouched full-song resource, not concatenated generated or per-segment audio.

## 9. Video Post-processing Channels

The UI exposes two independent processing operations:

### 9.1 Frame interpolation

Model:

```text
video-frame-interpolation-2x
```

Contract:

- one source video
- no images or audio inputs
- preserve source audio
- output fps = source fps × 2
- output resolution unchanged

### 9.2 Spatial enhancement

Model:

```text
volcengine-mediakit-enhance-video
```

Contract:

- one source video
- target resolution and optional user-selected fps
- output audio preserved
- appears only in video processing tools

A local SeedVR2 workflow is a later optional candidate. It is not required for this phase because the existing MediaKit channel provides the supported spatial-enhancement path without introducing an unverified model/node dependency.

## 10. Error Handling

| Condition | User-visible result |
|---|---|
| No audio input | “请先连接歌曲音频” |
| Unsupported audio type | “仅支持可解码的音频文件” |
| Invalid LRC/SRT | Show line number and expected timestamp format |
| No valid lyrics and Whisper unavailable | Explain Whisper configuration requirement |
| Lyrics extend beyond audio duration | Clamp with warning and list affected lines |
| Segment count exceeds limit | Request larger max duration or a narrower source range |
| ffmpeg/ffprobe unavailable | Explicit local processing dependency error |
| Tail frame cannot decode | Preserve source node, expose codec/container failure |
| Task cancelled | No output node is created; source remains untouched |
| Storage write fails | Task fails; no completion metadata is written |

## 11. Security and Data Ownership

- Every task validates the current user owns the source resource.
- Temporary files are created with private permissions and deleted on all paths.
- No original media content is placed in task logs or error responses.
- No URL or storage key is accepted from an untrusted node without resource ownership validation.
- The plugin does not access API keys.
- Existing task quota, storage quota, draining, and rate-limit policies remain authoritative.

## 12. Test Strategy

### Unit tests

- LRC parsing, SRT parsing, invalid timestamp, BOM, CRLF, overlap.
- Segment merge/split boundaries.
- Exact partition from 0 to audio duration.
- Segment count and 4–8 second limits.
- Tail-frame final-frame selection against a synthetic 10-frame video.
- Cancellation cleanup.

### Contract tests

- Manifest contains exactly two canvas nodes and correct accepted input kinds.
- Host renderer registration succeeds and duplicate IDs fail.
- Task input/result schemas round-trip.
- Processing models do not enter normal generation selectors.
- New H3 Gateway workflow preserves source audio and Latent 2x.

### Integration tests without model generation

- Run browser-side Web Audio segmentation and FFmpeg WASM tail extraction against synthetic WAV/MP4 fixtures.

- Generate a 12-second sine-wave WAV with ffmpeg.
- Parse fixture SRT/LRC.
- In the optional backend path, run audio segmentation through the backend worker using a stub Whisper server only for the fallback case.
- Verify concatenated segment durations match source duration within 10 ms.
- Generate a 10-frame test MP4.
- Extract the last frame and compare its decoded pixels/hash to the known last fixture frame.
- Build web and backend images.

### User acceptance

- Connect one full song and one reference video.
- Verify one node produces editable segment audio nodes.
- Generate one 5-second H3 segment, then cancel any remaining generation if desired.
- Verify the H3 output video uses original source audio bytes or an exact remuxed copy.
- Verify tail extraction creates an image that can be selected as the next shot's first frame.
- Run interpolation and enhancement on a short fixture, not a full MV, before the full user test.

## 13. Acceptance Criteria

1. Both nodes are visible in the canvas add menu after enabling `mv-production-tools`.
2. Current browser segmentation supports LRC, SRT, and balanced splitting; Whisper fallback is available only in the optional backend path.
3. A 30–40 second song produces no more than 10 valid 4–8 second segments.
4. Segment boundaries cover the complete source duration without gaps or overlap.
5. Every segment is a playable audio resource and creates an audio node.
6. The tail-frame node returns the actual final decoded frame at source resolution.
7. Tail frame can be bound as a compatible video node's first frame without manual re-upload.
8. `h3-r2v-audio-cinematic-upscaled-source-audio` uses source audio for mouth conditioning and final muxing.
9. Existing `h3-r2v-audio-cinematic-upscaled` behavior remains unchanged.
10. FILM interpolation and MediaKit enhancement appear only in video processing tools.
11. Cancel removes incomplete temp state and never publishes partial results.
12. Package contains development, usage, troubleshooting, acceptance, and rollback documentation.

## 14. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Whisper lyric timestamps are rough | Wrong cut points | Prefer LRC/SRT; expose editable boundaries |
| Song has long instrumental sections | Empty lyric segments | Close gaps deterministically; allow `balanced` split |
| H3 changes voice despite source audio reference | User rejects output | Discard generated audio; mux source segment; compare duration/audio fingerprint in acceptance |
| H3 lip sync remains approximate | Mouth mismatch | Keep 4–8 second clips, front-facing closeups, clean vocal reference; use Wan S2V only as optional repair fallback |
| Tail extraction chooses a post-roll/black frame | Wrong first frame | Decode a tail window and choose the final real frame; test with known fixture |
| Per-segment audio introduces cumulative drift | Final song desync | Generate from partitioned audio, but final assembly always binds full original song |
| Interpolation amplifies artifacts | Unnatural motion | Keep optional and off by default; process after final assembly |
| Upscaling changes identity or audio | Quality regression | Use processing provider only; preserve audio; compare only short fixture first |
| Independent package drifts from host | Build failures | Thin explicit host imports plus contract tests and package checksum/version |

## 15. Versioning and Git

- Start plugin at `0.1.0`.
- Node IDs and task type strings are stable API.
- Bump minor version for compatible fields; major for breaking schema changes.
- `schemaVersion: 1` is stored in node metadata.
- Commit messages follow repository convention.
- The extension directory can later become its own repository without moving frontend/backend business logic.
