export function isLocalHost(apiBase: string): boolean
export function forbiddenKeys(value: unknown, path?: string): string[]
export function isDay(text: unknown): boolean
export function checkAggregate(kind: 'volume' | 'quality' | 'payouts', body: unknown): string[]
export function centerIds(body: unknown): string[]
export function sameIds(first: string[], second: string[]): boolean
