import type { WeaponType } from "@/shared/weapons";
import { WEAPON_PISTOL, WEAPON_RIFLE, WEAPON_SHOTGUN } from "@/shared/weapons";
import {
  BTN_BACK,
  BTN_DASH,
  BTN_FORWARD,
  BTN_JUMP,
  BTN_LEFT,
  BTN_RIGHT,
  BTN_SHOOT,
  BTN_SPRINT,
  BTN_WEAPON_SWITCH,
} from "../../shared/constants";

export class InputManager {
  private keys: Set<string> = new Set();
  private mouseButtons: Set<number> = new Set();
  private mouseDeltaX = 0;
  private mouseDeltaY = 0;
  private sensitivity = 0.002;
  private yaw = 0;
  private pitch = 0;
  private weapon: WeaponType = WEAPON_PISTOL;
  private weaponSwitchPressed = false;

  private container: HTMLElement;
  private isLocked = false;

  private readonly onKeyDown = (e: KeyboardEvent) => {
    this.keys.add(e.code);

    // Weapon switch on number keys or Q
    if (e.code === "Digit1") {
      if (this.weapon !== WEAPON_PISTOL) {
        this.weapon = WEAPON_PISTOL;
        this.weaponSwitchPressed = true;
      }
    } else if (e.code === "Digit2") {
      if (this.weapon !== WEAPON_RIFLE) {
        this.weapon = WEAPON_RIFLE;
        this.weaponSwitchPressed = true;
      }
    } else if (e.code === "Digit3") {
      if (this.weapon !== WEAPON_SHOTGUN) {
        this.weapon = WEAPON_SHOTGUN;
        this.weaponSwitchPressed = true;
      }
    } else if (e.code === "KeyQ") {
      // Cycle through weapons: Pistol -> Rifle -> Shotgun -> Pistol
      if (this.weapon === WEAPON_PISTOL) this.weapon = WEAPON_RIFLE;
      else if (this.weapon === WEAPON_RIFLE) this.weapon = WEAPON_SHOTGUN;
      else this.weapon = WEAPON_PISTOL;
      this.weaponSwitchPressed = true;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private readonly onMouseDown = (e: MouseEvent) => {
    this.mouseButtons.add(e.button);
  };

  private readonly onMouseUp = (e: MouseEvent) => {
    this.mouseButtons.delete(e.button);
  };

  private readonly onMouseMove = (e: MouseEvent) => {
    if (!this.isLocked) return;

    this.mouseDeltaX += e.movementX;
    this.mouseDeltaY += e.movementY;
  };

  private readonly onClick = () => this.requestPointerLock();

  private readonly onPointerLockChange = () => {
    this.isLocked = document.pointerLockElement === this.container;
  };

  constructor(container: HTMLElement) {
    this.container = container;

    // Keyboard events
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);

    // Mouse events
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("mousemove", this.onMouseMove);

    // Pointer lock
    container.addEventListener("click", this.onClick);
    document.addEventListener("pointerlockchange", this.onPointerLockChange);
  }

  private requestPointerLock(): void {
    this.container.requestPointerLock().catch(() => {
      // Ignore errors - user may have switched tabs or exited before lock was granted
    });
  }

  // Call this every frame to update look direction
  updateLook(): { yaw: number; pitch: number } {
    // Apply mouse delta to yaw/pitch
    // Positive X movement (right) should increase yaw (look right)
    this.yaw += this.mouseDeltaX * this.sensitivity;
    this.pitch -= this.mouseDeltaY * this.sensitivity;

    // Clamp pitch to prevent over-rotation
    this.pitch = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, this.pitch));

    // Normalize yaw to [0, 2*PI)
    while (this.yaw < 0) this.yaw += Math.PI * 2;
    while (this.yaw >= Math.PI * 2) this.yaw -= Math.PI * 2;

    // Reset mouse delta
    this.mouseDeltaX = 0;
    this.mouseDeltaY = 0;

    return { yaw: this.yaw, pitch: this.pitch };
  }

  // Get current button state as bitmask
  getButtons(): number {
    let buttons = 0;

    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) buttons |= BTN_FORWARD;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) buttons |= BTN_BACK;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) buttons |= BTN_LEFT;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) buttons |= BTN_RIGHT;
    if (this.keys.has("Space")) buttons |= BTN_JUMP;
    if (this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) buttons |= BTN_SPRINT;
    if (this.keys.has("KeyE")) buttons |= BTN_DASH;
    if (this.mouseButtons.has(0)) buttons |= BTN_SHOOT;
    if (this.weaponSwitchPressed) {
      buttons |= BTN_WEAPON_SWITCH;
      this.weaponSwitchPressed = false; // Only trigger once
    }

    return buttons;
  }

  getWeapon(): WeaponType {
    return this.weapon;
  }

  setLook(yaw: number, pitch: number): void {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  get pointerLocked(): boolean {
    return this.isLocked;
  }

  dispose(): void {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    this.container.removeEventListener("click", this.onClick);
    document.removeEventListener("pointerlockchange", this.onPointerLockChange);
  }
}
