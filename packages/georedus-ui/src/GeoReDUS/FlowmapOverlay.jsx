import React, { useLayoutEffect, useMemo, useReducer, useState } from 'react'
import { useControl } from 'react-map-gl/maplibre'
import { MapLibreOverlay } from '@deck.gl/maplibre'
import { ScatterplotLayer } from '@deck.gl/layers'
import {
  CurvedFlowLinesLayer,
  FlowLinesLayer,
  FlowmapLayer,
} from '@flowmap.gl/layers'
import {
  colorAsRgba,
  getFlowLineAttributesByIndex,
  getLocationCoordsByIndex,
  getOuterCircleRadiusByIndex,
} from '@flowmap.gl/data'
import { HoverTooltip } from '@orioro/react-maplibre-util'
import { coordsKey } from '../viewSpecs/presets/flowmap_od/data'

const NUMBER_FORMAT = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
})

const fmt = (value) => NUMBER_FORMAT.format(value || 0)

// Selection ring: same look as flowmap.gl's hover highlight (outline of
// the outer circle, highlightColor, 2 px)
const SELECTION_WIDTH = 2

// flowmap.gl's default maximum circle radius (px) with location totals on
const MAX_CIRCLE_RADIUS = 17

// Circle sizes (px): every location stays clickable, and the largest circle
// grows until circles would overlap, within these bounds
const MIN_CIRCLE_RADIUS = 4
const MIN_MAX_CIRCLE_RADIUS = 10
const MAX_MAX_CIRCLE_RADIUS = 35
const OVERLAP_CHECK_LARGEST = 200

//
// FlowmapLayer with circle sizes that avoid overlaps and a ring around the
// selected locations. flowmap.gl only exposes the circles of the current
// clustering level as positions and radii (no ids), so the circles are
// matched by coordinates (see getIdsAtCoords / getSelectionCoordKeys in
// flowmap_od/data).
//
class SelectableFlowmapLayer extends FlowmapLayer {
  //
  // Circle sizes, by locationSizeMode:
  //   - 'total' (as flowmapper): one circle with area proportional to
  //     incoming + outgoing flows, leaving out internal flows (inside the
  //     location or the cluster);
  //   - 'flowmap': flowmap.gl's two radii, incoming + internal and
  //     outgoing + internal.
  // In both, the largest radius is the largest one without overlaps on
  // screen. The radii flowmap.gl computed are replaced in place, before the
  // sublayers are created, together with the flow line endpoint offsets so
  // the arrows start and end at the circle borders.
  //
  _resizeCircles() {
    const { locationSizeMode, getIdsAtCoords } = this.props
    const layersData = this.state?.layersData
    const circleAttributes = layersData?.circleAttributes
    const lineAttributes = layersData?.lineAttributes

    if (
      !getIdsAtCoords ||
      !circleAttributes ||
      this._resizedLayersData === layersData
    ) {
      return
    }

    const totals = this.state.dataProvider?.getLocationTotals?.()
    if (!totals) {
      return
    }

    const withInternal = locationSizeMode === 'flowmap'
    const valuesOf = (total) => {
      const incoming = Math.abs(total.incomingCount || 0)
      const outgoing = Math.abs(total.outgoingCount || 0)
      const internal = Math.abs(total.internalCount || 0)

      return withInternal
        ? [incoming + internal, outgoing + internal]
        : [incoming + outgoing, incoming + outgoing]
    }

    let max = 0
    for (const total of totals.values()) {
      max = Math.max(max, ...valuesOf(total))
    }

    const { getInRadius, getOutRadius } = circleAttributes.attributes

    //
    // Relative sizes (sqrt, so area is proportional to the flows) and screen
    // position of every circle
    //
    const viewport = this.context.viewport
    const relative = (value) => (max > 0 ? Math.sqrt(value / max) : 0)
    const circles = []
    for (let index = 0; index < circleAttributes.length; index++) {
      const coords = getLocationCoordsByIndex(circleAttributes, index)
      const key = coordsKey(coords)
      const id = getIdsAtCoords(key).find((candidate) => totals.has(candidate))
      const [inValue, outValue] = id ? valuesOf(totals.get(id)) : [0, 0]
      const [x, y] = viewport.project(coords)
      const sizeIn = relative(inValue)
      const sizeOut = relative(outValue)

      circles.push({
        index,
        key,
        x,
        y,
        sizeIn,
        sizeOut,
        size: Math.max(sizeIn, sizeOut),
      })
    }

    const maxRadius = this._maxRadiusWithoutOverlap(circles, viewport)

    const outerRadiusByKey = new Map()
    for (const { index, key, sizeIn, sizeOut } of circles) {
      const inRadius = Math.max(MIN_CIRCLE_RADIUS, maxRadius * sizeIn)
      const outRadius = Math.max(MIN_CIRCLE_RADIUS, maxRadius * sizeOut)

      getInRadius.value[index] = inRadius
      getOutRadius.value[index] = outRadius
      outerRadiusByKey.set(key, Math.max(inRadius, outRadius))
    }

    //
    // Arrows start and end at the borders of the resized circles
    //
    const endpointOffsets = lineAttributes?.attributes?.getEndpointOffsets
    if (endpointOffsets) {
      const { getSourcePosition, getTargetPosition } = lineAttributes.attributes
      const radiusAt = (positions, index) => {
        const offset = index * positions.size
        const key = coordsKey([
          positions.value[offset],
          positions.value[offset + 1],
        ])

        return outerRadiusByKey.get(key) ?? MIN_CIRCLE_RADIUS
      }

      for (let index = 0; index < lineAttributes.length; index++) {
        endpointOffsets.value[index * 2] = radiusAt(getSourcePosition, index)
        endpointOffsets.value[index * 2 + 1] = radiusAt(
          getTargetPosition,
          index,
        )
      }
    }

    this._resizedLayersData = layersData
  }

