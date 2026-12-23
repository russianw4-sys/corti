import fs from 'node:fs';
import path from 'node:path';
import { parseSystemYaml } from '../configurator/yamlParser';
import {
  systemBundleSchema,
  type CortizoSystemBundle,
} from './systemBundleSchema';

/**
 * Node.js loader datových balíků `systems/<id>/bundle.yaml`.
 * Oddělen od prohlížečového kódu, aby webový bundle netahal `node:fs`.
 */
export interface LoadedSystemBundleResult {
  readonly ok: boolean;
  readonly systemId: string;
  readonly filePath: string;
  readonly bundle: CortizoSystemBundle | null;
  readonly errors: readonly string[];
}

export function loadSystemBundleFromFile(filePath: string): LoadedSystemBundleResult {
  const systemId = path.basename(path.dirname(filePath));
  if (!fs.existsSync(filePath)) {
    return {
      ok: false,
      systemId,
      filePath,
      bundle: null,
      errors: [`Soubor datového balíku neexistuje: ${filePath}`],
    };
  }
  const rawText = fs.readFileSync(filePath, 'utf8');
  const parsed = parseSystemYaml(rawText);
  if (!parsed.ok) {
    return {
      ok: false,
      systemId,
      filePath,
      bundle: null,
      errors: [parsed.issue.message_cs],
    };
  }
  const res = systemBundleSchema.safeParse(parsed.data);
  if (!res.success) {
    return {
      ok: false,
      systemId,
      filePath,
      bundle: null,
      errors: res.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
    };
  }
  return {
    ok: true,
    systemId: res.data.id,
    filePath,
    bundle: res.data,
    errors: [],
  };
}

export function loadAllSystemBundlesFromDir(
  systemsDir = path.resolve(process.cwd(), 'systems'),
): readonly LoadedSystemBundleResult[] {
  if (!fs.existsSync(systemsDir)) return [];
  const entries = fs.readdirSync(systemsDir, { withFileTypes: true });
  const results: LoadedSystemBundleResult[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const bundlePath = path.join(systemsDir, entry.name, 'bundle.yaml');
    if (!fs.existsSync(bundlePath)) continue;
    results.push(loadSystemBundleFromFile(bundlePath));
  }
  return results.sort((a, b) => a.systemId.localeCompare(b.systemId));
}
