import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { MVVideoMergeNode } from "@/extensions/mv-production-tools/video-merge-node";
import type { CanvasNodeData } from "@/types/canvas";

const node = {
    id: "mv-merge",
    type: "mv-production-tools/video-merge",
    title: "MV 成片",
    position: { x: 0, y: 0 },
    width: 420,
    height: 420,
    metadata: {},
} satisfies CanvasNodeData;

test("video merge node renders source ordering and merge actions", () => {
    const html = renderToStaticMarkup(<MVVideoMergeNode node={node} />);
    expect(html).toContain("MV 成片");
    expect(html).toContain("请连接至少 2 个视频片段");
    expect(html).toContain("开始合并");
    expect(html).toContain("导出有序素材包");
});
