import React, { Component, ReactNode } from 'react';
import { DEFAULT_BASEMAP_CONFIG, geomapLayerRegistry, defaultBaseLayer } from './layers/registry';
import { Map, MapBrowserEvent, View } from 'ol';
import { CustomAttribution } from "./mapcontrols/CustomAttribution";
import ScaleLine from 'ol/control/ScaleLine';
import BaseLayer from 'ol/layer/Base';
import { defaults as interactionDefaults } from 'ol/interaction';
import MouseWheelZoom from 'ol/interaction/MouseWheelZoom';
import { createEmpty, extend, isEmpty } from 'ol/extent';
// import VectorLayer from 'ol/layer/Vector';
// import { Vector } from 'ol/source';
// import LayerSwitcher from 'ol-layerswitcher';
import { isArray, isEqual } from 'lodash';

// import 'ol-layerswitcher/dist/ol-layerswitcher.css';

// import WKT from 'ol/format/WKT.js';
// import Polygon from 'ol/geom/Polygon.js';

import {
  PanelData,
  MapLayerHandler,
  PanelProps,
  // GrafanaTheme,
  DataHoverClearEvent,
  DataHoverEvent,
  DataFrame,
  DataSelectEvent,
  // getFieldDisplayName,
  getFieldDisplayValuesProxy,
  ScopedVars,
  BusEventWithPayload,
  EventBusSrv,
  // getFieldDisplayValues,
  // GrafanaTheme2
} from '@grafana/data';
import { getTemplateSrv, config,/*, RefreshEvent, TimeRangeUpdatedEvent*/ 
/*RefreshEvent,*/ locationService,
RefreshEvent} from '@grafana/runtime';

import { ControlsOptions, GeomapPanelOptions, MapViewConfig } from './types';
import { centerPointRegistry, MapCenterID } from './view';
import { fromLonLat, toLonLat } from 'ol/proj';
import { Coordinate } from 'ol/coordinate';
import { css, cx } from '@emotion/css';
import { PanelContext, PanelContextRoot, /* stylesFactory, useStyles2, */ } from '@grafana/ui';
import { GeomapOverlay, OverlayProps } from './GeomapOverlay';
import { DebugOverlay } from './components/DebugOverlay';
import { getGlobalStyles } from './globalStyles';
import { GeomapHoverFeature, GeomapHoverPayload } from './event';
import { ExtendMapLayerOptions } from './extension';
import SpatialFilterControl from './mapcontrols/SpatialFilter';
import { testIds } from 'e2eTestIds';
import { Subscription } from 'rxjs';
import { DataExtentZoom } from 'mapcontrols/DataExtentZoom';
import { CustomLayerSwitcher } from 'mapcontrols/CustomLayerSwitcher';
import { CustomOverviewMap } from 'mapcontrols/CustomOverviewMap';
// import { VariablesChangedEvent } from 
// import {getBottomLeft, getBottomRight, getTopLeft, getTopRight} from 'ol/extent';
import { olStyles } from './styles/ol/olStyles';
import { olExtStyles } from 'styles/ol/olExtStyles';
import { bootstrapIcons } from 'styles/bootstrap/bootstrapIcons';
import { fontmaki } from 'styles/fontmaki/fontmaki';
import { fontmaki2 } from 'styles/fontmaki/fontmaki2';
import { getLayersExtent } from 'utils/getLayersExtent';
import { Tooltip } from 'components/Tooltip';
import { WMSLegend } from 'mapcontrols/WMSLegend';
import { CustomZoom } from 'mapcontrols/CustomZoom';
import { CLASS_CONTROL } from 'ol/css';
import { mapControlStyles } from 'mapcontrols/mapControlStyles';
import { GeolocationControl } from 'mapcontrols/GeolocationControl';
import { MultiSelectDataLinkBuilder } from 'utils/DataLinkBuilder';
// import LayerGroup from 'ol/layer/Group';

export interface MapLayerState {
  config: ExtendMapLayerOptions;
  handler: MapLayerHandler;
  layer: BaseLayer; // used to add|remove
}

// Allows multiple panels to share the same view instance
let sharedView: View | undefined = undefined;
export let lastGeomapPanelInstance: GeomapPanel | undefined = undefined;

export type Props = PanelProps<GeomapPanelOptions>;
interface State extends OverlayProps {
  ttip?: GeomapHoverPayload;
  ttipOpen: boolean;
}

// Initialize index variable for data sources
// const CONSTANT_SPATIAL_FILTER_VARIABLE_NAME = "geomap_wms_spatial_filter_geometry";
// (getTemplateSrv() as any).index[SPATIAL_FILTER_VARIABLE_NAME] = {
//             current: {
//                 value: new WKT().writeGeometry(
//                   new Polygon([
//                     [[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]]
//                   ]), 
//                   {
//                     dataProjection: 'EPSG:4326',
//                     featureProjection: 'EPSG:4326' // Default projection https://openlayers.org/doc/faq.html#what-projection-is-openlayers-using- (see initalization in  initMapView-function)
//                   }
//                   )
//             }
//             };

