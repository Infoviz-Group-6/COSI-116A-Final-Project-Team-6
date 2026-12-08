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
          .attr("fill", "#e8eef5")
          .attr("stroke", "#8798ae")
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
            updateFan(k); // keep fanned-out stacks the same size on screen
          },
          // Reset button also clears the clicked state/facility selection and
          // the city search (js/city-search.js then empties the search box).
          onReset: () => {
            zoomedState = null;
            setExpanded(null); // close any spread-out stack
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
        let visibleCenters = [];
        let zoomedState = null;
        // ---------------------------------------------------------------------
        // Stacks that fan out on click. Some data centers share exact
        // coordinates (e.g. three sites in Abilene, TX), so their circles sit
        // on top of each other. They stay stacked at the true location until
        // one is clicked; then that stack spreads into a small ring, with a
        // thin leg from each circle back to a dot at the true location, so
        // every data center can be hovered and selected. Only one stack is
        // open at a time.
        //
        // `d.fanOpen` is a stacked circle's ring offset in screen pixels;
        // dividing by the zoom scale k keeps the ring the same size on screen
        // at every zoom, like the circle radius.
        // ---------------------------------------------------------------------
        const fanLayer = zoomLayer
          .insert("g", ".data-center-layer") // under the circles
          .attr("class", "fan-layer")
          .style("pointer-events", "none");
        const stackKey = d => `${d.position[0].toFixed(1)},${d.position[1].toFixed(1)}`;
        let stacksByKey = new Map(); // key -> centers at that spot (2+ only)
        let expandedKey = null;      // key of the open stack, or null

        const fanOf = d => (d.stackSize > 1 && stackKey(d) === expandedKey ? d.fanOpen : [0, 0]);
        const fanX = (d, k) => d.position[0] + fanOf(d)[0] / k;
        const fanY = (d, k) => d.position[1] + fanOf(d)[1] / k;

        // Records each visible center's stack size and ring offset.
        function assignFan(visible) {
          stacksByKey = new Map();
          d3.group(visible, stackKey).forEach((group, key) => {
            group.forEach(d => {
              d.stackSize = group.length;
              d.fanOpen = [0, 0];
            });
            if (group.length === 1) return;
            group.sort((a, b) => b.power - a.power); // biggest at the top
            const ring = d3.max(group, d => map.circleRadius(d.power));
            group.forEach((d, i) => {
              const angle = -Math.PI / 2 + (i * 2 * Math.PI) / group.length;
              d.fanOpen = [ring * Math.cos(angle), ring * Math.sin(angle)];
            });
            stacksByKey.set(key, group);
          });
          // The open stack may no longer be a stack in this year.
          if (!stacksByKey.has(expandedKey)) expandedKey = null;
        }

        // Hub dot and legs for the open stack only; then place everything.
        function drawFan(animate = false) {
          const open = stacksByKey.get(expandedKey) || [];
          fanLayer.selectAll(".fan-leg")
            .data(open, d => d.name)
            .join(enter => enter.append("line")
              .attr("class", "fan-leg")
              // New legs start at the hub and grow out with the circles.
              .attr("x1", d => d.position[0])
              .attr("y1", d => d.position[1])
              .attr("x2", d => d.position[0])
              .attr("y2", d => d.position[1]));
          fanLayer.selectAll(".fan-hub")
            .data(open.length ? [open[0]] : [])
            .join("circle")
            .attr("class", "fan-hub");
          updateFan(zoom.getScale(), animate);
        }

        // Places circles, legs and the hub for zoom scale k (optionally gliding).
        function updateFan(k, animate = false) {
          const move = selection => (animate
            ? selection.transition().duration(300)
            : selection.interrupt());
          move(centerLayer.selectAll("circle"))
            .attr("cx", d => fanX(d, k))
            .attr("cy", d => fanY(d, k));
          move(fanLayer.selectAll(".fan-leg"))
            .attr("x1", d => d.position[0])
            .attr("y1", d => d.position[1])
            .attr("x2", d => fanX(d, k))
            .attr("y2", d => fanY(d, k));
          fanLayer.selectAll(".fan-hub")
            .attr("cx", d => d.position[0])
            .attr("cy", d => d.position[1])
            .attr("r", 2.5 / k);
        }

        // Opens the stack with this key (or closes it with null).
        function setExpanded(key) {
          if (key === expandedKey) return;
          expandedKey = key;
          tooltip.hide();
          drawFan(true);
        }

        // Tooltip: a collapsed stack lists everything there; otherwise the
        // normal details for that one data center.
        function showCenterTooltip(d) {
          const isCollapsedStack = d.stackSize > 1 && stackKey(d) !== expandedKey;
          if (!isCollapsedStack) {
            tooltip.show(d);
            return;
          }
          const stack = stacksByKey.get(stackKey(d));
          tooltip.showText([
            `${stack.length} data centers here`,
            ...stack.map(c => `${c.name}: ${map.powerText(c.power)}`),
            "Click to spread them out"
          ].join("\n"));
        }

        // Click / Enter on a circle: open a collapsed stack, else select it.
        function activateCenter(d) {
          if (d.stackSize > 1 && stackKey(d) !== expandedKey) {
            setExpanded(stackKey(d));
            return;
          }
          toggleCenter(d);
        }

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
            setExpanded(null); // clicking the map closes a spread-out stack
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

        // Click a facility to select it (pink highlight) and center it; click
        // it again to deselect. Never zoom back out if already closer.
        function toggleCenter(center) {
          if (app.getState().selectedFacility === center.name) {
            app.setState({ selectedFacility: null });
            return;
          }
          app.setState({ selectedFacility: center.name });
          zoomedState = null;
          zoom.zoomToPoints([center.position], Math.max(6, zoom.getScale()));
        }

        // Outline the selected state on the main map and the small multiples
        // (same pattern as map.highlightState). Also called by
        // js/map-small-multiples.js once its maps are built.
        map.markSelectedState = (selectedStates = []) => {
          d3.selectAll(".state-layer path, .small-multiple-map path")
            .classed("is-selected", d => selectedStates.includes(d?.properties?.name))
            .filter(".is-selected")
            .raise();
        };

        // Re-applied after every redraw so the selection survives year changes.
        // A facility not built yet in the chosen year simply has no circle;
        // it is highlighted again once the slider reaches a year it exists.
        // The selected circle is not raised: circles stay sorted small-on-top
        // so a big selected circle never hides its smaller neighbors.
        function applySelection(state) {
          map.markSelectedState(state.selectedStates);
          centerLayer
            .selectAll("circle")
            .classed("is-selected", d => d.name === state.selectedFacility);
          // Mirror the selected facility on the small multiples (only if it
          // exists in the chosen year, same as the main map).
          map.markSelectedFacility?.(
            visibleCenters.find(d => d.name === state.selectedFacility) ?? null
          );
        }

        function renderYear(year) {
          const selectedYear = Number(year);
          const today = new Date();
          const cutoff = selectedYear === today.getFullYear()
            ? [
                today.getFullYear(),
                String(today.getMonth() + 1).padStart(2, "0"),
                String(today.getDate()).padStart(2, "0")
              ].join("-")
            : `${selectedYear}-12-31`;

          const visible = centers.flatMap(center => {
            const records = timelines.get(map.normalizeName(center.name)) || [];
            const latest = records
              .filter(d => d.date <= cutoff && d.power !== null)
              .at(-1);
            if (!latest) return [];
            return [{
              ...center,
              power: latest.power,
              date: latest.date,
              status: latest.status
            }];
          });

          // Find stacks and their ring offsets (see assignFan).
          assignFan(visible);

          // cx/cy (stacked or spread out) are set by drawFan() below.
          centerLayer
            .selectAll("circle")
            .data(visible, d => d.name)
            .join("circle")
            .attr("r", d => map.circleRadius(d.power) / zoom.getScale())
            .attr("fill", d => map.circleColor(d.power))
            // Slightly see-through so overlapping circles stay visible.
            .attr("fill-opacity", d => d.power === 0 ? 1 : 0.85)
            .attr("stroke", "#263348")
            .attr("stroke-width", 2)
            .attr("tabindex", 0)
            .attr("role", "img")
            .attr("aria-label", d =>
              `${d.name}, estimated IT power ${map.powerText(d.power)}, record date ${d.date}`
            )
            .style("cursor", "pointer")
            // No raise() on hover: that pulled big circles over small ones.
            .on("pointerenter", (event, d) => {
              showCenterTooltip(d);
              tooltip.move(event);
            })
            .on("pointermove", event => tooltip.move(event))
            .on("pointerleave", () => tooltip.hide())
            .on("focus", (event, d) => {
              showCenterTooltip(d);
              tooltip.focus(event.currentTarget);
            })
            .on("blur", () => tooltip.hide())
            .on("click", (event, d) => activateCenter(d))
            .on("keydown", (event, d) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                activateCenter(d);
              }
            })
            // Big circles at the back, small ones in front, so a circle that
            // is partly covered always keeps a visible, clickable part.
            .sort((a, b) =>
              map.circleRadius(b.power) - map.circleRadius(a.power) || b.power - a.power
            );

          // Place circles, plus the hub dot and legs of an open stack.
          drawFan();

          tooltip.hide();
          visibleCenters = visible;
          console.log(`Year ${year}: ${visible.length} Epoch centers displayed`);
        }

        const search = map.createSearchRenderer({
          app,
          projection,
          searchLayer,
          centerLayer,
          status: d3.select("#city-search-status"),
          zoom,
          getVisibleCenters: () => visibleCenters
        });

        renderYear(Number(app.getState().year));
        choropleth.render(app.getState());
        search(app.getState());
        applySelection(app.getState());
        app.subscribe(state => {
          renderYear(Number(state.year));
          choropleth.render(state);
          search(state);
          applySelection(state);
        });

        console.log(`Loaded ${centers.length} geocoded US data centers`);
      } catch (error) {
        console.error("Map error:", error);
        container.append("p").text("Could not load map data.");
      }
    }
  };
})();
