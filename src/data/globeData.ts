import ancestorsRaw from "./ancestors.json";
import { STORY_VIDEOS, type Confidence, type WorldDef } from "./worlds";

export interface SourceRecord {
  title: string;
  quote: string;
  sourceType: string;
  citation: string;
  url?: string;
  confidence: Confidence;
}

export interface Ancestor {
  id: string;
  name: string;
  line: string;
  side: "Maternal" | "Paternal";
  birth: string;
  death: string;
  places: string[];
  confidence: Confidence;
  fsId?: string;
  worldId?: WorldDef["id"];
  story: string;
  records: SourceRecord[];
  conflicts: string;
  parents: string[];
  image?: string;
}

export interface GlobeEvent {
  id: string;
  title: string;
  subtitle: string;
  year: number;
  yearEnd: number;
  lat: number;
  lon: number;
  placeLabel: string;
  kind: "world-photoreal" | "world-v1" | "story" | "event" | "cluster";
  confidence: Confidence;
  quote: string;
  citation: string;
  worldId?: WorldDef["id"];
  videoId?: string;
  ancestorIds: string[];
  eraTag: string;
}

export interface MigrationArc {
  id: string;
  label: string;
  yearStart: number;
  yearEnd: number;
  fromLat: number;
  fromLon: number;
  toLat: number;
  toLon: number;
  color: string;
  confidence: Confidence;
}

export interface ScotlandNpcDef {
  id: string;
  name: string;
  role: string;
  yearsLabel: string;
  ancestorId?: string;
  videoUrl: string;
  posterUrl: string;
  voiceUrl: string;
  /** Position in the 3D Kilmartin courtyard (meters) */
  position: [number, number, number];
  height: number;
  confidence: Confidence;
  spokenLine: string;
  recordTitle: string;
  recordQuote: string;
  citation: string;
  whatArguesAgainst: string;
  disclaimer: string;
}

