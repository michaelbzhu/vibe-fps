import { MSG_EVENT, MSG_PING, MSG_PONG, MSG_SNAPSHOT } from "../../shared/constants";
import {
  decodeEvent,
  decodeHeader,
  decodePing,
  decodePong,
  decodeSnapshot,
  encodeInput,
  encodePing,
  encodePong,
} from "../../shared/protocol";
import type { GameEvent, InputFrame, Snapshot, WsMessage } from "../../shared/types";
import type { SessionWebSocket } from "./sessionWs";

export type SnapshotHandler = (snapshot: Snapshot) => void;
export type EventHandler = (event: GameEvent) => void;

export class RTCClient {
  private pc: RTCPeerConnection | null = null;
  private snapshotsChannel: RTCDataChannel | null = null;
  private eventsChannel: RTCDataChannel | null = null;
  private inputsChannel: RTCDataChannel | null = null;
  private sessionWs: SessionWebSocket;
  private playerId: string;

  private snapshotHandlers: SnapshotHandler[] = [];
  private eventHandlers: EventHandler[] = [];

  // Clock sync
  private rttSamples: number[] = [];
  private serverTimeOffset = 0;

  constructor(sessionWs: SessionWebSocket, playerId: string) {
    this.sessionWs = sessionWs;
    this.playerId = playerId;

    // Listen for signaling messages
    this.sessionWs.onMessage(this.handleSignaling.bind(this));
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });

      let channelsOpened = 0;
      const totalChannels = 3;
      let connectionTimeout: ReturnType<typeof setTimeout>;

      const checkAllChannelsOpen = () => {
        channelsOpened++;
        console.log(`[RTC] Channel opened (${channelsOpened}/${totalChannels})`);
        if (channelsOpened === totalChannels) {
          clearTimeout(connectionTimeout);
          console.log("[RTC] All channels open, connection ready");
          resolve();
        }
      };

      // Set a timeout for connection
      connectionTimeout = setTimeout(() => {
        console.error("[RTC] Connection timeout");
        reject(new Error("WebRTC connection timeout"));
      }, 10000);

      // Create data channels BEFORE creating the offer
      // The server will receive these channels via ondatachannel
      this.snapshotsChannel = this.pc.createDataChannel("snapshots", {
        ordered: false,
        maxRetransmits: 0,
      });
      this.setupSnapshotsChannel(this.snapshotsChannel);
      this.snapshotsChannel.onopen = () => {
        console.log(`[RTC] Snapshots channel opened, state: ${this.snapshotsChannel?.readyState}`);
        checkAllChannelsOpen();
      };

      this.eventsChannel = this.pc.createDataChannel("events", {
        ordered: true,
      });
      this.setupEventsChannel(this.eventsChannel);
      this.eventsChannel.onopen = () => {
        console.log(`[RTC] Events channel opened, state: ${this.eventsChannel?.readyState}`);
        checkAllChannelsOpen();
        this.startPingLoop();
      };

      this.inputsChannel = this.pc.createDataChannel("inputs", {
        ordered: false,
        maxRetransmits: 0,
      });
      this.setupInputsChannel(this.inputsChannel);
      this.inputsChannel.onopen = () => {
        console.log(`[RTC] Inputs channel opened, state: ${this.inputsChannel?.readyState}`);
        checkAllChannelsOpen();
      };

      // Handle ICE candidates
      this.pc.onicecandidate = (event) => {
        if (event.candidate) {
          this.sessionWs.send({
            type: "signal_ice",
            candidate: event.candidate.toJSON(),
            playerId: this.playerId,
          });
        }
      };

      // Handle connection state changes
      this.pc.onconnectionstatechange = () => {
        console.log(`[RTC] Connection state: ${this.pc?.connectionState}`);
        if (this.pc?.connectionState === "failed") {
          clearTimeout(connectionTimeout);
          reject(new Error("WebRTC connection failed"));
        }
      };

      // Handle ICE connection state changes
      this.pc.oniceconnectionstatechange = () => {
        console.log(`[RTC] ICE connection state: ${this.pc?.iceConnectionState}`);
      };

      // Handle data channel events
      this.pc.ondatachannel = (event) => {
        console.log(`[RTC] Received data channel: ${event.channel.label}`);
      };

      // Create offer (includes the data channels we just created)
      this.pc
        .createOffer()
        .then((offer) => {
          return this.pc!.setLocalDescription(offer).then(() => offer);
        })
        .then((offer) => {
          // Send offer to server via WebSocket
          this.sessionWs.send({
            type: "signal_offer",
            sdp: offer.sdp!,
            playerId: this.playerId,
          });
        })
        .catch((err) => {
          clearTimeout(connectionTimeout);
          reject(err);
        });
    });
  }

  private handleSignaling(message: WsMessage): void {
    if (message.type === "signal_answer" && this.pc) {
      this.pc.setRemoteDescription(
        new RTCSessionDescription({
          type: "answer",
          sdp: message.sdp,
        })
      );
    } else if (message.type === "signal_ice" && this.pc) {
      this.pc.addIceCandidate(new RTCIceCandidate(message.candidate));
    }
  }

  private setupSnapshotsChannel(channel: RTCDataChannel): void {
    channel.binaryType = "arraybuffer";

    channel.onerror = (e) => {
      console.error("[RTC] Snapshots channel error:", e);
    };

    channel.onmessage = (event) => {
      const data = event.data as ArrayBuffer;
      const message = decodeHeader(data);
      if (!message) {
        console.error("[RTC] Failed to decode snapshot header");
        return;
      }

      if (message.msgType === MSG_SNAPSHOT) {
        const snapshot = decodeSnapshot(message.payload);
        this.snapshotHandlers.forEach((handler) => {
          handler(snapshot);
        });
      }
    };
  }

  private setupEventsChannel(channel: RTCDataChannel): void {
    channel.binaryType = "arraybuffer";

    channel.onerror = (e) => {
      console.error("[RTC] Events channel error:", e);
    };

    channel.onmessage = (event) => {
      const data = event.data as ArrayBuffer;
      const message = decodeHeader(data);
      if (!message) {
        console.error("[RTC] Failed to decode event header");
        return;
      }

      if (message.msgType === MSG_EVENT) {
        const gameEvent = decodeEvent(message.payload);
        console.log(`[RTC] Decoded event:`, gameEvent?.type);
        if (gameEvent) {
          this.eventHandlers.forEach((handler) => {
            handler(gameEvent);
          });
        }
      } else if (message.msgType === MSG_PONG) {
        const pong = decodePong(message.payload);
        this.handlePong(pong);
      } else if (message.msgType === MSG_PING) {
        const ping = decodePing(message.payload);
        const now = Date.now();
        const pong = encodePong(ping.clientSendTimeMs, now, now);
        if (this.eventsChannel && this.eventsChannel.readyState === "open") {
          this.eventsChannel.send(pong);
        }
      }
    };
  }

  private setupInputsChannel(channel: RTCDataChannel): void {
    channel.binaryType = "arraybuffer";

    channel.onerror = (e) => {
      console.error("[RTC] Inputs channel error:", e);
    };

    // Input channel is for sending only
  }

  onSnapshot(handler: SnapshotHandler): void {
    this.snapshotHandlers.push(handler);
  }

  onEvent(handler: EventHandler): void {
    this.eventHandlers.push(handler);
  }

  sendInput(frames: InputFrame[]): void {
    if (this.inputsChannel && this.inputsChannel.readyState === "open") {
      const data = encodeInput(frames);
      this.inputsChannel.send(data);
    }
  }

  private pingInterval: ReturnType<typeof setInterval> | null = null;

  private startPingLoop(): void {
    if (this.pingInterval) return;

    this.pingInterval = setInterval(() => {
      if (this.eventsChannel && this.eventsChannel.readyState === "open") {
        const ping = encodePing(Date.now());
        this.eventsChannel.send(ping);
      }
    }, 1000); // Ping every second
  }

  private handlePong(pong: {
    clientSendTimeMs: number;
    serverRecvTimeMs: number;
    serverSendTimeMs: number;
  }): void {
    const now = Date.now();
    const now32 = now >>> 0;
    const rtt = (now32 - pong.clientSendTimeMs) >>> 0;

    // Keep last 10 RTT samples
    this.rttSamples.push(rtt);
    if (this.rttSamples.length > 10) {
      this.rttSamples.shift();
    }

    // Calculate server time offset (NTP-style)
    // Use 32-bit arithmetic for consistency with protocol
    const oneWayDelay = rtt / 2;
    this.serverTimeOffset = pong.serverSendTimeMs + oneWayDelay - now32;
  }

  get rtt(): number {
    if (this.rttSamples.length === 0) return 0;
    return this.rttSamples.reduce((a, b) => a + b, 0) / this.rttSamples.length;
  }

  get estimatedServerTime(): number {
    // Add the 32-bit relative offset to the current full 64-bit local time
    return Date.now() + this.serverTimeOffset;
  }

  get isConnected(): boolean {
    return (
      this.pc?.connectionState === "connected" &&
      this.snapshotsChannel?.readyState === "open" &&
      this.eventsChannel?.readyState === "open"
    );
  }

  disconnect(): void {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }

    if (this.snapshotsChannel) this.snapshotsChannel.close();
    if (this.eventsChannel) this.eventsChannel.close();
    if (this.inputsChannel) this.inputsChannel.close();
    if (this.pc) this.pc.close();

    this.pc = null;
    this.snapshotsChannel = null;
    this.eventsChannel = null;
    this.inputsChannel = null;
  }
}
