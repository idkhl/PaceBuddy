import { describe, expect, it } from "vitest";
import { createSecretCipher } from "./crypto.ts";

describe("createSecretCipher", () => {
  it("encrypts and decrypts values with AES-256-GCM when a secret is provided", () => {
    const cipher = createSecretCipher("super-secret-key-for-tests");
    expect(cipher.enabled).toBe(true);

    const encrypted1 = cipher.encrypt("strava-access-token");
    const encrypted2 = cipher.encrypt("strava-access-token");

    expect(encrypted1).toMatch(/^enc:v1:/);
    expect(encrypted1).not.toContain("strava-access-token");
    // Fresh random IV each time
    expect(encrypted1).not.toBe(encrypted2);

    expect(cipher.decrypt(encrypted1)).toBe("strava-access-token");
    expect(cipher.decrypt(encrypted2)).toBe("strava-access-token");
  });

  it("fails closed (returns null) when decrypting with a wrong key, tampered payload, or truncated GCM tag", () => {
    const c1 = createSecretCipher("key-one");
    const c2 = createSecretCipher("key-two");
    const encrypted = c1.encrypt("my-refresh-token");

    expect(c2.decrypt(encrypted)).toBeNull();
    expect(c1.decrypt(`${encrypted}tampered`)).toBeNull();

    // Truncate the 16-byte GCM auth tag down to 4 bytes (must be rejected)
    const [ivB64, tagB64, dataB64] = encrypted.slice("enc:v1:".length).split(".");
    const shortTagB64 = Buffer.from(tagB64, "base64url").subarray(0, 4).toString("base64url");
    expect(c1.decrypt(`enc:v1:${ivB64}.${shortTagB64}.${dataB64}`)).toBeNull();
  });

  it("still reads legacy plaintext tokens when encryption is enabled later", () => {
    const cipher = createSecretCipher("new-secret");
    expect(cipher.decrypt("legacy-plaintext-token")).toBe("legacy-plaintext-token");
  });

  it("passes through plaintext when disabled and refuses undecryptable enc:v1: payloads", () => {
    const disabled = createSecretCipher(undefined);
    const enabled = createSecretCipher("some-key");

    expect(disabled.enabled).toBe(false);
    expect(disabled.encrypt("raw-token")).toBe("raw-token");
    expect(disabled.decrypt("raw-token")).toBe("raw-token");
    expect(disabled.decrypt(enabled.encrypt("raw-token"))).toBeNull();
  });
});
