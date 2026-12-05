import { roomNames } from "./room-names";

export const MIN_ROOM_SETPOINT = 5;
export const MAX_ROOM_SETPOINT = 30;
export const MAX_MANUAL_SECONDS = 7 * 24 * 60 * 60;

export type RoomSetpoint = {
  room: string;
  temperature: number;
  endtime: number;
};

export function isRoomSetpoint(value: unknown, now: number): value is RoomSetpoint {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const input = value as Record<string, unknown>;
  return typeof input.room === "string" && roomNames.some((room) => room === input.room) &&
    typeof input.temperature === "number" && Number.isFinite(input.temperature) &&
    input.temperature >= MIN_ROOM_SETPOINT && input.temperature <= MAX_ROOM_SETPOINT &&
    Number.isInteger(input.temperature * 2) &&
    typeof input.endtime === "number" && Number.isSafeInteger(input.endtime) &&
    input.endtime > now && input.endtime <= now + MAX_MANUAL_SECONDS;
}
