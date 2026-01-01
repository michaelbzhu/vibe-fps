# In-Browser Map Editor (Potential Future Feature)

## Motivation

### The Problem: Manual Map Creation

Currently, maps are created by manually editing JSON files:

```json
{
  "collider": {
    "type": "aabb",
    "min": { "x": -2, "y": 0, "z": -2 },
    "max": { "x": 2, "y": 1.5, "z": 2 }
  }
}
```

This approach has significant drawbacks:

1. **Slow Iteration**: Change JSON → reload game → check result → repeat
2. **No Visual Feedback**: Hard to visualize coordinates without seeing them
3. **Error Prone**: Typos, wrong axes, overlapping geometry
4. **No Community Content**: Players can't easily create custom maps
5. **Professional Disadvantage**: Competing games (Krunker, Fortnite Creative) have editors

### The Solution: Visual Map Editor

A browser-based editor that:
- Renders the map in real-time using existing THREE.js infrastructure
- Provides drag-and-drop placement of colliders and props
- Offers transform gizmos (move, rotate, scale)
- Exports valid JSON map files
- Allows test-play directly in the editor

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                     Map Editor UI                            │
├──────────────┬──────────────────────────┬───────────────────┤
│   Toolbar    │      3D Viewport         │   Properties      │
│              │                          │   Panel           │
│  [Select]    │   ┌────────────────┐     │                   │
│  [Move]      │   │                │     │   Position:       │
│  [Rotate]    │   │    Scene       │     │   x: [-2    ]     │
│  [Scale]     │   │                │     │   y: [0     ]     │
│              │   │   [Gizmo]      │     │   z: [-2    ]     │
│  ──────────  │   │       ↑        │     │                   │
│  Primitives: │   │    [Box]       │     │   Size:           │
│  [Box]       │   │                │     │   w: [4     ]     │
│  [Ramp]      │   └────────────────┘     │   h: [1.5   ]     │
│  [Cylinder]  │                          │   d: [4     ]     │
│              │                          │                   │
│  Props:      │                          │   Tag:            │
│  [Tree]      │                          │   [center-cover]  │
│  [Barrel]    │                          │                   │
│  [Rock]      │                          │   [Delete]        │
├──────────────┴──────────────────────────┴───────────────────┤
│  [Export JSON]  [Import JSON]  [Test Play]  [Save to Cloud] │
└─────────────────────────────────────────────────────────────┘
```

### Component Breakdown

| Component | Responsibility |
|-----------|----------------|
| **EditorState** | Current map data, selection, undo/redo history |
| **Viewport** | THREE.js scene with editor camera controls |
| **TransformGizmo** | Visual handles for move/rotate/scale |
| **Toolbar** | Tool selection and primitive spawning |
| **PropertiesPanel** | Edit selected object's numeric properties |
| **Exporter** | Serialize state to valid MapData JSON |

---

## Implementation Guide

### Step 1: Editor State Management

Create `src/client/editor/EditorState.ts`:

```typescript
import type { MapData, CollisionObject, VisualProp, SpawnRegion } from "../../shared/maps/types";

export type EditorTool = "select" | "move" | "rotate" | "scale";

export interface EditorSelection {
  type: "collider" | "prop" | "spawn";
  index: number;
}

export interface HistoryEntry {
  mapData: MapData;
  description: string;
}

export class EditorState {
  private mapData: MapData;
  private selection: EditorSelection | null = null;
  private currentTool: EditorTool = "select";
  private history: HistoryEntry[] = [];
  private historyIndex = -1;
  private listeners: Set<() => void> = new Set();

  constructor(initialMap?: MapData) {
    this.mapData = initialMap ?? this.createEmptyMap();
    this.pushHistory("Initial state");
  }

