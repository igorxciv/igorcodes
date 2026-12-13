import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Development serves the original GLB. Production packs the same bytes
// with gzip. Check the signature in case the host already decoded it.
export async function loadSceneModel(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Unable to load scene geometry (${response.status})`);
  }
  let data = await response.arrayBuffer();
  const header = new Uint8Array(data);
  if (header[0] === 0x1f && header[1] === 0x8b) {
    const stream = new Blob([data])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    data = await new Response(stream).arrayBuffer();
  }
  return new GLTFLoader().parseAsync(data, "");
}
