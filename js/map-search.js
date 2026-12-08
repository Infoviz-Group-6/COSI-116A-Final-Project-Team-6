(() => {
  "use strict";

  const map = window.Team6Map = window.Team6Map || {};

  map.createSearchRenderer = ({
    app,
    projection,
    searchLayer,
    centerLayer,
    status,
    zoom,
    getVisibleCenters
  }) => {
    let lastZoomedLocation = null;

    return state => {
      const location = state.searchLocation;
      searchLayer.selectAll("*").remove();
      centerLayer.selectAll("circle").classed("is-nearest", false);

      if (!location) {
        if (lastZoomedLocation) {
          lastZoomedLocation = null;
          zoom.resetZoom();
        }
        return;
      }

      const cityPoint = projection([location.longitude, location.latitude]);
      const cityName = state.searchQuery || location.label;
      const nearest = app.views.citySearch.findNearest(
        location,
        getVisibleCenters()
      );

      if (!nearest) {
        status.text(
          `No listed data centers are shown for ${state.year}, so there is nothing to compare with ${cityName}.`
        );
      } else {
        const { center, miles } = nearest;
        status.text(
          `Closest data center to ${cityName}: ${center.name}` +
          `${center.owner ? ` (${center.owner})` : ""}, ` +
          `about ${Math.round(miles).toLocaleString()} miles away` +
          `${center.address ? ` in ${center.address}` : ""}.`
        );

        centerLayer
          .selectAll("circle")
          .classed("is-nearest", d => d.name === center.name);

        if (cityPoint) {
          searchLayer
            .append("line")
            .attr("class", "search-connector")
            .attr("x1", cityPoint[0])
            .attr("y1", cityPoint[1])
            .attr("x2", center.position[0])
            .attr("y2", center.position[1]);

          const midpoint = {
            x: (cityPoint[0] + center.position[0]) / 2,
            y: (cityPoint[1] + center.position[1]) / 2
          };

          // Distance label, pushed off the line so the line never crosses it.
          // The group sits at the midpoint and is counter-scaled by 1/k, so
          // the text size and offset stay the same on screen at every zoom
          // (js/map-zoom.js updates the transform).
          const k = zoom.getScale();
          const label = searchLayer
            .append("g")
            .datum(midpoint)
            .attr("class", "search-distance-label")
            .attr("transform", `translate(${midpoint.x},${midpoint.y}) scale(${1 / k})`);

          const text = label.append("text")
            .attr("class", "search-distance-label__text")
            .attr("text-anchor", "middle")
            .attr("dominant-baseline", "central")
            .text(`${Math.round(miles).toLocaleString()} mi`);

          // Measure the text (plus its 4px white outline). getBBox is 0 while
          // the map is hidden (Claude view), so fall back to an estimate.
          const box = text.node().getBBox();
          const halo = 4;
          const textWidth = (box.width || text.text().length * 8) + halo;
          const textHeight = (box.height || 16) + halo;

          // Unit normal to the line, flipped to point upward (screen y grows
          // down), so the label sits above/beside the line rather than below.
          const dx = center.position[0] - cityPoint[0];
          const dy = center.position[1] - cityPoint[1];
          const length = Math.hypot(dx, dy) || 1;
          let nx = -dy / length;
          let ny = dx / length;
          if (ny > 0 || (ny === 0 && nx < 0)) {
            nx = -nx;
            ny = -ny;
          }

          // Smallest push along the normal that keeps the text's box off the
          // line: half the box's extent across the line, plus a small gap.
          // Flat line -> just above it; steep line -> beside it.
          const gap = 6;
          const offset = Math.abs(nx) * textWidth / 2 + Math.abs(ny) * textHeight / 2 + gap;
          text
            .attr("x", nx * offset)
            .attr("y", ny * offset);
        }
      }

      if (cityPoint) {
        searchLayer
          .append("circle")
          .attr("class", "search-city-marker")
          .attr("cx", cityPoint[0])
          .attr("cy", cityPoint[1])
          .attr("r", 6 / zoom.getScale());
      }

      if (location !== lastZoomedLocation) {
        lastZoomedLocation = location;
        if (cityPoint) {
          zoom.zoomToPoints(
            nearest ? [cityPoint, nearest.center.position] : [cityPoint]
          );
        }
      }
    };
  };
})();
