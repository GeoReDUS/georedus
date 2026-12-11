// Circle radius (px) range, at zoom >= ZOOM_BREAKPOINT.
// Below ZOOM_BREAKPOINT sizes are halved (see zoomSensitiveLinearSizes)
export const SIZE_MIN = 6
export const SIZE_MAX = 25
export const ZOOM_BREAKPOINT = 12

export const DEFAULT_RADIUS = 10
export const DEFAULT_CLASSIFICATION_K = 5

// Value of the confSchema select that disables classification
// (linear proportional radius)
export const CONTINUOUS = 'continuous'

export const CLASSIFICATION_METHOD_LABELS = {
  [CONTINUOUS]: 'Contínuo',
  naturalBreaks: 'Quebras naturais',
  quantile: 'Quantis',
  equalIntervals: 'Intervalos iguais',
  custom: 'Personalizado',
}