export const SCOTLAND_NPCS: ScotlandNpcDef[] = [
  {
    id: "npc-annabella",
    name: "Annabella McPherson",
    role: "Crofter's Wife at Torranmore",
    yearsLabel: "c. 1791 – 1861",
    ancestorId: "annabella-mcpherson",
    videoUrl: "media/npc_annabella.mp4",
    posterUrl: "media/npc_annabella.jpg",
    voiceUrl: "media/voice_annabella.mp3",
    position: [-2.6, 0, -5.8],
    height: 1.72,
    confidence: "PROVEN",
    spokenLine:
      "Welcome to Torranmore in Kilmartin Parish. On the 1841 Scotland census, my husband Dugald and I are recorded here with our children John and Jane. Years later in Aldborough Township, Ontario, my Purcell Cemetery stone names me Annabella McPherson, wife of Dugald McLean, a native of Kilmartin Parish, Argyleshire.",
    recordTitle: "Purcell Cemetery Stone No. 113 & 1841 Kilmartin Census",
    recordQuote:
      `"In / memory of / Annabella / McPHERSON / wife of / Dugald / McLEAN / died / May 18, 1861 / AE 70 yrs / a native of Argyleshire / Kilmartin Parish / Scotland" — and 1841 Scotland Census, Torranmore, Kilmartin: "MCLEAN Dugald M 50 Farmer Argyllshire | MCLEAN Anabella F 50 Argyllshire | MCLEAN John M 16 | MCLEAN Jane F 14"`,
    citation: "Elgin County OGS Purcell Cemetery Transcript (No. 113) & FreeCEN 1841 Scotland Census, Piece 521, ED 1, p. 5 [typed transcripts]",
    whatArguesAgainst:
      "Her parents in Kilmartin Parish remain unproven; 1841 adult ages were rounded down to multiples of 5, and older children (Malcolm, Mary, Ann/Nancy) were not listed in the 1841 Torranmore household.",
    disclaimer: "Artist's recreation — not a real likeness. Spoken lines paraphrase and quote verified primary records only.",
  },
  {
    id: "npc-dugald",
    name: "Dugald McLean",
    role: "Farmer at Torranmore, Kilmartin",
    yearsLabel: "c. 1796 – 1877",
    ancestorId: "dugald-mclean",
    videoUrl: "media/npc_dugald.mp4",
    posterUrl: "media/npc_dugald.jpg",
    voiceUrl: "media/voice_dugald.mp3",
    position: [2.7, 0, -5.2],
    height: 1.82,
    confidence: "PROVEN",
    spokenLine:
      "I am Dugald McLean, farmer at Torranmore here in Kilmartin Parish on the 1841 census. Before 1849 we crossed the sea to Aldborough Township in Elgin County, Ontario. My 1877 Surrogate Court estate file, number 711, names our daughter Ann, wife of John Kennedy, and names John Kennedy as my son-in-law and executor.",
    recordTitle: "Purcell Stone No. 112 & Elgin Surrogate Court Estate File 711",
    recordQuote:
      `"Dugald / McLEAN / died / Sept. 30, 1877 / aged / 80 y'rs / a native of / Argyleshire Scotland / Kilmartin Parish" — Estate File 711 (MFNO 1380): "executors: John McLean, Aldborough, farmer and son; John Kennedy, son-in-law | CHILDREN: Ann, wife of John Kennedy; John McLean; Jane, wife of Duncan Campbell; Dougald McLean, resides abroad"`,
    citation: "Elgin County OGS Purcell Cemetery Transcript (No. 112) & Elgin County Surrogate Court Estates.pdf, p. 364 [typed transcripts]",
    whatArguesAgainst:
      "1841 census age '50' (50–54) implies birth c. 1787–1791 while his gravestone 'aged 80' in 1877 implies c. 1796–97. Estate file 711 calls his daughter 'Ann' rather than 'Nancy', and does not name her mother explicitly.",
    disclaimer: "Artist's recreation — not a real likeness. Spoken lines paraphrase and quote verified primary records only.",
  },
  {
    id: "npc-minister",
    name: "Kilmartin Session Clerk",
    role: "Keeper of Kilmartin OPR 521 (1841)",
    yearsLabel: "Historical Role · Kilmartin Kirk",
    videoUrl: "media/npc_minister.mp4",
    posterUrl: "media/npc_minister.jpg",
    voiceUrl: "media/voice_minister.mp3",
    position: [0.4, 0, 5.8],
    height: 1.8,
    confidence: "LEAD",
    spokenLine:
      "Here in Kilmartin Parish, our Old Parish Registers — OPR 521 — hold baptisms from 1747 and marriages from 1746. Those original Scottish pages are held on ScotlandsPeople and remain the brick wall that could reveal the parents of Dugald McLean and Annabella McPherson, and whether John Kennedy came from nearby Argyll.",
    recordTitle: "Brick Wall: Kilmartin Old Parish Registers (OPR 521)",
    recordQuote:
      "Kilmartin Parish (NRS Parish No. 521) holds baptisms from 1747 and marriages for 1746–1819 and 1820–1854. No record reached in this research names a parent for Dugald McLean, Annabella McPherson, or John Kennedy (whose own Scottish parish remains unknown).",
    citation: "National Records of Scotland / ScotlandsPeople OPR 521 & Group B McLean/McPherson Research Report (26 Dec 2026)",
    whatArguesAgainst:
      "Do NOT assume John Kennedy was from Kilmartin Parish — only the McLean/McPherson line is proven to Kilmartin. John Kennedy's Scottish parish is still an open brick wall.",
    disclaimer: "Artist's recreation of a 1840s Church of Scotland parish clerk — not a named ancestor or real likeness.",
  },
];

export const ANCESTORS = ancestorsRaw as Ancestor[];

