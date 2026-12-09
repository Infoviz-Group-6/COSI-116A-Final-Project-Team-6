(() => {
  "use strict";

  const timeline = window.Team6Timeline = window.Team6Timeline || {};

  timeline.createSelectionController = context => {
    const {
      getModelReleases,
      getModelReleaseView,
      linkedReleaseRows,
      renderModelLanes,
      renderRelatedTrends
    } = context;
    const d3 = window.d3;
    const selectedDevelopers = new Set();
    const selectedReleaseKeys = new Set();
    const trendChartUpdaters = new Map();
    const selectionBrushes = new Map();
    let activeSelectionBrush = null;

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
      return getModelReleases().filter(row => row.organization === organization &&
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
      getModelReleases().forEach(row => {
        if (selectedReleaseKeys.has(releasePointKey(row))) selectedDevelopers.add(row.organization);
      });
      d3.select(getModelReleaseView()).selectAll(".model-release-marks circle")
        .classed("release-point-muted", row => selectedReleaseKeys.size > 0 && !selectedReleaseKeys.has(releasePointKey(row)))
        .classed("release-point-selected", row => selectedReleaseKeys.has(releasePointKey(row)))
        .attr("r", row => selectedReleaseKeys.has(releasePointKey(row)) ? 7 : 5)
        .attr("aria-pressed", row => String(selectedReleaseKeys.has(releasePointKey(row))));
      d3.select(getModelReleaseView()).selectAll(".model-lane-bands rect")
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
  
  
    function removeChartSelectionState(containerId) {
      trendChartUpdaters.delete(containerId);
      selectionBrushes.delete(containerId);
      if (activeSelectionBrush === containerId) activeSelectionBrush = null;
    }

    return {
      activateSelectionBrush,
      clearSelectionBrushes,
      clearSelections,
      paddedBrushBounds,
      registerSelectionBrush,
      releasePointKey,
      releasesForCompanyYear,
      releasesForTrendPoints,
      removeChartSelectionState,
      selectedDevelopers,
      selectedReleaseKeys,
      setSelectedReleasePoints,
      toggleReleaseGroup,
      toggleReleasePoint,
      trendChartUpdaters
    };
  };
})();
