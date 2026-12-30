export interface AncestorRecord {
  title: string;
  quote: string;
  sourceType: string;
  citation: string;
  confidence: string;
}

export interface HouseholdPerson {
  id: string;
  name: string;
  line: string;
  side?: string;
  birth: string;
  death: string;
  places: string[];
  occupation?: string;
  confidence: string;
  story: string;
  records: AncestorRecord[];
  conflicts?: string;
  parents: string[];
  spouses?: string[];
  portraitUrl?: string;
  sourceTag?: "ancestors.json" | "gedcom";
}

interface GedIndi {
  id: string;
  name: string;
  sex: string;
  birthDate: string;
  birthPlace: string;
  deathDate: string;
  deathPlace: string;
  occupation: string;
  notes: string[];
  famc: string[];
  fams: string[];
}

interface GedFam {
  id: string;
  husb?: string;
  wife?: string;
  chil: string[];
  marrDate?: string;
  marrPlace?: string;
}

/**
 * Pure client-side GEDCOM 5.5.1 parser.
 * Parses INDI and FAM records, birth/death/occupation/notes, and parent/spouse links.
 * Never invents missing facts: absent fields are marked "Unknown".
 */
export function parseGedcom(text: string): HouseholdPerson[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const indis = new Map<string, GedIndi>();
  const fams = new Map<string, GedFam>();

  let currentKind: "INDI" | "FAM" | null = null;
  let currentId = "";
  let currentTag = "";

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Z0-9_]+)(?:\s+(.*))?$/i);
    if (!match) continue;
    const level = parseInt(match[1], 10);
    const xref = match[2] || "";
    const tag = match[3].toUpperCase();
    const value = (match[4] || "").trim();

    if (level === 0) {
      currentTag = "";
      if (tag === "INDI" && xref) {
        currentKind = "INDI";
        currentId = xref;
        indis.set(xref, {
          id: xref,
          name: "Unknown",
          sex: "",
          birthDate: "",
          birthPlace: "",
          deathDate: "",
          deathPlace: "",
          occupation: "",
          notes: [],
          famc: [],
          fams: [],
        });
      } else if (tag === "FAM" && xref) {
        currentKind = "FAM";
        currentId = xref;
        fams.set(xref, { id: xref, chil: [] });
      } else {
        currentKind = null;
        currentId = "";
      }
      continue;
    }

    if (currentKind === "INDI") {
      const p = indis.get(currentId);
      if (!p) continue;
      if (level === 1) {
        currentTag = tag;
        if (tag === "NAME" && value) {
          p.name = value.replace(/\//g, "").replace(/\s+/g, " ").trim() || "Unknown";
        } else if (tag === "SEX") {
          p.sex = value;
        } else if (tag === "OCCU" && value) {
          p.occupation = value;
        } else if (tag === "NOTE" && value) {
          p.notes.push(value);
        } else if (tag === "FAMC" && value) {
          p.famc.push(value);
        } else if (tag === "FAMS" && value) {
          p.fams.push(value);
        }
      } else if (level === 2) {
        if (currentTag === "BIRT") {
          if (tag === "DATE") p.birthDate = value;
          else if (tag === "PLAC") p.birthPlace = value;
        } else if (currentTag === "DEAT") {
          if (tag === "DATE") p.deathDate = value;
          else if (tag === "PLAC") p.deathPlace = value;
        } else if (currentTag === "NOTE" && (tag === "CONT" || tag === "CONC")) {
          if (p.notes.length === 0) p.notes.push(value);
          else p.notes[p.notes.length - 1] += (tag === "CONT" ? "\n" : "") + value;
        }
      }
    } else if (currentKind === "FAM") {
      const f = fams.get(currentId);
      if (!f) continue;
      if (level === 1) {
        currentTag = tag;
        if (tag === "HUSB") f.husb = value;
        else if (tag === "WIFE") f.wife = value;
        else if (tag === "CHIL") f.chil.push(value);
      } else if (level === 2 && currentTag === "MARR") {
        if (tag === "DATE") f.marrDate = value;
        else if (tag === "PLAC") f.marrPlace = value;
      }
    }
  }

  const cleanId = (xref: string) =>
    "ged-" + xref.replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();

  const result: HouseholdPerson[] = [];
  for (const p of indis.values()) {
    const parents: string[] = [];
    const spouses: string[] = [];

    for (const famId of p.famc) {
      const f = fams.get(famId);
      if (!f) continue;
      if (f.husb && indis.has(f.husb)) parents.push(cleanId(f.husb));
      if (f.wife && indis.has(f.wife)) parents.push(cleanId(f.wife));
    }
    for (const famId of p.fams) {
      const f = fams.get(famId);
      if (!f) continue;
      if (f.husb && f.husb !== p.id && indis.has(f.husb)) spouses.push(cleanId(f.husb));
      if (f.wife && f.wife !== p.id && indis.has(f.wife)) spouses.push(cleanId(f.wife));
    }

    const birthStr = [p.birthDate, p.birthPlace].filter(Boolean).join(", ") || "Unknown";
    const deathStr = [p.deathDate, p.deathPlace].filter(Boolean).join(", ") || "Unknown";
    const places = [p.birthPlace, p.deathPlace].filter(Boolean);
    const noteText = p.notes.join(" ").trim();

    result.push({
      id: cleanId(p.id),
      name: p.name,
      line: "Imported GEDCOM Tree",
      birth: birthStr,
      death: deathStr,
      places: places.length ? Array.from(new Set(places)) : ["Unknown"],
      occupation: p.occupation || undefined,
      confidence: "LEAD",
      story:
        noteText ||
        (p.occupation
          ? `Imported from local GEDCOM file. Recorded occupation: ${p.occupation}.`
          : "Imported from local GEDCOM file. Verify against original primary records."),
      records: [
        {
          title: "Imported GEDCOM Entry (" + p.id + ")",
          quote: `NAME ${p.name} | BIRT ${birthStr} | DEAT ${deathStr}${p.occupation ? " | OCCU " + p.occupation : ""}`,
          sourceType: "[gedcom]",
          citation: "Client-side GEDCOM upload (unverified tree file)",
          confidence: "LEAD",
        },
      ],
      conflicts: "GEDCOM file entries are treated as leads until verified against primary records.",
      parents: Array.from(new Set(parents)),
      spouses: Array.from(new Set(spouses)),
      sourceTag: "gedcom",
    });
  }

  return result;
}

