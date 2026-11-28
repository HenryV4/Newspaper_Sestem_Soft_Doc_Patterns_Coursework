import type { Request } from 'express';
import { badRequest } from '../domain/errors';

export type Json = Record<string, unknown>;

export function bodyOf(req: Request): Json {
  const b = req.body as unknown;
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw badRequest('A JSON object body is required');
  return b as Json;
}

export function asInt(v: unknown, name: string): number {
  const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
  if (!Number.isInteger(n)) throw badRequest(`${name} must be an integer`);
  return n;
}

export function optInt(v: unknown, name: string): number | undefined {
  return v === undefined || v === null || v === '' ? undefined : asInt(v, name);
}

export function asNumber(v: unknown, name: string): number {
  const n = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
  if (!Number.isFinite(n)) throw badRequest(`${name} must be a number`);
  return n;
}

export function asStr(v: unknown, name: string, max = 5000): string {
  if (typeof v !== 'string' || !v.trim()) throw badRequest(`${name} is required`);
  if (v.length > max) throw badRequest(`${name} is too long (max ${max})`);
  return v;
}

export function optStr(v: unknown, name: string, max = 5000): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'string') throw badRequest(`${name} must be a string`);
  if (v.length > max) throw badRequest(`${name} is too long (max ${max})`);
  return v;
}

export function optBool(v: unknown): boolean | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (v === true || v === 'true' || v === '1' || v === 1) return true;
  if (v === false || v === 'false' || v === '0' || v === 0) return false;
  throw badRequest('Expected a boolean value');
}

export function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw badRequest(`${name} must be one of: ${allowed.join(', ')}`);
  }
  return v as T;
}

export function optOneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T | undefined {
  return v === undefined || v === '' ? undefined : oneOf(v, allowed, name);
}

export function intArray(v: unknown, name: string): number[] {
  if (!Array.isArray(v)) throw badRequest(`${name} must be an array`);
  return v.map((x) => asInt(x, name));
}

export const q = (req: Request, key: string): unknown => {
  const v = req.query[key];
  return Array.isArray(v) ? v[0] : v;
};
