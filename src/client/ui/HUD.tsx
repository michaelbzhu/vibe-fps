import { useEffect, useState } from "react";
import { LIFE_ALIVE } from "../../shared/constants";
import { MovementMode, type PlayerState } from "../../shared/types";
import {
  WEAPON_PISTOL,
  WEAPON_RELOAD_TIME_MS,
  WEAPON_RIFLE,
  WEAPON_SHOTGUN,
} from "../../shared/weapons";
import { useHitConfirmations } from "../hooks/useHitConfirmations";
import { useHitIndicators } from "../hooks/useHitIndicators";
import { formatAngle, formatVec3 } from "../utils/format";
import { HitConfirmation } from "./HitConfirmation";
import { HitIndicator } from "./HitIndicator";

// Toggle debug info display
const SHOW_DEBUG_INFO = false;

/** Movement mode display names */
const MODE_NAMES: Record<MovementMode, string> = {
  [MovementMode.IDLE]: "IDLE",
  [MovementMode.WALK]: "WALK",
  [MovementMode.SPRINT]: "SPRINT",
  [MovementMode.AIR]: "AIR",
  [MovementMode.DASH]: "DASH",
};

const PistolIcon = () => (
  <svg viewBox="0 0 24 24" className="weapon-icon">
    <path d="M21 13h-4l-1-1h-3.8l.2-5h1.6c.6 0 1-.4 1-1V4c0-.6-.4-1-1-1h-10c-.6 0-1 .4-1 1v1h-1c-.6 0-1 .4-1 1v2c0 .6.4 1 1 1h1l.2 4H3c-.6 0-1 .4-1 1v2c0 .6.4 1 1 1h2.2l1.3 5.3c.1.5.6.7 1 .7h4c.5 0 .9-.3 1-.7l1.5-6.3h7c.6 0 1-.4 1-1v-2c0-.6-.4-1-1-1z" />
  </svg>
);

const RifleIcon = () => (
  <svg viewBox="0 0 24 24" className="weapon-icon">
    <path d="M22 11h-3l-1-1H7l-1 1H2v2h2l1 4h2l-1-4h10l1 4h2l-1-4h2c.6 0 1-.4 1-1v-2c0-.6-.4-1-1-1zM4 9h16V7H4v2z" />
  </svg>
);

const ShotgunIcon = () => (
  <svg viewBox="0 0 24 24" className="weapon-icon">
    <path d="M22 13h-8l-1-1H3v4h2l1 5h4l1-5h11c.6 0 1-.4 1-1v-2c0-.6-.4-1-1-1z" />
  </svg>
);

interface WeaponSlotProps {
  weapon: typeof WEAPON_PISTOL | typeof WEAPON_RIFLE | typeof WEAPON_SHOTGUN;
  name: string;
  keyNum: number;
  icon: React.ReactNode;
  isActive: boolean;
  ammo: number;
  isReloading: boolean;
  reloadProgress: number;
}

const WeaponSlot = ({
  name,
  keyNum,
  icon,
  isActive,
  ammo,
  isReloading,
  reloadProgress,
}: WeaponSlotProps) => (
  <div className={`weapon-slot ${isActive ? "active" : ""}`}>
    {icon}
    <div className="weapon-info">
      <span className="weapon-key">{keyNum}</span>
      <div className="weapon-ammo-row">
        <span className="weapon-name">{name}</span>
        <span
          className={`ammo-count ${ammo === 0 ? "ammo-empty" : ""} ${isActive ? "" : "ammo-inactive"}`}
        >
          {ammo}
        </span>
      </div>
      {isActive && isReloading && (
        <div className="weapon-cooldown" style={{ width: `${reloadProgress}%` }}></div>
      )}
    </div>
  </div>
);

interface HUDProps {
  serverSelf: PlayerState;
  serverOpponent: PlayerState;
  clientSelf: PlayerState;
  localSlot: 0 | 1;
  rtt: number;
  inputSeq: number;
  lastAckedSeq: number;
  unackedInputCount: number;
  remoteSnapshotCount: number;
}

