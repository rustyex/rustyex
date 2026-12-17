// Person segmentation with the MediaPipe selfie segmenter. Everything runs on this machine.
// The Wasm runtime and the model ship with the app. Nothing loads from the network.
import wasmBinaryUrl from "@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url";
import modelUrl from "./selfie_segmenter_landscape.tflite?url";

/** One frame result. Values from 0 to 1. 1 means person. */
export interface PersonMask {
  data: Float32Array;
  width: number;
  height: number;
}

export interface Segmenter {
  /** Segments one frame. The source should be small, for example 256 by 144. */
  segment(source: HTMLCanvasElement): PersonMask | null;
}

let loading: Promise<Segmenter> | null = null;
let lastTs = 0;
/** Number of confidence masks in the last result. For diagnostics. */
export let maskCount = 0;

/** Loads the segmenter once. Tries the GPU first and then the CPU. */
export function loadSegmenter(): Promise<Segmenter> {
  loading ??= create().catch((e) => {
    loading = null;
    void import("@tauri-apps/api/core")
      .then(({ invoke }) => invoke("ui_log", { msg: "background segmenter failed " + String((e as Error)?.message ?? e).slice(0, 300) }))
      .catch(() => {});
    throw e;
  });
  return loading;
}

async function create(): Promise<Segmenter> {
  // The loader comes in as a bundled ES module. MediaPipe would otherwise add a script tag,
  // and the dev server rewrites that script so it fails. An empty loader path makes MediaPipe
  // use the factory that we put on self.
  const [vision, loader] = await Promise.all([
    import("@mediapipe/tasks-vision"),
    import("@mediapipe/tasks-vision/vision_wasm_module_internal.js"),
  ]);
  const fileset = { wasmLoaderPath: "", wasmBinaryPath: wasmBinaryUrl };
  const g = self as unknown as { ModuleFactory?: unknown };
  const options = (delegate: "GPU" | "CPU") => ({
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: "VIDEO" as const,
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
  // MediaPipe clears the factory after each start, so set it before each try.
  const make = (delegate: "GPU" | "CPU") => {
    g.ModuleFactory = loader.default;
    return vision.ImageSegmenter.createFromOptions(fileset, options(delegate));
  };
  let seg;
  try {
    seg = await make("GPU");
  } catch {
    seg = await make("CPU");
  }
  return {
    segment(source) {
      // MediaPipe needs a rising time stamp for each frame.
      const ts = Math.max(performance.now(), lastTs + 1);
      lastTs = ts;
      let out: PersonMask | null = null;
      seg.segmentForVideo(source, ts, (result) => {
        const masks = result.confidenceMasks ?? [];
        maskCount = masks.length;
        // A one channel model gives the person mask. A two channel result puts the person last.
        const mask = masks[masks.length - 1];
        if (!mask) return;
        // The callback frees the mask after it returns, so copy the values.
        out = { data: new Float32Array(mask.getAsFloat32Array()), width: mask.width, height: mask.height };
      });
      return out;
    },
  };
}
