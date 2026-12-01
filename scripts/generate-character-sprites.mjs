// @Author: Jonathan Serna
// @Date:   2026-11-30 20:54:00
// @Last Modified by:   Jonathan Serna
// @Last Modified time: 2026-11-30 20:54:00

/**
 * Generate 12 standalone 2.5D side-facing Bio-Industrial SVG sprites
 * (heads, torsos, arms, legs) for assembled Frank and Bang creatures
 * using the anatomy geometric kit (scripts/lib/iso-kit.mjs).
 */

import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

import {
  boxCorners,
  coil,
  corners,
  cylinder,
  dotsSvg,
  fitProjection,
  insetPlan,
  iso,
  knurl,
  lineOnTop,
  lineSvg,
  planOutline,
  pointsAt,
  ring,
  segment,
  sideSeam,
  slabOf,
  solidSvg,
  topTicks,
  wireSvg,
} from "./lib/iso-kit.mjs";

const currentDir = dirname(fileURLToPath(import.meta.url));
const SPRITES_ROOT = join(currentDir, "..", "assets", "parts-assets", "sprites");

const SIDE_AZIMUTH = 72;
const SIDE_ELEVATION = 14;

const RARITY_STYLES = {
  normal: {
    lit: "#eb9c5c",
    litTop: "#5b3a24",
    litShade: "#3d2617",
    hi: "#c8c5bc",
    mid: "#8e8d86",
    lo: "#4d505f",
  },
  rare: {
    lit: "#eb9c5c",
    litTop: "#8a4c24",
    litShade: "#5d3216",
    hi: "#d47e3f",
    mid: "#9e8e7e",
    lo: "#4a4d5c",
  },
  unique: {
    lit: "#52ff2e",
    litTop: "#276d1a",
    litShade: "#194711",
    hi: "#d4d8cf",
    mid: "#91978e",
    lo: "#44524a",
  },
};

/**
 * Build Bio-Industrial Copper & Radioactive Lab inline CSS for standalone sprite SVGs.
 */
function buildSpriteCss(rarity) {
  const palette = RARITY_STYLES[rarity] ?? RARITY_STYLES.normal;
  return [
    ".iso{",
    "--anatomy-paper:#181920;--anatomy-face:#232630;--anatomy-top:#2d303d;",
    "--anatomy-shade-0:#13141a;--anatomy-shade-1:#191b23;--anatomy-shade-2:#1f222c;--anatomy-shade-3:#262936;",
    `--anatomy-lit-top:${palette.litTop};--anatomy-lit-shade:${palette.litShade};`,
    `--anatomy-hi:${palette.hi};--anatomy-mid:${palette.mid};--anatomy-lo:${palette.lo};--anatomy-faint:#313544;--anatomy-lit:${palette.lit};`,
    "--anatomy-dot:#eceae4;--anatomy-red:#e84a5f;--anatomy-green:#52ff2e;--anatomy-blue:#58c4ff;",
    "--anatomy-copper:#d47e3f;--anatomy-copper-hi:#eb9c5c;",
    "--anatomy-weight:1px;--anatomy-mono:ui-monospace,Menlo,Consolas,monospace;",
    "}",
    ".iso-svg{display:block;overflow:visible}",
    ".iso-svg path,.iso-svg circle{vector-effect:non-scaling-stroke}",
    ".iso-fill{fill:var(--anatomy-paper);stroke:none}",
    ".iso-solid[data-lit]>.iso-fill{fill:var(--anatomy-face)}",
    ".iso-shade,.iso-top{stroke:none}",
    '.iso-shade[data-shade="0"]{fill:var(--anatomy-shade-0)}',
    '.iso-shade[data-shade="1"]{fill:var(--anatomy-shade-1)}',
    '.iso-shade[data-shade="2"]{fill:var(--anatomy-shade-2)}',
    '.iso-shade[data-shade="3"]{fill:var(--anatomy-shade-3)}',
    ".iso-top{fill:var(--anatomy-top)}",
    ".iso-solid[data-lit]>.iso-top{fill:var(--anatomy-lit-top)}",
    ".iso-solid[data-lit]>.iso-shade{fill:var(--anatomy-lit-shade)}",
    ".iso-solid[data-lit]>.iso-edge{stroke:var(--anatomy-lit)}",
    ".iso-line{fill:none;stroke:var(--anatomy-lo);stroke-width:var(--anatomy-weight);stroke-linecap:round;stroke-linejoin:round}",
    '.iso-line[data-tone="hi"]{stroke:var(--anatomy-hi)}',
    '.iso-line[data-tone="mid"]{stroke:var(--anatomy-mid)}',
    '.iso-line[data-tone="lo"]{stroke:var(--anatomy-lo)}',
    '.iso-line[data-tone="faint"]{stroke:var(--anatomy-faint)}',
    '.iso-line[data-tone="lit"]{stroke:var(--anatomy-lit);stroke-width:1.25}',
    '.iso-line[data-tone="green"]{stroke:var(--anatomy-green);stroke-width:1.25}',
    '.iso-line[data-tone="blue"]{stroke:var(--anatomy-blue);stroke-width:1.25}',
    '.iso-line[data-tone="red"]{stroke:var(--anatomy-red);stroke-width:1.25}',
    '.iso-line[data-dashed]{stroke-dasharray:3 2.5}',
    ".iso-wire-end{fill:var(--anatomy-paper);stroke:var(--anatomy-lo);stroke-width:var(--anatomy-weight)}",
    '.iso-wire[data-tone="hi"] .iso-wire-end{stroke:var(--anatomy-hi)}',
    '.iso-wire[data-tone="mid"] .iso-wire-end{stroke:var(--anatomy-mid)}',
    '.iso-wire[data-tone="lit"] .iso-wire-end{stroke:var(--anatomy-lit)}',
    ".iso-dots circle{fill:var(--anatomy-dot);stroke:none;opacity:.5}",
    '.iso-dots[data-tone="hi"] circle{opacity:.9}',
    '.iso-dots[data-tone="mid"] circle{opacity:.6}',
    ".bio-glow{fill:var(--anatomy-lit);stroke:none}",
    ".bio-copper{fill:#d47e3f;stroke:#eb9c5c;stroke-width:.8}",
    ".bio-visor{fill:#58c4ff;stroke:#bae6fd;stroke-width:.8}",
  ].join("");
}

