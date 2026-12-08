import { interpolate } from '@orioro/util'
import { resolveAsync } from '@orioro/resolve'
import {
  SIZE_SCALE_STOPS_RESOLVERS,
  validNumericalValues,
} from '../../util/sizeScaleStopsResolvers'
import {
  CONTINUOUS,
  DEFAULT_CLASSIFICATION_K,
  SIZE_MAX,
  SIZE_MIN,
} from '../consts'

//
// Resolves the classification method, giving precedence to the
// value selected by the user in the panel (confSchema)
//
// Returns null for linear (continuous) radius
//
function _resolveClassificationMethod(style, ctx) {
  const specMethod = style.radius.classificationMethod
  const confType = ctx.view?.conf?.style?.classificationMethodType

  const type = confType || specMethod?.type

  if (!type || type === CONTINUOUS || !SIZE_SCALE_STOPS_RESOLVERS[type]) {
    return null
  }

  return {
    ...(specMethod || {}),
    type,
    k:
      ctx.view?.conf?.style?.classificationMethodK ||
      specMethod?.k ||
      DEFAULT_CLASSIFICATION_K,
  }
}

export function metadata(viewSpec, allViewSpecs, context) {
  const { style } = viewSpec

  const radiusData = style.radius?.values
    ? resolveAsync.fn(async (ctx) => {
        //
        // resolve values
        //
        const resolvedValues = (
          typeof style.radius.values === 'string'
            ? // style.radius.values is an URL
              await fetch(
                interpolate(style.radius.values, {
                  METADATA_API_ENDPOINT: context.METADATA_API_ENDPOINT,
                  municipioId: context.municipioId,

                  //
                  // TODO: remove these hotfixes
                  //
                  municipioId_SUS: context.municipioId.substr(0, 6),
                }),
              ).then((res) => res.json())
            : Array.isArray(style.radius.values)
              ? style.radius.values
              : []
        ).map((entry) => (typeof entry === 'number' ? entry : entry.value))

        //
        // Resolve radius scale stops (classified radius)
        //
        const classificationMethod = _resolveClassificationMethod(style, ctx)
        const validValues = validNumericalValues(resolvedValues)

        const radiusScaleStops =
          classificationMethod && validValues.length > 0
            ? SIZE_SCALE_STOPS_RESOLVERS[classificationMethod.type]({
                values: validValues,
                classificationMethod,
                sizeMin: SIZE_MIN,
                sizeMax: SIZE_MAX,
              })
            : null

        return {
          values: resolvedValues,
          classificationMethod,
          radiusScaleStops,
        }
      })
    : null

  return {
    radiusData,
  }
}