export function HUD({
  serverSelf,
  serverOpponent,
  clientSelf,
  localSlot,
  rtt,
  inputSeq,
  lastAckedSeq,
  unackedInputCount,
  remoteSnapshotCount,
}: HUDProps) {
  const myKills = serverSelf.kills;
  const theirKills = serverOpponent.kills;

  // Track reload progress locally for smooth animation
  const [reloadProgress, setReloadProgress] = useState(0);

  // Hit confirmations (outgoing damage) - managed by dedicated hook
  const hitConfirmations = useHitConfirmations(localSlot);

  // Hit indicators (incoming damage) - managed by dedicated hook
  const hitIndicators = useHitIndicators(localSlot);

  // Reload progress animation
  useEffect(() => {
    if (serverSelf.isReloading) {
      const startTime = Date.now();
      const duration = WEAPON_RELOAD_TIME_MS[serverSelf.weapon];

      const updateProgress = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(100, (elapsed / duration) * 100);
        setReloadProgress(progress);

        if (elapsed < duration) {
          requestAnimationFrame(updateProgress);
        }
      };

      const frameId = requestAnimationFrame(updateProgress);
      return () => cancelAnimationFrame(frameId);
    } else {
      setReloadProgress(0);
    }
  }, [serverSelf.isReloading, serverSelf.weapon]);

  const modeName = MODE_NAMES[serverSelf.mode] ?? "UNKNOWN";
  const showSprintIndicator =
    serverSelf.mode === MovementMode.SPRINT || serverSelf.mode === MovementMode.DASH;

  return (
    <div className="hud">
      {/* Hit Confirmations (outgoing damage) */}
      <HitConfirmation confirmations={hitConfirmations} />

      {/* Hit Indicators (incoming damage) */}
      <HitIndicator indicators={hitIndicators} />

      {/* Crosshair */}
      <div className="crosshair">
        <div className="crosshair-line horizontal"></div>
        <div className="crosshair-line vertical"></div>
      </div>

      {/* Health bar */}
      <div className="health-bar">
        <div className="health-fill" style={{ width: `${serverSelf.health}%` }}></div>
        <span className="health-text">{serverSelf.health}</span>
      </div>

      {/* Stamina bar */}
      <div className="stamina-bar">
        <div className="stamina-fill" style={{ width: `${serverSelf.stamina}%` }}></div>
      </div>

      {/* Movement Mode */}
      <div className="movement-mode">
        <span>{modeName}</span>
        {showSprintIndicator && <span className="movement-mode-indicator">⚡</span>}
      </div>

      {/* Score */}
      <div className="score">
        <div className="score-you">
          <span className="label">YOU</span>
          <span className="kills">{myKills}</span>
        </div>
        <div className="score-divider">-</div>
        <div className="score-them">
          <span className="kills">{theirKills}</span>
          <span className="label">THEM</span>
        </div>
      </div>

      {/* Weapon indicator */}
      <div className="weapon-indicator">
        <WeaponSlot
          weapon={WEAPON_PISTOL}
          name="PISTOL"
          keyNum={1}
          icon={<PistolIcon />}
          isActive={serverSelf.weapon === WEAPON_PISTOL}
          ammo={serverSelf.ammo[WEAPON_PISTOL]}
          isReloading={serverSelf.isReloading}
          reloadProgress={reloadProgress}
        />
        <WeaponSlot
          weapon={WEAPON_RIFLE}
          name="RIFLE"
          keyNum={2}
          icon={<RifleIcon />}
          isActive={serverSelf.weapon === WEAPON_RIFLE}
          ammo={serverSelf.ammo[WEAPON_RIFLE]}
          isReloading={serverSelf.isReloading}
          reloadProgress={reloadProgress}
        />
        <WeaponSlot
          weapon={WEAPON_SHOTGUN}
          name="SHOTGUN"
          keyNum={3}
          icon={<ShotgunIcon />}
          isActive={serverSelf.weapon === WEAPON_SHOTGUN}
          ammo={serverSelf.ammo[WEAPON_SHOTGUN]}
          isReloading={serverSelf.isReloading}
          reloadProgress={reloadProgress}
        />
      </div>

      {/* Connection info */}
      <div className="connection-info">
        <span>RTT: {Math.round(rtt)}ms</span>
      </div>

      {/* Debug info */}
      {SHOW_DEBUG_INFO && (
        <div className="debug-info">
          <div className="debug-section-title">=== PLAYER INFO ===</div>
          <div>
            Slot: {localSlot} ({localSlot === 0 ? "HOST" : "GUEST"})
          </div>
          <div>Life: {serverSelf.lifeState === LIFE_ALIVE ? "🟢 ALIVE" : "🔴 DEAD"}</div>

          <div className="debug-section-title">=== LOCAL (Server Auth) ===</div>
          <div>Pos: {formatVec3(serverSelf.pos)}</div>
          <div>Vel: {formatVec3(serverSelf.vel)}</div>
          <div>
            Mode: {modeName} | Timer: {serverSelf.modeTime.toFixed(0)}ms
          </div>
          <div>
            Stamina: {serverSelf.stamina.toFixed(0)} | Jump: {serverSelf.jumpCount}
          </div>
          <div>
            Yaw: {formatAngle(serverSelf.yaw)} | Pitch: {formatAngle(serverSelf.pitch)}
          </div>

          <div className="debug-section-title debug-section-predicted">
            === PREDICTED (Client) ===
          </div>
          <div>Pos: {formatVec3(clientSelf.pos)}</div>
          <div>Vel: {formatVec3(clientSelf.vel)}</div>
          <div>
            Yaw: {formatAngle(clientSelf.yaw)} | Pitch: {formatAngle(clientSelf.pitch)}
          </div>

          <div className="debug-section-title debug-section-remote">=== REMOTE PLAYER ===</div>
          <div>Pos: {formatVec3(serverOpponent.pos)}</div>
          <div>Vel: {formatVec3(serverOpponent.vel)}</div>
          <div>
            Yaw: {formatAngle(serverOpponent.yaw)} | Health: {serverOpponent.health}
          </div>
          <div>Life: {serverOpponent.lifeState === LIFE_ALIVE ? "🟢 ALIVE" : "🔴 DEAD"}</div>

          <div className="debug-section-title debug-section-network">=== NETWORK ===</div>
          <div>RTT: {Math.round(rtt)}ms</div>
          <div>
            Input Seq: {inputSeq} | Last Ack: {lastAckedSeq}
          </div>
          <div>
            Unacked Inputs: {unackedInputCount} | Remote Snapshots: {remoteSnapshotCount}
          </div>
        </div>
      )}

      {/* Death overlay */}
      {serverSelf.lifeState !== LIFE_ALIVE && (
        <div className="death-overlay">
          <span>RESPAWNING...</span>
        </div>
      )}
    </div>
  );
}
