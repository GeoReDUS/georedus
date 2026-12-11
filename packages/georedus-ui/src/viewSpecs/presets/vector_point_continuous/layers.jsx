import { Z_OVERLAY_BASE_1000 } from '../../zIndexes'
import { basicTooltip } from '../util'
import { resolve } from '@orioro/resolve'
import { parseStepsToItems } from '@orioro/react-chart-util'

import { MAIN_SOURCE_ID } from './sources'
import {
  GEOREDUS_LABELED_RESTRICTED_USE_COLORS,
  resolveColor,
  schemeGeoReDUS,
  zoomSensitiveLinearSizes,
} from '../../util'

import { validNumericalValues } from '../util/sizeScaleStopsResolvers'
import {
  CLASSIFICATION_METHOD_LABELS,
  DEFAULT_RADIUS,
  SIZE_MAX,
  SIZE_MIN,
  ZOOM_BREAKPOINT,
} from './consts'

const DEFAULT_NUMBER_FORMAT = ['pt-BR', { maximumFractionDigits: 0 }]

//
// Builds a zoom sensitive step expression from radius scale stops
// ([size_0, break_1, size_1, ...]), mirroring zoomSensitiveLinearSizes:
// sizes are halved below ZOOM_BREAKPOINT
//
function _zoomSensitiveStepSizes({ variable, fallbackValue, stops }) {
  const _stepExp = (scale) => [
    'step',
    ['coalesce', variable, fallbackValue],
    ...stops.map((entry, index) => (index % 2 === 0 ? entry * scale : entry)),
  ]

  return ['step', ['zoom'], _stepExp(0.5), ZOOM_BREAKPOINT, _stepExp(1)]
}

function _classifiedRadiusLegend({ viewSpec, radiusData, color }) {
  const methodLabel =
    CLASSIFICATION_METHOD_LABELS[radiusData.classificationMethod.type]

  const items = parseStepsToItems(
    radiusData.radiusScaleStops,
    {
      number: viewSpec.style.radius.numberFormat || DEFAULT_NUMBER_FORMAT,
      below: 'Abaixo de ${0}',
      above: 'Acima de ${0}',
    },
    {},
  )

  //
  // Custom classification may define one label per class,
  // ordered from the smallest to the largest class
  //
  const customLabels =
    radiusData.classificationMethod.type === 'custom' &&
    Array.isArray(radiusData.classificationMethod.labels)
      ? radiusData.classificationMethod.labels
      : null

  return {
    type: 'CategoricalLegend',
    title: methodLabel ? `${viewSpec.label} (${methodLabel})` : viewSpec.label,
    unit: viewSpec.measure_unit,
    items: items.map((item, index) => {
      //
      // parseStepsToItems names the step output `color`,
      // here it is the circle radius
      //
      const diameter = item.color * 2

      return {
        id: index,
        //
        // Single class (all values equal): parseStepsToItems
        // label would be 'Abaixo de undefined'
        //
        label:
          //
          // parseStepsToItems returns items from the largest
          // to the smallest class
          //
          customLabels?.[items.length - 1 - index] ??
          (items.length === 1 ? 'Com dados' : item.label),
        box: {
          style: {
            width: diameter,
            height: diameter,
            minWidth: diameter,
            flexShrink: 0,
            backgroundColor: color,
            border: 'none',
            borderRadius: '50%',
          },
        },
      }
    }),
  }
}

const NO_DATA_COLOR = GEOREDUS_LABELED_RESTRICTED_USE_COLORS.cinza_claro.value

function _main_circle_legends(props, viewSpec, allViewSpecs, context) {
  const _legends = resolve.fn((ctx) => {
    const _resolvedColor =
      resolveColor(viewSpec.style?.color) || schemeGeoReDUS.laranja

    const radiusData = ctx.view?.metadata?.radiusData

    //
    // Fixed radius: single color legend
    //
    if (!viewSpec.style?.radius?.valueKey || !radiusData) {
      return [
        {
          type: 'CategoricalLegend',
          title: viewSpec.label,
          items: [{ label: viewSpec.label, color: _resolvedColor }],
        },
      ]
    }

    const _values = validNumericalValues(radiusData.values)

    const dataLegend = {
      type: 'CategoricalLegend',
      title: viewSpec.label,

      items: [
        {
          label: 'Com dados',
          color: _resolvedColor,
        },
        {
          label: 'Sem dados',
          color: NO_DATA_COLOR,
        },
      ],
    }

    if (_values.length === 0) {
      return [dataLegend]
    }

    return [
      dataLegend,
      radiusData.radiusScaleStops
        ? _classifiedRadiusLegend({
            viewSpec,
            radiusData,
            color: _resolvedColor,
          })
        : {
            type: 'ProportionalSymbolLegend',
            unit: viewSpec.measure_unit,
            title: viewSpec.label,
            min: Math.min(..._values),
            max: Math.max(..._values),
            sizeMin: SIZE_MIN * 2,
            sizeMax: SIZE_MAX * 2,
            numberFormat:
              viewSpec.style.radius.numberFormat || DEFAULT_NUMBER_FORMAT,
          },
    ]
  })
  return _legends
}

function _main_circle(props, viewSpec, allViewSpecs, context) {
  const {} = props
  const { source_layer } = viewSpec
  return {
    zIndex: Z_OVERLAY_BASE_1000,
    source: MAIN_SOURCE_ID,
    'source-layer': source_layer,
    interactive: true,
    type: 'circle',

    // 'circle-sort-key': resolve.fn((ctx) => {
    //   if (!viewSpec.style.radius?.valueKey) {
    //     return 0
    //   }

    //   return ['coalesce', ['get', viewSpec.style.radius.valueKey], 0]
    // }),
    paint: {
      'circle-color': resolve.fn((ctx) => {
        const _resolvedColor =
          resolveColor(viewSpec.style?.color) || schemeGeoReDUS.laranja

        if (viewSpec.style?.radius?.valueKey) {
          return [
            'case',
            [
              '==',
              ['typeof', ['get', viewSpec.style?.radius?.valueKey]],
              'number',
            ],
            _resolvedColor,
            NO_DATA_COLOR,
          ]
        } else {
          return _resolvedColor
        }
      }),
      'circle-opacity': 1,
      'circle-radius': resolve.fn((ctx) => {
        const radiusData = ctx.view?.metadata?.radiusData

        if (!viewSpec.style.radius?.valueKey || !radiusData) {
          return DEFAULT_RADIUS
        }

        const values = validNumericalValues(radiusData.values)

        if (values.length === 0) {
          return DEFAULT_RADIUS
        }

        const variable = ['get', viewSpec.style.radius.valueKey]

        if (radiusData.radiusScaleStops) {
          return _zoomSensitiveStepSizes({
            variable,
            //
            // Features without data get the smallest size
            // (they are also painted with NO_DATA_COLOR)
            //
            fallbackValue: Math.min(...values) - 1,
            stops: radiusData.radiusScaleStops,
          })
        }

        return zoomSensitiveLinearSizes({
          variable,
          minValue: Math.min(...values),
          maxValue: Math.max(...values),
          minSize: SIZE_MIN,
          maxSize: SIZE_MAX,
        })
      }),
    },
    legends: _main_circle_legends(props, viewSpec, allViewSpecs, context),
    tooltip: basicTooltip(viewSpec.tooltip),
  }
}

export function layers(viewSpec, allViewSpecs, context) {
  const { source_layer } = viewSpec

  if (!source_layer) {
    throw new Error('source_layer must be defined')
  }

  return {
    [`main_circle`]: _main_circle({}, viewSpec, allViewSpecs, context),
  }
}