/**
 * Wrap anatomy SVG body in a standalone SVG with explicit width/height for Canvas drawImage.
 */
function renderSpriteSvg({ width, height, label, rarity, body }) {
  const css = buildSpriteCss(rarity);
  const content = Array.isArray(body) ? body.join("") : body;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" `
    + `viewBox="0 0 ${width} ${height}" class="iso-svg iso" data-theme="dark" `
    + `role="img" aria-label="${label}"><style>${css}</style>${content}</svg>`
  );
}

/**
 * Project a filled polygon path from 3D world points.
 */
function polyOnPlane(points3d, projection, className, extra = "") {
  const pts = points3d.map((pt) => iso(pt, projection));
  const d =
    pts
      .map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)} ${py.toFixed(1)}`)
      .join("") + "Z";
  return `<path class="${className}" d="${d}"${extra}/>`;
}

// =========================================================
// HEAD SPRITES (96 x 84, side-3/4 facing +X)
// =========================================================

function buildHeadStitchSkullSprite() {
  const width = 96;
  const height = 84;
  const skull = { x: 8, y: 8, w: 46, d: 34, r: 9 };
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 62, d: 50 }, 0, 56)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Neck collar mount.
  body.push(solidSvg(cylinder(30, 25, 11, 0, 9, projection), { tone: "mid" }));
  // Side Frankenstein steel bolts.
  body.push(solidSvg(cylinder(26, 46, 5, 22, 6, projection), { tone: "hi" }));
  // Main armored cranium.
  const craniumSeam =
    lineSvg(sideSeam(skull, 24, projection), { tone: "faint" })
    + lineSvg(planOutline(insetPlan(skull, 5), 44, projection), { tone: "faint" });
  body.push(
    solidSvg(slabOf(skull, 8, 36, projection, 8, 1.2), {
      tone: "hi",
      inner: craniumSeam,
    })
  );
  // Jaw armored plate facing right.
  const jaw = { x: 24, y: 12, w: 32, d: 26, r: 5 };
  body.push(solidSvg(slabOf(jaw, 6, 13, projection, 6, 0.7), { tone: "mid" }));
  // Front neck bolt & corner rivets.
  body.push(solidSvg(cylinder(26, 6, 5, 22, 6, projection), { tone: "hi" }));
  body.push(
    dotsSvg(
      pointsAt(
        corners(skull, 7).map(([x, y]) => [x, y, 44]),
        projection
      ),
      { size: 1.1, tone: "hi" }
    )
  );
  // Glowing bio-optic eye & copper stitch scar.
  body.push(
    polyOnPlane(
      [
        [46, 14, 24],
        [54, 14, 24],
        [54, 24, 24],
        [46, 24, 24],
      ],
      projection,
      "bio-glow"
    )
  );
  body.push(
    polyOnPlane(
      [
        [54, 16, 22],
        [54, 26, 22],
        [54, 26, 30],
        [54, 16, 30],
      ],
      projection,
      "bio-glow"
    )
  );
  // Stitched seam across brow.
  body.push(
    lineSvg(
      segment([22, 10, 39], [46, 10, 36], projection)
      + segment([28, 10, 41], [28, 10, 36], projection)
      + segment([36, 10, 40], [36, 10, 35], projection),
      { tone: "lit" }
    )
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Craneo Cosido",
    rarity: "normal",
    body,
  });
}

function buildHeadBrassVisorSprite() {
  const width = 96;
  const height = 84;
  const helmet = { x: 8, y: 8, w: 46, d: 34, r: 8 };
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 66, d: 50 }, 0, 62)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Neck ring & rear telemetry antenna.
  body.push(solidSvg(cylinder(30, 25, 11, 0, 9, projection), { tone: "mid" }));
  body.push(solidSvg(cylinder(14, 24, 3, 38, 22, projection), { tone: "hi" }));
  body.push(solidSvg(cylinder(14, 24, 4.5, 57, 4, projection), { tone: "hi", lit: true }));

  // Machined brass dome helmet.
  const ticks = topTicks(14, 48, 5, 3, 12, 45, [2.5, 4.5], projection, "x");
  body.push(
    solidSvg(slabOf(helmet, 8, 37, projection, 8, 1.3), {
      tone: "hi",
      inner:
        lineSvg(ticks.minor, { tone: "lo" })
        + lineSvg(ticks.major, { tone: "mid" })
        + lineSvg(sideSeam(helmet, 26, projection), { tone: "faint" }),
    })
  );

  // Heavy wrap-around brass visor housing facing +X.
  const visorFrame = { x: 30, y: 9, w: 30, d: 32, r: 4 };
  body.push(
    solidSvg(slabOf(visorFrame, 19, 15, projection, 6, 0.8), {
      tone: "hi",
      lit: true,
    })
  );
  // Glowing blue telescopic visor lens on front face.
  body.push(
    polyOnPlane(
      [
        [60, 12, 22],
        [60, 36, 22],
        [60, 36, 31],
        [60, 12, 31],
      ],
      projection,
      "bio-visor"
    )
  );
  // Side ear dial with knurl.
  body.push(
    solidSvg(cylinder(28, 44, 6, 18, 8, projection), {
      tone: "mid",
      inner: lineSvg(knurl(28, 44, 6, 18, 26, 12, projection), { tone: "lo" }),
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Visor de Laton",
    rarity: "rare",
    body,
  });
}

function buildHeadVoltaicCrownSprite() {
  const width = 96;
  const height = 84;
  const chassis = { x: 10, y: 10, w: 44, d: 32, r: 7 };
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 64, d: 52 }, 0, 68)],
    width,
    height,
    { pad: 7, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  body.push(solidSvg(cylinder(30, 26, 11, 0, 8, projection), { tone: "mid" }));
  // Armored cranium.
  body.push(
    solidSvg(slabOf(chassis, 8, 34, projection, 8, 1.2), {
      tone: "hi",
      inner: lineSvg(sideSeam(chassis, 24, projection), { tone: "faint" }),
    })
  );
  // Copper forehead plate & bio-green eyes.
  body.push(
    solidSvg(slabOf({ x: 38, y: 12, w: 20, d: 28, r: 4 }, 14, 18, projection, 6, 0.7), {
      tone: "mid",
    })
  );
  body.push(
    polyOnPlane(
      [
        [58, 16, 20],
        [58, 34, 20],
        [58, 34, 27],
        [58, 16, 27],
      ],
      projection,
      "bio-glow"
    )
  );

  // Twin Tesla crown spires + copper coils.
  const spireCoilA = coil(42, 60, [22, 16], 4.5, 4, "z", projection);
  const spireCoilB = coil(42, 60, [40, 34], 4.5, 4, "z", projection);
  body.push(lineSvg(spireCoilA.back + spireCoilB.back, { tone: "lo" }));
  body.push(solidSvg(cylinder(22, 16, 3.2, 42, 20, projection), { tone: "mid" }));
  body.push(solidSvg(cylinder(40, 34, 3.2, 42, 20, projection), { tone: "mid" }));
  body.push(lineSvg(spireCoilA.front + spireCoilB.front, { tone: "hi" }));

  // Lit bio-green emitter orbs + arc wire.
  body.push(solidSvg(cylinder(22, 16, 5, 60, 6, projection), { tone: "hi", lit: true }));
  body.push(solidSvg(cylinder(40, 34, 5, 60, 6, projection), { tone: "hi", lit: true }));
  body.push(
    wireSvg(iso([22, 16, 65], projection), iso([40, 34, 65], projection), {
      via: [iso([31, 25, 70], projection)],
      tone: "green",
      dashed: true,
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Corona Voltaica",
    rarity: "unique",
    body,
  });
}

// =========================================================
// TORSO SPRITES (112 x 104, side-3/4 facing +X)
// =========================================================

function buildTorsoCanvasRibcageSprite() {
  const width = 112;
  const height = 104;
  const hull = { x: 10, y: 12, w: 50, d: 38, r: 7 };
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 70, d: 60 }, 0, 74)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Waist gimbal + lower pelvis flange.
  body.push(solidSvg(cylinder(35, 31, 14, 0, 12, projection), { tone: "lo" }));
  // Main canvas/steel ribcage housing.
  body.push(
    solidSvg(slabOf(hull, 12, 48, projection, 8, 1.4), {
      tone: "hi",
      inner:
        lineSvg(sideSeam(hull, 28, projection) + sideSeam(hull, 44, projection), {
          tone: "mid",
        })
        + lineSvg(planOutline(insetPlan(hull, 6), 60, projection), { tone: "faint" }),
    })
  );

  // Three segmented external steel ribs on front-right chest.
  for (const rz of [20, 32, 44]) {
    body.push(
      solidSvg(
        slabOf({ x: 26, y: 8, w: 38, d: 42, r: 4 }, rz, 5.5, projection, 4, 0.5),
        { tone: "mid" }
      )
    );
  }
  // Rear spine power conduit & lit copper sternum clasp.
  body.push(
    solidSvg(slabOf({ x: 54, y: 24, w: 9, d: 14, r: 3 }, 25, 22, projection, 4), {
      tone: "hi",
      lit: true,
    })
  );
  body.push(
    wireSvg(iso([12, 30, 56], projection), iso([12, 30, 16], projection), {
      via: [iso([4, 30, 36], projection)],
      tone: "mid",
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Caja Toracica",
    rarity: "normal",
    body,
  });
}

function buildTorsoBoilerPlateSprite() {
  const width = 112;
  const height = 104;
  const hull = { x: 10, y: 10, w: 54, d: 40, r: 9 };
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 74, d: 60 }, 0, 82)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  body.push(solidSvg(cylinder(37, 30, 15, 0, 10, projection), { tone: "lo" }));
  // Rear twin exhaust stacks rising behind shoulder.
  body.push(solidSvg(cylinder(16, 20, 5, 48, 28, projection), { tone: "mid" }));
  body.push(solidSvg(cylinder(16, 20, 7, 73, 5, projection), { tone: "hi" }));

  // Heavy riveted boiler armor chest.
  body.push(
    solidSvg(slabOf(hull, 10, 52, projection, 8, 1.5), {
      tone: "hi",
      inner:
        lineSvg(sideSeam(hull, 24, projection) + sideSeam(hull, 46, projection), {
          tone: "faint",
        })
        + lineSvg(planOutline(insetPlan(hull, 5), 62, projection), { tone: "lo" }),
    })
  );
  // Front pressure boiler door & copper pressure gauge.
  body.push(
    solidSvg(slabOf({ x: 52, y: 18, w: 14, d: 24, r: 5 }, 20, 30, projection, 6, 0.7), {
      tone: "mid",
      lit: true,
    })
  );
  body.push(
    polyOnPlane(
      [
        [66, 24, 28],
        [66, 36, 28],
        [66, 36, 42],
        [66, 24, 42],
      ],
      projection,
      "bio-copper"
    )
  );
  body.push(
    dotsSvg(
      pointsAt(
        corners(hull, 7).map(([x, y]) => [x, y, 62]),
        projection
      ),
      { size: 1.1, tone: "hi" }
    )
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Coraza de Caldera",
    rarity: "rare",
    body,
  });
}

function buildTorsoReactorCoreSprite() {
  const width = 112;
  const height = 104;
  const hull = { x: 10, y: 10, w: 54, d: 42, r: 6 };
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 74, d: 62 }, 0, 78)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  body.push(solidSvg(cylinder(37, 31, 15, 0, 10, projection), { tone: "lo" }));
  // Armored beveled reactor hull.
  body.push(
    solidSvg(slabOf(hull, 10, 52, projection, 8, 1.5), {
      tone: "hi",
      inner:
        lineSvg(sideSeam(hull, 35, projection), { tone: "mid" })
        + lineSvg(ring(37, 31, 14, 62, projection), { tone: "lo" }),
    })
  );
  // Side cooling fins.
  for (const fy of [14, 42]) {
    body.push(
      solidSvg(slabOf({ x: 20, y: fy, w: 28, d: 6, r: 2 }, 18, 34, projection, 4), {
        tone: "mid",
      })
    );
  }
  // Glowing radioactive core chamber on front chest.
  body.push(
    solidSvg(slabOf({ x: 50, y: 18, w: 16, d: 26, r: 5 }, 20, 32, projection, 6, 0.8), {
      tone: "hi",
      lit: true,
    })
  );
  body.push(
    polyOnPlane(
      [
        [66, 22, 26],
        [66, 40, 26],
        [66, 40, 44],
        [66, 22, 44],
      ],
      projection,
      "bio-glow"
    )
  );
  // Reactor conduit cable.
  body.push(
    wireSvg(iso([14, 16, 50], projection), iso([56, 18, 36], projection), {
      via: [iso([32, 8, 44], projection)],
      tone: "green",
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Nucleo Reactor",
    rarity: "unique",
    body,
  });
}

// =========================================================
// ARM SPRITES (128 x 64, shoulder pivot near x=24, y=32, pointing +X)
// =========================================================

function buildArmsCopperHookSprite() {
  const width = 128;
  const height = 64;
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 102, d: 34 }, 0, 34)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Shoulder swivel drum on the left.
  body.push(solidSvg(cylinder(14, 17, 11, 4, 24, projection), { tone: "mid" }));
  // Copper forearm beam with ruler ticks.
  const beam = { x: 18, y: 10, w: 56, d: 14, r: 3 };
  const ticks = topTicks(24, 68, 5, 3, 12, 25, [2, 3.8], projection, "x");
  body.push(
    solidSvg(slabOf(beam, 11, 14, projection, 6, 0.7), {
      tone: "hi",
      inner: lineSvg(ticks.minor, { tone: "lo" }) + lineSvg(ticks.major, { tone: "mid" }),
    })
  );
  // Wrist collar & twin lit copper clamp jaws pointing +X.
  body.push(solidSvg(cylinder(74, 17, 9, 9, 18, projection), { tone: "mid" }));
  body.push(
    solidSvg(slabOf({ x: 78, y: 6, w: 22, d: 8, r: 2 }, 19, 8, projection, 4), {
      tone: "hi",
      lit: true,
    })
  );
  body.push(
    solidSvg(slabOf({ x: 78, y: 20, w: 22, d: 8, r: 2 }, 7, 8, projection, 4), {
      tone: "hi",
      lit: true,
    })
  );
  // Hydraulic control wire.
  body.push(
    wireSvg(iso([16, 8, 20], projection), iso([74, 10, 22], projection), {
      via: [iso([44, 4, 24], projection)],
      tone: "mid",
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Brazo Gancho Cobre",
    rarity: "normal",
    body,
  });
}

function buildArmsPneumaticPistonSprite() {
  const width = 128;
  const height = 64;
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 108, d: 38 }, 0, 40)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Shoulder tank & manifold.
  body.push(
    solidSvg(cylinder(14, 19, 12, 4, 30, projection), {
      tone: "mid",
      inner: lineSvg(knurl(14, 19, 12, 6, 30, 14, projection), { tone: "lo" }),
    })
  );
  // Pressurized piston barrel.
  const barrel = { x: 20, y: 9, w: 46, d: 20, r: 4 };
  body.push(
    solidSvg(slabOf(barrel, 10, 18, projection, 6, 0.8), {
      tone: "hi",
      inner: lineSvg(sideSeam(barrel, 19, projection), { tone: "faint" }),
    })
  );
  // Extended gleaming piston rod & copper launcher head.
  body.push(
    solidSvg(slabOf({ x: 64, y: 14, w: 22, d: 10, r: 2 }, 15, 9, projection, 4), {
      tone: "mid",
    })
  );
  body.push(
    solidSvg(slabOf({ x: 84, y: 7, w: 18, d: 24, r: 4 }, 9, 20, projection, 6, 0.7), {
      tone: "hi",
      lit: true,
    })
  );
  // Pneumatic hose.
  body.push(
    wireSvg(iso([16, 8, 30], projection), iso([52, 9, 26], projection), {
      via: [iso([32, 3, 33], projection)],
      tone: "hi",
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Brazo Piston Neumatico",
    rarity: "rare",
    body,
  });
}

function buildArmsTeslaCatapultSprite() {
  const width = 128;
  const height = 64;
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 112, d: 42 }, 0, 42)],
    width,
    height,
    { pad: 7, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Rear shoulder capacitor drum.
  body.push(solidSvg(cylinder(15, 21, 13, 4, 32, projection), { tone: "mid" }));
  body.push(solidSvg(cylinder(15, 21, 15, 32, 5, projection), { tone: "hi" }));

  // Induction coil wrapping twin rails.
  const accelCoil = coil(24, 72, [21, 19], 9, 5, "x", projection);
  body.push(lineSvg(accelCoil.back, { tone: "lo" }));

  // Upper & lower accelerator rails.
  body.push(
    solidSvg(slabOf({ x: 20, y: 8, w: 70, d: 8, r: 2 }, 22, 8, projection, 4), {
      tone: "hi",
    })
  );
  body.push(
    solidSvg(slabOf({ x: 20, y: 26, w: 70, d: 8, r: 2 }, 10, 8, projection, 4), {
      tone: "hi",
    })
  );
  body.push(lineSvg(accelCoil.front, { tone: "hi" }));

  // Lit bio-green plasma emitter cradle at muzzle tip.
  body.push(
    solidSvg(slabOf({ x: 76, y: 12, w: 26, d: 18, r: 4 }, 12, 16, projection, 6, 0.7), {
      tone: "hi",
      lit: true,
    })
  );
  body.push(
    wireSvg(iso([15, 21, 36], projection), iso([90, 21, 28], projection), {
      via: [iso([52, 21, 40], projection)],
      tone: "green",
      dashed: true,
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Brazo Catapulta Tesla",
    rarity: "unique",
    body,
  });
}

// =========================================================
// LEG SPRITES (104 x 84, hip top centered, boots at bottom)
// =========================================================

function buildLegsPegStrutsSprite() {
  const width = 104;
  const height = 84;
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 68, d: 54 }, 0, 60)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Twin foot pads.
  body.push(
    solidSvg(slabOf({ x: 14, y: 28, w: 22, d: 18, r: 3 }, 0, 8, projection, 6), {
      tone: "mid",
    })
  );
  body.push(
    solidSvg(slabOf({ x: 34, y: 8, w: 22, d: 18, r: 3 }, 0, 8, projection, 6), {
      tone: "mid",
    })
  );
  // Steel peg struts & lit knee collars.
  body.push(solidSvg(cylinder(24, 37, 6, 8, 36, projection), { tone: "hi" }));
  body.push(solidSvg(cylinder(44, 17, 6, 8, 36, projection), { tone: "hi" }));
  body.push(solidSvg(cylinder(24, 37, 9, 24, 6, projection), { tone: "mid", lit: true }));
  body.push(solidSvg(cylinder(44, 17, 9, 24, 6, projection), { tone: "mid", lit: true }));

  // Pelvic yoke bar.
  body.push(
    solidSvg(slabOf({ x: 14, y: 12, w: 40, d: 30, r: 6 }, 42, 14, projection, 6, 0.8), {
      tone: "hi",
      inner: lineSvg(sideSeam({ x: 14, y: 12, w: 40, d: 30, r: 6 }, 49, projection), {
        tone: "faint",
      }),
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Piernas Puntal Basico",
    rarity: "normal",
    body,
  });
}

function buildLegsCoilSpringsSprite() {
  const width = 104;
  const height = 84;
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 72, d: 56 }, 0, 64)],
    width,
    height,
    { pad: 8, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Wide traction boots.
  body.push(
    solidSvg(slabOf({ x: 12, y: 30, w: 24, d: 20, r: 4 }, 0, 9, projection, 6), {
      tone: "mid",
    })
  );
  body.push(
    solidSvg(slabOf({ x: 36, y: 8, w: 24, d: 20, r: 4 }, 0, 9, projection, 6), {
      tone: "mid",
    })
  );

  // Dual helical coil springs.
  const springBack = coil(10, 44, [24, 40], 8.5, 4.5, "z", projection);
  const springFront = coil(10, 44, [48, 18], 8.5, 4.5, "z", projection);
  body.push(lineSvg(springBack.back + springFront.back, { tone: "lo" }));
  body.push(solidSvg(cylinder(24, 40, 4, 9, 36, projection), { tone: "mid" }));
  body.push(solidSvg(cylinder(48, 18, 4, 9, 36, projection), { tone: "mid" }));
  body.push(lineSvg(springBack.front + springFront.front, { tone: "lit" }));

  // Copper suspension hip yoke.
  body.push(
    solidSvg(slabOf({ x: 12, y: 12, w: 46, d: 34, r: 6 }, 44, 15, projection, 6, 0.9), {
      tone: "hi",
      lit: true,
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Piernas Resorte Helicoidal",
    rarity: "rare",
    body,
  });
}

function buildLegsHydraulicWalkersSprite() {
  const width = 104;
  const height = 84;
  const projection = fitProjection(
    [...boxCorners({ x: 0, y: 0, w: 74, d: 58 }, 0, 66)],
    width,
    height,
    { pad: 7, azimuth: SIDE_AZIMUTH, elevation: SIDE_ELEVATION }
  );
  const body = [];

  // Heavy anchor claw boots.
  body.push(
    solidSvg(slabOf({ x: 10, y: 30, w: 28, d: 22, r: 4 }, 0, 10, projection, 6, 0.5), {
      tone: "hi",
    })
  );
  body.push(
    solidSvg(slabOf({ x: 36, y: 6, w: 28, d: 22, r: 4 }, 0, 10, projection, 6, 0.5), {
      tone: "hi",
    })
  );

  // Armored hydraulic piston shins & thighs.
  body.push(
    solidSvg(slabOf({ x: 16, y: 34, w: 14, d: 14, r: 3 }, 10, 34, projection, 5), {
      tone: "mid",
    })
  );
  body.push(
    solidSvg(slabOf({ x: 42, y: 10, w: 14, d: 14, r: 3 }, 10, 34, projection, 5), {
      tone: "mid",
    })
  );
  // Glowing bio-green actuator collars.
  body.push(solidSvg(cylinder(23, 41, 8.5, 22, 9, projection), { tone: "hi", lit: true }));
  body.push(solidSvg(cylinder(49, 17, 8.5, 22, 9, projection), { tone: "hi", lit: true }));

  // Reinforced walker pelvis.
  body.push(
    solidSvg(slabOf({ x: 12, y: 12, w: 48, d: 34, r: 6 }, 44, 16, projection, 6, 1), {
      tone: "hi",
      inner: lineSvg(sideSeam({ x: 12, y: 12, w: 48, d: 34, r: 6 }, 52, projection), {
        tone: "faint",
      }),
    })
  );
  body.push(
    wireSvg(iso([23, 41, 48], projection), iso([23, 41, 28], projection), {
      via: [iso([12, 46, 38], projection)],
      tone: "green",
    })
  );

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite lateral Piernas Hidraulicas de Asalto",
    rarity: "unique",
    body,
  });
}

// =========================================================
// PROJECTILE FLIGHT SPRITES (48 x 32, facing +X right)
// =========================================================

function buildProjectileFrankBombSprite() {
  const width = 48;
  const height = 32;
  const body = [
    // Cast-iron main sphere + stitched copper band + fuse tip facing +X/up-right.
    `<circle cx="20" cy="17" r="10.5" fill="#232630" stroke="#B0AEA6" stroke-width="1.6"/>`,
    `<path d="M12 13 Q20 19 28 13" fill="none" stroke="#D47E3F" stroke-width="1.5"/>`,
    `<path d="M16 10 L18 14 M22 10 L24 14" stroke="#EB9C5C" stroke-width="1.2"/>`,
    `<rect x="27" y="13" width="6" height="8" rx="1.5" fill="#4A4D5C" stroke="#D47E3F" stroke-width="1.1"/>`,
    `<path d="M33 17 Q38 11 42 13" fill="none" stroke="#EB9C5C" stroke-width="1.5" stroke-dasharray="2 1.5"/>`,
    `<circle cx="43" cy="13" r="2.6" fill="#52FF2E"/>`,
  ];

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite vuelo Bomba Frankenstein",
    rarity: "normal",
    body,
  });
}

function buildProjectileCopperMissileSprite() {
  const width = 48;
  const height = 32;
  const body = [
    // Stabilizer fins on the left (-X), cylindrical riveted copper body, sharp nose cone (+X).
    `<path d="M6 6 L16 11 L13 15 L6 11 Z" fill="#8A4C24" stroke="#EB9C5C" stroke-width="1"/>`,
    `<path d="M6 26 L16 21 L13 17 L6 21 Z" fill="#8A4C24" stroke="#EB9C5C" stroke-width="1"/>`,
    `<rect x="10" y="11" width="22" height="10" rx="2" fill="#D47E3F" stroke="#ECEAE4" stroke-width="1.3"/>`,
    `<rect x="24" y="11.5" width="4" height="9" fill="#E84A5F"/>`,
    `<path d="M32 11 L45 16 L32 21 Z" fill="#EB9C5C" stroke="#ECEAE4" stroke-width="1.2"/>`,
    `<rect x="4" y="13" width="6" height="6" rx="1" fill="#232630" stroke="#D47E3F" stroke-width="1"/>`,
    `<circle cx="3" cy="16" r="2.2" fill="#FEF08A"/>`,
  ];

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite vuelo Misil Demoledor de Cobre",
    rarity: "rare",
    body,
  });
}

function buildProjectileVoltaicClusterSprite() {
  const width = 48;
  const height = 32;
  const body = [
    // Hexagonal containment pod with 3 glowing voltaic cells facing +X.
    `<polygon points="10,16 17,7 33,7 41,16 33,25 17,25" fill="#1B1C22" stroke="#52FF2E" stroke-width="1.6"/>`,
    `<circle cx="20" cy="13" r="3.4" fill="#276D1A" stroke="#52FF2E" stroke-width="1.2"/>`,
    `<circle cx="20" cy="20" r="3.4" fill="#276D1A" stroke="#52FF2E" stroke-width="1.2"/>`,
    `<circle cx="31" cy="16" r="4" fill="#52FF2E" stroke="#ECEAE4" stroke-width="1.1"/>`,
    `<path d="M20 13 L31 16 L20 20" fill="none" stroke="#BAE6FD" stroke-width="1.1" stroke-dasharray="2 1.5"/>`,
  ];

  return renderSpriteSvg({
    width,
    height,
    label: "Sprite vuelo Racimo Voltaico",
    rarity: "unique",
    body,
  });
}

function main() {
  const outputs = [
    ["head/head_stitch_skull.svg", buildHeadStitchSkullSprite()],
    ["head/head_brass_visor.svg", buildHeadBrassVisorSprite()],
    ["head/head_voltaic_crown.svg", buildHeadVoltaicCrownSprite()],
    ["torso/torso_canvas_ribcage.svg", buildTorsoCanvasRibcageSprite()],
    ["torso/torso_boiler_plate.svg", buildTorsoBoilerPlateSprite()],
    ["torso/torso_reactor_core.svg", buildTorsoReactorCoreSprite()],
    ["arms/arms_copper_hook.svg", buildArmsCopperHookSprite()],
    ["arms/arms_pneumatic_piston.svg", buildArmsPneumaticPistonSprite()],
    ["arms/arms_tesla_catapult.svg", buildArmsTeslaCatapultSprite()],
    ["legs/legs_peg_struts.svg", buildLegsPegStrutsSprite()],
    ["legs/legs_coil_springs.svg", buildLegsCoilSpringsSprite()],
    ["legs/legs_hydraulic_walkers.svg", buildLegsHydraulicWalkersSprite()],
    ["projectile/proj_frank_bomb.svg", buildProjectileFrankBombSprite()],
    ["projectile/proj_copper_missile.svg", buildProjectileCopperMissileSprite()],
    ["projectile/proj_voltaic_cluster.svg", buildProjectileVoltaicClusterSprite()],
  ];

  for (const [relativePath, svg] of outputs) {
    const targetPath = join(SPRITES_ROOT, relativePath);
    mkdirSync(dirname(targetPath), { recursive: true });
    writeFileSync(targetPath, svg, "utf8");
    console.log(`Generated ${join("assets/parts-assets/sprites", relativePath)}`);
  }

  console.log(`Done. Generated ${outputs.length} 2.5D character sprite SVGs.`);
}

main();
