# Historical State and Lag Compensation

## Overview

**Historical State** is a system that records snapshots of the game world at regular intervals, allowing the server to rewind and check shots against where players *actually were* when the client fired, rather than where they are now. This is essential for fair gameplay in networked games with latency.

## The Problem: Network Latency

In a networked game, there's inherent delay between when a client acts and when the server processes it:

```
Client Timeline:          Server Timeline:
┌─────────────────────┐   ┌─────────────────────┐
│ t=0: Player fires   │   │ t=0: Opponent visible
│      at opponent    │───→│      at position A
│                     │    │
│                     │    │ t=100ms: Shot packet
│                     │    │ arrives (round-trip)
│                     │    │
│ t=200: Opponent     │    │ t=150ms: Opponent
│ at position B       │←───│ now at position B
│                     │    │
└─────────────────────┘    └─────────────────────┘
```

**Without lag compensation**: The shot checks if it hits position B (current). The client sees a hit, but server says miss. Unfair.

**With lag compensation**: The shot rewinds and checks position A (where they were when fired). Both client and server agree. Fair.

## How It Works

### 1. Recording History

Every game tick, the current player states are saved to a circular buffer:

```typescript
// In GameService.executeTick() [game-service.ts:356]
instance.saveToHistory(now);
```

Each history entry contains:
- **tick**: The game tick number
- **timestampMs**: Server time when this snapshot was taken
- **players**: Complete state of both players (position, health, etc.)

History is stored in a `CircularBuffer` with fixed capacity (300ms of history by default):

```typescript
// In GameInstanceNew constructor
private _stateHistory: CircularBuffer<HistoryEntry>;
```

### 2. Retrieving Historical State

When a shot is fired, the server calculates when the client fired it and retrieves the matching historical snapshot:

```typescript
// In GameService.processShot() [game-service.ts:452-460]
const playerId = instance.players[shooterSlot].playerId;
const rtt = this.rttEstimates.get(playerId) ?? 100;  // Round-trip time
const viewTime = input.clientTimeMs - rtt / 2 - INTERPOLATION_DELAY_MS;

const historical = instance.getHistoricalState(viewTime);
const targetState = historical?.players[targetSlot] ?? instance.getPlayerState(targetSlot);
```

### 3. Finding the Closest Match

The `CircularBuffer.findClosest()` method finds the history entry closest to the target time:

```typescript
// In GameInstanceNew.getHistoricalState() [game-instance.ts:116-120]
getHistoricalState(targetTimeMs: number): HistoryEntry | undefined {
  return this._stateHistory.findClosest((entry) =>
    Math.abs(entry.timestampMs - targetTimeMs)  // Minimize time difference
  );
}
```

If no history is available for that time, it falls back to current state.

### 4. Raycasting Against Historical Position

The bullet raycast uses the opponent's historical position:

```typescript
// In GameService.processShot() [game-service.ts:482-489]
const playerHit = raycastCapsule(
  origin,
  direction,
  targetState.pos,        // ← Historical position
  PLAYER_RADIUS * 1.2,
  PLAYER_HEIGHT,
  100
);
```

## Key Constants

```typescript
// From constants.ts
STATE_HISTORY_DURATION_MS = 300;  // Keep 300ms of history
INTERPOLATION_DELAY_MS = 100;     // Client interpolation delay
```

**STATE_HISTORY_DURATION_MS**: The maximum age of stored history. Older snapshots are pruned:

```typescript
// In GameService.executeTick() [game-service.ts:357]
instance.pruneHistory(now - STATE_HISTORY_DURATION_MS);
```

This means:
- Must be large enough to cover maximum expected latency
- Should be small to minimize memory usage
- Typical values: 300-500ms (covers most internet latencies)

**INTERPOLATION_DELAY_MS**: Accounts for client-side interpolation. The client doesn't render the exact server state; it interpolates between snapshots. This constant adjusts for that:

```
viewTime = clientTimeMs - RTT/2 - INTERPOLATION_DELAY_MS
           └─ when client    └─ network  └─ client display
              fired             delay       delay
```

## The Circular Buffer

A `CircularBuffer` is a fixed-size data structure that efficiently stores time-series data:

```typescript
// Efficient O(1) insertion
buffer[head] = item;
head = (head + 1) % capacity;

// When full, oldest element is overwritten
if (count === capacity) {
  tail = (tail + 1) % capacity;
}
```

**Advantages:**
- Fixed memory allocation (no unbounded growth)
- O(1) insertion time
- O(n) search (acceptable for 300ms of data at 60Hz = ~18 entries)
- Simple implementation

**Iteration order**: Oldest to newest (FIFO when full)

## Example: A Shot With Lag

```
Time    Client                Server
────    ──────                ──────
0ms     Fires at opp          
        (sees them at X=5)     History: [X=5.0]
                               
50ms                           Processes movement
        (opp now at X=6)       History: [X=5.0, X=5.4, X=5.8]
        
100ms   Shot packet sent       Receives shot
        (RTT to server: 100ms) 
                               Calculates: viewTime = 100ms - 50ms - 100ms = -50ms
                               (invalid, uses nearest: X=5.0)
                               
                               Raycasts against X=5.0: HIT ✓
                               
150ms   Server responds with   Renders hit
        HIT event              
        (current opp at X=6.2)
```

## Edge Cases

### No History Available
If history doesn't go back far enough (RTT > history duration), fallback to current state:

```typescript
const targetState = historical?.players[targetSlot] ?? 
                   instance.getPlayerState(targetSlot);
```

This is unfair but better than crashing. Solution: Increase `STATE_HISTORY_DURATION_MS`.

### Exact Match Not Available
If no snapshot exists at the exact target time, `findClosest()` finds the nearest one:

```typescript
Math.abs(entry.timestampMs - targetTimeMs)  // Find minimum difference
```

For 60Hz server ticks (~16.67ms apart), this is usually within 8ms.

### RTT Estimation
RTT is estimated using exponential moving average:

```typescript
// In GameService.updateRttEstimate() [game-service.ts:196-200]
const alpha = 0.2;
this.rttEstimates.set(
  playerId,
  current * (1 - alpha) + rttMs * alpha  // Weighted average
);
```

This smooths out packet jitter while responding to network changes.

## Potential Issues and Fixes

### High-Ping Advantage (Fundamental Tradeoff)

The RTT-based lag compensation inherently gives high-ping players an advantage. The formula:

```
viewTime = clientTimeMs - rtt/2 - INTERPOLATION_DELAY_MS
```

means high-ping players shoot against older historical positions:

```
High ping (200ms): viewTime = clientTimeMs - 100 - 100 = -200ms
Low ping (50ms):   viewTime = clientTimeMs - 25 - 100 = -125ms
```

For moving targets, the high-ping player gets a larger effective hitbox (they're aiming at where the opponent was 75ms further back).

**Why this exists**: Perfect lag compensation would require predicting opponent movement, which is unreliable. All major competitive shooters accept this tradeoff:

- **CS:GO/CS2**: Accept that high ping has advantage, but mitigate with lower values overall. Allow mutual kills (both shots in same tick both register).
- **Valorant**: Same issue, but complicated by dynamic lag compensation that varies per match based on lobby ping diversity. Players discovered the "sweet spot" is 40-60ms ping—outside that range, hitreg becomes inconsistent.

**No perfect solution exists without**:
- Predicting opponent movement vectors (expensive, unreliable in FPS games with strafing)
- Enforcing LAN tournaments (eliminates latency entirely)
- Matching players by ping range (reduces matchmaking pool)

**Mitigation approaches**:
1. Keep RTT compensation low to reduce max advantage differential
2. Use consistent lag compensation (not dynamic per-match)
3. Enforce regional servers (reduces ping variance)
4. Accept this as a fundamental networking tradeoff

### Memory Concerns
At 60Hz with 300ms history and two players:
- 18 snapshots × (2 players × ~100 bytes) ≈ 3.6KB
- Negligible for modern systems

### Latency Spikes
If a player's latency suddenly increases beyond history duration:
- Their shots will use current state (unfair, but less jarring than miss)
- Consider increasing `STATE_HISTORY_DURATION_MS` if this is common

## Testing

To verify lag compensation works:

```typescript
// Simulate high latency
service.updateRttEstimate("player-1", 200);  // 200ms RTT

// Check that shots still register fairly
processShot(/* ... */);
expect(targetState.health).toBeLessThan(100);
```

See `game-service.test.ts` for full examples.