// As stated here: https://grafana.com/developers/plugin-tools/create-a-plugin/develop-a-plugin/subscribe-events#what-events-are-supported
class MyPanelEditExitedEvent extends BusEventWithPayload<number> {
  static type = 'panel-edit-finished';
}
// class VariablesChangedEvent extends BusEventWithPayload<any> {
//   static type = "variables-changed";
// }

export class GeomapPanel extends Component<Props, State> {
  globalCSS = getGlobalStyles(config.theme2);

  declare context: React.ContextType<typeof PanelContextRoot>;
  static contextType = PanelContextRoot;
  panelContext: PanelContext | undefined = undefined;

  counter = 0;
  map?: Map;
  basemap?: BaseLayer;
  layers: MapLayerState[] = [];
  mouseWheelZoom?: MouseWheelZoom;
  // style = getStyles(config.theme2);
  hoverPayload: GeomapHoverPayload = { point: {}, pageX: -1, pageY: -1 };
  readonly hoverEvent = new DataHoverEvent(this.hoverPayload);
  private subs = new Subscription();
  mapDiv?: HTMLDivElement;
  mapOverlayTopRight1?: HTMLDivElement;
  mapOverlayTopRight2?: HTMLDivElement;
  mapOverlayTopLeft1?: HTMLDivElement;
  mapOverlayBottomLeft?: HTMLDivElement;
  mapOverlayBottomRight?: HTMLDivElement;
  mapOverlayHeader?: HTMLDivElement;
  mapOverlayFooter?: HTMLDivElement;

  private pointerMoveListenerEnabled = true;
  private dataHoverTimeout: ReturnType<typeof setTimeout> | undefined;
  private tooltipFixed = false;

  public mapControlEventBus = new EventBusSrv();

  // private selectedFeatureData: ScopedVars[] = [];

