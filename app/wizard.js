// wizard.js — the step-by-step form. Each step renders into a container and
// binds inputs to the live resume.data object via `data-bind="path.to.value"`
// attributes, so a single delegated listener keeps everything in sync and
// triggers the caller's autosave callback.

import { blankEducation, blankExperience, blankProject, blankAchievement, blankCertification } from "./store.js";
import { suggestSummary, improveBullet, suggestSkills, extractCertificate } from "./ai.js";
import { extractTextFromFile } from "./parser.js";

export const STEPS = [
  { id: "personal", label: "Personal info" },
  { id: "education", label: "Education" },
  { id: "skills", label: "Skills" },
  { id: "experience", label: "Experience" },
  { id: "projects", label: "Projects" },
  { id: "achievements", label: "Achievements" },
  { id: "certifications", label: "Certifications" },
];

function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function getPath(obj, path) {
  return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
function setPath(obj, path, value) {
  const keys = path.split(".");
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i];
    if (cur[k] == null) cur[k] = /^\d+$/.test(keys[i + 1]) ? [] : {};
    cur = cur[k];
  }
  cur[keys[keys.length - 1]] = value;
}

function field({ path, label, value, type = "text", placeholder = "", hint = "" }) {
  const v = esc(value ?? "");
  if (type === "textarea") {
    return `<label class="field">
      <span class="field-label">${esc(label)}</span>
      <textarea class="field-textarea" data-bind="${path}" placeholder="${esc(placeholder)}">${v}</textarea>
      ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ""}
    </label>`;
  }
  return `<label class="field">
    <span class="field-label">${esc(label)}</span>
    <input type="${type}" class="field-input" data-bind="${path}" value="${v}" placeholder="${esc(placeholder)}">
    ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ""}
  </label>`;
}

function checkboxField({ path, label, checked }) {
  return `<label class="checkbox-row">
    <input type="checkbox" data-bind="${path}" data-bind-type="checkbox" ${checked ? "checked" : ""}>
    ${esc(label)}
  </label>`;
}

function stepHead(title, sub) {
  return `<div class="step-head"><h2>${esc(title)}</h2><p>${sub}</p></div>`;
}

function parseBanner(notes) {
  if (!notes || !notes.length) return "";
  return `<div class="parse-banner">📋 ${notes.map(esc).join(" ")}</div>`;
}

// ---------- AI suggestion UI (used by personal/experience/projects/skills steps) ----------
// `ai` is the transient per-step suggestion state (never part of resume data):
// { [key]: { status: "loading"|"ready"|"error", result, error } }, keyed by
// "summary", a bullet's data-bind path, or "skills-suggest".

function aiTrigger(key, label, attr) {
  return `<button type="button" class="btn-ai" ${attr}="${esc(key)}">${label}</button>`;
}

// A single-suggestion preview box (summary, one bullet) with Use/Discard.
function aiSuggestionBox(key, entry) {
  if (!entry) return "";
  if (entry.status === "loading") {
    return `<div class="ai-suggestion" data-ai-box="${esc(key)}"><p class="ai-suggestion-text ai-loading" data-ai-preview="${esc(key)}">Thinking…</p></div>`;
  }
  if (entry.status === "error") {
    return `<div class="ai-suggestion ai-suggestion-error" data-ai-box="${esc(key)}"><p class="ai-suggestion-text">${esc(entry.error)}</p></div>`;
  }
  if (entry.status === "ready") {
    return `<div class="ai-suggestion" data-ai-box="${esc(key)}">
      <p class="ai-suggestion-text" data-ai-preview="${esc(key)}">${esc(entry.result)}</p>
      <div class="ai-suggestion-actions">
        <button type="button" class="btn-small btn-secondary" data-ai-use="${esc(key)}">Use this</button>
        <button type="button" class="btn-small btn-ghost" data-ai-discard="${esc(key)}">Discard</button>
      </div>
    </div>`;
  }
  return "";
}

// ---------- step renderers ----------

