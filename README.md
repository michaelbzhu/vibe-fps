# Vibe FPS

A vibe coded multiplayer first-person shooter game built with Bun, Three.js, and WebRTC. 99% of code written by AI over the course of 2 days.

### Gameplay

https://github.com/user-attachments/assets/1f2cfbc0-a817-4ed4-bc8e-34970b686bb1



### Installation


1. Install dependencies (and setup husky pre-commit hooks):
```bash
bun install
```

2. Start the development server:
```bash
bun run dev
```

The application will be available at `http://localhost:3000`.

The built assets will be in the `dist/` directory.

## Backend Architecture

The backend is built with Bun's native HTTP server and WebSocket support, handling real-time multiplayer game state synchronization.

### Structure

```
src/server/
├── index.ts              # Server entry point
├── http/                 # HTTP request handlers
├── ws/                   # WebSocket connection management
├── rtc/                  # WebRTC peer-to-peer networking
├── events/               # Event system for game logic
├── game/                 # Game state and mechanics
├── session/              # Player session management
├── infra/                # Infrastructure utilities
├── interfaces/           # TypeScript interfaces
├── types/                # Type definitions
├── expiry-sweep.ts       # Session cleanup utilities
└── __tests__/            # Server tests
```

### Key Components

- **HTTP Server**: Handles initial connections and serves the frontend
- **WebSocket**: Real-time bidirectional communication for game events
- **RTC (WebRTC)**: Peer-to-peer networking for low-latency gameplay
- **Game State**: Manages players, weapons, physics, and map state
- **Session Management**: Tracks active players and their game sessions
- **Event System**: Decoupled event handling for game actions

## Frontend Architecture

The frontend is built with React and Three.js for rendering a 3D multiplayer game environment.

### Structure

```
src/client/
├── App.tsx               # Root React component
├── render/               # Three.js rendering engine
├── input/                # Keyboard/mouse input handling
├── net/                  # Network communication (WebSocket/RTC)
├── state/                # Client-side game state management
├── ui/                   # React UI components
├── hooks/                # Custom React hooks
├── utils/                # Utility functions
└── assets/               # Game assets (textures, models)
```

### Key Components

- **Three.js Renderer**: Handles 3D scene rendering with camera, lighting, and models
- **Input System**: Captures player input and sends to server
- **Network Layer**: Manages WebSocket and WebRTC connections
- **Game State**: Local representation of game world for client prediction
- **UI Components**: HUD, menus, and player information displays

## Shared Code

```
src/shared/
├── types.ts              # Shared TypeScript types
├── protocol.ts           # Client-server communication protocol
├── constants.ts          # Game constants (speeds, damages, etc.)
├── physics.ts            # Shared physics calculations
├── math.ts               # Math utilities
├── weapons.ts            # Weapon definitions
├── maps/                 # Map data and layouts
└── __tests__/            # Shared code tests
```

## Code Quality

### Linting and Formatting

This project uses **Biome** for code linting, formatting, and import organization.

#### Available Commands

```bash
# Check for linting and formatting issues
bun run check

# Automatically fix linting and formatting issues
bun run check:fix

# Run TypeScript type checking
bun run typecheck

# Run tests
bun run test
```

### Pre-commit Hooks

This project uses **Husky** for Git pre-commit hooks. The hooks run before each commit to ensure code quality:

```bash
.husky/pre-commit
```

**Pre-commit checks:**
1. **TypeScript Type Checking**: `tsc --noEmit` - Ensures no type errors
2. **Biome CI Check**: `biome ci . --error-on-warnings` - Enforces linting and formatting standards

If either check fails, the commit is blocked. To fix issues:
- Fix type errors directly in your code
- Run `bun run check:fix` to automatically fix linting/formatting issues, then commit again


## Technology Stack

- **Runtime**: Bun
- **Frontend**: React 19, Three.js 0.170
- **Networking**: WebSocket, WebRTC (via Werift)
- **Language**: TypeScript
- **Code Quality**: Biome, Husky, TypeScript
- **Testing**: Bun test
- **Bundler**: Bun's native bundler