  constructor(props: Props/*, state: State*/) {
    super(props);
    // this.state = {};
    this.state = { ttipOpen: false };

    // Re-render layer switcher titles on variable changes: https://github.com/grafana/grafana/blob/2a9d7c18219e9421c3c9a44cb40df19657ba5dbb/public/app/features/dashboard/state/DashboardModel.ts#L396
    this.subs.add(
      this.props.eventBus.getStream(RefreshEvent).subscribe((evt) => { // RefreshEvent
        this.map?.getLayers().forEach(l => {
          l.set("title", this.props.replaceVariables(l.get("title_editor") ?? l.get("title")));
        });
        const layerSwitcher: CustomLayerSwitcher | undefined = this.map?.getControls().getArray().find(e => e instanceof CustomLayerSwitcher);
        if (layerSwitcher) {
          layerSwitcher.renderPanel();
        }
      })
    );

    this.subs.add(
      this.props.eventBus.getStream(MyPanelEditExitedEvent).subscribe((evt) => {
        if (this.mapDiv && this.props.id === evt.payload) {
            this.initMapRef(this.mapDiv);
          }
        })
    );

    // this.props.eventBus.getStream(DataSelectEvent).subscribe((event) => {

    // });

    // Data links (click on feature and set variable. Works e.g. with name)
    // E.g.: http://localhost:8002/d/dfe46662-eff7-43b7-8cce-dcea307d3b7d/20240227-qet-poc-copy?orgId=1&var-qet_name=${__data.fields["NAME"]}
    // http://localhost:8002/d/c45df172-d369-455e-ae1c-994e196d4fd0/dz-m-demonstrator-treesense-copy?var-tree_sensor=${__data.fields.Sensor}
    // Reference: https://grafana.com/docs/grafana/latest/panels-visualizations/configure-data-links/#data-variables
    this.subs.add(
      this.props.eventBus.getStream(DataSelectEvent).subscribe((event) => {
        if (event.payload.data === undefined) {
          return;
        }

        // Only continue if the data select event comes from this panel
        // eslint-disable-next-line
        if ((event as any).panelOrigin != this) { // check for reference equality (https://javascript.info/object-copy#comparison-by-reference)
          return;
        }

        let dataFrame: DataFrame = event.payload.data!;
        let rowIndex: number = event.payload.rowIndex!;

        // Return if either dataframe or rowIndex are undefined
        if (dataFrame === undefined || rowIndex === undefined) {
          return;
        }

        // Get options for data layer with refId of dataframes and check if the data layer is configured for datalinks
        const dataLayer = this.props.options.layers.find((el) => {
          try {
            return el.query!.options === dataFrame.refId;
          } catch (error) {
            return false;
          }
        })

        if (!dataLayer) {
          return;
        }

        // By default 'enabledForDataLinks' is considered to be true, even though it might not be defined.
        // I.e. the value must be explicitely set to false to be excluded
        if (dataLayer.enabledForDataLinks !== undefined && dataLayer.enabledForDataLinks === false) {
          return;
        }

        // let proxyObject = getFieldDisplayValuesProxy({
        //   frame: this.state.ttip!.data!,
        //   rowIndex: this.state.ttip!.rowIndex!
        // });
        let proxyObject = getFieldDisplayValuesProxy({ // https://github.com/grafana/grafana/blob/main/packages/grafana-data/src/field/getFieldDisplayValuesProxy.ts
          frame: dataFrame,
          rowIndex: rowIndex
        });
        // console.log(proxyObject);

        const scopedVars: ScopedVars = { ...{} }; // https://github.com/grafana/grafana/blob/61934588c579005de80c54b15f42f0d9449efd93/public/app/features/explore/utils/links.ts#L131
        scopedVars['__data'] = {
          value: {
            name: dataFrame.name,
            refId: dataFrame.refId,
            fields: proxyObject,
          },
          text: 'Data',
        };

        // Check if the shift key is pressed
        const shiftKeyIsPressed = (event as any).mapBrowserEvent.originalEvent.shiftKey === true;

        // Get template variables
        const templateVariables = getTemplateSrv().getVariables();

        const dataLinkBuilder = new MultiSelectDataLinkBuilder(templateVariables);

        let urlString: string | undefined = undefined;
        try {
          // console.warn("Currently only one link (the 1st one) is processed.");

          // Interpolate url
          urlString = this.props.replaceVariables(this.props.fieldConfig.defaults.links![0].url, // dataFrame.fields[0].config.links![0].url
            scopedVars
          );
          // console.log(urlString);
        } catch (error) {
          // console.log("Might have no links defined.");
          // console.error(error);
          return;
        }

        try {
          let url: any = {};

          // Ensure a valid URL object
          try {
            url = new URL(urlString);
          } catch (error) {
            url = new URL(urlString, location.origin);
          }

          // Update (in case of shift key is pressed) or replace current search parameters of current location URL
          if (shiftKeyIsPressed) {
            url = dataLinkBuilder.buildDataLinkURL(url);
          }

          // let updateVars: Record<string, string>  = {};
          // for (const [key, value] of url.searchParams) {
          //   updateVars[key] = value;
          // }

          const localhostAliases = [
            "localhost",
            "127.0.0.1"
          ]

          if ((location.origin === url.origin || 
            (localhostAliases.includes(url.hostname) && localhostAliases.includes(location.hostname) && url.port === location.port)) &&
            (this.props.fieldConfig.defaults.links![0].targetBlank === undefined || 
              this.props.fieldConfig.defaults.links![0].targetBlank === false)) {
            if(location.pathname === url.pathname) {
              // Update url with query parameters
              // locationService.partial({ ...updateVars }, true);
              locationService.replace(url.pathname + url.search);
            } else {
              locationService.push(url.pathname + url.search);
            }
          } else {
            if (this.props.fieldConfig.defaults.links![0].targetBlank === undefined || 
              this.props.fieldConfig.defaults.links![0].targetBlank === false) {
              // location.assign(url);
              location.assign(url);
            } else {
              open(url, "_blank");
            }
            
          }
          
        } catch (error) {
          // console.error(error);
          return;
        }
      })
    );
  }

  componentDidMount() {
    lastGeomapPanelInstance = this;
    // this.initMapRef(this.mapDiv!);

    // https://github.com/grafana/grafana/blob/633486e4f13c91940d9681d4768807776ecdcd7f/public/app/plugins/panel/geomap/GeomapPanel.tsx#L77C5-L77C38
    this.panelContext = this.context;
  }

  // https://github.com/grafana/grafana/blob/aac6e6dfd94c78b250e796dbff9422d202cb54e8/public/app/plugins/panel/geomap/GeomapPanel.tsx#L112C3-L120
  componentDidUpdate(prevProps: Props) {
    if (this.map && (this.props.height !== prevProps.height || this.props.width !== prevProps.width)) {
      this.map.updateSize();
    }
    // Check for a difference between previous data and component data
    if (this.map && this.props.data !== prevProps.data) {
      this.dataChanged(this.props.data);
    }
    // Handle options changes
    if (this.props.options !== prevProps.options) {
      this.optionsChanged(prevProps.options, this.props.options);
    }
  }

  // https://github.com/grafana/grafana/blob/dfae694cff68b022a4614e1c967aebe7d059d4b7/public/app/plugins/panel/geomap/GeomapPanel.tsx#L80-L87
  componentWillUnmount() {
    this.subs.unsubscribe();
    for (const lyr of this.layers) {
      lyr.handler.dispose?.();
    }
    // Ensure map is disposed
    this.map?.dispose();
  }

  shouldComponentUpdate(nextProps: Props) {
    if (!this.map) {
      return true; // not yet initalized
    }

    // Check for resize
    if (this.props.height !== nextProps.height || this.props.width !== nextProps.width) {
      this.map.updateSize();
    }

    // External data changed
    if (this.props.data !== nextProps.data) {
      this.dataChanged(nextProps.data);
    }

    return true; // always?
  }

