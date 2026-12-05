import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import { createServer } from "node:http";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import ts from "typescript";
import { InfluxDB } from "@influxdata/influxdb-client";
import { heatingSensorNames } from "./heating-temperatures.ts";

function loadInflux() {
  const filename = path.resolve("src", "lib", "influx.ts");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (id === "server-only") return {};
    if (id === "@/lib/heating-temperatures") return { heatingSensorNames };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return mod.exports;
}

function queryApi(rows) {
  return {
    async *iterateRows() {
      for (const row of rows) {
        yield { values: [], tableMeta: { toObject: () => row } };
      }
    },
  };
}

test("maps the last readings by field, tag or measurement and preserves missing values", async () => {
  const { getHeatingTemperatures } = loadInflux();
  const time = "2026-12-05T12:00:00Z";
  const readings = await getHeatingTemperatures(queryApi([
    { _measurement: "Heating", _field: "TempAcuUpper", _value: 42.5, _time: time },
    { _measurement: "Heating", _field: "value", sensor: "TempAcuBottom", _value: 0, _time: time },
    { _measurement: "Other", _field: "unrelated", _value: 99, _time: time },
  ]), "Heating");
  assert.deepEqual(readings, [
    { name: "TempAcuUpper", temperature: 42.5, measuredAt: time },
    { name: "TempAcuBottom", temperature: 0, measuredAt: time },
    { name: "TempSystemDirect", temperature: null, measuredAt: null },
  ]);
  const byMeasurement = await getHeatingTemperatures(queryApi([
    { _measurement: "TempSystemDirect", _field: "value", _value: 35, _time: time },
  ]), "Heating");
  assert.equal(byMeasurement[2].temperature, 35);
});

test("rejects ambiguous or invalid readings", async () => {
  const { getHeatingTemperatures } = loadInflux();
  const row = { _measurement: "Heating", _field: "TempAcuUpper", _value: 42, _time: "2026-12-05T12:00:00Z" };
  await assert.rejects(getHeatingTemperatures(queryApi([row, row]), "Heating"), /ambiguous/);
  await assert.rejects(getHeatingTemperatures(queryApi([{ ...row, _value: "42" }]), "Heating"), /invalid/);
  await assert.rejects(getHeatingTemperatures(queryApi([{ ...row, _time: "invalid" }]), "Heating"), /invalid/);
  await assert.rejects(getHeatingTemperatures(queryApi([{ ...row, _field: "other" }]), "Heating"), /no matching/);
});

test("escapes the bucket name in the Flux query", async () => {
  const { getHeatingTemperatures } = loadInflux();
  const api = { async *iterateRows(query) { assert.match(String(query), /from\(bucket: "x\\\"y"\)/); } };
  await getHeatingTemperatures(api, 'x"y');
});

test("reads annotated CSV using the InfluxDB client", async () => {
  const { getHeatingTemperatures } = loadInflux();
  const csv = [
    "#datatype,string,long,dateTime:RFC3339,double,string,string,string",
    "#group,false,false,false,false,true,true,true",
    "#default,_result,,,,,,",
    ",result,table,_time,_value,_field,_measurement,sensor",
    ",,0,2026-12-05T12:00:00Z,42.5,value,Heating,TempAcuUpper",
    ",,1,2026-12-05T12:01:00Z,0,value,Heating,TempAcuBottom",
    ",,2,2026-12-05T12:02:00Z,32.1,value,Heating,TempSystemDirect",
    "",
  ].join("\r\n");
  const server = createServer((request, response) => {
    if (!request.url?.startsWith("/api/v2/query?") || request.headers.authorization !== "Token test-token") {
      response.writeHead(400).end();
      return;
    }
    response.writeHead(200, { "content-type": "text/csv" }).end(csv);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const client = new InfluxDB({ url: `http://127.0.0.1:${address.port}`, token: "test-token" });
    const readings = await getHeatingTemperatures(client.getQueryApi("test-org"), "Heating");
    assert.deepEqual(readings.map((reading) => reading.temperature), [42.5, 0, 32.1]);
    assert.equal(readings[0].measuredAt, "2026-12-05T12:00:00Z");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test("propagates query failures", async () => {
  const { getHeatingTemperatures } = loadInflux();
  const api = { async *iterateRows() { throw new Error("query failed"); } };
  await assert.rejects(getHeatingTemperatures(api, "Heating"), /query failed/);
});
