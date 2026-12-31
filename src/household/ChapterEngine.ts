// Kilmartin 1840-1841 Playable Core-Loop Chapter Engine
// Rule: "Fixed history, free life." Hardship lowers spirits/money, never kills anyone; history always carries on.

export type SeasonId = "spring" | "summer" | "autumn" | "winter" | "census";
export type ChapterPhase = "intro" | "playing" | "event" | "record" | "reveal" | "summary" | "free";

export interface ChoreDef {
  id: string;
  charId: "annabella-mcpherson" | "dugald-mclean";
  shortName: string;
  label: string;
  icon: string;
  duration: number; // seconds
  x: number;
  z: number;
  faceX: number;
  faceZ: number;
  spinsWheel?: boolean;
  carriesPeat?: boolean;
  effects: {
    food?: number;
    peat?: number;
    shillings?: number;
    spirits?: number;
  };
  goalTag?: "peat" | "crop" | "sheep" | "wool" | "harvest" | "winter_warmth" | "winter_spirits";
  seasons?: SeasonId[];
}

export interface SeasonGoal {
  id: string;
  tag: NonNullable<ChoreDef["goalTag"]>;
  label: string;
  target: number;
}

export interface SeasonDef {
  id: SeasonId;
  title: string;
  subtitle: string;
  durationSec: number; // 1.5-2.0 min per season => ~6.5-8 min full chapter
  drainPerSec: { food: number; peat: number; spirits: number };
  goals: SeasonGoal[];
  tod: number;
}

export interface ChoiceOption {
  id: string;
  title: string;
  detail: string;
  effects: { food?: number; peat?: number; shillings?: number; spirits?: number };
  historyNote: string;
  logLabel: string;
}

export interface ChapterEvent {
  id: "neighbour_harvest" | "rent_day_shortfall" | "rent_day_paid";
  title: string;
  eyebrow: string;
  body: string;
  options: ChoiceOption[];
}

export interface ChapterResources {
  food: number;      // 0..100
  peat: number;      // 0..100
  shillings: number; // 0..99 (Autumn rent = 14s)
  spirits: number;   // 0..100
}

export interface ChapterSaveState {
  version: number;
  phase: ChapterPhase;
  introStep: number;
  seasonIdx: number;
  seasonElapsed: number;
  totalElapsed: number;
  resources: ChapterResources;
  goalProgress: Record<string, number>;
  choresCompleted: number;
  hardshipTicks: number;
  neighbourEventDone: boolean;
  rentEventDone: boolean;
  activeEventId: ChapterEvent["id"] | null;
  choicesMade: Array<{ eventId: string; optionId: string; logLabel: string; historyNote: string }>;
}

export const CHAPTER_STORAGE_KEY = "garretson_roots_ch1_kilmartin_v1";
export const AUTUMN_RENT_SHILLINGS = 14;

export const INTRO_CARDS = [
  {
    eyebrow: "Chapter 1 · Fixed History, Free Life",
    title: "Torranmore, Kilmartin · Spring 1840",
    body: "Dugald McLean and Annabella McPherson work a small Highland croft in Argyllshire. Guide their household through four seasons to the June 1841 census.",
    cta: "Next →",
  },
  {
    eyebrow: "How a Year Plays",
    title: "Tap a Person, Tap a Chore",
    body: "Stock Food and Peat, spin wool for Shillings before Autumn rent day, and keep Spirits steady. Hardship stings, never kills — history always carries on.",
    cta: "Begin Spring 1840 →",
  },
];

