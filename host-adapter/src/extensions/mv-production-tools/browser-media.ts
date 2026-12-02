import { FFmpeg } from "@ffmpeg/ffmpeg";
import { fetchFile } from "@ffmpeg/util";

import { runFFmpegTask } from "@/lib/canvas/canvas-video-merge";

export type BrowserTimedLyric = { startMs: number; endMs: number; text: string };
export type BrowserSegmentPlan = { index: number; startMs: number; endMs: number; text: string };

export function parseLyricsText(raw: string, format: "auto" | "lrc" | "srt") {
    const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    const selected = format === "auto" ? (text.includes("-->") ? "srt" : "lrc") : format;
    const lyrics = selected === "srt" ? parseSRT(text) : parseLRC(text);
    if (!lyrics.length) throw new Error("歌词文件中没有有效的时间戳");
    return normalizeLyrics(lyrics);
}

export function planBrowserSegments(lyrics: BrowserTimedLyric[], durationMs: number, minSeconds = 4, maxSeconds = 8): BrowserSegmentPlan[] {
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("无法读取歌曲时长");
    if (!lyrics.length) throw new Error("歌词时间轴为空");
    const minMs = Math.max(1, Math.round(minSeconds * 1000));
    const maxMs = Math.max(minMs + 1, Math.round(maxSeconds * 1000));
    const normalized = normalizeLyrics(lyrics, durationMs);
    const raw: Array<{ startMs: number; endMs: number }> = [];
    let cursor = 0;
    for (const lyric of normalized) {
        if (lyric.startMs > cursor) raw.push(...splitRange(cursor, lyric.startMs, maxMs));
        raw.push(...splitRange(Math.max(cursor, lyric.startMs), Math.min(durationMs, lyric.endMs), maxMs));
        cursor = Math.max(cursor, lyric.endMs);
    }
    if (cursor < durationMs) raw.push(...splitRange(cursor, durationMs, maxMs));
    const merged = mergeShortRanges(raw, minMs, maxMs);
    return merged.map((range, index) => ({
        index: index + 1,
        startMs: range.startMs,
        endMs: range.endMs,
        text: normalized
            .filter((lyric) => lyric.startMs < range.endMs && lyric.endMs > range.startMs)
            .map((lyric) => lyric.text)
            .join("\n"),
    }));
}

export async function encodeAudioSegments(blob: Blob, segments: BrowserSegmentPlan[]) {
    const context = new AudioContext();
    try {
        const buffer = await context.decodeAudioData(await blob.arrayBuffer());
        return segments.map((segment) => encodeWav(buffer, segment.startMs, segment.endMs));
    } finally {
        await context.close();
    }
}

export async function readAudioDurationMs(blob: Blob) {
    const context = new AudioContext();
    try {
        const buffer = await context.decodeAudioData(await blob.arrayBuffer());
        return Math.round(buffer.duration * 1000);
    } finally {
        await context.close();
    }
}

export async function extractTailFrameBlob(blob: Blob) {
    return runFFmpegTask(async (ffmpeg) => {
        const extension = blob.type.includes("webm") ? "webm" : blob.type.includes("quicktime") ? "mov" : "mp4";
        const inputName = `tail-input.${extension}`;
        const frames: string[] = [];
        try {
            await ffmpeg.writeFile(inputName, await fetchFile(blob));
            const exitCode = await ffmpeg.exec(["-y", "-v", "error", "-sseof", "-2", "-i", inputName, "-an", "-vsync", "0", "tail_%06d.png"]);
            if (exitCode !== 0) throw new Error("视频尾帧解码失败，请确认视频格式");
            const files = await listFFmpegFiles(ffmpeg, "/");
            for (const file of files) {
                if (/^tail_\d+\.png$/.test(file)) frames.push(file);
            }
            frames.sort();
            const selected = frames.at(-1);
            if (!selected) throw new Error("视频尾帧窗口没有可解码画面");
            const data = await ffmpeg.readFile(selected);
            return new Blob([data as BlobPart], { type: "image/png" });
        } finally {
            await Promise.all([inputName, ...frames].map((name) => ffmpeg.deleteFile(name).catch(() => undefined)));
        }
    });
}

async function listFFmpegFiles(ffmpeg: FFmpeg, path: string) {
    const entries = await ffmpeg.listDir(path);
    return entries.filter((entry) => !entry.isDir).map((entry) => entry.name);
}

