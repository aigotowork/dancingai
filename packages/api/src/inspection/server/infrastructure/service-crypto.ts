import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
export interface ServiceCrypto {
  id(): string;
  secret(): string;
  digest(value: string | Uint8Array): string;
  equal(left: string, right: string): boolean;
}
export interface ServiceClock {
  now(): number;
}
export const defaultServiceCrypto: ServiceCrypto = {
  id: () => randomBytes(16).toString("hex"),
  secret: () => randomBytes(32).toString("base64url"),
  digest: (value) => createHash("sha256").update(value).digest("hex"),
  equal: (left, right) => {
    const a = Buffer.from(left);
    const b = Buffer.from(right);
    return a.length === b.length && timingSafeEqual(a, b);
  },
};
export const defaultServiceClock: ServiceClock = { now: () => Date.now() };
