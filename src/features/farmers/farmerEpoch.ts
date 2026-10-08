// Incremented when a session ends. A Farmer refresh that started before that must not
// repopulate the cache afterwards (it would leave mobile numbers behind after logout).
let epoch = 0

export const currentFarmerEpoch = () => epoch
export const bumpFarmerEpoch = () => {
  epoch += 1
}
