(() => {
  "use strict";

  const timeline = window.Team6Timeline = window.Team6Timeline || {};
  const { normalizeSite, isUSOrganization, confidenceLabel, companyKey, releaseLaneName, groupFacilityUsers } = timeline.utils;
  const d3 = window.d3;

  timeline.loadModelReleaseData = async () => {
    const [rows, facilityRows, centerRows, userRows, usCenterRows] = await Promise.all([
      d3.csv("data/raw/epoch-notable-models.csv"),
      d3.csv("data/raw/epoch-data-center-timelines.csv"),
      d3.csv("data/raw/epoch-data-centers.csv"),
      d3.csv("data/raw/epoch-data-center-chip-quantities.csv"),
      d3.csv("data/processed/epoch-us-locations-expanded.csv")
    ]);

    const modelReleases = rows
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

    if (!modelReleases.length) {
      throw new Error("No dated model-release records were found.");
    }

    const usSiteKeys = new Set(usCenterRows.map(row => normalizeSite(row.name)));
    const facilityOwners = new Map(centerRows
      .filter(row => usSiteKeys.has(normalizeSite(row.Name)))
      .map(row => [normalizeSite(row.Name), {
        key: companyKey(row.Owner),
        confidence: confidenceLabel(row.Owner)
      }]));
    const facilityUsersBySite = groupFacilityUsers(userRows, usSiteKeys);
    const facilityCapacityByYear = summarizeFacilityCapacity(
      facilityRows,
      usSiteKeys,
      facilityOwners,
      facilityUsersBySite
    );

    return { modelReleases, facilityOwners, facilityUsersBySite, facilityCapacityByYear };
  };

  function summarizeFacilityCapacity(rows, allowedSites, facilityOwners, facilityUsersBySite) {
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
})();