// Timing constants: 90 + 105 + 105 + 90 = 390s (6.5 min) + intro/events/cards (~1 min) = ~7.5 min normal playthrough.
// Players who complete season goals early and tap "End Season" finish in ~5-6 min.
export const SEASONS: SeasonDef[] = [
  {
    id: "spring",
    title: "Spring 1840",
    subtitle: "Plant kail & potatoes · Cut peat on the moss",
    durationSec: 90,
    drainPerSec: { food: 0.14, peat: 0.10, spirits: 0.03 },
    tod: 0.28,
    goals: [
      { id: "sp_peat", tag: "peat", label: "Cut & dry peat", target: 2 },
      { id: "sp_crop", tag: "crop", label: "Plant kailyard & potatoes", target: 2 },
    ],
  },
  {
    id: "summer",
    title: "Summer 1840",
    subtitle: "Sheep on the hill · Spin wool for rent",
    durationSec: 105,
    drainPerSec: { food: 0.15, peat: 0.05, spirits: 0.02 },
    tod: 0.42,
    goals: [
      { id: "su_sheep", tag: "sheep", label: "Tend sheep on the hill", target: 2 },
      { id: "su_wool", tag: "wool", label: "Spin wool for shillings", target: 2 },
    ],
  },
  {
    id: "autumn",
    title: "Autumn 1840",
    subtitle: "Bring in the harvest · Rent day (14s)",
    durationSec: 105,
    drainPerSec: { food: 0.14, peat: 0.12, spirits: 0.04 },
    tod: 0.60,
    goals: [
      { id: "au_harvest", tag: "crop", label: "Harvest potatoes & kail", target: 2 },
      { id: "au_peat", tag: "peat", label: "Stack peat for winter", target: 1 },
    ],
  },
  {
    id: "winter",
    title: "Winter 1840–41",
    subtitle: "Burn peat · Keep the hearth & spirits alive",
    durationSec: 90,
    drainPerSec: { food: 0.18, peat: 0.28, spirits: 0.09 },
    tod: 0.78,
    goals: [
      { id: "wi_warm", tag: "winter_warmth", label: "Cook & keep hearth", target: 2 },
      { id: "wi_spirits", tag: "winter_spirits", label: "Mend & lift spirits", target: 1 },
    ],
  },
];

export const CHORES: ChoreDef[] = [
  // Dugald McLean (Farmer)
  {
    id: "dugald_peat",
    charId: "dugald-mclean",
    shortName: "Cut Peat",
    label: "Cutting & stacking peat",
    icon: "🔥",
    duration: 5.5,
    x: 5.55,
    z: -1.35,
    faceX: 6.4,
    faceZ: -2.0,
    carriesPeat: true,
    effects: { peat: 20, spirits: -2 },
    goalTag: "peat",
  },
  {
    id: "dugald_kail",
    charId: "dugald-mclean",
    shortName: "Kailyard",
    label: "Working the kailyard & potatoes",
    icon: "🥔",
    duration: 6.0,
    x: -4.4,
    z: 4.3,
    faceX: -5.6,
    faceZ: 4.6,
    effects: { food: 18, spirits: 2 },
    goalTag: "crop",
  },
  {
    id: "dugald_sheep",
    charId: "dugald-mclean",
    shortName: "Sheep",
    label: "Tending sheep on the brae",
    icon: "🐑",
    duration: 6.0,
    x: 4.35,
    z: 4.15,
    faceX: 3.8,
    faceZ: 5.3,
    effects: { food: 8, shillings: 4, spirits: 4 },
    goalTag: "sheep",
  },
  {
    id: "dugald_water",
    charId: "dugald-mclean",
    shortName: "Water",
    label: "Fetching water from the burn",
    icon: "💧",
    duration: 4.5,
    x: 2.35,
    z: 1.95,
    faceX: 2.35,
    faceZ: 1.55,
    effects: { food: 8, spirits: 7 },
    goalTag: "winter_warmth",
  },
  // Annabella McPherson
  {
    id: "annabella_spin",
    charId: "annabella-mcpherson",
    shortName: "Spin Wool",
    label: "Spinning wool by the hearth",
    icon: "🧶",
    duration: 6.0,
    x: -1.52,
    z: 0.58,
    faceX: -1.1,
    faceZ: 0.55,
    spinsWheel: true,
    effects: { shillings: 5, spirits: 3 },
    goalTag: "wool",
  },
  {
    id: "annabella_cook",
    charId: "annabella-mcpherson",
    shortName: "Cook",
    label: "Cooking broth at the cauldron",
    icon: "🍲",
    duration: 5.0,
    x: 0.88,
    z: 0.62,
    faceX: 0.25,
    faceZ: 0.15,
    effects: { food: 16, peat: -4, spirits: 9 },
    goalTag: "winter_warmth",
  },
  {
    id: "annabella_mend",
    charId: "annabella-mcpherson",
    shortName: "Mend",
    label: "Mending plaid & lifting spirits",
    icon: "🧵",
    duration: 5.0,
    x: -0.45,
    z: 1.05,
    faceX: 0.25,
    faceZ: 0.15,
    effects: { peat: 6, spirits: 14 },
    goalTag: "winter_spirits",
  },
  {
    id: "annabella_warm",
    charId: "annabella-mcpherson",
    shortName: "Warm Up",
    label: "Warming hands at the peat hearth",
    icon: "🔥",
    duration: 4.5,
    x: 1.05,
    z: -0.2,
    faceX: 0.25,
    faceZ: 0.15,
    effects: { peat: -3, spirits: 10 },
    goalTag: "winter_warmth",
  },
  {
    id: "annabella_card",
    charId: "annabella-mcpherson",
    shortName: "Card Wool",
    label: "Carding wool for the spinning wheel",
    icon: "🪮",
    duration: 5.0,
    x: -1.7,
    z: 0.95,
    faceX: -1.12,
    faceZ: 0.55,
    effects: { spirits: 5, shillings: 1 },
    goalTag: "wool",
  },
  {
    id: "dugald_shear",
    charId: "dugald-mclean",
    shortName: "Shear",
    label: "Shearing the sheep",
    icon: "✂️",
    duration: 6.5,
    x: 4.3,
    z: 4.2,
    faceX: 3.8,
    faceZ: 5.3,
    effects: { shillings: 6, spirits: -1 },
    goalTag: "sheep",
    seasons: ["summer"],
  },
  {
    id: "annabella_kail",
    charId: "annabella-mcpherson",
    shortName: "Tend Kail",
    label: "Tending the kailyard cabbages",
    icon: "🥬",
    duration: 5.5,
    x: -4.7,
    z: 4.6,
    faceX: -5.6,
    faceZ: 4.6,
    effects: { food: 15, spirits: 4 },
    goalTag: "crop",
  },
];

