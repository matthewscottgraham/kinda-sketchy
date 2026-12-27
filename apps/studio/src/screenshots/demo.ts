/**
 * The project the marketing screenshots are taken of (scripts/screenshots.sh). It is plain data, built the same
 * way every time, so a shot of the same scene looks the same on any machine.
 *
 * The artwork is deliberately simple: flat shapes, a few gradients and a handful of strokes. Replace what is in
 * here with better drawings and every screenshot picks them up; nothing else knows what the picture is of.
 */
import {
  createCanvas,
  createLayer,
  createPalette,
  createProject,
  createRegion,
  DEFAULT_FPS,
  IDENTITY,
  newId,
  type Canvas,
  type DocumentState,
  type Gradient,
  type Layer,
  type PathNode,
  type SceneObject,
  type Sequence,
} from "@kinda-sketchy/document";

const INK = "#2b2230";
const common = { transform: IDENTITY, opacity: 1, visible: true, locked: false } as const;

type Point = readonly [number, number];

/** A corner, with no handles, so straight lines meet sharply. */
const corner = ([x, y]: Point): PathNode => ({ x, y, inX: 0, inY: 0, outX: 0, outY: 0 });

/** A point the outline curves through, with handles along the line between its neighbours. */
const smooth = ([x, y]: Point, [dx, dy]: Point): PathNode => ({ x, y, inX: -dx, inY: -dy, outX: dx, outY: dy });

const path = (nodes: readonly PathNode[], fill: string | Gradient, extra: Record<string, unknown> = {}): SceneObject =>
  ({
    type: "path",
    id: newId(),
    ...common,
    nodes,
    closed: true,
    holes: [],
    fill,
    stroke: null,
    strokeWidth: 1,
    ...extra,
  }) as SceneObject;

const shape = (
  type: "rect" | "ellipse" | "polygon",
  x: number,
  y: number,
  width: number,
  height: number,
  fill: string | Gradient,
  extra: Record<string, unknown> = {},
): SceneObject =>
  ({
    type,
    id: newId(),
    ...common,
    transform: [1, 0, 0, 1, x, y],
    width,
    height,
    radius: 0,
    sides: 5,
    fill,
    stroke: null,
    strokeWidth: 1,
    ...extra,
  }) as SceneObject;

const group = (name: string, children: readonly SceneObject[], extra: Record<string, unknown> = {}): SceneObject => ({
  type: "group",
  id: newId(),
  name,
  ...common,
  children,
  ...extra,
});

const linear = (from: Point, to: Point, stops: readonly (readonly [number, string])[]): Gradient => ({
  kind: "linear",
  from: { x: from[0], y: from[1] },
  to: { x: to[0], y: to[1] },
  stops: stops.map(([at, colour]) => ({ at, colour })),
});

const radial = (from: Point, to: Point, stops: readonly (readonly [number, string])[]): Gradient => ({
  ...linear(from, to, stops),
  kind: "radial",
});

const layer = (name: string, objects: readonly SceneObject[], extra: Partial<Layer> = {}): Layer => ({
  ...createLayer(name),
  objects,
  ...extra,
});

/** A ridge of hills across the canvas, drawn as one filled outline down to the bottom edge. */
function ridge(width: number, baseline: number, bottom: number, peaks: readonly Point[], fill: string | Gradient) {
  const nodes = [corner([0, bottom]), corner([0, baseline]), ...peaks.map((p) => smooth(p, [90, 0]))];
  return path([...nodes, corner([width, baseline]), corner([width, bottom])], fill);
}

/** A tree: a trunk and two canopies, as one group so it moves in one piece. */
function tree(x: number, ground: number, size: number, canopy: string, trunk: string) {
  const top = ground - size;
  return group("Tree", [
    shape("rect", x - size * 0.045, top + size * 0.45, size * 0.09, size * 0.55, trunk),
    path(
      [corner([x, top]), corner([x + size * 0.34, top + size * 0.52]), corner([x - size * 0.34, top + size * 0.52])],
      canopy,
    ),
    path(
      [
        corner([x, top + size * 0.2]),
        corner([x + size * 0.42, top + size * 0.78]),
        corner([x - size * 0.42, top + size * 0.78]),
      ],
      canopy,
    ),
  ]);
}

