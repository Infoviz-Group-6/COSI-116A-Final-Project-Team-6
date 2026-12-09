(() => {
  "use strict";

  const app = window.Team6App;
  const map = window.Team6Map;

  app.views.map = {
    async init() {
      const container = d3.select("#map-view");
      container.selectAll("*").remove();

      const width = 960;
      const height = 600;
      const svg = container
        .append("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("role", "img")
        .attr("aria-label", "US AI data centers");

      try {
        const [us, rawCenters, rawTimelines, rawUnmatched] =
          await map.loadData();
        const states = topojson.feature(us, us.objects.states);
        const projection = d3.geoAlbersUsa()
          .fitExtent([[20, 20], [width - 20, height - 20]], states);
        const path = d3.geoPath(projection);

        const zoomLayer = svg.append("g").attr("class", "zoom-layer");
        const stateLayer = zoomLayer.append("g").attr("class", "state-layer");
        const centerLayer = zoomLayer
          .append("g")
          .attr("class", "data-center-layer");
        const searchLayer = zoomLayer
          .append("g")
          .attr("class", "search-layer")
          .style("pointer-events", "none");

        stateLayer
          .selectAll("path")
          .data(states.features)
          .join("path")
          .attr("d", path)
          .attr("fill", window.Team6Theme.color("--state-fill"))     // styles/palette.css
          .attr("stroke", window.Team6Theme.color("--state-stroke"))
          .attr("stroke-width", 0.8);

        const tooltip = map.createTooltip(container);
        const choropleth = map.createChoropleth({ stateLayer, tooltip });

        const centers = map.prepareCenters(rawCenters, projection);
        const coverage = document.querySelector("#map-coverage");
        if (coverage) {
          const total = rawCenters.length + rawUnmatched.length;
          coverage.textContent = `${centers.length} of ${total} U.S. facilities have mapped coordinates.`;
        }

        const timelines = map.prepareTimelines(rawTimelines);
        // Bottom-left scale bar in miles; resized on every zoom below.
        const scaleBar = map.createScaleBar({ svg, projection, height });
        let facilityLayer = null;
        const zoom = map.createZoomController({
          container,
          svg,
          zoomLayer,
          centerLayer,
          searchLayer,
          width,
          height,
          onZoom: k => {
            scaleBar.update(k);
            facilityLayer?.updateFan(k); // keep fanned-out stacks the same size on screen
          },
          // Reset button also clears the clicked state/facility selection and
          // the city search (js/city-search.js then empties the search box).
          onReset: () => {
            zoomedState = null;
            facilityLayer?.setExpanded(null); // close any spread-out stack
            const {
              selectedStates, selectedFacility, searchQuery, searchLocation
            } = app.getState();
            if (selectedStates.length || selectedFacility || searchQuery || searchLocation) {
              app.setState({
                selectedStates: [],
                selectedFacility: null,
                searchQuery: "",
                searchLocation: null
              });
            }
          }
        });
        let zoomedState = null;
        // Click a state to fit it in view; click the same state again to reset.
        stateLayer
          .selectAll("path")
          .style("cursor", "pointer")
          // Bring the hovered state to the front so its whole outline shows.
          .on("pointerenter.highlight", (event, feature) => {
            d3.select(event.currentTarget).raise();
            map.highlightState?.(feature.properties.name);
          })
          .on("pointerleave.highlight", () => {
            map.highlightState?.(null);
            // Hovering raised a neighbor; put the selected outline back on top.
            map.markSelectedState?.(app.getState().selectedStates);
          })
          // Click a state to select it (pink outline) and zoom to it; click the
          // selected state again to deselect it and zoom back out.
          .on("click", (event, feature) => {
            facilityLayer?.setExpanded(null); // clicking the map closes a spread-out stack
            const name = feature.properties.name;
            if (app.getState().selectedStates.includes(name)) {
              app.setState({ selectedStates: [] });
              // The scale check covers zooming out by other means (Reset, scroll).
              if (zoomedState === feature && zoom.getScale() > 1) {
                zoomedState = null;
                zoom.resetZoom();
              }
            } else {
              app.setState({ selectedStates: [name] });
              zoomedState = feature;
              zoom.zoomToPoints(path.bounds(feature), 8);
            }
          });

        // Outline the selected state on the main map and the small multiples
        // (same pattern as map.highlightState). Also called by
        // js/map-small-multiples.js once its maps are built.
        map.markSelectedState = (selectedStates = []) => {
          d3.selectAll(".state-layer path, .small-multiple-map path")
            .classed("is-selected", d => selectedStates.includes(d?.properties?.name))
            .filter(".is-selected")
            .raise();
        };

        facilityLayer = map.createFacilityLayer({
          app,
          centers,
          timelines,
          centerLayer,
          zoomLayer,
          zoom,
          tooltip,
          onFacilitySelected: () => { zoomedState = null; }
        });

        const search = map.createSearchRenderer({
          app,
          projection,
          searchLayer,
          centerLayer,
          status: d3.select("#city-search-status"),
          zoom,
          getVisibleCenters: () => facilityLayer.getVisibleCenters()
        });

        facilityLayer.renderYear(Number(app.getState().year));
        choropleth.render(app.getState());
        search(app.getState());
        facilityLayer.applySelection(app.getState());
        app.subscribe(state => {
          facilityLayer.renderYear(Number(state.year));
          choropleth.render(state);
          search(state);
          facilityLayer.applySelection(state);
        });

      } catch (error) {
        console.error("Map error:", error);
        container.append("p").text("Could not load map data.");
      }
    }
  };
})();
