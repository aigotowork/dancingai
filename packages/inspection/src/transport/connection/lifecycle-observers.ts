import type { RuntimeWsLifecycleListener, RuntimeWsLifecycleObservation } from "../contracts.js";

interface LifecycleSubscriber {
  readonly listener: RuntimeWsLifecycleListener;
  active: boolean;
  deliveredVersion: number;
}

interface LifecycleNotification {
  readonly observation: RuntimeWsLifecycleObservation;
  readonly version: number;
}

/**
 * @aiPurpose Own ordered lifecycle observation and listener retention for one connection.
 * @aiUsage Publish only connection-owned transitions; subscribe replays the latest observation.
 * @aiBehavior Reentrant publication is queued, listener errors are isolated, and disposal releases listeners.
 */
export class ConnectionLifecycleObservers {
  readonly #subscribers = new Set<LifecycleSubscriber>();
  readonly #queue: LifecycleNotification[] = [];
  #current: LifecycleNotification | undefined;
  #version = 0;
  #dispatching = false;

  publish(observation: RuntimeWsLifecycleObservation): void {
    const notification = { observation, version: ++this.#version };
    this.#current = notification;
    this.#queue.push(notification);
    if (this.#dispatching) return;

    this.#dispatching = true;
    try {
      while (this.#queue.length > 0) {
        const next = this.#queue.shift();
        if (!next) continue;
        for (const subscriber of [...this.#subscribers]) {
          if (!subscriber.active || subscriber.deliveredVersion >= next.version) continue;
          subscriber.deliveredVersion = next.version;
          notifyLifecycleListener(subscriber.listener, next.observation);
        }
        if (next.observation.state === "disposed") {
          for (const subscriber of this.#subscribers) subscriber.active = false;
          this.#subscribers.clear();
        }
      }
    } finally {
      this.#dispatching = false;
    }
  }

  subscribe(listener: RuntimeWsLifecycleListener): () => void {
    const current = this.#current;
    if (current?.observation.state === "disposed") {
      notifyLifecycleListener(listener, current.observation);
      return () => undefined;
    }

    const subscriber: LifecycleSubscriber = { listener, active: true, deliveredVersion: 0 };
    this.#subscribers.add(subscriber);
    if (current) {
      subscriber.deliveredVersion = current.version;
      notifyLifecycleListener(listener, current.observation);
    }

    return () => {
      if (!subscriber.active) return;
      subscriber.active = false;
      this.#subscribers.delete(subscriber);
    };
  }
}

function notifyLifecycleListener(
  listener: RuntimeWsLifecycleListener,
  observation: RuntimeWsLifecycleObservation,
): void {
  try {
    listener(observation);
  } catch {
    // A lifecycle observer cannot interrupt connection-owned state transitions.
  }
}
