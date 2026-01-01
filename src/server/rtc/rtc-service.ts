import type { RTCDataChannel, RTCIceServer, RTCPeerConnection } from "werift";
import { RTCIceCandidate, RTCSessionDescription } from "werift";
import { MSG_INPUT, MSG_PING, MSG_PONG } from "../../shared/constants";
import {
  decodeHeader,
  decodeInput,
  decodePing,
  decodePong,
  encodePing,
  encodePong,
} from "../../shared/protocol";
import type { IEventBus } from "../events/event-bus";
import type { Clock } from "../interfaces/clock";
import type { PeerConnectionFactory } from "../interfaces/peer-connection-factory";
import type { Timer, TimerHandle } from "../interfaces/timer";
import type { RtcError } from "../types/errors";
import { Err, Ok, type Result } from "../types/result";

/**
 * Configuration for the RTC service.
 */
export interface RtcConfig {
  iceServers: RTCIceServer[];
  pingIntervalMs: number;
}

/**
 * Internal connection state for a player.
 */
interface PlayerConnection {
  playerId: string;
  sessionId: string;
  pc: RTCPeerConnection;
  snapshotsChannel: RTCDataChannel | null;
  eventsChannel: RTCDataChannel | null;
  inputsChannel: RTCDataChannel | null;
  channelsOpen: number;
  rtcReadyNotified: boolean;
  pingInterval: TimerHandle | null;
}

/**
 * Callback for handling input frames.
 */
export type InputHandler = (
  sessionId: string,
  playerId: string,
  frames: ReturnType<typeof decodeInput>
) => void;

/**
 * Manages WebRTC connections with proper lifecycle.
 * Emits events when players are ready/disconnected.
 */
export class RtcService {
  private connections = new Map<string, PlayerConnection>();
  private inputHandler: InputHandler | null = null;

  constructor(
    private peerFactory: PeerConnectionFactory,
    private eventBus: IEventBus,
    private timer: Timer,
    private clock: Clock,
    private config: RtcConfig
  ) {}

  /**
   * Set the handler for input frames.
   */
  setInputHandler(handler: InputHandler): void {
    this.inputHandler = handler;
  }

  /**
   * Handle an incoming offer from a client.
   */
  async handleOffer(
    sessionId: string,
    playerId: string,
    sdp: string
  ): Promise<Result<string, RtcError>> {
    let conn = this.connections.get(playerId);

    if (!conn) {
      try {
        conn = await this.createConnection(sessionId, playerId);
      } catch (e) {
        return Err({
          code: "CONNECTION_FAILED",
          message: `Failed to create connection: ${e}`,
        });
      }
    }

    try {
      const offer = new RTCSessionDescription(sdp, "offer");
      await conn.pc.setRemoteDescription(offer);

      const answer = await conn.pc.createAnswer();
      await conn.pc.setLocalDescription(answer);

      return Ok(conn.pc.localDescription!.sdp);
    } catch (e) {
      return Err({ code: "OFFER_FAILED", message: String(e) });
    }
  }

  /**
   * Handle an ICE candidate from a client.
   */
  async handleIceCandidate(playerId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const conn = this.connections.get(playerId);
    if (!conn) return;

    try {
      const candidateObj = {
        ...candidate,
        sdpMid: candidate.sdpMid ?? undefined,
        sdpMLineIndex: candidate.sdpMLineIndex ?? undefined,
      };
      const iceCandidate = new RTCIceCandidate(candidateObj);
      await conn.pc.addIceCandidate(iceCandidate);
    } catch (e) {
      console.error("[RTC] Failed to add ICE candidate:", e);
    }
  }

  /**
   * Send data to a player.
   */
  send(playerId: string, data: ArrayBuffer, reliable: boolean): boolean {
    const conn = this.connections.get(playerId);
    if (!conn) {
      console.log(`[RTC] No connection for player ${playerId}`);
      return false;
    }

    const channel = reliable ? conn.eventsChannel : conn.snapshotsChannel;
    if (channel && channel.readyState === "open") {
      channel.send(Buffer.from(data));
      return true;
    }

    const channelName = reliable ? "events" : "snapshots";
    console.log(
      `[RTC] Channel ${channelName} not open for player ${playerId}, state: ${channel?.readyState}`
    );
    return false;
  }

  /**
   * Check if a player has an active connection.
   */
  hasActiveConnection(playerId: string): boolean {
    const conn = this.connections.get(playerId);
    return conn !== undefined && conn.pc.connectionState === "connected";
  }

  /**
   * Clean up a connection.
   */
  cleanup(playerId: string): void {
    const conn = this.connections.get(playerId);
    if (!conn) return;

    if (conn.pingInterval) {
      this.timer.clearInterval(conn.pingInterval);
      conn.pingInterval = null;
    }

    if (conn.snapshotsChannel) conn.snapshotsChannel.close();
    if (conn.eventsChannel) conn.eventsChannel.close();
    if (conn.inputsChannel) conn.inputsChannel.close();
    conn.pc.close();

    this.connections.delete(playerId);

    this.eventBus.emit({
      type: "rtc:player_disconnected",
      playerId,
      sessionId: conn.sessionId,
    });

    console.log(`[RTC] Cleaned up connection for player ${playerId}`);
  }

