import * as THREE from "three";
import { LIFE_ALIVE, PlayerCapsule } from "../../shared/constants";
import {
  getAABBColliders,
  getCylinderColliders,
  getRampColliders,
  getVisualProps,
} from "../../shared/maps";
import type {
  AABBCollider,
  CylinderCollider,
  RampCollider,
  VisualProp,
} from "../../shared/maps/types";
import type { PlayerState } from "../../shared/types";
import { WEAPON_PISTOL, WEAPON_RIFLE, WEAPON_SHOTGUN, type WeaponType } from "../../shared/weapons";

export class GameRenderer {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private container: HTMLElement;
  private readonly onResizeHandler: () => void;

  // Player meshes
  private localPlayerMesh: THREE.Group | null = null;
  private remotePlayerMesh: THREE.Group | null = null;
  private localWeaponMesh: THREE.Mesh | null = null;
  private remoteWeaponPivot: THREE.Group | null = null;
  private remoteWeaponMesh: THREE.Mesh | null = null;
  private currentRemoteWeapon: WeaponType = WEAPON_PISTOL;

  // World
  private worldGroup: THREE.Group;
  private propGroup: THREE.Group;
  private toonGradient: THREE.Texture;

  // Camera state
  private pitch = 0;
  private yaw = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    this.onResizeHandler = this.onResize.bind(this);

    // Create renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Create scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x35bcff); // More vibrant sky blue

    // Create toon gradient texture
    this.toonGradient = this.createToonGradient();

    // Create camera (first person)
    this.camera = new THREE.PerspectiveCamera(
      75,
      container.clientWidth / container.clientHeight,
      0.1,
      1000
    );

    // Create world
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    // Create props group
    this.propGroup = new THREE.Group();
    this.scene.add(this.propGroup);

    this.createWorld();

    // Lighting
    this.setupLighting();

    // Set up floor and environment
    this.setupEnvironment();

