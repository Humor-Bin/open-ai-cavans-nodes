import { fetchFile } from "@ffmpeg/util";
import { strToU8, zipSync } from "fflate";

import { runFFmpegTask } from "@/lib/canvas/canvas-video-merge";

export type MVVideoMergeInput = {
    nodeId: string;
    title: string;
    blob: Blob;
    durationMs?: number;
    mimeType?: string;
};

export type MVFullSongAudioInput = {
    nodeId: string;
    title: string;
    blob: Blob;
    mimeType?: string;
};

export type MVOrderedVideoPackage = {
    blob: Blob;
    fileName: string;
    manifest: {
        format: "yingce.mv-order-package";
        version: 1;
        clips: Array<{
            order: number;
            nodeId: string;
            title: string;
            fileName: string;
            durationMs?: number;
            mimeType: string;
        }>;
        fullSong?: {
            nodeId: string;
            title: string;
            fileName: string;
            mimeType: string;
        };
    };
};

export async function mergeVideoBlobs(inputs: MVVideoMergeInput[], options: { fullSong?: MVFullSongAudioInput; signal?: AbortSignal } = {}) {
    if (inputs.length < 2) throw new Error("至少需要 2 个视频片段才能合并");
    return runFFmpegTask(
        async (ffmpeg) => {
            const files: string[] = [];
            const inputNames = inputs.map((input, index) => {
                const name = `merge-source-${String(index + 1).padStart(3, "0")}.${mediaExtension(input.mimeType || input.blob.type, input.title, "mp4")}`;
                files.push(name);
                return name;
            });
            const listName = "merge-list.txt";
            const baseName = "merge-video.mp4";
            const outputName = "merge-output.mp4";
            files.push(listName, baseName, outputName);
            let fullSongName = "";
            try {
                for (let index = 0; index < inputs.length; index += 1) {
                    options.signal?.throwIfAborted();
                    await ffmpeg.writeFile(inputNames[index], await fetchFile(inputs[index].blob));
                }
                await ffmpeg.writeFile(listName, strToU8(inputNames.map((name) => `file '${name}'`).join("\n") + "\n"));

                let copied = await ffmpeg.exec(["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listName, "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", "-movflags", "+faststart", baseName]);
                if (copied !== 0) {
                    options.signal?.throwIfAborted();
                    copied = await ffmpeg.exec([
                        "-y",
                        "-v",
                        "error",
                        "-f",
                        "concat",
                        "-safe",
                        "0",
                        "-i",
                        listName,
                        "-map",
                        "0:v:0",
                        "-map",
                        "0:a:0?",
                        "-c:v",
                        "libx264",
                        "-preset",
                        "veryfast",
                        "-crf",
                        "18",
                        "-pix_fmt",
                        "yuv420p",
                        "-c:a",
                        "aac",
                        "-b:a",
                        "192k",
                        "-movflags",
                        "+faststart",
                        baseName,
                    ]);
                }
                if (copied !== 0) throw new Error("视频拼接失败，请检查片段编码与画幅");

                let finalName = baseName;
                if (options.fullSong) {
                    fullSongName = `merge-full-song.${mediaExtension(options.fullSong.mimeType || options.fullSong.blob.type, options.fullSong.title, "wav")}`;
                    files.push(fullSongName);
                    await ffmpeg.writeFile(fullSongName, await fetchFile(options.fullSong.blob));
                    const mixed = await ffmpeg.exec(["-y", "-v", "error", "-i", baseName, "-i", fullSongName, "-map", "0:v:0", "-map", "1:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", outputName]);
                    if (mixed !== 0) throw new Error("完整歌曲替换音轨失败");
                    finalName = outputName;
                }
                const data = await ffmpeg.readFile(finalName);
                return new Blob([data as BlobPart], { type: "video/mp4" });
            } finally {
                await Promise.all(files.map((name) => ffmpeg.deleteFile(name).catch(() => undefined)));
            }
        },
        undefined,
        options.signal,
    );
}

export async function buildOrderedVideoPackage(inputs: MVVideoMergeInput[], fullSong?: MVFullSongAudioInput): Promise<MVOrderedVideoPackage> {
    const materialized = await Promise.all(inputs.map(async (input) => ({ ...input, bytes: new Uint8Array(await input.blob.arrayBuffer()) })));
    const song = fullSong ? { ...fullSong, bytes: new Uint8Array(await fullSong.blob.arrayBuffer()) } : undefined;
    const entries: Record<string, Uint8Array> = {};
    const clips = materialized.map((input, index) => {
        const fileName = `${String(index + 1).padStart(3, "0")}-${safeFileName(input.title, `clip-${index + 1}`, 80)}.${mediaExtension(input.mimeType || input.blob.type, input.title, "mp4")}`;
        entries[fileName] = input.bytes;
        return {
            order: index + 1,
            nodeId: input.nodeId,
            title: input.title,
            fileName,
            durationMs: input.durationMs,
            mimeType: input.mimeType || input.blob.type || "video/mp4",
        };
    });
    let songManifest: MVOrderedVideoPackage["manifest"]["fullSong"];
    if (song) {
        const fileName = `full-song.${mediaExtension(song.mimeType || song.blob.type, song.title, "wav")}`;
        entries[fileName] = song.bytes;
        songManifest = { nodeId: song.nodeId, title: song.title, fileName, mimeType: song.mimeType || song.blob.type || "audio/wav" };
    }
    const manifest = {
        format: "yingce.mv-order-package" as const,
        version: 1 as const,
        clips,
        ...(songManifest ? { fullSong: songManifest } : {}),
    };
    entries["素材顺序.json"] = strToU8(JSON.stringify(manifest, null, 2));
    return {
        blob: new Blob([zipSync(entries, { level: 0 })], { type: "application/zip" }),
        fileName: `mv-clips-${new Date().toISOString().slice(0, 10)}.zip`,
        manifest,
    };
}

function mediaExtension(mimeType: string, fileName: string, fallback: string) {
    const declared = fileName.split(".").pop()?.toLowerCase();
    if (declared && /^(mp4|mov|webm|mkv|wav|mp3|m4a|aac|flac|ogg)$/.test(declared)) return declared;
    if (mimeType.includes("quicktime")) return "mov";
    if (mimeType.includes("webm")) return "webm";
    if (mimeType.includes("wav")) return "wav";
    if (mimeType.includes("mpeg") || mimeType.includes("mp3")) return "mp3";
    if (mimeType.includes("mp4") || mimeType.startsWith("video/") || mimeType.startsWith("audio/")) return fallback;
    return fallback;
}

function safeFileName(value: string, fallback: string, limit: number) {
    const safe = value
        .trim()
        .replace(/[\\/:*?"<>|\x00-\x1f]+/g, "-")
        .replace(/\s+/g, " ")
        .replace(/[. ]+$/g, "")
        .slice(0, limit);
    return safe || fallback;
}
