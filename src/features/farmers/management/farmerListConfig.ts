export const SEARCH_DEBOUNCE_MS = 300;

export const FARMER_LIST_DEFAULTS = {
  sort: "createdAt",
  order: "desc" as const,
  sorts: ["mobileNumber", "createdAt"] as const,
};
