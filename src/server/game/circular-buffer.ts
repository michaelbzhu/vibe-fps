/**
 * A fixed-capacity circular buffer for efficient storage of time-series data.
 * Used for game state history to enable lag compensation.
 */
export class CircularBuffer<T> {
  private buffer: (T | undefined)[];
  private head = 0; // Next write position
  private tail = 0; // First valid element
  private count = 0;

  constructor(private readonly capacity: number) {
    if (capacity <= 0) {
      throw new Error("CircularBuffer capacity must be positive");
    }
    this.buffer = new Array(capacity);
  }

  /**
   * Add an element to the buffer.
   * If full, overwrites the oldest element.
   */
  push(item: T): void {
    this.buffer[this.head] = item;
    this.head = (this.head + 1) % this.capacity;

    if (this.count < this.capacity) {
      this.count++;
    } else {
      // Buffer is full, move tail forward
      this.tail = (this.tail + 1) % this.capacity;
    }
  }

  /**
   * Get the most recent element.
   */
  peekLast(): T | undefined {
    if (this.count === 0) return undefined;
    const lastIndex = (this.head - 1 + this.capacity) % this.capacity;
    return this.buffer[lastIndex];
  }

  /**
   * Get the oldest element.
   */
  peekFirst(): T | undefined {
    if (this.count === 0) return undefined;
    return this.buffer[this.tail];
  }

  /**
   * Get element at index (0 = oldest, count-1 = newest).
   */
  at(index: number): T | undefined {
    if (index < 0 || index >= this.count) return undefined;
    const actualIndex = (this.tail + index) % this.capacity;
    return this.buffer[actualIndex];
  }

  /**
   * Find an element using a comparator function.
   * Returns the element that minimizes the comparator value.
   */
  findClosest(comparator: (item: T) => number): T | undefined {
    if (this.count === 0) return undefined;

    let closest: T | undefined;
    let closestValue = Infinity;

    for (let i = 0; i < this.count; i++) {
      const item = this.at(i)!;
      const value = comparator(item);
      if (value < closestValue) {
        closestValue = value;
        closest = item;
      }
    }

    return closest;
  }

  /**
   * Find all elements matching a predicate.
   */
  filter(predicate: (item: T) => boolean): T[] {
    const result: T[] = [];
    for (let i = 0; i < this.count; i++) {
      const item = this.at(i)!;
      if (predicate(item)) {
        result.push(item);
      }
    }
    return result;
  }

  /**
   * Remove elements from the front while predicate returns true.
   * Returns number of elements removed.
   */
  removeWhile(predicate: (item: T) => boolean): number {
    let removed = 0;
    while (this.count > 0) {
      const first = this.buffer[this.tail];
      if (first === undefined || !predicate(first)) break;

      this.buffer[this.tail] = undefined;
      this.tail = (this.tail + 1) % this.capacity;
      this.count--;
      removed++;
    }
    return removed;
  }

  /**
   * Iterate over all elements (oldest to newest).
   */
  *[Symbol.iterator](): Iterator<T> {
    for (let i = 0; i < this.count; i++) {
      yield this.at(i)!;
    }
  }

  /**
   * Convert to array (oldest to newest).
   */
  toArray(): T[] {
    return [...this];
  }

  /**
   * Get the current number of elements.
   */
  get size(): number {
    return this.count;
  }

  /**
   * Check if buffer is empty.
   */
  get isEmpty(): boolean {
    return this.count === 0;
  }

  /**
   * Check if buffer is at capacity.
   */
  get isFull(): boolean {
    return this.count === this.capacity;
  }

  /**
   * Clear all elements.
   */
  clear(): void {
    this.buffer = new Array(this.capacity);
    this.head = 0;
    this.tail = 0;
    this.count = 0;
  }
}
