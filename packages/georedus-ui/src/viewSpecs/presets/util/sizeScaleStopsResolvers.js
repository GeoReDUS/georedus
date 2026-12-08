import { scaleQuantile } from 'd3-scale'
import { ckmeans } from 'simple-statistics'

//
// Size scale stops resolvers
//
// Each resolver receives a list of values and a classification method and
// returns MapLibre `step` stops in the form:
//
//   [size_0, break_1, size_1, break_2, size_2, ..., break_n, size_n]
//
// - `break_i` are the internal class boundaries (strictly ascending)
// - `size_i` goes linearly from `sizeMin` (first class) to `sizeMax` (last class)
//
// The stops may be used directly in a step expression:
//   ['step', ['get', valueKey], ...stops]
//
// Based on gtfs_lines/metadata/widthScaleStopsResolvers.js
// (TODO: migrate gtfs_lines to this shared implementation)
//

export function validNumericalValues(values) {
  return (values || []).filter(
    (value) => typeof value === 'number' && !Number.isNaN(value),
  )
}

function _sizeForIndex(index, count, sizeMin, sizeMax) {
  return count > 1
    ? sizeMin + ((sizeMax - sizeMin) * index) / (count - 1)
    : sizeMax
}

//
// Removes duplicate / non-ascending breaks, as MapLibre step
// expressions require strictly ascending stop inputs
//
function _strictlyAscending(breaks) {
  return validNumericalValues(breaks).reduce((acc, breakValue) => {
    return acc.length === 0 || breakValue > acc[acc.length - 1]
      ? [...acc, breakValue]
      : acc
  }, [])
}

export function sizeStopsFromBreaks(breaks, { sizeMin, sizeMax }) {
  const _breaks = _strictlyAscending(breaks)
  const classCount = _breaks.length + 1

  return [
    _sizeForIndex(0, classCount, sizeMin, sizeMax),
    ..._breaks.flatMap((breakValue, index) => [
      breakValue,
      _sizeForIndex(index + 1, classCount, sizeMin, sizeMax),
    ]),
  ]
}

function equalIntervals({ values, classificationMethod, sizeMin, sizeMax }) {
  const k = classificationMethod.k
  const validValues = validNumericalValues(values)
  const min = Math.min(...validValues)
  const max = Math.max(...validValues)

  const breaks = new Array(k - 1)
    .fill(null)
    .map((_, index) => min + ((max - min) * (index + 1)) / k)

  return sizeStopsFromBreaks(breaks, { sizeMin, sizeMax })
}

function quantile({ values, classificationMethod, sizeMin, sizeMax }) {
  const k = classificationMethod.k
  const validValues = validNumericalValues(values)

  const breaks = scaleQuantile()
    .domain(validValues)
    .range(new Array(k).fill(null).map((_, idx) => idx))
    .quantiles()

  return sizeStopsFromBreaks(breaks, { sizeMin, sizeMax })
}

function naturalBreaks({ values, classificationMethod, sizeMin, sizeMax }) {
  const validValues = validNumericalValues(values)

  //
  // ckmeans throws if k is greater than the number of unique values
  //
  const k = Math.min(classificationMethod.k, new Set(validValues).size)

  if (k < 2) {
    return sizeStopsFromBreaks([], { sizeMin, sizeMax })
  }

  const groups = ckmeans(validValues, k)

  //
  // Each group's first (smallest) value is the lower boundary of its class.
  // The first group has no lower boundary (it is the "below" class).
  //
  const breaks = groups.slice(1).map((group) => group[0])

  return sizeStopsFromBreaks(breaks, { sizeMin, sizeMax })
}

function custom({ classificationMethod, sizeMin, sizeMax }) {
  return sizeStopsFromBreaks(
    [...(classificationMethod.breaks || [])].sort((a, b) => a - b),
    { sizeMin, sizeMax },
  )
}

export const SIZE_SCALE_STOPS_RESOLVERS = {
  equalIntervals,
  quantile,
  naturalBreaks,
  custom,
}
