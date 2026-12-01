import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  hashTokenSha256,
  maskApiKey,
  verifyTokenTimingSafe,
} from "@/lib/crypto";

const TEST_SECRET =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const OTHER_SECRET =
  "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789";

describe("crypto utilities", () => {
  it("encrypts and decrypts secrets roundtrip using AES-256-GCM", () => {
    const original = JSON.stringify({
      primary: "AIzaSyTestPrimaryKey1234",
      sql: "AIzaSyTestSqlKey5678",
    });

    const encrypted = encryptSecret(original, TEST_SECRET);
    const parts = encrypted.split(":");

    expect(parts).toHaveLength(3);
    expect(parts[0]).toHaveLength(24); // 12-byte IV in hex
    expect(parts[1]).toHaveLength(32); // 16-byte authTag in hex
    expect(encrypted).not.toContain("AIzaSyTestPrimaryKey1234");

    const decrypted = decryptSecret(encrypted, TEST_SECRET);
    expect(decrypted).toBe(original);
  });

  it("produces different ciphertexts for identical plaintexts (random IV)", () => {
    const text = "AIzaSySamePlaintextKey9999";
    const c1 = encryptSecret(text, TEST_SECRET);
    const c2 = encryptSecret(text, TEST_SECRET);

    expect(c1).not.toBe(c2);
    expect(decryptSecret(c1, TEST_SECRET)).toBe(text);
    expect(decryptSecret(c2, TEST_SECRET)).toBe(text);
  });

  it("throws when ciphertext or authTag is tampered or wrong key is used", () => {
    const encrypted = encryptSecret("secret-value", TEST_SECRET);
    const [iv, tag, cipher] = encrypted.split(":");

    const tamperedCipher = `${iv}:${tag}:${cipher.slice(0, -2)}00`;
    expect(() => decryptSecret(tamperedCipher, TEST_SECRET)).toThrow();

    const tamperedTag = `${iv}:${"0".repeat(32)}:${cipher}`;
    expect(() => decryptSecret(tamperedTag, TEST_SECRET)).toThrow();

    expect(() => decryptSecret(encrypted, OTHER_SECRET)).toThrow();
    expect(() => decryptSecret("invalid-format", TEST_SECRET)).toThrow();
  });

  it("masks API keys safely keeping only the last 4 characters", () => {
    expect(maskApiKey("AIzaSyTestKey9xA2")).toBe("****9xA2");
    expect(maskApiKey("  AIzaSyTestKey4mK8  ")).toBe("****4mK8");
    expect(maskApiKey("abcd")).toBe("****");
    expect(maskApiKey("")).toBeNull();
    expect(maskApiKey("   ")).toBeNull();
    expect(maskApiKey(null)).toBeNull();
    expect(maskApiKey(undefined)).toBeNull();
  });

  it("hashes tokens with SHA-256 and verifies timing-safely", () => {
    const token = "kp_test_bearer_token_123456";
    const hash = hashTokenSha256(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyTokenTimingSafe(token, hash)).toBe(true);
    expect(verifyTokenTimingSafe(token, hash.toUpperCase())).toBe(true);
    expect(verifyTokenTimingSafe("kp_wrong_token", hash)).toBe(false);
    expect(verifyTokenTimingSafe("", hash)).toBe(false);
    expect(verifyTokenTimingSafe(token, "not-a-valid-sha256")).toBe(false);
  });
});