  /**
   * Called when the panel options change
   */
  async optionsChanged(prevOptions: GeomapPanelOptions, currentOptions: GeomapPanelOptions): Promise<boolean> {
    let layersChanged = false;

    if (currentOptions.view !== prevOptions.view) {
      this.map!.setView(this.initMapView(currentOptions.view));
    }

    if (currentOptions.controls !== prevOptions.controls) {
      await this.initControls(currentOptions.controls ?? { showZoom: true, showAttribution: true, showLayercontrol: true });
    }

    // The showLegend property introduces dependencies between basemap layers and map layers of type wms and wmts since
    // they use the same WMSLegend instance. This means if any of the showLegend properties changes basemap and map layers need to 
    // update
    let initLayersHasRun = false;
    let initBaseMapLayersHasRun = false;
    if (currentOptions.basemap !== prevOptions.basemap) {
      await this.initBasemap(currentOptions.basemap);
      layersChanged = true;

      initBaseMapLayersHasRun = true;

      await this.initLayers(currentOptions.layers ?? []);
      initLayersHasRun = true;
    }

    if (currentOptions.layers !== prevOptions.layers && !initLayersHasRun) {
      if (!initBaseMapLayersHasRun) {
        await this.initBasemap(currentOptions.basemap);
      }
      
      await this.initLayers(currentOptions.layers ?? []); // async
      layersChanged = true;
    }

    return layersChanged;
  }

  /**
   * Called when PanelData changes (query results etc)
   */
  dataChanged(data: PanelData, initial=false) { // if called from an initialization function such as initLayers the initial 
                                                // parameter is set to true to call initMapView and set initial map view
    for (const state of this.layers) {
      if (state.handler.update) {
        state.handler.update(data);
      }
    }
    if (this.props.options.view.id && this.map
      && (!this.props.options.view.ignoreDashboardRefresh || initial)
    ) {
      const view = this.initMapView(this.props.options.view);

      if (this.map && view) {
        this.map.setView(view);
      }
    }
  }

  initMapRef = async (div: HTMLDivElement) => {
    if (!div) {
      // this.map = undefined as unknown as Map;
      return;
    }

    this.mapDiv = div;
    if (this.map) {
      this.map.dispose();
    }

    // Load fontmaki fonts which are used for icons
    for (const fontFace of document.fonts) {
      if (fontFace.status !== 'loaded') {
        await fontFace.load()
      }
    }
    await document.fonts.ready;

    const { options } = this.props;
    this.map = new Map({
      view: this.initMapView(options.view),
      pixelRatio: 1, // or zoom?
      layers: [], // loaded explicitly below
      controls: [],
      target: this.mapDiv,
      interactions: interactionDefaults({
        mouseWheelZoom: false, // managed by initControls
      }),
    });
    this.mouseWheelZoom = new MouseWheelZoom();
    this.map.addInteraction(this.mouseWheelZoom);
    await this.initControls(options.controls);
    await this.initBasemap(options.basemap);
    await this.initLayers(options.layers);
    this.forceUpdate(); // first render

    // Tooltip listener
    this.map.on('pointermove', this.pointerMoveListener);

    this.map.on('singleclick', this.singleClickListener); // https://openlayers.org/en/latest/apidoc/module-ol_MapBrowserEvent-MapBrowserEvent.html

    this.map.getViewport().addEventListener('mouseout', (evt) => {
      try {
        this.props.eventBus.publish(new DataHoverClearEvent());
      } catch(error) {
        // console.error(error);
      }
      
    });

  };

  singleClickListener = (evt: MapBrowserEvent) => {
    // Enable pointerMoveListener to mouseover over feature
    if (this.pointerMoveListenerEnabled === false) {
      this.pointerMoveListenerEnabled = true;
      clearTimeout(this.dataHoverTimeout);
      this.clearTooltip();
      this.tooltipFixed = true;
    }
    
    // console.log("Fired single click event");
    evt.preventDefault();
    evt.stopPropagation();
    
    if (!this.map) {
      return;
    }

    // If there are no data links do nothing
    if (this.props.fieldConfig.defaults.links === undefined || 
      this.props.fieldConfig!.defaults!.links!.length === 0) {
      return;      
    }

    // For now only take the first entry of the data links
    // TODO: extract the first variable where there should be interpolated and set dashboard variable and display field name
    // this.currentDashboardVariable =
    // this.currentFieldName =

    // Call pointerMoveListener to process event since data select event is based on datahover event
    this.pointerMoveListener(evt);

    // Push data select event
    this.props.eventBus.publish({ ...this.hoverEvent, mapBrowserEvent: evt, panelOrigin: this, type: "data-select" });
  }

