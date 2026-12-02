import { Image as ImageIcon, LoaderCircle, Scissors } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useCanvasNodeActions } from "@/components/canvas/canvas-node-action-context";
import { useUpstreamNodes } from "@/components/canvas/canvas-node-graph-context";
import { getMediaBlob, resolveMediaUrl } from "@/services/file-storage";
import { resolveImageUrl } from "@/services/image-storage";
import { resourceFileUrl, uploadResourceFile } from "@/services/api/resources";
import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";

import { extractTailFrameBlob } from "./browser-media";
import { createMVVideoTailFrameState, mvSourceFingerprint, type MVVideoTailFrameState } from "./contracts";

export function MVVideoTailFrameNode({ node }: { node: CanvasNodeData }) {
    const upstream = useUpstreamNodes(node.id);
    const { updateMetadata, updateNode, bindTailFrameAsFirstFrame } = useCanvasNodeActions();
    const video = upstream.find((item) => item.type === CanvasNodeType.Video);
    const state = node.metadata?.mvTailFrame || createMVVideoTailFrameState();
    const fingerprint = video ? mvSourceFingerprint(video) : "";
    const stale = Boolean(state.status === "completed" && state.sourceFingerprint !== fingerprint);
    const autoExtract = state.autoExtract !== false;
    const [previewUrl, setPreviewUrl] = useState("");
    const [notice, setNotice] = useState("");
    const autoAttemptRef = useRef("");

    useEffect(() => {
        let active = true;
        setPreviewUrl("");
        if (!state.resultStorageKey)
            return () => {
                active = false;
            };
        void resolveImageUrl(state.resultStorageKey)
            .then((url) => {
                if (active) setPreviewUrl(url);
            })
            .catch(() => {
                if (active) setPreviewUrl("");
            });
        return () => {
            active = false;
        };
    }, [state.resultStorageKey]);

    const setState = (patch: Partial<MVVideoTailFrameState>) => {
        updateMetadata?.(node.id, { mvTailFrame: { ...state, ...patch, schemaVersion: 1 } });
    };

    const extract = async (automatic = false) => {
        setNotice("");
        if (!video) {
            setNotice("请先连接视频");
            return;
        }
        setState({ status: "processing", sourceNodeId: video.id, sourceFingerprint: fingerprint, errorMessage: undefined });
        try {
            const videoBlob = await readVideoSource(video);
            const imageBlob = await extractTailFrameBlob(videoBlob);
            const bitmap = await createImageBitmap(imageBlob);
            const width = bitmap.width;
            const height = bitmap.height;
            const resource = await uploadResourceFile(imageBlob, "image", {
                fileName: `${node.title || "video"}-tail.png`,
                width,
                height,
                idempotencyKey: `${node.id}:${fingerprint}:tail`,
            });
            bitmap.close();
            const completed = {
                resultResourceId: resource.id,
                resultStorageKey: `resource:${resource.id}`,
                width,
                height,
                timestampMs: video.metadata?.durationMs || 0,
            };
            const completedAt = new Date().toISOString();
            if (updateNode) {
                updateNode(node.id, (current) => ({
                    ...current,
                    metadata: {
                        ...current.metadata,
                        content: resourceFileUrl(resource.id),
                        storageKey: completed.resultStorageKey,
                        mimeType: "image/png",
                        naturalWidth: width,
                        naturalHeight: height,
                        status: "success",
                        mvTailFrame: { ...state, ...completed, status: "completed", updatedAt: completedAt, schemaVersion: 1 },
                    },
                }));
            } else {
                setState({ status: "completed", ...completed, updatedAt: completedAt });
            }
            setNotice(automatic ? "已自动提取尾帧" : "尾帧提取完成");
        } catch (error) {
            setState({ status: "error", sourceFingerprint: fingerprint, errorMessage: error instanceof Error ? error.message : "尾帧提取失败" });
            setNotice(error instanceof Error ? error.message : "尾帧提取失败");
        }
    };

    useEffect(() => {
        const sourceReady = Boolean(video?.metadata?.status === "success" && (video.metadata?.storageKey || video.metadata?.content));
        const sourceUnchanged = state.status === "completed" && state.sourceFingerprint === fingerprint;
        if (!autoExtract || !sourceReady || state.status === "processing" || sourceUnchanged || autoAttemptRef.current === fingerprint) return;
        autoAttemptRef.current = fingerprint;
        void extract(true);
        // The fingerprint guard prevents repeated uploads; extract reads the latest connected video and result state.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [autoExtract, fingerprint, state.sourceFingerprint, state.status, video?.metadata?.status]);

    const bind = () => {
        if (!state.resultResourceId || !state.resultStorageKey || !bindTailFrameAsFirstFrame) return;
        const result = bindTailFrameAsFirstFrame(node, { resourceId: state.resultResourceId, storageKey: state.resultStorageKey });
        setNotice(result.message);
    };

    return (
        <div className="flex h-full w-full flex-col gap-2 overflow-auto p-4 text-xs">
            <div className="flex items-center gap-2 font-medium">
                <Scissors className="size-4" />
                视频尾帧
            </div>
            <div className="text-[11px] opacity-70">{video ? `视频：${video.title}` : "请连接一个视频节点"}</div>
            <label className="flex items-center gap-2">
                <input type="checkbox" checked={autoExtract} disabled={state.status === "processing"} onChange={(event) => setState({ autoExtract: event.target.checked })} />
                自动提取
            </label>
            {stale ? <div className="text-amber-600">源视频已变化，请重新提取</div> : null}
            {previewUrl ? (
                <img src={previewUrl} alt="视频尾帧结果" className="max-h-40 w-full rounded object-contain" />
            ) : (
                <div className="grid h-24 place-items-center rounded border opacity-50">
                    <ImageIcon className="size-6" />
                </div>
            )}
            {state.width && state.height ? (
                <div className="text-[11px] opacity-70">
                    {state.width}×{state.height}
                </div>
            ) : null}
            {notice ? <div>{notice}</div> : null}
            <button type="button" className="mt-auto inline-flex items-center justify-center gap-2 rounded border px-3 py-2 disabled:opacity-50" disabled={!video || state.status === "processing"} onClick={() => void extract()}>
                {state.status === "processing" ? <LoaderCircle className="size-4 animate-spin" /> : <Scissors className="size-4" />}
                {state.status === "processing" ? "正在提取" : "提取尾帧"}
            </button>
            <button type="button" className="rounded border px-3 py-2 disabled:opacity-50" disabled={!state.resultResourceId} onClick={bind}>
                绑定到下一镜
            </button>
        </div>
    );
}

async function readVideoSource(node: CanvasNodeData) {
    const stored = node.metadata?.storageKey ? await getMediaBlob(node.metadata.storageKey) : undefined;
    if (stored) return stored;
    const url = node.metadata?.content || (node.metadata?.storageKey ? await resolveMediaUrl(node.metadata.storageKey) : "");
    if (!url) throw new Error("视频资源不可读取");
    const response = await fetch(url, { credentials: "include" });
    if (!response.ok) throw new Error(`视频读取失败（${response.status}）`);
    return response.blob();
}