  private createEmptyMap(): MapData {
    return {
      name: "Untitled Map",
      version: 1,
      bounds: {
        min: { x: -20, y: 0, z: -20 },
        max: { x: 20, y: 10, z: 20 },
      },
      colliders: [
        // Default floor
        {
          collider: {
            type: "aabb",
            min: { x: -20, y: -1, z: -20 },
            max: { x: 20, y: 0, z: 20 },
          },
          tag: "floor",
        },
      ],
      spawns: [],
      visuals: [],
    };
  }

  // Getters
  getMapData(): MapData {
    return this.mapData;
  }

  getSelection(): EditorSelection | null {
    return this.selection;
  }

  getCurrentTool(): EditorTool {
    return this.currentTool;
  }

  // Selection
  select(selection: EditorSelection | null): void {
    this.selection = selection;
    this.notify();
  }

  setTool(tool: EditorTool): void {
    this.currentTool = tool;
    this.notify();
  }

  // Mutations (with history)
  addCollider(collider: CollisionObject): void {
    this.mapData.colliders.push(collider);
    this.pushHistory(`Add ${collider.tag ?? "collider"}`);
    this.notify();
  }

  updateCollider(index: number, updates: Partial<CollisionObject>): void {
    const collider = this.mapData.colliders[index];
    if (collider) {
      Object.assign(collider, updates);
      this.pushHistory(`Update collider ${index}`);
      this.notify();
    }
  }

  deleteCollider(index: number): void {
    this.mapData.colliders.splice(index, 1);
    if (this.selection?.type === "collider" && this.selection.index === index) {
      this.selection = null;
    }
    this.pushHistory(`Delete collider ${index}`);
    this.notify();
  }

  addProp(prop: VisualProp): void {
    if (!this.mapData.visuals) this.mapData.visuals = [];
    this.mapData.visuals.push(prop);
    this.pushHistory(`Add prop ${prop.model}`);
    this.notify();
  }

  addSpawn(spawn: SpawnRegion): void {
    this.mapData.spawns.push(spawn);
    this.pushHistory("Add spawn");
    this.notify();
  }

  // History
  private pushHistory(description: string): void {
    // Truncate any redo history
    this.history = this.history.slice(0, this.historyIndex + 1);
    
    // Deep clone current state
    this.history.push({
      mapData: JSON.parse(JSON.stringify(this.mapData)),
      description,
    });
    this.historyIndex = this.history.length - 1;
    
    // Limit history size
    if (this.history.length > 50) {
      this.history.shift();
      this.historyIndex--;
    }
  }

  undo(): void {
    if (this.historyIndex > 0) {
      this.historyIndex--;
      this.mapData = JSON.parse(JSON.stringify(this.history[this.historyIndex]!.mapData));
      this.selection = null;
      this.notify();
    }
  }

  redo(): void {
    if (this.historyIndex < this.history.length - 1) {
      this.historyIndex++;
      this.mapData = JSON.parse(JSON.stringify(this.history[this.historyIndex]!.mapData));
      this.selection = null;
      this.notify();
    }
  }

  canUndo(): boolean {
    return this.historyIndex > 0;
  }

  canRedo(): boolean {
    return this.historyIndex < this.history.length - 1;
  }

  // Subscriptions
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  // Import/Export
  exportJSON(): string {
    return JSON.stringify(this.mapData, null, 2);
  }

  importJSON(json: string): void {
    try {
      const data = JSON.parse(json) as MapData;
      // Basic validation
      if (!data.name || !data.colliders || !data.spawns) {
        throw new Error("Invalid map format");
      }
      this.mapData = data;
      this.pushHistory("Import map");
      this.notify();
    } catch (e) {
      throw new Error(`Failed to import map: ${e}`);
    }
  }
}
```

### Step 2: Editor Viewport with THREE.js

Create `src/client/editor/EditorViewport.tsx`:

```tsx
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls";
import { TransformControls } from "three/examples/jsm/controls/TransformControls";
import type { EditorState, EditorSelection } from "./EditorState";
import type { CollisionObject } from "../../shared/maps/types";

interface EditorViewportProps {
  state: EditorState;
}

