# Bounding Volume Hierarchy (BVH) for Collision Detection (Potential Future Feature)

## Motivation

### The Problem: Linear Collision Queries

The current collision system in `physics.ts` performs **O(n) linear scans** for every collision check:

```typescript
// Current approach - checks EVERY collider
for (const aabb of aabbColliders) {
  const result = capsuleVsAABB(state.pos, PLAYER_RADIUS, height, aabb);
  // ...
}
```

This works fine for small maps (8-10 colliders), but becomes a bottleneck as maps grow:

| Colliders | Per-Player Checks/Tick | At 60 FPS (2 players) |
|-----------|------------------------|----------------------|
| 10        | 10                     | 1,200/sec            |
| 50        | 50                     | 6,000/sec            |
| 200       | 200                    | 24,000/sec           |
| 500       | 500                    | 60,000/sec           |

Additionally, **raycasting for bullets** suffers the same issue—each shot tests against every collider.

### The Solution: Spatial Acceleration

A **Bounding Volume Hierarchy (BVH)** organizes colliders into a tree structure where:
- Each node contains a bounding box that encloses all children
- Leaf nodes contain actual colliders
- Internal nodes contain two child nodes

This enables **O(log n)** queries by skipping entire branches of the tree when their bounding box doesn't intersect with the query.

```
              [Root AABB: covers entire map]
                    /              \
        [Left half AABB]      [Right half AABB]
           /      \               /        \
      [Wall1]  [Cover1,2]   [Wall2]    [Ramp1,2]
```

---

## How BVH Works

### 1. Tree Construction (Build Phase)

The BVH is built **once** when a map loads. The algorithm:

1. Compute the bounding box of all colliders
2. Find the **longest axis** (X, Y, or Z) of that box
3. **Sort** colliders by their center along that axis
4. **Split** into two groups at the median
5. Recursively build left and right subtrees
6. Stop when a node has ≤ N colliders (leaf node, typically N=1 or N=4)

```typescript
interface BVHNode {
  bounds: AABB;              // Bounding box of this node
  left: BVHNode | null;      // Left child (null for leaf)
  right: BVHNode | null;     // Right child (null for leaf)
  colliders: Collider[];     // Only populated for leaf nodes
}
```

### 2. Query Phase (Runtime)

To find colliders that might intersect with a query shape (capsule, ray, etc.):

```typescript
function query(node: BVHNode, queryBounds: AABB): Collider[] {
  // Early-out: if query doesn't touch this node, skip entire subtree
  if (!intersects(queryBounds, node.bounds)) {
    return [];
  }
  
  // Leaf node: return colliders for detailed testing
  if (node.colliders.length > 0) {
    return node.colliders;
  }
  
  // Internal node: recurse into children
  return [
    ...query(node.left!, queryBounds),
    ...query(node.right!, queryBounds),
  ];
}
```

### 3. Raycast Traversal

For raycasting, we can be even smarter by tracking the **closest hit distance** and pruning nodes that are farther away:

```typescript
function raycast(node: BVHNode, origin: Vec3, dir: Vec3, maxDist: number): RaycastHit {
  // Test ray against node's bounding box
  const nodeHit = rayVsAABB(origin, dir, node.bounds, maxDist);
  if (!nodeHit.hit) {
    return { hit: false, distance: maxDist };
  }
  
  // Leaf: test actual colliders
  if (node.colliders.length > 0) {
    let closest = { hit: false, distance: maxDist };
    for (const collider of node.colliders) {
      const hit = rayVsCollider(origin, dir, collider, closest.distance);
      if (hit.hit && hit.distance < closest.distance) {
        closest = hit;
      }
    }
    return closest;
  }
  
  // Internal: test children, nearest first
  const leftDist = rayVsAABB(origin, dir, node.left!.bounds, maxDist).distance;
  const rightDist = rayVsAABB(origin, dir, node.right!.bounds, maxDist).distance;
  
  const [first, second] = leftDist < rightDist 
    ? [node.left!, node.right!] 
    : [node.right!, node.left!];
  
  let hit = raycast(first, origin, dir, maxDist);
  if (hit.hit) {
    maxDist = hit.distance; // Tighten search
  }
  
  const secondHit = raycast(second, origin, dir, maxDist);
  if (secondHit.hit && secondHit.distance < hit.distance) {
    hit = secondHit;
  }
  
  return hit;
}
```

