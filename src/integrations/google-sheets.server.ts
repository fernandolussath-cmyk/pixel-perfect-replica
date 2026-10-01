/**
 * Server-only Google Sheets data adapter for Bazar do Bie.
 *
 * Never import this module from browser components. Keep service-account
 * credentials in server environment variables only.
 */
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

type ServiceAccountToken = { accessToken: string; expiresAt: number };
let tokenCache: ServiceAccountToken | null = null;

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(
      `Google Sheets is not configured: missing server environment variable ${name}. Configure it in the hosting environment; never place service-account credentials in frontend variables.`,
    );
  }
  return value;
}

function base64Url(input: string | Uint8Array): string {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function pemToDer(pem: string): ArrayBuffer {
  const normalized = pem.replace(/\\n/g, "\n");
  const base64 = normalized
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s/g, "");
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

async function getAccessToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) {
    return tokenCache.accessToken;
  }

  const email = requiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const privateKey = requiredEnv("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(JSON.stringify({
    iss: email,
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${claims}`;
  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToDer(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(unsigned),
  );
  const assertion = `${unsigned}.${base64Url(new Uint8Array(signature))}`;
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const body = await response.json() as { access_token?: string; expires_in?: number; error_description?: string };
  if (!response.ok || !body.access_token) {
    throw new Error(body.error_description || "Não foi possível autenticar no Google Sheets.");
  }
  tokenCache = {
    accessToken: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return body.access_token;
}

function spreadsheetId(): string {
  return requiredEnv("GOOGLE_SHEETS_SPREADSHEET_ID");
}

function quoteTab(tab: string): string {
  if (!/^[\p{L}\p{N}_ -]{1,100}$/u.test(tab)) {
    throw new Error("Nome de separador inválido.");
  }
  return `'${tab.replace(/'/g, "''")}'`;
}

async function sheetsRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getAccessToken();
  const response = await fetch(`${SHEETS_API}/${encodeURIComponent(spreadsheetId())}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...init.headers,
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) as T & { error?: { message?: string } } : ({} as T);
  if (!response.ok) {
    const message = (body as { error?: { message?: string } }).error?.message;
    throw new Error(message || `Google Sheets API respondeu com HTTP ${response.status}.`);
  }
  return body as T;
}

export async function getSheetValues(tab: string, range = "A:ZZ"): Promise<string[][]> {
  const result = await sheetsRequest<{ values?: unknown[][] }>(
    `/values/${encodeURIComponent(`${quoteTab(tab)}!${range}`)}`,
  );
  return (result.values ?? []).map((row) => row.map((value) => value == null ? "" : String(value)));
}

export async function appendSheetRows(tab: string, rows: unknown[][]): Promise<void> {
  if (!rows.length) return;
  await sheetsRequest(
    `/values/${encodeURIComponent(`${quoteTab(tab)}!A:ZZ`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    { method: "POST", body: JSON.stringify({ majorDimension: "ROWS", values: rows }) },
  );
}

export async function updateSheetRow(tab: string, rowNumber: number, values: unknown[]): Promise<void> {
  if (!Number.isInteger(rowNumber) || rowNumber < 2) {
    throw new Error("Linha de atualização inválida.");
  }
  await sheetsRequest(
    `/values/${encodeURIComponent(`${quoteTab(tab)}!A${rowNumber}:ZZ${rowNumber}`)}?valueInputOption=RAW`,
    { method: "PUT", body: JSON.stringify({ majorDimension: "ROWS", values: [values] }) },
  );
}

export async function deleteSheetRow(tab: string, rowNumber: number): Promise<void> {
  if (!Number.isInteger(rowNumber) || rowNumber < 2) {
    throw new Error("Linha de remoção inválida.");
  }
  const metadata = await sheetsRequest<{ sheets?: { properties?: { sheetId?: number; title?: string } }[] }>(
    "?fields=sheets.properties(sheetId,title)",
  );
  const sheet = metadata.sheets?.find((item) => item.properties?.title === tab);
  if (sheet?.properties?.sheetId == null) throw new Error(`Separador ${tab} não encontrado.`);
  await sheetsRequest(":batchUpdate", {
    method: "POST",
    body: JSON.stringify({
      requests: [{
        deleteDimension: {
          range: {
            sheetId: sheet.properties.sheetId,
            dimension: "ROWS",
            startIndex: rowNumber - 1,
            endIndex: rowNumber,
          },
        },
      }],
    }),
  });
}

export async function ensureBazarSheetTabs(schema: Record<string, string[]>): Promise<void> {
  const metadata = await sheetsRequest<{ sheets?: { properties?: { sheetId?: number; title?: string } }[] }>(
    "?fields=sheets.properties(sheetId,title)",
  );
  const existing = new Set((metadata.sheets ?? []).map((sheet) => sheet.properties?.title).filter(Boolean));
  const missing = Object.keys(schema).filter((tab) => !existing.has(tab));
  if (missing.length) {
    await sheetsRequest(":batchUpdate", {
      method: "POST",
      body: JSON.stringify({ requests: missing.map((title) => ({ addSheet: { properties: { title } } })) }),
    });
  }

  for (const [tab, headers] of Object.entries(schema)) {
    const values = await getSheetValues(tab, "A1:ZZ1");
    const existingHeaders = values[0];
    if (!existingHeaders || existingHeaders.every((cell) => cell === "")) {
      await sheetsRequest(
        `/values/${encodeURIComponent(`${quoteTab(tab)}!A1`)}?valueInputOption=RAW`,
        { method: "PUT", body: JSON.stringify({ majorDimension: "ROWS", values: [headers] }) },
      );
    } else if (headers.some((header, index) => existingHeaders[index] !== header)) {
      throw new Error(
        `O separador "${tab}" já tem cabeçalhos diferentes dos esperados. Não foram alterados dados existentes.`,
      );
    }
  }
}

export function rowsToObjects<T extends Record<string, unknown>>(
  tab: string,
  rows: string[][],
): (T & { _rowNumber: number })[] {
  if (!rows.length) return [];
  const headers = rows[0] ?? [];
  return rows.slice(1).map((row, index) => {
    const item: Record<string, unknown> = { _rowNumber: index + 2, _tab: tab };
    headers.forEach((header, col) => {
      const raw = row[col] ?? "";
      if (raw === "") item[header] = "";
      else if (raw === "true") item[header] = true;
      else if (raw === "false") item[header] = false;
      else if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(raw)) item[header] = Number(raw);
      else if ((raw.startsWith("{") && raw.endsWith("}")) || (raw.startsWith("[") && raw.endsWith("]"))) {
        try { item[header] = JSON.parse(raw); } catch { item[header] = raw; }
      } else item[header] = raw;
    });
    return item as T & { _rowNumber: number };
  });
}