  pointerMoveListener = (evt: MapBrowserEvent) => {
    if (!this.map || !this.pointerMoveListenerEnabled) {
      return;
    }

    // Clear timeout function that possibly was startet before
    clearTimeout(this.dataHoverTimeout);
    this.tooltipFixed = false;

    const mouse = evt.originalEvent as any;
    const pixel = this.map.getEventPixel(mouse);
    const hover = toLonLat(this.map.getCoordinateFromPixel(pixel));

    const { hoverPayload } = this;
    hoverPayload.pageX = mouse.pageX;
    hoverPayload.pageY = mouse.pageY - window.scrollY; // since Grafana 11.3.1: https://github.com/grafana/grafana/blob/main/public/app/plugins/panel/geomap/utils/tooltip.ts#L59
    hoverPayload.point = {
      lat: hover[1],
      lon: hover[0],
    };
    hoverPayload.data = undefined;
    hoverPayload.rowIndex = undefined;
    hoverPayload.propsToShow = undefined;
    let ttip: GeomapHoverPayload = {} as GeomapHoverPayload;
    const features: GeomapHoverFeature[] = [];
    this.map.forEachFeatureAtPixel(pixel, (feature, layer, geo) => {
      let propsToShow = [];
      if (!hoverPayload.data) {
        let props = feature.getProperties();
        if (props['features'] && isArray(props['features']) && props['features'].length === 1) {
          props = props['features'][0].getProperties();
        }
        let frame = props['frame'];
        const thisLayer = layer !== null ? layer.getProperties() : {};
        if (frame) { // if display properties is empty do not show tooltip // thisLayer.displayProperties !== undefined && thisLayer.displayProperties.length > 0 && 
          for (let thisLayerName of typeof thisLayer.displayProperties !== 'undefined'
            ? thisLayer.displayProperties
            : []) {
            let found = frame.fields.filter((obj: { name: string }) => {
              return obj.name === thisLayerName;
            });
            propsToShow.push(found[0]);
          }
          hoverPayload.icon = thisLayer.icon ? thisLayer.icon : '';
          hoverPayload.data = ttip.data = frame as DataFrame;
          hoverPayload.propsToShow = propsToShow.length > 0 ? propsToShow : undefined; // frame.fields;
          hoverPayload.titleField = frame.fields.filter((obj: { name: any }) => {
            return obj.name === thisLayer.titleField;
          });
          hoverPayload.timeField = frame.fields.filter((obj: { name: any }) => {
            return obj.name === thisLayer.timeField;
          });
          hoverPayload.rowIndex = ttip.rowIndex = props['rowIndex'];
        }
      }
      features.push({ feature, layer, geo });
    });
    this.hoverPayload.features = features.length ? features : undefined;

    // this.map.getTargetElement().style.cursor = features.length ? 'pointer' : '';
    this.map.getTargetElement().style.cursor = features.length ? 'pointer' : ''; // && this.hoverPayload.data !== undefined

    this.props.eventBus.publish(this.hoverEvent);

    const currentTTip = this.state.ttip;
    if (ttip.data !== currentTTip?.data || ttip.rowIndex !== currentTTip?.rowIndex) {
      if (hoverPayload.propsToShow !== undefined || hoverPayload.data === undefined) { // only update/show tooltip if data is not undefined (hovering over feature) or data is undefined (not hovering over feature)
        this.setState({ ttip: { ...hoverPayload } });
      } else {
        this.clearTooltip();
      }
    } else {
      // Only start timeout if there is data to show
      if (ttip.data === undefined) {
        return;
      }
      // The pointermove event is triggered as long as the pointer is moving on the feature
      // so also start the timeout when the tooltip data stays the same since otherwise during the movement over the feature the
      // time out function is cleared on the next event trigger
      this.dataHoverTimeout = setTimeout(() => {
        // Set flag to disable pointerMoveListener
        this.pointerMoveListenerEnabled = false;
        this.tooltipFixed = true;

        this.setState(this.state);

        if (this.map) {
          this.map.getTargetElement().style.cursor = "";
        }
      }, 2000);
    }
  };

  async initBasemap(cfg: ExtendMapLayerOptions) {    
    if (!this.map) {
      return;
    }

    if (!cfg?.type || config.geomapDisableCustomBaseLayer) {
      cfg = DEFAULT_BASEMAP_CONFIG;
    }
    const item = geomapLayerRegistry.getIfExists(cfg.type) ?? defaultBaseLayer;
    const handler = await item.create(this.map, cfg, config.theme2);
    const layer = handler.init();
    if (this.basemap) {
      this.map.removeLayer(this.basemap);
      this.basemap.dispose();
    }
    this.basemap = layer;
    this.map.getLayers().insertAt(0, this.basemap);

    // Set dashboard variable https://community.grafana.com/t/how-to-use-template-variables-in-your-data-source/63250
    // this.setSpatialFilterGeometryVariable();
  }

