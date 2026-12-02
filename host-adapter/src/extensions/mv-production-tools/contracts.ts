export const MV_PLUGIN_ID = "mv-production-tools";
export const MV_AUDIO_SEGMENTS_NODE_TYPE = "mv-production-tools/audio-segments";
export const MV_VIDEO_TAIL_FRAME_NODE_TYPE = "mv-production-tools/video-tail-frame";
export const MV_VIDEO_MERGE_NODE_TYPE = "mv-production-tools/video-merge";
export const MV_AUDIO_SEGMENTS_TASK_TYPE = "mv_audio_segments";
export const MV_VIDEO_TAIL_FRAME_TASK_TYPE = "mv_video_tail_frame";

export type MVAudioSourceMode = "auto" | "lyrics-file" | "uniform";
export type MVLyricsFormat = "auto" | "lrc" | "srt";
export type MVSplitMode = "lyric" | "balanced";

export type MVAudioSegmentationOptions = {
    sourceMode: MVAudioSourceMode;
    lyricsFormat: MVLyricsFormat;
    language: string;
    minSegmentSeconds: number;
    maxSegmentSeconds: number;
    splitMode: MVSplitMode;
};

export type MVAudioSegment = {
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

export type MVAudioSegmentsState = {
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

export type MVVideoTailFrameState = {
    schemaVersion: 1;
    status: "idle" | "processing" | "completed" | "stale" | "error";
    autoExtract?: boolean;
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

export type MVVideoMergeAudioMode = "segments" | "full-song";

export type MVVideoMergeState = {
    schemaVersion: 1;
    status: "idle" | "processing" | "completed" | "stale" | "error";
    orderedNodeIds: string[];
    audioMode: MVVideoMergeAudioMode;
    sourceFingerprint?: string;
    resultResourceId?: string;
    resultStorageKey?: string;
    durationMs?: number;
    errorMessage?: string;
    updatedAt?: string;
};

export type MVVideoMergeResult = {
    resourceId: string;
    storageKey: string;
    mimeType: string;
    durationMs: number;
    width?: number;
    height?: number;
};

export const DEFAULT_SEGMENT_OPTIONS: MVAudioSegmentationOptions = {
    sourceMode: "auto",
    lyricsFormat: "auto",
    language: "auto",
    minSegmentSeconds: 4,
    maxSegmentSeconds: 8,
    splitMode: "lyric",
};

export function createMVAudioSegmentsState(): MVAudioSegmentsState {
    return { schemaVersion: 1, status: "idle", options: { ...DEFAULT_SEGMENT_OPTIONS }, segments: [] };
}

export function createMVVideoTailFrameState(): MVVideoTailFrameState {
    return { schemaVersion: 1, status: "idle", autoExtract: true };
}

export function createMVVideoMergeState(): MVVideoMergeState {
    return { schemaVersion: 1, status: "idle", orderedNodeIds: [], audioMode: "full-song" };
}

export function mvSourceFingerprint(source: { id?: string; metadata?: { storageKey?: string; content?: string; mimeType?: string; bytes?: number; durationMs?: number } }) {
    const stableSource = source.metadata?.storageKey || source.metadata?.content || "";
    const value = [source.id || "", stableSource, source.metadata?.mimeType || "", source.metadata?.bytes || "", source.metadata?.durationMs || ""].join("|");
    let hash = 2166136261;
    for (let index = 0; index < value.length; index += 1) {
        hash ^= value.charCodeAt(index);
        hash = Math.imul(hash, 16777619);
    }
    return `mv1-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}