/** 1920 x 1080 scene: sky, moon, three ridges of hills, trees and a path running back into them. */
function forestPath(): Canvas {
  const w = 1920;
  const h = 1080;
  const sky = linear(
    [0, 0],
    [0, 760],
    [
      [0, "#1d2440"],
      [0.55, "#48406a"],
      [1, "#d98b5f"],
    ],
  );
  const road = linear(
    [0, 1080],
    [0, 700],
    [
      [0, "#8d7256"],
      [1, "#5d4f45"],
    ],
  );
  return {
    ...createCanvas(w, h),
    background: "#1d2440",
    layers: [
      layer("Sky", [
        shape("rect", 0, 0, w, h, sky),
        shape(
          "ellipse",
          1360,
          150,
          180,
          180,
          radial(
            [90, 90],
            [90, 230],
            [
              [0, "#fff4de"],
              [0.45, "#ffe9bd"],
              [1, "#ffe9bd00"],
            ],
          ),
        ),
        shape("ellipse", 1405, 195, 90, 90, "#fff6e4"),
      ]),
      layer("Far hills", [
        ridge(
          w,
          735,
          h,
          [
            [250, 640],
            [620, 700],
            [1050, 605],
            [1500, 690],
          ],
          "#5d5579",
        ),
        ridge(
          w,
          800,
          h,
          [
            [180, 735],
            [700, 790],
            [1180, 720],
            [1660, 775],
          ],
          "#45405f",
        ),
      ]),
      layer("Path", [
        path([corner([760, 820]), corner([880, 820]), smooth([1180, 1080], [-70, -120]), corner([480, 1080])], road),
      ]),
      layer("Trees", [
        tree(300, 905, 420, "#2f3f49", "#3a2f33"),
        tree(560, 870, 300, "#35474f", "#3a2f33"),
        tree(1480, 930, 470, "#2f3f49", "#3a2f33"),
        tree(1720, 880, 330, "#35474f", "#3a2f33"),
      ]),
      layer(
        "Foreground",
        [
          ridge(
            w,
            930,
            h,
            [
              [330, 905],
              [900, 950],
              [1500, 900],
            ],
            "#241f2d",
          ),
          shape(
            "ellipse",
            980,
            905,
            46,
            46,
            radial(
              [23, 23],
              [23, 70],
              [
                [0, "#ffd98a"],
                [1, "#ffd98a00"],
              ],
            ),
          ),
        ],
        { opacity: 1 },
      ),
    ],
    regions: [{ ...createRegion("Forest Path", { x: 0, y: 0, width: w, height: h }), kind: "background" as const }],
  };
}

/** 768 x 1024, see-through: a hooded figure, the kind of portrait a dialogue box shows. */
function wren(): Canvas {
  const cloak = linear(
    [0, 560],
    [0, 1024],
    [
      [0, "#4c6b74"],
      [1, "#2d4149"],
    ],
  );
  const hood = linear(
    [0, 170],
    [0, 620],
    [
      [0, "#46646f"],
      [1, "#2f464f"],
    ],
  );
  return {
    ...createCanvas(768, 1024),
    background: null,
    layers: [
      layer("Cloak", [
        path(
          [
            corner([384, 520]),
            smooth([664, 780], [28, 120]),
            corner([712, 1024]),
            corner([56, 1024]),
            smooth([104, 780], [28, -120]),
          ],
          cloak,
        ),
      ]),
      // Behind the face, and wider than it, so it frames the head instead of covering it.
      layer("Hood", [
        path(
          [
            smooth([384, 150], [150, 0]),
            smooth([606, 420], [0, 150]),
            smooth([560, 650], [-40, 24]),
            corner([208, 650]),
            smooth([162, 420], [0, -150]),
          ],
          hood,
        ),
      ]),
      layer("Face", [
        shape("ellipse", 272, 250, 224, 268, "#e8b58d"),
        // A fringe across the forehead, kept inside the face.
        path(
          [
            smooth([384, 258], [96, 0]),
            smooth([488, 346], [-26, 14]),
            smooth([384, 318], [-72, 0]),
            smooth([280, 346], [-14, -26]),
          ],
          "#8a5a46",
        ),
        shape("ellipse", 326, 396, 26, 32, INK),
        shape("ellipse", 416, 396, 26, 32, INK),
        shape("ellipse", 300, 452, 36, 20, "#d99a86"),
        shape("ellipse", 432, 452, 36, 20, "#d99a86"),
        path([smooth([384, 470], [22, 0]), corner([396, 486]), corner([372, 486])], "#c07f62"),
      ]),
      layer("Lines", [
        path([smooth([352, 504], [20, 10]), smooth([416, 504], [20, -10]), smooth([384, 520], [-20, 0])], "#b06a52"),
      ]),
    ],
    regions: [{ ...createRegion("Wren", { x: 40, y: 120, width: 688, height: 904 }), kind: "portrait" as const }],
  };
}