export const EVENTS: Record<ChapterEvent["id"], ChapterEvent> = {
  neighbour_harvest: {
    id: "neighbour_harvest",
    eyebrow: "Summer 1840 · Neighbour's Call",
    title: "Rain Clouds Over Kilmartin",
    body: "A neighbour crofter at Torranmore asks Dugald to help bring in their hay before the Argyll rain breaks. Helping builds goodwill, but leaves less time for your own wool and turf.",
    options: [
      {
        id: "help_neighbour",
        title: "Help the neighbour's harvest",
        detail: "+14 Spirits · +6 Food · -2 Shillings",
        effects: { spirits: 14, food: 6, shillings: -2 },
        logLabel: "Helped neighbour's summer harvest",
        historyNote: "You lent a hand at a neighbour's harvest; no surviving Kilmartin record preserves those neighbourly days.",
      },
      {
        id: "work_own",
        title: "Stay and work your own croft",
        detail: "+5 Shillings · +10 Peat · -6 Spirits",
        effects: { shillings: 5, peat: 10, spirits: -6 },
        logLabel: "Worked own croft during summer rain",
        historyNote: "You kept to your own croft before the rain; the surviving records cannot tell us how Dugald spent that summer.",
      },
    ],
  },
  rent_day_shortfall: {
    id: "rent_day_shortfall",
    eyebrow: "Autumn 1840 · Martinmas Rent Day",
    title: "Short on the Factor's Rent (14s)",
    body: "The estate factor calls at Torranmore for 14 shillings rent. Your purse is short. How do you cover the balance?",
    options: [
      {
        id: "sell_sheep",
        title: "Sell a sheep from the brae",
        detail: "Covers rent · -10 Food · -6 Spirits",
        effects: { food: -10, spirits: -6 },
        logLabel: "Sold a sheep to meet Autumn rent",
        historyNote: "You sold a sheep to cover rent; the records can't tell us what Dugald and Annabella did on rent day 1840.",
      },
      {
        id: "work_away",
        title: "Take day-labour work away",
        detail: "Covers rent · -10 Peat · -10 Spirits",
        effects: { peat: -10, spirits: -10 },
        logLabel: "Took day-labour away to meet Autumn rent",
        historyNote: "You took work away from the croft to pay rent; no surviving estate rental for Torranmore has been read yet.",
      },
    ],
  },
  rent_day_paid: {
    id: "rent_day_paid",
    eyebrow: "Autumn 1840 · Martinmas Rent Day",
    title: "Rent Paid in Full (14s)",
    body: "You set 14 shillings on the table for the factor. The croft is secure for another Highland winter.",
    options: [
      {
        id: "pay_full",
        title: "Pay the 14 shillings",
        detail: "-14 Shillings · +10 Spirits",
        effects: { shillings: -AUTUMN_RENT_SHILLINGS, spirits: 10 },
        logLabel: "Paid Autumn rent in full (14s)",
        historyNote: "You paid the factor in full; no Torranmore rental book from 1840 has been examined yet to confirm how Dugald fared.",
      },
    ],
  },
};