  async initLayers(layers: ExtendMapLayerOptions[]) {
    // 1st remove existing layers
    for (const state of this.layers) {
      this.map!.removeLayer(state.layer);
      state.layer.dispose();
    }

    if (!layers) {
      layers = [];
    }

    const legends: React.ReactNode[] = [];
    this.layers = [];
    for (const overlay of layers) {
      const item = geomapLayerRegistry.getIfExists(overlay.type);
      if (!item) {
        // console.warn('unknown layer type: ', overlay);
        continue; // TODO -- panel warning?
      }

      const handler = await item.create(this.map!,
        {...overlay, ...(item.isBaseMap ? {basemapUsedAsMapLayer: true} : {})}, // add flag for base layers which are used as map layers
        config.theme2);
      // If it is a basemap create group with title to make it visible in the legend: https://github.com/walkermatt/ol-layerswitcher/blob/main/examples/layerswitcher.js#L10
      // const layer = item.isBaseMap ? new Group({layers: [handler.init()], title: overlay.name, combine: true,} as GroupLayerOptions) : handler.init();
      let layer = handler.init();
      layer.set("title", this.props.replaceVariables(overlay.name ?? "")); // Interpolate variable in title
      layer.set("title_editor", overlay.name); // Preserve original title from editor
      if (item.isBaseMap) {
        layer.set("combine", true);
      }

      // Set visible to false if toggle is not set to make layer not selected in switch layer control
      if (overlay.visible !== undefined && overlay.visible === false) {
        layer.setVisible(false)
      }

      // Set min/max zoom level
      if (overlay.maxZoom) {
        layer.setMaxZoom(overlay.maxZoom)
      }
      if (overlay.minZoom) {
        layer.setMinZoom(overlay.minZoom)
      }

      (layer as any).___handler = handler;
      this.map!.addLayer(layer);
      this.layers.push({
        config: overlay,
        layer,
        handler,
      });

      if (handler.legend) {
        legends.push(<div key={`${this.counter++}`}>{handler.legend}</div>);
      }
    }
    this.setState({ bottomLeft: legends });

    // Update data after init layers
    this.dataChanged(this.props.data, true);
  }

  initMapView(config: MapViewConfig): View {
    let view = new View({
      center: [0, 0],
      zoom: 1,
      showFullExtent: true, // alows zooming so the full range is visiable
      extent: config.mapViewExtent && config.mapViewExtent.length === 4 ? config.mapViewExtent : undefined,
    });

    // With shared views, all panels use the same view instance
    if (config.shared) {
      if (!sharedView) {
        sharedView = view;
      } else {
        view = sharedView;
      }
    }
    
    this.initViewExtent(view, config);

    return view;
  }

  initViewExtent(view: View, config: MapViewConfig) {
    const v = centerPointRegistry.getIfExists(config.id);
    if (v) {
      let coord: Coordinate | undefined = undefined;
      if (v.lat == null) {
        if (v.id === MapCenterID.Coordinates) {
          coord = [config.lon ?? 0, config.lat ?? 0];
        } else if (v.id === MapCenterID.Fit) {
          const extent = getLayersExtent(this.layers, config.allLayers, config.lastOnly, config.layer);
          if (!isEmpty(extent)) {
            const padding = config.padding ?? 5;
            const res = view.getResolutionForExtent(extent, this.map?.getSize());
            const maxZoom = config.zoom ?? config.maxZoom;
            view.fit(extent, {
              maxZoom: maxZoom,
            });
            view.setResolution(res * (padding / 100 + 1));
            const adjustedZoom = view.getZoom();
            if (adjustedZoom && maxZoom && adjustedZoom > maxZoom) {
              view.setZoom(maxZoom);
            }
          }
        } else if (v.id === MapCenterID.Auto) {
          const extent = getLayersExtent(this.layers, true);
          const maxZoom = config.zoom ?? config.maxZoom;
          if (!isEqual(extent, createEmpty())) {
            const res = view.getResolutionForExtent(extent, this.map?.getSize());
            view.fit(extent, {size: this.map?.getSize(), maxZoom: maxZoom});
            view.setResolution(res * (10 / 100 + 1));
            const adjustedZoom = view.getZoom();
            if (adjustedZoom && maxZoom && adjustedZoom > maxZoom) {
              view.setZoom(maxZoom);
            }
          }
        } else {
          // TODO: view requires special handling
        }
      } else {
        coord = [v.lon ?? 0, v.lat ?? 0];
      }
      if (coord) {
        view.setCenter(fromLonLat(coord));
      }
    }
    if (config.maxZoom) {
      view.setMaxZoom(config.maxZoom);
    }
    if (config.minZoom) {
      view.setMinZoom(config.minZoom);
    }
    if (config.zoom && v?.id !== MapCenterID.Fit && v?.id !== MapCenterID.Auto) {
      view.setZoom(config.zoom);
    }
  }