export function EditorViewport({ state }: EditorViewportProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    transformControls: TransformControls;
    meshMap: Map<string, THREE.Object3D>;
  } | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Initialize THREE.js
    const container = containerRef.current;
    const width = container.clientWidth;
    const height = container.clientHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x1a1a2e);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 1000);
    camera.position.set(15, 15, 15);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    container.appendChild(renderer.domElement);

    // Grid helper
    const grid = new THREE.GridHelper(40, 40, 0x444444, 0x222222);
    scene.add(grid);

    // Axis helper
    const axes = new THREE.AxesHelper(5);
    scene.add(axes);

    // Lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambient);
    const sun = new THREE.DirectionalLight(0xffffff, 0.8);
    sun.position.set(10, 20, 10);
    scene.add(sun);

    // Orbit controls (camera movement)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    // Transform controls (gizmos)
    const transformControls = new TransformControls(camera, renderer.domElement);
    transformControls.addEventListener("dragging-changed", (event) => {
      controls.enabled = !event.value;
    });
    scene.add(transformControls);

    // Store references
    sceneRef.current = {
      scene,
      camera,
      renderer,
      controls,
      transformControls,
      meshMap: new Map(),
    };

    // Animation loop
    let animationId: number;
    const animate = () => {
      animationId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    // Cleanup
    return () => {
      cancelAnimationFrame(animationId);
      container.removeChild(renderer.domElement);
      renderer.dispose();
    };
  }, []);

  // Sync map data to scene
  useEffect(() => {
    const unsubscribe = state.subscribe(() => {
      if (!sceneRef.current) return;
      rebuildScene();
    });

    rebuildScene();
    return unsubscribe;
  }, [state]);

  function rebuildScene() {
    if (!sceneRef.current) return;
    const { scene, meshMap, transformControls } = sceneRef.current;

    // Clear existing meshes
    for (const mesh of meshMap.values()) {
      scene.remove(mesh);
    }
    meshMap.clear();

    const mapData = state.getMapData();

    // Create collider meshes
    mapData.colliders.forEach((obj, index) => {
      const mesh = createColliderMesh(obj, index);
      if (mesh) {
        scene.add(mesh);
        meshMap.set(`collider-${index}`, mesh);
      }
    });

    // Update selection
    const selection = state.getSelection();
    if (selection) {
      const key = `${selection.type}-${selection.index}`;
      const selectedMesh = meshMap.get(key);
      if (selectedMesh) {
        transformControls.attach(selectedMesh);
        
        // Set gizmo mode based on current tool
        const tool = state.getCurrentTool();
        if (tool === "move") transformControls.setMode("translate");
        else if (tool === "rotate") transformControls.setMode("rotate");
        else if (tool === "scale") transformControls.setMode("scale");
      }
    } else {
      transformControls.detach();
    }
  }

  function createColliderMesh(obj: CollisionObject, index: number): THREE.Object3D | null {
    const { collider } = obj;
    let mesh: THREE.Mesh;

    if (collider.type === "aabb") {
      const size = {
        x: collider.max.x - collider.min.x,
        y: collider.max.y - collider.min.y,
        z: collider.max.z - collider.min.z,
      };
      const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
      const mat = new THREE.MeshStandardMaterial({
        color: obj.tag === "floor" ? 0x444444 : 0x00aa88,
        transparent: true,
        opacity: 0.8,
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        collider.min.x + size.x / 2,
        collider.min.y + size.y / 2,
        collider.min.z + size.z / 2
      );
    } else if (collider.type === "ramp") {
      // Simplified ramp visualization
      const geo = new THREE.BoxGeometry(
        collider.size.x,
        collider.size.y,
        collider.size.z
      );
      const mat = new THREE.MeshStandardMaterial({
        color: 0xaa8800,
        transparent: true,
        opacity: 0.8,
      });
      mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(
        collider.base.x + collider.size.x / 2,
        collider.base.y + collider.size.y / 2,
        collider.base.z + collider.size.z / 2
      );
    } else {
      return null;
    }

    // Add wireframe
    const wireGeo = new THREE.EdgesGeometry(mesh.geometry);
    const wireMat = new THREE.LineBasicMaterial({ color: 0x000000 });
    const wireframe = new THREE.LineSegments(wireGeo, wireMat);
    mesh.add(wireframe);

    // Store metadata for picking
    mesh.userData = { type: "collider", index };

    return mesh;
  }

  // Handle clicks for selection
  function handleClick(event: React.MouseEvent) {
    if (!sceneRef.current || !containerRef.current) return;
    
    const { scene, camera } = sceneRef.current;
    const rect = containerRef.current.getBoundingClientRect();
    
    const mouse = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1
    );

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, camera);

    const intersects = raycaster.intersectObjects(scene.children, true);
    
    for (const intersect of intersects) {
      let obj = intersect.object;
      // Walk up to find mesh with userData
      while (obj && !obj.userData?.type) {
        obj = obj.parent!;
      }
      
      if (obj?.userData?.type === "collider") {
        state.select({
          type: "collider",
          index: obj.userData.index,
        });
        return;
      }
    }

    // Clicked nothing - deselect
    state.select(null);
  }

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%", cursor: "crosshair" }}
      onClick={handleClick}
    />
  );
}
```

### Step 3: Toolbar Component

Create `src/client/editor/Toolbar.tsx`:

```tsx
import type { EditorState, EditorTool } from "./EditorState";

