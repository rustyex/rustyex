// Vite returns the URL of a bundled file for an import that ends with ?url.
declare module "*?url" {
  const url: string;
  export default url;
}

// The ES module build of the MediaPipe Wasm loader. It has no type declarations.
declare module "@mediapipe/tasks-vision/vision_wasm_module_internal.js" {
  const ModuleFactory: (arg?: unknown) => Promise<unknown>;
  export default ModuleFactory;
}
