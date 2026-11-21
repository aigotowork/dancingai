/** @aiPurpose Bound original user attachment retention separately from Runtime screenshot sampling. */
import type { ReferenceImageDraft } from "@dancingai/inspection-contracts/values";

export class ReferenceImageStore {
  readonly #issues = new Map<string, readonly ReferenceImageDraft[]>();
  #bytes = 0;
  commit(issueId: string, images: readonly ReferenceImageDraft[]): void {
    if (!images.length) return;
    this.release(issueId);
    this.#issues.set(issueId, structuredClone(images));
    this.#bytes += images.reduce((sum, image) => sum + image.byteLength, 0);
    while (this.#bytes > 32 * 1024 * 1024) {
      const oldest = this.#issues.keys().next().value;
      if (oldest === undefined) break;
      this.release(oldest);
    }
  }
  get(issueId: string, referenceId: string): ReferenceImageDraft | undefined {
    const image = this.#issues.get(issueId)?.find(image => image.id === referenceId);
    return image === undefined ? undefined : structuredClone(image);
  }
  release(issueId: string): void {
    this.#bytes -= (this.#issues.get(issueId) ?? []).reduce((sum, image) => sum + image.byteLength, 0);
    this.#issues.delete(issueId);
  }
  clear(): void { this.#issues.clear(); this.#bytes = 0; }
}
