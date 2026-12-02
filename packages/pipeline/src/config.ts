// C9: every deployment-specific value is an environment variable (see .env.example).
// Nothing here names an account, bucket, database or domain.
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../../..");
const env = (k: string, d?: string) => process.env[k] ?? d;

export const config = {
  root,
  /** Local working area: raw pulls, warehouse, and the local stand-in for the R2 bucket. */
  dataDir: resolve(root, env("DATA_DIR", ".data")!),
  /** Where the rent-map lab lives (A6: rent history is imported, not re-downloaded). */
  rentMapDir: resolve(root, env("RENT_MAP_DIR", "../rent-map")!),
  socrata: {
    domain: env("SOCRATA_DOMAIN", "https://data.cityofnewyork.us")!,
    /** New York State's portal (OCM cannabis licenses, MTA ridership). */
    nysDomain: env("SOCRATA_NYS_DOMAIN", "https://data.ny.gov")!,
    /** The state health department's portal (tier 2 health datasets). */
    nysHealthDomain: env("SOCRATA_NYS_HEALTH_DOMAIN", "https://health.data.ny.gov")!,
    /** The CDC's portal (PLACES health estimates by tract). */
    cdcDomain: env("SOCRATA_CDC_DOMAIN", "https://data.cdc.gov")!,
    appToken: env("SOCRATA_APP_TOKEN") || undefined,
  },
  fema: {
    /** FEMA's National Flood Hazard Layer, flood hazard zones (ArcGIS feature layer). */
    nfhlZones: env("FEMA_NFHL_ZONES", "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28")!,
  },
  foodHelp: {
    /** Food Help NYC, HRA's map of food pantries and soup kitchens (ArcGIS feature layer). */
    layer: env(
      "FOOD_HELP_LAYER",
      "https://services6.arcgis.com/yG5s3afENB5iO9fj/arcgis/rest/services/Food_Help_Programs_PROD_view/FeatureServer/0",
    )!,
  },
  coolOptions: {
    /** NYC Emergency Management's Cool Options finder: cooling centers, pools and spray showers (ArcGIS feature layer). */
    layer: env(
      "COOL_OPTIONS_LAYER",
      "https://services6.arcgis.com/yG5s3afENB5iO9fj/arcgis/rest/services/Cool_Options/FeatureServer/0",
    )!,
  },
  transit: {
    /** The MTA's subway schedule (GTFS static), refreshed by the MTA as service changes. */
    gtfsSubway: env("GTFS_SUBWAY", "https://rrgtfsfeeds.s3.amazonaws.com/gtfs_subway.zip")!,
  },
  osm: {
    /** OpenStreetMap Overpass API endpoints, comma-separated, tried in turn (read-only queries; ODbL
     * data, attribution required). The main instance is sometimes unreachable for hours, so a public
     * mirror serves the same data. */
    overpass: env("OVERPASS_API", "https://overpass-api.de/api/interpreter,https://overpass.private.coffee/api/interpreter")!
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean),
  },
  ehdp: {
    /** The Health Department's Environment and Health Data Portal data repository (raw files). */
    base: env("EHDP_DATA", "https://raw.githubusercontent.com/nychealth/EHDP-data/production")!,
  },
  census: {
    /** The Census Bureau's ACS summary files (keyless downloads). */
    summaryFiles: env("CENSUS_SUMMARY_FILES", "https://www2.census.gov/programs-surveys/acs/summary_file")!,
    /** ACS Public Use Microdata Sample files, by year (keyless downloads). */
    pums: env("CENSUS_PUMS", "https://www2.census.gov/programs-surveys/acs/data/pums")!,
    /** Census geography relationship files (tract to PUMA). */
    relationships: env("CENSUS_RELATIONSHIPS", "https://www2.census.gov/geo/docs/maps-data/data")!,
    /** The Census Data API (keyless at this volume), for older ACS vintages. */
    api: env("CENSUS_API", "https://api.census.gov/data")!,
    /** The Data API now refuses keyless calls (a redirect to missing_key.html); a free key from api.census.gov/data/key_signup.html. */
    apiKey: env("CENSUS_API_KEY"),
    /** LEHD's LODES files (keyless): jobs by census block, for jobs beside residents (ADR 0032). */
    lodes: env("CENSUS_LODES", "https://lehd.ces.census.gov/data/lodes/LODES8")!,
  },
  /** Set all three to publish to R2 instead of the local folder. */
  r2:
    process.env.R2_ENDPOINT && process.env.R2_ACCESS_KEY_ID && process.env.R2_SECRET_ACCESS_KEY && process.env.R2_BUCKET
      ? {
          endpoint: process.env.R2_ENDPOINT,
          accessKeyId: process.env.R2_ACCESS_KEY_ID,
          secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
          bucket: process.env.R2_BUCKET,
        }
      : undefined,
};

export const paths = {
  raw: (...p: string[]) => resolve(config.dataDir, "raw", ...p),
  warehouse: (...p: string[]) => resolve(config.dataDir, "warehouse", ...p),
  work: (...p: string[]) => resolve(config.dataDir, "work", ...p),
  /** The local bucket. pub/ inside it is what the browser reads. */
  bucket: (...p: string[]) => resolve(config.dataDir, "bucket", ...p),
};
