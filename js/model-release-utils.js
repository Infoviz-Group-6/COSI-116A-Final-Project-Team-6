(() => {
  "use strict";

  const timeline = window.Team6Timeline = window.Team6Timeline || {};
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

  timeline.utils = {
    styleAxis,
    fiveYearTicks,
    groupFacilityUsers,
    normalizeSite,
    isUSOrganization,
    confidenceLabel,
    companyKey,
    releaseLaneName,
    companyLabel
  };
})();