// 100% grounded in /workspace/mclean-research/Group_B_McLean_McPherson_Report.md
export const CENSUS_RECORD_CARD = {
  eyebrow: "June 1841 · Enumerator's Sheet",
  title: "1841 Scotland Census — Torranmore, Kilmartin",
  confidence: "LIKELY" as const,
  sourceFormat: "Typed volunteer transcription (FreeCEN) · Original NRS image not yet viewed",
  sourceRef: "Piece 521 · Enumeration District 1 · Page 5 · Civil Parish: Kilmartin, Argyllshire",
  sourceUrl: "https://www.freecen.org.uk/search_records/5a14121af4040b9d6ef880bd",
  exactQuote:
    "Census: 1841 County: Argyllshire (ARL) District: Kilmartin Civil Parish: Kilmartin Piece: 521 Enumeration District: 1 Page: 5 ... House or Street Name: Torranmore ... MCLEAN Dugald M 50 Farmer Argyllshire | MCLEAN Anabella F 50 Argyllshire | MCLEAN John M 16 Argyllshire | MCLEAN Jane F 14 Argyllshire",
  caveat:
    "Why 'Likely' (not yet Proven): 1841 adult ages were rounded down to multiples of 5 ('50' means 50–54, whereas Dugald's 1877 stone suggests birth ~1796–97). Older children Malcolm (~20), Mary (~18), and Ann/Nancy (~17–21) are not listed in this household.",
};

export const WHAT_HAPPENED_NEXT = [
  {
    year: "Before May 1849",
    badge: "LIKELY" as const,
    text: "Not in the 1842 Aldborough census index (OGS typed index); Dugald and Annabella crossed from Argyll to Aldborough Township, Elgin County, Ontario by May 1849.",
  },
  {
    year: "1851/52",
    badge: "LIKELY" as const,
    text: "Daughter Ann (Nancy) and John Kennedy appear on the Aldborough census (LAC original image e002346914, p. 4) with young children Donald, Dougal, and Margret.",
  },
  {
    year: "18 May 1861",
    badge: "PROVEN" as const,
    text: 'Annabella McPherson died aged 70 in Aldborough. Purcell Cemetery stone #113 (OGS transcript): "wife of Dugald McLEAN ... native of Argyleshire, Kilmartin Parish, Scotland."',
  },
  {
    year: "30 Sept 1877",
    badge: "PROVEN" as const,
    text: "Dugald McLean died aged 80 in Aldborough (stone #112). Elgin County Estate File 711 (typed abstract, p. 364) names children Ann (wife of John Kennedy), John, Jane (wife of Duncan Campbell), Dougald (abroad), and deceased son Malcolm.",
  },
];

