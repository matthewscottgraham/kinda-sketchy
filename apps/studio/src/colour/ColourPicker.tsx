// Choosing a colour: a square for saturation and brightness, strips for hue and see-through, and typed values in
// HEX, RGB or HSL. Recent colours and the project's palettes sit underneath.
import {
  formatColour,
  hslToRgb,
  hsvToRgb,
  parseColour,
  readHex,
  rgbToHsl,
  rgbToHsv,
  type Hsv,
} from "@kinda-sketchy/geometry";
import { Popover, Segmented } from "@kinda-sketchy/ui";
import { createContext, useContext, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { useStore } from "zustand";
import type { RecentColours } from "./recent";

/** A named group of colours to pick from, such as one group of a palette. */
export interface SwatchGroup {
  key: string;
  name: string;
  swatches: readonly { colour: string; name?: string }[];
}

export interface ColourSources {
  recent: RecentColours;
  groups: readonly SwatchGroup[];
}

export const ColourSourcesContext = createContext<ColourSources | null>(null);

type Mode = "hex" | "rgb" | "hsl";
let lastMode: Mode = "hex";

/** A small square of a colour, with squares behind it when it is see-through. */
export function Chip({ colour, size = 18 }: { colour: string | null; size?: number }) {
  return (
    <span className={`colour-chip${colour === null ? " none" : ""}`} style={{ width: size, height: size }}>
      {colour !== null && <span style={{ background: colour }} />}
    </span>
  );
}

/** Follows a drag inside an element, giving 0 to 1 across and down. */
function useDrag(onMove: (x: number, y: number) => void) {
  return {
    onPointerDown(e: PointerEvent<HTMLElement>) {
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      const at = (ev: { clientX: number; clientY: number }) => {
        const r = el.getBoundingClientRect();
        const clamp = (v: number) => Math.max(0, Math.min(1, v));
        onMove(clamp((ev.clientX - r.left) / r.width), clamp((ev.clientY - r.top) / r.height));
      };
      at(e);
      const move = (ev: globalThis.PointerEvent) => at(ev);
      const up = () => {
        el.removeEventListener("pointermove", move);
        el.removeEventListener("pointerup", up);
        el.removeEventListener("pointercancel", up);
      };
      el.addEventListener("pointermove", move);
      el.addEventListener("pointerup", up);
      el.addEventListener("pointercancel", up);
    },
  };
}

function NumberBox({
  label,
  value,
  max,
  onChange,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="colour-number">
      <input
        type="number"
        aria-label={label}
        min={0}
        max={max}
        step={1}
        value={Math.round(value)}
        onChange={(e) => {
          const v = e.target.valueAsNumber;
          if (Number.isFinite(v)) onChange(Math.max(0, Math.min(max, v)));
        }}
      />
      <span aria-hidden>{label[0]}</span>
    </label>
  );
}

/** Typing replaces the colour only once it reads as one, so a half-typed value never jumps the colour about. */
function HexBox({ colour, onChange }: { colour: string; onChange: (c: string) => void }) {
  const [text, setText] = useState(colour);
  const [focused, setFocused] = useState(false);
  const shown = focused ? text : colour;
  return (
    <input
      className="colour-hex"
      aria-label="HEX"
      spellCheck={false}
      value={shown}
      onFocus={() => {
        setText(colour);
        setFocused(true);
      }}
      onBlur={() => setFocused(false)}
      onChange={(e) => {
        setText(e.target.value);
        const read = readHex(e.target.value);
        if (read) onChange(read);
      }}
    />
  );
}

export function ColourPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const rgba = parseColour(value);
  // Hue and saturation are kept apart from the colour, so dragging through grey or black does not lose them.
  const [hsv, setHsv] = useState<Hsv>(() => rgbToHsv(rgba));
  const [shownFor, setShownFor] = useState(value);
  if (value !== shownFor) {
    // The colour changed from outside, or came back from a change made here. Only the first moves the knobs.
    setShownFor(value);
    if (formatColour(hsvToRgb(hsv, rgba.a)) !== value) {
      const next = rgbToHsv(rgba);
      setHsv({ h: next.s === 0 || next.v === 0 ? hsv.h : next.h, s: next.v === 0 ? hsv.s : next.s, v: next.v });
    }
  }
  const [mode, setMode] = useState<Mode>(lastMode);
  const sources = useContext(ColourSourcesContext);
  const recent = useStore(sources?.recent.store ?? EMPTY, (s) => s);

  const send = onChange;
  const fromHsv = (next: Hsv) => {
    setHsv(next);
    send(formatColour(hsvToRgb(next, rgba.a)));
  };
  const fromColour = (c: string) => {
    const next = rgbToHsv(parseColour(c));
    setHsv((h) => ({ h: next.s === 0 ? h.h : next.h, s: next.s, v: next.v }));
    send(c);
  };

  const square = useDrag((x, y) => fromHsv({ h: hsv.h, s: x, v: 1 - y }));
  const hue = useDrag((x) => fromHsv({ ...hsv, h: x * 360 }));
  const alpha = useDrag((x) => send(formatColour({ ...rgba, a: x })));
  const hueColour = formatColour(hsvToRgb({ h: hsv.h, s: 1, v: 1 }));
  const opaque = formatColour({ ...rgba, a: 1 });
  const hsl = rgbToHsl(rgba);

  const swatches = (key: string, name: string, list: readonly { colour: string; name?: string }[]) =>
    list.length > 0 && (
      <div className="colour-swatches" key={key}>
        <span className="colour-swatches-name">{name}</span>
        <div>
          {list.map((s, i) => (
            <button
              key={`${s.colour}-${i}`}
              type="button"
              className={`colour-swatch${s.colour === value ? " on" : ""}`}
              title={s.name ? `${s.name} ${s.colour}` : s.colour}
              aria-label={s.name ?? s.colour}
              onClick={() => fromColour(s.colour)}
            >
              <Chip colour={s.colour} size={16} />
            </button>
          ))}
        </div>
      </div>
    );

  return (
    <div className="colour-picker">
      <div
        className="colour-square"
        role="slider"
        aria-label="Saturation and brightness"
        aria-valuetext={`saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`}
        aria-valuenow={Math.round(hsv.v * 100)}
        tabIndex={0}
        style={{ background: hueColour }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.01;
          const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
          };
          const m = moves[e.key];
          if (!m) return;
          e.preventDefault();
          const clamp = (v: number) => Math.max(0, Math.min(1, v));
          fromHsv({ h: hsv.h, s: clamp(hsv.s + m[0]), v: clamp(hsv.v + m[1]) });
        }}
        {...square}
      >
        <span className="colour-square-knob" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }} />
      </div>
      <div
        className="colour-strip hue"
        role="slider"
        aria-label="Hue"
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        tabIndex={0}
        onKeyDown={(e) => {
          const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!d) return;
          e.preventDefault();
          fromHsv({ ...hsv, h: (hsv.h + d * (e.shiftKey ? 10 : 1) + 360) % 360 });
        }}
        {...hue}
      >
        <span className="colour-strip-knob" style={{ left: `${(hsv.h / 360) * 100}%` }} />
      </div>
      <div
        className="colour-strip alpha"
        role="slider"
        aria-label="Opacity"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(rgba.a * 100)}
        tabIndex={0}
        onKeyDown={(e) => {
          const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!d) return;
          e.preventDefault();
          send(formatColour({ ...rgba, a: Math.max(0, Math.min(1, rgba.a + d * (e.shiftKey ? 0.1 : 0.01))) }));
        }}
        {...alpha}
      >
        <span style={{ background: `linear-gradient(to right, transparent, ${opaque})` }} />
        <span className="colour-strip-knob" style={{ left: `${rgba.a * 100}%` }} />
      </div>
      <div className="colour-values">
        <Segmented
          label="Colour values"
          value={mode}
          options={[
            { value: "hex", label: "HEX" },
            { value: "rgb", label: "RGB" },
            { value: "hsl", label: "HSL" },
          ]}
          onChange={(m) => setMode((lastMode = m))}
        />
        <div className="colour-fields">
          {mode === "hex" && <HexBox colour={value} onChange={fromColour} />}
          {mode === "rgb" &&
            (["r", "g", "b"] as const).map((k) => (
              <NumberBox
                key={k}
                label={{ r: "Red", g: "Green", b: "Blue" }[k]}
                value={rgba[k]}
                max={255}
                onChange={(v) => fromColour(formatColour({ ...rgba, [k]: v }))}
              />
            ))}
          {mode === "hsl" &&
            (["h", "s", "l"] as const).map((k) => (
              <NumberBox
                key={k}
                label={{ h: "Hue", s: "Saturation", l: "Lightness" }[k]}
                value={hsl[k]}
                max={k === "h" ? 360 : 100}
                onChange={(v) => fromColour(formatColour(hslToRgb({ ...hsl, [k]: v }, rgba.a)))}
              />
            ))}
          <label className="colour-number">
            <input
              type="number"
              aria-label="Opacity"
              min={0}
              max={100}
              step={1}
              value={Math.round(rgba.a * 100)}
              onChange={(e) => {
                const v = e.target.valueAsNumber;
                if (Number.isFinite(v)) send(formatColour({ ...rgba, a: Math.max(0, Math.min(100, v)) / 100 }));
              }}
            />
            <span aria-hidden>%</span>
          </label>
        </div>
      </div>
      {swatches(
        "recent",
        "Recent",
        recent.map((colour) => ({ colour })),
      )}
      {sources?.groups.map((g) => swatches(g.key, g.name, g.swatches))}
    </div>
  );
}

