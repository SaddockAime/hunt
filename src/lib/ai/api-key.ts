import "server-only";

import { aiApiKey, applySecretChange, decryptSecret, encryptSecret, SecretUnreadable, secretState, SINGLE_USER_API_KEY, type SecretChange, type SecretState } from "@/lib/secrets";

import { API_KEY_UNREADABLE } from "./provider-options";

// Hosted-provider API keys are stored encrypted (SET-1, PRD §11), with the
// helpers in src/lib/secrets.ts under the AI key's own derived key.

export { API_KEY_UNREADABLE };

/** Thrown when a stored key can't be decrypted. Its message never contains key material. */
export class ApiKeyUnreadable extends Error {
  override name = "ApiKeyUnreadable";
  constructor() {
    super(API_KEY_UNREADABLE);
  }
}

export function encryptApiKey(userId: string, apiKey: string, secret?: string): string {
  return encryptSecret(aiApiKey(userId), apiKey, secret);
}

/** The kind `stored` was encrypted as: the user's own, or, for the owner of a copy from before accounts, the old one. */
function kindOf(userId: string, stored: string, secret?: string) {
  const own = aiApiKey(userId);
  return userId === "owner" && secretState(own, stored, secret) === "unreadable" ? SINGLE_USER_API_KEY : own;
}

export function decryptApiKey(userId: string, stored: string, secret?: string): string {
  try {
    return decryptSecret(kindOf(userId, stored, secret), stored, secret);
  } catch (error) {
    if (error instanceof SecretUnreadable) throw new ApiKeyUnreadable();
    throw error;
  }
}

/** What the settings screen may know about the saved key: never the key itself. */
export type ApiKeyState = SecretState;

export function apiKeyState(userId: string, stored: string | null, secret?: string): ApiKeyState {
  return stored ? secretState(kindOf(userId, stored, secret), stored, secret) : "none";
}

/** How a settings save changes the key (see SecretChange). */
export type ApiKeyChange = SecretChange;

/** The new value of `Settings.apiKeyEnc` after `change`. */
export function applyApiKeyChange(userId: string, stored: string | null, change: ApiKeyChange, secret?: string): string | null {
  return applySecretChange(aiApiKey(userId), stored, change, secret);
}