// Living-person privacy filter hook for Share links.
// In Chapter 1 (1840-41 Kilmartin), every person is deceased; when imported GEDCOM trees
// plug into chapters, this filter strips any person without a death date born within 110 years.
export function filterLivingPeopleForShare<T extends { death?: string; birth?: string }>(people: T[]): T[] {
  const cutoffYear = new Date().getFullYear() - 110;
  return people.filter((p) => {
    if (p.death && !/living|alive/i.test(p.death)) return true;
    const m = (p.birth || "").match(/\b(1\d{3}|20\d{2})\b/);
    if (m && parseInt(m[1], 10) < cutoffYear) return true;
    return false;
  });
}

export function buildChapterShareUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set("household", "scotland");
  url.searchParams.set("chapter", "kilmartin-1841");
  url.searchParams.delete("capture");
  return url.toString();
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function createInitialChapterState(): ChapterSaveState {
  return {
    version: 1,
    phase: "intro",
    introStep: 0,
    seasonIdx: 0,
    seasonElapsed: 0,
    totalElapsed: 0,
    resources: {
      food: 52,
      peat: 42,
      shillings: 4,
      spirits: 74,
    },
    goalProgress: {},
    choresCompleted: 0,
    hardshipTicks: 0,
    neighbourEventDone: false,
    rentEventDone: false,
    activeEventId: null,
    choicesMade: [],
  };
}

export class ChapterEngine {
  public state: ChapterSaveState;
  private saveAccum = 0;

  constructor(skipStorage = false) {
    this.state = (!skipStorage && this.load()) || createInitialChapterState();
  }

  public get currentSeason(): SeasonDef {
    return SEASONS[Math.min(this.state.seasonIdx, SEASONS.length - 1)];
  }

  public get seasonTimeLeft(): number {
    return Math.max(0, this.currentSeason.durationSec - this.state.seasonElapsed);
  }

  public get activeEvent(): ChapterEvent | null {
    return this.state.activeEventId ? EVENTS[this.state.activeEventId] : null;
  }

  public isHardship(): string | null {
    if (this.state.resources.peat <= 6) return "Cold hearth — spirits falling";
    if (this.state.resources.food <= 8) return "Lean rations — spirits falling";
    if (this.state.resources.spirits <= 25) return "Low spirits — hearth & mending help";
    return null;
  }

  public areSeasonGoalsMet(): boolean {
    return this.currentSeason.goals.every((g) => (this.state.goalProgress[g.id] || 0) >= g.target);
  }

  public getChoresForChar(charId: string): ChoreDef[] {
    return CHORES.filter((c) => c.charId === charId);
  }

  public nextIntro(): boolean {
    if (this.state.phase !== "intro") return false;
    if (this.state.introStep < INTRO_CARDS.length - 1) {
      this.state.introStep++;
    } else {
      this.state.phase = "playing";
    }
    this.save();
    return true;
  }

  public skipIntro(): void {
    if (this.state.phase === "intro") {
      this.state.phase = "playing";
      this.save();
    }
  }

  public applyChoreResult(chore: ChoreDef): Array<{ label: string; positive: boolean }> {
    const pops: Array<{ label: string; positive: boolean }> = [];
    const r = this.state.resources;
    const e = chore.effects;
    if (e.food) {
      r.food = clamp(r.food + e.food, 0, 100);
      pops.push({ label: `${e.food > 0 ? "+" : ""}${e.food} Food`, positive: e.food > 0 });
    }
    if (e.peat) {
      r.peat = clamp(r.peat + e.peat, 0, 100);
      pops.push({ label: `${e.peat > 0 ? "+" : ""}${e.peat} Peat`, positive: e.peat > 0 });
    }
    if (e.shillings) {
      r.shillings = clamp(r.shillings + e.shillings, 0, 99);
      pops.push({ label: `${e.shillings > 0 ? "+" : ""}${e.shillings}s`, positive: e.shillings > 0 });
    }
    if (e.spirits) {
      r.spirits = clamp(r.spirits + e.spirits, 0, 100);
      pops.push({ label: `${e.spirits > 0 ? "+" : ""}${e.spirits} Spirits`, positive: e.spirits > 0 });
    }
    this.state.choresCompleted++;

    // Advance matching goals in current season
    if (chore.goalTag) {
      for (const g of this.currentSeason.goals) {
        if (g.tag === chore.goalTag) {
          this.state.goalProgress[g.id] = Math.min(g.target, (this.state.goalProgress[g.id] || 0) + 1);
        }
      }
    }

    // Trigger Summer neighbour choice after 2 chores in Summer if not yet seen
    if (this.currentSeason.id === "summer" && !this.state.neighbourEventDone) {
      const summerTotal = this.currentSeason.goals.reduce((acc, g) => acc + (this.state.goalProgress[g.id] || 0), 0);
      if (summerTotal >= 2) {
        this.triggerEvent("neighbour_harvest");
      }
    }

    this.save();
    return pops;
  }

