(() => {
  "use strict";

  const timeline = window.Team6Timeline = window.Team6Timeline || {};

  timeline.createLaneRenderer = context => {
    const {
      modelReleaseView,
      selectedDevelopers,
      selectedReleaseKeys,
      selectOrganizations,
      linkedReleaseRows,
      developerColor,
      styleAxis,
      fiveYearTicks,
      releasePointKey,
      toggleReleasePoint,
      setSelectedReleasePoints,
      registerSelectionBrush,
      activateSelectionBrush,
      clearSelectionBrushes,
      clearSelections,
      paddedBrushBounds,
      renderRelatedTrends
    } = context;
    const d3 = window.d3;
    let clearingLaneBrush = false;
    let laneBrushStart = null;
    let clearLaneBrushSelection = () => {};
    let resetModelReleaseZoom = () => {};
    let modelReleaseZoomTransform = d3.zoomIdentity;

    function renderModelLanes() {
      const organizations = selectOrganizations();
      const visible = linkedReleaseRows(organizations);
      selectedDevelopers.forEach(organization => {
        if (!organizations.includes(organization)) selectedDevelopers.delete(organization);
      });
  
      if (!visible.length || !organizations.length) {
        modelReleaseView.innerHTML = '<p class="empty-view-message">No model-release records are available for this period.</p>';
        return;
      }
  
      const margin = { top: 28, right: 24, bottom: 66, left: 150 };
      const width = 1000;
      const releaseStacks = d3.group(visible, row => `${row.organization}|${row.date.getTime()}`);
      let maxStackCount = 1;
      releaseStacks.forEach(rows => {
        maxStackCount = Math.max(maxStackCount, rows.length);
        rows.forEach((row, index) => {
          row.stackOffset = (index - (rows.length - 1) / 2) * 10;
          row.stackIndex = index + 1;
          row.stackCount = rows.length;
        });
      });
      let rowHeight = 34;
      let height = margin.top + margin.bottom + organizations.length * rowHeight;
      const firstYear = d3.min(visible, row => row.date.getUTCFullYear());
      const lastYear = d3.max(visible, row => row.date.getUTCFullYear());
      const yearTicks = fiveYearTicks(firstYear, lastYear);
      const xBase = d3.scaleUtc()
        .domain([new Date(Date.UTC(firstYear, 0, 1)), new Date(Date.UTC(lastYear + 1, 0, 1))])
        .range([margin.left, width - margin.right]);
      let x = xBase.copy();
      const y = d3.scaleBand()
        .domain(organizations)
        .range([margin.top, height - margin.bottom])
        .padding(0.35);
      // Shared scale (see buildDeveloperPalette) keeps each company color stable.
      const color = developerColor;
  
      const svg = d3.select(modelReleaseView)
        .html("")
        .append("svg")
        .attr("viewBox", `0 0 ${width} ${height}`)
        .attr("role", "img")
        .attr("aria-label", "Notable AI model releases by developer over time");
  
      const clipId = "model-release-lanes-plot-clip";
      const clipRect = svg.append("defs")
        .append("clipPath")
        .attr("id", clipId)
        .append("rect")
        .attr("x", margin.left)
        .attr("y", margin.top)
        .attr("width", width - margin.left - margin.right)
        .attr("height", height - margin.top - margin.bottom);
  
      const tooltip = d3.select(modelReleaseView)
        .append("div")
        .attr("class", "dc-tooltip release-tooltip")
        .style("display", "none");
  
      function positionTooltip(anchorX, anchorY) {
        const container = modelReleaseView;
        const tip = tooltip.node();
        const padding = 8;
        const gap = 12;
        const placeLeft = anchorX + gap + tip.offsetWidth > container.clientWidth - padding;
        const placeAbove = anchorY + gap + tip.offsetHeight > container.clientHeight - padding;
        const left = placeLeft ? anchorX - tip.offsetWidth - gap : anchorX + gap;
        const top = placeAbove ? anchorY - tip.offsetHeight - gap : anchorY + gap;
        const boundedLeft = Math.max(padding, Math.min(left, container.clientWidth - tip.offsetWidth - padding));
        const boundedTop = Math.max(padding, Math.min(top, container.clientHeight - tip.offsetHeight - padding));
  
        tooltip
          .style("left", `${boundedLeft}px`)
          .style("top", `${boundedTop}px`);
      }
  
      // The lane identifies the developer; the tooltip adds the exact date and
      // access information, which are not legible from the year-scale position.
      function showTooltip(row) {
        tooltip.text(""); // clear the previous content
        tooltip.append("strong").attr("class", "dc-tooltip__title").text(row.model);
        tooltip.append("span").text(`\nReleased: ${d3.timeFormat("%b %d, %Y")(row.date)}`);
        if (row.accessibility) {
          tooltip.append("span").text(`\nAccess: ${row.accessibility}`);
        }
        const trainingCompute = Number(row.trainingCompute);
        if (Number.isFinite(trainingCompute) && trainingCompute > 0) {
          tooltip.append("span").text(`\nReported training compute: ${d3.format(".3e")(trainingCompute)} FLOP`);
        }
        tooltip.style("display", "block");
      }
  
      function moveTooltip(event) {
        const [x, y] = d3.pointer(event, modelReleaseView);
        positionTooltip(x, y);
      }
  
      function focusTooltip(element) {
        const containerRect = modelReleaseView.getBoundingClientRect();
        const markRect = element.getBoundingClientRect();
        positionTooltip(
          markRect.left - containerRect.left + markRect.width / 2,
          markRect.top - containerRect.top + markRect.height / 2
        );
      }
  
      svg.append("text")
        .attr("class", "model-lane-note")
        .attr("x", margin.left)
        .attr("y", 16)
        .style("font-family", "inherit")
        .style("font-size", "var(--viz-note-size)")
        .style("font-weight", "400")
        .style("fill", "var(--muted)")
        .text(`${firstYear}–${lastYear} · Organizations with linked U.S. site-capacity data`);
  
      const xAxis = svg.append("g")
        .attr("class", "timeline-axis timeline-axis--x")
        .attr("transform", `translate(0,${height - margin.bottom})`)
        .call(d3.axisBottom(x).tickValues(yearTicks).tickFormat(d3.utcFormat("%Y")));
      styleAxis(xAxis, "13px");
  
      const yAxis = svg.append("g")
        .attr("class", "timeline-axis timeline-axis--y")
        .attr("transform", `translate(${margin.left},0)`)
        .call(d3.axisLeft(y).tickSize(0))
        .call(axis => axis.select(".domain").remove());
      styleAxis(yAxis, "12px");
  
      const laneBands = svg.append("g").attr("class", "model-lane-bands");
      laneBands.selectAll("rect")
        .data(organizations)
        .join("rect")
        .attr("x", margin.left)
        .attr("y", organization => y(organization))
        .attr("width", width - margin.left - margin.right)
        .attr("height", y.bandwidth())
        .classed("is-selected", organization => {
          const laneReleases = visible.filter(row => row.organization === organization);
          return laneReleases.length > 0 && laneReleases.every(row => selectedReleaseKeys.has(releasePointKey(row)));
        });
  
      const releaseDots = svg.append("g")
        .attr("class", "model-release-marks")
        .attr("clip-path", `url(#${clipId})`)
        .selectAll("circle")
        .data(visible)
        .join("circle")
        .attr("cx", row => x(row.date))
        .attr("cy", row => y(row.organization) + y.bandwidth() / 2)
        .attr("r", row => selectedReleaseKeys.has(releasePointKey(row)) ? 7 : 5)
        .attr("fill", row => color(row.organization))
        .attr("tabindex", 0)
        .attr("role", "button")
        .attr("aria-label", row => `${row.model}, ${row.sourceOrganization}, ${d3.timeFormat("%Y-%m-%d")(row.date)}` +
          (row.stackCount > 1 ? `, release ${row.stackIndex} of ${row.stackCount} on this date` : ""))
        .attr("aria-pressed", row => String(selectedReleaseKeys.has(releasePointKey(row))))
        .classed("release-point-muted", row => selectedReleaseKeys.size > 0 && !selectedReleaseKeys.has(releasePointKey(row)))
        .classed("release-point-selected", row => selectedReleaseKeys.has(releasePointKey(row)))
        .on("focus", (event, row) => {
          showTooltip(row);
          focusTooltip(event.currentTarget);
        })
        .on("blur", () => tooltip.style("display", "none"))
        // Enter/Space toggles the focused release just like clicking its point.
        .on("keydown", (event, row) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            toggleReleasePoint(row);
          }
        });
  
      let stackSameDatePoints = false;
      let currentVerticalSpacing = 1;
      const releasePointY = row => y(row.organization) + y.bandwidth() / 2 +
        (stackSameDatePoints ? row.stackOffset * currentVerticalSpacing : 0);
  
      const laneBrush = d3.brush()
        .extent([[margin.left, margin.top], [width - margin.right, height - margin.bottom]])
        .on("brush", event => {
          if (clearingLaneBrush || !event.selection) return;
          const [[left, top], [right, bottom]] = paddedBrushBounds(event.selection);
          const selected = visible.filter(row => {
            const pointX = x(row.date);
            const pointPositionY = releasePointY(row);
            return pointX >= left && pointX <= right && pointPositionY >= top && pointPositionY <= bottom;
          });
          setSelectedReleasePoints(selected);
        })
        .on("end", event => {
          if (clearingLaneBrush) return;
  
          const pointer = event.sourceEvent
            ? d3.pointer(event.sourceEvent, svg.node())
            : laneBrushStart;
          const start = laneBrushStart;
          laneBrushStart = null;
          const distance = start && pointer
            ? Math.hypot(pointer[0] - start[0], pointer[1] - start[1])
            : 0;
  
          // Drag selection is handled continuously by the brush event; leave its
          // rectangle in place so it can be moved or resized afterward.
          if (distance >= 5) {
            if (!event.selection) {
              const bounds = paddedBrushBounds([start, pointer]);
              const [[left, top], [right, bottom]] = bounds;
              const selected = visible.filter(row => {
                const pointX = x(row.date);
                const pointPositionY = releasePointY(row);
                return pointX >= left && pointX <= right && pointPositionY >= top && pointPositionY <= bottom;
              });
              clearingLaneBrush = true;
              laneBrushGroup.call(laneBrush.move, bounds);
              clearingLaneBrush = false;
              setSelectedReleasePoints(selected);
            }
            return;
          }
  
          const [pointerX, pointerY] = pointer || [0, 0];
          const nearest = visible.reduce((best, row) => {
            const distance = Math.hypot(x(row.date) - pointerX, releasePointY(row) - pointerY);
            return !best || distance < best.distance ? { row, distance } : best;
          }, null);
          if (nearest && nearest.distance <= 12) {
            toggleReleasePoint(nearest.row);
            return;
          }
  
          const clickedLane = pointerX >= margin.left && pointerX <= width - margin.right
            ? organizations.find(organization => pointerY >= y(organization) &&
              pointerY <= y(organization) + y.bandwidth())
            : null;
          if (clickedLane) setSelectedReleasePoints(visible.filter(row => row.organization === clickedLane));
          else clearSelections();
        });
      const laneBrushGroup = svg.append("g").attr("class", "lane-brush").call(laneBrush);
      clearLaneBrushSelection = () => {
        clearingLaneBrush = true;
        laneBrushGroup.call(laneBrush.move, null);
        clearingLaneBrush = false;
      };
      registerSelectionBrush("release-lanes", clearLaneBrushSelection);
      function selectLane(event, organization) {
        event.stopPropagation();
        clearSelectionBrushes();
        setSelectedReleasePoints(visible.filter(row => row.organization === organization));
      }
      function updateVerticalLaneLayout(spacing) {
        if (Math.abs(spacing - currentVerticalSpacing) < 0.01) return;
        currentVerticalSpacing = spacing;
        rowHeight = spacing === 1
          ? 34
          : Math.max(34 * spacing, ((maxStackCount - 1) * 10 * spacing + 18) / 0.85);
        height = margin.top + margin.bottom + organizations.length * rowHeight;
        y.padding(spacing === 1 ? 0.35 : 0.15)
          .range([margin.top, height - margin.bottom]);
        svg.attr("viewBox", `0 0 ${width} ${height}`);
        clipRect.attr("height", height - margin.top - margin.bottom);
        xAxis.attr("transform", `translate(0,${height - margin.bottom})`);
        yAxis.call(d3.axisLeft(y).tickSize(0))
          .call(axis => axis.select(".domain").remove());
        styleAxis(yAxis, "12px");
        laneBands.selectAll("rect")
          .attr("y", organization => y(organization))
          .attr("height", y.bandwidth());
        releaseDots.attr("cy", row => releasePointY(row));
        plotExtent = [[margin.left, margin.top], [width - margin.right, height - margin.bottom]];
        laneBrush.extent(plotExtent);
        laneBrushGroup.call(laneBrush);
        laneZoom.extent(plotExtent).translateExtent(plotExtent);
        yAxis.selectAll(".tick text")
          .style("cursor", "pointer")
          .on("click", selectLane);
      }
      laneBrushGroup.on("pointerdown.selection", event => {
        activateSelectionBrush("release-lanes");
        laneBrushStart = d3.pointer(event, svg.node());
      });
      laneBrushGroup
        .on("pointermove.tooltip", event => {
          const [pointerX, pointerY] = d3.pointer(event, svg.node());
          const nearest = visible.reduce((best, row) => {
            const distance = Math.hypot(x(row.date) - pointerX, releasePointY(row) - pointerY);
            return !best || distance < best.distance ? { row, distance } : best;
          }, null);
          if (nearest && nearest.distance <= 14) {
            showTooltip(nearest.row);
            moveTooltip(event);
          } else tooltip.style("display", "none");
        })
        .on("pointerleave.tooltip", () => tooltip.style("display", "none"));
  
      let plotExtent = [[margin.left, margin.top], [width - margin.right, height - margin.bottom]];
      const laneZoom = d3.zoom()
        .extent(plotExtent)
        .translateExtent(plotExtent)
        .scaleExtent([1, 80])
        .filter(event => event.type === "wheel")
        .on("start", event => {
          if (event.sourceEvent) {
            activateSelectionBrush("release-lanes");
            clearLaneBrushSelection();
            laneBrushStart = null;
            tooltip.style("display", "none");
          }
        })
        .on("zoom", event => {
          modelReleaseZoomTransform = d3.zoomIdentity
            .translate(event.transform.x, 0)
            .scale(event.transform.k);
          x = event.transform.rescaleX(xBase);
          stackSameDatePoints = event.transform.k >= 2.5;
          const verticalSpacing = stackSameDatePoints
            ? Math.min(2.2, 1.5 + 0.25 * Math.log2(event.transform.k / 2.5))
            : 1;
          updateVerticalLaneLayout(verticalSpacing);
          const axis = d3.axisBottom(x).tickFormat(d3.utcFormat("%Y"));
          if (event.transform.k === 1) axis.tickValues(yearTicks);
          else axis.ticks(Math.min(14, Math.max(5, Math.round(6 * event.transform.k))));
          xAxis.call(axis);
          styleAxis(xAxis, "13px");
          releaseDots
            .attr("cx", row => x(row.date))
            .attr("cy", row => releasePointY(row));
        });
      svg.on("wheel.horizontal-pan", event => {
        const horizontalDelta = event.shiftKey ? event.deltaY : event.deltaX;
        const isHorizontalGesture = event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY);
        if (!isHorizontalGesture || !horizontalDelta) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        const currentScale = d3.zoomTransform(svg.node()).k;
        laneZoom.translateBy(svg, -horizontalDelta / currentScale, 0);
      });
      svg.call(laneZoom).on("dblclick.zoom", null);
      if (modelReleaseZoomTransform.k !== 1 || modelReleaseZoomTransform.x !== 0) {
        svg.call(laneZoom.transform, modelReleaseZoomTransform);
      }
      resetModelReleaseZoom = () => {
        clearSelectionBrushes();
        svg.transition().duration(180).call(laneZoom.transform, d3.zoomIdentity);
      };
      yAxis.selectAll(".tick text").style("cursor", "pointer").on("click", selectLane);
      renderRelatedTrends(visible);
    }
  
  
    return {
      renderModelLanes,
      resetModelReleaseZoom: () => resetModelReleaseZoom()
    };
  };
})();
