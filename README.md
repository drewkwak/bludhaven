# bludhaven

An operations workspace for New York City's public data. Ask a question about a place, a building
or a dataset; the map is the stage, and a dossier pulls everything known about a place into one view.

Rent comes first: median gross rent by census tract from 2000 to 2020–24, inflation-adjusted, with
every margin of error and boundary change shown rather than hidden.

## Run it locally

```bash
bun install
bun pipeline all      # builds .data/ from ../rent-map and NYC Open Data
bun run dev           # http://localhost:5180
```

The pipeline needs `tippecanoe` and `duckdb` on your PATH (`brew install tippecanoe duckdb`).
No accounts are needed to run locally. See `docs/self-hosting.md` to deploy your own copy.

## Licence

Code: MIT. Data keeps its sources' terms; see `docs/data-sources.md`.
