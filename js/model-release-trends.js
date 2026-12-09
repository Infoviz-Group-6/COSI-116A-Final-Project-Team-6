(() => {
  "use strict";

  const timeline = window.Team6Timeline = window.Team6Timeline || {};

  timeline.createTrendRenderer = context => {
    const {
      selectedDevelopers,
      selectedReleaseKeys,
      modelReleases,
      facilityCapacityByYear,
      facilityOwners,
      facilityUsersBySite,
      developerColor,
      companyKey,
      companyLabel,
      companyColor,
      fiveYearTicks,
      styleAxis,
      trendChartUpdaters,
      registerSelectionBrush,
      activateSelectionBrush,
      setSelectedReleasePoints,
      releasesForTrendPoints,
      toggleReleaseGroup,
      releasesForCompanyYear,
      releasePointKey,
      paddedBrushBounds,
      removeChartSelectionState
    } = context;
    const d3 = window.d3;
    const { drawTrendChart } = timeline.createTrendChartRenderer(context);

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
        color: window.Team6Theme.color("--trend-all-facilities"),
        style: "reference",
        values: totalCapacityValuesFor(years)
      }];
      if (selectedCompanyKeys.length > 1) {
        const selectedValues = selectedTotalCapacityValuesFor(selectedCompanyKeys, years);
        references.unshift({
          name: "Selected facilities total",
          color: window.Team6Theme.color("--trend-selected-total"),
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
  
    return renderRelatedTrends;
  };
})();
