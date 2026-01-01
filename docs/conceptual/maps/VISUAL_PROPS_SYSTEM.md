# Visual Props System

## Motivation

### The Problem: Coupled Physics and Rendering

Currently, every collider in the map is rendered directly:

```typescript
// Current: 1:1 mapping between collision and visuals
for (const aabb of aabbColliders) {
  this.createAABBMesh(aabb, boxMat);  // Every collider = one mesh
}
```

This creates several limitations:

1. **Visual Fidelity**: All obstacles look like gray boxes
2. **Performance**: Complex visual meshes would slow down collision
3. **Art Direction**: Can't add decorative elements (trees, barrels, debris)
4. **Map Variety**: Every map looks the same despite different layouts

### The Solution: Separate Visual and Collision Layers

Production games use **two independent layers**:

| Layer | Purpose | Complexity | Updates |
|-------|---------|------------|---------|
| **Collision** | Physics simulation | Simple primitives | Every tick |
| **Visual** | Rendering | Detailed meshes | Every frame |

A single "crate" object might have:
- **Collision**: Simple AABB `{ min: {0,0,0}, max: {1,1,1} }`
- **Visual**: Detailed 500-polygon mesh with wood texture and normal maps

---

## Architecture

### Data Structure

The `VisualProp` type (already defined in `src/shared/maps/types.ts`):

```typescript
interface VisualProp {
  model: string;           // Model identifier: "crate", "barrel", "tree"
  position: Vec3;          // World position
  rotation?: Vec3;         // Euler angles (radians)
  scale?: Vec3 | number;   // Uniform or per-axis scale
  color?: number;          // Hex color override
  castShadow?: boolean;    // Default: true
  receiveShadow?: boolean; // Default: true
}
```

### Map Data with Props

```json
{
  "name": "Forest Arena",
  "colliders": [
    { "collider": { "type": "aabb", "min": {...}, "max": {...} }, "tag": "rock" }
  ],
  "visuals": [
    { "model": "rock_large", "position": { "x": 5, "y": 0, "z": 3 } },
    { "model": "tree", "position": { "x": -8, "y": 0, "z": 6 }, "scale": 1.5 },
    { "model": "grass_patch", "position": { "x": 0, "y": 0, "z": 0 }, "castShadow": false }
  ]
}
```

---

## Implementation Guide

### Step 1: Create Model Registry

Create `src/client/render/models.ts`:

```typescript
import * as THREE from "three";

export type ModelFactory = (toonGradient: THREE.Texture) => THREE.Object3D;

const modelRegistry: Map<string, ModelFactory> = new Map();

export function registerModel(name: string, factory: ModelFactory): void {
  modelRegistry.set(name, factory);
}

export function createModel(name: string, toonGradient: THREE.Texture): THREE.Object3D | null {
  const factory = modelRegistry.get(name);
  if (!factory) {
    console.warn(`Unknown model: ${name}`);
    return null;
  }
  return factory(toonGradient);
}

// Register built-in models
registerModel("crate", (gradient) => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mat = new THREE.MeshToonMaterial({ color: 0x8B4513, gradientMap: gradient });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
});

registerModel("barrel", (gradient) => {
  const geo = new THREE.CylinderGeometry(0.4, 0.4, 1, 16);
  const mat = new THREE.MeshToonMaterial({ color: 0x654321, gradientMap: gradient });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
});

registerModel("tree", (gradient) => {
  const group = new THREE.Group();
  
  // Trunk
  const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 1.5, 8);
  const trunkMat = new THREE.MeshToonMaterial({ color: 0x4a3728, gradientMap: gradient });
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.75;
  trunk.castShadow = true;
  group.add(trunk);
  
  // Foliage (cone)
  const foliageGeo = new THREE.ConeGeometry(0.8, 2, 8);
  const foliageMat = new THREE.MeshToonMaterial({ color: 0x228B22, gradientMap: gradient });
  const foliage = new THREE.Mesh(foliageGeo, foliageMat);
  foliage.position.y = 2.5;
  foliage.castShadow = true;
  group.add(foliage);
  
  return group;
});

registerModel("rock_small", (gradient) => {
  const geo = new THREE.DodecahedronGeometry(0.3);
  const mat = new THREE.MeshToonMaterial({ color: 0x808080, gradientMap: gradient });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
});

registerModel("rock_large", (gradient) => {
  const geo = new THREE.DodecahedronGeometry(0.8);
  geo.scale(1, 0.6, 1); // Flatten slightly
  const mat = new THREE.MeshToonMaterial({ color: 0x696969, gradientMap: gradient });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
});

registerModel("bush", (gradient) => {
  const geo = new THREE.SphereGeometry(0.5, 8, 6);
  geo.scale(1, 0.7, 1);
  const mat = new THREE.MeshToonMaterial({ color: 0x2E8B57, gradientMap: gradient });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
});

registerModel("grass_patch", (gradient) => {
  // Simple plane with grass color
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.MeshToonMaterial({ 
    color: 0x7CFC00, 
    gradientMap: gradient,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.01; // Slightly above ground to prevent z-fighting
  mesh.receiveShadow = true;
  return mesh;
});

registerModel("sandbag", (gradient) => {
  const geo = new THREE.BoxGeometry(0.8, 0.3, 0.4);
  const mat = new THREE.MeshToonMaterial({ color: 0xC2B280, gradientMap: gradient });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
});
```

