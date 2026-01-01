# Client-Side Interpolation and Prediction

## Overview

**Client-Side Prediction** and **Client-Side Interpolation** are two complementary techniques used in networked games to provide smooth, responsive gameplay despite network latency:

- **Prediction**: Client predicts what their own character will do before server confirms it
- **Interpolation**: Client smoothly renders remote players between received server snapshots

Together, they create the illusion of a lag-free game even with 100-200ms of network delay.

---

## Part 1: Client-Side Prediction

### The Problem

Without prediction, the game feels unresponsive:

```
Player presses 'W' → Client sends input → Network delay (100ms) → Server simulates → Network delay (100ms) → Client receives new position
```

The player experiences **200ms of input latency** between pressing a key and seeing movement. This feels "floaty" and unresponsive.

### The Solution: Immediate Local Simulation

Client simulates their own physics **immediately** when input is received, then reconciles with server later:

```
Player presses 'W' → Client simulates locally (instant) → Client shows movement → Server confirms position
                    ↓
               Client feels responsive!
```

### How It Works

#### 1. Input Buffering

Each client input includes a sequence number:

```typescript
// src/client/hooks/useGameLoop.ts:242-260
const frame: InputFrame = {
  seq: (game.inputSeq + 1) & 0xffff,  // Sequence number
  buttons: currentButtons,
  yaw: currentYaw,
  pitch: currentPitch,
  weapon: currentWeapon,
  clientTimeMs: Date.now(),
};

// Add to pending inputs
game.unackedInputs.push(frame);
```

This queue of **unacknowledged inputs** is kept for reconciliation.

#### 2. Immediate Simulation

Client applies input to their predicted state immediately:

```typescript
// src/client/state/gameState.ts:262-270
const newClientSelf = { ...game.clientSelf };
const dt = CLIENT_INPUT_MS / 1000;  // 16.67ms
applyInput(newClientSelf, buttons, yaw, pitch, dt);
simulateStep(newClientSelf, dt);

// Show this to player instantly
game.clientSelf = newClientSelf;
```

Player sees movement **before** server confirms it.

#### 3. Server Confirmation

Server processes the input (with correct lag compensation) and sends back a snapshot:

```typescript
// Server sends snapshot
export interface Snapshot {
  serverTick: number;
  serverTimeMs: number;
  lastAckedSeq: number;  // ← Last input sequence server processed
  localSlot: number;
  players: [PlayerState, PlayerState];
}
```

#### 4. Reconciliation

Client compares its prediction with server's authoritative state:

```typescript
// src/client/state/gameState.ts:147-173
const serverPos = snapshot.players[localSlot].pos;
const predictedPos = game.clientSelf.pos;

const errorSq =
  (serverPos.x - predictedPos.x) ** 2 +
  (serverPos.y - predictedPos.y) ** 2 +
  (serverPos.z - predictedPos.z) ** 2;

// If error > 1cm, snap to server
if (errorSq > 0.0001) {
  // Snap to server state
  newClientSelf = {
    ...snapshot.players[localSlot],
    pos: vec3Copy(serverPos),
    vel: vec3Copy(snapshot.players[localSlot].vel),
  };

  // Re-apply all unacknowledged inputs
  for (const input of newUnackedInputs) {
    applyInput(newClientSelf, input.buttons, input.yaw, input.pitch, dt);
    simulateStep(newClientSelf, dt);
  }
}
```

This ensures server is authoritative while keeping client responsive.

### Prediction Visual Timeline

```
Time (ms)    Client Predicted State              Server State
────────────    ─────────────────────              ──────────────
0              Position: (0, 0, 0)            Position: (0, 0, 0)

16             Press W → Predict move             Receive input #1
               Position: (0.8, 0, 0)            Position: (0, 0, 0)

32             Press W → Predict move             Process input #1
               Position: (1.6, 0, 0)            Position: (0.8, 0, 0)

48             Press W → Predict move             Process input #2
               Position: (2.4, 0, 0)            Position: (1.6, 0, 0)

64             Receive snapshot #2
               Snap to server: (1.6, 0, 0)     (server authoritative)
               Re-apply input #3: (2.4, 0, 0)

80             Press W → Predict move             Process input #3
               Position: (3.2, 0, 0)            Position: (2.4, 0, 0)
```

Notice: Client is **ahead** of server by 2-3 inputs (due to RTT). When snapshot arrives, client snaps back briefly then re-applies pending inputs.