// Verified coordinates for ancestor places found in ancestors.json
const PLACE_COORDS: Array<{ match: RegExp; lat: number; lon: number; label: string }> = [
  { match: /kilmartin|argyll|argyleshire|scotland/i, lat: 56.132, lon: -5.486, label: "Kilmartin Parish, Argyll, Scotland" },
  { match: /aldborough|clachan|elgin|ontario/i, lat: 42.596, lon: -81.708, label: "Aldborough Twp, Elgin Co., Ontario" },
  { match: /golconda|pope county/i, lat: 37.364, lon: -88.485, label: "Golconda, Pope County, Illinois" },
  { match: /saline county|harrisburg/i, lat: 37.752, lon: -88.540, label: "Saline County, Illinois" },
  { match: /ovid|fayette|romulus|seneca|willard|waterloo/i, lat: 42.676, lon: -76.823, label: "Seneca County (Ovid / Romulus), NY" },
  { match: /dutchess|dover|patterson/i, lat: 41.741, lon: -73.575, label: "Dutchess County (Dover), NY" },
  { match: /addison|steuben/i, lat: 42.104, lon: -77.234, label: "Addison, Steuben County, NY" },
  { match: /newfane|niagara/i, lat: 43.285, lon: -78.709, label: "Newfane, Niagara County, NY" },
  { match: /oxford|pontiac|waterford|brandon|ortonville|oakland/i, lat: 42.824, lon: -83.265, label: "Oxford & Oakland County, Michigan" },
  { match: /novesta|tuscola/i, lat: 43.524, lon: -83.175, label: "Novesta, Tuscola County, Michigan" },
  { match: /wadena|minnesota/i, lat: 46.440, lon: -95.136, label: "Wadena County, Minnesota" },
  { match: /fauquier/i, lat: 38.739, lon: -77.810, label: "Fauquier County, Virginia" },
  { match: /pulaski|virginia/i, lat: 37.065, lon: -80.715, label: "Virginia (Pulaski / Shenandoah)" },
  { match: /wilson county|tennessee/i, lat: 36.156, lon: -86.298, label: "Wilson County, Tennessee" },
  { match: /kentucky/i, lat: 37.839, lon: -84.270, label: "Kentucky" },
  { match: /missouri/i, lat: 38.573, lon: -92.603, label: "Missouri" },
  { match: /michigan/i, lat: 42.95, lon: -83.68, label: "Michigan" },
  { match: /new york/i, lat: 42.75, lon: -76.5, label: "Upstate New York" },
];

export function extractYear(str?: string): number | null {
  if (!str) return null;
  const m = str.match(/\b(1[6-9]\d\d|20\d\d)\b/);
  return m ? parseInt(m[1], 10) : null;
}