function renderPersonal(data, ai = {}) {
  const p = data.personal;
  return `
    ${parseBanner(data._parseNotes)}
    ${stepHead("Personal info", "The essentials at the top of every resume.")}
    <div class="field-grid">
      ${field({ path: "personal.fullName", label: "Full name", value: p.fullName, placeholder: "Jordan Lee" })}
      ${field({ path: "personal.title", label: "Headline / target role", value: p.title, placeholder: "Product Designer" })}
      ${field({ path: "personal.email", label: "Email", value: p.email, placeholder: "jordan@email.com" })}
      ${field({ path: "personal.phone", label: "Phone", value: p.phone, placeholder: "+1 555 123 4567" })}
      ${field({ path: "personal.location", label: "Location", value: p.location, placeholder: "Bengaluru, India" })}
      ${field({ path: "personal.linkedin", label: "LinkedIn", value: p.linkedin, placeholder: "linkedin.com/in/jordanlee" })}
      ${field({ path: "personal.website", label: "Website / portfolio", value: p.website, placeholder: "jordanlee.dev" })}
    </div>
    ${field({ path: "personal.summary", label: "Professional summary", value: p.summary, type: "textarea", placeholder: "2–3 sentences on who you are and what you're looking for.", hint: "Optional, but helps recruiters skim faster." })}
    <div class="ai-row">${aiTrigger("summary", "✨ Suggest a summary", "data-ai-summary")}</div>
    ${aiSuggestionBox("summary", ai.summary)}
  `;
}

function renderEducation(data) {
  const cards = data.education
    .map(
      (e, i) => `
    <div class="entry-card" data-entry="education.${i}">
      <div class="entry-card-head">
        <span class="ec-title">Entry ${i + 1}</span>
        ${data.education.length > 1 ? `<button class="entry-remove" data-remove="education.${i}">Remove</button>` : ""}
      </div>
      <div class="field-grid">
        ${field({ path: `education.${i}.school`, label: "School / university", value: e.school, placeholder: "State University" })}
        ${field({ path: `education.${i}.degree`, label: "Degree", value: e.degree, placeholder: "B.Sc. Computer Science" })}
        ${field({ path: `education.${i}.field`, label: "Field of study", value: e.field, placeholder: "Computer Science" })}
        ${field({ path: `education.${i}.location`, label: "Location", value: e.location, placeholder: "City, Country" })}
        ${field({ path: `education.${i}.startDate`, label: "Start", value: e.startDate, placeholder: "Aug 2019" })}
        ${field({ path: `education.${i}.endDate`, label: "End", value: e.endDate, placeholder: "May 2023" })}
        ${field({ path: `education.${i}.gpa`, label: "GPA (optional)", value: e.gpa, placeholder: "3.8/4.0" })}
      </div>
      ${field({ path: `education.${i}.details`, label: "Notes (coursework, honors — one per line)", value: e.details, type: "textarea" })}
    </div>`
    )
    .join("");
  return `${stepHead("Education", "Add every degree or program — most recent first.")}${cards}
    <button class="btn-add" data-add="education">+ Add another school</button>`;
}

function skillsChips(skills) {
  return skills
    .map(
      (s, i) => `<span class="skill-tag">${esc(s)}<button data-remove-skill="${i}" title="Remove">×</button></span>`
    )
    .join("");
}

function suggestedSkillChips(entry, key) {
  if (!entry || entry.status !== "ready" || !entry.result?.length) return "";
  return `<div class="skills-tags skills-tags-suggested">${entry.result
    .map((s) => `<button type="button" class="skill-tag skill-tag-suggested" data-ai-add-skill="${esc(s)}" data-ai-skills-key="${esc(key)}">+ ${esc(s)}</button>`)
    .join("")}</div>`;
}