  //
  // Largest maximum radius (px) for which no two circles on screen overlap:
  // the smallest distance / (size_a + size_b) over the pairs that involve
  // one of the largest circles (pairs of small circles are bound by the
  // minimum radius anyway). Clamped to [MIN_MAX_CIRCLE_RADIUS,
  // MAX_MAX_CIRCLE_RADIUS] and recomputed as the map moves.
  //
  _maxRadiusWithoutOverlap(circles, viewport) {
    const margin = MAX_MAX_CIRCLE_RADIUS
    const visible = circles.filter(
      ({ x, y, size }) =>
        size > 0 &&
        x >= -margin &&
        y >= -margin &&
        x <= viewport.width + margin &&
        y <= viewport.height + margin,
    )

    const largest = [...visible]
      .sort((a, b) => b.size - a.size)
      .slice(0, OVERLAP_CHECK_LARGEST)

    let limit = Infinity
    for (const a of largest) {
      for (const b of visible) {
        if (a === b) {
          continue
        }

        const distance = Math.hypot(a.x - b.x, a.y - b.y)
        limit = Math.min(limit, distance / (a.size + b.size))
      }
    }

    if (!Number.isFinite(limit)) {
      return MAX_CIRCLE_RADIUS
    }

    return Math.min(
      MAX_MAX_CIRCLE_RADIUS,
      Math.max(MIN_MAX_CIRCLE_RADIUS, limit),
    )
  }

  _renderSelectedFlow() {
    //
    // Selected flow: drawn with the same outline as flowmap.gl's hover
    // highlight. The flow is found by the circles of its two ends at the
    // current clustering level (selectedFlowCoordKeys: [origin, dest] sets).
    //
    const { selectedFlowCoordKeys, highlightColor, fadeOpacityEnabled } =
      this.props
    const lineAttributes = this.state?.layersData?.lineAttributes

    if (!selectedFlowCoordKeys || !lineAttributes) {
      return []
    }

    const [originKeys, destKeys] = selectedFlowCoordKeys
    const { getSourcePosition, getTargetPosition } = lineAttributes.attributes
    const keyAt = (positions, index) => {
      const offset = index * positions.size
      return coordsKey([positions.value[offset], positions.value[offset + 1]])
    }

    const mode = this._getResolvedFlowLinesRenderingMode?.()
    const LinesLayer = mode === 'curved' ? CurvedFlowLinesLayer : FlowLinesLayer
    const flowLineThicknessScale =
      this.props.flowLineThicknessScale ??
      FlowmapLayer.defaultProps.flowLineThicknessScale
    const flowLineCurviness =
      this.props.flowLineCurviness ??
      FlowmapLayer.defaultProps.flowLineCurviness

    const layers = []
    for (let index = 0; index < lineAttributes.length; index++) {
      if (
        !originKeys.has(keyAt(getSourcePosition, index)) ||
        !destKeys.has(keyAt(getTargetPosition, index))
      ) {
        continue
      }

      let attrs = getFlowLineAttributesByIndex(lineAttributes, index)
      if (fadeOpacityEnabled) {
        const { getColor } = attrs.attributes
        attrs = {
          ...attrs,
          attributes: {
            ...attrs.attributes,
            getColor: {
              ...getColor,
              value: new Uint8Array([...getColor.value.slice(0, 3), 255]),
            },
          },
        }
      }

      layers.push(
        new LinesLayer(
          this.getSubLayerProps({
            id: `selected-flow-${layers.length}`,
            data: attrs,
            drawOutline: true,
            pickable: false,
            outlineColor: colorAsRgba(
              highlightColor ?? FlowmapLayer.defaultProps.highlightColor,
            ),
            outlineThickness: 1.5,
            thicknessUnit: 12 * flowLineThicknessScale,
            ...(mode === 'curved'
              ? { curviness: flowLineCurviness, numSegments: 24 }
              : {}),
            parameters: { depthTest: false },
          }),
        ),
      )
    }

    return layers
  }