export const CURATED_GLOBE_EVENTS: GlobeEvent[] = [
  {
    id: "ev-scotland-kilmartin",
    title: "Torranmore, Kilmartin Parish",
    subtitle: "Photoreal 3D World · McLean & McPherson (1841)",
    year: 1791,
    yearEnd: 1849,
    lat: 56.132,
    lon: -5.486,
    placeLabel: "Kilmartin Parish, Argyll, Scotland",
    kind: "world-photoreal",
    confidence: "PROVEN",
    quote:
      "1841 Scotland Census, Torranmore, Kilmartin: Dugald McLean (50, Farmer), Anabella (50), John (16), Jane (14). Purcell Cemetery stones prove both were natives of Kilmartin Parish, Argyleshire. (John Kennedy's own Scottish parish remains unknown.)",
    citation: "FreeCEN 1841 Scotland Census (Piece 521, ED 1, p. 5) & Purcell Cemetery Stones 112–113",
    worldId: "scotland",
    videoId: STORY_VIDEOS[0]?.id,
    ancestorIds: ["dugald-mclean", "annabella-mcpherson", "nancy-ann-mclean", "john-kennedy"],
    eraTag: "1841 Scotland",
  },
  {
    id: "ev-ontario-aldborough",
    title: "Aldborough Twp Homestead",
    subtitle: "3D World (v1 · Upgrade Coming) · Kennedy & McLean",
    year: 1848,
    yearEnd: 1890,
    lat: 42.596,
    lon: -81.708,
    placeLabel: "Lot 5, Con. 2, Aldborough Twp, Elgin Co., Ontario",
    kind: "world-v1",
    confidence: "PROVEN",
    quote:
      "John Kennedy (d. 25 Jan 1887) and Ann/Nancy McLean (d. 24 Jan 1890) farmed Lot 5, Concession 2, Clachan PO. Dugald McLean's 1877 estate file 711 names 'Ann, wife of John Kennedy' and 'John Kennedy, son-in-law'.",
    citation: "1851/52 Canada West Census (e002346914) & Elgin Surrogate Court Estate File 711",
    worldId: "ontario",
    ancestorIds: ["john-kennedy", "nancy-ann-mclean", "dugald-mclean", "annabella-mcpherson", "neil-mcphail"],
    eraTag: "1848 Ontario",
  },
  {
    id: "ev-golconda-1834",
    title: "Golconda, Pope County (1834)",
    subtitle: "3D World (v1 · Upgrade Coming) · Happy Ham & Anderson King",
    year: 1814,
    yearEnd: 1870,
    lat: 37.364,
    lon: -88.485,
    placeLabel: "Golconda, Pope County, Illinois",
    kind: "world-v1",
    confidence: "PROVEN",
    quote:
      "Anderson King and Happy Ham married in Pope County, Illinois on 6 March 1834. Later censuses show her birthplace in Tennessee/Illinois, with her parentage remaining a brick wall at the 1834 marriage.",
    citation: "Pope County, Illinois Marriage Register (6 Mar 1834) & Federal Censuses 1850–1870",
    worldId: "golconda",
    videoId: STORY_VIDEOS[1]?.id,
    ancestorIds: ["happy-ham"],
    eraTag: "1834 Illinois",
  },
  {
    id: "ev-ny-dover-booth",
    title: "Rev. Elisha Booth · Dover, NY",
    subtitle: "Story Video & 3D World · Dutchess Baptist Ordination",
    year: 1795,
    yearEnd: 1835,
    lat: 41.741,
    lon: -73.575,
    placeLabel: "Dover & Patterson, Dutchess County, New York",
    kind: "story",
    confidence: "PROVEN",
    quote:
      "Dover Baptist church records show Elisha Booth ordained 30 June 1812, and the 1810 census records him at Patterson, Dutchess County, NY.",
    citation: "Dover Baptist Church Records (30 Jun 1812) & 1810 U.S. Census, Patterson, NY",
    worldId: "newyork",
    videoId: STORY_VIDEOS[2]?.id,
    ancestorIds: [],
    eraTag: "1812 New York",
  },
  {
    id: "ev-ny-seneca-hagerty",
    title: "Jacob C. & Hannah Hagerty · Ovid, NY",
    subtitle: "3D World (v1 · Upgrade Coming) · Oak Hill Cemetery",
    year: 1809,
    yearEnd: 1887,
    lat: 42.676,
    lon: -76.823,
    placeLabel: "Seneca County (Ovid / Romulus), New York",
    kind: "world-v1",
    confidence: "PROVEN",
    quote:
      `Oak Hill Cemetery stone: "JACOB C. HAGERTY DIED NOV. 6, 1887 AE. 78 YRS. HANNAH, HIS WIFE DIED JULY 18, 1880 AE. 69 YRS."`,
    citation: "Oak Hill Cemetery Gravestone & NY Death Index (Willard, 1887)",
    worldId: "newyork",
    videoId: STORY_VIDEOS[3]?.id,
    ancestorIds: [],
    eraTag: "1887 New York",
  },
  {
    id: "ev-wadena-northup",
    title: "Frances Minnesota Northup · Wadena, MN",
    subtitle: "Northup Line · Born 2 Nov 1899",
    year: 1870,
    yearEnd: 1935,
    lat: 46.440,
    lon: -95.136,
    placeLabel: "Wadena, Wadena County, Minnesota",
    kind: "event",
    confidence: "PROVEN",
    quote: "Frances Minnesota Northup was born 2 November 1899 in Wadena, Minnesota (daughter of Frank S. Northup).",
    citation: "Minnesota Birth & Federal Census Records, Wadena County",
    ancestorIds: [],
    eraTag: "1899 Minnesota",
  },
  {
    id: "ev-virginia-fauber",
    title: "Fauber & Campbell Line · Virginia",
    subtitle: "Fauquier & Pulaski Counties, VA",
    year: 1790,
    yearEnd: 1865,
    lat: 38.739,
    lon: -77.810,
    placeLabel: "Fauquier & Pulaski Counties, Virginia",
    kind: "event",
    confidence: "LIKELY",
    quote: "Early Fauber and Campbell roots traced through Virginia county records before westward movement toward Missouri.",
    citation: "Fauber & Campbell Research Reports (Virginia Census & County Records)",
    ancestorIds: [],
    eraTag: "1800s Virginia",
  },
  {
    id: "ev-michigan-oxford",
    title: "Oxford & Tuscola Co., Michigan",
    subtitle: "Kennedy (1881), Dunn & Cook Lines",
    year: 1881,
    yearEnd: 1940,
    lat: 42.824,
    lon: -83.265,
    placeLabel: "Oxford & Oakland / Tuscola Counties, Michigan",
    kind: "event",
    confidence: "PROVEN",
    quote:
      "Roderick Kennedy moved from Aldborough, Ontario to Novesta, Tuscola County, Michigan in 1881; Doras Jean Cook was born 13 June 1936 in Brandon/Oxford Township, Oakland County, Michigan.",
    citation: "1940 U.S. Federal Census (Brandon Twp, MI) & Michigan / Ontario Migration Records",
    ancestorIds: ["doras"],
    eraTag: "1936 Michigan",
  },
];

