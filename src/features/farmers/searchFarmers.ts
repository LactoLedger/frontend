export interface SearchableFarmer {
  mobileNumber: string
  registrationComplete: boolean
}

export const MAX_SEARCH_RESULTS = 20

const digitsOf = (text: string) => text.replace(/\D/g, '')

// Staff type the last few digits, so match on "contains" over digits only.
export function searchFarmers<T extends SearchableFarmer>(
  farmers: readonly T[],
  query: string,
): T[] {
  const wanted = digitsOf(query)
  if (wanted === '') return []
  return farmers
    .filter((farmer) => digitsOf(farmer.mobileNumber).includes(wanted))
    .sort((a, b) => {
      if (a.registrationComplete !== b.registrationComplete) return a.registrationComplete ? -1 : 1
      return a.mobileNumber < b.mobileNumber ? -1 : a.mobileNumber > b.mobileNumber ? 1 : 0
    })
    .slice(0, MAX_SEARCH_RESULTS)
}
