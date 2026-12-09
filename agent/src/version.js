import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgPath = path.resolve(__dirname, "../package.json");

let version = "0.0.0";
try {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  if (pkg?.version) version = String(pkg.version);
} catch {
  /* fallback */
}

export const AGENT_VERSION = version;
