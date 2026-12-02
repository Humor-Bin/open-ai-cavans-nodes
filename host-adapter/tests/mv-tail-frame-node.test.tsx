import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { CanvasNodeData } from "@/types/canvas";
import { createMVVideoTailFrameState } from "@/extensions/mv-production-tools/contracts";
import { MVVideoTailFrameNode } from "@/extensions/mv-production-tools/tail-frame-node";

const node = {
    id: "mv-tail",
    type: "mv-production-tools/video-tail-frame",
    title: "视频尾帧",
    position: { x: 0, y: 0 },
    width: 360,
    height: 320,
    metadata: {
        mvTailFrame: createMVVideoTailFrameState(),
    },
} satisfies CanvasNodeData;

test("tail frame node renders extraction and downstream binding action", () => {
    const html = renderToStaticMarkup(<MVVideoTailFrameNode node={node} />);
    expect(html).toContain("请连接一个视频节点");
    expect(html).toContain("提取尾帧");
    expect(html).toContain("绑定到下一镜");
    expect(html).toContain("自动提取");
});

test("tail frame node enables automatic extraction by default", () => {
    expect(createMVVideoTailFrameState().autoExtract).toBe(true);
});
