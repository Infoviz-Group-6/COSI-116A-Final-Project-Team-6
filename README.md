# AI Development and Infrastructure

**Team 6 · COSI 116A · Fall 2026**

Charlize Villanueva, Grant Shubin, Kiya Gedamu, and Mashequr Khan

**Project webpage:** The Brandeis hosting address has not been added yet.

**Repository:** [Infoviz-Group-6/COSI-116A-Final-Project-Team-6](https://github.com/Infoviz-Group-6/COSI-116A-Final-Project-Team-6)

## About the project

This dashboard lets visitors explore major U.S. AI data centers alongside state-level context. It maps Epoch AI's listed facilities, sizes the circles by estimated IT power, and lets visitors search for a city, find the closest listed facility, and move through the facility timeline.

The state controls show electricity use per person, population density, poverty, or Anthropic Claude usage. Selecting a state while Claude usage is active opens a treemap of its reported chat topics. The model-release timeline is a separate view that can be expanded below the map.

These datasets describe different things. State electricity sales are not measurements of data-center electricity use, and the map does not establish that data centers caused a change in a state measure. See the notes in the Data Analysis section of the page for the other limits.

## Run the dashboard locally

The site is static HTML, CSS, and JavaScript. D3 and TopoJSON are included in `lib/`; there is no package installation or build step.

1. Clone the repository and open a terminal in its folder.
2. Start a local server:

   ```powershell
   py -m http.server 8000
   ```

   If `py` is unavailable, use `python -m http.server 8000`.

3. Open [http://localhost:8000](http://localhost:8000) in a browser.
4. Stop the server with `Ctrl+C` in the terminal.

## Use the dashboard

- Search for a city and choose a suggestion to zoom the map and identify the nearest listed data center.
- Use the map controls to zoom, inspect tooltips, or select a state.
- Choose a state-context layer to color the map. The data-center circles remain visible.
- Move the year slider to view data-center records through the selected year.
- With **Usage Percentage** selected, click a state to see its Claude topic treemap.
- Expand **Model releases** to see the seven companies with linked U.S. site-capacity estimates. Click individual model points to select or deselect them, or drag a box to select releases across dates and companies. The active selection box remains visible so it can be moved or resized; matching points update across the lanes and both charts. You can also click or brush annual chart points to select matching company-year releases. Selected years stand out while the rest of each trend stays muted for context. The charts summarize data by year; the capacity chart shows a point only when an estimate is available for that year. Click a company label to select all its releases; click outside the charts or use **Clear selections** to reset. The timeline shows the full available range, starting in 2007, and is separate from the data-center year slider.

## Data and supplemental scripts

The dashboard uses files in `data/raw/` and `data/processed/`. The raw files are source data; processed files include the state measures, facility coordinates, and Claude-use tables used by the page. [data/README.md](data/README.md) lists the files, sources, and how each processed file was made.

The scripts in `scripts/` rebuild several processed files. Run them from the repository root with Python 3:

```powershell
py scripts/build_population_density.py
py scripts/build_electricity_per_capita.py
py scripts/build_poverty_rate.py
py scripts/geocode_epoch.py
py scripts/merge_epoch_locations.py
py scripts/build_anthropic_usage.py
```

Build population density before electricity and poverty, since those scripts use its state names and population values. The geocoding script queries the U.S. Census Geocoder. Some source files needed to reproduce every output are not in the repository; `data/README.md` identifies them, including the large Census population file and the GeoJSON used by the location-merge script. The Claude usage tables come from `scripts/build_anthropic_usage.py`, which sums each state's two monthly usage shares and lists its chat-artifact shares by month.

## Repository layout

- `index.html` — project page, interactive dashboard, and writeup
- `style.css`, `styles/` — page and dashboard styles
- `js/` — map, search, timelines, shared state, and chart code
- `data/raw/`, `data/processed/` — source and prepared data
- `scripts/` — data-preparation code
- `lib/` — locally included D3 and TopoJSON libraries
- `references/` — course template and sample visualization
- `images/`, `files/` — image and project-media folders

