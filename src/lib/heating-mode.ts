export type HeatingMode = "AUTO" | "ALL ON" | "ALL OFF" | "KAMNA";

export function isHeatingMode(value: unknown): value is HeatingMode {
  return value === "AUTO" || value === "ALL ON" || value === "ALL OFF" || value === "KAMNA";
}

export function isCommandId(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
