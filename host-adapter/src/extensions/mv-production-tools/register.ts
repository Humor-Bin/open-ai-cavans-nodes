import type { PluginManifest } from "@/lib/plugins/plugin-types";
import { registerPlugin, registerPluginCanvasNodeRenderer } from "@/lib/plugins/plugin-registry";

import manifestJson from "../../../../plugin-packages/mv-production-tools/manifest.json";
import { MVAudioSegmentsNode } from "./audio-segments-node";
import { MV_AUDIO_SEGMENTS_NODE_TYPE, MV_PLUGIN_ID, MV_VIDEO_MERGE_NODE_TYPE, MV_VIDEO_TAIL_FRAME_NODE_TYPE } from "./contracts";
import { MVVideoTailFrameNode } from "./tail-frame-node";
import { MVVideoMergeNode } from "./video-merge-node";

const manifest = manifestJson as PluginManifest;

registerPlugin({ manifest });
registerPluginCanvasNodeRenderer(MV_PLUGIN_ID, MV_AUDIO_SEGMENTS_NODE_TYPE, MVAudioSegmentsNode);
registerPluginCanvasNodeRenderer(MV_PLUGIN_ID, MV_VIDEO_TAIL_FRAME_NODE_TYPE, MVVideoTailFrameNode);
registerPluginCanvasNodeRenderer(MV_PLUGIN_ID, MV_VIDEO_MERGE_NODE_TYPE, MVVideoMergeNode);
