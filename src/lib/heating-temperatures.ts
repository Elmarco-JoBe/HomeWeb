export const heatingSensorNames = [
  "TempAcuUpper",
  "TempAcuBottom",
  "TempSystemDirect",
] as const;

export type HeatingTemperature = {
  name: (typeof heatingSensorNames)[number];
  temperature: number | null;
  measuredAt: string | null;
};