  public triggerEvent(id: ChapterEvent["id"]): void {
    this.state.activeEventId = id;
    this.state.phase = "event";
    if (id === "neighbour_harvest") this.state.neighbourEventDone = true;
    if (id === "rent_day_shortfall" || id === "rent_day_paid") this.state.rentEventDone = true;
    this.save();
  }

  public chooseEventOption(optionId: string): { nextSeason: boolean } {
    const ev = this.activeEvent;
    if (!ev) return { nextSeason: false };
    const opt = ev.options.find((o) => o.id === optionId) || ev.options[0];
    const r = this.state.resources;
    const e = opt.effects;
    if (e.food) r.food = clamp(r.food + e.food, 0, 100);
    if (e.peat) r.peat = clamp(r.peat + e.peat, 0, 100);
    if (e.shillings) r.shillings = clamp(r.shillings + e.shillings, 0, 99);
    if (e.spirits) r.spirits = clamp(r.spirits + e.spirits, 0, 100);

    // If rent shortfall, remaining shillings go to the factor
    if (ev.id === "rent_day_shortfall") {
      r.shillings = Math.max(0, r.shillings - Math.min(r.shillings, AUTUMN_RENT_SHILLINGS));
    }

    this.state.choicesMade.push({
      eventId: ev.id,
      optionId: opt.id,
      logLabel: opt.logLabel,
      historyNote: opt.historyNote,
    });
    this.state.activeEventId = null;
    this.state.phase = "playing";

    const wasRent = ev.id === "rent_day_shortfall" || ev.id === "rent_day_paid";
    if (wasRent && this.currentSeason.id === "autumn") {
      this.state.seasonIdx = 3; // Winter 1840-41
      this.state.seasonElapsed = 0;
      this.save();
      return { nextSeason: true };
    }
    this.save();
    return { nextSeason: false };
  }

  public tick(dt: number): { seasonChanged: boolean; eventTriggered: ChapterEvent["id"] | null; reachedCensus: boolean } {
    if (this.state.phase !== "playing") {
      return { seasonChanged: false, eventTriggered: null, reachedCensus: false };
    }
    const safeDt = Math.min(Math.max(dt, 0), 0.25);
    this.state.seasonElapsed += safeDt;
    this.state.totalElapsed += safeDt;

    const s = this.currentSeason;
    const r = this.state.resources;
    r.food = clamp(r.food - s.drainPerSec.food * safeDt, 0, 100);
    r.peat = clamp(r.peat - s.drainPerSec.peat * safeDt, 0, 100);
    const hardshipExtra = (r.food <= 8 ? 0.35 : 0) + (r.peat <= 6 ? 0.42 : 0);
    r.spirits = clamp(r.spirits - (s.drainPerSec.spirits + hardshipExtra) * safeDt, 5, 100);
    if (hardshipExtra > 0) this.state.hardshipTicks += safeDt;

    // Mid-summer neighbour event trigger if time passes 38s
    if (s.id === "summer" && !this.state.neighbourEventDone && this.state.seasonElapsed >= 38) {
      this.triggerEvent("neighbour_harvest");
      return { seasonChanged: false, eventTriggered: "neighbour_harvest", reachedCensus: false };
    }

    // End of season timer
    if (this.state.seasonElapsed >= s.durationSec) {
      return this.advanceSeason();
    }

    this.saveAccum += safeDt;
    if (this.saveAccum >= 3) {
      this.saveAccum = 0;
      this.save();
    }
    return { seasonChanged: false, eventTriggered: null, reachedCensus: false };
  }

