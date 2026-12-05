export const roomNames = [
  "Adam's room",
  "Mary's room",
  "Parents kingdom",
  "Working room",
  "Living room",
  "Kitchen",
  "Bathroom",
  "Toilet",
] as const;

export type RoomTemperature = {
  name: string;
  temperature: number | null;
  setpoint: number | null;
};
