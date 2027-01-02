"use strict";
const fs = require("fs");
const cp = require("child_process");

const headRaw = cp.execSync("git show HEAD:app.js", { maxBuffer: 15 * 1024 * 1024 }).toString("utf8");
const headLines = headRaw.split(/\r?\n/);
const missing = headLines.slice(12836, 13381);
if (!missing[0].includes("timer-object-card")) {
  throw new Error("Unexpected start: " + missing[0]);
}
if (!missing[missing.length - 1].includes("getCurrentPalette")) {
  throw new Error("Unexpected end: " + missing[missing.length - 1]);
}

const curRaw = fs.readFileSync("app.js", "utf8");
const eol = curRaw.includes("\r\n") ? "\r\n" : "\n";
const markerBefore = `      event.preventDefault();${eol}      event.stopPropagation();${eol}      return;${eol}    }${eol}`;
const markerAfter = `  const targetMindRoot = page.objects.find((object) => object.root);`;
const fullMarker = markerBefore + markerAfter;
const count = curRaw.split(fullMarker).length - 1;
if (count !== 1) {
  throw new Error("Expected marker count 1, got " + count);
}

const restored = curRaw.replace(fullMarker, markerBefore + missing.join(eol) + eol + markerAfter);
fs.writeFileSync("app.js", restored, "utf8");
console.log("Restored", missing.length, "lines into app.js successfully.");
