import { Store, newResume, uid } from "./store.js";
import { extractTextFromFile, parseResumeText } from "./parser.js";
import { TEMPLATES, renderResume, wrapTemplateClass } from "./templates.js";
import { STEPS, mountStep } from "./wizard.js";
import { checkOllama, getAiSettings, setAiSettings, ollamaOriginsHint } from "./ai.js";

// ---------- tiny router state ----------
const root = document.getElementById("view-root");
const statusPill = document.getElementById("topbar-status");
let currentResume = null; // the resume object being edited (or null on dashboard)
let currentStepIndex = 0;
let saveTimer = null;

function tpl(id) {
  return document.getElementById(id).content.cloneNode(true);
}

function setStatus(text, ok = true) {
  statusPill.textContent = text;
  statusPill.style.color = ok ? "" : "var(--danger)";
}

function scheduleSave() {
  setStatus("Saving…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (currentResume) {
      Store.save(currentResume);
      setStatus("Saved on this device");
    }
  }, 400);
}

// ---------- navigation ----------
function go(view, opts = {}) {
  document.body.classList.toggle("no-ruling", view === "wizard" || view === "preview");
  if (view === "dashboard") return showDashboard();
  if (view === "picker") return showTemplatePicker(opts.resume);
  if (view === "wizard") return showWizard(opts.resume, opts.stepIndex ?? 0);
  if (view === "preview") return showPreview(opts.resume);
}

window.addEventListener("click", (e) => {
  const navEl = e.target.closest("[data-nav]");
  if (navEl) go(navEl.getAttribute("data-nav"));
});

// ---------- DASHBOARD ----------
function showDashboard() {
  currentResume = null;
  root.innerHTML = "";
  root.appendChild(tpl("tpl-dashboard"));

  const grid = document.getElementById("resume-list");
  const resumes = Store.list();
  if (!resumes.length) {
    grid.innerHTML = `<div class="empty-note">No resumes yet. Start one from scratch or upload an existing file to get going.</div>`;
  } else {
    grid.innerHTML = resumes
      .map(
        (r) => `<div class="resume-card" data-open="${r.id}">
          <button class="rc-delete" data-delete="${r.id}" title="Delete">✕</button>
          <div class="rc-title">${escapeHtml(r.title || "Untitled resume")}</div>
          <div class="rc-meta">Updated ${new Date(r.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</div>
          <div class="rc-tag">${r.template} template</div>
        </div>`
      )
      .join("");
  }

  grid.addEventListener("click", (e) => {
    const del = e.target.closest("[data-delete]");
    if (del) {
      e.stopPropagation();
      if (confirm("Delete this resume? This can't be undone.")) {
        Store.remove(del.getAttribute("data-delete"));
        showDashboard();
      }
      return;
    }
    const openEl = e.target.closest("[data-open]");
    if (openEl) {
      const r = Store.get(openEl.getAttribute("data-open"));
      if (r) go("wizard", { resume: r, stepIndex: 0 });
    }
  });

  document.getElementById("btn-new-resume").addEventListener("click", () => {
    const r = newResume();
    go("picker", { resume: r });
  });

  const fileInput = document.getElementById("file-input");
  document.getElementById("btn-upload-resume").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    fileInput.value = "";
    if (!file) return;
    await handleUpload(file);
  });
}

