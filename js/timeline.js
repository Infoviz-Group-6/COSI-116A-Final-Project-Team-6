// Timeline module boundary. This will later update the shared year selection.
(() => {
  "use strict";

  const app = window.Team6App;

  let modelReleaseView;
  let modelReleases = [];
  let showFullHistory = false;
  const MODEL_DISPLAY_START = new Date("2010-01-01T00:00:00Z");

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
        .map(row => ({
          model: row.Model?.trim() || "Unnamed model",
          organization: row.Organization?.trim() || "Unreported",
          date: new Date(row["Publication date"]),
          link: row.Link?.trim() || ""
        }))
        .filter(row => Number.isFinite(row.date.getTime()));

      if (!releases.length) {
        throw new Error("No dated model-release records were found.");
      }

      modelReleases = releases;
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

    const margin = { top: 28, right: 24, bottom: 48, left: 150 };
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
    const color = d3.scaleOrdinal()
      .domain(organizations)
      .range(d3.schemeTableau10);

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
        ? "1950–2026 · includes organizations with pre-2010 records and high-count labels"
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
      .attr("role", "img")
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
      .on("blur", () => tooltip.style("display", "none"));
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

  function selectOrganizations(releases) {
    const ranked = rows => d3.rollups(
      rows,
      values => values.length,
      row => row.organization
    )
      .sort((a, b) => d3.descending(a[1], b[1]))
      .map(([organization]) => organization);

    const rankedOverall = ranked(releases);
    if (!showFullHistory) return rankedOverall.slice(0, 8);

    const earlyOrganizations = ranked(
      releases.filter(row => row.date < MODEL_DISPLAY_START)
    );
    const selected = [];

    const add = organization => {
      if (!selected.includes(organization) && selected.length < 8) {
        selected.push(organization);
      }
    };

    // Keep early records visible, then fill the remaining lanes by overall count.
    earlyOrganizations.slice(0, 4).forEach(add);
    rankedOverall.forEach(add);
    return selected;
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
