import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

function renderStatus({ age, error = false, loading = false, outputs = {}, component = "RaspberryStatusIndicator" } = {}) {
  const now = 1_000_000;
  const status = age === undefined ? null : {
    heatPump: false,
    pumpHeatPump: false,
    pumpSystem: false,
    auxHeater: false,
    lastSeenAt: new Date(now - age).toISOString(),
    ...outputs,
  };
  const filename = path.resolve("src", "app", "raspberry-status.tsx");
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (id === "react") return { ...nativeRequire(id), useContext: () => ({ status, loading, error, now }) };
    if (id === "@/app/collapsible-section") return { CollapsibleSection: ({ children }) => createElement("section", null, children) };
    return nativeRequire(id);
  };
  mod._compile(source, filename);
  return renderToStaticMarkup(createElement(mod.exports[component]));
}

test("shows seconds and changes to red only after five minutes", () => {
  const fresh = renderStatus({ age: 61_000 });
  assert.match(fresh, /text-ok/);
  assert.match(fresh, />61 s</);

  const boundary = renderStatus({ age: 300_000 });
  assert.match(boundary, /text-ok/);
  assert.match(boundary, />300 s</);

  const expired = renderStatus({ age: 300_001 });
  assert.match(expired, /text-danger/);
  assert.match(expired, /&gt;5m/);
});

test("indicates missing data and fetch errors without reporting success", () => {
  assert.match(renderStatus(), /text-danger/);
  assert.match(renderStatus(), />--</);
  const failed = renderStatus({ age: 5_000, error: true });
  assert.match(failed, /text-danger/);
  assert.match(failed, />5 s</);
  assert.match(failed, /chyba načítání/);
  assert.match(renderStatus({ age: -61_000 }), />--</);
});

test("shows on and off badges for the received outputs, but none without data", () => {
  const html = renderStatus({
    component: "RaspberryOutputs",
    age: 0,
    outputs: { heatPump: true, pumpSystem: true },
  });
  assert.equal((html.match(/border-ok bg-ok\/10 text-ok/g) ?? []).length, 2);
  assert.equal((html.match(/border-danger bg-danger\/10 text-danger/g) ?? []).length, 2);
  assert.equal((html.match(/>ON</g) ?? []).length, 2);
  assert.equal((html.match(/>OFF</g) ?? []).length, 2);
  assert.equal((html.match(/: zapnuto"/g) ?? []).length, 4);
  assert.equal((html.match(/: vypnuto"/g) ?? []).length, 4);
  const empty = renderStatus({ component: "RaspberryOutputs" });
  assert.doesNotMatch(empty, />ON<|>OFF</);
  assert.match(empty, /Zatím nebyla přijata žádná data/);
});