const EMPTY = {
  getState: () => [] as readonly string[],
  subscribe: () => () => {},
} as unknown as RecentColours["store"];

/**
 * A colour swatch that opens the picker. `onChange` runs on every change while picking. The colour joins the recent
 * colours when the picker closes, and `onDone` runs then, which is where an undo step can end.
 */
export function ColourField({
  label,
  value,
  onChange,
  onOpen,
  onDone,
  children,
}: {
  label: string;
  value: string | null;
  onChange: (c: string) => void;
  onOpen?: () => void;
  onDone?: () => void;
  children?: ReactNode;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const sources = useContext(ColourSourcesContext);
  const picked = useRef<string | null>(null);
  const close = () => {
    setAnchor(null);
    if (picked.current) sources?.recent.remember(picked.current);
    picked.current = null;
    onDone?.();
  };
  return (
    <>
      <button
        type="button"
        className="colour-field"
        aria-label={label}
        aria-expanded={anchor !== null}
        title={value ?? "None"}
        onClick={(e) => {
          if (anchor) return close();
          onOpen?.();
          setAnchor(e.currentTarget);
        }}
      >
        <Chip colour={value} />
        {children}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close}>
          <ColourPicker
            value={value ?? "#000000"}
            onChange={(c) => {
              picked.current = c;
              onChange(c);
            }}
          />
        </Popover>
      )}
    </>
  );
}
