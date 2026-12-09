(() => {
  "use strict";

  const timeline = window.Team6Timeline = window.Team6Timeline || {};

  timeline.createTrendChartRenderer = context => {
    const {
      selectedReleaseKeys,
      trendChartUpdaters,
      styleAxis,
      releasesForCompanyYear,
      releasePointKey,
      toggleReleaseGroup,
      modelReleases,
      releasesForTrendPoints,
      setSelectedReleasePoints,
      paddedBrushBounds,
      activateSelectionBrush,
      registerSelectionBrush,
      removeChartSelectionState
    } = context;
    const d3 = window.d3;

      function drawTrendChart(container, series, options) {
        removeChartSelectionState(container.id);
        container.replaceChildren();
        if (!series.length) {
          container.textContent = options.emptyMessage || "Select a developer in the release lanes to see its linked trend.";
          return;
        }
        const heading = document.createElement("h4");
        heading.className = "trend-chart-title";
        heading.textContent = options.title;
        const headingRow = document.createElement("div");
        headingRow.className = "trend-chart-heading";
        const expandButton = document.createElement("button");
        expandButton.className = "trend-expand-button";
        expandButton.type = "button";
        const alreadyExpanded = container.classList.contains("is-expanded");
        const setExpandIcon = (button, expanded) => {
          const path = expanded
            ? "M4 4l6 6m0-5v5H5 M20 4l-6 6m0-5v5h5 M4 20l6-6m-5 0h5v5 M20 20l-6-6m5 0h-5v5"
            : "M10 10L4 4M4 9V4h5 M14 10l6-6m-5 0h5v5 M10 14l-6 6m0-5v5h5 M14 14l6 6m-5 0h5v-5";
          button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"></path></svg>`;
        };
        setExpandIcon(expandButton, alreadyExpanded);
        expandButton.title = alreadyExpanded ? "Restore side-by-side graphs" : "Expand this graph to full width";
        expandButton.setAttribute("aria-label", expandButton.title);
        expandButton.setAttribute("aria-pressed", String(alreadyExpanded));
        expandButton.addEventListener("click", event => {
          event.preventDefault();
          event.stopPropagation();
          const panel = document.querySelector("#line-chart-panel");
          const willExpand = !container.classList.contains("is-expanded");
          panel.querySelectorAll(".view-canvas--detail").forEach(chart => {
            chart.classList.toggle("is-expanded", willExpand && chart === container);
          });
          panel.classList.toggle("has-expanded-chart", willExpand);
          panel.querySelectorAll(".trend-expand-button").forEach(button => {
            const expanded = button === expandButton && willExpand;
            setExpandIcon(button, expanded);
            button.title = expanded ? "Restore side-by-side graphs" : "Expand this graph to full width";
            button.setAttribute("aria-label", button.title);
            button.setAttribute("aria-pressed", String(expanded));
          });
        });
        headingRow.append(heading, expandButton);
        const note = document.createElement("p");
        note.className = "trend-chart-unit";
        note.textContent = options.subtitle;
        const legend = document.createElement("div");
        legend.className = "trend-legend";
        legend.setAttribute("aria-label", "Series and capacity references shown in this chart");
        series.forEach(item => {
          const hasValues = item.values.some(row => Number.isFinite(row.value));
          appendLegendItem(legend, item.name, item.color,
            hasValues ? "" : "no linked U.S. estimate");
        });
        options.references?.forEach(reference => {
          appendLegendItem(legend, reference.name, reference.color, "", reference.style);
        });
        if (series.some(item => item.values.some(row => row.selectedModels?.length))) {
          appendLegendItem(legend, "Selected release year", "var(--surface)", "", "selected-release");
        }
        const svg = d3.create("svg")
          .attr("viewBox", "0 0 680 310")
          .attr("role", "img")
          .attr("aria-label", options.title);
        const tooltip = document.createElement("div");
        tooltip.className = "dc-tooltip trend-tooltip";
        tooltip.style.display = "none";
        const updateSelection = drawCombinedTrend(svg, series, { ...options, container, tooltip });
        container.append(headingRow, note, legend, svg.node(), tooltip);
        trendChartUpdaters.set(container.id, updateSelection);
      }
    
      function appendLegendItem(legend, name, color, note = "", style = "") {
        const item = document.createElement("span");
        item.className = "trend-legend-item";
        const swatch = document.createElement("span");
        swatch.className = style
          ? `trend-legend-swatch trend-legend-swatch--${style}`
          : "trend-legend-swatch";
        swatch.style.setProperty("--series-color", color);
        const label = document.createElement("span");
        label.textContent = note ? `${name} (${note})` : name;
        item.append(swatch, label);
        legend.append(item);
      }
    
      function drawCombinedTrend(svg, series, options) {
        const width = 680;
        const height = 310;
        const margin = { top: 20, right: 16, bottom: 48, left: 102 };
        const x = d3.scaleUtc().domain(options.domain).range([margin.left, width - margin.right]);
        const referenceValues = (options.references || []).flatMap(reference => reference.values);
        const values = [...series.flatMap(item => item.values), ...referenceValues]
          .map(row => row.value).filter(Number.isFinite);
        if (!values.length) {
          svg.append("text").attr("class", "trend-empty-state")
            .attr("x", width / 2).attr("y", height / 2).attr("text-anchor", "middle")
            .text("No data is available for this view.");
          return () => {};
        }
        const y = d3.scaleLinear().domain([0, Math.max(1, d3.max(values))]).nice().range([height - margin.bottom, margin.top]);
        const plot = svg.append("g");
        plot.append("g").attr("class", "timeline-axis trend-axis")
          .attr("transform", `translate(0,${height - margin.bottom})`)
          .call(d3.axisBottom(x).tickValues(options.ticks).tickFormat(d3.utcFormat("%Y")));
        plot.append("g").attr("class", "timeline-axis trend-axis")
          .attr("transform", `translate(${margin.left},0)`)
          .call(d3.axisLeft(y).ticks(4)
            .tickSize(-(width - margin.left - margin.right))
            .tickFormat(d3.format("~s")));
        styleAxis(plot.selectAll(".trend-axis"));
        plot.append("text").attr("class", "trend-y-label")
          .attr("transform", `translate(14,${(height - margin.bottom + margin.top) / 2}) rotate(-90)`)
          .attr("text-anchor", "middle").text(options.yLabel);
        const line = d3.line().defined(row => Number.isFinite(row.value))
          .x(row => x(row.year)).y(row => y(row.value));
        const trendPoints = [];
        const tooltipPoints = [];
        const tooltipSegments = [];
        function addTooltipLine(values, seriesName, color, organization = null, isReference = false) {
          const points = values.map(row => Number.isFinite(row.value) ? {
            organization,
            seriesName,
            color,
            row,
            x: x(row.year),
            y: y(row.value),
            isReference
          } : null);
          points.forEach(point => {
            if (point) tooltipPoints.push(point);
          });
          for (let index = 1; index < points.length; index += 1) {
            if (points[index - 1] && points[index]) {
              tooltipSegments.push({ start: points[index - 1], end: points[index] });
            }
          }
        }
        options.references?.forEach(reference => {
          plot.append("path").datum(reference.values)
            .attr("class", `trend-line trend-line--${reference.style}`)
            .attr("stroke", reference.color)
            .attr("d", line);
          addTooltipLine(reference.values, reference.name, reference.color, null, true);
        });
        series.forEach(item => {
          plot.append("path").datum(item.values).attr("class", "trend-line trend-developer-line")
            .attr("data-series-organization", item.organization)
            .attr("stroke", item.color).attr("d", line);
          plot.append("g").attr("class", "trend-series-points")
            .attr("data-series-name", item.name)
            .selectAll("circle").data(item.values.filter(row => Number.isFinite(row.value))).join("circle")
            .attr("class", "trend-point").attr("fill", item.color)
            .attr("data-series-organization", item.organization)
            .attr("cx", row => x(row.year)).attr("cy", row => y(row.value)).attr("r", 3.5)
            .attr("tabindex", 0)
            .attr("role", "button")
            .attr("aria-label", row => `${item.name}, ${d3.utcFormat("%Y")(row.year)}: ${d3.format(",.3~g")(row.value)} ${options.unit}; select releases for this company and year`)
            .attr("aria-pressed", row => {
              const group = releasesForCompanyYear(item.organization, row.year);
              return String(group.length > 0 && group.every(release => selectedReleaseKeys.has(releasePointKey(release))));
            })
            .on("keydown", (event, row) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                toggleReleaseGroup(item.organization, row.year);
              }
            })
            .append("title").text(row => {
              const confidence = item.associationNote ? `\n${item.associationNote}` : "";
              return `${item.name} · ${d3.utcFormat("%Y")(row.year)}: ${d3.format(",.3~g")(row.value)} ${options.unit}${confidence}`;
            });
          addTooltipLine(item.values, item.name, item.color, item.organization);
          item.values.filter(row => Number.isFinite(row.value)).forEach(row => {
            const point = {
              organization: item.organization,
              seriesName: item.name,
              color: item.color,
              row,
              x: x(row.year),
              y: y(row.value)
            };
            trendPoints.push(point);
          });
        });
        const selectedYearLayer = plot.append("g").attr("class", "trend-selected-release-years");
        const selectedPointLayer = plot.append("g").attr("class", "trend-selected-release-points");
    
        function updateSelectionMarks() {
          const hasSelection = selectedReleaseKeys.size > 0;
          plot.selectAll(".trend-developer-line")
            .classed("trend-line--selection-context", hasSelection);
          const selectedPoints = [];
          plot.selectAll(".trend-point").each(function(row) {
            const organization = this.getAttribute("data-series-organization");
            const group = releasesForCompanyYear(organization, row.year);
            const selectedModels = group
              .filter(release => selectedReleaseKeys.has(releasePointKey(release)))
              .map(release => release.model);
            const selected = selectedModels.length > 0;
            d3.select(this)
              .classed("trend-point--selected", selected)
              .classed("trend-point--muted", hasSelection && !selected)
              .attr("aria-pressed", String(selected));
            if (selected) {
              selectedPoints.push({
                organization,
                seriesName: this.parentNode.getAttribute("data-series-name") || organization,
                row,
                selectedModels
              });
            }
          });
          const chartOrganizations = new Set(series.map(item => item.organization));
          const selectedYears = [...new Set(modelReleases
            .filter(row => chartOrganizations.has(row.organization) && selectedReleaseKeys.has(releasePointKey(row)))
            .map(row => row.date.getUTCFullYear()))]
            .sort(d3.ascending);
          selectedYearLayer.selectAll("line")
            .data(selectedYears).join("line")
            .attr("class", "trend-selected-release-year")
            .attr("x1", year => x(new Date(Date.UTC(year, 0, 1))))
            .attr("x2", year => x(new Date(Date.UTC(year, 0, 1))))
            .attr("y1", margin.top - 8)
            .attr("y2", margin.top + 6)
            .selectAll("title").data(year => [year]).join("title")
            .text(year => `Year of selected release: ${year}`);
          selectedPointLayer.selectAll("circle")
            .data(selectedPoints, point => `${point.organization}|${point.row.year.getUTCFullYear()}`)
            .join("circle")
            .attr("class", "trend-selected-release-ring")
            .attr("cx", point => x(point.row.year))
            .attr("cy", point => y(point.row.value))
            .attr("r", 7)
            .selectAll("title").data(point => [point]).join("title")
            .text(point =>
              `${point.seriesName} · ${d3.utcFormat("%Y")(point.row.year)}: selected release${point.selectedModels.length === 1 ? "" : "s"}: ${point.selectedModels.join(", ")}`
            );
        }
        updateSelectionMarks();
    
        let brushStart = null;
        let clearingBrush = false;
        const trendBrush = d3.brush()
          .extent([[margin.left, margin.top], [width - margin.right, height - margin.bottom]])
          .on("brush", event => {
            if (clearingBrush || !event.selection) return;
            const [[left, top], [right, bottom]] = paddedBrushBounds(event.selection);
            const selectedPoints = trendPoints.filter(point =>
              point.x >= left && point.x <= right && point.y >= top && point.y <= bottom);
            const selectedReleases = releasesForTrendPoints(selectedPoints);
            setSelectedReleasePoints(selectedReleases, { refreshCharts: false });
          })
          .on("end", event => {
            if (clearingBrush) return;
            const pointer = event.sourceEvent
              ? d3.pointer(event.sourceEvent, svg.node())
              : brushStart;
            const start = brushStart;
            brushStart = null;
            if (!pointer || !start) return;
            const distance = Math.hypot(pointer[0] - start[0], pointer[1] - start[1]);
    
            if (distance < 5) {
              const nearest = trendPoints.reduce((best, point) => {
                const pointDistance = Math.hypot(point.x - pointer[0], point.y - pointer[1]);
                return !best || pointDistance < best.distance ? { point, distance: pointDistance } : best;
              }, null);
              if (nearest && nearest.distance <= 12) {
                toggleReleaseGroup(nearest.point.organization, nearest.point.row.year);
              }
              options.tooltip.style.display = "none";
              return;
            }
    
            if (distance >= 5 && !event.selection) {
              const bounds = paddedBrushBounds([start, pointer]);
              const [[left, top], [right, bottom]] = bounds;
              const selectedPoints = trendPoints.filter(point =>
                point.x >= left && point.x <= right && point.y >= top && point.y <= bottom);
              const selectedReleases = releasesForTrendPoints(selectedPoints);
              clearingBrush = true;
              brushGroup.call(trendBrush.move, bounds);
              clearingBrush = false;
              setSelectedReleasePoints(selectedReleases, { refreshCharts: false });
            }
            // The active rectangle remains visible and can be moved or resized.
            // Linked marks update continuously in the brush event above.
            options.tooltip.style.display = "none";
          });
        const brushGroup = plot.append("g").attr("class", "trend-brush").call(trendBrush);
        brushGroup
          .on("pointerdown.selection", event => {
            activateSelectionBrush(options.container.id);
            brushStart = d3.pointer(event, svg.node());
          })
          .on("pointermove.tooltip", event => {
            const [pointerX, pointerY] = d3.pointer(event, svg.node());
            const nearestPoint = tooltipPoints.reduce((best, point) => {
              const distance = Math.hypot(point.x - pointerX, point.y - pointerY);
              return !best || distance < best.distance ? { point, distance } : best;
            }, null);
            const nearestSegment = tooltipSegments.reduce((best, segment) => {
              const dx = segment.end.x - segment.start.x;
              const dy = segment.end.y - segment.start.y;
              const lengthSquared = dx * dx + dy * dy;
              const fraction = lengthSquared
                ? Math.max(0, Math.min(1, ((pointerX - segment.start.x) * dx + (pointerY - segment.start.y) * dy) / lengthSquared))
                : 0;
              const closestX = segment.start.x + fraction * dx;
              const closestY = segment.start.y + fraction * dy;
              const distance = Math.hypot(closestX - pointerX, closestY - pointerY);
              const point = fraction < 0.5 ? segment.start : segment.end;
              return !best || distance < best.distance ? { point, distance } : best;
            }, null);
            const nearest = nearestSegment && (!nearestPoint || nearestSegment.distance < nearestPoint.distance)
              ? nearestSegment
              : nearestPoint;
            if (!nearest || nearest.distance > 16) {
              options.tooltip.style.display = "none";
              return;
            }
            const row = nearest.point.row;
            const selectedNamesForYear = nearest.point.organization
              ? releasesForCompanyYear(nearest.point.organization, row.year)
                .filter(release => selectedReleaseKeys.has(releasePointKey(release)))
                .map(release => release.model)
              : [];
            const selectedNames = selectedNamesForYear.length
              ? `\nSelected model${selectedNamesForYear.length === 1 ? "" : "s"}: ${selectedNamesForYear.join(", ")}`
              : "";
            const year = d3.utcFormat("%Y")(row.year);
            const value = d3.format(",.3~g")(row.value);
            options.tooltip.textContent = options.kind === "release"
              ? `${nearest.point.seriesName} · ${year}\nNotable models in this dataset: ${value}${selectedNames}`
              : `${nearest.point.seriesName}\nYear: ${year}\nEstimated IT capacity: ${value} ${options.unit}${selectedNames}`;
            const [anchorX, anchorY] = d3.pointer(event, options.container);
            options.tooltip.style.display = "block";
            const padding = 8;
            const gap = 12;
            const placeLeft = anchorX + gap + options.tooltip.offsetWidth > options.container.clientWidth - padding;
            const placeAbove = anchorY + gap + options.tooltip.offsetHeight > options.container.clientHeight - padding;
            const left = placeLeft
              ? anchorX - options.tooltip.offsetWidth - gap
              : anchorX + gap;
            const top = placeAbove
              ? anchorY - options.tooltip.offsetHeight - gap
              : anchorY + gap;
            options.tooltip.style.left = `${Math.max(padding, Math.min(left, options.container.clientWidth - options.tooltip.offsetWidth - padding))}px`;
            options.tooltip.style.top = `${Math.max(padding, Math.min(top, options.container.clientHeight - options.tooltip.offsetHeight - padding))}px`;
          })
          .on("pointerleave.tooltip", () => { options.tooltip.style.display = "none"; });
        registerSelectionBrush(options.container.id, () => {
          clearingBrush = true;
          brushGroup.call(trendBrush.move, null);
          clearingBrush = false;
        });
        return updateSelectionMarks;
      }
    
    
  
  
    return { drawTrendChart };
  };
})();
