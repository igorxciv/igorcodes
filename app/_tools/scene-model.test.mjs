import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";

import { loadSceneModel } from "../assets/js/scene-model.mjs";

// A minimal GLB with a single named node, independent of the installed scenes.
function modelFixture() {
  const json = JSON.stringify({
    asset: { version: "2.0" },
    nodes: [{ name: "marker" }],
    scenes: [{ nodes: [0] }],
    scene: 0,
  });
  const length = Math.ceil(json.length / 4) * 4;
  const glb = Buffer.alloc(20 + length, " ");
  glb.write("glTF");
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(length, 12);
  glb.write("JSON", 16);
  glb.write(json, 20);
  return glb;
}

test("raw and gzip scene models produce the same scene graph", async () => {
  const raw = modelFixture();
  for (const bytes of [raw, gzipSync(raw)]) {
    const url = `data:application/octet-stream;base64,${bytes.toString("base64")}`;
    const { scene } = await loadSceneModel(url);
    assert.equal(scene.children[0].name, "marker");
  }
});
