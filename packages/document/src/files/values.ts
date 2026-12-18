// Checking and rounding the values in a file.
import type { Extra, Matrix } from "../types";

export type Json = Record<string, unknown>;

/** A value is missing or is not what it should be. The message is shown to the user. */
export class ShapeError extends Error {}

export const isRecord = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

const number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const list = (v: unknown): v is unknown[] => Array.isArray(v);
export const is = {
  text: (v: unknown): v is string => typeof v === "string",
  flag: (v: unknown): v is boolean => typeof v === "boolean",
  number,
  positive: (v: unknown): v is number => number(v) && v >= 0,
  size: (v: unknown): v is number => number(v) && v > 0,
  share: (v: unknown): v is number => number(v) && v >= 0 && v <= 1,
  record: isRecord,
  list,
  matrix: (v: unknown): v is Matrix => list(v) && v.length === 6 && v.every(number),
  color: (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/.test(v),
};

export function field<T>(json: Json, name: string, check: (v: unknown) => v is T, usual?: T): T {
  const value = json[name];
  if (value === undefined && usual !== undefined) return usual;
  if (!check(value)) throw new ShapeError(value === undefined ? `"${name}" is missing` : `"${name}" is not valid`);
  return value;
}

const rounder = (places: number) => {
  const scale = 10 ** places;
  return (v: number) => Math.round(v * scale) / scale || 0; // never -0
};
export const px = rounder(2);
export const fine = rounder(3);
export const exact = rounder(6);

/** The fields not in `known`, or nothing. */
export function extraOf(json: Json, known: readonly string[]): { extra?: Extra } {
  const names = Object.keys(json).filter((k) => !known.includes(k));
  return names.length ? { extra: Object.fromEntries(names.sort().map((k) => [k, json[k]])) } : {};
}
