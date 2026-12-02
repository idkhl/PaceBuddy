import crypto from "crypto";

const PREFIX = "enc:v1:";
const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export interface SecretCipher {
  readonly enabled: boolean;
  encrypt: (plaintext: string) => string;
  decrypt: (stored: string) => string | null;
}

/**
 * Creates an AES-256-GCM cipher for encrypting OAuth tokens at rest in SQLite.
 * When no secret is configured (e.g. local dev), values pass through unencrypted
 * while keeping the `enc:v1:` prefix check so enabling encryption later is seamless.
 */
export function createSecretCipher(secret?: string): SecretCipher {
  const trimmed = secret?.trim();
  if (!trimmed) {
    return {
      enabled: false,
      encrypt: (plaintext) => plaintext,
      decrypt: (stored) => (stored.startsWith(PREFIX) ? null : stored),
    };
  }

  const key = crypto.createHash("sha256").update(trimmed).digest();

  return {
    enabled: true,
    encrypt(plaintext: string): string {
      const iv = crypto.randomBytes(IV_BYTES);
      const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
      const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `${PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
    },
    decrypt(stored: string): string | null {
      // Allow reading legacy plaintext values created before SESSION_SECRET was set
      if (!stored.startsWith(PREFIX)) return stored;
      const parts = stored.slice(PREFIX.length).split(".");
      if (parts.length !== 3) return null;
      try {
        const iv = Buffer.from(parts[0], "base64url");
        const tag = Buffer.from(parts[1], "base64url");
        const data = Buffer.from(parts[2], "base64url");
        if (iv.length !== IV_BYTES || tag.length !== AUTH_TAG_BYTES) return null;
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
          authTagLength: AUTH_TAG_BYTES,
        });
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}
