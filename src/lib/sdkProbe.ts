// Demo only. ?demo&sdkProbe=1 loads the calls SDK with a fake token and writes the result into document.title.
// It checks that the SDK starts under the production CSP. A test serves the build with that CSP as a header.
import { isTauri } from "./api";

export async function runSdkProbe(): Promise<void> {
  if (isTauri) return;
  const violations: string[] = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    violations.push(e.violatedDirective + " blocked " + (e.blockedURI || "inline").slice(0, 80));
  });
  let result = "ok";
  try {
    const sdk = await import("virtual:rustyex-sdk");
    const webex = await Promise.race([
      sdk.ensureWebex("probe-token-not-real"),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout after 8 s")), 8000)),
    ]);
    result = "ok meetings=" + typeof webex?.meetings + " ready=" + !!webex?.ready;
  } catch (e) {
    result = "error " + (e instanceof Error ? e.name + ": " + e.message : String(e)).slice(0, 200);
  }
  const text = "sdkProbe " + JSON.stringify({ result, violations: [...new Set(violations)] });
  document.documentElement.dataset.sdkProbe = text;
  document.title = text;
}
