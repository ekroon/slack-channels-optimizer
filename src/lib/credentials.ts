import { execSync } from "node:child_process";
import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

export interface Credentials {
  token: string;
  cookie: string;
  extractedAt: number;
}

const CACHE_DIR = join(homedir(), ".slack-optimizer");
const CACHE_FILE = join(CACHE_DIR, "credentials.json");
const CACHE_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours

const SLACK_DATA_DIR = join(
  homedir(),
  "Library",
  "Application Support",
  "Slack"
);
const LEVELDB_DIR = join(SLACK_DATA_DIR, "Local Storage", "leveldb");
const COOKIES_DB = join(SLACK_DATA_DIR, "Cookies");

function getCachedCredentials(): Credentials | null {
  if (!existsSync(CACHE_FILE)) return null;
  try {
    const data = JSON.parse(readFileSync(CACHE_FILE, "utf-8")) as Credentials;
    if (Date.now() - data.extractedAt < CACHE_TTL_MS) return data;
  } catch {
    // ignore corrupt cache
  }
  return null;
}

function cacheCredentials(creds: Credentials): void {
  mkdirSync(CACHE_DIR, { recursive: true });
  writeFileSync(CACHE_FILE, JSON.stringify(creds, null, 2), { mode: 0o600 });
}

function extractTokenFromLevelDB(): string {
  if (!existsSync(LEVELDB_DIR)) {
    throw new Error(`Slack LevelDB directory not found: ${LEVELDB_DIR}`);
  }

  const files = readdirSync(LEVELDB_DIR).filter(
    (f) => f.endsWith(".ldb") || f.endsWith(".log")
  );

  const tokens = new Set<string>();
  for (const file of files) {
    const content = readFileSync(join(LEVELDB_DIR, file));
    const str = content.toString("latin1");
    const matches = str.matchAll(/xoxc-[a-zA-Z0-9-]+/g);
    for (const m of matches) {
      tokens.add(m[0]);
    }
  }

  if (tokens.size === 0) {
    throw new Error(
      "No xoxc token found in Slack LevelDB. Is Slack Desktop installed and logged in?"
    );
  }

  // Return the longest (most recent) token
  return [...tokens].sort((a, b) => b.length - a.length)[0];
}

function getSlackSafeStorageKey(): string {
  try {
    const password = execSync(
      'security find-generic-password -w -s "Slack Safe Storage"',
      { encoding: "utf-8" }
    ).trim();
    return password;
  } catch {
    throw new Error(
      'Could not read "Slack Safe Storage" from macOS Keychain. ' +
        "Make sure Slack Desktop is installed and you approve the Keychain prompt."
    );
  }
}

function decryptCookieValue(
  encryptedValue: Buffer,
  safeStorageKey: string
): string {
  // Chromium encryption on macOS: PBKDF2 + AES-128-CBC
  const salt = "saltysalt";
  const iterations = 1003;
  const keyLength = 16;
  const iv = Buffer.alloc(16, " "); // 16 spaces

  const derivedKey = pbkdf2Sync(
    safeStorageKey,
    salt,
    iterations,
    keyLength,
    "sha1"
  );

  // Strip v10/v11 prefix
  let data = encryptedValue;
  const prefix = data.subarray(0, 3).toString("utf-8");
  if (prefix === "v10" || prefix === "v11") {
    data = data.subarray(3);
  }

  const decipher = createDecipheriv("aes-128-cbc", derivedKey, iv);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  const str = decrypted.toString("utf-8");

  // AES-CBC first block may be corrupted; find the actual cookie value
  const xoxdIndex = str.indexOf("xoxd-");
  if (xoxdIndex !== -1) {
    return str.substring(xoxdIndex);
  }

  return str;
}

function extractCookieFromDB(): string {
  if (!existsSync(COOKIES_DB)) {
    throw new Error(`Slack Cookies database not found: ${COOKIES_DB}`);
  }

  const safeStorageKey = getSlackSafeStorageKey();

  // Open read-only copy to avoid locking issues with running Slack
  const db = new Database(COOKIES_DB, { readonly: true, fileMustExist: true });
  try {
    const row = db
      .prepare(
        "SELECT encrypted_value FROM cookies WHERE host_key = '.slack.com' AND name = 'd' LIMIT 1"
      )
      .get() as { encrypted_value: Buffer } | undefined;

    if (!row) {
      throw new Error(
        "No 'd' cookie found in Slack Cookies database. Is Slack Desktop logged in?"
      );
    }

    return decryptCookieValue(row.encrypted_value, safeStorageKey);
  } finally {
    db.close();
  }
}

export async function getCredentials(
  manualToken?: string,
  manualCookie?: string
): Promise<Credentials> {
  if (manualToken && manualCookie) {
    return { token: manualToken, cookie: manualCookie, extractedAt: Date.now() };
  }

  const cached = getCachedCredentials();
  if (cached) return cached;

  const token = manualToken ?? extractTokenFromLevelDB();
  const cookie = manualCookie ?? extractCookieFromDB();

  const creds: Credentials = { token, cookie, extractedAt: Date.now() };
  cacheCredentials(creds);
  return creds;
}

export function clearCachedCredentials(): void {
  if (existsSync(CACHE_FILE)) {
    writeFileSync(CACHE_FILE, "");
  }
}
