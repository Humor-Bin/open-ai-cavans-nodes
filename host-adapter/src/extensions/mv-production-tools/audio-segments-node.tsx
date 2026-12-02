import { LoaderCircle, Scissors, Square } from "lucide-react";
import { useMemo, useRef, useState } from "react";

import { useCanvasNodeActions } from "@/components/canvas/canvas-node-action-context";
import { getMediaBlob, resolveMediaUrl } from "@/services/file-storage";
import { useUpstreamNodes } from "@/components/canvas/canvas-node-graph-context";
import { uploadResourceFile } from "@/services/api/resources";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

import { encodeAudioSegments, parseLyricsText, planBrowserSegments, readAudioDurationMs, type BrowserSegmentPlan } from "./browser-media";
import { createMVAudioSegmentsState, DEFAULT_SEGMENT_OPTIONS, mvSourceFingerprint, type MVAudioSegment, type MVAudioSegmentationOptions, type MVAudioSegmentsState } from "./contracts";

export function MVAudioSegmentsNode({ node }: { node: CanvasNodeData }) {
    const upstream = useUpstreamNodes(node.id);
    const { updateMetadata, addAudioSegmentNodes } = useCanvasNodeActions();
    const state = node.metadata?.mvAudioSegments || createMVAudioSegmentsState();
    const audio = upstream.find((item) => item.type === CanvasNodeType.Audio);
    const lyrics = upstream.find((item) => item.type === CanvasNodeType.Text && Boolean(item.metadata?.content || item.metadata?.storageKey));
    const fingerprint = audio ? mvSourceFingerprint(audio) : "";
    const stale = Boolean(state.status === "completed" && state.sourceFingerprint !== fingerprint);
    const [notice, setNotice] = useState("");
    const abortRef = useRef<AbortController | null>(null);
    const busy = state.status === "processing";
    const options = state.options || DEFAULT_SEGMENT_OPTIONS;
    const sortedSegments = useMemo(() => [...state.segments].sort((left, right) => left.index - right.index), [state.segments]);

    const setState = (patch: Partial<MVAudioSegmentsState>) => {
        updateMetadata?.(node.id, { mvAudioSegments: { ...state, ...patch, schemaVersion: 1 } });
    };

    const setOption = <Key extends keyof MVAudioSegmentationOptions>(key: Key, value: MVAudioSegmentationOptions[Key]) => {
        setState({ options: { ...options, [key]: value }, status: state.segments.length ? "stale" : "idle" });
    };

    const start = async () => {
        setNotice("");
        if (!audio) {
            setNotice("请先连接歌曲音频");
            return;
        }
        const controller = new AbortController();
        abortRef.current = controller;
        setState({ status: "processing", sourceNodeId: audio.id, lyricsNodeId: lyrics?.id, sourceFingerprint: fingerprint, errorCode: undefined, errorMessage: undefined });
        try {
            const audioBlob = await readAudioSource(audio);
            controller.signal.throwIfAborted();
            const durationMs = await readAudioDurationMs(audioBlob);
            const lyricsText = await readLyricsText(lyrics);
            const plans = planForSource(options.sourceMode, lyricsText, options.lyricsFormat, durationMs, options.minSegmentSeconds, options.maxSegmentSeconds);
            const blobs = await encodeAudioSegments(audioBlob, plans);
            const uploaded: MVAudioSegment[] = [];
            for (let index = 0; index < plans.length; index += 1) {
                controller.signal.throwIfAborted();
                const resource = await uploadResourceFile(blobs[index], "audio", {
                    fileName: `mv-segment-${String(plans[index].index).padStart(3, "0")}.wav`,
                    durationMs: plans[index].endMs - plans[index].startMs,
                    idempotencyKey: `${node.id}:${fingerprint}:${plans[index].index}:${plans[index].startMs}:${plans[index].endMs}`,
                });
                uploaded.push({
                    id: `${resource.id}-${plans[index].index}`,
                    index: plans[index].index,
                    startMs: plans[index].startMs,
                    endMs: plans[index].endMs,
                    durationMs: plans[index].endMs - plans[index].startMs,
                    text: plans[index].text,
                    audioResourceId: resource.id,
                    storageKey: `resource:${resource.id}`,
                    mimeType: resource.mimeType || "audio/wav",
                });
            }
            setState({ status: "completed", segments: uploaded, detectedLanguage: options.language, updatedAt: new Date().toISOString() });
            await addAudioSegmentNodes?.(node, uploaded);
            setNotice(`已生成 ${uploaded.length} 个音频片段`);
        } catch (error) {
            if (controller.signal.aborted) return;
            setState({ status: "error", errorMessage: error instanceof Error ? error.message : "分镜切分失败", updatedAt: new Date().toISOString() });
            setNotice(error instanceof Error ? error.message : "分镜切分失败");
        } finally {
            abortRef.current = null;
        }
    };

    const cancel = async () => {
        abortRef.current?.abort();
        setState({ status: "idle", taskId: undefined });
        setNotice("已取消");
    };

    return (
        <div className="flex h-full w-full flex-col gap-2 overflow-auto p-4 text-xs">
            <div className="flex items-center gap-2 font-medium">
                <Scissors className="size-4" />
                歌词分镜切分
            </div>
            <label className="grid grid-cols-[92px_1fr] items-center gap-2">
                歌词来源
                <select className="rounded border bg-transparent px-2 py-1" value={options.sourceMode} onChange={(event) => setOption("sourceMode", event.target.value as MVAudioSegmentationOptions["sourceMode"])}>
                    <option value="auto">自动</option>
                    <option value="lyrics-file">歌词文件</option>
                    <option value="uniform">按段均分</option>
                </select>
            </label>
            <label className="grid grid-cols-[92px_1fr] items-center gap-2">
                最小秒数
                <input className="rounded border bg-transparent px-2 py-1" type="number" min={2} max={10} value={options.minSegmentSeconds} onChange={(event) => setOption("minSegmentSeconds", Number(event.target.value))} />
            </label>
            <label className="grid grid-cols-[92px_1fr] items-center gap-2">
                最大秒数
                <input className="rounded border bg-transparent px-2 py-1" type="number" min={3} max={15} value={options.maxSegmentSeconds} onChange={(event) => setOption("maxSegmentSeconds", Number(event.target.value))} />
            </label>
            <div className="text-[11px] opacity-70">{audio ? `歌曲：${audio.title}` : "请先连接歌曲音频"}</div>
            <div className="text-[11px] opacity-70">{lyrics ? `歌词：${lyrics.title}` : "未连接歌词文件，将按最大时长均分"}</div>
            {stale ? <div className="text-amber-600">源素材已变化，请重新切分</div> : null}
            {notice ? <div className="text-[11px]">{notice}</div> : null}
            {sortedSegments.length ? (
                <div>
                    {sortedSegments.length} 段 · {formatDuration(sortedSegments[0].startMs)}–{formatDuration(sortedSegments.at(-1)?.endMs || 0)}
                </div>
            ) : null}
            <button
                type="button"
                className="mt-auto inline-flex items-center justify-center gap-2 rounded border px-3 py-2 disabled:opacity-50"
                disabled={!audio || busy || options.minSegmentSeconds >= options.maxSegmentSeconds}
                onClick={() => void start()}
            >
                {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Scissors className="size-4" />}
                {busy ? "正在切分" : "开始切分"}
            </button>
            {busy ? (
                <button type="button" className="inline-flex items-center justify-center gap-2 rounded border px-3 py-1.5" onClick={() => void cancel()}>
                    <Square className="size-3.5" /> 取消
                </button>
            ) : null}
        </div>
    );
}

