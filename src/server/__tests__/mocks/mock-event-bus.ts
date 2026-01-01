import type { IEventBus } from "../../events/event-bus";
import type { EventHandler, ExtractEvent, ServerEvent } from "../../events/types";

/**
 * Mock implementation of EventBus for testing.
 * Tracks all emitted events.
 */
export class MockEventBus implements IEventBus {
  // biome-ignore lint: Using Function type for generic event handler storage
  private handlers = new Map<ServerEvent["type"], Set<Function>>();
  private _emitted: ServerEvent[] = [];

  emit(event: ServerEvent): void {
    this._emitted.push(event);

    const eventHandlers = this.handlers.get(event.type);
    if (!eventHandlers) return;

    for (const handler of [...eventHandlers]) {
      try {
        handler(event);
      } catch (error) {
        console.error(`[MockEventBus] Error in handler for ${event.type}:`, error);
      }
    }
  }

  on<T extends ServerEvent["type"]>(type: T, handler: EventHandler<T>): () => void {
    let eventHandlers = this.handlers.get(type);
    if (!eventHandlers) {
      eventHandlers = new Set();
      this.handlers.set(type, eventHandlers);
    }

    eventHandlers.add(handler);

    return () => {
      eventHandlers!.delete(handler);
      if (eventHandlers!.size === 0) {
        this.handlers.delete(type);
      }
    };
  }

  once<T extends ServerEvent["type"]>(type: T, handler: EventHandler<T>): () => void {
    const wrappedHandler: EventHandler<T> = (event) => {
      unsubscribe();
      handler(event);
    };
    const unsubscribe = this.on(type, wrappedHandler);
    return unsubscribe;
  }

  off<T extends ServerEvent["type"]>(type: T): void {
    this.handlers.delete(type);
  }

  clear(): void {
    this.handlers.clear();
  }

  /**
   * Get all emitted events.
   */
  get emitted(): ReadonlyArray<ServerEvent> {
    return this._emitted;
  }

  /**
   * Get emitted events of a specific type.
   */
  emittedOfType<T extends ServerEvent["type"]>(type: T): ExtractEvent<T>[] {
    return this._emitted.filter((e) => e.type === type) as ExtractEvent<T>[];
  }

  /**
   * Get the last emitted event.
   */
  get lastEmitted(): ServerEvent | undefined {
    return this._emitted[this._emitted.length - 1];
  }

  /**
   * Get the last emitted event of a specific type.
   */
  lastEmittedOfType<T extends ServerEvent["type"]>(type: T): ExtractEvent<T> | undefined {
    for (let i = this._emitted.length - 1; i >= 0; i--) {
      const event = this._emitted[i];
      if (event && event.type === type) {
        return event as ExtractEvent<T>;
      }
    }
    return undefined;
  }

  /**
   * Check if an event of a specific type was emitted.
   */
  wasEmitted(type: ServerEvent["type"]): boolean {
    return this._emitted.some((e) => e.type === type);
  }

  /**
   * Get the count of emitted events.
   */
  get emittedCount(): number {
    return this._emitted.length;
  }

  /**
   * Clear all emitted events (but keep handlers).
   */
  clearEmitted(): void {
    this._emitted = [];
  }

  /**
   * Reset everything.
   */
  reset(): void {
    this.handlers.clear();
    this._emitted = [];
  }
}
