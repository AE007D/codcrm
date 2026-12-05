import { NextRequest, NextResponse } from "next/server";

const BASE = "https://eagleexpress.site/api";

type EagleBody = {
  action?: string;
  apiToken?: string;
  [key: string]: unknown;
};

const ENDPOINTS: Record<string, { path: string; method: "GET" | "POST" }> = {
  add: { path: "/client/post/colis/add-colis", method: "POST" },
  list: { path: "/colis/list-coli", method: "GET" },
  pickupList: { path: "/client/colis/list-colis-ramassage/", method: "GET" },
  track: { path: "/client/colis/track", method: "GET" },
  cities: { path: "/client/villes", method: "GET" },
  statuses: { path: "/client/list-status", method: "GET" },
};

export async function POST(request: NextRequest) {
  let body: EagleBody;
  try {
    body = await request.json() as EagleBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { action, apiToken, ...params } = body;
  const endpoint = ENDPOINTS[String(action ?? "")];
  if (!endpoint) return NextResponse.json({ error: `Unknown action: ${String(action ?? "")}` }, { status: 400 });
  if (!apiToken?.trim()) return NextResponse.json({ error: "Eagle Express API token is required" }, { status: 401 });

  const headers: Record<string, string> = {
    Accept: "application/json",
    "api-Token": apiToken.trim(),
  };
  let url = `${BASE}${endpoint.path}`;
  let requestBody: URLSearchParams | undefined;

  if (endpoint.method === "GET") {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (action === "track" && key === "code") continue;
      if (value !== undefined && value !== null && value !== "") query.set(key, String(value));
    }
    if (action === "track") url += `/${encodeURIComponent(String(params.code ?? ""))}`;
    const queryString = query.toString();
    if (queryString) url += `?${queryString}`;
  } else {
    headers["Content-Type"] = "application/x-www-form-urlencoded;charset=UTF-8";
    requestBody = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") requestBody.set(key, String(value));
    }
  }

  try {
    const response = await fetch(url, {
      method: endpoint.method,
      headers,
      body: requestBody,
      cache: "no-store",
    });
    const text = await response.text();
    let data: unknown;
    try { data = JSON.parse(text); } catch { data = { message: text, raw: true }; }
    return NextResponse.json(data, { status: response.ok ? 200 : response.status });
  } catch (error) {
    return NextResponse.json({ error: String(error) }, { status: 502 });
  }
}
