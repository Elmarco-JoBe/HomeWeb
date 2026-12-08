export const sectionKeys = ["rooms", "heating", "weather", "outputs"] as const;
export type SectionKey = (typeof sectionKeys)[number];
export type SectionPreferences = Record<SectionKey, boolean>;

export const defaultSectionPreferences: SectionPreferences = {
  rooms: false,
  heating: false,
  weather: false,
  outputs: false,
};

export function isSectionKey(value: unknown): value is SectionKey {
  return typeof value === "string" && sectionKeys.some((key) => key === value);
}