async function handleUpload(file) {
  const btn = document.getElementById("btn-upload-resume");
  const original = btn.textContent;
  btn.textContent = "Reading your resume…";
  btn.disabled = true;
  try {
    const text = await extractTextFromFile(file);
    const parsed = parseResumeText(text);
    const r = newResume(file.name.replace(/\.(pdf|docx|txt)$/i, "") || "Imported resume");
    r.source = "upload";
    r.data = parsed;
    go("picker", { resume: r });
  } catch (err) {
    console.error(err);
    alert(`Couldn't read that file: ${err.message}`);
  } finally {
    btn.textContent = original;
    btn.disabled = false;
  }
}

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// ---------- TEMPLATE PICKER ----------
function showTemplatePicker(resume) {
  currentResume = resume;
  root.innerHTML = "";
  root.appendChild(tpl("tpl-template-picker"));
  const grid = document.getElementById("template-grid");
  grid.innerHTML = TEMPLATES.map(
    (t) => `<div class="template-card ${t.id === resume.template ? "selected" : ""}" data-template="${t.id}">
      <div class="template-thumb"><div class="rt-doc rt-${t.id}" style="transform:scale(.42);transform-origin:top left;width:238%;pointer-events:none;">${renderResume(sampleData(), t.id)}</div></div>
      <div class="template-info"><h3>${t.name}</h3><p>${t.desc}</p></div>
    </div>`
  ).join("");

  grid.addEventListener("click", (e) => {
    const card = e.target.closest("[data-template]");
    if (!card) return;
    resume.template = card.getAttribute("data-template");
    Store.save(resume);
    go("wizard", { resume, stepIndex: 0 });
  });
}

function sampleData() {
  return {
    personal: { fullName: "Jordan Lee", title: "Product Designer", email: "jordan@email.com", phone: "555-0148", location: "Bengaluru, IN", linkedin: "", website: "", summary: "Designer focused on clear, usable products." },
    education: [{ school: "State University", degree: "B.Des", field: "", startDate: "2019", endDate: "2023", gpa: "", details: "" }],
    experience: [{ role: "Product Designer", company: "Acme Co.", startDate: "2023", endDate: "", current: true, bullets: ["Led redesign of core onboarding flow"] }],
    skills: ["Figma", "Research", "Prototyping"],
    projects: [], achievements: [], certifications: [],
  };
}

// ---------- WIZARD ----------
function showWizard(resume, stepIndex) {
  currentResume = resume;
  currentStepIndex = stepIndex;
  root.innerHTML = "";
  root.appendChild(tpl("tpl-wizard"));

  const titleInput = document.getElementById("resume-title-input");
  titleInput.value = resume.title || "";
  titleInput.addEventListener("input", () => {
    currentResume.title = titleInput.value;
    scheduleSave();
  });

  renderRail();
  renderStep();

  document.getElementById("btn-prev").addEventListener("click", () => {
    if (currentStepIndex === 0) return go("picker", { resume: currentResume });
    currentStepIndex--;
    renderRail();
    renderStep();
  });
  document.getElementById("btn-next").addEventListener("click", () => {
    if (currentStepIndex === STEPS.length - 1) {
      Store.save(currentResume);
      return go("preview", { resume: currentResume });
    }
    currentStepIndex++;
    renderRail();
    renderStep();
  });
}

function renderRail() {
  const rail = document.getElementById("rail-steps");
  rail.innerHTML = STEPS.map((s, i) => {
    const cls = i === currentStepIndex ? "active" : i < currentStepIndex ? "done" : "";
    return `<li class="rail-step ${cls}" data-step="${i}"><span class="rs-num">${i < currentStepIndex ? "" : i + 1}</span> ${s.label}</li>`;
  }).join("");
  if (rail._ledgerWired) return;
  rail._ledgerWired = true;
  rail.addEventListener("click", (e) => {
    const li = e.target.closest("[data-step]");
    if (!li) return;
    currentStepIndex = Number(li.getAttribute("data-step"));
    renderRail();
    renderStep();
  });
}

function renderStep() {
  const container = document.getElementById("wizard-step");
  const step = STEPS[currentStepIndex];
  mountStep(step.id, container, currentResume.data, scheduleSave);
  document.getElementById("btn-prev").textContent = currentStepIndex === 0 ? "← Change template" : "← Back";
  document.getElementById("btn-next").textContent = currentStepIndex === STEPS.length - 1 ? "Preview resume →" : "Continue →";
}