---

## Implementation Guide

### Step 1: Define the BVH Node Structure

Create `src/shared/collision/bvh.ts`:

```typescript
import type { Vec3, AABB } from "../types";
import type { Collider } from "../maps/types";

export interface BVHNode {
  bounds: AABB;
  left: BVHNode | null;
  right: BVHNode | null;
  colliders: Collider[];  // Only for leaf nodes
}

export class CollisionBVH {
  private root: BVHNode | null = null;
  
  constructor(colliders: Collider[]) {
    if (colliders.length > 0) {
      this.root = this.buildNode(colliders, 0);
    }
  }
  
  private buildNode(colliders: Collider[], depth: number): BVHNode {
    // Base case: few colliders = leaf node
    if (colliders.length <= 4) {
      return {
        bounds: this.computeBounds(colliders),
        left: null,
        right: null,
        colliders,
      };
    }
    
    const bounds = this.computeBounds(colliders);
    
    // Find longest axis
    const size = {
      x: bounds.max.x - bounds.min.x,
      y: bounds.max.y - bounds.min.y,
      z: bounds.max.z - bounds.min.z,
    };
    const axis = size.x > size.y && size.x > size.z ? 'x' 
               : size.y > size.z ? 'y' : 'z';
    
    // Sort by center along axis
    const sorted = [...colliders].sort((a, b) => {
      const centerA = this.getCenter(a)[axis];
      const centerB = this.getCenter(b)[axis];
      return centerA - centerB;
    });
    
    // Split at median
    const mid = Math.floor(sorted.length / 2);
    const leftColliders = sorted.slice(0, mid);
    const rightColliders = sorted.slice(mid);
    
    return {
      bounds,
      left: this.buildNode(leftColliders, depth + 1),
      right: this.buildNode(rightColliders, depth + 1),
      colliders: [],
    };
  }
  
  private computeBounds(colliders: Collider[]): AABB {
    const min = { x: Infinity, y: Infinity, z: Infinity };
    const max = { x: -Infinity, y: -Infinity, z: -Infinity };
    
    for (const c of colliders) {
      const b = getColliderBounds(c);
      min.x = Math.min(min.x, b.min.x);
      min.y = Math.min(min.y, b.min.y);
      min.z = Math.min(min.z, b.min.z);
      max.x = Math.max(max.x, b.max.x);
      max.y = Math.max(max.y, b.max.y);
      max.z = Math.max(max.z, b.max.z);
    }
    
    return { min, max };
  }
  
  private getCenter(collider: Collider): Vec3 {
    const b = getColliderBounds(collider);
    return {
      x: (b.min.x + b.max.x) / 2,
      y: (b.min.y + b.max.y) / 2,
      z: (b.min.z + b.max.z) / 2,
    };
  }
}
```

### Step 2: Add Query Methods

```typescript
// In CollisionBVH class

queryAABB(queryBounds: AABB): Collider[] {
  if (!this.root) return [];
  return this.queryNode(this.root, queryBounds);
}

private queryNode(node: BVHNode, query: AABB): Collider[] {
  if (!aabbIntersects(query, node.bounds)) {
    return [];
  }
  
  if (node.colliders.length > 0) {
    return node.colliders;
  }
  
  return [
    ...this.queryNode(node.left!, query),
    ...this.queryNode(node.right!, query),
  ];
}

queryCapsule(pos: Vec3, radius: number, height: number): Collider[] {
  // Expand capsule to AABB for broad phase
  const queryBounds: AABB = {
    min: { x: pos.x - radius, y: pos.y, z: pos.z - radius },
    max: { x: pos.x + radius, y: pos.y + height, z: pos.z + radius },
  };
  return this.queryAABB(queryBounds);
}

raycast(origin: Vec3, dir: Vec3, maxDist: number): RaycastHit {
  if (!this.root) {
    return { hit: false, point: vec3(), normal: vec3(), distance: maxDist };
  }
  return this.raycastNode(this.root, origin, dir, maxDist);
}
```