### Prediction Issues

**Rubber-banding**: When reconciliation snaps player back to server position

```
Client:  → → → → → → → → → → → → → (predicted)
Server:  → → → → snap! ← ← ← → → → (corrected)
              ↑ rubber band effect
```

Players see a brief "teleport" backward. This is the tradeoff for responsive input.

**Mitigation**:
- Keep reconciliation threshold reasonable (1cm in your code)
- Smooth corrections instead of hard snaps (advanced)
- Reduce network latency

---

## Part 2: Client-Side Interpolation

### The Problem

Server sends remote player positions 60 times per second (every 16.67ms). With network jitter and packet loss, this can become unpredictable:

```
Without Interpolation:
Time:    0ms    16ms   32ms   48ms   64ms   80ms
Remote:   ●─────●──────●──────●──────●──────●
Render:    ●      ●      ●      ●      ●      ●
           (jerky, jumping between positions)
```

### The Solution: Smooth Between Snapshots

Client stores a buffer of snapshots and renders **between** them based on estimated server time:

```
With Interpolation:
Time:    0ms    16ms   32ms   48ms   64ms   80ms
Remote:   ●─────●──────●──────●──────●──────●
Render:   ●──●──●──●──●──●──●──●──●──●──●──●
           (smooth, continuous motion)
```

### How It Works

#### 1. Snapshot Buffer

Client stores recent snapshots in a circular buffer:

```typescript
// src/client/state/gameState.ts:129-140
const newOpponentBuffer = [...game.opponentBuffer];

newOpponentBuffer.push({
  time: snapshot.serverTimeMs,  // When snapshot was created
  state: snapshot.players[remoteSlot],
});

// Keep only last 20 snapshots (~333ms at 60Hz)
while (newOpponentBuffer.length > 20) {
  newOpponentBuffer.shift();
}
```

#### 2. Calculate Render Time

Client estimates server time and subtracts interpolation delay:

```typescript
// src/client/state/gameState.ts:192
const renderTime = estimatedServerTime - INTERPOLATION_DELAY_MS;
```

Where:
- `estimatedServerTime` = Client's estimate of current server time (via ping/pong)
- `INTERPOLATION_DELAY_MS` = 100ms buffer

The 100ms delay ensures we always have a "future" snapshot to interpolate toward.

#### 3. Find Bracketing Snapshots

Find two snapshots that surround the render time:

```typescript
// src/client/state/gameState.ts:204-214
let before = snapshots[0]!;
let after = snapshots[snapshots.length - 1]!;

for (let i = 0; i < snapshots.length - 1; i++) {
  if (snapshots[i]!.time <= renderTime &&
      snapshots[i + 1]!.time >= renderTime) {
    before = snapshots[i]!;
    after = snapshots[i + 1]!;
    break;
  }
}
```

#### 4. Interpolate Between Them

Calculate position (and rotation) at the exact render time:

```typescript
// src/client/state/gameState.ts:216-237
const t = (renderTime - before.time) / (after.time - before.time);
const clampedT = Math.max(0, Math.min(1, t));  // Clamp to [0, 1]

const interpolated: PlayerState = {
  pos: vec3Lerp(before.state.pos, after.state.pos, clampedT),
  vel: vec3Lerp(before.state.vel, after.state.vel, clampedT),
  yaw: lerpAngle(before.state.yaw, after.state.yaw, clampedT),
  pitch: before.state.pitch + (after.state.pitch - before.state.pitch) * clampedT,
  health: after.state.health,  // No interpolation for discrete values
  lifeState: after.state.lifeState,
  // ... other fields
};
```

### Interpolation Visual Timeline