function renderSkills(data, ai = {}) {
  const suggestEntry = ai["skills-suggest"];
  return `
    ${stepHead("Skills", "Type a skill and press Enter (or comma) to add it.")}
    <div class="skills-tags" id="skills-tags">${skillsChips(data.skills)}</div>
    <label class="field">
      <span class="field-label">Add a skill</span>
      <input type="text" class="field-input" id="skill-input" placeholder="e.g. Figma, Python, Project Management">
    </label>
    <p class="field-hint">${data.skills.length} skill${data.skills.length === 1 ? "" : "s"} added.</p>
    <div class="ai-row">${aiTrigger("skills-suggest", "✨ Suggest skills", "data-ai-skills")}</div>
    ${suggestEntry?.status === "loading" ? `<p class="ai-suggestion-text ai-loading">Thinking…</p>` : ""}
    ${suggestEntry?.status === "error" ? `<p class="ai-suggestion-text">${esc(suggestEntry.error)}</p>` : ""}
    ${suggestedSkillChips(suggestEntry, "skills-suggest")}
  `;
}

function bulletRows(path, bullets, contextLine = "", ai = {}) {
  return bullets
    .map((b, i) => {
      const bulletPath = `${path}.${i}`;
      return `<div class="bullet-row-wrap">
        <div class="bullet-row">
          <input type="text" class="field-input" data-bind="${bulletPath}" value="${esc(b)}" placeholder="Describe an impact or responsibility">
          ${b.trim() ? `<button type="button" class="btn-ai btn-ai-icon" data-ai-improve="${bulletPath}" data-ai-context="${esc(contextLine)}" title="Improve with AI">✨</button>` : ""}
          ${bullets.length > 1 ? `<button class="entry-remove" data-remove="${bulletPath}" title="Remove line">×</button>` : ""}
        </div>
        ${aiSuggestionBox(bulletPath, ai[bulletPath])}
      </div>`;
    })
    .join("");
}

function renderExperience(data, ai = {}) {
  const cards = data.experience
    .map((x, i) => {
      const contextLine = [x.role, x.company].filter(Boolean).join(" at ") || "unknown role";
      return `
    <div class="entry-card" data-entry="experience.${i}">
      <div class="entry-card-head">
        <span class="ec-title">Entry ${i + 1}</span>
        ${data.experience.length > 1 ? `<button class="entry-remove" data-remove="experience.${i}">Remove</button>` : ""}
      </div>
      <div class="field-grid">
        ${field({ path: `experience.${i}.role`, label: "Job title", value: x.role, placeholder: "Software Engineer" })}
        ${field({ path: `experience.${i}.company`, label: "Company", value: x.company, placeholder: "Acme Corp" })}
        ${field({ path: `experience.${i}.location`, label: "Location", value: x.location, placeholder: "Remote / City" })}
        ${field({ path: `experience.${i}.startDate`, label: "Start", value: x.startDate, placeholder: "Jun 2022" })}
        ${field({ path: `experience.${i}.endDate`, label: "End", value: x.endDate, placeholder: "Aug 2023" })}
      </div>
      ${checkboxField({ path: `experience.${i}.current`, label: "I currently work here", checked: x.current })}
      <div class="bullet-list" data-bullets="experience.${i}.bullets">${bulletRows(`experience.${i}.bullets`, x.bullets, contextLine, ai)}</div>
      <button class="btn-add" data-add-bullet="experience.${i}.bullets">+ Add bullet point</button>
    </div>`;
    })
    .join("");
  return `${stepHead("Experience", "Jobs, internships, or freelance work — most recent first.")}${cards}
    <button class="btn-add" data-add="experience">+ Add another role</button>`;
}

function renderProjects(data, ai = {}) {
  const cards = data.projects
    .map((x, i) => {
      const contextLine = x.title ? `Project: ${x.title}${x.tech ? ` (${x.tech})` : ""}` : "unknown project";
      return `
    <div class="entry-card" data-entry="projects.${i}">
      <div class="entry-card-head">
        <span class="ec-title">Project ${i + 1}</span>
        <button class="entry-remove" data-remove="projects.${i}">Remove</button>
      </div>
      <div class="field-grid">
        ${field({ path: `projects.${i}.title`, label: "Project name", value: x.title, placeholder: "Personal Finance Tracker" })}
        ${field({ path: `projects.${i}.tech`, label: "Tech / tools used", value: x.tech, placeholder: "React, Node.js, PostgreSQL" })}
        ${field({ path: `projects.${i}.link`, label: "Link (optional)", value: x.link, placeholder: "github.com/you/project" })}
      </div>
      <div class="bullet-list" data-bullets="projects.${i}.bullets">${bulletRows(`projects.${i}.bullets`, x.bullets, contextLine, ai)}</div>
      <button class="btn-add" data-add-bullet="projects.${i}.bullets">+ Add bullet point</button>
    </div>`;
    })
    .join("");
  return `${stepHead("Projects", "Optional — great for students, career switchers, or side work worth showing.")}${cards}
    <button class="btn-add" data-add="projects">+ Add a project</button>`;
}

