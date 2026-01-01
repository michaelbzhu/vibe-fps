import { type RTCIceServer, RTCPeerConnection } from "werift";
import type { PeerConnectionFactory } from "../interfaces/peer-connection-factory";

/**
 * Production implementation of PeerConnectionFactory using werift.
 */
export class WeriftPeerFactory implements PeerConnectionFactory {
  async create(iceServers: RTCIceServer[]): Promise<RTCPeerConnection> {
    return new RTCPeerConnection({ iceServers });
  }
}
