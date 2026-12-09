# Data

The data is split into two folders:

- **`raw/`** holds source files exactly as we downloaded them. Don't edit these by hand.
- **`processed/`** holds files we built from the raw data, either with the scripts in `scripts/` or by hand. To change one, rerun its script instead of editing the file.

Run every script from the repository root, for example `python scripts/build_population_density.py`.

## raw/

| File | Source |
|---|---|
| `epoch-data-centers.csv` | Epoch AI, AI data centers |
| `epoch-data-center-timelines.csv` | Epoch AI, data-center timeline records |
| `epoch-data-center-chip-quantities.csv` | Epoch AI, chip estimates with facility owner/user links and confidence labels; used only to connect developer names to sites, while plotted capacity still comes from the timeline's IT-power estimates |
| `epoch-notable-models.csv` | Epoch AI, notable AI models |
| `Anthropic-Data-Filtered-US.csv` | Anthropic Claude usage data (U.S. rows only) |
| `sc-est2025-alldata6.csv` | Census Vintage 2025 population estimates. This file is too large for Git, so it's gitignored. Download it yourself to rerun the population script. |
| `2024_Gaz_state_national.txt` | Census 2024 Gazetteer (land area) |
| `census-saipe-est23all.txt`, `census-saipe-est24all.txt` | Census SAIPE poverty estimates |
| `eia-epa-table-2-08-2024.xlsx`, `eia-epa-table-2-08-2025.xlsx` | EIA Electric Power Annual, Table 2.8 |
| `eia-epm-table-5-04-b-ytd.xlsx` | EIA Electric Power Monthly, Table 5.4.B |
| `us-states.topojson` | U.S. state boundaries for the base map |

## processed/

| File | Built by |
|---|---|
| `state-population-density.csv` | `scripts/build_population_density.py` |
| `state-electricity-per-capita.csv` | `scripts/build_electricity_per_capita.py` (needs `state-population-density.csv` first) |
| `state-poverty-rate.csv` | `scripts/build_poverty_rate.py` (needs `state-population-density.csv` first) |
| `epoch-us-geocoded.csv`, `epoch-us-unmatched.csv` | `scripts/geocode_epoch.py` |
| `epoch-us-locations-expanded.csv`, `epoch-us-still-unmatched.csv` | `scripts/merge_epoch_locations.py` (also needs `raw/research/nrg-data-centers.geojson`, which isn't in the repo) |
| `Anthropic-State-Artifacts.csv`, `Anthropic-Usage-pct-aggregated.csv` | `scripts/build_anthropic_usage.py` (from `raw/Anthropic-Data-Filtered-US.csv`) |

*Do not commit personally identifying or confidential data!*
If you do, it is a pain to remove later and it may already have been crawled by other sources. [Here is how to remove it](https://help.github.com/en/github/authenticating-to-github/removing-sensitive-data-from-a-repository).
