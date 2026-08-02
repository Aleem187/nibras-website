import { createServerFn } from "@tanstack/react-start";
import {
  KEY_TARGETS,
  clearKey,
  getAllStatus,
  setKey,
  type KeyStatus,
  type KeyTarget,
} from "./key-store";

function assertTarget(value: string): KeyTarget {
  if ((KEY_TARGETS as string[]).includes(value)) return value as KeyTarget;
  throw new Error("Unknown key target");
}

/** Returns booleans + provider names only — NEVER key material. Safe for the browser. */
export const getKeyStatus = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ keys: KeyStatus[] }> => {
    return { keys: await getAllStatus() };
  },
);

export const saveApiKey = createServerFn({ method: "POST" })
  .inputValidator((input: { target: string; key: string; provider?: string }) => input)
  .handler(async ({ data }): Promise<{ keys: KeyStatus[] }> => {
    const target = assertTarget(data.target);
    const key = (data.key ?? "").trim();
    if (key.length < 8) throw new Error("That API key looks too short to be valid.");
    await setKey(target, key, data.provider);
    return { keys: await getAllStatus() };
  });

export const clearApiKey = createServerFn({ method: "POST" })
  .inputValidator((input: { target: string }) => input)
  .handler(async ({ data }): Promise<{ keys: KeyStatus[] }> => {
    const target = assertTarget(data.target);
    await clearKey(target);
    return { keys: await getAllStatus() };
  });
