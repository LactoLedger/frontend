import { registerSessionEndCleanup } from '../../auth/sessionCleanup'
import { farmerCache } from './farmerCache'

// Logout, expiry and 401 remove cached Farmer mobile numbers. Imported for its side effect by useFarmerLookup.
registerSessionEndCleanup(() => farmerCache.clear())