export const MIGRATION_ARCS: MigrationArc[] = [
  {
    id: "arc-scot-ont",
    label: "McLean & Kennedy: Scotland → Aldborough, Ontario (1840s)",
    yearStart: 1841,
    yearEnd: 1890,
    fromLat: 56.132,
    fromLon: -5.486,
    toLat: 42.596,
    toLon: -81.708,
    color: "#f0c869",
    confidence: "PROVEN",
  },
  {
    id: "arc-ont-mi",
    label: "Roderick Kennedy: Aldborough, ON → Tuscola/Oakland Co., MI (1881)",
    yearStart: 1881,
    yearEnd: 1940,
    fromLat: 42.596,
    fromLon: -81.708,
    toLat: 43.524,
    toLon: -83.175,
    color: "#57d19b",
    confidence: "PROVEN",
  },
  {
    id: "arc-ny-mi",
    label: "Booth & Hagerty Lines: Upstate NY → Michigan",
    yearStart: 1850,
    yearEnd: 1940,
    fromLat: 42.676,
    fromLon: -76.823,
    toLat: 42.824,
    toLon: -83.265,
    color: "#6ec1e4",
    confidence: "LIKELY",
  },
  {
    id: "arc-va-il",
    label: "Southern Frontier: VA / TN / KY → Golconda, Pope Co., IL (1834)",
    yearStart: 1815,
    yearEnd: 1875,
    fromLat: 36.156,
    fromLon: -86.298,
    toLat: 37.364,
    toLon: -88.485,
    color: "#e69f5c",
    confidence: "LIKELY",
  },
  {
    id: "arc-mn-mi",
    label: "Northup Line: Wadena, MN → Michigan",
    yearStart: 1899,
    yearEnd: 1940,
    fromLat: 46.440,
    fromLon: -95.136,
    toLat: 42.824,
    toLon: -83.265,
    color: "#c69cf5",
    confidence: "PROVEN",
  },
];

/** Build regional ancestor clusters dynamically from all 137 deceased ancestors in ancestors.json */
export function buildAncestorClusters(): GlobeEvent[] {
  const groups = new Map<string, { lat: number; lon: number; label: string; ancestors: Ancestor[]; minY: number; maxY: number }>();

  for (const a of ANCESTORS) {
    const placeText = (a.places || []).join(" | ");
    const hit = PLACE_COORDS.find((p) => p.match.test(placeText));
    if (!hit) continue;
    // Skip places already represented by a curated pin unless we want to attach them
    const cur = CURATED_GLOBE_EVENTS.find((e) => Math.hypot(e.lat - hit.lat, e.lon - hit.lon) < 0.8);
    if (cur) {
      if (!cur.ancestorIds.includes(a.id)) cur.ancestorIds.push(a.id);
      continue;
    }
    const bY = extractYear(a.birth);
    const dY = extractYear(a.death);
    const y0 = bY ?? (dY ? dY - 60 : 1820);
    const y1 = dY ?? (bY ? bY + 65 : 1900);

    let g = groups.get(hit.label);
    if (!g) {
      g = { lat: hit.lat, lon: hit.lon, label: hit.label, ancestors: [], minY: y0, maxY: y1 };
      groups.set(hit.label, g);
    }
    g.ancestors.push(a);
    g.minY = Math.min(g.minY, y0);
    g.maxY = Math.max(g.maxY, y1);
  }

  const out: GlobeEvent[] = [];
  for (const [label, g] of groups.entries()) {
    const sample = g.ancestors.slice(0, 3).map((x) => x.name).join(", ");
    out.push({
      id: "cluster-" + label.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
      title: label,
      subtitle: `${g.ancestors.length} Ancestor${g.ancestors.length === 1 ? "" : "s"} · ${Math.max(1780, g.minY)}–${Math.min(1945, g.maxY)}`,
      year: Math.max(1785, g.minY),
      yearEnd: Math.min(1945, g.maxY),
      lat: g.lat,
      lon: g.lon,
      placeLabel: label,
      kind: "cluster",
      confidence: g.ancestors.some((x) => x.confidence === "PROVEN") ? "PROVEN" : "LIKELY",
      quote: `Recorded ancestors in this region include ${sample}${g.ancestors.length > 3 ? ` and ${g.ancestors.length - 3} more` : ""}.`,
      citation: "Compiled from verified Garretson family-history records (ancestors.json)",
      ancestorIds: g.ancestors.map((x) => x.id),
      eraTag: `${Math.max(1790, g.minY)}s`,
    });
  }
  return out;
}

export const ALL_GLOBE_EVENTS: GlobeEvent[] = [...CURATED_GLOBE_EVENTS, ...buildAncestorClusters()];