function parseLRC(text: string) {
    const result: BrowserTimedLyric[] = [];
    for (const line of text.split("\n")) {
        const tags = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
        if (!tags.length) continue;
        const content = line.replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, "").trim();
        if (!content) continue;
        for (const tag of tags) {
            const fraction = tag[3] ? Number(tag[3].padEnd(3, "0").slice(0, 3)) : 0;
            result.push({ startMs: Number(tag[1]) * 60_000 + Number(tag[2]) * 1000 + fraction, endMs: 0, text: content });
        }
    }
    return result.sort((left, right) => left.startMs - right.startMs);
}

function parseSRT(text: string) {
    const result: BrowserTimedLyric[] = [];
    const blocks = text.split(/\n{2,}/);
    for (const block of blocks) {
        const lines = block.split("\n").filter(Boolean);
        const rangeIndex = lines.findIndex((line) => line.includes("-->"));
        if (rangeIndex < 0) continue;
        const match = lines[rangeIndex].match(/(\d{1,3}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{1,3}):(\d{2}):(\d{2}),(\d{3})/);
        if (!match) throw new Error("SRT 时间格式无效");
        result.push({
            startMs: srtMs(match[1], match[2], match[3], match[4]),
            endMs: srtMs(match[5], match[6], match[7], match[8]),
            text: lines.slice(rangeIndex + 1).join("\n").trim(),
        });
    }
    return result.sort((left, right) => left.startMs - right.startMs);
}

function normalizeLyrics(lyrics: BrowserTimedLyric[], durationMs?: number) {
    const sorted = [...lyrics].sort((left, right) => left.startMs - right.startMs).map((lyric) => ({ ...lyric, text: lyric.text.trim() }));
    for (let index = 0; index < sorted.length; index += 1) {
        if (!sorted[index].text) throw new Error("歌词正文不能为空");
        if (sorted[index].endMs <= sorted[index].startMs) sorted[index].endMs = sorted[index + 1]?.startMs || durationMs || sorted[index].startMs + 1000;
        if (durationMs) sorted[index].endMs = Math.min(durationMs, sorted[index].endMs);
        if (sorted[index].endMs <= sorted[index].startMs) throw new Error("歌词时间范围无效");
        if (index > 0 && sorted[index].startMs < sorted[index - 1].endMs) throw new Error("歌词时间不能重叠");
    }
    return sorted;
}

function splitRange(startMs: number, endMs: number, maxMs: number) {
    if (endMs <= startMs) return [];
    const count = Math.ceil((endMs - startMs) / maxMs);
    return Array.from({ length: count }, (_, index) => ({
        startMs: Math.round(startMs + ((endMs - startMs) * index) / count),
        endMs: Math.round(startMs + ((endMs - startMs) * (index + 1)) / count),
    }));
}

function mergeShortRanges(ranges: Array<{ startMs: number; endMs: number }>, minMs: number, maxMs: number) {
    const result: Array<{ startMs: number; endMs: number }> = [];
    for (const range of ranges) {
        const previous = result.at(-1);
        if (previous && (previous.endMs - previous.startMs < minMs || range.endMs - range.startMs < minMs) && range.endMs - previous.startMs <= maxMs) {
            previous.endMs = range.endMs;
        } else {
            result.push({ ...range });
        }
    }
    return result;
}

function srtMs(hours: string, minutes: string, seconds: string, millis: string) {
    return Number(hours) * 3_600_000 + Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(millis);
}

function encodeWav(buffer: AudioBuffer, startMs: number, endMs: number) {
    const startFrame = Math.max(0, Math.min(buffer.length, Math.round((startMs / 1000) * buffer.sampleRate)));
    const endFrame = Math.max(startFrame, Math.min(buffer.length, Math.round((endMs / 1000) * buffer.sampleRate)));
    const channels = Math.min(2, buffer.numberOfChannels);
    const frameCount = endFrame - startFrame;
    const bytesPerSample = 2;
    const dataSize = frameCount * channels * bytesPerSample;
    const wav = new ArrayBuffer(44 + dataSize);
    const view = new DataView(wav);
    writeAscii(view, 0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeAscii(view, 8, "WAVE");
    writeAscii(view, 12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, buffer.sampleRate, true);
    view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
    view.setUint16(32, channels * bytesPerSample, true);
    view.setUint16(34, 16, true);
    writeAscii(view, 36, "data");
    view.setUint32(40, dataSize, true);
    let offset = 44;
    const channelData = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
    for (let frame = startFrame; frame < endFrame; frame += 1) {
        for (let channel = 0; channel < channels; channel += 1) {
            const sample = Math.max(-1, Math.min(1, channelData[channel][frame] || 0));
            view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
            offset += 2;
        }
    }
    return new Blob([wav], { type: "audio/wav" });
}

function writeAscii(view: DataView, offset: number, value: string) {
    for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
}