interface ToolbarProps {
  state: EditorState;
}

export function Toolbar({ state }: ToolbarProps) {
  const tools: { id: EditorTool; label: string; icon: string }[] = [
    { id: "select", label: "Select", icon: "🔍" },
    { id: "move", label: "Move", icon: "↔️" },
    { id: "rotate", label: "Rotate", icon: "🔄" },
    { id: "scale", label: "Scale", icon: "⤢" },
  ];

  const currentTool = state.getCurrentTool();

  function addBox() {
    state.addCollider({
      collider: {
        type: "aabb",
        min: { x: -1, y: 0, z: -1 },
        max: { x: 1, y: 2, z: 1 },
      },
      tag: "box",
    });
  }

  function addRamp() {
    state.addCollider({
      collider: {
        type: "ramp",
        base: { x: 0, y: 0, z: 0 },
        size: { x: 3, y: 1, z: 2 },
        direction: "x+",
      },
      tag: "ramp",
    });
  }

  function addSpawn(team: number) {
    state.addSpawn({
      team,
      bounds: {
        min: { x: team === 0 ? -15 : 10, y: 0, z: -2 },
        max: { x: team === 0 ? -10 : 15, y: 0, z: 2 },
      },
      yaw: team === 0 ? 0 : Math.PI,
    });
  }

  return (
    <div className="toolbar">
      <div className="tool-section">
        <h4>Tools</h4>
        {tools.map((tool) => (
          <button
            key={tool.id}
            className={currentTool === tool.id ? "active" : ""}
            onClick={() => state.setTool(tool.id)}
            title={tool.label}
          >
            {tool.icon}
          </button>
        ))}
      </div>

      <div className="tool-section">
        <h4>Add Collider</h4>
        <button onClick={addBox}>📦 Box</button>
        <button onClick={addRamp}>📐 Ramp</button>
      </div>

      <div className="tool-section">
        <h4>Spawns</h4>
        <button onClick={() => addSpawn(0)}>🔵 Team 0</button>
        <button onClick={() => addSpawn(1)}>🔴 Team 1</button>
      </div>

      <div className="tool-section">
        <h4>History</h4>
        <button onClick={() => state.undo()} disabled={!state.canUndo()}>
          ↩️ Undo
        </button>
        <button onClick={() => state.redo()} disabled={!state.canRedo()}>
          ↪️ Redo
        </button>
      </div>
    </div>
  );
}
```

### Step 4: Properties Panel

Create `src/client/editor/PropertiesPanel.tsx`:

```tsx
import { useState, useEffect } from "react";
import type { EditorState } from "./EditorState";

