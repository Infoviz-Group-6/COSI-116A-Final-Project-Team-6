// Starts the shared dashboard after every view module has loaded.
(() => {
  "use strict";

  const dashboard = document.querySelector("#dashboard");

  // The preserved course reference also loads this file. It should remain static.
  if (!dashboard) return;

  const app = window.Team6App;
  const status = document.querySelector("#app-status");

  let artifactData = [];
  let currentState = "USA";
  // Previous layer and selected state, to tell when a new state was clicked
  // while "Usage Percentage" was already on (see the scroll at the end of
  // renderInterfaceState).
  let lastLayer = null;
  let lastSelected = null;
  const container = document.getElementById("treemap-view");

  try {
    if (!app) throw new Error("The shared application state did not load.");

    Object.values(app.views).forEach((view) => view.init?.());
    app.subscribe(renderInterfaceState);
    bindLayerControls();
    renderInterfaceState(app.getState());

    if (status) status.hidden = true;
  } catch (error) {
    console.error(error);
    if (status) {
      status.hidden = false;
      status.textContent = "Dashboard could not start";
      status.classList.add("app-error");
    }
  }
initVisualization();

  function updateTreemap(newState = "USA") {
    currentState = newState || "USA";

    const heading = document.getElementById("treemap-section-heading");
    if (heading) {
      const displayName = currentState === "USA" ? "the USA" : currentState;
      heading.textContent = `What topics were Claude chats about in ${displayName}?`;
    }

    if (!container || !window.Treemap || !artifactData.length) return;

    const chart = window.Treemap(artifactData, {
      selectedState: currentState,
      state: d => d.state,
      label: d => d.artifact,
      value: d => +d.value,
      width: 1154,
      height: 700
    });

    container.replaceChildren(chart);
  }

  window.updateTreemap = updateTreemap;

  async function initVisualization() {
    try {
      artifactData = await d3.csv("data/processed/Anthropic-State-Artifacts.csv");

      // On load, honour any state already parsed from the search box.
      const initialAbbr = stateFromQuery(app.getState().searchQuery);
      updateTreemap(initialAbbr || "USA");
    } catch (csvError) {
      console.error("Could not load Anthropic-State-Artifacts.csv:", csvError);
    }
  }

  function bindLayerControls() {
    document.querySelectorAll("[data-layer]").forEach((button) => {
      button.addEventListener("click", () => {
        const selectedLayer = app.getState().layer === button.dataset.layer
          ? null
          : button.dataset.layer;

        document.querySelectorAll("[data-layer]").forEach((candidate) => {
          const isSelected = candidate.dataset.layer === selectedLayer;
          candidate.classList.toggle("is-active", isSelected);
          candidate.setAttribute("aria-pressed", String(isSelected));
        });

        app.setState({ layer: selectedLayer });
      });
    });
  }

  // Extracts a full US state name from a "City, State Name" query string.
  // Returns null if the query is blank or no state portion is found.
  function stateFromQuery(query) {
    if (!query) return null;
    const commaIdx = query.lastIndexOf(",");
    if (commaIdx === -1) return null;
    const stateName = query.slice(commaIdx + 1).trim();
    return stateName.length ? stateName : null;
  }

  function renderInterfaceState(state) {
    const layerNames = {
      electricity: "Electricity use per person",
      population: "Population density",
      poverty: "Poverty rate",
      usage: "Usage Percentage"
    };
    const colorLegend = document.querySelector("#color-legend");
    const mapSummary = document.querySelector("#map-summary");
    const usageMapNote = document.querySelector("#usage-map-note");
    if (usageMapNote) usageMapNote.hidden = state.layer !== "usage";
    const treeMapHint = document.querySelector("#tree-map-hint");
    if (treeMapHint) treeMapHint.hidden = state.layer !== "usage";

    const treemapSection = document.querySelector("#treemap-section");

    // Show the treemap only when "Usage Percentage" is active AND a state is selected.
    const hasSelection = state.selectedStates && state.selectedStates.length > 0;
    if (treemapSection) treemapSection.hidden = !(state.layer === "usage" && hasSelection);

    // Drive the treemap from the selected state; fall back to city-search, then USA.
    if (artifactData.length) {
      const selectedState = state.selectedStates?.[0] || null;
      const searchState = stateFromQuery(state.searchQuery);
      const targetState = selectedState || searchState || "USA";
      if (targetState !== currentState) {
        updateTreemap(targetState);
      }
    }

    colorLegend.hidden = !state.layer;
    // Layers drawn by js/map-choropleth.js write their own, more detailed label.
    if (!window.Team6Map?.choroplethLayers?.[state.layer]) {
      document.querySelector("#color-legend-label").textContent = state.layer
        ? layerNames[state.layer]
        : "";
    }

    mapSummary.textContent = state.layer
      ? `${layerNames[state.layer]} state colors with data-center capacity circles.`
      : "Neutral state view with data-center capacity circles.";

    // Clicking a state in "Usage Percentage" reveals its topic treemap below
    // the map; scroll down to it so the user sees it. Only for a newly
    // selected state while the layer was already on (not when switching
    // layers, deselecting, Reset, or moving the year slider).
    const selected = state.selectedStates?.[0] || null;
    const clickedNewState = state.layer === "usage" && lastLayer === "usage"
      && selected && selected !== lastSelected;
    lastLayer = state.layer;
    lastSelected = selected;
    if (clickedNewState && treemapSection && !treemapSection.hidden) {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      // Wait a frame so the just-unhidden section has its size before scrolling.
      requestAnimationFrame(() =>
        treemapSection.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" })
      );
    }
  }
})();

