// Timeline module boundary. This will later update the shared year selection.
(() => {
  "use strict";

  const app = window.Team6App;

  let modelReleaseView;
  let modelReleases = [];
  let showFullHistory = false;
  const MODEL_DISPLAY_START = new Date("2010-01-01T00:00:00Z");
  const formatDate = d3.timeFormat("%Y-%m-%d");

  // Epoch names the lab behind each model, often several comma-separated
  // ("Google,Google Research,Google Brain"). Google's labs (Google, Google
  // Research, Google Brain, Google DeepMind) are drawn as one developer row.
  // DeepMind before its April 2023 merger with Google Brain stays its own
  // row, since it ran fairly independently until then.
  const GOOGLE_GROUP = "Google (incl. Google DeepMind)";
  function developerGroup(organization) {
    const parts = organization.split(",").map(part => part.trim());
    if (parts.some(part => /^Google(\s|$)/.test(part))) return GOOGLE_GROUP;
    if (parts.includes("DeepMind")) return "DeepMind"; // incl. joint releases
    return organization;
  }

  // The clicked (selected) release. Kept here, outside renderModelLanes(),
  // so it survives the chart being rebuilt when switching between the
  // modern period and full history.
  let selectedRelease = null;
  // Model names can repeat, so identify a release by name + developer + date.
  const releaseKey = row => `${row.model}|${row.organization}|${formatDate(row.date)}`;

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
      document.querySelector("#model-history-toggle").addEventListener("click", toggleModelHistory);
      document.querySelector("#expand-lines").addEventListener("click", toggleLinePanel);
      app.subscribe(renderYear);
      renderYear(app.getState());
      loadModelReleases();
    }
  };

  async function loadModelReleases() {
    try {
      const rows = await d3.csv("data/raw/epoch-notable-models.csv");
      const releases = rows
        .map(row => {
          // `lab` is Epoch's label as recorded; `organization` is the row
          // the model is drawn in (Google's labs merged, see developerGroup).
          const lab = row.Organization?.trim() || "Unreported";
          return {
            model: row.Model?.trim() || "Unnamed model",
            lab,
            organization: developerGroup(lab),
            date: new Date(row["Publication date"]),
            link: row.Link?.trim() || ""
          };
        })
        .filter(row => Number.isFinite(row.date.getTime()));

      if (!releases.length) {
        throw new Error("No dated model-release records were found.");
      }

      modelReleases = releases;
      buildDeveloperPalette();
      renderModelLanes();
    } catch (error) {
      console.error("Could not load model-release data:", error);
      modelReleaseView.innerHTML = '<p class="empty-view-message">Model-release data could not be loaded.</p>';
    }
  }

  function renderModelLanes() {
    const displayedReleases = modelReleases.filter(row =>
      showFullHistory || row.date >= MODEL_DISPLAY_START
    );
    const organizations = selectOrganizations(displayedReleases);

    if (!displayedReleases.length || !organizations.length) {
      modelReleaseView.innerHTML = '<p class="empty-view-message">No model-release records are available for this period.</p>';
      return;
    }

    // Left margin fits the longest row name, "Google (incl. Google DeepMind)".
    const margin = { top: 28, right: 24, bottom: 48, left: 200 };
    const width = 1000;
    const rowHeight = 34;
    const height = margin.top + margin.bottom + organizations.length * rowHeight;
    const extent = d3.extent(displayedReleases, row => row.date);
    const x = d3.scaleTime()
      .domain(extent)
      .range([margin.left, width - margin.right]);
    const y = d3.scaleBand()
      .domain(organizations)
      .range([margin.top, height - margin.bottom])
      .padding(0.35);
    // Shared scale (see buildDeveloperPalette) so each developer keeps the
    // same color in the modern view and in full history.
    const color = developerColor;

    const visible = displayedReleases.filter(row => organizations.includes(row.organization));
    const svg = d3.select(modelReleaseView)
      .html("")
      .append("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", "Notable AI model releases by developer over time");

    const tooltip = d3.select(modelReleaseView)
      .append("div")
      .attr("class", "dc-tooltip release-tooltip")
      .style("display", "none");

    function positionTooltip(left, top) {
      const container = modelReleaseView;
      const tip = tooltip.node();
      const padding = 8;
      const boundedLeft = Math.max(
        padding,
        Math.min(left, container.clientWidth - tip.offsetWidth - padding)
      );
      const boundedTop = Math.max(
        padding,
        Math.min(top, container.clientHeight - tip.offsetHeight - padding)
      );

      tooltip
        .style("left", `${boundedLeft}px`)
        .style("top", `${boundedTop}px`);
    }

    // Model name in bold (same .dc-tooltip__title style as the map tooltips),
    // details below. Built from DOM nodes so names are never parsed as HTML;
    // line breaks come from `white-space: pre-line` on .dc-tooltip.
    function showTooltip(row) {
      tooltip.text(""); // clear the previous content
      tooltip.append("strong").attr("class", "dc-tooltip__title").text(row.model);
      tooltip.append("span").text(
        `\nDeveloper: ${row.organization}\n` +
        // Show Epoch's own label when it differs from the merged row name.
        (row.lab !== row.organization ? `Lab listed: ${row.lab}\n` : "") +
        `Release date: ${d3.timeFormat("%Y-%m-%d")(row.date)}`
      );
      tooltip.style("display", "block");
    }

    function moveTooltip(event) {
      const [x, y] = d3.pointer(event, modelReleaseView);
      positionTooltip(x + 12, y + 12);
    }

    function focusTooltip(element) {
      const containerRect = modelReleaseView.getBoundingClientRect();
      const markRect = element.getBoundingClientRect();
      positionTooltip(
        markRect.left - containerRect.left + markRect.width / 2 + 12,
        markRect.top - containerRect.top + markRect.height / 2 + 12
      );
    }

    svg.append("text")
      .attr("class", "model-lane-note")
      .attr("x", margin.left)
      .attr("y", 16)
      .style("font-family", "inherit")
      .style("font-size", "0.72rem")
      .style("font-weight", "400")
      .style("fill", "var(--muted)")
      .text(showFullHistory
        ? "1950–2026 · top 8 developers since 2010 plus the 4 with the most pre-2010 releases"
        : "2010 onward · top 8 organization labels by record count");

    const xAxis = svg.append("g")
      .attr("class", "timeline-axis timeline-axis--x")
      .attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(6).tickFormat(d3.timeFormat("%Y")));
    styleAxis(xAxis);

    const yAxis = svg.append("g")
      .attr("class", "timeline-axis timeline-axis--y")
      .attr("transform", `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).tickSize(0))
      .call(axis => axis.select(".domain").remove());
    styleAxis(yAxis);

    svg.append("g")
      .attr("class", "model-release-marks")
      .selectAll("circle")
      .data(visible)
      .join("circle")
      .attr("cx", row => x(row.date))
      .attr("cy", row => y(row.organization) + y.bandwidth() / 2)
      .attr("r", 5)
      .attr("fill", row => color(row.organization))
      .attr("tabindex", 0)
      .attr("role", "button") // toggles selection (aria-pressed)
      .attr("aria-label", row => `${row.model}, ${row.organization}, ${d3.timeFormat("%Y-%m-%d")(row.date)}`)
      .style("cursor", "pointer")
      .on("pointerenter", (event, row) => {
        showTooltip(row);
        moveTooltip(event);
      })
      .on("pointermove", moveTooltip)
      .on("pointerleave", () => tooltip.style("display", "none"))
      .on("focus", (event, row) => {
        showTooltip(row);
        focusTooltip(event.currentTarget);
      })
      .on("blur", () => tooltip.style("display", "none"))
      // Click / Enter / Space selects the release (again to deselect).
      .on("click", (event, row) => toggleRelease(row))
      .on("keydown", (event, row) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          toggleRelease(row);
        }
      });

    // Caption under the chart naming the selected release (filled below).
    d3.select(modelReleaseView)
      .append("p")
      .attr("class", "release-selection")
      .attr("aria-live", "polite");

    applyReleaseSelection();
  }

  function toggleRelease(row) {
    const isSame = selectedRelease && releaseKey(selectedRelease) === releaseKey(row);
    selectedRelease = isSame ? null : row;
    applyReleaseSelection();
  }

  // Highlights the selected release's dot (if it's drawn in this view) and
  // fills the caption. Runs after every redraw, so the selection carries over
  // between the modern period and full history.
  function applyReleaseSelection() {
    const key = selectedRelease ? releaseKey(selectedRelease) : null;
    const marks = d3.select(modelReleaseView).selectAll(".model-release-marks circle");
    marks
      .classed("is-selected", row => releaseKey(row) === key)
      .attr("aria-pressed", row => String(releaseKey(row) === key))
      .attr("r", row => (releaseKey(row) === key ? 7 : 5))
      .filter(".is-selected")
      .raise();

    const caption = d3.select(modelReleaseView).select(".release-selection");
    if (caption.empty()) return;
    if (!selectedRelease) {
      caption.style("display", "none").text("");
      return;
    }

    // Why the selected dot might be missing from the current view.
    let note = "";
    if (marks.filter(".is-selected").empty()) {
      note = !showFullHistory && selectedRelease.date < MODEL_DISPLAY_START
        ? " (not shown in this view: switch to full history)"
        : " (developer not in the current lanes)";
    }

    caption.style("display", null).text("");
    caption.append("strong").text("Selected: ");
    caption.append("span").text(
      `${selectedRelease.model} · ${selectedRelease.organization} · ` +
      `${formatDate(selectedRelease.date)}${note}`
    );
  }

  function styleAxis(axis) {
    axis.selectAll("text")
      .style("font-family", "inherit")
      .style("font-size", "0.72rem")
      .style("font-weight", "400")
      .style("fill", "var(--muted)");
    axis.selectAll("line")
      .style("stroke", "var(--border)");
    axis.select(".domain")
      .style("stroke", "var(--border)");
  }

  // Picks the developer lanes for a view: the top 8 by record count for the
  // modern view; for full history, those same 8 plus the 4 developers with
  // the most pre-2010 releases. Lanes are then put in the fixed DEVELOPER order,
  // so a developer sits in the same relative place in both views, and the
  // selected release's developer is guaranteed a lane (unless ignoreSelection).
  function selectOrganizations(releases, full = showFullHistory, ignoreSelection = false) {
    const ranked = rows => d3.rollups(
      rows,
      values => values.length,
      row => row.organization
    )
      .sort((a, b) => d3.descending(a[1], b[1]))
      .map(([organization]) => organization);

    const rankedOverall = ranked(releases);
    let lanes;
    if (!full) {
      lanes = rankedOverall.slice(0, 8);
    } else {
      // Full history: the same top 8 developers as the modern view, plus the
      // 4 with the most pre-2010 releases (up to 12 rows), so no developer
      // disappears when switching views and the early decades aren't empty.
      const modernTop = ranked(
        releases.filter(row => row.date >= MODEL_DISPLAY_START)
      ).slice(0, 8);
      const earlyTop = ranked(
        releases.filter(row => row.date < MODEL_DISPLAY_START)
      ).slice(0, 4);
      lanes = [...modernTop, ...earlyTop.filter(organization => !modernTop.includes(organization))];
    }

    lanes = sortLanes(lanes);
    if (ignoreSelection) return lanes;
    // Sorted first, so the lane given up is the bottom one (an older-period
    // developer), never one of the developers shared by both views.
    return sortLanes(keepSelectedLane(lanes, releases));
  }

  // ---------------------------------------------------------------------------
  // One fixed developer order and color for both views. Without this the
  // colors were assigned from whichever 8 lanes were on screen, so switching
  // to full history recolored and reordered the shared developers.
  // ---------------------------------------------------------------------------
  let developerOrder = [];
  let developerColor = d3.scaleOrdinal().unknown("#bab0ac");
  const UNREPORTED_COLOR = "#bab0ac"; // neutral gray for "Unreported"
  // After Tableau 10's first 8 (used by the modern-view developers).
  const EXTRA_COLORS = ["#9c755f", "#17becf", "#1f4e79", "#bcbd22"];

  // Lanes in DEVELOPER order (unknown developers last, in their given order).
  function sortLanes(lanes) {
    const rank = organization => {
      const index = developerOrder.indexOf(organization);
      return index < 0 ? Infinity : index;
    };
    return [...lanes].sort((a, b) => rank(a) - rank(b));
  }

  // Order = the modern view's default lanes, then the developers only full
  // history adds (Unreported, AT&T, Stanford, IBM). Colors follow that order.
  function buildDeveloperPalette() {
    developerOrder = []; // rank order while computing the defaults
    const modern = selectOrganizations(
      modelReleases.filter(row => row.date >= MODEL_DISPLAY_START), false, true
    );
    const full = selectOrganizations(modelReleases, true, true);
    developerOrder = [...modern, ...full.filter(organization => !modern.includes(organization))];

    let extra = 0;
    const colors = developerOrder.map((organization, i) => {
      if (organization === "Unreported") return UNREPORTED_COLOR;
      if (i < 8) return d3.schemeTableau10[i];
      return EXTRA_COLORS[extra++ % EXTRA_COLORS.length];
    });
    developerColor = d3.scaleOrdinal()
      .domain(developerOrder)
      .range(colors)
      .unknown(UNREPORTED_COLOR);
  }

  // The modern and full-history views pick different 8 lanes (e.g. Anthropic
  // and Meta AI drop out of full history), which would hide a selected dot.
  // If the selected release's developer has records in this view but no
  // lane, it takes the place of the lowest-ranked lane.
  function keepSelectedLane(lanes, releases) {
    const organization = selectedRelease?.organization;
    if (!organization || lanes.includes(organization)) return lanes;
    if (!releases.some(row => row.organization === organization)) return lanes;
    return lanes.length < 8
      ? [...lanes, organization]
      : [...lanes.slice(0, -1), organization];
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

  function toggleModelHistory(event) {
    showFullHistory = !showFullHistory;
    event.currentTarget.setAttribute("aria-pressed", String(showFullHistory));
    event.currentTarget.textContent = showFullHistory
      ? "Show modern period"
      : "Show full history";
    renderModelLanes();
  }

  function toggleLinePanel(event) {
    const panel = document.querySelector("#line-chart-panel");
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    event.currentTarget.setAttribute("aria-expanded", String(willOpen));
    event.currentTarget.textContent = willOpen ? "Hide related trends" : "Show related trends";
  }

})();
