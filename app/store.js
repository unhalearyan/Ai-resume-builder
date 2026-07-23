// store.js — local persistence + data model. Everything lives in localStorage,
// namespaced under LEDGER_KEY, so the whole app works with zero network/server.

const LEDGER_KEY = "ledger.resumes.v1";

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function blankPersonal() {
  return { fullName: "", title: "", email: "", phone: "", location: "", linkedin: "", website: "", summary: "" };
}
export function blankEducation() {
  return { id: uid("edu"), school: "", degree: "", field: "", location: "", startDate: "", endDate: "", gpa: "", details: "" };
}
export function blankExperience() {
  return { id: uid("exp"), company: "", role: "", location: "", startDate: "", endDate: "", current: false, bullets: [""] };
}
export function blankProject() {
  return { id: uid("prj"), title: "", tech: "", link: "", bullets: [""] };
}
export function blankAchievement() {
  return { id: uid("ach"), title: "", date: "", description: "" };
}
export function blankCertification() {
  return { id: uid("cert"), name: "", issuer: "", date: "", link: "" };
}

export function blankResumeData() {
  return {
    personal: blankPersonal(),
    education: [blankEducation()],
    skills: [],
    experience: [blankExperience()],
    projects: [],
    achievements: [],
    certifications: [],
  };
}

export function newResume(title = "Untitled resume") {
  const now = Date.now();
  return {
    id: uid("resume"),
    title,
    template: "modern",
    data: blankResumeData(),
    createdAt: now,
    updatedAt: now,
    source: "scratch", // "scratch" | "upload"
  };
}

function readAll() {
  try {
    const raw = localStorage.getItem(LEDGER_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    console.error("Ledger: could not read local storage", e);
    return {};
  }
}

function writeAll(all) {
  try {
    localStorage.setItem(LEDGER_KEY, JSON.stringify(all));
    return true;
  } catch (e) {
    console.error("Ledger: could not write local storage", e);
    return false;
  }
}

export const Store = {
  list() {
    const all = readAll();
    return Object.values(all).sort((a, b) => b.updatedAt - a.updatedAt);
  },
  get(id) {
    const all = readAll();
    return all[id] || null;
  },
  save(resume) {
    resume.updatedAt = Date.now();
    const all = readAll();
    all[resume.id] = resume;
    writeAll(all);
    return resume;
  },
  remove(id) {
    const all = readAll();
    delete all[id];
    writeAll(all);
  },
  storageAvailable() {
    try {
      const t = "__ledger_test__";
      localStorage.setItem(t, "1");
      localStorage.removeItem(t);
      return true;
    } catch (e) {
      return false;
    }
  },
};
