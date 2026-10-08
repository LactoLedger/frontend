import { registerSessionEndCleanup } from '../../auth/sessionCleanup'
import { farmerCache } from './farmerCache'
import { bumpFarmerEpoch } from './farmerEpoch'

// Logout, expiry and 401 remove cached Farmer mobile numbers. Imported for its side effect by useFarmerLookup.
registerSessionEndCleanup(async () => {
  bumpFarmerEpoch() // first: in-flight refreshes must not write after the clear
  await farmerCache.clear()
})
