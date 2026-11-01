// Fixed SVG geometry shared by the three charts (viewBox units, about 1 px at 360 px wide).
// Layout only: no value geometry here (that comes from chartScale fractions).
export const VIEW_WIDTH = 320
export const VIEW_HEIGHT = 180
export const PLOT_LEFT = 8
export const PLOT_WIDTH = 304
export const BASELINE_Y = 158
export const PLOT_HEIGHT = 124
export const LABEL_Y = 174

export function slotWidth(count: number): number {
  return PLOT_WIDTH / count
}

export function slotLeft(index: number, count: number): number {
  return PLOT_LEFT + slotWidth(count) * index
}

export function slotCenter(index: number, count: number): number {
  return slotLeft(index, count) + slotWidth(count) / 2
}