  async initControls(options: ControlsOptions) {
    if (!this.map /*|| !this.mapOverlay*/) {
      return;
    }

    this.map.getControls().forEach((c) => {
      c.dispose(); // clean up
      c.setMap(null); // remove from map
    });
    // this.map.getControls().clear();

    let topRight1: ReactNode[] = [];
    let topRight2: ReactNode[] = [];
    let header: ReactNode[] = [];
    let topLeft1: ReactNode[] = [];
    let bottomLeft: ReactNode[] = [];
    let footer: ReactNode[] = [];
    let bottomRight: ReactNode[] = [];

    if (options.showZoom) {
      const zoom = new CustomZoom({target: this.mapOverlayTopLeft1});
      zoom.removeCssClassFromElement(CLASS_CONTROL);
      // (zoom as any).element.style.pointerEvents = "auto";
      // topRight1.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     zoom.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(zoom);
    }

    if (options.showScale) {
      const scaleLine = new ScaleLine({
          target: this.mapOverlayFooter,
          units: options.scaleUnits,
          minWidth: 100,
          // className: cx('ol-scale-line', mapControlStyles.mapControl)
        });
      // (scaleLine as any).element.style.pointerEvents = "auto";
      // bottomLeft.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     scaleLine.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(
        scaleLine
      );
    }

