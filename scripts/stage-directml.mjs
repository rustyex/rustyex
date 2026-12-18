// Copies the DLLs of the ONNX Runtime archive for Windows into src-tauri/windows-dlls.
// tauri.windows.conf.json bundles them next to rustyex.exe. ort links ONNX Runtime statically,
// so the archive holds one DLL, DirectML.dll. The exe imports it at start.
// Run it after cargo has built ort-sys once, for example with: cargo check -p rustyex-transcribe
// Then run: node scripts/stage-directml.mjs [target triple]
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DEFAULT_TARGET, distHash, ortCacheDir, pickDlls } from "./ort-dist.mjs";

function ortSysDir(repo) {
  const out = execFileSync("cargo", ["metadata", "--format-version", "1"], { cwd: repo, maxBuffer: 256 * 1024 * 1024 });
  const pkg = JSON.parse(out.toString()).packages.find((p) => p.name === "ort-sys");
  if (!pkg) throw new Error("cargo metadata lists no ort-sys package.");
  return dirname(pkg.manifest_path);
}

function main() {
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const target = process.argv[2] ?? DEFAULT_TARGET;
  const table = readFileSync(join(ortSysDir(repo), "build", "download", "dist.txt"), "utf8");
  const hash = distHash(table, target);
  if (!hash) throw new Error(`ort-sys has no archive for ${target}.`);
  const cache = ortCacheDir(process.platform, process.env, homedir());
  if (!cache) throw new Error("The ort cache folder is unknown. Set ORT_CACHE_DIR.");
  const src = join(cache, "dfbin", target, hash);
  if (!existsSync(src)) {
    throw new Error(`${src} does not exist. Build ort-sys first, for example with cargo check -p rustyex-transcribe. After a cache restore, run cargo clean -p ort-sys first.`);
  }
  const dlls = pickDlls(readdirSync(src));
  if (!dlls.some((n) => n.toLowerCase() === "directml.dll")) throw new Error(`${src} holds no DirectML.dll.`);
  const dest = join(repo, "src-tauri", "windows-dlls");
  mkdirSync(dest, { recursive: true });
  // copyFileSync follows links, so the copy is a real file.
  for (const n of dlls) copyFileSync(join(src, n), join(dest, n));
  console.log(`Copied ${dlls.join(", ")} from ${src} to ${dest}.`);
}

try {
  main();
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
