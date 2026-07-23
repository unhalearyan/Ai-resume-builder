// templates.js — turns resumeData into the printable HTML for each layout.
// All three share the same semantic markup (.rt-doc / .rt-section / .rt-entry)
// and differ only through CSS namespacing (.rt-modern / .rt-classic / .rt-minimal)
// defined in style.css, so adding a 4th template later is just new CSS.

export const TEMPLATES = [
  { id: "modern", name: "Modern", desc: "Serif name, gold rule, clean section labels. Confident and current." },
  { id: "classic", name: "Classic", desc: "Centered header, hairline dividers. Traditional and safe for any industry." },
  { id: "minimal", name: "Minimal", desc: "Left-aligned, monospace meta, generous whitespace. Understated and modern." },
];

function esc(str) {
  return String(str ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function dateRange(start, end, current) {
  const s = esc(start || "");
  const e = current ? "Present" : esc(end || "");
  if (!s && !e) return "";
  return [s, e].filter(Boolean).join(" — ");
}

function bulletsHtml(bullets) {
  const items = (bullets || []).filter((b) => b && b.trim());
  if (!items.length) return "";
  return `<ul>${items.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`;
}

function contactItems(p) {
  const items = [];
  if (p.email) items.push(esc(p.email));
  if (p.phone) items.push(esc(p.phone));
  if (p.location) items.push(esc(p.location));
  if (p.linkedin) items.push(esc(p.linkedin));
  if (p.website) items.push(esc(p.website));
  return items;
}

export function renderResume(data, templateId) {
  const p = data.personal || {};
  const contacts = contactItems(p);

  const header = `
    <div class="rt-header">
      <div class="rt-name">${esc(p.fullName) || "Your Name"}</div>
      ${p.title ? `<div class="rt-title">${esc(p.title)}</div>` : ""}
      ${contacts.length ? `<div class="rt-contact">${contacts.map((c) => `<span>${c}</span>`).join("")}</div>` : ""}
    </div>`;

  const summary = p.summary
    ? `<div class="rt-section"><h2>Summary</h2><p class="rt-summary">${esc(p.summary)}</p></div>`
    : "";

  const education = (data.education || []).filter((e) => e.school || e.degree).length
    ? `<div class="rt-section"><h2>Education</h2>${(data.education || [])
        .filter((e) => e.school || e.degree)
        .map(
          (e) => `<div class="rt-entry">
            <div class="rt-row">
              <span class="rt-role">${esc(e.school)}</span>
              <span class="rt-date">${dateRange(e.startDate, e.endDate, false)}</span>
            </div>
            <div class="rt-sub">${[esc(e.degree), esc(e.field)].filter(Boolean).join(", ")}${e.gpa ? ` · GPA ${esc(e.gpa)}` : ""}</div>
            ${e.details ? `<ul>${e.details.split("\n").filter(Boolean).map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}
          </div>`
        )
        .join("")}</div>`
    : "";

  const experience = (data.experience || []).filter((x) => x.company || x.role).length
    ? `<div class="rt-section"><h2>Experience</h2>${(data.experience || [])
        .filter((x) => x.company || x.role)
        .map(
          (x) => `<div class="rt-entry">
            <div class="rt-row">
              <span class="rt-role">${esc(x.role)}${x.company ? ` · ${esc(x.company)}` : ""}</span>
              <span class="rt-date">${dateRange(x.startDate, x.endDate, x.current)}</span>
            </div>
            ${x.location ? `<div class="rt-sub">${esc(x.location)}</div>` : ""}
            ${bulletsHtml(x.bullets)}
          </div>`
        )
        .join("")}</div>`
    : "";

  const skills = (data.skills || []).length
    ? `<div class="rt-section"><h2>Skills</h2><div class="rt-skills">${data.skills.map((s) => `<span>${esc(s)}</span>`).join("")}</div></div>`
    : "";

  const projects = (data.projects || []).filter((x) => x.title).length
    ? `<div class="rt-section"><h2>Projects</h2>${(data.projects || [])
        .filter((x) => x.title)
        .map(
          (x) => `<div class="rt-entry">
            <div class="rt-row">
              <span class="rt-role">${esc(x.title)}</span>
              ${x.link ? `<span class="rt-date">${esc(x.link)}</span>` : ""}
            </div>
            ${x.tech ? `<div class="rt-sub">${esc(x.tech)}</div>` : ""}
            ${bulletsHtml(x.bullets)}
          </div>`
        )
        .join("")}</div>`
    : "";

  const achievements = (data.achievements || []).filter((a) => a.title).length
    ? `<div class="rt-section"><h2>Achievements</h2>${(data.achievements || [])
        .filter((a) => a.title)
        .map(
          (a) => `<div class="rt-entry">
            <div class="rt-row">
              <span class="rt-role">${esc(a.title)}</span>
              ${a.date ? `<span class="rt-date">${esc(a.date)}</span>` : ""}
            </div>
            ${a.description ? `<div class="rt-sub">${esc(a.description)}</div>` : ""}
          </div>`
        )
        .join("")}</div>`
    : "";

  const certifications = (data.certifications || []).filter((c) => c.name).length
    ? `<div class="rt-section"><h2>Certifications</h2>${(data.certifications || [])
        .filter((c) => c.name)
        .map(
          (c) => `<div class="rt-entry">
            <div class="rt-row">
              <span class="rt-role">${esc(c.name)}${c.issuer ? ` · ${esc(c.issuer)}` : ""}</span>
              ${c.date ? `<span class="rt-date">${esc(c.date)}</span>` : ""}
            </div>
          </div>`
        )
        .join("")}</div>`
    : "";

  const body = [summary, education, skills, experience, projects, achievements, certifications].join("");

  return `<div class="rt-doc">${header}${body}</div>`;
}

export function wrapTemplateClass(templateId) {
  return `rt-${templateId || "modern"}`;
}
