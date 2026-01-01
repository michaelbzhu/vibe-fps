# Backend Architecture Guide

## Table of Contents
1. [Overview](#overview)
2. [Architecture Diagram](#architecture-diagram)
3. [Core Components](#core-components)
4. [Data Flow](#data-flow)
5. [Key Patterns](#key-patterns)
6. [Onboarding Walkthrough](#onboarding-walkthrough)

---

## Overview

This is a **real-time multiplayer FPS game server** built with [Bun](https://bun.com), written in TypeScript. It uses a **composition root pattern** with **dependency injection** to wire all services together, an **event-driven architecture** with an internal event bus for service decoupling, and **WebRTC for low-latency game data** transfer.

### Tech Stack
- **Runtime**: Bun (all-in-one JavaScript runtime)
- **Transport**: HTTP/WebSocket for signaling, WebRTC data channels for game data
- **WebRTC Library**: [werift](https://github.com/nariyu/werift) (pure JavaScript WebRTC implementation)
- **Physics**: Custom shared physics engine (synchronized between client and server)
- **Protocol**: Binary message encoding for efficient game state synchronization

### Key Features
- Session-based matchmaking (host creates session, guest joins with room code)
- Real-time game loop with server tick-based simulation
- Lag compensation via historical state tracking and client RTT estimation
- Input buffering and sequencing for reliable state reconciliation
- Event-based communication between players
- Graceful shutdown with cleanup

---

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│                         HTTP Server (Bun)                       │
├─────────────────────────────────────────────────────────────────┤
│                                                                   │
│  ┌─────────────────────────────────────────────────────────┐    │
│  │                 Composition Root (index.ts)             │    │
│  │  • Creates all services                                  │    │
│  │  • Wires dependencies via Dependency Injection           │    │
│  │  • Registers event handlers                              │    │
│  └─────────────────────────────────────────────────────────┘    │
│                                                                   │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              Infrastructure Layer                        │  │
│  ├───────────────────────────────────────────────────────────┤  │
│  │ • RealClock: Time provider                               │  │
│  │ • RealTimer: Interval/timeout management                 │  │
│  │ • RealIdGenerator: UUID & room code generation           │  │
│  │ • WeriftPeerFactory: WebRTC peer creation                │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                   │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              State Management (Stores)                   │  │
│  ├───────────────────────────────────────────────────────────┤  │
│  │ • SessionStore: In-memory session storage                │  │
│  │ • PlayerStore: In-memory player storage                  │  │
│  │ • WsConnectionStore: WebSocket connection registry       │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                   │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              Core Services                               │  │
│  ├───────────────────────────────────────────────────────────┤  │
│  │                                                           │  │
│  │  ┌─────────────────────────────────────────────────┐    │  │
│  │  │ SessionService                                   │    │  │
│  │  │ • Create/join/leave sessions                     │    │  │
│  │  │ • Manage room codes & player slots               │    │  │
│  │  │ • Handle session expiry                          │    │  │
│  │  └─────────────────────────────────────────────────┘    │  │
│  │                                                           │  │
│  │  ┌─────────────────────────────────────────────────┐    │  │
│  │  │ GameService                                      │    │  │
│  │  │ • Create game instances                          │    │  │
│  │  │ • Manage game loop lifecycle                     │    │  │
│  │  │ • Process player input & shots                   │    │  │
│  │  │ • Broadcast snapshots & events                   │    │  │
│  │  │ • Handle lag compensation                        │    │  │
│  │  └─────────────────────────────────────────────────┘    │  │
│  │                                                           │  │
│  │  ┌─────────────────────────────────────────────────┐    │  │
│  │  │ RtcService                                       │    │  │
│  │  │ • Manage WebRTC peer connections                 │    │  │
│  │  │ • Handle SDP offer/answer & ICE candidates       │    │  │
│  │  │ • Setup data channels (inputs, snapshots, events)│    │  │
│  │  │ • Send/receive binary game data                  │    │  │
│  │  │ • Track RTT for lag compensation                 │    │  │
│  │  └─────────────────────────────────────────────────┘    │  │
│  │                                                           │  │
│  │  ┌─────────────────────────────────────────────────┐    │  │
│  │  │ EventBus                                         │    │  │
│  │  │ • Pub/sub for internal events                    │    │  │
│  │  │ • Decouples services (no circular deps)          │    │  │
│  │  │ • Event types: session, game, rtc events         │    │  │
│  │  └─────────────────────────────────────────────────┘    │  │
│  │                                                           │  │
│  │  ┌─────────────────────────────────────────────────┐    │  │
│  │  │ ExpirySweep                                      │    │  │
│  │  │ • Periodically cleans up expired sessions        │    │  │
│  │  │ • Runs every 30 seconds                          │    │  │
│  │  └─────────────────────────────────────────────────┘    │  │
│  │                                                           │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                   │
│  ┌───────────────────────────────────────────────────────────┐  │
│  │              Handler Layers                              │  │
│  ├───────────────────────────────────────────────────────────┤  │
│  │ • HTTP Handlers: /api/sessions/* endpoints               │  │
│  │ • WebSocket Handlers: Signal offer/answer & ICE           │  │
│  │ • WebSocket Upgrade: Protocol upgrade for WS connections  │  │
│  └───────────────────────────────────────────────────────────┘  │
│                                                                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## Core Components

### 1. **SessionService** (`src/server/session/session-service.ts`)
Manages session lifecycle - creation, joining, leaving, and expiry.

**Key Methods:**
- `create()` - Creates a new session with host player
- `join(roomCode)` - Guest joins existing session
- `leave(sessionId, playerId)` - Player leaves session
- `getSession(sessionId)` - Fetch session by ID
- `cleanupExpired()` - Remove expired sessions

**Session States:**
```
waiting → ready → playing → finished
```
- **waiting**: Host created session, waiting for guest
- **ready**: Both players joined, ready to start game
- **playing**: Game in progress
- **finished**: Game ended or abandoned

### 2. **GameService** (`src/server/game/game-service.ts`)
Orchestrates game instances, the game loop, physics simulation, and player interactions.

**Key Methods:**
- `createGame(session, hostPlayer, guestPlayer)` - Initialize game instance
- `processInput(matchId, playerId, frames)` - Handle player input
- `updateRttEstimate(playerId, rttMs)` - Update RTT for lag compensation
- `stopGame(matchId)` - Clean up game instance

**Internal Game Loop:**
1. **Tick**: Every 16.67ms (60 ticks/second)
2. **Per Player**: Apply input → Simulate physics → Check collisions
3. **Shooting**: Raycasting with lag compensation against historical state
4. **Broadcasting**: Send snapshots to both players, emit important events

### 3. **RtcService** (`src/server/rtc/rtc-service.ts`)
Manages WebRTC peer connections for low-latency game data.

**Key Methods:**
- `handleOffer(sessionId, playerId, sdp)` - Process client offer, return answer
- `handleIceCandidate(playerId, candidate)` - Add ICE candidate
- `send(playerId, data, reliable)` - Send data via data channel
- `cleanup(playerId)` - Close connection

**Data Channels (per player):**
- **snapshots** (unreliable): Game state 60 times/second
- **events** (reliable): Kill/damage events, used for ping/pong
- **inputs** (reliable): Player input from client

**RTT Tracking:**
- Periodically sends PING via events channel
- Client responds with PONG
- RTT calculated and used for lag compensation

### 4. **EventBus** (`src/server/events/event-bus.ts`)
Internal pub/sub system for decoupling services.

**Event Types:**
- `session:created`, `session:player_joined`, `session:player_left`, `session:expired`
- `game:starting`, `game:ended`
- `rtc:player_ready`, `rtc:player_disconnected`, `rtc:rtt_updated`

**Usage:**
```typescript
eventBus.on("rtc:player_ready", (event) => {
  // Handle event
});

eventBus.emit({
  type: "session:created",
  sessionId,
  playerId,
});
```

### 5. **Stores** (State Management)
In-memory caches for sessions, players, and WebSocket connections.

- **SessionStore**: Maps sessionId → Session (also searchable by roomCode)
- **PlayerStore**: Maps playerId → Player (also queryable by sessionId)
- **WsConnectionStore**: Maps (sessionId, playerId) → WebSocket connection

### 6. **HTTP Handlers** (`src/server/http/handlers.ts`)
REST API endpoints for session management.

**Endpoints:**
- `POST /api/sessions/create` - Create new session
- `POST /api/sessions/join` - Join by room code
- `POST /api/sessions/leave` - Leave session
- `POST /api/sessions/start` - Host starts game
- `GET /api/sessions/:sessionId` - Get session details
- `GET /api/health` - Health check

### 7. **WebSocket Handlers** (`src/server/ws/handlers.ts`)
WebSocket signaling for WebRTC connection setup.

**Message Types:**
- `signal_offer` - Client sends SDP offer
- `signal_answer` - Server responds with SDP answer
- `signal_ice` - Client sends ICE candidate

**Lifecycle:**
1. Client connects to `/ws/session/:sessionId?playerId=...`
2. Server validates session/player
3. Client sends offer → Server creates peer connection
4. Server returns answer → Candidates exchanged
5. Data channels open → `rtc:player_ready` event

---

## Data Flow

### Session Creation & Joining Flow

```
Client (Host)
    │
    ├─→ POST /api/sessions/create
    │   ├─→ SessionService.create()
    │   │   ├─→ Generate sessionId, playerId, roomCode
    │   │   ├─→ SessionStore.add() [state: waiting]
    │   │   ├─→ PlayerStore.add() [slot: 0]
    │   │   └─→ eventBus.emit("session:created")
    │   └─← Return { sessionId, roomCode, playerId }
    │
    └─→ Connect WebSocket to /ws/session/:sessionId?playerId=...
        ├─→ WsConnectionStore.addConnection()
        └─→ Send initial state to client


Client (Guest)
    │
    ├─→ POST /api/sessions/join?roomCode=...
    │   ├─→ SessionService.join(roomCode)
    │   │   ├─→ SessionStore.getByRoomCode()
    │   │   ├─→ Generate playerId
    │   │   ├─→ PlayerStore.add() [slot: 1]
    │   │   ├─→ SessionStore.update() [state: ready]
    │   │   ├─→ eventBus.emit("session:player_joined")
    │   │   │   └─→ Host notified via WebSocket
    │   │   └─← Return { sessionId, playerId, hostId }
    │   │
    │   └─→ Connect WebSocket to /ws/session/:sessionId
    │       └─→ WsConnectionStore.addConnection()
    │
    └─→ Both players ready!
```

### Game Start Flow

```
Client (Host)
    │
    ├─→ POST /api/sessions/start
    │   ├─→ Validate host, session state = ready
    │   ├─→ GameService.createGame()
    │   │   ├─→ Create GameInstanceNew
    │   │   ├─→ Store in instances map
    │   │   └─→ eventBus.emit("game:starting")
    │   │
    │   └─→ SessionService.updateSessionState(state: playing)
    │   └─→ Broadcast via WebSocket: "game_starting"
    │
    └─← Return { matchId }


Both Clients (via WebSocket)
    │
    ├─→ Send SDP offer
    │   └─→ RtcService.handleOffer()
    │       ├─→ Create peer connection (werift)
    │       ├─→ setRemoteDescription(offer)
    │       ├─→ createAnswer() + setLocalDescription()
    │       └─← Return SDP answer
    │
    ├─→ Send ICE candidates
    │   └─→ RtcService.handleIceCandidate()
    │       └─→ pc.addIceCandidate()
    │
    └─→ Data channels open
        ├─→ snapshots channel established
        ├─→ events channel established
        ├─→ inputs channel established
        └─→ All 3 channels open → eventBus.emit("rtc:player_ready")
            └─→ GameService.onPlayerReady()
                ├─→ Track player as ready
                ├─→ When both ready: GameService.startGameLoop()
                │   └─→ Loop runs at 60 tick/second
                └─→ Game begins!
```

### Game Loop & Input Processing

```
Every 16.67ms (60 Hz):

1. Consume Input
   ├─→ RTC inputs channel receives InputFrame[]
   ├─→ GameService.processInput() → queue in GameInstanceNew
   └─→ Each frame has seq (sequence number) for reconciliation

2. Simulate Physics
   ├─→ For each player:
   │   ├─→ applyInput(state, buttons, yaw, pitch, dt)
   │   ├─→ simulateStep(state, dt) [gravity, velocity, collision]
   │   ├─→ Weapon reload logic
   │   └─→ Store lastAckedSeq
   │
   └─→ Handle Shooting
       ├─→ If shoot button pressed:
       │   ├─→ Calculate view time: clientTimeMs - RTT/2 - interpolationDelay
       │   ├─→ Get historical state at viewTime
       │   ├─→ Raycasting from shooter to target (at historical pos)
       │   ├─→ If hit:
       │   │   ├─→ Deduct health
       │   │   ├─→ Send damage event
       │   │   ├─→ If kill: Send kill event
       │   │   └─→ Update kills/deaths
       │   └─→ Handle reload

3. Broadcast Snapshots
   ├─→ For each player:
   │   ├─→ Create Snapshot {
   │   │     serverTick,
   │   │     serverTimeMs,
   │   │     lastAckedSeq,
   │   │     localSlot,
   │   │     playerStates: [host, guest]
   │   │   }
   │   ├─→ Encode snapshot (binary protocol)
   │   └─→ Send via RTC snapshots channel (unreliable)
   │
   └─→ Game state is now consistent across both clients

4. Check End Condition
   └─→ If kills >= scoreLimit:
       ├─→ Broadcast game_end event
       ├─→ Update session state: finished
       └─→ Stop game loop
```

### Lag Compensation Deep Dive

**Problem**: Players experience latency (100-200ms RTT). Direct raycasting against current player state is unfair.

**Solution**: Historical state tracking + view time calculation

```
Timeline (all in milliseconds):

t=0 ms:   Client sends shot input with clientTimeMs=100
          RTT is currently 100ms
          
t=50 ms:  Server receives input (50ms latency)
          
t=50 ms:  Server processes shot
          └─→ Calculate view time:
              viewTime = 100 - (100/2) - 20 (interpolation delay)
              viewTime = 30 ms
          
          └─→ Look up historical state at t=30ms
              (GameInstanceNew.getHistoricalState(30))
              
          └─→ Raycasting against opponent's state from 30ms ago
              (where they actually were when the shot was fired)
          
          └─→ This feels fair to both players!
```

**Historical State Buffer:**
- Circular buffer stores past ~60 snapshots
- Can look back ~1 second of game history
- Automatically pruned when exceeds duration

---

## Key Patterns

### 1. **Dependency Injection via Constructor**
All services receive dependencies through constructors. This enables:
- Easy mocking for testing
- Clear dependency graph
- No global state

```typescript
const gameService = new GameService(
  eventBus,
  timer,
  clock,
  idGenerator,
  config
);
```

### 2. **Event-Driven Decoupling**
Services don't directly call each other. Instead, they emit events:

```typescript
// GameService doesn't know about WsConnectionStore
this.eventBus.emit({ type: "game:ended", ... });

// In composition root:
eventBus.on("game:ended", (event) => {
  wsConnectionStore.broadcastToSession(...);
});
```

### 3. **Result Type for Error Handling**
No exceptions thrown for expected errors. Instead, use Result<T, E>:

```typescript
const result = sessionService.join(roomCode);
if (!result.ok) {
  // result.error has code and message
  return Response.json({ error: result.error.message }, { status: 404 });
}
const { session, player, hostId } = result.value;
```

### 4. **Binary Protocol for Game Data**
Game state (snapshots, events) encoded as binary for efficiency:
- Snapshots sent 60 times/second (unreliable)
- Events sent reliably
- ~50 bytes per snapshot vs ~1KB JSON

See `src/shared/protocol.ts` for encoding/decoding.

### 5. **Per-Session Isolation**
Each pair of players gets:
- Separate WebRTC connection
- Separate game instance
- Separate game loop
- Separate state history

This simplifies scaling and cleanup.

---

## Onboarding Walkthrough

### Part 1: Environment Setup

**Prerequisites:**
- Node.js 18+ or Bun installed
- Basic TypeScript knowledge
- Understanding of WebRTC and WebSockets

**Installation:**
```bash
bun install
```

**Run the server:**
```bash
bun run dev          # Development with HMR
bun run build        # Production build
bun run start        # Production mode
bun test             # Run tests
```

### Part 2: Understanding the Boot Sequence

**File: `src/index.ts`**
- Entry point
- Imports composition root and HTML
- Handles process signals (SIGINT, SIGTERM) for graceful shutdown

```typescript
const { server, shutdown } = createServer(defaultConfig, index);
process.on("SIGINT", () => { shutdown(); process.exit(0); });
```

**File: `src/server/index.ts`** (Composition Root)
This is the heart of the backend. Step through it:

1. **Create Infrastructure** (Clock, Timer, IdGenerator, PeerFactory)
2. **Create Event Bus** (for pub/sub)
3. **Create Stores** (SessionStore, PlayerStore, WsConnectionStore)
4. **Create Services** (SessionService, GameService, RtcService)
5. **Wire Dependencies** (callbacks connecting services)
6. **Create Handlers** (HTTP and WebSocket)
7. **Start Bun Server** (with routes and WebSocket support)

**Key Insight**: This file shows all dependencies and how they connect. If you need to understand "how does X talk to Y", this file is the answer.

### Part 3: Add Console Logging to Trace a Request

**Goal**: Understand the full flow by following logs.

**Step 1: Create a Session**
```bash
curl -X POST http://localhost:3000/api/sessions/create
```

Check console output. You should see:
```
[Server] Running at http://localhost:3000
[Session] Created session {sessionId}
```

**Step 2: Open WebSocket (as Host)**
```javascript
const ws = new WebSocket('ws://localhost:3000/ws/session/{sessionId}?playerId={playerId}');
ws.onopen = () => console.log('Connected!');
```

Console output:
```
[WS] Connection opened: session={sessionId}, player={playerId}
```

**Step 3: Join Session (Guest)**
```bash
curl -X POST http://localhost:3000/api/sessions/join \
  -H 'Content-Type: application/json' \
  -d '{"roomCode": "ABC123"}'
```

Console output:
```
[Session] Player joined
[WS] Sent guest_joined to host
```

### Part 4: Understand the Session State Machine

**Read These Files in Order:**

1. **`src/shared/types.ts`** (5 min)
   - Look at `Session` and `Player` interfaces
   - Understand `SessionState` type

2. **`src/server/session/session-service.ts`** (10 min)
   - `create()` - How sessions start
   - `join()` - How guests join
   - `leave()` - How to handle disconnects
   - Trace the state transitions

3. **`src/server/session/session-store.ts`** (5 min)
   - Simple in-memory map
   - Query methods (getById, getByRoomCode)

**Exercise**: Draw a state diagram of SessionState on paper, then trace through `session-service.ts` to verify.

### Part 5: Understand the Game Loop

**Read These Files:**

1. **`src/server/game/game-service.ts`** (15 min - important!)
   - `createGame()` - initialization
   - `startGameLoop()` - loop lifecycle
   - `onPlayerReady()` - RTC readiness
   - `processTick()` - single tick simulation
   - `processShot()` - lag compensation (hardest part)
   - `broadcastSnapshots()` - state synchronization

2. **`src/server/game/game-instance.ts`** (10 min)
   - Game instance state container
   - Input queueing
   - Historical state buffer
   - Player state accessors

3. **`src/server/game/game-loop.ts`** (5 min)
   - Timer-based loop at 60 Hz
   - Calls `onTick()` callback
   - Performance monitoring

**Exercise**: Find where shots are processed. Read `processShot()` line by line. Answer:
- How do we determine if a shot hits?
- What is "viewTime" and why do we need it?
- How do we access historical state?

### Part 6: Understand WebRTC Communication

**Read These Files:**

1. **`src/server/rtc/rtc-service.ts`** (20 min - important!)
   - `handleOffer()` - SDP negotiation
   - `setupChannelHandlers()` - data channel setup
   - `handleChannelMessage()` - message routing
   - RTT tracking via ping/pong

2. **`src/server/ws/handlers.ts`** (10 min)
   - WebSocket upgrade handler
   - Message handling for offer/answer/ICE
   - Connection lifecycle

**Key Concept**: There are 3 data channels per player:
- **snapshots** (unreliable) - Game state 60x/sec
- **events** (reliable) - Damage, kills, ping/pong
- **inputs** (reliable) - Player input from client

**Exercise**: Trace what happens when client sends a PING:
1. Where does client send it?
2. How does server receive it?
3. How does server calculate RTT?
4. Where is RTT used?

### Part 7: Understand the Event Bus

**Read `src/server/events/event-bus.ts`** (5 min)

Event bus is a simple pub/sub:
```typescript
eventBus.on("session:player_joined", (event) => {
  // Handle
});

eventBus.emit({
  type: "session:player_joined",
  sessionId,
  playerId,
});
```

**In `src/server/index.ts`**, look for all `eventBus.on()` calls. These show how services react to each other without tight coupling.

**Exercise**: Find where `game:ended` event is handled. What happens?

### Part 8: Understand the HTTP API

**Read `src/server/http/handlers.ts`** (10 min)

Simple REST endpoints:
1. **POST /api/sessions/create** - Host starts
2. **POST /api/sessions/join** - Guest joins
3. **POST /api/sessions/start** - Start game (host only)
4. **POST /api/sessions/leave** - Disconnect
5. **GET /api/sessions/:sessionId** - Get state

Each calls appropriate service method and returns JSON.

**Exercise**: Try each endpoint manually with curl. Check console logs.

### Part 9: Understand Error Handling

**Read `src/server/types/result.ts`** (5 min)

We don't throw exceptions. Instead, return `Result<T, E>`:

```typescript
type Result<T, E> = 
  | { ok: true; value: T }
  | { ok: false; error: E };
```

Usage:
```typescript
const result = sessionService.join(roomCode);
if (!result.ok) {
  return Response.json({ error: result.error.message }, { status: 404 });
}
```

**Exercise**: Find 3 places that return Err(). Understand why that error exists.

### Part 10: Run Tests

```bash
bun test
```

Tests are in `src/server/__tests__/` and `src/shared/__tests__/`.

**Read:**
1. **`game-service.test.ts`** - Game loop tests
2. **`session-service.test.ts`** - Session lifecycle tests
3. **`physics.test.ts`** - Physics simulation tests

These tests show expected behavior and can serve as examples of how to use the APIs.

### Part 11: Make Your First Change

**Simple Change**: Add a new endpoint to log active sessions.

1. Open `src/server/http/handlers.ts`
2. Add new route:
```typescript
"/api/sessions/list": {
  GET() {
    const sessions = sessionService.getAllSessions();
    return Response.json(sessions);
  },
},
```

3. Run `bun run dev`
4. Test: `curl http://localhost:3000/api/sessions/list`

**Congratulations!** You've made your first backend change.

### Part 12: Debugging Tips

**1. Enable Console Logging**
Every service logs important events:
```
[Server] Running at ...
[Session] ...
[Game] ...
[RTC] ...
[WS] ...
```

**2. Check Session State**
```bash
curl http://localhost:3000/api/sessions/{sessionId}
```

**3. Trace Event Flow**
Set breakpoints in event bus handlers:
```typescript
eventBus.on("game:starting", (event) => {
  debugger; // or console.log
});
```

**4. Use TypeScript for Type Safety**
If a function requires `SessionId`, it's in the type system:
```typescript
function example(sessionId: string) { } // ✓
function example(sessionId: Session) { } // Type error!
```

### Part 13: Common Tasks

**Task: Add a new player stat (e.g., accuracy)**

1. Add to `PlayerState` in `src/shared/types.ts`
2. Initialize in game instance
3. Update in `processShot()` when shooting
4. Include in snapshot encoding/decoding
5. Send to client

**Task: Change tick rate to 30 Hz**

1. Update `SERVER_TICK_MS` in `src/shared/constants.ts`
2. Update `defaultConfig.game.loop.tickMs` in `src/server/index.ts`
3. Update game simulation step dt calculations

**Task: Add a new event type**

1. Add to `ServerEvent` union in `src/server/events/types.ts`
2. Emit in appropriate service
3. Handle in composition root with `eventBus.on()`

---

## Summary Checklist

After this walkthrough, you should understand:

- [ ] How the server boots and wires dependencies
- [ ] Session lifecycle (create → join → ready → playing → finished)
- [ ] Game loop at 60 Hz with physics simulation
- [ ] How WebRTC data channels carry game data
- [ ] Lag compensation via historical state and RTT
- [ ] Event-driven architecture with EventBus
- [ ] Result type for error handling
- [ ] HTTP API for session management
- [ ] WebSocket signaling for WebRTC setup
- [ ] Where to add new features/endpoints

If you can answer these questions, you're ready to contribute:
1. What happens when a guest joins a session?
2. How does lag compensation work?
3. What are the 3 data channels used for?
4. How does the game loop run?
5. Why do we use an event bus instead of calling services directly?

---

## Useful Resources

- **Bun Documentation**: https://bun.sh/docs
- **WebRTC Concepts**: https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API
- **werift Library**: https://github.com/nariyu/werift (WebRTC implementation)
- **TypeScript Handbook**: https://www.typescriptlang.org/docs/

---

**Last Updated**: 2025-12-29
