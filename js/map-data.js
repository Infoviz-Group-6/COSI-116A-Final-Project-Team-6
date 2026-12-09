(() => {
  "use strict";

  const map = window.Team6Map = window.Team6Map || {};

  map.loadData = () => Promise.all([
    d3.json("data/raw/us-states.topojson"),
    d3.csv("data/processed/epoch-us-locations-expanded.csv"),
    d3.csv("data/raw/epoch-data-center-timelines.csv"),
    d3.csv("data/processed/epoch-us-still-unmatched.csv")
  ]);

  map.normalizeName = name => String(name ?? "").trim().toLowerCase();

  map.parsePower = value => {
    const text = String(value ?? "").trim();
    if (!text) return null;

    const number = Number(text);
    return Number.isFinite(number) && number >= 0 ? number : null;
  };

  map.prepareCenters = (rawCenters, projection) => rawCenters
    .map(d => {
      const latitude = Number(d.latitude);
      const longitude = Number(d.longitude);

      return {
        name: d.name,
        owner: String(d.owner ?? "")
          .replace(/\s*#(?:confident|likely|uncertain)\b/gi, "")
          .trim(),
        address: d.address,
        latitude,
        longitude,
        position: projection([longitude, latitude])
      };
    })
    .filter(d => d.position !== null);

  map.prepareTimelines = rawTimelines => {
    const records = rawTimelines
      .filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d["Date"]))
      .map(d => ({
        name: map.normalizeName(d["Data center"]),
        date: d["Date"],
        power: map.parsePower(d["IT power (MW)"]),
        status: d["Construction status"] || ""
      }));

    const timelines = d3.group(records, d => d.name);
    for (const recordsForCenter of timelines.values()) {
      recordsForCenter.sort((a, b) => a.date.localeCompare(b.date));
    }
    return timelines;
  };

  map.circleRadius = power => {
    if (power === 0) return 5;
    if (power < 200) return 6;
    if (power <= 800) return 13;
    return 22;
  };

  // Formats a number for a tooltip, but never lets a positive value round
  // down to a bare "0": it shows "less than" the smallest step the format
  // can display instead. 0.03 with ".1f" -> "<0.1"; 0.4 with ",.0f" -> "<1".
  // True zeros (and normal values) are formatted as usual.
  map.formatSmall = (value, format) => {
    const text = format(value);
    if (!(value > 0) || /[1-9]/.test(text)) return text;
    const decimals = (text.split(".")[1] || "").replace(/\D/g, "").length;
    return `<${format(10 ** -decimals)}`;
  };

  // Text for a data center's IT power. Epoch records exactly 0 MW before any
  // building is running, so say that instead of showing a bare 0.
  // `separator` goes between "0 MW" and the note: "\n" in the tooltip puts
  // the note on its own line; the default space suits the aria-label.
  map.powerText = (power, separator = " ") => power === 0
    ? `0 MW${separator}(not yet operating)`
    : `${map.formatSmall(power, v => v.toLocaleString())} MW`;

  // Fill color for the same power bins, light to dark in one hue, so size
  // and color both show the bin. Zero-power facilities stay hollow (white).
  // Colors are --facility-0…3 in styles/palette.css, which the capacity
  // legend (map-layout.css / map.css) also uses, so the two always match.
  map.circleColor = power => {
    const theme = window.Team6Theme;
    if (power === 0) return theme.color("--facility-0");
    if (power < 200) return theme.color("--facility-1");
    if (power <= 800) return theme.color("--facility-2");
    return theme.color("--facility-3");
  };
})();