```
Snapshots received at: 0ms, 16ms, 32ms, 48ms, 64ms

Buffer at 80ms (client time):
snapshot[0] = { time: 0,   pos: (0, 0, 0) }
snapshot[1] = { time: 16,  pos: (0.8, 0, 0) }
snapshot[2] = { time: 32,  pos: (1.6, 0, 0) }
snapshot[3] = { time: 48,  pos: (2.4, 0, 0) }
snapshot[4] = { time: 64,  pos: (3.2, 0, 0) }

Estimated server time at 80ms ≈ 80ms
Render time = 80ms - 100ms = -20ms
→ Use snapshot[0] directly (buffer not full yet)

Estimated server time at 150ms ≈ 150ms
Render time = 150ms - 100ms = 50ms
→ Find snapshots: snapshot[2] (32ms) and snapshot[3] (48ms)
→ Interpolation: t = (50 - 32) / (48 - 32) = 18/16 = 1.125
→ Clamp to 1.0: Use snapshot[3] directly
→ Render at: (2.4, 0, 0)

Estimated server time at 200ms ≈ 200ms
Render time = 200ms - 100ms = 100ms
→ Find snapshots: snapshot[5] (80ms) and snapshot[6] (96ms)
→ Interpolation: t = (100 - 80) / (96 - 80) = 20/16 = 1.25
→ Clamp to 1.0: Use snapshot[6] directly
→ Render at: (4.0, 0, 0)

Estimated server time at 225ms ≈ 225ms
Render time = 225ms - 100ms = 125ms
→ Find snapshots: snapshot[6] (96ms) and snapshot[7] (112ms)
→ Interpolation: t = (125 - 96) / (112 - 96) = 29/16 = 1.81
→ Clamp to 1.0: Use snapshot[7] directly
→ Render at: (4.8, 0, 0)
```

Note: With 100ms interpolation delay and 16.67ms tick rate, we're usually at the edge of available snapshots.

### Interpolation Delay Tradeoff

| Delay | Pros | Cons |
|--------|-------|-------|
| **50ms** | Lower latency, more responsive | May run out of snapshots during jitter (extrapolation needed) |
| **100ms** | Safe buffer, smooth motion | Slightly higher perceived latency (current setting) |
| **200ms** | Very smooth, handles high jitter | Feels laggy, less responsive |

Your game uses **100ms** (`shared/constants.ts:4`), which is a good balance.

---

## Part 3: Combined System

### How Prediction and Interpolation Work Together

```
┌─────────────────────────────────────────────────────────────────┐
│                         Client View                          │
├─────────────────────────────────────────────────────────────────┤
│                                                            │
│  LOCAL PLAYER (Predicted)                                   │
│  ├─ Input received → Simulate immediately                     │
│  ├─ Show predicted position (instant)                        │
│  ├─ Server snapshot arrives → Reconcile                       │
│  └─ Re-apply pending inputs → Update prediction              │
│                                                            │
│  REMOTE PLAYER (Interpolated)                                │
│  ├─ Server snapshot arrives → Store in buffer                 │
│  ├─ Render loop runs (60fps)                               │
│  ├─ Calculate render time = estimatedServerTime - 100ms       │
│  ├─ Find bracketing snapshots                               │
│  └─ Interpolate position → Show smooth motion                │
│                                                            │
│  BOTH PLAYERS                                              │
│  ├─ Clock sync via ping/pong (every 1 second)              │
│  ├─ Server authoritative (server wins conflicts)               │
│  └─ Client provides immediate feedback (prediction)             │
└─────────────────────────────────────────────────────────────────┘
```

### Complete Data Flow

```
CLIENT INPUT (local player)
│
├─ [0ms] Player presses W
│
├─ [0ms] useGameLoop.ts:79-114 (input interval)
│   ├─ Create InputFrame with seq=1
│   ├─ Apply local prediction (instant)
│   ├─ Send to server via RTC
│   └─ Store in unackedInputs
│
├─ [16ms] Input interval fires again
│   ├─ Create InputFrame with seq=2
│   ├─ Apply local prediction
│   ├─ Send to server
│   └─ Store in unackedInputs
│
└─ [32ms] Input interval fires again
    ├─ Create InputFrame with seq=3
    ├─ Apply local prediction
    ├─ Send to server
    └─ Store in unackedInputs

SERVER PROCESSING
│
├─ [50ms] Receive seq=1, seq=2, seq=3
│   ├─ Lag compensate using historical state
│   ├─ Simulate physics for all three inputs
│   └─ Send snapshot with lastAckedSeq=3
│
└─ [50ms] Snapshot sent to both clients

CLIENT PROCESS (local player)
│
├─ [50ms + RTT] Receive snapshot with lastAckedSeq=3
│
├─ gameState.ts:120-185 (reconcileWithServer)
│   ├─ Remote player: Add to interpolation buffer
│   ├─ Local player: Check reconciliation
│   │   ├─ Compare predicted vs server position
│   │   ├─ If error > 1cm: Snap to server
│   │   │   └─ Re-apply pending inputs (seq=4, 5, 6...)
│   │   └─ If error < 1cm: Keep prediction
│   ├─ Remove acknowledged inputs (seq=1, 2, 3)
│   └─ Update local state from server
│
└─ useGameLoop.ts:122-143 (render loop, runs at 60fps)
    ├─ Get estimatedServerTime (from ping/pong)
    ├─ interpolateOpponent(remote player)
    │   └─ Calculate renderTime, interpolate
    ├─ renderer.update(serverSelf, serverOpponent, clientSelf)
    └─ renderer.render()
```

