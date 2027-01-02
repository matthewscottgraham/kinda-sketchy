import { describe, expect, it } from "vitest";
import {
  addObject,
  changedFiles,
  createDocument,
  readProject,
  renameCanvas,
  replaceFrom,
  writeProject,
} from "../index";
import { randomState, stroke } from "../testing";
import { migrate } from "./migrate";
import { slug } from "./paths";

const edit = (files: ReadonlyMap<string, string>, match: string, change: (text: string) => string | null) => {
  const out = new Map(files);
  const path = [...files.keys()].find((p) => p.includes(match))!;
  const text = change(files.get(path)!);
  if (text === null) out.delete(path);
  else out.set(path, text);
  return out;
};

describe("project files", () => {
  it("read back as the same project, and write the same bytes again", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const state = randomState(seed, true, true);
      const { files } = writeProject(state);
      const read = readProject(files);
      expect(read.problems, `seed ${seed}`).toEqual([]);
      expect(read.state).toEqual(state);
      expect(changedFiles(files, read.saved.files)).toEqual([]);
      expect(changedFiles(files, writeProject(structuredClone(read.state), read.saved.layout).files)).toEqual([]);
    }
  });

  it("change one line of one file when a stroke is added", () => {
    const state = randomState(3);
    const before = writeProject(state);
    const doc = createDocument(state);
    const canvas = Object.values(state.canvases)[0]!;
    doc.editCanvas(canvas.id, addObject(canvas.layers[0]!.id, stroke(99)));
    const changes = changedFiles(before.files, writeProject(doc.state, before.layout).files);
    expect(changes).toHaveLength(1);
    const was = before.files.get(changes[0]!.path)!;
    expect(changes[0]!.text!.startsWith(was)).toBe(true);
    expect(changes[0]!.text!.slice(was.length).match(/\n/g)).toHaveLength(1);
  });

  it("keep the mark that links the copies symmetry made", () => {
    const state = randomState(3);
    const canvas = Object.values(state.canvases)[0]!;
    const marked = { ...stroke(99), mirror: { set: "ab12cd34", at: 2 } };
    const layer = canvas.layers[0]!;
    const with1 = {
      ...state,
      canvases: {
        ...state.canvases,
        [canvas.id]: {
          ...canvas,
          layers: [{ ...layer, objects: [...layer.objects, marked] }, ...canvas.layers.slice(1)],
        },
      },
    };
    const read = readProject(writeProject(with1).files);
    expect(read.problems).toEqual([]);
    expect(read.state).toEqual(with1);
    expect([...writeProject(with1).files.values()].join("")).toContain('"mirror":["ab12cd34",2]');
  });

  it("keep fields and object types this version does not know", () => {
    const { files } = writeProject(randomState(3));
    let odd = edit(files, "project.json", (t) => t.replace('"colorSpace"', '"zebra": {"a": 1},\n  "colorSpace"'));
    odd = edit(odd, ".jsonl", (t) => `${t}{"id":"new1","type":"hologram","beam":[1,2]}\n`);
    const read = readProject(odd);
    expect(read.problems).toEqual([]);
    const again = [...writeProject(read.state).files.values()].join("");
    expect(again).toContain('"zebra": {"a":1}');
    expect(again).toContain('{"id":"new1","type":"hologram","beam":[1,2]}');
  });

  it("keep fields this version does not know in regions and export settings", () => {
    const { files } = writeProject(randomState(3));
    const odd = edit(files, "canvas.json", (t) =>
      t
        .replace(/"regions": \[\n    \{/, '"regions": [\n    {"glow":true,')
        .replace(/"export": \{/, '"export": {"dither":"big",'),
    );
    const read = readProject(odd);
    expect(read.problems).toEqual([]);
    const again = [...writeProject(read.state).files.values()].join("");
    expect(again).toContain('"glow":true');
    expect(again).toContain('"dither":"big"');
  });

  it("keep a profile and only the export settings changed from it", () => {
    const state = randomState(3);
    const [id, canvas] = Object.entries(state.canvases)[0]!;
    const sprites = {
      profile: "sprites",
      padding: 4,
      extrude: 0,
      powerOfTwo: true,
      kinds: ["sprite", "prop"],
    } as const;
    const changed = { ...state, canvases: { ...state.canvases, [id]: { ...canvas, export: sprites } } };
    const { files } = writeProject(changed);
    const read = readProject(files);
    expect(read.problems).toEqual([]);
    expect(read.state.canvases[id]!.export).toEqual(sprites);
    const bad = edit(files, "canvas.json", (t) => t.replace('"kinds":["sprite","prop"]', '"kinds":["dragon"]'));
    expect(
      readProject(bad)
        .problems.map((p) => p.message)
        .join(),
    ).toContain('"kinds" is not valid');
  });

  it("reads a region's place in a packed picture back as it was, and refuses a broken one", () => {
    const state = randomState(3);
    const [id, canvas] = Object.entries(state.canvases).find(([, c]) => c.regions.length)!;
    const regions = canvas.regions.map((r, i) => (i === 0 ? { ...r, place: { page: 2, x: 16, y: 32 } } : r));
    const { files } = writeProject({ ...state, canvases: { ...state.canvases, [id]: { ...canvas, regions } } });
    const read = readProject(files);
    expect(read.problems).toEqual([]);
    expect(read.state.canvases[id]!.regions[0]!.place).toEqual({ page: 2, x: 16, y: 32 });
    // A region with no place of its own writes no "place" field at all.
    expect(read.state.canvases[id]!.regions[1]).toEqual(canvas.regions[1]);
    const bad = edit(files, "canvas.json", (t) => t.replace('"place":[2,16,32]', '"place":[2,16]'));
    expect(
      readProject(bad)
        .problems.map((p) => p.message)
        .join(),
    ).toContain('"place" is not valid');
  });

  it("read a region's kind and a canvas's default kind back as they were", () => {
    const state = randomState(3);
    const [id, canvas] = Object.entries(state.canvases).find(([, c]) => c.regions.length)!;
    const regions = canvas.regions.map((r, i) => (i === 0 ? { ...r, kind: "background" as const } : r));
    const changed = {
      ...state,
      canvases: {
        ...state.canvases,
        [id]: { ...canvas, regions, export: { profile: "images", defaultKind: "prop" as const } },
      },
    };
    const { files } = writeProject(changed);
    const read = readProject(files);
    expect(read.problems).toEqual([]);
    expect(read.state.canvases[id]!.regions[0]!.kind).toBe("background");
    expect(read.state.canvases[id]!.export.defaultKind).toBe("prop");
    // A region of no kind of its own writes no "kind" field at all.
    expect(read.state.canvases[id]!.regions[1]).toEqual(canvas.regions[1]);
    const bad = edit(files, "canvas.json", (t) => t.replace('"kind":"background"', '"kind":"dragon"'));
    expect(
      readProject(bad)
        .problems.map((p) => p.message)
        .join(),
    ).toContain('"kind" is not valid');
  });

  it("read canvas groups back as they were, and write no field when there are none", () => {
    const state = randomState(3);
    const grouped = {
      ...state,
      project: {
        ...state.project,
        groups: [
          { id: "g3x01", name: "Wren" },
          { id: "g3x02", name: "Forest Path" },
        ],
        canvases: state.project.canvases.map((c, i) => (i === 0 ? { ...c, group: "g3x02" } : c)),
      },
    };
    const { files } = writeProject(grouped);
    const read = readProject(files);
    expect(read.problems).toEqual([]);
    expect(read.state.project.groups).toEqual(grouped.project.groups);
    expect(read.state.project.canvases[0]!.group).toBe("g3x02");
    expect(read.state.project.canvases.slice(1).every((c) => c.group === undefined)).toBe(true);
    // A project with no groups says nothing about them.
    expect(writeProject(state).files.get("project.json")).not.toContain("groups");
    // A damaged project.json is refused outright, as it is for every other field in it.
    expect(() =>
      readProject(edit(files, "project.json", (t) => t.replace('"group":"g3x02"', '"group":"not an id"'))),
    ).toThrow('"group" is not valid');
  });

  it("read a perspective back as it was, and leave the field out when there is none", () => {
    const state = randomState(3);
    const first = Object.values(state.canvases)[0]!;
    const perspective = {
      horizon: 540,
      points: [
        { id: "v3x01", x: -400, colour: "#e05252" },
        { id: "v3x02", x: 2300 },
        { id: "v3x03", x: 960, y: 3000, colour: "#5a86e0" },
      ],
      rays: 18,
      opacity: 0.4,
      snap: false,
      locked: true,
    };
    const withOne = {
      ...state,
      canvases: { ...state.canvases, [first.id]: { ...first, perspective } },
    };
    const { files } = writeProject(withOne);
    const read = readProject(files);
    expect(read.problems).toEqual([]);
    expect(read.state.canvases[first.id]!.perspective).toEqual(perspective);
    // Every other canvas has none, and writes no "perspective" field at all.
    const others = [...files].filter(([p]) => p.endsWith("canvas.json") && !files.get(p)!.includes('"horizon"'));
    expect(others.length).toBe(Object.keys(state.canvases).length - 1);
    expect(others.every(([, t]) => !t.includes("perspective"))).toBe(true);
  });

  it("refuse a perspective with no vanishing points", () => {
    const state = randomState(3);
    const first = Object.values(state.canvases)[0]!;
    const { files } = writeProject({
      ...state,
      canvases: {
        ...state.canvases,
        [first.id]: {
          ...first,
          perspective: {
            horizon: 10,
            points: [{ id: "v3x01", x: 5 }],
            rays: 12,
            opacity: 0.5,
            snap: true,
            locked: false,
          },
        },
      },
    });
    const read = readProject(edit(files, "canvas.json", (t) => t.replace(/"points":\s*\[\[.*?\]\]/s, '"points": []')));
    expect(read.problems.map((p) => p.message).join()).toContain("one to three points");
  });

  it("refuse a region that is not in whole pixels", () => {
    const { files } = writeProject(randomState(3));
    const read = readProject(
      edit(files, "canvas.json", (t) => t.replace(/("regions": \[\n    \{.*?"x":)\d+/, "$11.5")),
    );
    expect(read.problems.map((p) => p.message).join()).toContain('"x" is not valid');
  });

  it("keep a folder name changed by hand until the canvas is renamed in the app", () => {
    const { files } = writeProject(randomState(3));
    const folder = /canvases\/([^/]+)/.exec([...files.keys()].find((p) => p.startsWith("canvases/"))!)![1]!;
    const id = folder.split("--")[1]!;
    const moved = new Map([...files].map(([p, t]) => [p.replace(folder, `my-own-name--${id}`), t]));
    const read = readProject(moved);
    expect(changedFiles(moved, writeProject(read.state, read.saved.layout).files)).toEqual([]);

    const doc = createDocument(read.state);
    doc.editProject(renameCanvas(id, "Café Noir"));
    const changes = changedFiles(read.saved.files, writeProject(doc.state, read.saved.layout).files);
    expect(changes.filter((c) => c.text === null).every((c) => c.path.includes("my-own-name"))).toBe(true);
    expect(changes.some((c) => c.path === `canvases/cafe-noir--${id}/canvas.json`)).toBe(true);
  });

  it("keep palettes in their own files, in the project's order", () => {
    const state = randomState(3);
    const { files } = writeProject(state);
    const palettes = [...files.keys()].filter((p) => p.startsWith("palettes/"));
    expect(palettes).toHaveLength(state.project.palettes.length);
    expect(readProject(files).state.project.palettes).toEqual(state.project.palettes);
    const missing = new Map([...files].filter(([p]) => p !== palettes[0]));
    expect(readProject(missing).problems).toEqual([
      { file: `palettes/${state.project.palettes[0]!.id}`, message: "is listed in the project but missing" },
    ]);
  });

  it("read the same with Windows line endings", () => {
    const state = randomState(5);
    const files = new Map([...writeProject(state).files].map(([p, t]) => [p, t.replaceAll("\n", "\r\n")]));
    expect(readProject(files).state).toEqual(state);
  });
});

describe("damaged projects", () => {
  const { files } = writeProject(randomState(3));
  const problems = (match: string, change: (text: string) => string | null) =>
    readProject(edit(files, match, change)).problems.map((p) => `${p.line ?? ""} ${p.message}`.trim());

  it.each([
    [
      "a merge conflict in a layer",
      ".jsonl",
      (t: string) => `<<<<<<< HEAD\n${t}`,
      "1 has a Git merge conflict to resolve",
    ],
    ["a cut-off line", ".jsonl", (t: string) => t.slice(0, 30), "1 is not valid JSON"],
    ["a missing layer", ".jsonl", () => null, "is a layer file that is missing"],
    ["a missing canvas", "canvas.json", () => null, "is listed in the project but missing"],
    ["a bad number", "canvas.json", (t: string) => t.replace(/"width": \d+/, '"width": -4'), '"width" is not valid'],
    [
      "an object in no known group",
      ".jsonl",
      (t: string) => `${t}{"id":"a1","type":"group","in":"gone"}\n`,
      "is in a group that is not here",
    ],
    ["a repeated object", ".jsonl", (t: string) => t + t.split("\n")[0], "repeats the ID"],
  ])("report %s and still open", (_, match, change, message) => {
    expect(problems(match, change).join("\n")).toContain(message);
  });

  it("report two folders for one canvas", () => {
    const [path, text] = [...files].find(([p]) => p.endsWith("canvas.json"))!;
    const copy = path.replace(/canvases\/.*--/, "canvases/copy--");
    expect(readProject(new Map([...files, [copy, text]])).problems[0]!.message).toContain("has the same ID as");
  });

  it("refuse a folder with no usable project.json, and say why", () => {
    expect(() => readProject(new Map())).toThrow("not a Kinda Sketchy project");
    expect(() => readProject(edit(files, "project.json", (t) => `<<<<<<< a\n${t}`))).toThrow("merge conflict");
    expect(() => readProject(edit(files, "project.json", (t) => t.replace('"version": 1', '"version": "x"')))).toThrow(
      "version",
    );
  });
});

describe("versions", () => {
  it("open a project from a newer app and mark it", () => {
    const { files } = writeProject(randomState(3));
    const read = readProject(edit(files, "project.json", (t) => t.replace('"version": 1', '"version": 2')));
    expect(read.newer).toBe(true);
    expect(read.state.project.canvases.length).toBeGreaterThan(0);
  });

  it("run each step in turn", () => {
    const add = (mark: string) => (f: ReadonlyMap<string, string>) => new Map([["a", f.get("a") + mark]]);
    const steps = { 1: add("2"), 2: add("3") };
    expect(migrate(new Map([["a", "1"]]), 1, steps, 3).get("a")).toBe("123");
    expect(() => migrate(new Map(), 1, {}, 2)).toThrow("version 1");
  });
});

it("names files safely", () => {
  expect(slug("  Giuseppe: walk/left! ")).toBe("giuseppe-walk-left");
  expect(slug("Été")).toBe("ete");
  expect(slug("漢字")).toBe("untitled");
  expect(slug("a".repeat(90))).toHaveLength(40);
});

it("replaces another version of a project without moving its folders or touching other files", () => {
  const state = randomState(3);
  const mine = writeProject(state);
  const theirs = new Map([...mine.files].map(([p, t]) => [p.replace(/canvases\/.*?--/, "canvases/theirs--"), `${t} `]));
  theirs.set("canvases/extra--zz/canvas.json", "{}").set("canvases/notes.json", "{}");
  const from = replaceFrom(theirs, mine.layout);
  const changes = changedFiles(from.files, writeProject(state, from.layout).files);
  expect(changes.filter((c) => c.text === null).map((c) => c.path)).toEqual(["canvases/extra--zz/canvas.json"]);
  expect(changes).toHaveLength(mine.files.size + 1);
});

describe("the saved sample of version 1", () => {
  const raw = import.meta.glob<string>("../../fixtures/v1/**/*.{json,jsonl}", {
    query: "?raw",
    import: "default",
    eager: true,
  });
  const files = new Map(Object.entries(raw).map(([path, text]) => [path.replace("../../fixtures/v1/", ""), text]));

  // If this fails, projects saved by released versions would change. Add a new version with a migration instead.
  it("still opens, and still saves as the same bytes", () => {
    const read = readProject(files);
    expect(read.problems).toEqual([]);
    expect(read.state).toEqual(randomState(3, false));
    expect(changedFiles(files, writeProject(randomState(3, false)).files)).toEqual([]);
  });
});

describe("guides with an angle", () => {
  it("goes out and comes back, and a guide written before angles reads as straight", () => {
    const guides = [
      { id: "u1", axis: "x" as const, at: 100, angle: 30 },
      { id: "u2", axis: "y" as const, at: 40 },
    ];
    const state = randomState(5, false);
    const id = Object.keys(state.canvases)[0]!;
    const made = { ...state, canvases: { ...state.canvases, [id]: { ...state.canvases[id]!, guides } } };
    const read = readProject(writeProject(made).files);
    expect(read.problems).toEqual([]);
    expect(read.state.canvases[id]!.guides).toEqual(guides);
    // An angle outside what a guide allows is brought back inside it rather than refused.
    const wild = writeProject({
      ...state,
      canvases: { ...state.canvases, [id]: { ...state.canvases[id]!, guides: [{ ...guides[0]!, angle: 130 }] } },
    });
    expect(readProject(wild.files).state.canvases[id]!.guides[0]!.angle).toBe(89);
  });
});