interface PropertiesPanelProps {
  state: EditorState;
}

export function PropertiesPanel({ state }: PropertiesPanelProps) {
  const [, forceUpdate] = useState({});

  useEffect(() => {
    return state.subscribe(() => forceUpdate({}));
  }, [state]);

  const selection = state.getSelection();
  const mapData = state.getMapData();

  if (!selection) {
    return (
      <div className="properties-panel">
        <h3>Properties</h3>
        <p className="hint">Select an object to edit its properties</p>
        
        <h4>Map Settings</h4>
        <label>
          Name:
          <input
            type="text"
            value={mapData.name}
            onChange={(e) => {
              mapData.name = e.target.value;
              forceUpdate({});
            }}
          />
        </label>
      </div>
    );
  }

  if (selection.type === "collider") {
    const collider = mapData.colliders[selection.index];
    if (!collider) return null;

    const { collider: col } = collider;

    if (col.type === "aabb") {
      return (
        <div className="properties-panel">
          <h3>AABB Collider</h3>

          <label>
            Tag:
            <input
              type="text"
              value={collider.tag ?? ""}
              onChange={(e) => {
                state.updateCollider(selection.index, { tag: e.target.value });
              }}
            />
          </label>

          <h4>Min Position</h4>
          <Vec3Input
            value={col.min}
            onChange={(v) => {
              col.min = v;
              state.updateCollider(selection.index, { collider: col });
            }}
          />

          <h4>Max Position</h4>
          <Vec3Input
            value={col.max}
            onChange={(v) => {
              col.max = v;
              state.updateCollider(selection.index, { collider: col });
            }}
          />

          <button
            className="delete-btn"
            onClick={() => state.deleteCollider(selection.index)}
          >
            🗑️ Delete
          </button>
        </div>
      );
    }

    if (col.type === "ramp") {
      return (
        <div className="properties-panel">
          <h3>Ramp Collider</h3>

          <label>
            Tag:
            <input
              type="text"
              value={collider.tag ?? ""}
              onChange={(e) => {
                state.updateCollider(selection.index, { tag: e.target.value });
              }}
            />
          </label>

          <label>
            Direction:
            <select
              value={col.direction}
              onChange={(e) => {
                col.direction = e.target.value as "x+" | "x-" | "z+" | "z-";
                state.updateCollider(selection.index, { collider: col });
              }}
            >
              <option value="x+">X+ (rises in +X)</option>
              <option value="x-">X- (rises in -X)</option>
              <option value="z+">Z+ (rises in +Z)</option>
              <option value="z-">Z- (rises in -Z)</option>
            </select>
          </label>

          <h4>Base Position</h4>
          <Vec3Input
            value={col.base}
            onChange={(v) => {
              col.base = v;
              state.updateCollider(selection.index, { collider: col });
            }}
          />

          <h4>Size</h4>
          <Vec3Input
            value={col.size}
            onChange={(v) => {
              col.size = v;
              state.updateCollider(selection.index, { collider: col });
            }}
            labels={["Width", "Height", "Depth"]}
          />

          <button
            className="delete-btn"
            onClick={() => state.deleteCollider(selection.index)}
          >
            🗑️ Delete
          </button>
        </div>
      );
    }
  }

  return null;
}

