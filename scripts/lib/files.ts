import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const DATA_DIR = path.resolve(import.meta.dirname, "../../data");
export const EPISODES_DIR = path.join(DATA_DIR, "episodes");

export async function readJson<T>(file: string): Promise<T | null> {
  if (!existsSync(file)) return null;
  return JSON.parse(await readFile(file, "utf8")) as T;
}

/** 変わったときだけ書く。書いたら true */
export async function writeJsonIfChanged(file: string, value: unknown): Promise<boolean> {
  const next = JSON.stringify(value, null, 2) + "\n";
  if (existsSync(file) && (await readFile(file, "utf8")) === next) return false;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, next);
  return true;
}

export const episodeFile = (guid: string, name: string) => path.join(EPISODES_DIR, guid, name);
