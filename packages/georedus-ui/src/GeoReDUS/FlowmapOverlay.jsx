import React, { useLayoutEffect, useMemo, useReducer, useState } from 'react'
import { useControl } from 'react-map-gl/maplibre'
import { MapLibreOverlay } from '@deck.gl/maplibre'
import { ScatterplotLayer } from '@deck.gl/layers'
import { FlowmapLayer } from '@flowmap.gl/layers'
import {
  getLocationCoordsByIndex,
  getOuterCircleRadiusByIndex,
} from '@flowmap.gl/data'
import { HoverTooltip } from '@orioro/react-maplibre-util'
import { coordsKey } from '../viewSpecs/presets/flowmap_od/data'

const NUMBER_FORMAT = new Intl.NumberFormat('pt-BR', {
  maximumFractionDigits: 0,
})

const fmt = (value) => NUMBER_FORMAT.format(value || 0)

const SELECTION_COLOR = [255, 212, 0, 255]
const SELECTION_OUTLINE_COLOR = [60, 60, 60, 200]
const SELECTION_WIDTH = 3

// flowmap.gl's default maximum circle radius (px) with location totals on
const MAX_CIRCLE_RADIUS = 17

//
// FlowmapLayer that also draws a ring around the selected locations.
// flowmap.gl only exposes the circles of the current clustering level as
// positions and radii (no ids), so the circles are matched by coordinates
// against `selectionCoordKeys` (see getSelectionCoordKeys in flowmap_od/data).
//
class SelectableFlowmapLayer extends FlowmapLayer {
  //
  // locationSizeMode 'total' (as flowmapper): one circle per location with
  // area proportional to incoming + outgoing flows, leaving out internal
  // flows (inside the location or the cluster). flowmap.gl draws two radii,
  // incoming + internal and outgoing + internal; the radii it computed are
  // replaced in place, before the circles layer is created, so hover
  // highlight and selection ring follow the new sizes.
  //
  _resizeCircles() {
    const { locationSizeMode, getIdsAtCoords } = this.props
    const layersData = this.state?.layersData
    const circleAttributes = layersData?.circleAttributes

    if (
      locationSizeMode !== 'total' ||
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

    const sumOf = (total) =>
      Math.abs(total.incomingCount) + Math.abs(total.outgoingCount)

    let max = 0
    for (const total of totals.values()) {
      max = Math.max(max, sumOf(total))
    }

    const maxRadius = this.props.maxLocationCircleSize || MAX_CIRCLE_RADIUS
    const { getInRadius, getOutRadius } = circleAttributes.attributes

    for (let index = 0; index < circleAttributes.length; index++) {
      const key = coordsKey(getLocationCoordsByIndex(circleAttributes, index))
      const id = getIdsAtCoords(key).find((candidate) => totals.has(candidate))
      const value = id ? sumOf(totals.get(id)) : 0
      const radius = max > 0 ? maxRadius * Math.sqrt(value / max) : 0

      getInRadius.value[index] = radius
      getOutRadius.value[index] = radius
    }

    this._resizedLayersData = layersData
  }

  renderLayers() {
    this._resizeCircles()

    const layers = super.renderLayers()
    const { selectionCoordKeys } = this.props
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

    const ringProps = {
      data: rings,
      pickable: false,
      stroked: true,
      filled: false,
      antialiasing: true,
      radiusUnits: 'pixels',
      lineWidthUnits: 'pixels',
      getPosition: (d) => d.coords,
      parameters: { depthTest: false },
    }

    return [
      ...layers,
      new ScatterplotLayer(
        this.getSubLayerProps({
          ...ringProps,
          id: 'selection-outline',
          getRadius: (d) => d.radius + SELECTION_WIDTH,
          getLineWidth: SELECTION_WIDTH + 2,
          getLineColor: SELECTION_OUTLINE_COLOR,
        }),
      ),
      new ScatterplotLayer(
        this.getSubLayerProps({
          ...ringProps,
          id: 'selection',
          getRadius: (d) => d.radius + SELECTION_WIDTH,
          getLineWidth: SELECTION_WIDTH,
          getLineColor: SELECTION_COLOR,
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
//   - clicking a location or cluster selects it; clicking it again clears;
//   - otherwise, conf.data.escopo === 'municipio' selects the municipio
//     chosen in the UI;
//   - selected locations get a yellow ring (on the cluster containing them
//     when zoomed out, on their members when a cluster is selected);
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
            if (info?.object?.type !== 'location') {
              return
            }

            const locationId = info.object.id
            const isSame =
              clicked && clicked.length === 1 && clicked[0] === locationId

            viewConfDispatch({
              type: 'SET_VIEW',
              payload: {
                viewConf: {
                  ...view.conf,
                  data: {
                    ...confData,
                    selectedLocations: isSame ? [] : [locationId],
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