  renderLayers() {
    this._resizeCircles()

    const layers = [...super.renderLayers(), ...this._renderSelectedFlow()]
    const { selectionCoordKeys, highlightColor } = this.props
    const circleAttributes = this.state?.layersData?.circleAttributes

    if (!selectionCoordKeys?.size || !circleAttributes) {
      return layers
    }

    const rings = []
    for (let index = 0; index < circleAttributes.length; index++) {
      const coords = getLocationCoordsByIndex(circleAttributes, index)

      if (selectionCoordKeys.has(coordsKey(coords))) {
        rings.push({
          coords,
          radius: getOuterCircleRadiusByIndex(circleAttributes, index),
        })
      }
    }

    return [
      ...layers,
      new ScatterplotLayer(
        this.getSubLayerProps({
          id: 'selection',
          data: rings,
          pickable: false,
          antialiasing: true,
          stroked: true,
          filled: false,
          lineWidthUnits: 'pixels',
          getLineWidth: SELECTION_WIDTH,
          radiusUnits: 'pixels',
          getRadius: (d) => d.radius,
          getLineColor: colorAsRgba(
            highlightColor ?? FlowmapLayer.defaultProps.highlightColor,
          ),
          getPosition: (d) => d.coords,
          parameters: { depthTest: false },
        }),
      ),
    ]
  }
}

SelectableFlowmapLayer.layerName = 'SelectableFlowmapLayer'

//
// deck.gl overlay sharing the MapLibre WebGL context (interleaved), so the
// flow map is drawn together with the base map and shows up in image exports.
//
function DeckOverlay({ layers }) {
  const overlay = useControl(
    () => new MapLibreOverlay({ interleaved: true, layers: [] }),
  )

  overlay.setProps({ layers })

  return null
}

function _tooltipSections(info) {
  const object = info?.object

  if (!object) {
    return null
  }

  if (object.type === 'location') {
    const { incomingCount, outgoingCount, internalCount } = object.totals || {}

    return [
      {
        title: object.name,
        entries: [
          ['Saindo', fmt(outgoingCount)],
          ['Chegando', fmt(incomingCount)],
          ...(internalCount ? [['Internos', fmt(internalCount)]] : []),
        ],
      },
    ]
  }

  if (object.type === 'flow') {
    const originName = object.origin?.name || object.origin?.id
    const destName = object.dest?.name || object.dest?.id

    return [
      {
        title: `${originName} → ${destName}`,
        entries: [['Pessoas', fmt(object.count)]],
      },
    ]
  }

  return null
}