/** A 1024 x 512 sheet of four props, each in its own region, which is how a sprite sheet is exported. */
function props(): Canvas {
  const slot = 256;
  const at = (i: number) => i * slot;
  const lantern = group("Lantern", [
    shape("rect", at(0) + 110, 72, 36, 12, "#7b6a4e"),
    path(
      [corner([at(0) + 92, 96]), corner([at(0) + 164, 96]), corner([at(0) + 176, 184]), corner([at(0) + 80, 184])],
      radial(
        [48, 44],
        [48, 110],
        [
          [0, "#ffe6a6"],
          [1, "#e0a94f"],
        ],
      ),
    ),
    shape("rect", at(0) + 74, 184, 108, 16, "#7b6a4e"),
  ]);
  const crate = group("Crate", [
    shape("rect", at(1) + 72, 96, 112, 104, "#9a7246"),
    shape("rect", at(1) + 72, 96, 112, 16, "#b0854f"),
    {
      type: "line",
      id: newId(),
      ...common,
      x1: at(1) + 72,
      y1: 112,
      x2: at(1) + 184,
      y2: 200,
      stroke: "#6f5132",
      strokeWidth: 7,
    } as SceneObject,
  ]);
  const mushroom = group("Mushroom", [
    shape("rect", at(2) + 112, 136, 32, 64, "#efe3cd"),
    path([corner([at(2) + 56, 140]), smooth([at(2) + 128, 74], [40, 0]), corner([at(2) + 200, 140])], "#bf4a44"),
    shape("ellipse", at(2) + 92, 104, 22, 16, "#f3ded0"),
    shape("ellipse", at(2) + 142, 118, 16, 12, "#f3ded0"),
  ]);
  const potion = group("Potion", [
    shape("rect", at(3) + 116, 68, 24, 28, "#8c9aa6"),
    path(
      [
        corner([at(3) + 112, 96]),
        corner([at(3) + 144, 96]),
        smooth([at(3) + 188, 164], [0, 34]),
        smooth([at(3) + 128, 204], [-34, 0]),
        smooth([at(3) + 68, 164], [0, -34]),
      ],
      linear(
        [0, 96],
        [0, 204],
        [
          [0, "#8fd3c6"],
          [1, "#2f8f86"],
        ],
      ),
    ),
  ]);
  const made = [lantern, crate, mushroom, potion];
  const names = ["Lantern", "Crate", "Mushroom", "Potion"];
  return {
    ...createCanvas(slot * 4, 256),
    background: null,
    layers: [layer("Props", made)],
    regions: names.map((name, i) => ({
      ...createRegion(name, { x: at(i) + 48, y: 56, width: 160, height: 160 }),
      kind: "prop" as const,
      trim: true,
      pivot: { x: 80, y: 152 },
    })),
  };
}

/** 512 x 512 with a four frame sequence: a spark arcing across and fading, each frame its own group. */
function spark(): Canvas {
  // Where the spark is and how big it is in each frame, so the onion skins show the arc it travels.
  const frames: readonly (readonly [number, number, number])[] = [
    [120, 350, 0.45],
    [215, 215, 0.8],
    [320, 180, 1],
    [410, 300, 0.65],
  ];
  const groups = frames.map(([x, y, scale], i) =>
    group(`Spark ${i + 1}`, [
      shape(
        "ellipse",
        x - 110 * scale,
        y - 110 * scale,
        220 * scale,
        220 * scale,
        radial(
          [110 * scale, 110 * scale],
          [110 * scale, 220 * scale],
          [
            [0, "#fff0b8"],
            [0.4, "#ffc24d"],
            [1, "#ffc24d00"],
          ],
        ),
      ),
      shape("ellipse", x - 34 * scale, y - 34 * scale, 68 * scale, 68 * scale, "#fffbe9"),
    ]),
  );
  const sheet = layer("Spark", groups);
  const regions = groups.map((g, i) => ({
    ...createRegion(`Spark ${i + 1}`, { x: 0, y: 0, width: 512, height: 512 }),
    kind: "sprite" as const,
    scope: [g.id],
  }));
  const sequence: Sequence = {
    id: newId(),
    name: "Spark",
    fps: DEFAULT_FPS,
    loop: true,
    frames: regions.map((r) => ({ id: newId(), region: r.id })),
  };
  return {
    ...createCanvas(512, 512),
    background: null,
    layers: [sheet],
    regions,
    sequences: [sequence],
  };
}

/** The whole demo project, ready to be written out and opened. */
export function demoProject(): DocumentState {
  const made = createProject("Lantern Hollow");
  const canvases = [
    { name: "Forest Path", canvas: forestPath() },
    { name: "Wren", canvas: wren() },
    { name: "Props", canvas: props() },
    { name: "Spark", canvas: spark() },
  ];
  const palette = createPalette("Lantern Hollow");
  return {
    project: {
      ...made.project,
      canvases: canvases.map(({ name, canvas }) => ({ id: canvas.id, name })),
      palettes: [
        {
          ...palette,
          groups: [
            {
              ...palette.groups[0]!,
              name: "Dusk",
              swatches: ["#1d2440", "#45405f", "#5d5579", "#d98b5f", "#ffe9bd", "#2f3f49", "#8fd3c6", "#bf4a44"].map(
                (colour) => ({ id: newId(), colour }),
              ),
            },
          ],
        },
      ],
    },
    canvases: Object.fromEntries(canvases.map(({ canvas }) => [canvas.id, canvas])),
  };
}

/** The canvas with this name, for the scenes to open. */
export const canvasNamed = (state: DocumentState, name: string) =>
  state.project.canvases.find((c) => c.name === name)!.id;