  public advanceSeason(): { seasonChanged: boolean; eventTriggered: ChapterEvent["id"] | null; reachedCensus: boolean } {
    const s = this.currentSeason;
    // Ensure Summer neighbour event happens before leaving Summer
    if (s.id === "summer" && !this.state.neighbourEventDone) {
      this.triggerEvent("neighbour_harvest");
      return { seasonChanged: false, eventTriggered: "neighbour_harvest", reachedCensus: false };
    }
    // Autumn ends with Martinmas Rent Day
    if (s.id === "autumn" && !this.state.rentEventDone) {
      const evId: ChapterEvent["id"] =
        this.state.resources.shillings >= AUTUMN_RENT_SHILLINGS ? "rent_day_paid" : "rent_day_shortfall";
      this.triggerEvent(evId);
      return { seasonChanged: false, eventTriggered: evId, reachedCensus: false };
    }
    // Winter ends at June 1841 Census Day
    if (s.id === "winter") {
      this.state.phase = "record";
      this.save();
      return { seasonChanged: false, eventTriggered: null, reachedCensus: true };
    }
    // Advance Spring -> Summer, Summer -> Autumn
    this.state.seasonIdx = Math.min(SEASONS.length - 1, this.state.seasonIdx + 1);
    this.state.seasonElapsed = 0;
    this.save();
    return { seasonChanged: true, eventTriggered: null, reachedCensus: false };
  }

  public nextEndCard(): ChapterPhase {
    if (this.state.phase === "record") this.state.phase = "reveal";
    else if (this.state.phase === "reveal") this.state.phase = "summary";
    else if (this.state.phase === "summary") this.state.phase = "free";
    this.save();
    return this.state.phase;
  }

  public reset(startPlaying = false): void {
    this.state = createInitialChapterState();
    if (startPlaying) this.state.phase = "playing";
    this.save();
  }

  public save(): void {
    try {
      window.localStorage.setItem(CHAPTER_STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore private browsing / quota errors
    }
  }

  private load(): ChapterSaveState | null {
    try {
      const raw = window.localStorage.getItem(CHAPTER_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.version === 1 && parsed.resources) return parsed as ChapterSaveState;
    } catch {
      // ignore corrupt storage
    }
    return null;
  }
}

export interface InteractableDef {
  id: string;
  title: string;
  icon: string;
  x: number;
  z: number;
  radius: number;
  choreIds: string[];
}

export const INTERACTABLES: InteractableDef[] = [
  { id: "spinning_wheel", title: "Spinning Wheel", icon: "🧶", x: -1.12, z: 0.55, radius: 0.8, choreIds: ["annabella_spin", "annabella_card"] },
  { id: "peat_hearth", title: "Peat Hearth", icon: "🍲", x: 0.25, z: 0.15, radius: 1.0, choreIds: ["annabella_cook", "annabella_mend", "annabella_warm"] },
  { id: "mending_bench", title: "Wool Basket", icon: "🧵", x: -1.68, z: 0.66, radius: 0.55, choreIds: ["annabella_mend", "annabella_spin"] },
  { id: "peat_stack", title: "Peat Stack", icon: "🔥", x: 6.4, z: -2.0, radius: 1.25, choreIds: ["dugald_peat"] },
  { id: "kailyard", title: "Kailyard Plot", icon: "🥔", x: -5.6, z: 4.6, radius: 1.7, choreIds: ["dugald_kail", "annabella_kail"] },
  { id: "sheep_brae", title: "Sheep", icon: "🐑", x: 3.9, z: 5.2, radius: 1.9, choreIds: ["dugald_sheep", "dugald_shear"] },
  { id: "water_burn", title: "Water Bucket", icon: "💧", x: 2.35, z: 1.55, radius: 0.62, choreIds: ["dugald_water"] },
];