function renderAchievements(data) {
  const cards = data.achievements
    .map(
      (a, i) => `
    <div class="entry-card" data-entry="achievements.${i}">
      <div class="entry-card-head">
        <span class="ec-title">Achievement ${i + 1}</span>
        <button class="entry-remove" data-remove="achievements.${i}">Remove</button>
      </div>
      <div class="field-grid">
        ${field({ path: `achievements.${i}.title`, label: "Title", value: a.title, placeholder: "Dean's List" })}
        ${field({ path: `achievements.${i}.date`, label: "Date", value: a.date, placeholder: "2022" })}
      </div>
      ${field({ path: `achievements.${i}.description`, label: "Details (optional)", value: a.description, type: "textarea" })}
    </div>`
    )
    .join("");
  return `${stepHead("Achievements", "Optional — awards, honors, competitions, publications.")}${cards}
    <button class="btn-add" data-add="achievements">+ Add an achievement</button>`;
}

function renderCertifications(data, ai = {}) {
  const uploadState = ai["cert-upload"];
  const cards = data.certifications
    .map((c, i) => {
      const skillEntry = ai[`cert-skills-${i}`];
      return `
    <div class="entry-card" data-entry="certifications.${i}">
      <div class="entry-card-head">
        <span class="ec-title">Certification ${i + 1}</span>
        <button class="entry-remove" data-remove="certifications.${i}">Remove</button>
      </div>
      <div class="field-grid">
        ${field({ path: `certifications.${i}.name`, label: "Certification", value: c.name, placeholder: "AWS Certified Solutions Architect" })}
        ${field({ path: `certifications.${i}.issuer`, label: "Issued by", value: c.issuer, placeholder: "Amazon Web Services" })}
        ${field({ path: `certifications.${i}.date`, label: "Date", value: c.date, placeholder: "Mar 2024" })}
        ${field({ path: `certifications.${i}.link`, label: "Link (optional)", value: c.link, placeholder: "credential URL" })}
      </div>
      ${skillEntry?.result?.length ? `<p class="field-hint">Skills this certificate suggests:</p>${suggestedSkillChips(skillEntry, `cert-skills-${i}`)}` : ""}
    </div>`;
    })
    .join("");
  return `${stepHead("Certifications", "Optional — licenses, courses, or credentials worth listing.")}
    <div class="cert-upload-row">
      <label class="btn-ai cert-upload-btn">✨ Upload a certificate<input type="file" data-ai-cert-file accept=".png,.jpg,.jpeg,.pdf" hidden></label>
      <span class="field-hint">Reads an image or PDF certificate, fills in an entry below, and suggests related skills.</span>
    </div>
    ${uploadState?.status === "loading" ? `<p class="ai-suggestion-text ai-loading">${esc(uploadState.stage || "Working…")}</p>` : ""}
    ${uploadState?.status === "error" ? `<div class="ai-suggestion ai-suggestion-error"><p class="ai-suggestion-text">${esc(uploadState.error)}</p></div>` : ""}
    ${cards}
    <button class="btn-add" data-add="certifications">+ Add a certification</button>`;
}

const RENDERERS = {
  personal: renderPersonal,
  education: renderEducation,
  skills: renderSkills,
  experience: renderExperience,
  projects: renderProjects,
  achievements: renderAchievements,
  certifications: renderCertifications,
};

const BLANK_FACTORY = {
  education: blankEducation,
  experience: blankExperience,
  projects: blankProject,
  achievements: blankAchievement,
  certifications: blankCertification,
};

