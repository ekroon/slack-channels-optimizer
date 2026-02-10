import type { Credentials } from "./credentials.js";

const DEFAULT_BASE_URL = "https://slack.com/api";

export interface SlackResponse {
  ok: boolean;
  error?: string;
  response_metadata?: { next_cursor?: string };
  [key: string]: unknown;
}

export class SlackApiError extends Error {
  constructor(
    public method: string,
    public slackError: string
  ) {
    super(`Slack API error (${method}): ${slackError}`);
    this.name = "SlackApiError";
  }
}

export class SlackClient {
  private token: string;
  private cookie: string;
  private baseUrl: string;

  constructor(creds: Credentials) {
    this.token = creds.token;
    this.cookie = creds.cookie;
    this.baseUrl = DEFAULT_BASE_URL;
  }

  /** Detect Enterprise Grid and set the correct base URL */
  async init(): Promise<this> {
    const res = await this.call("auth.test");
    if (res.is_enterprise_install && res.url) {
      const url = res.url as string;
      // Use workspace-specific URL for Enterprise Grid
      this.baseUrl = url.replace(/\/$/, "") + "/api";
    }
    return this;
  }

  async call(method: string, params: Record<string, unknown> = {}): Promise<SlackResponse> {
    const body = new URLSearchParams();
    body.set("token", this.token);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null) {
        body.set(key, String(value));
      }
    }

    const res = await fetch(`${this.baseUrl}/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Cookie: `d=${this.cookie}`,
      },
      body: body.toString(),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from Slack API (${method})`);
    }

    const data = (await res.json()) as SlackResponse;
    if (!data.ok) {
      throw new SlackApiError(method, data.error ?? "unknown_error");
    }

    return data;
  }

  async callJson(method: string, payload: Record<string, unknown> = {}): Promise<SlackResponse> {
    const res = await fetch(`${this.baseUrl}/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${this.token}`,
        Cookie: `d=${this.cookie}`,
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from Slack API (${method})`);
    }

    const data = (await res.json()) as SlackResponse;
    if (!data.ok) {
      throw new SlackApiError(method, data.error ?? "unknown_error");
    }

    return data;
  }

  async paginate<T>(
    method: string,
    params: Record<string, unknown>,
    resultKey: string
  ): Promise<T[]> {
    const all: T[] = [];
    let cursor: string | undefined;

    do {
      const data = await this.call(method, { ...params, cursor, limit: 200 });
      const items = data[resultKey] as T[] | undefined;
      if (items) all.push(...items);
      cursor = data.response_metadata?.next_cursor || undefined;
    } while (cursor);

    return all;
  }
}