/**
 * Generates a small valid GEDCOM 5.5.1 sample strictly from real ancestors.json records
 * (Dugald McLean, Annabella McPherson, Nancy (Ann) McLean, John Kennedy).
 * No invented names or dates.
 */
export function buildSampleGedcomFromAncestors(all: HouseholdPerson[]): string {
  const wanted = ["dugald-mclean", "annabella-mcpherson", "nancy-ann-mclean", "john-kennedy"];
  const picked = wanted
    .map((id) => all.find((p) => p.id === id))
    .filter((p): p is HouseholdPerson => Boolean(p));

  const lines: string[] = [
    "0 HEAD",
    "1 SOUR GarretsonRoots",
    "1 GEDC",
    "2 VERS 5.5.1",
    "2 FORM LINEAGE-LINKED",
    "1 CHAR UTF-8",
  ];

  const xrefMap = new Map<string, string>();
  picked.forEach((p, idx) => xrefMap.set(p.id, `@I${idx + 1}@`));

  const splitDatePlace = (raw: string): { date: string; place: string } => {
    const idx = raw.indexOf(",");
    if (idx === -1) return { date: raw.trim(), place: "" };
    return { date: raw.slice(0, idx).trim(), place: raw.slice(idx + 1).trim() };
  };

  for (const p of picked) {
    const xref = xrefMap.get(p.id)!;
    const parts = p.name.split(" ");
    const surname = parts.length > 1 ? parts[parts.length - 1] : p.name;
    const given = parts.length > 1 ? parts.slice(0, -1).join(" ") : "";
    const b = splitDatePlace(p.birth || "");
    const d = splitDatePlace(p.death || "");

    lines.push(`0 ${xref} INDI`);
    lines.push(`1 NAME ${given} /${surname}/`);
    if (p.id === "dugald-mclean" || p.id === "john-kennedy") lines.push("1 SEX M");
    if (p.id === "annabella-mcpherson" || p.id === "nancy-ann-mclean") lines.push("1 SEX F");
    if (b.date || b.place) {
      lines.push("1 BIRT");
      if (b.date) lines.push(`2 DATE ${b.date}`);
      if (b.place) lines.push(`2 PLAC ${b.place}`);
    }
    if (d.date || d.place) {
      lines.push("1 DEAT");
      if (d.date) lines.push(`2 DATE ${d.date}`);
      if (d.place) lines.push(`2 PLAC ${d.place}`);
    }
    if (p.id === "dugald-mclean") lines.push("1 OCCU Farmer (1841 Scotland Census, Torranmore)");
    if (p.story) lines.push(`1 NOTE ${p.story.replace(/\s+/g, " ").trim()}`);
    if (p.id === "dugald-mclean" || p.id === "annabella-mcpherson") lines.push("1 FAMS @F1@");
    if (p.id === "nancy-ann-mclean") {
      lines.push("1 FAMC @F1@");
      lines.push("1 FAMS @F2@");
    }
    if (p.id === "john-kennedy") lines.push("1 FAMS @F2@");
  }

  const dug = xrefMap.get("dugald-mclean");
  const ann = xrefMap.get("annabella-mcpherson");
  const nan = xrefMap.get("nancy-ann-mclean");
  const jk = xrefMap.get("john-kennedy");

  if (dug && ann) {
    lines.push("0 @F1@ FAM");
    lines.push(`1 HUSB ${dug}`);
    lines.push(`1 WIFE ${ann}`);
    if (nan) lines.push(`1 CHIL ${nan}`);
  }
  if (jk && nan) {
    lines.push("0 @F2@ FAM");
    lines.push(`1 HUSB ${jk}`);
    lines.push(`1 WIFE ${nan}`);
  }
  lines.push("0 TRLR");
  return lines.join("\n");
}