### Step 3: Integrate with Physics

Update `simulateStep` in `physics.ts`:

```typescript
// Build BVH once on map load
let collisionBVH: CollisionBVH | null = null;

function ensureBVH(): CollisionBVH {
  if (!collisionBVH) {
    const allColliders = getColliders().map(obj => obj.collider);
    collisionBVH = new CollisionBVH(allColliders);
  }
  return collisionBVH;
}

export function simulateStep(state: PlayerState, dt: number): void {
  // ... movement code ...
  
  // Get nearby colliders using BVH
  const bvh = ensureBVH();
  const nearbyColliders = bvh.queryCapsule(
    state.pos, 
    PLAYER_RADIUS + 0.5,  // Expand query slightly
    PLAYER_HEIGHT
  );
  
  // Only test against nearby colliders
  for (const collider of nearbyColliders) {
    if (collider.type === "aabb") {
      // ... existing AABB collision ...
    } else if (collider.type === "ramp") {
      // ... existing ramp collision ...
    }
  }
}
```

---

## Performance Comparison

| Operation | Linear O(n) | BVH O(log n) | Speedup (200 colliders) |
|-----------|-------------|--------------|------------------------|
| Capsule query | 200 tests | ~8-15 tests | **13-25x** |
| Raycast | 200 tests | ~10-20 tests | **10-20x** |
| Build time | N/A | ~1ms | One-time cost |

### When to Use BVH

- **Yes**: Maps with > 30 colliders
- **Yes**: Frequent raycasting (hitscan weapons)
- **Yes**: Many moving entities querying the world
- **No**: Very small maps (< 20 colliders)
- **No**: Highly dynamic geometry that changes every frame

---

## Advanced Topics

### SAH (Surface Area Heuristic) Build

Instead of splitting at the median, evaluate different split positions and choose the one that minimizes:

```
Cost = traversal_cost + (SA_left/SA_parent * N_left + SA_right/SA_parent * N_right) * intersection_cost
```

This produces better-balanced trees for non-uniform collider distributions.

### SIMD Optimization

For maximum performance, batch 4 AABB tests using SIMD (single instruction, multiple data):

```typescript
// Test 4 AABBs simultaneously using typed arrays
function testFourAABBs(query: AABB, nodes: Float32Array): number {
  // Returns bitmask of which nodes intersect
  // Requires WebAssembly SIMD or manual vectorization
}
```

### Dynamic Updates

For maps with moving objects:
1. **Rebuild**: Cheapest for < 100 objects, rebuild entire tree
2. **Refit**: Update bounds bottom-up without restructuring
3. **Incremental**: Remove/insert individual nodes (complex)

---

## Testing

Add tests in `src/shared/__tests__/bvh.test.ts`:

```typescript
describe("CollisionBVH", () => {
  it("should return colliders that intersect query", () => {
    const colliders = [
      { type: "aabb", min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 1 } },
      { type: "aabb", min: { x: 10, y: 0, z: 0 }, max: { x: 11, y: 1, z: 1 } },
    ];
    
    const bvh = new CollisionBVH(colliders);
    
    // Query near first collider
    const results = bvh.queryAABB({
      min: { x: -0.5, y: -0.5, z: -0.5 },
      max: { x: 0.5, y: 0.5, z: 0.5 },
    });
    
    expect(results).toHaveLength(1);
    expect(results[0]).toBe(colliders[0]);
  });
  
  it("should raycast and find closest hit", () => {
    // ... raycast tests ...
  });
});
```

---

## References

- [Real-Time Collision Detection](https://realtimecollisiondetection.net/) - Christer Ericson
- [BVH Tutorial](https://jacco.ompf2.com/2022/04/13/how-to-build-a-bvh-part-1-basics/) - Jacco Bikker
- [Three.js BVH](https://github.com/gkjohnson/three-mesh-bvh) - Reference implementation
