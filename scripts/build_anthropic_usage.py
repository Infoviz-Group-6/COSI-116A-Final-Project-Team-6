"""Build the two Claude usage files in data/processed/ from the Anthropic data.

Input (in data/raw/):
  Anthropic-Data-Filtered-US.csv  Anthropic Economic Index release, U.S. rows only,
                                  April and May 2026. Long format, one metric per row:
                                  date_start,date_end,geo_id,geo_level,category_name,
                                  hierarchy_level,metric_id,value,node_name,node_external_id

Only the state-level summary rows are used: category_name == "overall" and
geo_level == "subregion" (geo_id is "US-" + the state's postal code).

Outputs (in data/processed/):
  Anthropic-Usage-pct-aggregated.csv  geo_id,value
      Each state's share of all U.S. Claude usage (metric usage_pct), summed over
      the two months. The map divides by 2 to show the monthly average
      (js/map-choropleth.js). Puerto Rico is left out: it has no shape on the map.

  Anthropic-State-Artifacts.csv  state,artifact,value
      What Claude conversations produced, per state: each artifact_<type>_pct
      metric becomes one row per month, with the type written as a title
      ("artifact_code_fix_or_debug_pct" -> "Code Fix Or Debug"). The "none"
      type (no artifact) is skipped. The treemap (js/treemap.js) adds up the
      rows for a state and turns them into percentages.

Run from the repository root:  python scripts/build_anthropic_usage.py
"""

import csv
import re
from pathlib import Path

RAW = Path("data/raw")              # downloaded source files
PROCESSED = Path("data/processed")  # files built by these scripts
SOURCE = RAW / "Anthropic-Data-Filtered-US.csv"
USAGE_OUTPUT = PROCESSED / "Anthropic-Usage-pct-aggregated.csv"
ARTIFACT_OUTPUT = PROCESSED / "Anthropic-State-Artifacts.csv"

STATE_NAMES = {
    "AL": "Alabama", "AK": "Alaska", "AZ": "Arizona", "AR": "Arkansas",
    "CA": "California", "CO": "Colorado", "CT": "Connecticut", "DE": "Delaware",
    "DC": "District of Columbia", "FL": "Florida", "GA": "Georgia", "HI": "Hawaii",
    "ID": "Idaho", "IL": "Illinois", "IN": "Indiana", "IA": "Iowa", "KS": "Kansas",
    "KY": "Kentucky", "LA": "Louisiana", "ME": "Maine", "MD": "Maryland",
    "MA": "Massachusetts", "MI": "Michigan", "MN": "Minnesota", "MS": "Mississippi",
    "MO": "Missouri", "MT": "Montana", "NE": "Nebraska", "NV": "Nevada",
    "NH": "New Hampshire", "NJ": "New Jersey", "NM": "New Mexico", "NY": "New York",
    "NC": "North Carolina", "ND": "North Dakota", "OH": "Ohio", "OK": "Oklahoma",
    "OR": "Oregon", "PA": "Pennsylvania", "PR": "Puerto Rico", "RI": "Rhode Island",
    "SC": "South Carolina", "SD": "South Dakota", "TN": "Tennessee", "TX": "Texas",
    "UT": "Utah", "VT": "Vermont", "VA": "Virginia", "WA": "Washington",
    "WV": "West Virginia", "WI": "Wisconsin", "WY": "Wyoming",
}

ARTIFACT_METRIC = re.compile(r"artifact_(.+)_pct")
NOT_ON_MAP = {"US-PR"}  # no state shape on the map, so no usage value for it


def read_state_rows():
    """The state-level summary rows of the Anthropic file, in file order."""
    with SOURCE.open(encoding="utf-8-sig", newline="") as f:
        return [
            row for row in csv.DictReader(f)
            if row["category_name"] == "overall" and row["geo_level"] == "subregion"
        ]


def build_usage(rows):
    """geo_id -> usage_pct summed over the months, for states on the map."""
    totals = {}
    for row in rows:
        if row["metric_id"] == "usage_pct" and row["geo_id"] not in NOT_ON_MAP:
            totals[row["geo_id"]] = totals.get(row["geo_id"], 0.0) + float(row["value"])
    return sorted(totals.items())


def artifact_label(metric_id):
    """'artifact_code_fix_or_debug_pct' -> 'Code Fix Or Debug' (None for other metrics)."""
    match = ARTIFACT_METRIC.fullmatch(metric_id)
    if not match or match.group(1) == "none":  # "none" means no artifact was made
        return None
    return match.group(1).replace("_", " ").title()


def build_artifacts(rows):
    """(state name, artifact label, value) per state, artifact type and month."""
    artifacts = []
    for row in rows:
        label = artifact_label(row["metric_id"])
        if label:
            state = STATE_NAMES[row["geo_id"].removeprefix("US-")]
            artifacts.append((state, label, row["value"]))
    return artifacts


def write_csv(path, header, rows):
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(header)
        writer.writerows(rows)


def main():
    rows = read_state_rows()
    usage = build_usage(rows)
    artifacts = build_artifacts(rows)
    write_csv(USAGE_OUTPUT, ["geo_id", "value"], [(geo, repr(total)) for geo, total in usage])
    write_csv(ARTIFACT_OUTPUT, ["state", "artifact", "value"], artifacts)
    print(f"Wrote {len(usage)} states to {USAGE_OUTPUT}")
    print(f"Wrote {len(artifacts)} rows to {ARTIFACT_OUTPUT}")


if __name__ == "__main__":
    main()