//
// Renders the views resolved by the `flowmap_od` preset
// (`view.metadata.flowmap`) as flowmap.gl layers.
//
// Selection (stored in the view conf, as other presets do):
//   - clicking a location or cluster selects it, clicking a flow selects
//     its two ends; one item at a time, and clicking it again clears;
//   - otherwise, conf.data.escopo === 'municipio' selects the municipio
//     chosen in the UI;
//   - a selected flow gets the hover outline of the flow lines;
//   - selected locations get a ring like the hover highlight (on the
//     cluster containing them when zoomed out, on their members when a
//     cluster is selected);
//   - conf.data.sentido sets the flowmap.gl location filter mode;
//   - conf.data.pontas: draw flows with both ends on screen ('both') or
//     at least one ('any').
//
export function FlowmapOverlay({ views, municipioId, viewConfDispatch }) {
  const [hoverInfo, setHoverInfo] = useState(null)

  const flowmapViews = useMemo(
    () => (views || []).filter((view) => view?.metadata?.flowmap?.data),
    [views],
  )

  const layers = useMemo(
    () =>
      flowmapViews.map((view) => {
        const {
          data,
          getClusterName,
          getSelectionCoordKeys,
          getIdsAtCoords,
          style,
        } = view.metadata.flowmap
        const confData = view.conf?.data || {}

        const clicked = confData.selectedLocations?.length
          ? confData.selectedLocations
          : null
        const clickedFlow =
          clicked && confData.selectedFlow?.length === 2
            ? confData.selectedFlow
            : null

        const selectedLocations =
          clicked ||
          (confData.escopo === 'municipio' && municipioId
            ? [String(municipioId)]
            : null)

        return new SelectableFlowmapLayer({
          id: `flowmap__${view.id}`,
          data,
          locationSizeMode: confData.tamanho || 'total',
          getIdsAtCoords,
          selectionCoordKeys:
            selectedLocations && getSelectionCoordKeys
              ? getSelectionCoordKeys(selectedLocations)
              : null,
          selectedFlowCoordKeys:
            clickedFlow && getSelectionCoordKeys
              ? clickedFlow.map((id) => getSelectionCoordKeys([id]))
              : null,
          ...style,
          flowEndpointsInViewportMode:
            confData.pontas || style.flowEndpointsInViewportMode,
          filter: selectedLocations
            ? {
                selectedLocations,
                locationFilterMode: confData.sentido || 'ALL',
              }
            : undefined,
          pickable: true,
          getLocationId: (loc) => loc.id,
          getLocationLat: (loc) => loc.lat,
          getLocationLon: (loc) => loc.lon,
          getLocationName: (loc) => loc.name,
          ...(getClusterName ? { getLocationClusterName: getClusterName } : {}),
          getFlowOriginId: (flow) => flow.o,
          getFlowDestId: (flow) => flow.d,
          getFlowMagnitude: (flow) => flow.v,
          onHover: (info) => setHoverInfo(info?.object ? info : null),
          onClick: (info) => {
            const object = info?.object

            //
            // A location selects itself; a flow selects its two ends, which
            // shows the flows in and out of either of them. Only one item is
            // selected at a time: a new click replaces the selection, and
            // clicking the selected item again clears it.
            //
            const flow =
              object?.type === 'flow' && object.origin && object.dest
                ? [object.origin.id, object.dest.id]
                : null
            const ids =
              object?.type === 'location'
                ? [object.id]
                : flow
                  ? [...new Set(flow)]
                  : null

            if (!ids) {
              return
            }

            const isSame = flow
              ? clickedFlow?.[0] === flow[0] && clickedFlow?.[1] === flow[1]
              : !clickedFlow && clicked?.length === 1 && clicked[0] === ids[0]

            viewConfDispatch({
              type: 'SET_VIEW',
              payload: {
                viewConf: {
                  ...view.conf,
                  data: {
                    ...confData,
                    selectedLocations: isSame ? [] : ids,
                    selectedFlow: isSame || !flow ? null : flow,
                  },
                },
              },
            })
          },
        })
      }),
    [flowmapViews, municipioId, viewConfDispatch],
  )

  //
  // HoverTooltip measures itself on the first render and only positions
  // (and shows) itself on the next one; the map's own tooltip gets that from
  // continuous mouse moves, but deck.gl may fire a single hover event.
  //
  const [, forceRender] = useReducer((count) => count + 1, 0)
  useLayoutEffect(() => {
    if (hoverInfo) {
      forceRender()
    }
  }, [hoverInfo])

  const tooltipSections = hoverInfo ? _tooltipSections(hoverInfo) : null

  return (
    <>
      <DeckOverlay layers={layers} />
      {tooltipSections && (
        <HoverTooltip
          position={[hoverInfo.x, hoverInfo.y]}
          dataSections={tooltipSections}
          style={{ zIndex: 99999 }}
        />
      )}
    </>
  )
}