// Helper component for Vec3 input
function Vec3Input({
  value,
  onChange,
  labels = ["X", "Y", "Z"],
}: {
  value: { x: number; y: number; z: number };
  onChange: (v: { x: number; y: number; z: number }) => void;
  labels?: [string, string, string];
}) {
  return (
    <div className="vec3-input">
      <label>
        {labels[0]}:
        <input
          type="number"
          step="0.1"
          value={value.x}
          onChange={(e) => onChange({ ...value, x: parseFloat(e.target.value) || 0 })}
        />
      </label>
      <label>
        {labels[1]}:
        <input
          type="number"
          step="0.1"
          value={value.y}
          onChange={(e) => onChange({ ...value, y: parseFloat(e.target.value) || 0 })}
        />
      </label>
      <label>
        {labels[2]}:
        <input
          type="number"
          step="0.1"
          value={value.z}
          onChange={(e) => onChange({ ...value, z: parseFloat(e.target.value) || 0 })}
        />
      </label>
    </div>
  );
}
```

### Step 5: Main Editor Component

Create `src/client/editor/MapEditor.tsx`:

```tsx
import { useState, useMemo } from "react";
import { EditorState } from "./EditorState";
import { EditorViewport } from "./EditorViewport";
import { Toolbar } from "./Toolbar";
import { PropertiesPanel } from "./PropertiesPanel";
import "./MapEditor.css";