  /**
   * Clean up all connections.
   */
  cleanupAll(): void {
    for (const playerId of [...this.connections.keys()]) {
      this.cleanup(playerId);
    }
  }

  /**
   * Create a new peer connection for a player.
   */
  private async createConnection(sessionId: string, playerId: string): Promise<PlayerConnection> {
    const pc = await this.peerFactory.create(this.config.iceServers);

    const conn: PlayerConnection = {
      playerId,
      sessionId,
      pc,
      snapshotsChannel: null,
      eventsChannel: null,
      inputsChannel: null,
      channelsOpen: 0,
      rtcReadyNotified: false,
      pingInterval: null,
    };

    this.connections.set(playerId, conn);

    // Handle data channels from client
    pc.onDataChannel.subscribe((channel) => {
      console.log(`[RTC] Received channel ${channel.label} for player ${playerId}`);

      switch (channel.label) {
        case "snapshots":
          conn.snapshotsChannel = channel;
          break;
        case "events":
          conn.eventsChannel = channel;
          break;
        case "inputs":
          conn.inputsChannel = channel;
          break;
      }

      this.setupChannelHandlers(conn, channel);
    });

    // Handle ICE connection state changes
    pc.iceConnectionStateChange.subscribe(() => {
      console.log(`[RTC] ICE state for ${playerId}: ${pc.iceConnectionState}`);
      if (pc.iceConnectionState === "disconnected" || pc.iceConnectionState === "failed") {
        this.cleanup(playerId);
      }
    });

    return conn;
  }

  /**
   * Set up handlers for a data channel.
   */
  private setupChannelHandlers(conn: PlayerConnection, channel: RTCDataChannel): void {
    const name = channel.label;

    channel.onopen = () => {
      console.log(`[RTC] Channel ${name} opened for player ${conn.playerId}`);
      conn.channelsOpen++;
      console.log(`[RTC] Player ${conn.playerId} has ${conn.channelsOpen}/3 channels open`);

      // When all 3 channels are open, notify
      if (conn.channelsOpen === 3 && !conn.rtcReadyNotified) {
        conn.rtcReadyNotified = true;
        this.startPingLoop(conn);

        this.eventBus.emit({
          type: "rtc:player_ready",
          sessionId: conn.sessionId,
          playerId: conn.playerId,
        });
      }
    };

    channel.onclose = () => {
      console.log(`[RTC] Channel ${name} closed for player ${conn.playerId}`);
    };

    channel.onerror = (error) => {
      console.error(`[RTC] Channel ${name} error for player ${conn.playerId}:`, error);
    };

    channel.onmessage = (event) => {
      const data = event.data;
      if (typeof data === "string") {
        console.log(`[RTC] Received UNEXPECTED string message on ${name} for ${conn.playerId}`);
        return;
      }
      this.handleChannelMessage(conn, data as Buffer);
    };
  }

  /**
   * Start the ping loop for a connection.
   */
  private startPingLoop(conn: PlayerConnection): void {
    if (conn.pingInterval) return;

    conn.pingInterval = this.timer.setInterval(() => {
      if (conn.eventsChannel && conn.eventsChannel.readyState === "open") {
        const ping = encodePing(this.clock.now());
        conn.eventsChannel.send(Buffer.from(ping));
      }
    }, this.config.pingIntervalMs);
  }

  /**
   * Handle an incoming message on any channel.
   */
  private handleChannelMessage(conn: PlayerConnection, data: Buffer): void {
    const arrayBuffer = new Uint8Array(data).buffer;
    const message = decodeHeader(arrayBuffer);
    if (!message) return;

    switch (message.msgType) {
      case MSG_INPUT: {
        const frames = decodeInput(message.payload);
        if (this.inputHandler) {
          this.inputHandler(conn.sessionId, conn.playerId, frames);
        }
        break;
      }

      case MSG_PING: {
        const ping = decodePing(message.payload);
        const now = this.clock.now();

        // Send PONG back immediately
        const pong = encodePong(ping.clientSendTimeMs, now, now);
        if (conn.eventsChannel && conn.eventsChannel.readyState === "open") {
          conn.eventsChannel.send(Buffer.from(pong));
        }
        break;
      }

      case MSG_PONG: {
        const pong = decodePong(message.payload);
        const now = this.clock.now();
        const now32 = now >>> 0;
        const rtt = (now32 - pong.clientSendTimeMs) >>> 0;

        this.eventBus.emit({
          type: "rtc:rtt_updated",
          playerId: conn.playerId,
          rttMs: rtt,
        });
        break;
      }
    }
  }
}
