// parser.js — turns an uploaded resume file into raw text, then makes a
// best-effort guess at splitting it into the sections Ledger understands.
// The guess is always presented back to the user for review/editing in the
// wizard, so it only needs to save typing, not be perfect.

import { blankEducation, blankExperience, blankProject, blankAchievement, blankCertification } from "./store.js";

let pdfjsReady = null;
async function loadPdfJs() {
  if (pdfjsReady) return pdfjsReady;
  pdfjsReady = import("./libs/pdf.min.js").then((mod) => {
    mod.GlobalWorkerOptions.workerSrc = "libs/pdf.worker.min.js";
    return mod;
  });
  return pdfjsReady;
}

async function extractPdfText(file) {
  const pdfjsLib = await loadPdfJs();
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  let text = "";
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    // group by vertical position to approximate line breaks
    let lastY = null;
    let line = "";
    for (const item of content.items) {
      const y = item.transform[5];
      if (lastY !== null && Math.abs(y - lastY) > 2) {
        text += line.trim() + "\n";
        line = "";
      }
      line += item.str + " ";
      lastY = y;
    }
    text += line.trim() + "\n\n";
  }
  return text;
}

// Tesseract worker is created once and kept warm for the rest of the session
// (creating one costs ~1-2s), fully offline via the files bundled in
// app/libs/tesseract/ — same "no CDN" approach as the pdf.js/mammoth libs.
let tesseractWorkerReady = null;
function getTesseractWorker() {
  if (!tesseractWorkerReady) {
    tesseractWorkerReady = window.Tesseract.createWorker("eng", undefined, {
      workerPath: "libs/tesseract/worker.min.js",
      corePath: "libs/tesseract/",
      langPath: "libs/tesseract/lang-data",
      gzip: true,
    });
  }
  return tesseractWorkerReady;
}

export async function extractTextFromImage(file) {
  const worker = await getTesseractWorker();
  const { data } = await worker.recognize(file);
  return data.text;
}

export async function extractTextFromFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith(".txt")) {
    return await file.text();
  }
  if (name.endsWith(".docx")) {
    const arrayBuffer = await file.arrayBuffer();
    const result = await window.mammoth.extractRawText({ arrayBuffer });
    return result.value;
  }
  if (name.endsWith(".pdf")) {
    return await extractPdfText(file);
  }
  if (name.endsWith(".png") || name.endsWith(".jpg") || name.endsWith(".jpeg")) {
    return await extractTextFromImage(file);
  }
  throw new Error("Unsupported file type. Please upload a .pdf, .docx, .txt, .png, or .jpg file.");
}

const SECTION_PATTERNS = [
  { key: "summary", re: /^(summary|profile|objective|about me)\s*$/i },
  { key: "education", re: /^(education|academic background)\s*$/i },
  { key: "experience", re: /^(experience|work experience|employment( history)?|professional experience)\s*$/i },
  { key: "skills", re: /^(skills|technical skills|core competencies|skills\s*&\s*tools)\s*$/i },
  { key: "projects", re: /^(projects|personal projects|academic projects)\s*$/i },
  { key: "achievements", re: /^(achievements|awards|accomplishments|honors( and awards)?)\s*$/i },
  { key: "certifications", re: /^(certifications?|licenses?( and certifications)?)\s*$/i },
];

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_RE = /(\+?\d[\d\s().-]{8,}\d)/;
const LINKEDIN_RE = /(linkedin\.com\/[a-zA-Z0-9\-_/]+)/i;
const WEBSITE_RE = /((?:https?:\/\/)?(?:www\.)?[a-zA-Z0-9-]+\.(?:com|dev|io|me|net|org|xyz)\/?[a-zA-Z0-9\-_/]*)/i;

function splitLines(text) {
  return text
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.trim());
}

// Break a section's raw text into blocks (an entry = one job / one degree / etc.)
// Blocks are separated by blank lines; each block's first line is treated as
// the "header" line (role/company or degree/school), remaining lines as detail bullets.
function toBlocks(lines) {
  const blocks = [];
  let current = [];
  for (const line of lines) {
    if (line === "") {
      if (current.length) blocks.push(current);
      current = [];
    } else {
      current.push(line);
    }
  }
  if (current.length) blocks.push(current);
  return blocks;
}

function bulletify(lines) {
  return lines
    .map((l) => l.replace(/^[-•*·]\s*/, "").trim())
    .filter(Boolean);
}

