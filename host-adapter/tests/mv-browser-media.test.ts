import { expect, test } from "bun:test";

import { parseLyricsText, planBrowserSegments } from "@/extensions/mv-production-tools/browser-media";
import { mvSourceFingerprint } from "@/extensions/mv-production-tools/contracts";

test("parses LRC timestamps into contiguous browser plans", () => {
    const lyrics = parseLyricsText("[00:00.00]第一句\n[00:05.00]第二句\n[00:10.00]第三句", "lrc");
    const plans = planBrowserSegments(lyrics, 15_000, 4, 8);
    expect(plans[0].startMs).toBe(0);
    expect(plans.at(-1)?.endMs).toBe(15_000);
    for (let index = 1; index < plans.length; index += 1) expect(plans[index].startMs).toBe(plans[index - 1].endMs);
});

test("parses SRT and rejects malformed timestamps", () => {
    const lyrics = parseLyricsText("1\n00:00:00,000 --> 00:00:04,000\n第一句\n\n2\n00:00:04,000 --> 00:00:08,000\n第二句", "auto");
    expect(lyrics).toHaveLength(2);
    expect(lyrics[1].startMs).toBe(4000);
    expect(() => parseLyricsText("00:bad --> 00:04", "srt")).toThrow();
});

test("browser plan keeps all output fragments within the configured maximum", () => {
    const lyrics = parseLyricsText("[00:00.00]很长歌词\n[00:20.00]结束", "lrc");
    const plans = planBrowserSegments(lyrics, 24_000, 4, 8);
    expect(plans.every((plan) => plan.endMs - plan.startMs <= 8000)).toBe(true);
    expect(plans.at(-1)?.endMs).toBe(24_000);
});

test("resource fingerprint ignores refreshed signed URLs when storage key is stable", () => {
    const first = mvSourceFingerprint({ id: "video-1", metadata: { storageKey: "resource:video-1", content: "https://example.test/file?signature=first", mimeType: "video/mp4" } });
    const refreshed = mvSourceFingerprint({ id: "video-1", metadata: { storageKey: "resource:video-1", content: "https://example.test/file?signature=second", mimeType: "video/mp4" } });
    expect(refreshed).toBe(first);
});
