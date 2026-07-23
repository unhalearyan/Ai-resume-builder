// ai.js — thin client for a locally-running Ollama instance. Every call goes
// straight from this browser to http://localhost:11434 on this same machine;
// nothing is ever sent to a Ledger server (there isn't one). If Ledger is
// opened from a public URL (e.g. a Vercel deployment), the browser's CORS /
// Private Network Access rules mean Ollama must be told to allow this page's
// origin via OLLAMA_ORIGINS before these calls will succeed — see
// ollamaOriginsHint() / the settings panel in app.js.

const OLLAMA_URL = "http://localhost:11434";
const AI_SETTINGS_KEY = "ledger.ai.settings.v1";
const DEFAULT_MODEL = "llama3.2:3b";

export function getAiSettings() {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    return raw ? JSON.parse(raw) : { model: "" };
  } catch (e) {
    return { model: "" };
  }
}

export function setAiSettings(patch) {
  const next = { ...getAiSettings(), ...patch };
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(next));
  } catch (e) {
    // ignore — non-fatal, just won't remember the chosen model
  }
  return next;
}

// The exact value to put in OLLAMA_ORIGINS for the page as currently loaded.
export function ollamaOriginsHint() {
  return location.origin;
}

function currentModel(override) {
  return override || getAiSettings().model || DEFAULT_MODEL;
}

export async function checkOllama() {
  try {
    const res = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!res.ok) return { ok: false, models: [], error: `Ollama responded with ${res.status}` };
    const data = await res.json();
    const models = (data.models || []).map((m) => m.name).filter(Boolean);
    if (!getAiSettings().model && models.length) {
      setAiSettings({ model: models.includes(DEFAULT_MODEL) ? DEFAULT_MODEL : models[0] });
    }
    return { ok: true, models };
  } catch (e) {
    return { ok: false, models: [], error: "Couldn't reach Ollama on localhost:11434" };
  }
}

// Non-streaming call that always asks Ollama for JSON-mode output. Throws on
// any failure (network, non-200, or invalid JSON) — callers decide how to
// fall back, since "AI didn't work" should never block the manual flow.
function unreachableError() {
  return new Error(`Couldn't reach Ollama on localhost:11434 — check it's running (ollama serve), and that OLLAMA_ORIGINS allows ${location.origin} if this page isn't on localhost.`);
}

async function generateJson({ prompt, system, model }) {
  let res;
  try {
    res = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: currentModel(model), prompt, system, stream: false, format: "json" }),
    });
  } catch (e) {
    throw unreachableError();
  }
  if (!res.ok) throw new Error(`Ollama responded with ${res.status}`);
  const data = await res.json();
  return JSON.parse(data.response);
}

// Streaming call for free-text generation. Calls onToken(fullTextSoFar) as
// chunks arrive so the caller can render progressively; resolves with the
// complete text at the end.
async function generateText({ prompt, system, model, onToken }) {
  let res;
  try {
    res = await fetch(`${OLLAMA_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: currentModel(model), prompt, system, stream: true }),
    });
  } catch (e) {
    throw unreachableError();
  }
  if (!res.ok || !res.body) throw new Error(`Ollama responded with ${res.status}`);

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.trim()) continue;
      const chunk = JSON.parse(line);
      if (chunk.response) {
        full += chunk.response;
        onToken?.(full);
      }
    }
  }
  return full;
}

// ---------- Ledger-specific prompts ----------

export async function suggestSummary(data, { model, onToken } = {}) {
  const p = data.personal || {};
  const roles = (data.experience || [])
    .filter((x) => x.role || x.company)
    .slice(0, 3)
    .map((x) => `- ${x.role || "Role"} at ${x.company || "Company"}: ${(x.bullets || []).filter(Boolean).join("; ")}`)
    .join("\n");
  const skills = (data.skills || []).join(", ");

  const prompt = `Name: ${p.fullName || "Unknown"}
Target role / headline: ${p.title || "Unknown"}
Recent experience:
${roles || "(none listed yet)"}
Skills: ${skills || "(none listed yet)"}

Write a professional resume summary of 2-3 sentences based only on the information above. Do not invent employers, titles, numbers, or achievements not implied above. Plain text only, no markdown, no quotation marks.`;

  return generateText({ prompt, model, onToken });
}

export async function improveBullet(bulletText, contextLine = "", { model, onToken } = {}) {
  const prompt = `Context: ${contextLine || "unknown role"}
Original resume bullet: "${bulletText}"

Rewrite this single bullet point to start with a strong action verb and be as concise and impactful as possible, in one line, plain text. Do not invent specific numbers, metrics, or outcomes that are not already implied by the original text. Return only the rewritten bullet text, nothing else.`;

  return generateText({ prompt, model, onToken });
}

export async function suggestSkills(data, { model } = {}) {
  const existing = (data.skills || []).join(", ") || "(none)";
  const bullets = []
    .concat(...(data.experience || []).map((x) => x.bullets || []))
    .concat(...(data.projects || []).map((x) => x.bullets || []))
    .filter(Boolean)
    .join("\n- ");
  const certs = (data.certifications || []).map((c) => c.name).filter(Boolean).join(", ") || "(none)";

  const prompt = `Existing skills already listed: ${existing}
Certifications: ${certs}
Experience/project highlights:
- ${bullets || "(none listed yet)"}

Suggest 5 to 8 additional resume skill tags implied by the content above that are NOT already in the existing skills list. Respond with strict JSON only, in this exact shape: {"skills": ["Skill One", "Skill Two"]}`;

  const result = await generateJson({ prompt, model });
  const suggested = Array.isArray(result?.skills) ? result.skills : [];
  const existingLower = new Set((data.skills || []).map((s) => s.toLowerCase()));
  return suggested.filter((s) => typeof s === "string" && s.trim() && !existingLower.has(s.trim().toLowerCase()));
}

export async function extractCertificate(rawText, { model } = {}) {
  const prompt = `Raw text extracted from an uploaded certificate (via OCR or PDF text, may contain noise):
"""
${rawText.slice(0, 3000)}
"""

Extract the certificate details. Respond with strict JSON only, in this exact shape: {"name": "", "issuer": "", "date": "", "skills": []}. "name" is the certificate/course title. "issuer" is the organization that issued it. "date" is the issue date if present (any format found in the text, or empty string). "skills" is an array of 3-6 resume skill tags this certificate demonstrates. If a field can't be determined, use an empty string or empty array — never guess a value that isn't supported by the text.`;

  return generateJson({ prompt, model });
}
