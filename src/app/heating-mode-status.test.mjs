import assert from "node:assert/strict";
import fs from "node:fs";
import Module from "node:module";
import path from "node:path";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";

function load(filename, mocks = {}, jsx = false) {
  const mod = new Module(filename);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => id in mocks ? mocks[id] : nativeRequire(id);
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: jsx ? ts.JsxEmit.ReactJSX : undefined },
  }).outputText, filename);
  return mod.exports;
}

function render({ desiredMode = "AUTO", appliedMode = "AUTO", sameCommand = true, age = 1000, loadError = null } = {}) {
  const now = 1_000_000;
  const commandId = "7bf282bc-21a1-44db-a942-6a55226816ac";
  const data = {
    desiredMode, commandId, appliedMode,
    appliedCommandId: sameCommand ? commandId : "02e87fee-987a-4819-91a6-f54729f33365",
    lastSeenAt: new Date(now - age).toISOString(),
  };
  const values = [data, desiredMode, loadError, null, false, 0, now];
  const react = loadReact();
  const modes = load(path.resolve("src", "lib", "heating-mode.ts"));
  const component = load(path.resolve("src", "app", "heating-mode-status.tsx"), {
    react: { ...react, useState: () => [values.shift(), () => {}], useEffect: () => {} },
    "@/lib/heating-mode": modes,
  }, true);
  return renderToStaticMarkup(createElement(component.HeatingModeStatus));
}

function loadReact() {
  return Module.createRequire(import.meta.url)("react");
}

test("confirms only the exact command reported recently by Raspberry", () => {
  assert.match(render(), /Režim vytápění: AUTO\. Změnit režim/);
  assert.match(render({ sameCommand: false }), /Požadovaný režim AUTO není potvrzen/);
  assert.match(render({ desiredMode: "ALL ON" }), /Požadovaný režim ALL ON není potvrzen/);
  assert.match(render({ age: 300_001 }), /Požadovaný režim AUTO není potvrzen/);
  assert.match(render({ loadError: "offline" }), /Požadovaný režim AUTO není potvrzen/);
});

test("offers only implemented modes and explains auxiliary heating", () => {
  const html = render();
  assert.match(html, /value="AUTO"/);
  assert.match(html, /value="ALL ON"/);
  assert.match(html, /value="ALL OFF"/);
  assert.match(html, /value="KAMNA"/);
  assert.doesNotMatch(html, /value="LOW TEMP"|value="STOVE"/);
  assert.match(render({ desiredMode: "ALL ON", appliedMode: "ALL ON" }), /pomocné topení vypnuté/);
  assert.match(render({ desiredMode: "ALL OFF", appliedMode: "ALL OFF" }), /všechny výstupy vypnuté/i);
  assert.match(render({ desiredMode: "KAMNA", appliedMode: "KAMNA" }), /při výpadku Netatma je zapnuté/);
  assert.match(html, /Po restartu Raspberry/);
});