---

## Key Concepts

### 1. Server Authority

Server is **always correct**. Client prediction is just:
- Temporary feedback for responsiveness
- Subject to correction by server

Never trust client state for gameplay logic (hits, kills, etc.).

### 2. Timestamps Matter

Three different timestamps:
- **`clientTimeMs`**: When client sent input
- **`serverTimeMs`**: When server created snapshot
- **`renderTime`**: When we want to display position

Client uses all three to maintain consistency across time.

### 3. Sequence Numbers

Each input has a monotonically increasing sequence number:
- Ensures in-order processing on server
- Allows client to remove acknowledged inputs
- Detects duplicate packets

```typescript
seq = (seq + 1) & 0xffff;  // Wrap at 65535
```

### 4. Buffer Sizing

**Local input buffer**: Usually small (3-5 inputs)
- Keeps unacknowledged inputs for re-simulation
- Too large = more rubber-banding on reconciliation

**Remote snapshot buffer**: ~20-30 snapshots
- Provides interpolation window
- Larger = smoother but more memory
- Must account for worst-case jitter

### 5. Clock Synchronization

Client must estimate server time:
- Ping/pong exchange every 1 second
- NTP-style offset calculation
- Used for interpolation, not prediction

```typescript
// rtcClient.ts:276
this.serverTimeOffset = pong.serverSendTimeMs + oneWayDelay - now32;

// rtcClient.ts:286
return Date.now() + this.serverTimeOffset;
```

---

## Common Issues and Solutions

### Issue 1: Rubber-banding (Local Player)

**Symptom**: Player teleports backward occasionally

**Cause**: Server correction exceeds reconciliation threshold

**Solution**:
- Increase reconciliation threshold (currently 1cm)
- Improve prediction accuracy (match server physics exactly)
- Add smoothing to corrections instead of hard snap

### Issue 2: Snapping/Rubber-banding (Remote Player)

**Symptom**: Remote player jumps around

**Cause**:
- Interpolation delay too low (ran out of snapshots)
- Packet loss causing gaps in buffer
- High jitter

**Solution**:
- Increase `INTERPOLATION_DELAY_MS`
- Implement extrapolation when buffer is empty
- Add jitter compensation

### Issue 3: Client Behind Server

**Symptom**: Everything feels "floaty" or delayed

**Cause**:
- `INTERPOLATION_DELAY_MS` too high
- RTT estimation inaccurate
- Client clock significantly behind server

**Solution**:
- Reduce interpolation delay
- Improve ping/pong frequency
- Trigger full clock resync

### Issue 4: "Shot Through" Issue

**Symptom**: Client sees hit but server says miss (or vice versa)

**Cause**: Prediction + interpolation create temporal mismatch

**Solution**: This is what **server-side lag compensation** solves (see `HISTORICAL_STATE_AND_LAG_COMP.md`)

---

## Code References

| File | Line | Purpose |
|-------|-------|---------|
| `src/client/hooks/useGameLoop.ts` | 79-114 | Input loop with prediction |
| `src/client/state/gameState.ts` | 242-280 | `applyLocalInputPrediction()` - prediction |
| `src/client/state/gameState.ts` | 120-185 | `reconcileWithServer()` - reconciliation |
| `src/client/state/gameState.ts` | 188-240 | `interpolateOpponent()` - interpolation |
| `src/client/net/rtcClient.ts` | 248-287 | Clock sync (ping/pong) |
| `src/shared/constants.ts` | 4 | `INTERPOLATION_DELAY_MS` = 100 |
| `src/shared/constants.ts` | 12 | `CLIENT_INPUT_MS` = 16.67 |

---

## Further Reading

- **Server-Side Lag Compensation**: See `HISTORICAL_STATE_AND_LAG_COMP.md`
- **Networked FPS Best Practices**: Source Engine Multiplayer Networking (Valve)
- **Client-Side Prediction**: "What Every Game Programmer Needs to Know About Networking" (Glenn Fiedler)

---

**Last Updated**: 2025-12-30
