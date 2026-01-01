import type { CreateSessionResponse, JoinSessionResponse } from "../../shared/types";

const API_BASE = "";

export async function createSession(): Promise<CreateSessionResponse> {
  const response = await fetch(`${API_BASE}/api/sessions/create`, {
    method: "POST",
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to create session");
  }

  return response.json();
}

export async function joinSession(roomCode: string): Promise<JoinSessionResponse> {
  const response = await fetch(`${API_BASE}/api/sessions/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ roomCode }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to join session");
  }

  return response.json();
}

export async function leaveSession(sessionId: string, playerId: string): Promise<void> {
  await fetch(`${API_BASE}/api/sessions/leave`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, playerId }),
  });
}

export async function startGame(sessionId: string, playerId: string): Promise<{ matchId: string }> {
  const response = await fetch(`${API_BASE}/api/sessions/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, playerId }),
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || "Failed to start game");
  }

  return response.json();
}
