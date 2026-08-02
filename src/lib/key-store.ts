/**
 * Server-only secure key store for the three AI capabilities:
 *   - image  : product-image / spokesperson-frame generation
 *   - video  : optional external lip-sync / talking-head provider
 *   - tts    : text-to-speech voiceover
 *
 * SECURITY MODEL
 * --------------
 * Keys live ONLY on the server. Two layers:
 *   1. Environment variables (read-only, provided by the host / Lovable).
 *   2. A gitignored JSON file the user can write from the Settings UI, for hosts
 *      whose env vars are not runtime-writable. It is stored under the OS-restricted
 *      data dir and is never sent to the browser.
 *
 * The browser only ever receives booleans + provider names via `getStatus()`.
 * Raw key material never crosses the wire and is never logged.
 *
 * This module has NO top-level node imports and NO top-level `process` access, so
 * it is inert if it is ever accidentally included in a client bundle — every real
 * side effect happens inside an async function that only runs server-side.
 */

export type KeyTarget = "image" | "video" | "tts";

export type KeyStatus = {
  target: KeyTarget;
  configured: boolean;
  /** "env" when satisfied by an environment variable, "manual" when set via Settings. */
  source: "env" | "manual" | "none";
  provider: string;
  /** Last 4 chars only, for a subtle "•••• 4f2a" confirmation. Never the full key. */
  hint: string | null;
};

export const KEY_TARGETS: KeyTarget[] = ["image", "video", "tts"];

export const DEFAULT_PROVIDERS: Record<KeyTarget, string> = {
  image: "lovable",
  video: "lovable",
  tts: "lovable",
};

/** Env vars checked per target, in priority order. */
const ENV_VARS: Record<KeyTarget, string[]> = {
  image: ["IMAGE_API_KEY", "IMAGE_GENERATION_API_KEY", "LOVABLE_API_KEY"],
  video: ["VIDEO_API_KEY", "VIDEO_GENERATION_API_KEY", "LOVABLE_API_KEY"],
  tts: ["TTS_API_KEY", "TEXT_TO_SPEECH_API_KEY", "LOVABLE_API_KEY"],
};

type StoredKey = { key: string; provider: string };
type StoreFile = Partial<Record<KeyTarget, StoredKey>>;

/** In-process cache so a saved key takes effect immediately without a disk round-trip. */
let memory: StoreFile | null = null;

function env(name: string): string | undefined {
  try {
    // Guarded: `process` is undefined in a browser; this only runs server-side.
    return typeof process !== "undefined" ? process.env?.[name] : undefined;
  } catch {
    return undefined;
  }
}

async function storePath(): Promise<string> {
  const path = await import("node:path");
  const base = env("BRANDMOTION_DATA_DIR") || env("TMPDIR") || ".brandmotion";
  return path.join(base, "api-keys.json");
}

async function readFileStore(): Promise<StoreFile> {
  if (memory) return memory;
  try {
    const fs = await import("node:fs/promises");
    const raw = await fs.readFile(await storePath(), "utf8");
    memory = JSON.parse(raw) as StoreFile;
  } catch {
    memory = {};
  }
  return memory;
}

async function writeFileStore(store: StoreFile): Promise<void> {
  memory = store;
  try {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const file = await storePath();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify(store), { mode: 0o600 });
  } catch {
    // Read-only filesystem (some serverless hosts): keep the key in memory for the
    // life of the server process. It still never reaches the browser.
  }
}

function hintOf(key: string): string | null {
  const trimmed = key.trim();
  return trimmed.length >= 4 ? trimmed.slice(-4) : null;
}

/**
 * Resolve the actual secret for a capability. Manual (Settings) keys win over env.
 * SERVER-ONLY — callers must invoke this exclusively inside server-function handlers.
 */
export async function resolveKey(
  target: KeyTarget,
): Promise<{ key: string; provider: string } | null> {
  const store = await readFileStore();
  const manual = store[target];
  if (manual?.key)
    return { key: manual.key, provider: manual.provider || DEFAULT_PROVIDERS[target] };

  for (const name of ENV_VARS[target]) {
    const value = env(name);
    if (value) return { key: value, provider: DEFAULT_PROVIDERS[target] };
  }
  return null;
}

export async function getStatus(target: KeyTarget): Promise<KeyStatus> {
  const store = await readFileStore();
  const manual = store[target];
  if (manual?.key) {
    return {
      target,
      configured: true,
      source: "manual",
      provider: manual.provider || DEFAULT_PROVIDERS[target],
      hint: hintOf(manual.key),
    };
  }
  for (const name of ENV_VARS[target]) {
    const value = env(name);
    if (value) {
      return {
        target,
        configured: true,
        source: "env",
        provider: DEFAULT_PROVIDERS[target],
        hint: hintOf(value),
      };
    }
  }
  return {
    target,
    configured: false,
    source: "none",
    provider: DEFAULT_PROVIDERS[target],
    hint: null,
  };
}

export async function getAllStatus(): Promise<KeyStatus[]> {
  return Promise.all(KEY_TARGETS.map(getStatus));
}

export async function setKey(target: KeyTarget, key: string, provider?: string): Promise<void> {
  const store = { ...(await readFileStore()) };
  store[target] = { key: key.trim(), provider: (provider || DEFAULT_PROVIDERS[target]).trim() };
  await writeFileStore(store);
}

export async function clearKey(target: KeyTarget): Promise<void> {
  const store = { ...(await readFileStore()) };
  delete store[target];
  await writeFileStore(store);
}
