// Entry of the default build. The build maps "virtual:rustyex-sdk" to this file.
// It has no Cisco code. It loads the SDK file that the user installed, when the file exists.
import { configureSdk } from "./sdkCore";
import { loadWebexFromFile } from "./sdkLoader";

configureSdk({ load: () => loadWebexFromFile() });

export * from "./sdkCore";