// Runs an AI task for `key`, re-rendering the step to show a loading state,
// then a Use/Discard suggestion once it resolves (or an inline error). The
// task's transient state lives on container._ledgerState.ai, never inside
// resume data — nothing here is saved until the user clicks "Use this".
function runAiTask(container, key, taskFn) {
  const s = container._ledgerState;
  if (s.ai[key]?.status === "loading") return;
  s.ai[key] = { status: "loading" };
  renderNow(container);
  taskFn((partial) => {
    const node = container.querySelector(`[data-ai-preview="${key}"]`);
    if (node) node.textContent = partial;
  })
    .then((result) => {
      s.ai[key] = { status: "ready", result };
      renderNow(container);
    })
    .catch((err) => {
      s.ai[key] = { status: "error", error: err?.message || "AI request failed" };
      renderNow(container);
    });
}

function renderNow(container) {
  const s = container._ledgerState;
  container.innerHTML = RENDERERS[s.stepId](s.data, s.ai);
}

// Reads an uploaded certificate (image via OCR, or PDF text), asks Ollama to
// pull out structured fields + suggested skills, and lands a new (always
// editable) certification entry — even if the AI step fails, since text
// extraction alone already saved the user some typing.
async function handleCertUpload(container, file) {
  const s = container._ledgerState;
  const d = s.data;

  s.ai["cert-upload"] = { status: "loading", stage: "Reading certificate…" };
  renderNow(container);

  let text;
  try {
    text = await extractTextFromFile(file);
  } catch (err) {
    s.ai["cert-upload"] = { status: "error", error: err?.message || "Couldn't read that file." };
    renderNow(container);
    return;
  }

  s.ai["cert-upload"] = { status: "loading", stage: "Extracting details with AI…" };
  renderNow(container);

  const cert = blankCertification();
  let skills = [];
  try {
    const result = await extractCertificate(text);
    cert.name = typeof result?.name === "string" ? result.name : "";
    cert.issuer = typeof result?.issuer === "string" ? result.issuer : "";
    cert.date = typeof result?.date === "string" ? result.date : "";
    skills = Array.isArray(result?.skills) ? result.skills.filter((x) => typeof x === "string" && x.trim()) : [];
  } catch (err) {
    // Ollama unreachable, or the model returned bad JSON — fall through to a
    // blank-but-editable entry rather than blocking the upload.
  }

  const existingLower = new Set((d.skills || []).map((x) => x.toLowerCase()));
  const newSkills = skills.filter((x) => !existingLower.has(x.trim().toLowerCase()));

  d.certifications.push(cert);
  const idx = d.certifications.length - 1;
  delete s.ai["cert-upload"];
  if (newSkills.length) s.ai[`cert-skills-${idx}`] = { status: "ready", result: newSkills };

  mountStep(s.stepId, container, s.data, s.notifyChange);
  s.notifyChange();
}

