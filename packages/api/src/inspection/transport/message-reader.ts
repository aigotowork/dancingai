import { MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH } from "@dancingai/inspection-contracts/protocol";

const MAX_QUEUED_MESSAGES = 128;
const DECODE_TIMEOUT_MS = 5_000;

/** One connection owns ordered decoding, a finite queue and an abortable decode deadline. */
export class DevtoolsMessageReader {
  readonly #queue: unknown[] = [];
  readonly #abort = new AbortController();
  #reading = false;

  constructor(
    readonly consume: (text: string) => void,
    readonly fail: () => void,
  ) {}

  enqueue(data: unknown): void {
    if (this.#abort.signal.aborted) return;
    if (this.#queue.length >= MAX_QUEUED_MESSAGES || !boundedFrame(data)) {
      this.dispose();
      this.fail();
      return;
    }
    this.#queue.push(data);
    if (!this.#reading) void this.#drain();
  }

  dispose(): void {
    this.#queue.length = 0;
    this.#abort.abort();
  }

  async #drain(): Promise<void> {
    this.#reading = true;
    try {
      while (!this.#abort.signal.aborted && this.#queue.length > 0) {
        const data = this.#queue.shift();
        const text = typeof data === "string" ? data : await decode(data, this.#abort.signal);
        if (this.#abort.signal.aborted) return;
        if (text.length > MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH) throw new Error("Frame limit");
        this.consume(text);
      }
    } catch {
      if (!this.#abort.signal.aborted) {
        this.dispose();
        this.fail();
      }
    } finally {
      this.#reading = false;
    }
  }
}

function boundedFrame(data: unknown): boolean {
  if (typeof data === "string") return data.length <= MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH;
  if (data instanceof ArrayBuffer || ArrayBuffer.isView(data))
    return data.byteLength <= MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH;
  if (
    typeof data !== "object" ||
    data === null ||
    !("text" in data) ||
    typeof data.text !== "function"
  )
    return false;
  return (
    !("size" in data) ||
    (typeof data.size === "number" && data.size >= 0 && data.size <= MAX_RPC_REFERENCE_IMAGE_MESSAGE_LENGTH)
  );
}

function decode(data: unknown, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const finish = (text?: string): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (text === undefined) reject(new Error("Message decoding unavailable"));
      else resolve(text);
    };
    const abort = (): void => finish();
    const timer = setTimeout(abort, DECODE_TIMEOUT_MS);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    Promise.resolve()
      .then(async () => {
        if (data instanceof ArrayBuffer) return new TextDecoder().decode(data);
        if (ArrayBuffer.isView(data))
          return new TextDecoder().decode(
            new Uint8Array(data.buffer, data.byteOffset, data.byteLength),
          );
        return await (data as { text(): Promise<string> }).text();
      })
      .then((text) => finish(typeof text === "string" ? text : undefined), abort);
  });
}
