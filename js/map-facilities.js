(() => {
  "use strict";

  const map = window.Team6Map = window.Team6Map || {};

  map.createFacilityLayer = context => {
    const { app, centers, timelines, centerLayer, zoomLayer, zoom, tooltip, onFacilitySelected } = context;
    let visibleCenters = [];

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
          // `event` is passed for mouse/touch clicks only (not keyboard).
          function activateCenter(d, event) {
            if (d.stackSize > 1 && stackKey(d) !== expandedKey) {
              setExpanded(stackKey(d));
              if (event) clearClickHighlight(event.currentTarget);
              return;
            }
            toggleCenter(d);
          }

          // After a click opens a stack, the clicked circle glides away but
          // would keep its dark hover/focus outline: the click focused it, and
          // browsers only re-check :hover when the mouse moves. Drop the focus
          // and mute hover outlines (.is-spreading in map.css) until the next
          // mouse movement. Keyboard users keep their focus ring.
          function clearClickHighlight(circle) {
            circle.blur();
            centerLayer.classed("is-spreading", true);
            const svgNode = centerLayer.node().ownerSVGElement;
            svgNode.addEventListener("pointermove", () => {
              centerLayer.classed("is-spreading", false);
            }, { once: true });
          }
  
  
          function toggleCenter(center) {
            if (app.getState().selectedFacility === center.name) {
              app.setState({ selectedFacility: null });
              return;
            }
            app.setState({ selectedFacility: center.name });
            onFacilitySelected();
            zoom.zoomToPoints([center.position], Math.max(6, zoom.getScale()));
          }
  
  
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
              .on("click", (event, d) => activateCenter(d, event))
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
  
  

    return {
      applySelection,
      getVisibleCenters: () => visibleCenters,
      renderYear,
      setExpanded,
      updateFan
    };
  };
})();
