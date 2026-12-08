import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

function compile(filename, overrides = {}) {
  const source = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => id in overrides ? overrides[id] : nativeRequire(id);
  mod._compile(source, filename);
  return mod.exports;
}

function renderSummary(filename, component, states, context) {
  let index = 0;
  const deps = {
    react: {
      ...React,
      useState: () => [states[index++], () => {}],
      useEffect: () => {},
      useContext: () => context,
    },
    "@/app/collapsible-section": {
      CollapsibleSection: ({ title, summary }) => createElement("section", { "aria-label": title }, summary),
    },
    "@/lib/room-names": compile(path.resolve("src", "lib", "room-names.ts")),
    "@/lib/heating-temperatures": compile(path.resolve("src", "lib", "heating-temperatures.ts")),
    "@/app/carousel": {},
    "@/app/chart-icon": {},
    "@/app/room-history": {},
    "@/app/room-setpoint-dialog": {},
    "@/app/heating-history": {},
  };
  const compiled = compile(path.resolve("src", "app", filename), deps);
  return renderToStaticMarkup(createElement(compiled[component]));
}

test("collapsed summaries show the requested sensors in order, including missing values", () => {
  const rooms = [
    { name: "Adam's room", temperature: 19.5, setpoint: 20 },
    { name: "Living room", temperature: 21, setpoint: 20 },
    { name: "Mary’s room", temperature: 20.5, setpoint: 20 },
  ];
  assert.match(renderSummary("room-temperatures.tsx", "RoomTemperatures", [rooms, null]), /21 °C \| 20,5 °C \| 19,5 °C/);
  assert.match(renderSummary("room-temperatures.tsx", "RoomTemperatures", [[], null]), /-- °C \| -- °C \| -- °C/);

  const readings = [
    { name: "TempAcuBottom", temperature: 38, measuredAt: "2026-12-08T07:00:00Z" },
    { name: "TempAcuUpper", temperature: 45, measuredAt: "2026-12-08T07:00:00Z" },
  ];
  assert.match(renderSummary("heating-temperatures.tsx", "HeatingTemperatures", [readings, null]), /45 °C \| 38 °C/);
  assert.match(renderSummary("weather.tsx", "WeatherSection", [{
    location: "Liberec", temperature: -4, humidity: 38, windSpeed: 2, observedAt: "2026-12-08T07:00:00Z",
  }, null]), /-4 °C \| 38 %/);
});

test("collapsed output badges follow the requested order and distinguish missing data", () => {
  const status = { heatPump: true, pumpHeatPump: false, pumpSystem: true, auxHeater: false };
  const html = renderSummary("raspberry-status.tsx", "RaspberryOutputs", [], { status, loading: false, error: false });
  assert.match(html, /Tepelné čerpadlo: zapnuto.*Čerpadlo tepelného čerpadla: vypnuto.*Systémové čerpadlo: zapnuto.*Přídavné topení: vypnuto/);
  const empty = renderSummary("raspberry-status.tsx", "RaspberryOutputs", [], { status: null, loading: false, error: false });
  assert.equal((empty.match(/: bez dat"/g) ?? []).length, 8);
});

test("sections default to the same full-width collapsed layout", () => {
  const preferences = { rooms: false, heating: false, weather: false, outputs: false };
  const compiled = compile(path.resolve("src", "app", "collapsible-section.tsx"), {
    "@/app/section-preferences": { useSectionPreferences: () => ({ preferences, loading: false, update: () => {} }) },
  });
  for (const section of Object.keys(preferences)) {
    const html = renderToStaticMarkup(createElement(compiled.CollapsibleSection, { title: section, section, summary: "souhrn" }, "obsah"));
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /class="w-full"/);
    assert.match(html, /class="flex w-full/);
    assert.match(html, /souhrn/);
    assert.match(html, /hidden=""/);
  }
});

test("a section still opens and reports an error if its preference cannot be saved", async () => {
  const updates = [];
  const stateChanges = [];
  const compiled = compile(path.resolve("src", "app", "collapsible-section.tsx"), {
    react: {
      ...React,
      useId: () => "test-id",
      useRef: () => ({ current: false }),
      useState: (initial) => [initial, (value) => stateChanges.push(value)],
    },
    "@/app/section-preferences": {
      useSectionPreferences: () => ({
        preferences: { rooms: false },
        loading: false,
        update: (section, expanded) => updates.push({ section, expanded }),
      }),
    },
  });
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const previousError = console.error;
  let request;
  globalThis.window = { setTimeout, clearTimeout };
  globalThis.fetch = async (_url, options) => {
    request = JSON.parse(options.body);
    return { ok: false, status: 500 };
  };
  console.error = () => {};
  try {
    const element = compiled.CollapsibleSection({ title: "Místnosti", section: "rooms", summary: "", children: null });
    element.props.children[0].props.children.props.onClick();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(updates, [{ section: "rooms", expanded: true }]);
    assert.deepEqual(request, { section: "rooms", expanded: true });
    assert.deepEqual(stateChanges, [true, false, true, false]);
  } finally {
    globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
    console.error = previousError;
  }
});
