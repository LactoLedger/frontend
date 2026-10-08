// Tests read the current URL (path + search + hash) through currentLocation().
export const spy = { location: "" };
export const currentLocation = () => spy.location;
