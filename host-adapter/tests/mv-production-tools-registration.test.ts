import { describe, expect, test } from "bun:test";
import type { CanvasNodeContentProps } from "@/components/canvas/canvas-node-content";
import { getNodeAcceptedInputKinds, getNodeDefinition, getNodeMaxInputCount } from "@/lib/canvas/node-registry";
import { registerPlugin, registerPluginCanvasNodeRenderer, resolvePluginCanvasNodeRenderer } from "@/lib/plugins/plugin-registry";
import "@/extensions/mv-production-tools/register";
import { resolveAddNodeMenuCommands } from "@/lib/canvas/tool-registry";

describe("MV production tools host renderer", () => {
    test("scopes renderer registrations to the owning plugin", () => {
        const Component = (_props: CanvasNodeContentProps) => null;
        registerPluginCanvasNodeRenderer("mv-production-tools", "mv-production-tools/audio-segments", Component);

        expect(resolvePluginCanvasNodeRenderer("mv-production-tools", "mv-production-tools/audio-segments")).toBe(Component);
        expect(resolvePluginCanvasNodeRenderer("other-plugin", "mv-production-tools/audio-segments")).toBeUndefined();
    });

    test("registers all canvas nodes with bounded input contracts", () => {
        const audio = getNodeDefinition("mv-production-tools/audio-segments");
        const tail = getNodeDefinition("mv-production-tools/video-tail-frame");
        const merge = getNodeDefinition("mv-production-tools/video-merge");
        expect(audio?.plugin?.pluginId).toBe("mv-production-tools");
        expect(getNodeAcceptedInputKinds("mv-production-tools/audio-segments")).toEqual(["audio", "text"]);
        expect(getNodeMaxInputCount("mv-production-tools/audio-segments")).toBe(2);
        expect(getNodeAcceptedInputKinds("mv-production-tools/video-tail-frame")).toEqual(["video"]);
        expect(getNodeMaxInputCount("mv-production-tools/video-tail-frame")).toBe(1);
        expect(tail?.plugin?.renderer).toBe("host");
        expect(getNodeAcceptedInputKinds("mv-production-tools/video-merge")).toEqual(["video", "audio"]);
        expect(getNodeMaxInputCount("mv-production-tools/video-merge")).toBe(13);
        expect(merge?.plugin?.renderer).toBe("host");
    });

    test("rejects host renderers from untrusted plugins", () => {
        expect(() =>
            registerPlugin({
                manifest: {
                    apiVersion: "yingce.plugin/v1",
                    id: "untrusted-host-renderer",
                    name: "Untrusted",
                    version: "1.0.0",
                    description: "test",
                    permissions: [],
                    contributes: {
                        canvasNodes: [{ id: "untrusted-host-renderer/node", label: "Node", defaultTitle: "Node", defaultSize: { width: 200, height: 200 }, schema: {}, renderer: "host" }],
                    },
                },
            }),
        ).toThrow("受信任");
    });

    test("exposes MV nodes without requiring a separately enabled plugin package", () => {
        const ids = resolveAddNodeMenuCommands({ workspaceMode: "professional", isProjectLinked: false, enabledPluginIds: new Set<string>(), handlers: {} } as unknown as Parameters<typeof resolveAddNodeMenuCommands>[0]).map((command) => command.id);
        expect(ids.filter((id) => id === "mv-production-tools/audio-segments")).toHaveLength(1);
        expect(ids.filter((id) => id === "mv-production-tools/video-tail-frame")).toHaveLength(1);
        expect(ids.filter((id) => id === "mv-production-tools/video-merge")).toHaveLength(1);
    });
});
