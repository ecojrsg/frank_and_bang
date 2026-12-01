// @Author: Jonathan Serna
// @Date:   2026-12-01 00:02:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-12-01 00:04:00

/**
 * Generate the standalone Bio-Industrial green "F" SVG favicon at src/app/icon.svg
 * using the anatomy isometric geometric kit (scripts/lib/iso-kit.mjs).
 */

import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

import {
  boxCorners,
  cylinder,
  dotsSvg,
  fitProjection,
  insetPlan,
  lineSvg,
  planOutline,
  pointsAt,
  sideSeam,
  slabOf,
  solidSvg,
} from "./lib/iso-kit.mjs";

const currentDir = dirname(fileURLToPath(import.meta.url));
const ICON_PATH = join(currentDir, "..", "src", "app", "icon.svg");
const SIZE = 64;

/**
 * Build standalone CSS with a high-contrast radioactive green ramp on dark graphite.
 */
function buildFaviconCss() {
  return [
    ".iso{",
    "--anatomy-paper:#141418;--anatomy-face:#22b814;--anatomy-top:#72ff54;",
    "--anatomy-shade-0:#14660b;--anatomy-shade-1:#1d8f11;--anatomy-shade-2:#28b818;--anatomy-shade-3:#3ce026;",
    "--anatomy-lit-top:#8aff6e;--anatomy-lit-shade:#28b818;",
    "--anatomy-hi:#d8ffcc;--anatomy-mid:#52ff2e;--anatomy-lo:#1d8f11;--anatomy-faint:#14660b;--anatomy-lit:#52ff2e;",
    "--anatomy-dot:#eb9c5c;--anatomy-weight:1.15px;",
    "}",
    ".iso-svg{display:block}",
    ".iso-fill{fill:var(--anatomy-paper);stroke:none}",
    ".iso-solid[data-lit]>.iso-fill{fill:var(--anatomy-face)}",
    ".iso-shade,.iso-top{stroke:none}",
    '.iso-shade[data-shade="0"]{fill:var(--anatomy-shade-0)}',
    '.iso-shade[data-shade="1"]{fill:var(--anatomy-shade-1)}',
    '.iso-shade[data-shade="2"]{fill:var(--anatomy-shade-2)}',
    '.iso-shade[data-shade="3"]{fill:var(--anatomy-shade-3)}',
    ".iso-top{fill:var(--anatomy-top)}",
    ".iso-solid[data-lit]>.iso-top{fill:var(--anatomy-lit-top)}",
    '.iso-solid[data-lit]>.iso-shade[data-shade="0"]{fill:#1a7a0e}',
    '.iso-solid[data-lit]>.iso-shade[data-shade="1"]{fill:#28b818}',
    '.iso-solid[data-lit]>.iso-shade[data-shade="2"]{fill:#3ee629}',
    '.iso-solid[data-lit]>.iso-shade[data-shade="3"]{fill:#52ff2e}',
    ".iso-edge{fill:none;stroke:var(--anatomy-mid);stroke-width:var(--anatomy-weight);stroke-linejoin:round}",
    ".iso-solid[data-lit]>.iso-edge{stroke:#c6ffb8}",
    ".iso-line{fill:none;stroke:var(--anatomy-lo);stroke-width:.95px;stroke-linecap:round;stroke-linejoin:round}",
    '.iso-line[data-tone="hi"]{stroke:var(--anatomy-hi)}',
    '.iso-line[data-tone="faint"]{stroke:var(--anatomy-faint)}',
    ".iso-dots circle{fill:var(--anatomy-dot);stroke:none}",
  ].join("");
}

/**
 * Render an isometric Bio-Industrial green "F" emblem on a chamfered dark plate.
 */
function buildFaviconSvg() {
  const boundsPlan = { x: 0, y: 0, w: 46, d: 14, r: 2 };
  const projection = fitProjection(
    [...boxCorners(boundsPlan, 0, 60)],
    SIZE,
    SIZE,
    { pad: 10, azimuth: 74, elevation: 18 }
  );

  const layers = [];

  // 1. High-contrast rounded-chamfer dark graphite badge + bright green frame + copper rivets.
  layers.push(
    '<rect x="2" y="2" width="60" height="60" rx="12" fill="#141418" stroke="#52FF2E" stroke-width="2.6"/>',
    '<rect x="5.5" y="5.5" width="53" height="53" rx="8.5" fill="#171920" stroke="#223626" stroke-width="1"/>',
    '<circle cx="10" cy="10" r="1.4" fill="#D47E3F"/>',
    '<circle cx="54" cy="10" r="1.4" fill="#D47E3F"/>',
    '<circle cx="10" cy="54" r="1.4" fill="#D47E3F"/>',
    '<circle cx="54" cy="54" r="1.4" fill="#D47E3F"/>'
  );

  // 2. Main vertical spine of the industrial Chakra-Petch-inspired "F".
  const spine = { x: 0, y: 0, w: 14, d: 14, r: 2.2 };
  layers.push(
    solidSvg(slabOf(spine, 0, 60, projection, 4, 0.7), {
      tone: "hi",
      lit: true,
      halo: true,
      inner: lineSvg(sideSeam(spine, 20, projection), { tone: "faint" }),
    })
  );

  // 3. Copper mechanical collar joint at mid crossbar junction.
  layers.push(
    solidSvg(cylinder(13, 7, 4.5, 24, 11, projection), {
      tone: "mid",
    })
  );

  // 4. Middle horizontal crossbar (distinctly shorter than top bar for 16px legibility).
  const midBar = { x: 11, y: 0, w: 23, d: 14, r: 2 };
  layers.push(
    solidSvg(slabOf(midBar, 24, 12, projection, 4, 0.6), {
      tone: "hi",
      lit: true,
      inner: lineSvg(sideSeam(midBar, 30, projection), { tone: "faint" }),
    })
  );

  // 5. Upper horizontal crossbar with chamfered industrial frame.
  const topBar = { x: 11, y: 0, w: 35, d: 14, r: 2.4 };
  layers.push(
    solidSvg(slabOf(topBar, 47, 13, projection, 4, 0.7), {
      tone: "hi",
      lit: true,
      inner: lineSvg(planOutline(insetPlan(topBar, 3), 60, projection), {
        tone: "hi",
      }),
    })
  );

  // 6. Precision copper fasteners on the "F" top bar and base foot.
  layers.push(
    dotsSvg(
      pointsAt(
        [
          [7, 7, 60],
          [40, 7, 60],
        ],
        projection
      ),
      { size: 1.0, tone: "hi" }
    )
  );

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" ` +
    `viewBox="0 0 ${SIZE} ${SIZE}" class="iso-svg iso" data-theme="dark" ` +
    `role="img" aria-label="Frank and Bang Favicon">` +
    `<style>${buildFaviconCss()}</style>${layers.join("")}</svg>`
  );
}

function main() {
  const svg = buildFaviconSvg();
  mkdirSync(dirname(ICON_PATH), { recursive: true });
  writeFileSync(ICON_PATH, svg, "utf8");
  console.log(`Generated ${ICON_PATH} (${svg.length} bytes)`);
}

main();