function guessDateRange(line) {
  const m = line.match(/(\b[A-Za-z]{3,9}\.?\s?\d{4}|\b\d{4})\s*(?:-|–|to)\s*(present|current|\b[A-Za-z]{3,9}\.?\s?\d{4}|\b\d{4})/i);
  return m ? { start: m[1], end: m[2] } : null;
}

export function parseResumeText(rawText) {
  const lines = splitLines(rawText);
  const data = {
    personal: { fullName: "", title: "", email: "", phone: "", location: "", linkedin: "", website: "", summary: "" },
    education: [],
    skills: [],
    experience: [],
    projects: [],
    achievements: [],
    certifications: [],
    _parseNotes: [],
  };

  // ---- contact info: scan whole doc ----
  const fullText = lines.join(" ");
  const email = fullText.match(EMAIL_RE);
  const phone = fullText.match(PHONE_RE);
  const linkedin = fullText.match(LINKEDIN_RE);
  if (email) data.personal.email = email[0];
  if (phone) data.personal.phone = phone[0].trim();
  if (linkedin) data.personal.linkedin = linkedin[0];

  // name: first non-empty line that isn't the email/phone/a section header
  for (const l of lines) {
    if (!l) continue;
    if (EMAIL_RE.test(l) || PHONE_RE.test(l)) continue;
    if (SECTION_PATTERNS.some((p) => p.re.test(l))) continue;
    data.personal.fullName = l.replace(/[|,]+$/, "").trim();
    break;
  }

  // ---- locate section boundaries ----
  const markers = []; // {key, index}
  lines.forEach((line, idx) => {
    const clean = line.replace(/[:：]\s*$/, "");
    const hit = SECTION_PATTERNS.find((p) => p.re.test(clean));
    if (hit) markers.push({ key: hit.key, index: idx });
  });

  const sections = {};
  for (let i = 0; i < markers.length; i++) {
    const start = markers[i].index + 1;
    const end = i + 1 < markers.length ? markers[i + 1].index : lines.length;
    sections[markers[i].key] = lines.slice(start, end);
  }

  if (sections.summary) {
    data.personal.summary = bulletify(sections.summary).join(" ").slice(0, 800);
  }

  if (sections.skills) {
    const raw = bulletify(sections.skills).join(", ");
    data.skills = raw
      .split(/[,•|]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 1 && s.length < 40);
  }

  if (sections.education) {
    const blocks = toBlocks(sections.education);
    data.education = blocks.map((block) => {
      const e = blankEducation();
      e.school = block[0] || "";
      const dr = guessDateRange(block.join(" "));
      if (dr) { e.startDate = dr.start; e.endDate = dr.end; }
      e.degree = block[1] || "";
      e.details = bulletify(block.slice(2)).join("\n");
      return e;
    });
  }

  if (sections.experience) {
    const blocks = toBlocks(sections.experience);
    data.experience = blocks.map((block) => {
      const x = blankExperience();
      x.role = block[0] || "";
      x.company = block[1] || "";
      const dr = guessDateRange(block.join(" "));
      if (dr) {
        x.startDate = dr.start;
        x.current = /present|current/i.test(dr.end);
        x.endDate = x.current ? "" : dr.end;
      }
      const bullets = bulletify(block.slice(2));
      x.bullets = bullets.length ? bullets : [""];
      return x;
    });
  }

  if (sections.projects) {
    const blocks = toBlocks(sections.projects);
    data.projects = blocks.map((block) => {
      const p = blankProject();
      p.title = block[0] || "";
      const bullets = bulletify(block.slice(1));
      p.bullets = bullets.length ? bullets : [""];
      return p;
    });
  }

  if (sections.achievements) {
    const blocks = toBlocks(sections.achievements);
    data.achievements = blocks.map((block) => {
      const a = blankAchievement();
      a.title = block[0] || "";
      a.description = bulletify(block.slice(1)).join(" ");
      return a;
    });
  }

  if (sections.certifications) {
    const blocks = toBlocks(sections.certifications);
    data.certifications = blocks.map((block) => {
      const c = blankCertification();
      c.name = block[0] || "";
      c.issuer = block[1] || "";
      return c;
    });
  }

  if (!data.education.length) data.education = [blankEducation()];
  if (!data.experience.length) data.experience = [blankExperience()];

  data._parseNotes.push(
    markers.length
      ? `Found ${markers.length} section${markers.length === 1 ? "" : "s"} automatically. Please review each step — extraction from PDFs/Word docs isn't always exact.`
      : `Couldn't confidently detect section headers, so everything landed as a first draft. Please fill in / adjust each step.`
  );

  return data;
}
