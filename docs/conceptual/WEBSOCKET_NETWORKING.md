# WebSocket Networking Architecture

## Overview

This document explains the WebSocket networking layer used for signaling and session management. WebSockets handle the **control plane** (session state, WebRTC signaling), while WebRTC data channels handle the **data plane** (game inputs, state snapshots).

```
┌─────────────────────────────────────────────────────────────────┐
│                        Client                                   │
├─────────────────────────────────────────────────────────────────┤
│  WebSocket Connection              WebRTC Data Channels         │
│  ├─ Session state changes          ├─ Input frames (unreliable) │
│  ├─ WebRTC signaling (SDP/ICE)     └─ State snapshots (unreliable)│
│  └─ Player join/leave events                                    │
└─────────────────────────────────────────────────────────────────┘
                    │                           │
                    ▼                           ▼
┌─────────────────────────────────────────────────────────────────┐
│                        Server                                   │
├─────────────────────────────────────────────────────────────────┤
│  WsConnectionStore                 RtcService                   │
│  ├─ Maps sessionId+playerId → ws   ├─ Manages peer connections  │
│  └─ Broadcasts to sessions         └─ Handles signaling         │
└─────────────────────────────────────────────────────────────────┘
```

---

## Connection Lifecycle

### 1. WebSocket Upgrade (HTTP → WebSocket)

The client initiates a WebSocket connection to join a session:

```
GET /ws/session/{sessionId}?playerId={playerId}
Upgrade: websocket
```

#### Upgrade Handler Responsibilities

The upgrade handler (`createWsUpgradeHandler`) validates **before** the connection is established:

```typescript
// src/server/ws/handlers.ts
export function createWsUpgradeHandler(deps: WsHandlerDeps) {
  const { sessionService } = deps;

  return function fetch(req, server) {
    // 1. Parse URL for sessionId and playerId
    // 2. Validate session exists → 404 if not
    // 3. Validate player belongs to session → 403 if not
    // 4. Upgrade connection if valid
  };
}
```

**Why validate in the upgrade handler?**

| Approach | HTTP Response | Client Experience |
|----------|---------------|-------------------|
| Validate in upgrade | Proper 4xx/5xx codes | Clear error messages |
| Validate in open() | 101 Switching Protocols, then close | Confusing close event |

Early validation provides proper HTTP semantics and clearer error handling.

### 2. Connection Open

After successful upgrade, the `open()` handler:

1. Registers the connection in `WsConnectionStore`
2. Sends current session state to the client

```typescript
open(ws: ServerWebSocket<WsData>) {
  const { sessionId, playerId } = ws.data;
  
  // Already validated in upgrade handler
  wsConnectionStore.addConnection(sessionId, playerId, ws);
  
  const session = sessionService.getSession(sessionId)!;
  ws.send(JSON.stringify({ type: "state_change", state: session.state }));
}
```

### 3. Message Handling

WebSocket messages are used for **WebRTC signaling only**:

| Message Type | Direction | Purpose |
|--------------|-----------|---------|
| `signal_offer` | Client → Server | SDP offer for WebRTC connection |
| `signal_answer` | Server → Client | SDP answer response |
| `signal_ice` | Bidirectional | ICE candidate exchange |

```typescript
async message(ws: ServerWebSocket<WsData>, message: string | Buffer) {
  const data = JSON.parse(message.toString()) as WsMessage;
  
  if (data.type === "signal_offer") {
    const result = await rtcService.handleOffer(sessionId, playerId, data.sdp);
    ws.send(JSON.stringify({ type: "signal_answer", sdp: result.value }));
  } else if (data.type === "signal_ice") {
    await rtcService.handleIceCandidate(playerId, data.candidate);
  }
}
```

### 4. Connection Close

The `close()` handler performs cleanup:

1. Remove from `WsConnectionStore`
2. Stop any running game instance
3. Notify remaining player of forfeit
4. Update session state
5. Cleanup RTC peer connection

---

## Key Types

### WsData

Metadata attached to each WebSocket connection:

```typescript
// src/server/ws/connection-store.ts
interface WsData {
  sessionId: string;  // Which session this connection belongs to
  playerId: string;   // Which player owns this connection
}
```