async function readAudioSource(node: CanvasNodeData) {
    const stored = node.metadata?.storageKey ? await getMediaBlob(node.metadata.storageKey) : undefined;
    if (stored) return stored;
    const url = node.metadata?.content || (node.metadata?.storageKey ? await resolveMediaUrl(node.metadata.storageKey) : "");
    if (!url) throw new Error("歌曲资源不可读取");
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) throw new Error(`歌曲读取失败（${response.status}）`);
    return response.blob();
}

async function readLyricsText(node?: CanvasNodeData) {
    if (!node) return "";
    const content = node.metadata?.content?.trim() || "";
    if (content && !/^(https?:|\/api\/)/.test(content)) return content;
    const blob = node.metadata?.storageKey ? await getMediaBlob(node.metadata.storageKey) : undefined;
    return blob ? blob.text() : "";
}

function planForSource(mode: MVAudioSegmentationOptions["sourceMode"], lyricsText: string, format: MVAudioSegmentationOptions["lyricsFormat"], durationMs: number, min: number, max: number): BrowserSegmentPlan[] {
    if (mode !== "uniform" && lyricsText.trim()) return planBrowserSegments(parseLyricsText(lyricsText, format), durationMs, min, max);
    if (mode === "lyrics-file") throw new Error("已选择歌词文件模式，但没有可读取的歌词正文");
    const step = Math.round(max * 1000);
    const plans: BrowserSegmentPlan[] = [];
    for (let start = 0, index = 1; start < durationMs; start += step, index += 1) {
        plans.push({ index, startMs: start, endMs: Math.min(durationMs, start + step), text: "" });
    }
    return plans;
}

function formatDuration(ms: number) {
    const seconds = Math.max(0, Math.round(ms / 1000));
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
