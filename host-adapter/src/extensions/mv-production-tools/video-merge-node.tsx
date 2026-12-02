import { ArrowDown, ArrowUp, Combine, Download, LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { saveAs } from "file-saver";

import { useCanvasNodeActions } from "@/components/canvas/canvas-node-action-context";
import { useUpstreamNodes } from "@/components/canvas/canvas-node-graph-context";
import { getMediaBlob, resolveMediaUrl } from "@/services/file-storage";
import { uploadResourceFile } from "@/services/api/resources";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

import { createMVVideoMergeState, mvSourceFingerprint, type MVVideoMergeState } from "./contracts";
import { buildOrderedVideoPackage, mergeVideoBlobs, type MVFullSongAudioInput, type MVVideoMergeInput } from "./video-merge-media";

export function MVVideoMergeNode({ node }: { node: CanvasNodeData }) {
    const upstream = useUpstreamNodes(node.id);
    const { updateMetadata, addMergedVideoNode } = useCanvasNodeActions();
    const state = node.metadata?.mvVideoMerge || createMVVideoMergeState();
    const videos = upstream.filter((item) => item.type === CanvasNodeType.Video);
    const audio = upstream.find((item) => item.type === CanvasNodeType.Audio);
    const orderedVideos = useMemo(() => {
        const byId = new Map(videos.map((video) => [video.id, video]));
        const ordered = state.orderedNodeIds.map((id) => byId.get(id)).filter((video): video is CanvasNodeData => Boolean(video));
        const seen = new Set(ordered.map((video) => video.id));
        return [...ordered, ...videos.filter((video) => !seen.has(video.id))];
    }, [state.orderedNodeIds, videos]);
    const fingerprint = useMemo(() => [...orderedVideos.map(mvSourceFingerprint), audio ? mvSourceFingerprint(audio) : "", state.audioMode].join("|"), [audio, orderedVideos, state.audioMode]);
    const stale = state.status === "completed" && state.sourceFingerprint !== fingerprint;
    const [resultUrl, setResultUrl] = useState("");
    const [notice, setNotice] = useState("");
    const busy = state.status === "processing";

    useEffect(() => {
        let active = true;
        setResultUrl("");
        if (!state.resultStorageKey) return;
        void resolveMediaUrl(state.resultStorageKey)
            .then((url) => {
                if (active) setResultUrl(url);
            })
            .catch(() => {
                if (active) setResultUrl("");
            });
        return () => {
            active = false;
        };
    }, [state.resultStorageKey]);

    const setState = (patch: Partial<MVVideoMergeState>) => {
        updateMetadata?.(node.id, { mvVideoMerge: { ...state, ...patch, schemaVersion: 1 } });
    };

    const move = (index: number, offset: -1 | 1) => {
        const next = [...orderedVideos];
        const target = index + offset;
        if (target < 0 || target >= next.length) return;
        [next[index], next[target]] = [next[target], next[index]];
        setState({
            orderedNodeIds: next.map((video) => video.id),
            status: state.status === "completed" ? "stale" : state.status,
        });
    };

    const merge = async () => {
        setNotice("");
        if (orderedVideos.length < 2) {
            setNotice("请连接至少 2 个视频片段");
            return;
        }
        if (orderedVideos.length > 12) {
            setNotice("最多合并 12 个视频片段");
            return;
        }
        setState({ status: "processing", orderedNodeIds: orderedVideos.map((video) => video.id), sourceFingerprint: fingerprint, errorMessage: undefined });
        try {
            const inputs = await readVideoInputs(orderedVideos);
            const fullSong = audio && state.audioMode === "full-song" ? await readAudioInput(audio) : undefined;
            const blob = await mergeVideoBlobs(inputs, { fullSong });
            const durationMs = inputs.reduce((total, input) => total + (input.durationMs || 0), 0);
            const first = orderedVideos[0];
            const resource = await uploadResourceFile(blob, "video", {
                fileName: `mv-merged-${new Date().toISOString().replace(/[:.]/g, "-")}.mp4`,
                durationMs,
                width: first.metadata?.naturalWidth,
                height: first.metadata?.naturalHeight,
                idempotencyKey: `${node.id}:${fingerprint}:merge`,
            });
            const completed = {
                resultResourceId: resource.id,
                resultStorageKey: `resource:${resource.id}`,
                durationMs,
            };
            setState({
                status: "completed",
                orderedNodeIds: orderedVideos.map((video) => video.id),
                sourceFingerprint: fingerprint,
                ...completed,
                updatedAt: new Date().toISOString(),
            });
            await addMergedVideoNode?.(node, {
                resourceId: completed.resultResourceId,
                storageKey: completed.resultStorageKey,
                durationMs: completed.durationMs,
                mimeType: resource.mimeType || "video/mp4",
                width: first.metadata?.naturalWidth,
                height: first.metadata?.naturalHeight,
            });
            setNotice(`已合并 ${inputs.length} 个片段`);
        } catch (error) {
            const message = error instanceof Error ? error.message : "视频合并失败";
            setState({ status: "error", errorMessage: message, updatedAt: new Date().toISOString() });
            setNotice(message);
        }
    };

    const exportPackage = async () => {
        setNotice("");
        if (!orderedVideos.length) {
            setNotice("没有可导出的视频片段");
            return;
        }
        try {
            setNotice("正在整理有序素材包…");
            const inputs = await readVideoInputs(orderedVideos);
            const fullSong = audio && state.audioMode === "full-song" ? await readAudioInput(audio) : undefined;
            const archive = await buildOrderedVideoPackage(inputs, fullSong);
            saveAs(archive.blob, archive.fileName);
            setNotice(`已导出 ${archive.manifest.clips.length} 个有序片段`);
        } catch (error) {
            setNotice(error instanceof Error ? error.message : "素材包导出失败");
        }
    };

    return (
        <div className="flex h-full w-full flex-col gap-2 overflow-auto p-4 text-xs">
            <div className="flex items-center gap-2 font-medium">
                <Combine className="size-4" />
                MV 成片
            </div>
            <div className="text-[11px] opacity-70">按下方顺序拼接视频；连接音频后默认用完整歌曲替换各片段音轨。</div>
            <div className="rounded border">
                {orderedVideos.length ? (
                    orderedVideos.map((video, index) => (
                        <div key={video.id} className="flex items-center gap-2 border-b px-2 py-1.5 last:border-b-0">
                            <span className="w-5 shrink-0 opacity-60">{index + 1}</span>
                            <span className="min-w-0 flex-1 truncate" title={video.title}>
                                {video.title || `视频 ${index + 1}`}
                            </span>
                            <span className="shrink-0 opacity-50">{formatDuration(video.metadata?.durationMs)}</span>
                            <button type="button" aria-label={`上移 ${video.title || index + 1}`} className="rounded border p-1 disabled:opacity-30" disabled={index === 0 || busy} onClick={() => move(index, -1)}>
                                <ArrowUp className="size-3" />
                            </button>
                            <button type="button" aria-label={`下移 ${video.title || index + 1}`} className="rounded border p-1 disabled:opacity-30" disabled={index === orderedVideos.length - 1 || busy} onClick={() => move(index, 1)}>
                                <ArrowDown className="size-3" />
                            </button>
                        </div>
                    ))
                ) : (
                    <div className="px-3 py-4 text-center opacity-60">请连接至少 2 个视频片段</div>
                )}
            </div>
            {audio ? (
                <div className="grid grid-cols-[72px_1fr] items-center gap-2">
                    <span>成片音轨</span>
                    <select
                        className="rounded border bg-transparent px-2 py-1"
                        value={state.audioMode}
                        disabled={busy}
                        onChange={(event) => setState({ audioMode: event.target.value as MVVideoMergeState["audioMode"], status: state.status === "completed" ? "stale" : state.status })}
                    >
                        <option value="full-song">完整歌曲：{audio.title}</option>
                        <option value="segments">保留各片段原声</option>
                    </select>
                </div>
            ) : (
                <div className="text-[11px] opacity-65">未连接完整歌曲，将保留各片段原声。</div>
            )}
            {orderedVideos.length > 12 ? <div className="text-red-500">最多合并 12 个视频片段</div> : null}
            {stale ? <div className="text-amber-600">源片段或顺序已变化，请重新合并</div> : null}
            {notice ? <div className="text-[11px]">{notice}</div> : null}
            {resultUrl ? <video src={resultUrl} controls className="max-h-40 w-full rounded bg-black object-contain" /> : null}
            <div className="mt-auto grid grid-cols-2 gap-2">
                <button type="button" className="inline-flex items-center justify-center gap-2 rounded border px-3 py-2 disabled:opacity-50" disabled={orderedVideos.length < 2 || orderedVideos.length > 12 || busy} onClick={() => void merge()}>
                    {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Combine className="size-4" />}
                    {busy ? "正在合并" : "开始合并"}
                </button>
                <button type="button" className="inline-flex items-center justify-center gap-2 rounded border px-3 py-2 disabled:opacity-50" disabled={!orderedVideos.length || busy} onClick={() => void exportPackage()}>
                    <Download className="size-4" />
                    导出有序素材包
                </button>
            </div>
        </div>
    );
}

async function readVideoInputs(nodes: CanvasNodeData[]): Promise<MVVideoMergeInput[]> {
    return Promise.all(
        nodes.map(async (node) => ({
            nodeId: node.id,
            title: node.title || node.id,
            blob: await readMediaSource(node),
            durationMs: node.metadata?.durationMs,
            mimeType: node.metadata?.mimeType,
        })),
    );
}

async function readAudioInput(node: CanvasNodeData): Promise<MVFullSongAudioInput> {
    return {
        nodeId: node.id,
        title: node.title || node.id,
        blob: await readMediaSource(node),
        mimeType: node.metadata?.mimeType,
    };
}

async function readMediaSource(node: CanvasNodeData) {
    const stored = node.metadata?.storageKey ? await getMediaBlob(node.metadata.storageKey) : undefined;
    if (stored) return stored;
    const url = node.metadata?.content || (node.metadata?.storageKey ? await resolveMediaUrl(node.metadata.storageKey) : "");
    if (!url) throw new Error(`无法读取「${node.title || "媒体"}」`);
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) throw new Error(`读取「${node.title || "媒体"}」失败（${response.status}）`);
    return response.blob();
}

function formatDuration(durationMs?: number) {
    if (!durationMs || durationMs <= 0) return "--";
    const seconds = Math.round(durationMs / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