export function MapEditor() {
  const editorState = useMemo(() => new EditorState(), []);
  const [showExport, setShowExport] = useState(false);
  const [exportedJSON, setExportedJSON] = useState("");

  function handleExport() {
    const json = editorState.exportJSON();
    setExportedJSON(json);
    setShowExport(true);
  }

  function handleImport() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json";
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const text = await file.text();
        try {
          editorState.importJSON(text);
        } catch (err) {
          alert(`Import failed: ${err}`);
        }
      }
    };
    input.click();
  }

  function handleDownload() {
    const blob = new Blob([exportedJSON], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${editorState.getMapData().name.replace(/\s+/g, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="map-editor">
      <div className="editor-header">
        <h1>🗺️ Map Editor</h1>
        <div className="header-actions">
          <button onClick={handleImport}>📂 Import</button>
          <button onClick={handleExport}>💾 Export</button>
          <button onClick={() => window.open("/play", "_blank")}>
            🎮 Test Play
          </button>
        </div>
      </div>

      <div className="editor-main">
        <Toolbar state={editorState} />
        <div className="viewport-container">
          <EditorViewport state={editorState} />
        </div>
        <PropertiesPanel state={editorState} />
      </div>

      {showExport && (
        <div className="modal-overlay" onClick={() => setShowExport(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>Export Map</h2>
            <textarea readOnly value={exportedJSON} rows={20} />
            <div className="modal-actions">
              <button onClick={handleDownload}>⬇️ Download JSON</button>
              <button onClick={() => navigator.clipboard.writeText(exportedJSON)}>
                📋 Copy to Clipboard
              </button>
              <button onClick={() => setShowExport(false)}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
```

### Step 6: Editor Styles

Create `src/client/editor/MapEditor.css`:

```css
.map-editor {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #1a1a2e;
  color: #eee;
}

.editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.5rem 1rem;
  background: #16213e;
  border-bottom: 1px solid #0f3460;
}

.editor-header h1 {
  margin: 0;
  font-size: 1.2rem;
}

.header-actions {
  display: flex;
  gap: 0.5rem;
}

.editor-main {
  display: flex;
  flex: 1;
  overflow: hidden;
}

.toolbar {
  width: 180px;
  padding: 1rem;
  background: #16213e;
  border-right: 1px solid #0f3460;
  overflow-y: auto;
}

.toolbar h4 {
  margin: 1rem 0 0.5rem;
  font-size: 0.8rem;
  text-transform: uppercase;
  color: #888;
}

.toolbar button {
  display: block;
  width: 100%;
  padding: 0.5rem;
  margin-bottom: 0.25rem;
  background: #0f3460;
  border: none;
  border-radius: 4px;
  color: #eee;
  cursor: pointer;
  text-align: left;
}

.toolbar button:hover {
  background: #1a4a8a;
}

.toolbar button.active {
  background: #e94560;
}

.viewport-container {
  flex: 1;
  position: relative;
}

.properties-panel {
  width: 250px;
  padding: 1rem;
  background: #16213e;
  border-left: 1px solid #0f3460;
  overflow-y: auto;
}

.properties-panel h3 {
  margin-top: 0;
}

.properties-panel label {
  display: block;
  margin-bottom: 0.5rem;
}

.properties-panel input,
.properties-panel select {
  width: 100%;
  padding: 0.4rem;
  background: #0f3460;
  border: 1px solid #1a4a8a;
  border-radius: 4px;
  color: #eee;
  margin-top: 0.2rem;
}

.vec3-input {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.5rem;
}

.vec3-input input {
  width: 100%;
}

.delete-btn {
  margin-top: 1rem;
  background: #e94560 !important;
}

.hint {
  color: #666;
  font-style: italic;
}

.modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal {
  background: #16213e;
  padding: 1.5rem;
  border-radius: 8px;
  width: 600px;
  max-height: 80vh;
  overflow: auto;
}

.modal textarea {
  width: 100%;
  background: #0a0a15;
  color: #0f0;
  font-family: monospace;
  font-size: 0.8rem;
  border: 1px solid #0f3460;
  border-radius: 4px;
  padding: 0.5rem;
}

.modal-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
  justify-content: flex-end;
}
```

---

## Keyboard Shortcuts

Add to `EditorViewport.tsx`:

```typescript
useEffect(() => {
  function handleKeyDown(e: KeyboardEvent) {
    // Tool shortcuts
    if (e.key === "q") state.setTool("select");
    if (e.key === "w") state.setTool("move");
    if (e.key === "e") state.setTool("rotate");
    if (e.key === "r") state.setTool("scale");
    
    // Undo/Redo
    if (e.key === "z" && (e.ctrlKey || e.metaKey)) {
      if (e.shiftKey) state.redo();
      else state.undo();
    }
    
    // Delete
    if (e.key === "Delete" || e.key === "Backspace") {
      const sel = state.getSelection();
      if (sel?.type === "collider") {
        state.deleteCollider(sel.index);
      }
    }
    
    // Duplicate
    if (e.key === "d" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      const sel = state.getSelection();
      if (sel?.type === "collider") {
        const original = state.getMapData().colliders[sel.index];
        if (original) {
          const clone = JSON.parse(JSON.stringify(original));
          // Offset position slightly
          if (clone.collider.type === "aabb") {
            clone.collider.min.x += 1;
            clone.collider.max.x += 1;
          }
          state.addCollider(clone);
        }
      }
    }
  }

  window.addEventListener("keydown", handleKeyDown);
  return () => window.removeEventListener("keydown", handleKeyDown);
}, [state]);
```

---

## Test Play Integration

To test the map directly:

```typescript
// In MapEditor.tsx
function handleTestPlay() {
  // Store map in sessionStorage for the game to load
  const json = editorState.exportJSON();
  sessionStorage.setItem("testMap", json);
  
  // Open game in new tab with test mode flag
  window.open("/play?testMap=true", "_blank");
}

// In game initialization (App.tsx or similar)
useEffect(() => {
  const testMapJson = sessionStorage.getItem("testMap");
  if (testMapJson && new URLSearchParams(location.search).has("testMap")) {
    const mapData = JSON.parse(testMapJson);
    loadMap(mapData);
    sessionStorage.removeItem("testMap");
  }
}, []);
```

---

## Future Enhancements

| Feature | Description | Complexity |
|---------|-------------|------------|
| **Snap to Grid** | Hold Shift to snap to 0.5 unit grid | Low |
| **Multi-select** | Shift+click to select multiple | Medium |
| **Prefabs** | Save/load groups of objects | Medium |
| **Cloud Save** | Store maps in database | Medium |
| **Collaborative** | Real-time multiplayer editing | High |
| **Terrain Painting** | Heightmap-based terrain | High |

---

## References

- [THREE.js TransformControls](https://threejs.org/docs/#examples/en/controls/TransformControls)
- [Krunker Map Editor](https://krunker.io/editor.html) - Reference implementation
- [Fortnite Creative](https://www.epicgames.com/fortnite/creative) - Advanced example