    // Handle resize
    window.addEventListener("resize", this.onResizeHandler);
  }

  private setupLighting(): void {
    // Ambient light - increased for brighter toon look
    const ambient = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambient);

    // Directional light (sun)
    const sun = new THREE.DirectionalLight(0xffffff, 1.2);
    sun.position.set(20, 40, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 0.5;
    sun.shadow.camera.far = 100;
    sun.shadow.camera.left = -50;
    sun.shadow.camera.right = 50;
    sun.shadow.camera.top = 50;
    sun.shadow.camera.bottom = -50;
    // Add shadow radius for softer edges
    sun.shadow.radius = 2;
    this.scene.add(sun);

    // Hemisphere light - increased for better fill
    const hemi = new THREE.HemisphereLight(0x35bcff, 0x55aa55, 0.5);
    this.scene.add(hemi);
  }

  private createToonGradient(): THREE.Texture {
    const canvas = document.createElement("canvas");
    canvas.width = 4;
    canvas.height = 1;
    const ctx = canvas.getContext("2d")!;
    // 4 levels of shading
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 1, 1);
    ctx.fillStyle = "#bbbbbb";
    ctx.fillRect(1, 0, 1, 1);
    ctx.fillStyle = "#888888";
    ctx.fillRect(2, 0, 1, 1);
    ctx.fillStyle = "#444444";
    ctx.fillRect(3, 0, 1, 1);

    const texture = new THREE.CanvasTexture(canvas);
    texture.minFilter = THREE.NearestFilter;
    texture.magFilter = THREE.NearestFilter;
    return texture;
  }

  private setupEnvironment(): void {
    // Floor
    const floorGeo = new THREE.PlaneGeometry(100, 100);
    const floorMat = new THREE.MeshToonMaterial({
      color: 0x55aa55, // Vibrant grass green
      gradientMap: this.toonGradient,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.worldGroup.add(floor);
  }

  private createWorld(): void {
    // World geometry is now auto-initialized from ARENA_MAP

    // Floor is already created in setupEnvironment

    // Create boxes for AABBs (skip floor which is first AABB)
    const boxMat = new THREE.MeshToonMaterial({
      color: 0x999999,
      gradientMap: this.toonGradient,
    });

    const aabbs = getAABBColliders();
    for (let i = 1; i < aabbs.length; i++) {
      const aabb = aabbs[i]!;
      this.createAABBMesh(aabb, boxMat);
    }

    // Create ramp meshes
    const rampMat = new THREE.MeshToonMaterial({
      color: 0x888888,
      gradientMap: this.toonGradient,
      side: THREE.DoubleSide,
    });

    const ramps = getRampColliders();
    for (const ramp of ramps) {
      this.createRampMesh(ramp, rampMat);
    }

    // Create cylinder meshes
    const cylinderMat = new THREE.MeshToonMaterial({
      color: 0xaa7755,
      gradientMap: this.toonGradient,
    });

    const cylinders = getCylinderColliders();
    for (const cylinder of cylinders) {
      this.createCylinderMesh(cylinder, cylinderMat);
    }

    // Create visual props
    this.createVisualProps();
  }

  private createVisualProps(): void {
    const props = getVisualProps();
    for (const prop of props) {
      this.createProp(prop);
    }
  }

  private createProp(prop: VisualProp): void {
    const model = this.createModelMesh(prop.model);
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

  private createModelMesh(modelName: string): THREE.Object3D | null {
    switch (modelName) {
      case "crate": {
        const geo = new THREE.BoxGeometry(1, 1, 1);
        const mat = new THREE.MeshToonMaterial({ color: 0x8b4513, gradientMap: this.toonGradient });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      }

      case "barrel": {
        const geo = new THREE.CylinderGeometry(0.4, 0.4, 1, 16);
        const mat = new THREE.MeshToonMaterial({ color: 0x654321, gradientMap: this.toonGradient });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      }

      case "tree": {
        const group = new THREE.Group();

        // Trunk
        const trunkGeo = new THREE.CylinderGeometry(0.15, 0.2, 1.5, 8);
        const trunkMat = new THREE.MeshToonMaterial({
          color: 0x4a3728,
          gradientMap: this.toonGradient,
        });
        const trunk = new THREE.Mesh(trunkGeo, trunkMat);
        trunk.position.y = 0.75;
        trunk.castShadow = true;
        group.add(trunk);

        // Foliage (cone)
        const foliageGeo = new THREE.ConeGeometry(0.8, 2, 8);
        const foliageMat = new THREE.MeshToonMaterial({
          color: 0x228b22,
          gradientMap: this.toonGradient,
        });
        const foliage = new THREE.Mesh(foliageGeo, foliageMat);
        foliage.position.y = 2.5;
        foliage.castShadow = true;
        group.add(foliage);

        return group;
      }

      case "rock_small": {
        const geo = new THREE.DodecahedronGeometry(0.3);
        const mat = new THREE.MeshToonMaterial({ color: 0x808080, gradientMap: this.toonGradient });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      }

      case "rock_large": {
        const geo = new THREE.DodecahedronGeometry(0.8);
        geo.scale(1, 0.6, 1); // Flatten slightly
        const mat = new THREE.MeshToonMaterial({ color: 0x696969, gradientMap: this.toonGradient });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      }

      case "bush": {
        const geo = new THREE.SphereGeometry(0.5, 8, 6);
        geo.scale(1, 0.7, 1);
        const mat = new THREE.MeshToonMaterial({ color: 0x2e8b57, gradientMap: this.toonGradient });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      }

      case "sandbag": {
        const geo = new THREE.BoxGeometry(0.8, 0.3, 0.4);
        const mat = new THREE.MeshToonMaterial({ color: 0xc2b280, gradientMap: this.toonGradient });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
      }

      default:
        console.warn(`Unknown model: ${modelName}`);
        return null;
    }
  }

  private createAABBMesh(aabb: AABBCollider, material: THREE.Material): void {
    const width = aabb.max.x - aabb.min.x;
    const height = aabb.max.y - aabb.min.y;
    const depth = aabb.max.z - aabb.min.z;

    const geo = new THREE.BoxGeometry(width, height, depth);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(aabb.min.x + width / 2, aabb.min.y + height / 2, aabb.min.z + depth / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.worldGroup.add(mesh);
  }

  private createCylinderMesh(cylinder: CylinderCollider, material: THREE.Material): void {
    const geo = new THREE.CylinderGeometry(cylinder.radius, cylinder.radius, cylinder.height, 16);
    const mesh = new THREE.Mesh(geo, material);
    // Position at center of cylinder (Three.js cylinder is centered at origin)
    mesh.position.set(
      cylinder.center.x,
      cylinder.center.y + cylinder.height / 2,
      cylinder.center.z
    );
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.worldGroup.add(mesh);
  }

  private createRampMesh(ramp: RampCollider, material: THREE.Material): void {
    // Create a triangular prism (wedge) geometry for the ramp
    const { base, size, direction } = ramp;

    // Create custom geometry for the ramp
    const geometry = new THREE.BufferGeometry();

    // Define vertices based on ramp direction
    // The ramp is a wedge that rises in the specified direction
    let vertices: number[];

    switch (direction) {
      case "x+":
        // Ramp rises in +X direction
        vertices = [
          // Bottom face (rectangle)
          base.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y,
          base.z + size.z,
          // Top edge (line at high end)
          base.x + size.x,
          base.y + size.y,
          base.z,
          base.x + size.x,
          base.y + size.y,
          base.z + size.z,
        ];
        break;
      case "x-":
        // Ramp rises in -X direction
        vertices = [
          base.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y + size.y,
          base.z,
          base.x,
          base.y + size.y,
          base.z + size.z,
        ];
        break;
      case "z+":
        // Ramp rises in +Z direction
        vertices = [
          base.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y + size.y,
          base.z + size.z,
          base.x + size.x,
          base.y + size.y,
          base.z + size.z,
        ];
        break;
      case "z-":
        // Ramp rises in -Z direction
        vertices = [
          base.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z,
          base.x + size.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y,
          base.z + size.z,
          base.x,
          base.y + size.y,
          base.z,
          base.x + size.x,
          base.y + size.y,
          base.z,
        ];
        break;
    }

    // Define faces (triangles) - indices into vertices array
    // Vertices: 0-3 = bottom corners, 4-5 = top edge
    let indices: number[];

    switch (direction) {
      case "x+":
        indices = [
          // Slope face
          0, 4, 5, 0, 5, 3,
          // Back face (triangle)
          0, 1, 4,
          // Front face (triangle)
          3, 5, 2,
          // Bottom face
          0, 3, 2, 0, 2, 1,
          // Right side (vertical)
          1, 2, 5, 1, 5, 4,
        ];
        break;
      case "x-":
        indices = [
          // Slope face
          1, 5, 4, 1, 2, 5,
          // Back face (triangle)
          0, 4, 1,
          // Front face (triangle)
          2, 3, 5,
          // Bottom face
          0, 1, 2, 0, 2, 3,
          // Left side (vertical)
          0, 3, 5, 0, 5, 4,
        ];
        break;
      case "z+":
        indices = [
          // Slope face
          0, 4, 5, 0, 5, 1,
          // Left face (triangle)
          0, 3, 4,
          // Right face (triangle)
          1, 5, 2,
          // Bottom face
          0, 1, 2, 0, 2, 3,
          // Back side (vertical)
          2, 5, 4, 2, 4, 3,
        ];
        break;
      case "z-":
        indices = [
          // Slope face
          2, 5, 4, 2, 4, 3,
          // Left face (triangle)
          0, 4, 3,
          // Right face (triangle)
          1, 2, 5,
          // Bottom face
          0, 3, 2, 0, 2, 1,
          // Front side (vertical)
          0, 1, 5, 0, 5, 4,
        ];
        break;
    }

    geometry.setIndex(indices);
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.computeVertexNormals();

    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.worldGroup.add(mesh);
  }

  private createPlayerMesh(color: number): THREE.Group {
    const group = new THREE.Group();

    // Egg-shaped body (ellipsoid) - scaled to fill capsule volume
    const bodyGeo = new THREE.SphereGeometry(PlayerCapsule.radius, 16, 16);
    // Scale Y to span from bottomY to topY (the cylinder portion + hemispheres)
    const scaleY = PlayerCapsule.cylinderHeight / (PlayerCapsule.radius * 2) + 1;
    bodyGeo.scale(1, scaleY, 1);
    const bodyMat = new THREE.MeshToonMaterial({
      color,
      gradientMap: this.toonGradient,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = PlayerCapsule.centerY; // Align with capsule center
    body.castShadow = true;
    group.add(body);

    // Outline for body
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      side: THREE.BackSide,
    });
    const outlineBody = new THREE.Mesh(bodyGeo, outlineMat);
    outlineBody.position.y = PlayerCapsule.centerY;
    outlineBody.scale.multiplyScalar(1.05);
    group.add(outlineBody);

    // Eyes - positioned relative to eye height
    const eyeGeo = new THREE.SphereGeometry(0.08, 8, 8);
    const eyeMat = new THREE.MeshToonMaterial({ color: 0x000000, gradientMap: this.toonGradient });
    const eyeY = PlayerCapsule.eyeHeight - 0.15; // Slightly below eye/camera level

    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.15, eyeY, -0.35);
    group.add(leftEye);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.15, eyeY, -0.35);
    group.add(rightEye);

    return group;
  }

  private createWeaponMesh(weaponType: WeaponType = WEAPON_PISTOL): THREE.Mesh {
    // Different dimensions for pistol vs rifle vs shotgun
    const size =
      weaponType === WEAPON_SHOTGUN
        ? { w: 0.12, h: 0.14, d: 0.6 } // Shotgun: bulkier
        : weaponType === WEAPON_RIFLE
          ? { w: 0.08, h: 0.1, d: 0.55 } // Rifle: longer, thinner
          : { w: 0.1, h: 0.12, d: 0.35 }; // Pistol: shorter, wider

    const gunGeo = new THREE.BoxGeometry(size.w, size.h, size.d);
    const gunMat = new THREE.MeshToonMaterial({
      color:
        weaponType === WEAPON_SHOTGUN
          ? 0x444444
          : weaponType === WEAPON_RIFLE
            ? 0x222222
            : 0x333333,
      gradientMap: this.toonGradient,
    });
    const gun = new THREE.Mesh(gunGeo, gunMat);
    gun.castShadow = true;

    // Gun outline
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      side: THREE.BackSide,
    });
    const outlineGun = new THREE.Mesh(gunGeo, outlineMat);
    outlineGun.scale.multiplyScalar(1.1);
    gun.add(outlineGun);

    return gun;
  }

  init(): void {
    // Create local player (not visible in first person except weapon)
    this.localPlayerMesh = this.createPlayerMesh(0x4488ff);
    this.localPlayerMesh.visible = false; // Hidden in first person
    this.scene.add(this.localPlayerMesh);

    // Create weapon for first person view
    this.localWeaponMesh = this.createWeaponMesh();
    this.localWeaponMesh.position.set(0.3, -0.2, -0.5);
    this.camera.add(this.localWeaponMesh);
    this.scene.add(this.camera);

    // Create remote player
    this.remotePlayerMesh = this.createPlayerMesh(0xff4444);
    this.scene.add(this.remotePlayerMesh);

    // Create weapon pivot for remote player (handles pitch rotation)
    this.remoteWeaponPivot = new THREE.Group();
    this.remoteWeaponPivot.position.set(0.25, PlayerCapsule.eyeHeight - 0.3, 0); // Just below eye level
    this.remotePlayerMesh.add(this.remoteWeaponPivot);

    // Create remote weapon mesh and attach to pivot
    this.remoteWeaponMesh = this.createWeaponMesh(WEAPON_PISTOL);
    this.remoteWeaponMesh.position.set(0, 0, -0.25);
    this.remoteWeaponPivot.add(this.remoteWeaponMesh);
  }

  update(serverOpponent: PlayerState, clientSelf: PlayerState, localSlot: number): void {
    // Update camera from predicted state (first person view)
    this.camera.position.set(
      clientSelf.pos.x,
      clientSelf.pos.y + PlayerCapsule.eyeHeight,
      clientSelf.pos.z
    );

    // Camera rotation from pitch/yaw
    this.pitch = clientSelf.pitch;
    this.yaw = clientSelf.yaw;

    // Set camera rotation
    const euler = new THREE.Euler(this.pitch, -this.yaw - Math.PI / 2, 0, "YXZ");
    this.camera.quaternion.setFromEuler(euler);

    // Update local player mesh position (for debug/spectator mode)
    if (this.localPlayerMesh) {
      this.localPlayerMesh.position.set(clientSelf.pos.x, clientSelf.pos.y, clientSelf.pos.z);
      this.localPlayerMesh.rotation.y = -clientSelf.yaw - Math.PI / 2;
    }

    // Update remote player
    if (this.remotePlayerMesh) {
      this.remotePlayerMesh.position.set(
        serverOpponent.pos.x,
        serverOpponent.pos.y,
        serverOpponent.pos.z
      );
      this.remotePlayerMesh.rotation.y = -serverOpponent.yaw - Math.PI / 2;

      // Hide if dead
      this.remotePlayerMesh.visible = serverOpponent.lifeState === LIFE_ALIVE;

      // Update color based on slot (0 = blue/host, 1 = red/guest)
      const remoteMesh = this.remotePlayerMesh.children[0] as THREE.Mesh;
      if (remoteMesh) {
        const mat = remoteMesh.material as THREE.MeshToonMaterial;
        mat.color.setHex(localSlot === 0 ? 0xff4444 : 0x4488ff);
      }
    }

    // Update remote weapon
    if (this.remoteWeaponPivot && this.remoteWeaponMesh) {
      // Apply pitch to weapon pivot so it aims where remote player is looking
      this.remoteWeaponPivot.rotation.x = serverOpponent.pitch;

      // Handle weapon switching
      if (this.currentRemoteWeapon !== serverOpponent.weapon) {
        this.currentRemoteWeapon = serverOpponent.weapon;
        // Remove old weapon and create new one
        this.remoteWeaponPivot.remove(this.remoteWeaponMesh);
        this.remoteWeaponMesh.geometry.dispose();
        (this.remoteWeaponMesh.material as THREE.Material).dispose();

        this.remoteWeaponMesh = this.createWeaponMesh(serverOpponent.weapon);
        this.remoteWeaponMesh.position.set(0, 0, -0.25);
        this.remoteWeaponPivot.add(this.remoteWeaponMesh);
      }

      // Weapon visibility follows player visibility
      this.remoteWeaponMesh.visible = serverOpponent.lifeState === LIFE_ALIVE;
    }

    // Update weapon visibility
    if (this.localWeaponMesh) {
      this.localWeaponMesh.visible = clientSelf.lifeState === LIFE_ALIVE;
    }
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  private onResize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();

    this.renderer.setSize(width, height);
  }

  // Show impact sparks at a point
  private showImpactEffect(point: THREE.Vector3): void {
    const sparkCount = 8;
    const sparks: THREE.Mesh[] = [];

    const sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });

    for (let i = 0; i < sparkCount; i++) {
      const spark = new THREE.Mesh(sparkGeo, sparkMat);
      spark.position.copy(point);

      // Random velocity
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.2,
        (Math.random() - 0.5) * 0.2
      );

      sparks.push(spark);
      this.scene.add(spark);

      // Simple animation for each spark
      const startTime = performance.now();
      const duration = 400 + Math.random() * 200;

      const animateSpark = () => {
        const elapsed = performance.now() - startTime;
        const progress = elapsed / duration;

        if (progress >= 1) {
          this.scene.remove(spark);
          if (i === sparkCount - 1) {
            sparkGeo.dispose();
            sparkMat.dispose();
          }
          return;
        }

        spark.position.add(velocity);
        velocity.y -= 0.005; // Gravity
        spark.scale.setScalar(1 - progress);
        requestAnimationFrame(animateSpark);
      };

      requestAnimationFrame(animateSpark);
    }
  }

  // Show bullet trail from origin to hit point
  showBulletTrail(
    origin: { x: number; y: number; z: number },
    direction: { x: number; y: number; z: number },
    distance: number,
    isLocalShot: boolean = false
  ): void {
    // Calculate end point (always in world space)
    const endPoint = new THREE.Vector3(
      origin.x + direction.x * distance,
      origin.y + direction.y * distance,
      origin.z + direction.z * distance
    );

    // For local shots, offset origin to gun barrel position in world space
    let trailOrigin = new THREE.Vector3(origin.x, origin.y, origin.z);

    if (isLocalShot && this.localWeaponMesh) {
      const gunWorldPos = new THREE.Vector3();
      this.localWeaponMesh.getWorldPosition(gunWorldPos);
      const barrelOffset = new THREE.Vector3(0, 0, -0.3);
      barrelOffset.applyQuaternion(this.camera.quaternion);
      gunWorldPos.add(barrelOffset);
      trailOrigin = gunWorldPos;
    }

    // Create a mesh-based tracer streak
    const tracerLength = Math.min(distance, 2);
    const tracerGeo = new THREE.BoxGeometry(0.02, 0.02, tracerLength);
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffcc33,
      transparent: true,
      opacity: 1,
    });

    const tracer = new THREE.Mesh(tracerGeo, tracerMat);

    // Position at start and look towards end
    tracer.position.copy(trailOrigin);
    tracer.lookAt(endPoint);

    // Offset so the back of the tracer is at the origin initially
    const dir = new THREE.Vector3().subVectors(endPoint, trailOrigin).normalize();
    tracer.position.add(dir.clone().multiplyScalar(tracerLength / 2));

    this.scene.add(tracer);

    // Animation constants
    const speed = 0.8; // Units per frame roughly, very fast
    const startTime = performance.now();

    const animate = () => {
      const elapsed = performance.now() - startTime;

      // Move tracer along direction
      const moveDist = (elapsed / 1000) * (speed * 60 * 2); // speed adjusted for ms

      const currentPos = trailOrigin
        .clone()
        .add(dir.clone().multiplyScalar(moveDist + tracerLength / 2));
      tracer.position.copy(currentPos);

      // Check if we reached the end
      const distFromStart = trailOrigin.distanceTo(currentPos) - tracerLength / 2;

      if (distFromStart >= distance || elapsed > 500) {
        this.scene.remove(tracer);
        tracerGeo.dispose();
        tracerMat.dispose();

        // Show impact sparks
        this.showImpactEffect(endPoint);
        return;
      }

      // Fade out near the end
      if (distFromStart > distance * 0.8) {
        tracerMat.opacity = 1 - (distFromStart - distance * 0.8) / (distance * 0.2);
      }

      requestAnimationFrame(animate);
    };

    requestAnimationFrame(animate);
  }

  dispose(): void {
    window.removeEventListener("resize", this.onResizeHandler);
    this.renderer.dispose();
    if (this.container.contains(this.renderer.domElement)) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