    if (options.showLayercontrol) {
      const layerSwitcher = new CustomLayerSwitcher({
          target: this.mapOverlayTopRight1!,
          label: '',
          collapseLabel: '›',
          tipLabel: 'Select layers',
          groupSelectStyle: 'none',
          activationMode: 'click',  
          className: mapControlStyles.mapControl
        }, this);
        layerSwitcher.removeCssClassFromElement(CLASS_CONTROL);
      // (layerSwitcher as any).element.style.pointerEvents = "auto";
      // topRight1.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     layerSwitcher.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(
        // new LayerSwitcher({
        //   label: '',
        //   collapseLabel: '›',
        //   tipLabel: 'Select layers',
        //   groupSelectStyle: 'none',
        //   activationMode: 'click',
        // })
        layerSwitcher
      );
    }

    // Add custom controls
    if (options.showSpatialFilter === true) {
      const spatialFilter = new SpatialFilterControl(this.map, this.props, {target: this.mapOverlayTopLeft1});
      // (spatialFilter as any).element.style.pointerEvents = "auto";
      // topLeft1.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     spatialFilter.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(
        spatialFilter
      );
    }

    if (options.showWMSLegend === true) {
      const wmsLegend = new WMSLegend([], {target: this.mapOverlayTopLeft1}, this);
      this.map.addControl(
        wmsLegend
      );
    }

    if (options.showDataExtentZoom === true) {
      const dataExtentZoom = new DataExtentZoom({target: this.mapOverlayTopLeft1});
      // (dataExtentZoom as any).element.style.pointerEvents = "auto";
      // topLeft1.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     dataExtentZoom.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(
        dataExtentZoom
      );
    }

    if (options.overviewMap && options.overviewMap.enabled === true) {
      const item = geomapLayerRegistry.getIfExists(options.overviewMap.type);
      const handler = await item!.create(new Map({}), options.overviewMap as ExtendMapLayerOptions<any>, config.theme2);
      const layer = handler.init();
      const overviewMap = new CustomOverviewMap({
          target: this.mapOverlayBottomRight!,
          layers: [layer],
          className: cx('ol-custom-overviewmap', mapControlStyles.mapControl, mapControlStyles.border)
        }, this);
      overviewMap.removeCssClassFromElement(CLASS_CONTROL);
      // (overviewMap as any).element.style.pointerEvents = "auto";
      // topRight1.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     overviewMap.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(
        overviewMap
      );
    }

    if (options.geolocation?.enabled === true) {
      const geolocationControl = new GeolocationControl({target: this.mapOverlayBottomRight!});
      this.map.addControl(
        geolocationControl
      );
    }

    const map = this.map;

    let zoomCluster = function (pixel: number[]) {
      let feature = map.forEachFeatureAtPixel(pixel, function (feature) {
        return feature;
      });

      if (feature) {
        let features = feature.get('features');
        if (features && features.length > 1) {
          let extent = createEmpty();
          features.forEach(function (f: any) {
            extend(extent, f.getGeometry().getExtent());
          });
          const view = map.getView();
          view.fit(extent);
          const currentZoom = view.getZoom();
          if (currentZoom) {
            map.getView().setZoom(currentZoom - 2);
          }
        }
      }
    };

    this.map.on('click', function (evt: MapBrowserEvent<any>) {
      zoomCluster(evt.pixel);
    });

    this.mouseWheelZoom!.setActive(Boolean(options.mouseWheelZoom));

    if (options.showAttribution) {
      const attribution = new CustomAttribution({
        target: this.mapOverlayBottomRight!,
        // map: this.map
        // collapsed: true, 
        // collapsible: true ,
        // label: '',
        // expandClassName: 'bi bi-info-circle',
        // collapseClassName: ''
        // className: cx('ol-attribution', mapControlStyles.mapControl)
      }, this);
      attribution.removeCssClassFromElement(CLASS_CONTROL);
      // (attribution as any).element.style.pointerEvents = "auto";
      // bottomRight.push(
      //   <div ref={(node: HTMLDivElement) => {
      //     attribution.setTarget(node as HTMLDivElement);
      //   }}></div>
      // );
      this.map.addControl(attribution);
    }

    // Update the react overlays
    if (options.showDebug) {
      header.push(<DebugOverlay key="debug" map={this.map} />);
    }

    this.setState({ topRight2: topRight2, topRight1: topRight1, header: header,
      topLeft1: topLeft1, bottomRight: bottomRight, footer: footer, bottomLeft: bottomLeft });
  }

  clearTooltip = () => {
    if (this.state.ttip && !this.state.ttipOpen) {
      this.tooltipPopupClosed();
    }
  };

  tooltipPopupClosed = () => {
    this.setState({ ttipOpen: false, ttip: undefined });
  };

  render() {
    const { ttip, topRight1, topLeft1, topRight2, bottomLeft, footer, header, bottomRight } = this.state;

    // Tooltip handling from: https://github.com/grafana/grafana/blob/17a3ec52b651a082bbf5604f75975c12cd2ba9ed/public/app/plugins/panel/geomap/GeomapPanel.tsx#L386
    // let { ttip, ttipOpen, topRight1, legends, topRight2 } = this.state;
    // const { options } = this.props;
    // const showScale = options.controls.showScale;
    // if (!ttipOpen && options.tooltip?.mode === TooltipMode.None) {
    //   ttip = undefined;
    // }

    return (
      <>
        <div className={cx(fontmaki, fontmaki2, bootstrapIcons, olStyles, olExtStyles, this.globalCSS)} style={{height: "100%"}}>
          <div className={styles.wrap} data-testid={testIds.geomapPanel.container} onMouseLeave={() => {
            // Reset any tooltip related properties
            this.clearTooltip();
            clearTimeout(this.dataHoverTimeout);
            this.tooltipFixed = true;
            this.pointerMoveListenerEnabled = true;
            }}>
            <div className={styles.map} ref={this.initMapRef as (instance: HTMLDivElement | null) => void}></div>
            <GeomapOverlay topLeft1={topLeft1} topRight1={topRight1} bottomLeft={bottomLeft} topRight2={topRight2}
            footer={footer} header={header} bottomRight={bottomRight}
            refBottomLeft={((node: HTMLDivElement) => {
              this.mapOverlayBottomLeft = node;
            }) as (instance: HTMLDivElement | null) => void}
            refFooter={((node: HTMLDivElement) => {
              this.mapOverlayFooter = node;
            }) as (instance: HTMLDivElement | null) => void}
            refBottomRight={((node: HTMLDivElement) => {
              this.mapOverlayBottomRight = node;
            }) as (instance: HTMLDivElement | null) => void}
            refTopLeft1={((node: HTMLDivElement) => {
              this.mapOverlayTopLeft1 = node;
            }) as (instance: HTMLDivElement | null) => void}
            refTopRight1={((node: HTMLDivElement) => {
              this.mapOverlayTopRight1 = node;
            }) as (instance: HTMLDivElement | null) => void}
            refTopRight2={((node: HTMLDivElement) => {
              this.mapOverlayTopRight2 = node;
            }) as (instance: HTMLDivElement | null) => void}
            refHeader={((node: HTMLDivElement) => {
              this.mapOverlayHeader = node;
            }) as (instance: HTMLDivElement | null) => void}
            ></GeomapOverlay>
            <Tooltip tooltipData={{ttip: ttip, fixedFlag: this.tooltipFixed}} mapExtent={{
            extent: this.map?.getView().calculateExtent(this.map?.getSize()) as number[] ?? [], 
            projection: this.map?.getView().getProjection().getCode() ?? ""
            }} mapSize={this.map?.getSize()}></Tooltip>
          </div>
          {/* <Tooltip ttip={ttip} mapExtent={{
            extent: this.map?.getView().calculateExtent(this.map?.getSize()) as number[] ?? [], 
            projection: this.map?.getView().getProjection().getCode() ?? ""
            }}></Tooltip> */}
        </div>
          {}
      </>
    );
  }
}

// const getStyles = stylesFactory((theme: GrafanaTheme2) => ({
//   wrap: css`
//     position: relative;
//     width: 100%;
//     height: 100%;
//   `,
//   map: css`
//     position: absolute;
//     z-index: 0;
//     width: 100%;
//     height: 100%;
//   `,
//   viz: css`
//     border-radius: 10px;
//   `,
// }));

const styles = {
  wrap: css({
    position: "relative",
    width: "100%",
    height: "100%",
  }),
  map: css({
    position: "absolute",
    zIndex: "0",
    width: "100%",
    height: "100%",
  })
};