### Step 2: Update Renderer to Load Props

Add to `src/client/render/renderer.ts`:

```typescript
import { createModel } from "./models";
import { getCurrentMap } from "../../shared/maps";
import type { VisualProp } from "../../shared/maps/types";

export class GameRenderer {
  // ... existing fields ...
  
  private propGroup: THREE.Group;
  
  constructor(container: HTMLElement) {
    // ... existing code ...
    
    // Create props group
    this.propGroup = new THREE.Group();
    this.scene.add(this.propGroup);
    
    // ... rest of constructor ...
  }
  
  private createWorld(): void {
    // ... existing collider mesh code ...
    
    // Create visual props
    this.createVisualProps();
  }
  
  private createVisualProps(): void {
    const map = getCurrentMap();
    if (!map?.data.visuals) return;
    
    for (const prop of map.data.visuals) {
      this.createProp(prop);
    }
  }
  
  private createProp(prop: VisualProp): void {
    const model = createModel(prop.model, this.toonGradient);
    if (!model) return;
    
    // Position
    model.position.set(prop.position.x, prop.position.y, prop.position.z);
    
    // Rotation
    if (prop.rotation) {
      model.rotation.set(prop.rotation.x, prop.rotation.y, prop.rotation.z);
    }
    
    // Scale
    if (prop.scale !== undefined) {
      if (typeof prop.scale === "number") {
        model.scale.setScalar(prop.scale);
      } else {
        model.scale.set(prop.scale.x, prop.scale.y, prop.scale.z);
      }
    }
    
    // Color override
    if (prop.color !== undefined) {
      model.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mat = child.material as THREE.MeshToonMaterial;
          if (mat.color) {
            mat.color.setHex(prop.color!);
          }
        }
      });
    }
    
    // Shadow settings
    model.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = prop.castShadow !== false;
        child.receiveShadow = prop.receiveShadow !== false;
      }
    });
    
    this.propGroup.add(model);
  }
  
  // Add method to clear and rebuild world (for map changes)
  reloadWorld(): void {
    // Clear existing world geometry
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        (child.material as THREE.Material).dispose();
      }
    }
    
    // Clear props
    while (this.propGroup.children.length > 0) {
      const child = this.propGroup.children[0];
      this.propGroup.remove(child);
    }
    
    // Rebuild
    this.setupEnvironment();
    this.createWorld();
  }
}
```

### Step 3: Add Props to Map Data

Update `arena.json`:

```json
{
  "name": "Arena",
  "version": 1,
  "colliders": [...],
  "spawns": [...],
  "visuals": [
    {
      "model": "tree",
      "position": { "x": -15, "y": 0, "z": -15 },
      "scale": 1.2
    },
    {
      "model": "tree",
      "position": { "x": 15, "y": 0, "z": -15 }
    },
    {
      "model": "rock_large",
      "position": { "x": -2, "y": 0, "z": 5 },
      "rotation": { "x": 0, "y": 0.5, "z": 0 }
    },
    {
      "model": "bush",
      "position": { "x": 6, "y": 0, "z": -8 }
    },
    {
      "model": "bush",
      "position": { "x": -6, "y": 0, "z": -8 }
    },
    {
      "model": "barrel",
      "position": { "x": -9, "y": 0.5, "z": 0 }
    },
    {
      "model": "barrel",
      "position": { "x": 9, "y": 0.5, "z": 0 }
    }
  ]
}
```

---

## Advanced Features

### Loading External Models (GLTF)

For more complex models, load GLTF files:

```typescript
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader";

const gltfLoader = new GLTFLoader();

export async function loadGLTFModel(url: string): Promise<THREE.Object3D> {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      reject
    );
  });
}

// Register async model
registerModel("custom_tank", async (gradient) => {
  const model = await loadGLTFModel("/models/tank.gltf");
  // Apply toon shading to loaded model
  model.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.material = new THREE.MeshToonMaterial({
        color: child.material.color,
        gradientMap: gradient,
      });
    }
  });
  return model;
});
```

### Instanced Rendering for Many Props

When you have 100s of the same prop (grass, rocks), use instancing:

```typescript
function createInstancedProps(
  prop: VisualProp[], 
  geometry: THREE.BufferGeometry,
  material: THREE.Material
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, props.length);
  
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const rotation = new THREE.Euler();
  const scale = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  
  props.forEach((prop, i) => {
    position.set(prop.position.x, prop.position.y, prop.position.z);
    
    if (prop.rotation) {
      rotation.set(prop.rotation.x, prop.rotation.y, prop.rotation.z);
    } else {
      rotation.set(0, 0, 0);
    }
    quaternion.setFromEuler(rotation);
    
    const s = typeof prop.scale === "number" ? prop.scale : 1;
    scale.set(s, s, s);
    
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(i, matrix);
  });
  
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}
```

### Level of Detail (LOD)

For distant props, use simpler geometry:

```typescript
import { LOD } from "three";

function createTreeWithLOD(gradient: THREE.Texture): THREE.LOD {
  const lod = new THREE.LOD();
  
  // High detail (close)
  const highDetail = createDetailedTree(gradient);
  lod.addLevel(highDetail, 0);
  
  // Medium detail
  const medDetail = createSimpleTree(gradient);
  lod.addLevel(medDetail, 20);
  
  // Low detail (far) - just a cone
  const lowDetail = new THREE.Mesh(
    new THREE.ConeGeometry(0.5, 2, 4),
    new THREE.MeshToonMaterial({ color: 0x228B22, gradientMap: gradient })
  );
  lod.addLevel(lowDetail, 50);
  
  return lod;
}
```

---

## Performance Considerations

| Technique | When to Use | Benefit |
|-----------|-------------|---------|
| **Geometry Merging** | Static props | Fewer draw calls |
| **Instancing** | Many identical props | ~100x faster for 1000+ copies |
| **LOD** | Large maps with distance | GPU savings at distance |
| **Frustum Culling** | Default in THREE.js | Auto-skip off-screen |
| **Occlusion Culling** | Dense scenes | Skip hidden objects |

### Recommended Thresholds

- **< 50 props**: Individual meshes fine
- **50-200 props**: Consider geometry merging
- **200+ identical props**: Use instancing
- **Large outdoor maps**: Add LOD

---

## Example: Complete Prop-Enhanced Map

```json
{
  "name": "Forest Clearing",
  "version": 1,
  "bounds": {
    "min": { "x": -30, "y": 0, "z": -30 },
    "max": { "x": 30, "y": 15, "z": 30 }
  },
  "colliders": [
    { "collider": { "type": "aabb", "min": { "x": -30, "y": -1, "z": -30 }, "max": { "x": 30, "y": 0, "z": 30 } }, "tag": "floor" },
    { "collider": { "type": "aabb", "min": { "x": -3, "y": 0, "z": -3 }, "max": { "x": 3, "y": 1.5, "z": 3 } }, "tag": "center-rock" },
    { "collider": { "type": "aabb", "min": { "x": -15, "y": 0, "z": 8 }, "max": { "x": -12, "y": 2, "z": 11 } }, "tag": "fallen-log" }
  ],
  "spawns": [
    { "team": 0, "bounds": { "min": { "x": -25, "y": 0, "z": -3 }, "max": { "x": -20, "y": 0, "z": 3 } }, "yaw": 0 },
    { "team": 1, "bounds": { "min": { "x": 20, "y": 0, "z": -3 }, "max": { "x": 25, "y": 0, "z": 3 } }, "yaw": 3.14159 }
  ],
  "visuals": [
    { "model": "rock_large", "position": { "x": 0, "y": 0, "z": 0 }, "scale": 2 },
    { "model": "tree", "position": { "x": -20, "y": 0, "z": -20 } },
    { "model": "tree", "position": { "x": -18, "y": 0, "z": -22 }, "scale": 0.8 },
    { "model": "tree", "position": { "x": 20, "y": 0, "z": -20 } },
    { "model": "tree", "position": { "x": 22, "y": 0, "z": -18 }, "scale": 1.1 },
    { "model": "bush", "position": { "x": -10, "y": 0, "z": 5 } },
    { "model": "bush", "position": { "x": 10, "y": 0, "z": 5 } },
    { "model": "grass_patch", "position": { "x": -5, "y": 0, "z": -10 } },
    { "model": "grass_patch", "position": { "x": 5, "y": 0, "z": -10 } }
  ],
  "lighting": {
    "skyColor": 2263039,
    "ambientIntensity": 0.4,
    "sunIntensity": 1.0
  }
}
```

---

## Testing

Verify props render correctly:

```typescript
describe("VisualProps", () => {
  it("should create model from registry", () => {
    const model = createModel("crate", mockGradient);
    expect(model).toBeInstanceOf(THREE.Mesh);
  });
  
  it("should apply position and scale", () => {
    const renderer = new GameRenderer(container);
    renderer.createProp({
      model: "barrel",
      position: { x: 5, y: 1, z: 3 },
      scale: 2,
    });
    
    const prop = renderer.propGroup.children[0];
    expect(prop.position.x).toBe(5);
    expect(prop.scale.x).toBe(2);
  });
});
```
