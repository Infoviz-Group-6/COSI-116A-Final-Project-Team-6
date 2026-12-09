// Coordinates the model-release timeline and its linked views.
(() => {
  "use strict";

  const app = window.Team6App;
  const timeline = window.Team6Timeline;
  let renderRelatedTrends = () => {};
  let renderModelLanes = () => {};

  const { styleAxis, fiveYearTicks, normalizeSite, companyKey, companyLabel } = window.Team6Timeline.utils;

  let modelReleaseView;
  let modelReleases = [];
  let facilityCapacityByYear = [];
  let facilityOwners = new Map();
  let facilityUsersBySite = new Map();
  let resetModelReleaseZoom = () => {};
  const selection = timeline.createSelectionController({
    getModelReleases: () => modelReleases,
    getModelReleaseView: () => modelReleaseView,
    linkedReleaseRows: (...args) => linkedReleaseRows(...args),
    renderModelLanes: (...args) => renderModelLanes(...args),
    renderRelatedTrends: (...args) => renderRelatedTrends(...args)
  });
  const {
    activateSelectionBrush, clearSelectionBrushes, paddedBrushBounds,
    registerSelectionBrush, releasePointKey, releasesForCompanyYear,
    releasesForTrendPoints, selectedDevelopers, selectedReleaseKeys,
    setSelectedReleasePoints, toggleReleaseGroup, toggleReleasePoint, trendChartUpdaters, clearSelections
  } = selection;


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
      document.querySelector("#clear-developer-selection").addEventListener("click", selection.clearSelections);
      document.querySelector("#reset-model-zoom").addEventListener("click", () => resetModelReleaseZoom());
      modelReleaseView?.addEventListener("click", event => {
        if (event.target === modelReleaseView && selectedDevelopers.size) selection.clearSelections();
      });
      document.addEventListener("click", event => {
        if (!selectedDevelopers.size || event.target.closest("#model-release-view, #line-chart-panel, .timeline-actions, .trend-expand-button")) return;
        selection.clearSelections();
      });
      app.subscribe(renderYear);
      renderYear(app.getState());
      loadModelReleases();
    }
  };

  async function loadModelReleases() {
    try {
      const data = await timeline.loadModelReleaseData();
      modelReleases = data.modelReleases;
      facilityOwners = data.facilityOwners;
      facilityUsersBySite = data.facilityUsersBySite;
      facilityCapacityByYear = data.facilityCapacityByYear;
      buildDeveloperPalette();
      renderRelatedTrends = timeline.createTrendRenderer({
        selectedDevelopers, selectedReleaseKeys, modelReleases, facilityCapacityByYear,
        facilityOwners, facilityUsersBySite, developerColor, companyKey, companyLabel,
        companyColor, fiveYearTicks, styleAxis, trendChartUpdaters,
        registerSelectionBrush, activateSelectionBrush, setSelectedReleasePoints,
        releasesForTrendPoints, toggleReleaseGroup, releasesForCompanyYear,
        releasePointKey, paddedBrushBounds,
        removeChartSelectionState: selection.removeChartSelectionState
      });
      const laneRenderer = timeline.createLaneRenderer({
        modelReleaseView, selectedDevelopers, selectedReleaseKeys, selectOrganizations,
        linkedReleaseRows, developerColor, styleAxis, fiveYearTicks, releasePointKey,
        toggleReleasePoint, setSelectedReleasePoints, registerSelectionBrush,
        activateSelectionBrush, clearSelectionBrushes, clearSelections, paddedBrushBounds,
        renderRelatedTrends
      });
      renderModelLanes = laneRenderer.renderModelLanes;
      resetModelReleaseZoom = laneRenderer.resetModelReleaseZoom;
      renderModelLanes();
    } catch (error) {
      console.error("Could not load model-release data:", error);
      modelReleaseView.innerHTML = '<p class="empty-view-message">Model-release data could not be loaded.</p>';
    }
  }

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

  function companyColor(key, fallback) {
    const organization = developerOrder.find(name => normalizeSite(name) === key) ||
      developerOrder.find(name => companyKey(name) === key) || fallback;
    return developerColor(organization);
  }

})();
