import * as crypto from "node:crypto";
import { PaymentError } from "@shaivik-upi/core";

const AES_GCM = "aes-256-gcm";
const AES_CBC_LEGACY = "aes-256-cbc";
const GCM_IV_LENGTH = 12;
const V2_PREFIX = "v2:";
const HKDF_INFO = Buffer.from("shaivik-upi-sdk:aes-256-gcm:v2", "utf8");

function deriveKeyV2(secret: string): Buffer {
  return Buffer.from(crypto.hkdfSync("sha256", secret, Buffer.alloc(0), HKDF_INFO, 32));
}

function deriveKeyLegacy(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret).digest();
}

function decryptPayload(
  payloadString: string,
  keyBuffer: Buffer,
  allowLegacyCbc: boolean,
): string {
  const parts = payloadString.split(":");

  if (parts.length === 3) {
    const [ivHex, authTagHex, encryptedHex] = parts;
    if (!ivHex || !authTagHex || !encryptedHex) {
      throw new PaymentError("Invalid encrypted payload format.", {
        statusCode: 400,
        code: "INVALID_CIPHERTEXT",
      });
    }
    const decipher = crypto.createDecipheriv(AES_GCM, keyBuffer, Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  }

  if (parts.length === 2) {
    if (!allowLegacyCbc) {
      throw new PaymentError("Legacy AES-CBC decryption is disabled.", {
        statusCode: 400,
        code: "LEGACY_CIPHER_DISABLED",
      });
    }
    const [ivHex, encryptedHex] = parts;
    if (!ivHex || !encryptedHex) {
      throw new PaymentError("Invalid legacy encrypted payload format.", {
        statusCode: 400,
        code: "INVALID_CIPHERTEXT",
      });
    }
    const decipher = crypto.createDecipheriv(
      AES_CBC_LEGACY,
      keyBuffer,
      Buffer.from(ivHex, "hex"),
    );
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  }

  throw new PaymentError("Invalid encrypted payload format.", {
    statusCode: 400,
    code: "INVALID_CIPHERTEXT",
  });
}

export interface AesGcmCipherOptions {
  /** Dedicated encryption secret (minimum 32 characters). */
  primarySecret: string;
  /** Optional previous secret for key rotation decryption. */
  legacySecret?: string;
  /** Disabled by default for security. Set true only to migrate legacy AES-256-CBC data. */
  allowLegacyCbc?: boolean;
}

/**
 * Authenticated AES-256-GCM cipher with HKDF key derivation (v2) and rotation support.
 * Zero dependency on environment variables or private platform config.
 */
export class AesGcmCipher {
  readonly #primaryV2Key: Buffer;
  readonly #primaryLegacyKey: Buffer;
  readonly #legacyV2Key: Buffer | null;
  readonly #legacyV1Key: Buffer | null;
  readonly #allowLegacyCbc: boolean;

  constructor(options: AesGcmCipherOptions) {
    const primary = String(options?.primarySecret ?? "").trim();
    if (primary.length < 32) {
      throw new PaymentError("Encryption secret must be at least 32 characters.", {
        statusCode: 500,
        code: "ENCRYPTION_SECRET_INVALID",
      });
    }
    const legacy = options.legacySecret ? String(options.legacySecret).trim() : null;
    this.#primaryV2Key = deriveKeyV2(primary);
    this.#primaryLegacyKey = deriveKeyLegacy(primary);
    this.#legacyV2Key = legacy && legacy !== primary ? deriveKeyV2(legacy) : null;
    this.#legacyV1Key = legacy && legacy !== primary ? deriveKeyLegacy(legacy) : null;
    this.#allowLegacyCbc = Boolean(options.allowLegacyCbc);
  }

  isV2(value: string): boolean {
    return typeof value === "string" && value.startsWith(V2_PREFIX);
  }

  encrypt(plainText: string): string {
    if (!plainText || typeof plainText !== "string") {
      throw new PaymentError("Plaintext value must be a non-empty string.", {
        statusCode: 400,
        code: "INVALID_PLAINTEXT",
      });
    }
    const iv = crypto.randomBytes(GCM_IV_LENGTH);
    const cipher = crypto.createCipheriv(AES_GCM, this.#primaryV2Key, iv);
    const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return `${V2_PREFIX}${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
  }

  decrypt(cipherText: string): string {
    if (!cipherText || typeof cipherText !== "string") {
      throw new PaymentError("Ciphertext value must be a non-empty string.", {
        statusCode: 400,
        code: "INVALID_CIPHERTEXT",
      });
    }

    if (this.isV2(cipherText)) {
      const core = cipherText.slice(V2_PREFIX.length);
      try {
        return decryptPayload(core, this.#primaryV2Key, false);
      } catch (err) {
        if (this.#legacyV2Key) {
          return decryptPayload(core, this.#legacyV2Key, false);
        }
        throw err;
      }
    }

    try {
      return decryptPayload(cipherText, this.#primaryLegacyKey, this.#allowLegacyCbc);
    } catch (err) {
      if (this.#legacyV1Key) {
        return decryptPayload(cipherText, this.#legacyV1Key, this.#allowLegacyCbc);
      }
      throw err;
    }
  }
}
