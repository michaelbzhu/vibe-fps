import type { EventHandler, ServerEvent } from "./types";

/**
 * Interface for the event bus.
 */
export interface IEventBus {
  /** Emit an event to all subscribers */
  emit(event: ServerEvent): void;
  /** Subscribe to a specific event type. Returns unsubscribe function. */
  on<T extends ServerEvent["type"]>(type: T, handler: EventHandler<T>): () => void;
  /** Subscribe to an event type for only the next occurrence */
  once<T extends ServerEvent["type"]>(type: T, handler: EventHandler<T>): () => void;
  /** Remove all handlers for a specific event type */
  off<T extends ServerEvent["type"]>(type: T): void;
  /** Remove all handlers */
  clear(): void;
}

/**
 * Simple synchronous event bus implementation.
 */
export class EventBus implements IEventBus {
  // biome-ignore lint: Using Function type for generic event handler storage
  private handlers = new Map<ServerEvent["type"], Set<Function>>();

  emit(event: ServerEvent): void {
    const eventHandlers = this.handlers.get(event.type);
    if (!eventHandlers) return;

    // Clone the set to avoid issues if handlers modify it during iteration
    for (const handler of [...eventHandlers]) {
      try {
        handler(event);
      } catch (error) {
        console.error(`[EventBus] Error in handler for ${event.type}:`, error);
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

    // Return unsubscribe function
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

  /** Get count of handlers for a specific event type (useful for testing) */
  handlerCount<T extends ServerEvent["type"]>(type: T): number {
    return this.handlers.get(type)?.size ?? 0;
  }
}
