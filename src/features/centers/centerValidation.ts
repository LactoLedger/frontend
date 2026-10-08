export const CENTER_NAME_MAX = 150;
export const CENTER_REGION_MAX = 100;

export function validateCenterName(text: string): string | null {
  const value = text.trim();
  if (value === "") return "Enter the name of the Collection Center.";
  if (value.length > CENTER_NAME_MAX) return "The name can have at most 150 characters.";
  return null;
}

export function validateCenterRegion(text: string): string | null {
  const value = text.trim();
  if (value === "") return "Enter the region.";
  if (value.length > CENTER_REGION_MAX) return "The region can have at most 100 characters.";
  return null;
}