// Mounts a step into a container, wiring all inputs/buttons. Calls
// notifyChange() after every mutation so the host app can autosave.
//
// Listeners are attached to the container exactly once (guarded by
// container._ledgerWired) and read the live stepId/data/notifyChange off
// container._ledgerState at fire time, so re-mounting the same container
// (on add/remove/step-switch) never stacks duplicate handlers.
export function mountStep(stepId, container, data, notifyChange) {
  const ai = container._ledgerState?.stepId === stepId ? container._ledgerState.ai : {};
  container._ledgerState = { stepId, data, notifyChange, ai };
  container.innerHTML = RENDERERS[stepId](data, ai);

  if (container._ledgerWired) return;
  container._ledgerWired = true;

  const rerender = () => {
    const s = container._ledgerState;
    mountStep(s.stepId, container, s.data, s.notifyChange);
    s.notifyChange();
  };

  container.addEventListener("input", (e) => {
    const bindEl = e.target.closest("[data-bind]");
    if (!bindEl) return;
    const { data: d, notifyChange: nc } = container._ledgerState;
    const path = bindEl.getAttribute("data-bind");
    const value = bindEl.getAttribute("data-bind-type") === "checkbox" ? bindEl.checked : bindEl.value;
    setPath(d, path, value);
    nc();
  });

  container.addEventListener("change", (e) => {
    const bindEl = e.target.closest('[data-bind][data-bind-type="checkbox"]');
    if (bindEl) {
      const { data: d, notifyChange: nc } = container._ledgerState;
      setPath(d, bindEl.getAttribute("data-bind"), bindEl.checked);
      nc();
      return;
    }
    const certFileInput = e.target.closest("[data-ai-cert-file]");
    if (certFileInput) {
      const file = certFileInput.files[0];
      certFileInput.value = "";
      if (file) handleCertUpload(container, file);
    }
  });

  container.addEventListener("click", (e) => {
    const { data: d } = container._ledgerState;

    const addBtn = e.target.closest("[data-add]");
    if (addBtn) {
      const key = addBtn.getAttribute("data-add");
      d[key].push(BLANK_FACTORY[key]());
      rerender();
      return;
    }
    const addBulletBtn = e.target.closest("[data-add-bullet]");
    if (addBulletBtn) {
      const path = addBulletBtn.getAttribute("data-add-bullet");
      getPath(d, path).push("");
      rerender();
      return;
    }
    const removeBtn = e.target.closest("[data-remove]");
    if (removeBtn) {
      const path = removeBtn.getAttribute("data-remove");
      const parts = path.split(".");
      const idx = Number(parts.pop());
      getPath(d, parts.join(".")).splice(idx, 1);
      rerender();
      return;
    }
    const removeSkillBtn = e.target.closest("[data-remove-skill]");
    if (removeSkillBtn) {
      const idx = Number(removeSkillBtn.getAttribute("data-remove-skill"));
      d.skills.splice(idx, 1);
      rerender();
      return;
    }

    // ---- AI actions ----
    const aiSummaryBtn = e.target.closest("[data-ai-summary]");
    if (aiSummaryBtn) {
      runAiTask(container, "summary", (onToken) => suggestSummary(d, { onToken }));
      return;
    }
    const aiImproveBtn = e.target.closest("[data-ai-improve]");
    if (aiImproveBtn) {
      const path = aiImproveBtn.getAttribute("data-ai-improve");
      const contextLine = aiImproveBtn.getAttribute("data-ai-context") || "";
      const bulletText = getPath(d, path) || "";
      if (bulletText.trim()) runAiTask(container, path, (onToken) => improveBullet(bulletText, contextLine, { onToken }));
      return;
    }
    const aiSkillsBtn = e.target.closest("[data-ai-skills]");
    if (aiSkillsBtn) {
      runAiTask(container, "skills-suggest", () => suggestSkills(d));
      return;
    }
    const aiUseBtn = e.target.closest("[data-ai-use]");
    if (aiUseBtn) {
      const key = aiUseBtn.getAttribute("data-ai-use");
      const entry = container._ledgerState.ai[key];
      if (entry?.status === "ready") {
        setPath(d, key === "summary" ? "personal.summary" : key, entry.result);
        delete container._ledgerState.ai[key];
        rerender();
      }
      return;
    }
    const aiDiscardBtn = e.target.closest("[data-ai-discard]");
    if (aiDiscardBtn) {
      const key = aiDiscardBtn.getAttribute("data-ai-discard");
      delete container._ledgerState.ai[key];
      renderNow(container);
      return;
    }
    const addSkillFromAi = e.target.closest("[data-ai-add-skill]");
    if (addSkillFromAi) {
      const skill = addSkillFromAi.getAttribute("data-ai-add-skill");
      const key = addSkillFromAi.getAttribute("data-ai-skills-key");
      d.skills.push(skill);
      const entry = container._ledgerState.ai[key];
      if (entry?.result) entry.result = entry.result.filter((s) => s !== skill);
      rerender();
      return;
    }
  });

  container.addEventListener("keydown", (e) => {
    if (e.target.id !== "skill-input") return;
    if (e.key !== "Enter" && e.key !== ",") return;
    e.preventDefault();
    const { data: d } = container._ledgerState;
    const v = e.target.value.trim().replace(/,$/, "");
    if (!v) return;
    d.skills.push(v);
    rerender();
    container.querySelector("#skill-input")?.focus();
  });
}
