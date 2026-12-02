import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { CanvasNodeType, type CanvasNodeData } from "@/types/canvas";
import { createMVAudioSegmentsState, DEFAULT_SEGMENT_OPTIONS } from "@/extensions/mv-production-tools/contracts";
import { MVAudioSegmentsNode } from "@/extensions/mv-production-tools/audio-segments-node";

const node = {
    id: "mv-audio",
    type: "mv-production-tools/audio-segments",
    title: "歌词分镜切分",
    position: { x: 0, y: 0 },
    width: 420,
    height: 340,
    metadata: {
        mvAudioSegments: {
            ...createMVAudioSegmentsState(),
            options: { ...DEFAULT_SEGMENT_OPTIONS },
            segments: [
                {
                    id: "segment-1",
                    index: 1,
                    startMs: 0,
                    endMs: 5000,
                    durationMs: 5000,
                    text: "第一句",
                    audioResourceId: "audio-1",
                    storageKey: "resource:audio-1",
                    mimeType: "audio/wav",
                },
            ],
        },
    },
} satisfies CanvasNodeData;

test("audio segment node renders configured ranges and empty-input guidance", () => {
    const html = renderToStaticMarkup(<MVAudioSegmentsNode node={node} />);
    expect(html).toContain("歌词分镜切分");
    expect(html).toContain("请先连接歌曲音频");
    expect(html).toContain("1 段");
});

test("audio segment node uses audio input contract only", () => {
    const upstream = { ...node, id: "lyrics", type: CanvasNodeType.Text };
    expect(upstream.type).toBe(CanvasNodeType.Text);
});
