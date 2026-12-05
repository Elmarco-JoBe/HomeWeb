import "server-only";

import { flux, InfluxDB, type QueryApi } from "@influxdata/influxdb-client";
import { heatingSensorNames, type HeatingTemperature } from "@/lib/heating-temperatures";

export class InfluxDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InfluxDataError";
  }
}

export function influxConfig() {
  const url = process.env.INFLUX_URL;
  const org = process.env.INFLUX_ORG;
  const bucket = process.env.INFLUX_BUCKET;
  const token = process.env.INFLUX_TOKEN;
  if (!url || !org || !bucket || !token) {
    throw new Error("InfluxDB is not configured");
  }
  const parsedUrl = new URL(url);
  if (
    parsedUrl.protocol !== "https:" || parsedUrl.username || parsedUrl.password ||
    (parsedUrl.pathname !== "/" && parsedUrl.pathname !== "") || parsedUrl.search || parsedUrl.hash
  ) {
    throw new Error("Invalid InfluxDB URL");
  }
  return { url, org, bucket, token };
}

export async function getHeatingTemperatures(
  queryApi: Pick<QueryApi, "iterateRows">,
  bucket: string,
): Promise<HeatingTemperature[]> {
  const query = flux`from(bucket: ${bucket})
    |> range(start: -7d)
    |> filter(fn: (r) => r._measurement == "Heating" or r._measurement == "TempAcuUpper" or r._measurement == "TempAcuBottom" or r._measurement == "TempSystemDirect")
    |> last()`;
  const readings = new Map<HeatingTemperature["name"], HeatingTemperature>();
  let hasRows = false;

  for await (const { values, tableMeta } of queryApi.iterateRows(query)) {
    hasRows = true;
    const row: Record<string, unknown> = tableMeta.toObject(values);
    const matches = heatingSensorNames.filter((name) =>
      row._measurement === name || row._field === name ||
      Object.entries(row).some(([key, value]) =>
        !key.startsWith("_") && key !== "result" && key !== "table" && value === name,
      ),
    );
    if (matches.length === 0) continue;
    if (matches.length !== 1 || readings.has(matches[0])) {
      throw new InfluxDataError("InfluxDB: ambiguous heating sensor");
    }
    if (
      typeof row._value !== "number" || !Number.isFinite(row._value) ||
      typeof row._time !== "string" || !Number.isFinite(Date.parse(row._time))
    ) {
      throw new InfluxDataError("InfluxDB: invalid heating reading");
    }
    readings.set(matches[0], {
      name: matches[0],
      temperature: row._value,
      measuredAt: row._time,
    });
  }

  if (hasRows && readings.size === 0) {
    throw new InfluxDataError("InfluxDB: no matching heating sensors");
  }

  return heatingSensorNames.map((name) =>
    readings.get(name) ?? { name, temperature: null, measuredAt: null },
  );
}

export async function loadHeatingTemperatures(config: ReturnType<typeof influxConfig>) {
  const client = new InfluxDB({ url: config.url, token: config.token, timeout: 10_000 });
  return getHeatingTemperatures(client.getQueryApi(config.org), config.bucket);
}
