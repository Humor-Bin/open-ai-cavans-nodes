import { expect, test } from "bun:test";
import { strFromU8, unzipSync } from "fflate";

import { buildOrderedVideoPackage } from "@/extensions/mv-production-tools/video-merge-media";

test("ordered export package keeps numbered clips, full song and manifest order", async () => {
    const archive = await buildOrderedVideoPackage(
        [
            { nodeId: "video-b", title: "第二镜", blob: new Blob(["second"], { type: "video/mp4" }), durationMs: 6000 },
            { nodeId: "video-a", title: "第一镜", blob: new Blob(["first"], { type: "video/mp4" }), durationMs: 5000 },
        ],
        { nodeId: "audio-song", title: "完整歌曲", blob: new Blob(["song"], { type: "audio/wav" }) },
    );
    const files = unzipSync(new Uint8Array(await archive.blob.arrayBuffer()));
    const names = Object.keys(files).sort();
    expect(names).toEqual(["001-第二镜.mp4", "002-第一镜.mp4", "full-song.wav", "素材顺序.json"]);
    expect(strFromU8(files["001-第二镜.mp4"])).toBe("second");
    const manifest = JSON.parse(strFromU8(files["素材顺序.json"])) as typeof archive.manifest;
    expect(manifest.format).toBe("yingce.mv-order-package");
    expect(manifest.clips.map((clip) => clip.nodeId)).toEqual(["video-b", "video-a"]);
    expect(manifest.fullSong?.nodeId).toBe("audio-song");
});