This data is set during the upgrade and accessible via `ws.data` in all handlers.

### WsHandlerDeps

Dependencies injected into WebSocket handlers:

```typescript
// src/server/ws/handlers.ts
interface WsHandlerDeps {
  sessionService: SessionService;      // Session/player lookup and management
  gameService: GameService;            // Game instance control
  rtcService: RtcService;              // WebRTC signaling
  wsConnectionStore: WsConnectionStore; // Connection registry
}
```

### WsConnectionStore

Registry mapping sessions and players to their WebSocket connections:

```typescript
// src/server/ws/connection-store.ts
class WsConnectionStore {
  // Map<sessionId, Map<playerId, WebSocket>>
  private connections = new Map<string, Map<string, ServerWebSocket<WsData>>>();
  
  addConnection(sessionId, playerId, ws): void;
  removeConnection(sessionId, playerId): void;
  getConnection(sessionId, playerId): ServerWebSocket | undefined;
  sendToPlayer(sessionId, playerId, message): void;
  broadcastToSession(sessionId, message): void;
}
```

---

## Message Flow Diagrams

### Session Join Flow

```
Client                          Server
  │                               │
  │  POST /api/session/join       │
  │──────────────────────────────►│
  │                               │  Create player, add to session
  │  { playerId, sessionId }      │
  │◄──────────────────────────────│
  │                               │
  │  WS /ws/session/{id}?playerId │
  │──────────────────────────────►│
  │                               │  Validate session & player (upgrade handler)
  │  101 Switching Protocols      │
  │◄──────────────────────────────│
  │                               │  Register connection (open handler)
  │  { type: "state_change" }     │
  │◄──────────────────────────────│
  │                               │
```

### WebRTC Signaling Flow

```
Client                          Server
  │                               │
  │  { type: "signal_offer" }     │
  │──────────────────────────────►│
  │                               │  rtcService.handleOffer()
  │  { type: "signal_answer" }    │
  │◄──────────────────────────────│
  │                               │
  │  { type: "signal_ice" }       │
  │──────────────────────────────►│
  │                               │  rtcService.handleIceCandidate()
  │                               │
  │         WebRTC Connected      │
  │◄ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─►│
  │                               │
```

### Disconnect/Forfeit Flow

```
Client A                        Server                        Client B
  │                               │                               │
  │  [Connection closes]          │                               │
  ├──────────────────────────────►│                               │
  │                               │  Stop game instance           │
  │                               │  Update session state         │
  │                               │  Cleanup RTC                  │
  │                               │                               │
  │                               │  { type: "state_change",      │
  │                               │    state: "finished" }        │
  │                               │──────────────────────────────►│
  │                               │                               │
```

---

## Design Decisions

### Why Two Transports?

| Transport | Use Case | Reliability | Latency |
|-----------|----------|-------------|---------|
| WebSocket | Signaling, state changes | Reliable (TCP) | Higher |
| WebRTC DataChannel | Game data | Unreliable (UDP-like) | Lower |

Game inputs and state snapshots need low latency more than reliability. Occasional packet loss is acceptable—the next snapshot will correct any drift. Session state changes must be reliable.

### Why Validate in Upgrade Handler?

1. **Proper HTTP semantics**: Return 404/403 before upgrading
2. **Resource efficiency**: Don't allocate WebSocket resources for invalid requests
3. **Clear error handling**: Client receives standard HTTP error responses
4. **Simpler open() handler**: No need for error paths that close immediately

### Why Dependency Injection?

The `WsHandlerDeps` pattern enables:

1. **Testability**: Mock services in unit tests
2. **Composition**: Wire dependencies in one place (`src/server/index.ts`)
3. **Flexibility**: Swap implementations without changing handler code

---

## Related Documentation

- [Client-Side Interpolation and Prediction](./CLIENT_SIDE_INTERPOLATION_PREDICTION.md) - How game state is synchronized
- [Historical State and Lag Compensation](./HISTORICAL_STATE_AND_LAG_COMP.md) - Server-side state management
- [Backend Architecture](../BACKEND_ARCHITECTURE.md) - Overall server structure
