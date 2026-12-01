import crypto from "node:crypto";
import { env } from "@/lib/env";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const KEY_LENGTH_BYTES = 32;

function resolveEncryptionKey(secretHex: string = env.ENCRYPTION_SECRET): Buffer {
  if (!/^[0-9a-fA-F]{64}$/.test(secretHex)) {
    throw new Error(
      "ENCRYPTION_SECRET phải là chuỗi hex đúng 64 ký tự (32 bytes)."
    );
  }
  const key = Buffer.from(secretHex, "hex");
  if (key.length !== KEY_LENGTH_BYTES) {
    throw new Error("Khóa mã hóa AES-256-GCM phải có đúng 32 bytes.");
  }
  return key;
}

/**
 * Mã hóa chuỗi bí mật bằng AES-256-GCM với IV ngẫu nhiên 12 bytes và authTag 16 bytes.
 * Định dạng trả về: `<ivHex>:<authTagHex>:<cipherTextHex>`.
 */
export function encryptSecret(
  plaintext: string,
  secretHex: string = env.ENCRYPTION_SECRET
): string {
  const key = resolveEncryptionKey(secretHex);
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Giải mã chuỗi bí mật đã mã hóa bởi `encryptSecret`.
 */
export function decryptSecret(
  payload: string,
  secretHex: string = env.ENCRYPTION_SECRET
): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Định dạng dữ liệu mã hóa không hợp lệ.");
  }

  const [ivHex, authTagHex, cipherHex] = parts;
  if (
    !/^[0-9a-fA-F]{24}$/.test(ivHex) ||
    !/^[0-9a-fA-F]{32}$/.test(authTagHex) ||
    (cipherHex.length > 0 && !/^[0-9a-fA-F]+$/.test(cipherHex)) ||
    cipherHex.length % 2 !== 0
  ) {
    throw new Error("Thành phần IV, AuthTag hoặc Ciphertext không hợp lệ.");
  }

  const key = resolveEncryptionKey(secretHex);
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const ciphertext = Buffer.from(cipherHex, "hex");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Ẩn khóa API, chỉ giữ lại 4 ký tự cuối theo định dạng `****abcd`.
 */
export function maskApiKey(key: string | null | undefined): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 4) {
    return "****";
  }
  return `****${trimmed.slice(-4)}`;
}

/**
 * Tạo mã băm SHA-256 dạng hex chữ thường cho token.
 */
export function hashTokenSha256(token: string): string {
  return crypto.createHash("sha256").update(token, "utf8").digest("hex");
}

/**
 * Đối chiếu token thô với mã băm SHA-256 kỳ vọng bằng `crypto.timingSafeEqual`.
 */
export function verifyTokenTimingSafe(
  candidateToken: string,
  expectedHashHex: string
): boolean {
  if (!candidateToken || !/^[0-9a-fA-F]{64}$/.test(expectedHashHex)) {
    return false;
  }

  const candidateDigest = crypto
    .createHash("sha256")
    .update(candidateToken, "utf8")
    .digest();
  const expectedDigest = Buffer.from(expectedHashHex, "hex");

  if (candidateDigest.length !== expectedDigest.length) {
    return false;
  }

  return crypto.timingSafeEqual(candidateDigest, expectedDigest);
}
