export const roomNames = [
  "Obývák",
  "Ložnice",
  "Kuchyň",
  "WC",
  "Koupelna",
  "Adam pokoj",
  "Maru pokoj",
  "Pracovna",
] as const;

export type RoomTemperature = {
  name: string;
  temperature: number | null;
  setpoint: number | null;
};
