import type { RTCDataChannel, RTCIceServer, RTCPeerConnection } from "werift";

/**
 * Interface for creating WebRTC peer connections.
 * Allows injection of mock implementations for testing.
 */
export interface PeerConnectionFactory {
  /** Create a new RTCPeerConnection with the given ICE servers */
  create(iceServers: RTCIceServer[]): Promise<RTCPeerConnection>;
}

/**
 * Interface for a data channel with simplified event handling.
 */
export interface DataChannel {
  readonly label: string;
  readonly readyState: string;
  send(data: ArrayBuffer | Buffer): void;
  close(): void;
  onOpen(handler: () => void): void;
  onClose(handler: () => void): void;
  onError(handler: (error: unknown) => void): void;
  onMessage(handler: (data: Buffer) => void): void;
}

/**
 * Interface for a peer connection with simplified event handling.
 */
export interface PeerConnection {
  readonly connectionState: string;
  readonly iceConnectionState: string;
  readonly localDescription: { sdp: string } | null;
  setRemoteDescription(desc: { type: string; sdp: string }): Promise<void>;
  createAnswer(): Promise<{ sdp: string }>;
  setLocalDescription(desc: { sdp: string }): Promise<void>;
  addIceCandidate(candidate: RTCIceCandidateInit): Promise<void>;
  close(): void;
  onDataChannel(handler: (channel: RTCDataChannel) => void): void;
  onConnectionStateChange(handler: (state: string) => void): void;
  onIceConnectionStateChange(handler: (state: string) => void): void;
}
