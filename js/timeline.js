// Timeline module boundary. This will later update the shared year selection.
(() => {
  "use strict";

  const app = window.Team6App;

  let modelReleaseView;
  let modelReleases = [];
  let facilityCapacityByYear = [];
  let facilityOwners = new Map();
  let facilityUsersBySite = new Map();
  const selectedDevelopers = new Set();
  const selectedReleaseKeys = new Set();
  const trendChartUpdaters = new Map();
  const selectionBrushes = new Map();
  let activeSelectionBrush = null;
  let clearingLaneBrush = false;
  let laneBrushStart = null;
  let clearLaneBrushSelection = () => {};
  let resetModelReleaseZoom = () => {};
  let modelReleaseZoomTransform = d3.zoomIdentity;


  app.views.timeline = {
    init() {
      const container = document.querySelector("#timeline-view");

      container.innerHTML = `
        <div class="timeline-control">
          <input id="year-slider" type="range" min="2023" max="2026" step="0.01" value="2026" aria-label="Data-center year" aria-valuetext="2026">
          <div class="timeline-labels"><span>2023</span><span>2024</span><span>2025</span><span>2026 (today)</span></div>
        </div>`;
      modelReleaseView = document.querySelector("#model-release-view");
      modelReleaseView.innerHTML = '<p class="empty-view-message">Loading developer release lanes...</p>';

      document.querySelector("#year-slider").addEventListener("input", (event) => {
        const year = Math.round(Number(event.target.value));
        if (year !== app.getState().year) {
          app.setState({ year });
        }
      });

      document.querySelector("#expand-models").addEventListener("click", toggleModelPanel);
      document.querySelector("#clear-developer-selection").addEventListener("click", clearSelections);
      document.querySelector("#reset-model-zoom").addEventListener("click", () => resetModelReleaseZoom());
      modelReleaseView?.addEventListener("click", event => {
        if (event.target === modelReleaseView && selectedDevelopers.size) clearSelections();
      });
      document.addEventListener("click", event => {
        if (!selectedDevelopers.size || event.target.closest("#model-release-view, #line-chart-panel, .timeline-actions, .trend-expand-button")) return;
        clearSelections();
      });
      app.subscribe(renderYear);
      renderYear(app.getState());
      loadModelReleases();
    }
  };

  async function loadModelReleases() {
    try {
      const [rows, facilityRows, centerRows, userRows, usCenterRows] = await Promise.all([
        d3.csv("data/raw/epoch-notable-models.csv"),
        d3.csv("data/raw/epoch-data-center-timelines.csv"),
        d3.csv("data/raw/epoch-data-centers.csv"),
        d3.csv("data/raw/epoch-data-center-chip-quantities.csv"),
        d3.csv("data/processed/epoch-us-locations-expanded.csv")
      ]);
      const releases = rows
        .map(row => {
          const sourceOrganization = row.Organization?.trim() || "Unreported";
          return {
            model: row.Model?.trim() || "Unnamed model",
            sourceOrganization,
            organization: releaseLaneName(sourceOrganization),
            organizationCountry: row["Country (of organization)"]?.trim() || "",
            date: new Date(row["Publication date"]),
            accessibility: row["Model accessibility"]?.trim() || "",
            trainingCompute: row["Training compute (FLOP)"]?.trim() || "",
            link: row.Link?.trim() || ""
          };
        })
        .filter(row => Number.isFinite(row.date.getTime()) && isUSOrganization(row.organizationCountry));

      if (!releases.length) {
        throw new Error("No dated model-release records were found.");
      }

      modelReleases = releases;
      const usSiteKeys = new Set(usCenterRows.map(row => normalizeSite(row.name)));
      facilityOwners = new Map(centerRows
        .filter(row => usSiteKeys.has(normalizeSite(row.Name)))
        .map(row => [normalizeSite(row.Name), {
        key: companyKey(row.Owner),
        confidence: confidenceLabel(row.Owner)
      }]));
      facilityUsersBySite = groupFacilityUsers(userRows, usSiteKeys);
      facilityCapacityByYear = summarizeFacilityCapacity(facilityRows, usSiteKeys);
      buildDeveloperPalette();
      renderModelLanes();
    } catch (error) {
      console.error("Could not load model-release data:", error);
      modelReleaseView.innerHTML = '<p class="empty-view-message">Model-release data could not be loaded.</p>';
    }
  }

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

  function releasePointKey(row) {
    return `${row.model}|${row.sourceOrganization}|${row.date.toISOString()}`;
  }

  function toggleReleasePoint(row) {
    const key = releasePointKey(row);
    if (selectedReleaseKeys.has(key)) selectedReleaseKeys.delete(key);
    else selectedReleaseKeys.add(key);
    updateReleaseSelection();
  }

  function releasesForCompanyYear(organization, year) {
    const targetYear = year instanceof Date ? year.getUTCFullYear() : Number(year);
    return modelReleases.filter(row => row.organization === organization &&
      row.date.getUTCFullYear() === targetYear);
  }

  function toggleReleaseGroup(organization, year) {
    const rows = releasesForCompanyYear(organization, year);
    if (!rows.length) return;
    const fullySelected = rows.every(row => selectedReleaseKeys.has(releasePointKey(row)));
    rows.forEach(row => {
      const key = releasePointKey(row);
      if (fullySelected) selectedReleaseKeys.delete(key);
      else selectedReleaseKeys.add(key);
    });
    updateReleaseSelection();
  }

  function releasesForTrendPoints(points) {
    const rows = points.flatMap(point => releasesForCompanyYear(point.organization, point.row.year));
    return [...new Map(rows.map(row => [releasePointKey(row), row])).values()];
  }

  function paddedBrushBounds(selection) {
    let [[left, top], [right, bottom]] = selection;
    if (right - left < 8) {
      const center = (left + right) / 2;
      left = center - 4;
      right = center + 4;
    }
    if (bottom - top < 8) {
      const center = (top + bottom) / 2;
      top = center - 4;
      bottom = center + 4;
    }
    return [[left, top], [right, bottom]];
  }

  function registerSelectionBrush(id, clear) {
    selectionBrushes.set(id, clear);
  }

  function activateSelectionBrush(id) {
    activeSelectionBrush = id;
    selectionBrushes.forEach((clear, brushId) => {
      if (brushId !== id) clear();
    });
  }

  function clearSelectionBrushes() {
    activeSelectionBrush = null;
    selectionBrushes.forEach(clear => clear());
  }

  function setSelectedReleasePoints(rows, { refreshCharts = true } = {}) {
    selectedReleaseKeys.clear();
    rows.forEach(row => selectedReleaseKeys.add(releasePointKey(row)));
    updateReleaseSelection({ refreshCharts });
  }

  function updateReleaseSelection({ refreshCharts = true } = {}) {
    selectedDevelopers.clear();
    modelReleases.forEach(row => {
      if (selectedReleaseKeys.has(releasePointKey(row))) selectedDevelopers.add(row.organization);
    });
    d3.select(modelReleaseView).selectAll(".model-release-marks circle")
      .classed("release-point-muted", row => selectedReleaseKeys.size > 0 && !selectedReleaseKeys.has(releasePointKey(row)))
      .classed("release-point-selected", row => selectedReleaseKeys.has(releasePointKey(row)))
      .attr("r", row => selectedReleaseKeys.has(releasePointKey(row)) ? 7 : 5)
      .attr("aria-pressed", row => String(selectedReleaseKeys.has(releasePointKey(row))));
    d3.select(modelReleaseView).selectAll(".model-lane-bands rect")
      .classed("is-selected", name => {
        const laneReleases = linkedReleaseRows([name]);
        return laneReleases.length > 0 && laneReleases.every(row => selectedReleaseKeys.has(releasePointKey(row)));
      });
    if (refreshCharts) renderRelatedTrends(linkedReleaseRows());
    else trendChartUpdaters.forEach(update => update());
  }

  function clearSelections() {
    clearSelectionBrushes();
    setSelectedReleasePoints([]);
  }

  function styleAxis(axis, fontSize = "var(--viz-label-size)") {
    axis.selectAll("text")
      .style("font-family", "inherit")
      .style("font-size", fontSize)
      .style("font-weight", "400")
      .style("fill", "var(--muted)");
    axis.selectAll("line")
      .style("stroke", "var(--border)");
    axis.select(".domain")
      .style("stroke", "var(--border)");
  }

  function fiveYearTicks(firstYear, lastYear) {
    const firstTick = Math.ceil(firstYear / 5) * 5;
    const ticks = d3.range(firstTick, lastYear + 1, 5)
      .map(year => new Date(Date.UTC(year, 0, 1)));
    return ticks.length ? ticks : [
      new Date(Date.UTC(firstYear, 0, 1)),
      new Date(Date.UTC(lastYear, 0, 1))
    ];
  }

  // Only show organizations with a recorded association to U.S. sites that
  // have positive capacity estimates.
  function organizationsWithPowerData() {
    const companiesWithPowerData = new Set();
    facilityCapacityByYear.forEach(row => {
      row.byAssociation.forEach((megawatts, company) => {
        if (Number.isFinite(megawatts) && megawatts > 0) companiesWithPowerData.add(company);
      });
    });
    return companiesWithPowerData;
  }

  function selectOrganizations(releases = modelReleases) {
    const supportedCompanies = organizationsWithPowerData();
    return sortLanes([...new Set(releases
      .filter(row => row.organization !== "Collaborations" &&
        supportedCompanies.has(companyKey(row.organization)))
      .map(row => row.organization))]);
  }

  function linkedReleaseRows(organizations = selectOrganizations()) {
    const included = new Set(organizations);
    return modelReleases.filter(row => included.has(row.organization));
  }

  // ---------------------------------------------------------------------------
  // One fixed developer order and color for both views. Without this the
  // colors were assigned from whichever lanes were on screen, so switching
  // to full history recolored and reordered the shared organizations.
  // ---------------------------------------------------------------------------
  let developerOrder = [];
  let developerColor = d3.scaleOrdinal().unknown("#bab0ac");
  const UNREPORTED_COLOR = "#bab0ac"; // neutral gray for "Unreported"
  // Additional colors for lanes beyond the Tableau 10 palette.
  const EXTRA_COLORS = [
    "#9c755f", "#17becf", "#1f4e79", "#bcbd22", "#e377c2",
    "#8c564b", "#aec7e8", "#ff9896", "#98df8a"
  ];

  // The visible lane order is alphabetical; developerOrder keeps colors stable.
  function sortLanes(lanes) {
    return [...lanes].sort((a, b) => a.localeCompare(b, "en", {
      sensitivity: "base",
      numeric: true
    }));
  }

  function buildDeveloperPalette() {
    developerOrder = selectOrganizations();

    let extra = 0;
    const colors = developerOrder.map((organization, i) => {
      if (organization === "Unreported") return UNREPORTED_COLOR;
      if (organization === "Collaborations") return "#667085";
      if (i < 8) return d3.schemeTableau10[i];
      return EXTRA_COLORS[extra++ % EXTRA_COLORS.length];
    });
    developerColor = d3.scaleOrdinal()
      .domain(developerOrder)
      .range(colors)
      .unknown(UNREPORTED_COLOR);
  }

  function renderYear(state) {
    const currentYear = new Date().getFullYear();
    const slider = document.querySelector("#year-slider");
    const valueLabel = Number(state.year) === currentYear
      ? `${state.year} (today)`
      : String(state.year);
    slider.setAttribute("aria-valuetext", valueLabel);
    if (document.activeElement !== slider) {
      slider.value = String(state.year);
    }
  }

  function toggleModelPanel(event) {
    const panel = document.querySelector("#model-release-panel");
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    event.currentTarget.setAttribute("aria-expanded", String(willOpen));
    event.currentTarget.textContent = willOpen ? "Collapse model releases" : "Expand model releases";
  }

  function renderRelatedTrends(releases) {
    const countContainer = document.querySelector("#model-line-one");
    const computeContainer = document.querySelector("#model-line-two");
    if (!countContainer || !computeContainer) return;
    const trendPanel = document.querySelector("#line-chart-panel");
    const chosen = [...selectedDevelopers];
    trendPanel.hidden = chosen.length === 0;
    const selectedModelsByCompanyYear = new Map();
    releases.forEach(row => {
      if (!selectedReleaseKeys.has(releasePointKey(row))) return;
      const key = `${row.organization}|${row.date.getUTCFullYear()}`;
      if (!selectedModelsByCompanyYear.has(key)) selectedModelsByCompanyYear.set(key, []);
      selectedModelsByCompanyYear.get(key).push(row.model);
    });
    const years = d3.range(
      d3.min(releases, row => row.date.getUTCFullYear()),
      d3.max(releases, row => row.date.getUTCFullYear()) + 1
    );
    const yearDomain = [new Date(Date.UTC(years[0], 0, 1)), new Date(Date.UTC(years.at(-1) + 1, 0, 1))];
    const yearTicks = fiveYearTicks(years[0], years.at(-1));
    const releaseSeries = chosen.map(name => ({
      name,
      organization: name,
      color: developerColor(name),
      values: years.map(year => ({
        year: new Date(Date.UTC(year, 0, 1)),
        value: releases.filter(row => row.date.getUTCFullYear() === year && row.organization === name).length,
        selectedModels: selectedModelsByCompanyYear.get(`${name}|${year}`) || []
      }))
    }));

    drawTrendChart(countContainer, releaseSeries, {
      title: "Notable model releases per year",
      subtitle: "Epoch AI's dataset includes selected notable models, not every release.",
      yLabel: "Models",
      unit: "models",
      domain: yearDomain,
      ticks: yearTicks,
      kind: "release"
    });
    const capacitySeriesByCompany = new Map();
    chosen.forEach(name => {
      if (name === "Collaborations") return;
      const key = companyKey(name);
      if (capacitySeriesByCompany.has(key)) return;
      capacitySeriesByCompany.set(key, {
        name: companyLabel(key, name),
        organization: name,
        color: companyColor(key, name),
        values: capacityValuesFor(key, years).map(row => ({
          ...row,
          selectedModels: selectedModelsByCompanyYear.get(`${name}|${row.year.getUTCFullYear()}`) || []
        })),
        associationNote: facilityAssociationNote(key)
      });
    });
    const capacitySeries = [...capacitySeriesByCompany.values()];
    const selectedCompanyKeys = [...capacitySeriesByCompany.keys()];
    const capacitySubtitle = [
      "Estimated U.S. data-center IT capacity (MW), not electricity consumed. Shared sites may appear in multiple developer lines; totals count each site once.",
      ...(selectedCompanyKeys.length > 1
        ? ["The selected total includes sites linked to any selected developer."]
        : [])
    ].join(" ");
    const references = [{
      name: "All tracked facilities",
      color: "#7a8795",
      style: "reference",
      values: totalCapacityValuesFor(years)
    }];
    if (selectedCompanyKeys.length > 1) {
      const selectedValues = selectedTotalCapacityValuesFor(selectedCompanyKeys, years);
      references.unshift({
        name: "Selected facilities total",
        color: "#172b4d",
        style: "selected-total",
        values: selectedValues
      });
    }
    drawTrendChart(computeContainer, capacitySeries, {
      title: "Estimated IT capacity at developer-linked sites",
      subtitle: capacitySubtitle,
      yLabel: "MW",
      unit: "MW",
      references,
      domain: yearDomain,
      ticks: yearTicks,
      emptyMessage: "No linked U.S. site-capacity estimate is available for this selection."
    });
  }

  function capacityValuesFor(ownerKey, years) {
    return years.map(year => {
      const row = facilityCapacityByYear.find(item => item.year.getUTCFullYear() === year);
      const value = row?.byAssociation.get(ownerKey);
      return { year: new Date(Date.UTC(year, 0, 1)), value: value ?? null };
    });
  }

  function facilityAssociationNote(developerKey) {
    const ownerLabels = new Set();
    facilityOwners.forEach(owner => {
      if (owner.key === developerKey && owner.confidence) ownerLabels.add(owner.confidence);
    });
    const userLabels = new Set();
    facilityUsersBySite.forEach(associations => associations.forEach(association => {
      if (association.key === developerKey && association.date <= new Date() && association.confidence) {
        userLabels.add(association.confidence);
      }
    }));
    const notes = [];
    if (ownerLabels.size) notes.push(`owner ${[...ownerLabels].join("/")}`);
    if (userLabels.size) notes.push(`user ${[...userLabels].join("/")}`);
    return notes.length ? `link confidence: ${notes.join("; ")}` : "";
  }

  function totalCapacityValuesFor(years) {
    return years.map(year => {
      const row = facilityCapacityByYear.find(item => item.year.getUTCFullYear() === year);
      return { year: new Date(Date.UTC(year, 0, 1)), value: row?.total ?? null };
    });
  }

  function selectedTotalCapacityValuesFor(companyKeys, years) {
    const selected = new Set(companyKeys);
    return years.map(year => {
      const row = facilityCapacityByYear.find(item => item.year.getUTCFullYear() === year);
      const matchingSites = row?.sites.filter(site => site.associations.some(key => selected.has(key))) || [];
      return {
        year: new Date(Date.UTC(year, 0, 1)),
        value: matchingSites.length ? d3.sum(matchingSites, site => site.power) : null
      };
    });
  }

  function drawTrendChart(container, series, options) {
    trendChartUpdaters.delete(container.id);
    selectionBrushes.delete(container.id);
    if (activeSelectionBrush === container.id) activeSelectionBrush = null;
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

  function groupFacilityUsers(rows, allowedSites) {
    const usersBySite = new Map();
    rows.forEach(row => {
      const site = normalizeSite(row["Data center"]);
      const key = companyKey(row.User);
      const date = new Date(`${row.Date}T00:00:00Z`);
      if (!site || !allowedSites.has(site) || !key || !Number.isFinite(date.getTime())) return;
      const confidence = confidenceLabel(row.User);
      if (!usersBySite.has(site)) usersBySite.set(site, []);
      usersBySite.get(site).push({ key, date, confidence });
    });
    return usersBySite;
  }

  function summarizeFacilityCapacity(rows, allowedSites) {
    const today = new Date();
    const valid = rows.map(row => ({
      site: row["Data center"]?.trim(),
      date: new Date(`${row.Date}T00:00:00Z`),
      power: Number(String(row["IT power (MW)"] ?? "").trim()),
      hasPower: String(row["IT power (MW)"] ?? "").trim() !== ""
    })).filter(row => row.site && allowedSites.has(normalizeSite(row.site)) &&
      Number.isFinite(row.date.getTime()) &&
      Number.isFinite(row.power) && row.hasPower && row.date <= today);
    const firstYear = d3.min(valid, row => row.date.getUTCFullYear());
    const lastYear = today.getUTCFullYear();
    return d3.range(firstYear, lastYear + 1).map(year => {
      const cutoff = Date.UTC(year, 11, 31, 23, 59, 59);
      const latestBySite = new Map();
      valid.filter(row => row.date.getTime() <= cutoff).forEach(row => {
        const previous = latestBySite.get(row.site);
        if (!previous || row.date > previous.date) latestBySite.set(row.site, row);
      });
      const byAssociation = new Map();
      const sites = [];
      latestBySite.forEach((record, site) => {
        const siteKey = normalizeSite(site);
        const associations = new Set();
        const owner = facilityOwners.get(siteKey);
        if (owner?.key) associations.add(owner.key);
        facilityUsersBySite.get(siteKey)?.forEach(user => {
          if (user.date.getTime() <= cutoff) associations.add(user.key);
        });
        sites.push({ site: siteKey, power: record.power, associations: [...associations] });
        associations.forEach(key => {
          byAssociation.set(key, (byAssociation.get(key) || 0) + record.power);
        });
      });
      return {
        year: new Date(Date.UTC(year, 0, 1)),
        total: latestBySite.size ? d3.sum(latestBySite.values(), row => row.power) : null,
        byAssociation,
        sites
      };
    });
  }

  function normalizeSite(name) {
    return String(name || "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  function isUSOrganization(countries) {
    return String(countries || "").split(",").some(country =>
      ["United States of America", "United States", "USA"].includes(country.trim())
    );
  }

  function confidenceLabel(value) {
    return String(value || "").match(/#(confident|likely|speculative|estimate)/i)?.[1]?.toLowerCase() || "";
  }

  function companyKey(name) {
    const clean = String(name || "").replace(/#(?:confident|likely|speculative|estimate)/gi, "").trim();
    const key = normalizeSite(clean);
    const aliases = {
      xai: "spacexai",
      aws: "amazon",
      amazonwebservices: "amazon",
      googleresearch: "google",
      googlebrain: "google",
      googledeepmind: "google",
      deepmind: "google",
      metaai: "meta",
      facebook: "meta",
      facebookai: "meta",
      facebookairesearch: "meta",
      microsoftresearch: "microsoft",
      salesforceresearch: "salesforce"
    };
    return aliases[key] || key;
  }

  function releaseLaneName(sourceOrganization) {
    const source = String(sourceOrganization || "Unreported").trim();
    // Epoch uses comma-separated organization affiliations for joint releases.
    // Keep each release once in a shared lane instead of duplicating it across
    // the affiliated developers' lanes.
    if (source.includes(",")) return "Collaborations";
    const key = companyKey(source);
    return companyLabel(key, source);
  }

  function companyLabel(key, fallback) {
    return ({
      google: "Google",
      amazon: "Amazon",
      meta: "Meta",
      microsoft: "Microsoft",
      salesforce: "Salesforce",
      spacexai: "xAI"
    })[key] || fallback;
  }

  function companyColor(key, fallback) {
    const organization = developerOrder.find(name => normalizeSite(name) === key) ||
      developerOrder.find(name => companyKey(name) === key) || fallback;
    return developerColor(organization);
  }

})();