// ---------- PREVIEW ----------
function showPreview(resume) {
  currentResume = resume;
  root.innerHTML = "";
  root.appendChild(tpl("tpl-preview"));

  const canvas = document.getElementById("resume-canvas");
  canvas.className = `resume-canvas ${wrapTemplateClass(resume.template)}`;
  canvas.innerHTML = renderResume(resume.data, resume.template);

  document.getElementById("btn-edit-data").addEventListener("click", () => go("wizard", { resume, stepIndex: 0 }));
  document.getElementById("btn-change-template").addEventListener("click", () => go("picker", { resume }));
  document.getElementById("btn-download-pdf").addEventListener("click", () => window.print());
  document.getElementById("btn-download-html").addEventListener("click", () => downloadHtml(resume));
}

function downloadHtml(resume) {
  const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(resume.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500&display=swap" rel="stylesheet">
  <style>${cssTextCache}</style>
  </head><body><div class="resume-canvas ${wrapTemplateClass(resume.template)}" style="box-shadow:none;max-width:816px;margin:24px auto;">${renderResume(resume.data, resume.template)}</div></body></html>`;
  const blob = new Blob([doc], { type: "text/html" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(resume.title || "resume").replace(/[^a-z0-9-_]+/gi, "_")}.html`;
  a.click();
  URL.revokeObjectURL(a.href);
}

let cssTextCache = "";
async function cacheCss() {
  try {
    const res = await fetch("style.css");
    cssTextCache = await res.text();
  } catch (e) {
    cssTextCache = "";
  }
}

// ---------- AI status (topbar) ----------
async function refreshAiStatus() {
  const dot = document.getElementById("ai-dot");
  const label = document.getElementById("ai-status-label");
  const body = document.getElementById("ai-panel-body");
  label.textContent = "AI: checking…";
  dot.className = "ai-dot";

  const { ok, models, error } = await checkOllama();

  if (ok) {
    dot.classList.add("ai-dot-on");
    const current = getAiSettings().model || models[0] || "";
    label.textContent = `AI: ${current || "connected"}`;
    body.innerHTML = models.length
      ? `<label class="field" style="margin-bottom:0;">
           <span class="field-label">Model</span>
           <select class="field-input" id="ai-model-select">
             ${models.map((m) => `<option value="${escapeHtml(m)}" ${m === current ? "selected" : ""}>${escapeHtml(m)}</option>`).join("")}
           </select>
         </label>
         <p class="field-hint">Connected to Ollama on this device — AI suggestions are ready in the wizard.</p>`
      : `<p class="field-hint">Ollama is running but has no models pulled yet. Try <code>ollama pull llama3.2</code>, then reopen this panel.</p>`;
    document.getElementById("ai-model-select")?.addEventListener("change", (e) => setAiSettings({ model: e.target.value }));
  } else {
    dot.classList.add("ai-dot-off");
    label.textContent = "AI: not connected";
    body.innerHTML = `<p class="field-hint">${escapeHtml(error || "Couldn't reach Ollama")}</p>
      <p class="field-hint">Start it locally with <code>ollama serve</code>. If this page isn't on localhost, Ollama also needs to allow this origin once:</p>
      <code class="ai-origin-hint">OLLAMA_ORIGINS=${escapeHtml(ollamaOriginsHint())}</code>
      <button type="button" class="btn btn-ghost btn-small" id="ai-recheck" style="margin-top:10px;">Recheck</button>`;
    document.getElementById("ai-recheck")?.addEventListener("click", refreshAiStatus);
  }
}

document.getElementById("ai-status-btn").addEventListener("click", () => {
  document.getElementById("ai-panel").hidden = !document.getElementById("ai-panel").hidden;
});
document.addEventListener("click", (e) => {
  const panel = document.getElementById("ai-panel");
  const btn = document.getElementById("ai-status-btn");
  if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) panel.hidden = true;
});

// ---------- boot ----------
if (!Store.storageAvailable()) {
  setStatus("Local storage unavailable — changes won't persist", false);
}
cacheCss();
refreshAiStatus();
showDashboard();
