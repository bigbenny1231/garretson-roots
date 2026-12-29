export type Confidence = "PROVEN" | "LIKELY" | "LEAD" | "RULED OUT";

export interface WorldNode {
  id: string;
  kind: "record" | "ancestor" | "cinema" | "brickwall";
  title: string;
  subtitle: string;
  x: number;
  z: number;
  ancestorId?: string;
  videoId?: string;
  confidence?: Confidence;
  sourceType?: string;
  quote?: string;
  citation?: string;
  url?: string;
  whatArguesAgainst?: string;
  brickWallSteps?: string[];
}

export interface QuizQuestion {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface StoryVideo {
  id: string;
  worldId: string;
  title: string;
  era: string;
  videoUrl: string;
  posterUrl: string;
  caption: string;
  historicalNote: string;
}

export interface HowTheyLived {
  eraTitle: string;
  housing: string;
  workAndFarming: string;
  travelAndCommunity: string;
  churchAndRecords: string;
  sources: string;
}

export interface WorldDef {
  id: "scotland" | "ontario" | "golconda" | "newyork";
  name: string;
  shortName: string;
  era: string;
  lineLabel: string;
  tagline: string;
  backdropImage: string;
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  ambientColor: string;
  groundPrimary: string;
  groundSecondary: string;
  spawn: [number, number];
  nodes: WorldNode[];
  quiz: QuizQuestion;
  howTheyLived: HowTheyLived;
}

export const STORY_VIDEOS: StoryVideo[] = [
  {
    id: "vid-scotland",
    worldId: "scotland",
    title: "Leaving Kilmartin Parish",
    era: "Argyll, Scotland · c. 1840s",
    videoUrl: "media/story_scotland.mp4",
    posterUrl: "media/scene_scotland.jpg",
    caption: "Artist's Recreation — Highland families departing stone crofts in Argyll toward the sea loch and emigrant ships bound for Upper Canada.",
    historicalNote: "Dugald McLean (~1794–1877) and Annabella McPherson (~1791–1861) were natives of Kilmartin Parish, Argyll (Purcell Cemetery stones). John Kennedy (b. ~1811–1817, Scotland) settled in Aldborough Township, Elgin County, Ontario and married Nancy (Ann) McLean about 1848."
  },
  {
    id: "vid-golconda",
    worldId: "golconda",
    title: "Marriage at Golconda on the Ohio",
    era: "Pope County, Illinois · April 1834",
    videoUrl: "media/story_golconda.mp4",
    posterUrl: "media/scene_golconda.jpg",
    caption: "Artist's Recreation — Happy Ham and (W.) Anderson King stepping out of the rustic county courthouse in Golconda overlooking the Ohio River.",
    historicalNote: "Pope County Marriage Book A, p. 180 proves Happy Ham and (W.) Anderson King married on 26/27 April 1834 in Golconda, Illinois—establishing her maiden name as Ham, not Vaughn."
  },
  {
    id: "vid-ny-church",
    worldId: "newyork",
    title: "Ordination of Elder Elisha Booth",
    era: "Dutchess County, New York · June 1812",
    videoUrl: "media/story_ny_church.mp4",
    posterUrl: "media/scene_ny_church.jpg",
    caption: "Artist's Recreation — A country Baptist meetinghouse in Dutchess County, where a council ordained Elisha Booth to preach on 30 June 1812.",
    historicalNote: "Records of the First Baptist Church of Dover (1915) record: 'A Council called, June 30th, 1812, which ordained Elisha Booth.' He later pastored in Dutchess County before moving west to Addison, Steuben County."
  },
  {
    id: "vid-ny-farm",
    worldId: "newyork",
    title: "Jacob & Hannah Hagerty's Finger Lakes Farm",
    era: "Seneca County, New York · c. 1850s",
    videoUrl: "media/story_ny_farm.mp4",
    posterUrl: "media/scene_ny_farm.jpg",
    caption: "Artist's Recreation — Stone walls, orchard, and timber farmhouse in the rolling hills of Seneca County, where Jacob Coe Hagerty and Hannah H. Van Etten raised their family.",
    historicalNote: "Born in New Jersey in 1809, Jacob Coe Hagerty came to Ithaca at age 20, married Hannah H. Van Etten, and farmed in Tompkins and Seneca counties. Both rest at Oak Hill Cemetery, Varick."
  }
];

export const WORLDS: WorldDef[] = [
  {
    id: "scotland",
    name: "Kilmartin Parish, Argyll",
    shortName: "Scotland",
    era: "c. 1811–1848",
    lineLabel: "Kennedy & McLean",
    tagline: "Stone crofts, heather hills, and the sea loch departure to Canada",
    backdropImage: "media/scene_scotland.jpg",
    skyTop: "#2c3d4f",
    skyHorizon: "#a8b6be",
    fogColor: "#95a5ae",
    fogDensity: 0.015,
    sunColor: "#ffe4be",
    sunIntensity: 1.9,
    sunPos: [30, 26, -24],
    ambientColor: "#6d8294",
    groundPrimary: "#4b5a3c",
    groundSecondary: "#5e4c59",
    spawn: [0, 14],
    nodes: [
      {
        id: "sc-rec-1",
        kind: "record",
        title: "Purcell Cemetery Inscriptions",
        subtitle: "Kilmartin Parish Origin · PROVEN",
        x: -7,
        z: 5,
        confidence: "PROVEN",
        sourceType: "[typed]",
        quote: "Dugald McLean (d. 30 Sep 1877) and Annabella McPherson (d. 18 May 1861) — both gravestones in Purcell Cemetery state they were natives of Kilmartin Parish, Argyll, Scotland.",
        citation: "Purcell Cemetery, Aldborough Township, Elgin County, Ontario",
        whatArguesAgainst: "While Dugald and Annabella's Kilmartin origin is proven by their stones, linking them as Nancy (Ann) McLean's parents is marked LIKELY because no marriage or probate record explicitly names Nancy as their daughter."
      },
      {
        id: "sc-rec-2",
        kind: "record",
        title: "John Kennedy's Scottish Birth",
        subtitle: "1851–1881 Censuses · PROVEN",
        x: 6,
        z: 4,
        confidence: "PROVEN",
        sourceType: "[index]",
        quote: "John Kennedy, born in Scotland about 1811–1817; emigrated to Upper Canada and married Nancy (Ann) McLean about 1848.",
        citation: "Canada Censuses 1851–1881, Aldborough Twp, Elgin Co., Ontario",
        whatArguesAgainst: "Census ages shift across decades, giving a 6-year birth window (1811–1817) and naming only 'Scotland'—never a specific parish."
      },
      {
        id: "sc-anc-1",
        kind: "ancestor",
        title: "John Kennedy (~1811–1887)",
        subtitle: "Ancestor Profile",
        x: -2,
        z: -2,
        ancestorId: "john-kennedy"
      },
      {
        id: "sc-cin-1",
        kind: "cinema",
        title: "Watch Story: Leaving Scotland",
        subtitle: "Animated Recreation (MP4)",
        x: 8,
        z: -7,
        videoId: "vid-scotland"
      },
      {
        id: "sc-wall-1",
        kind: "brickwall",
        title: "Brick Wall: John Kennedy's Parents",
        subtitle: "Where the Scottish Trail Stops",
        x: -11,
        z: -8,
        confidence: "LEAD",
        quote: "No primary record yet names John Kennedy's parents or exact parish in Scotland. Donald Kennedy (d. 1885) and William Kennedy (d. 1874) of Westminster, Ontario are unproven LEADS as possible brothers.",
        brickWallSteps: [
          "Check D. Kenneth MacKellar's 'Kilmartin Pioneers, 1815–1855' (1991) for Dugald McLean and Nancy/John Kennedy entries.",
          "Search Scotland's People Old Parish Registers (OPRs) in Kilmartin, Glassary, and Craignish for Kennedy / Kenedy / Kanedy baptisms 1810–1818.",
          "Compare Y-DNA / autosomal DNA clusters linking John Kennedy's descendants to Westminster, Ontario Kennedys."
        ]
      }
    ],
    quiz: {
      prompt: "Which primary evidence points this branch specifically to Kilmartin Parish, Argyll, Scotland?",
      options: [
        "John Kennedy's 1851 census listed Kilmartin Parish",
        "Dugald McLean and Annabella McPherson's gravestones in Purcell Cemetery",
        "An 1848 Scottish marriage certificate in Edinburgh"
      ],
      correctIndex: 1,
      explanation: "Correct! Both Dugald McLean's and Annabella McPherson's gravestones in Purcell Cemetery, Aldborough Township explicitly state they were natives of Kilmartin Parish, Argyll—while John Kennedy's own Scottish parish remains a brick wall."
    },
    howTheyLived: {
      eraTitle: "Highland Argyll in the Early 1800s",
      housing: "Small tenant families lived in low dry-stone croft cottages with heather- or straw-thatched roofs and central peat fires. Stone dykes divided small pasture and oat plots.",
      workAndFarming: "Crofters combined subsistence farming (oats, potatoes, black cattle, and sheep) with seasonal herring fishing on Loch Fyne or kelp gathering along the coast.",
      travelAndCommunity: "By the 1820s–1840s, rising rents, estate clearances, and the 1846 potato blight drove entire Argyllshire neighborhoods to emigrate together via Clyde ports (Greenock/Glasgow) to Elgin and Middlesex counties in Upper Canada.",
      churchAndRecords: "Church of Scotland Old Parish Registers (OPRs) recorded baptisms and banns, though many Highland parishes had gaps—making Ontario cemetery stones and census clusters vital clues.",
      sources: "General Scottish Highland social history (T. M. Devine, 'The Scottish Nation'; National Records of Scotland OPR guides) paired with Purcell Cemetery inscriptions."
    }
  },
  {
    id: "ontario",
    name: "Aldborough Twp, Ontario",
    shortName: "Ontario",
    era: "c. 1848–1890",
    lineLabel: "Kennedy, McLean, McPhail & Griffin",
    tagline: "Lot 5, Concession 2 — Clearing the Elgin County woodland homestead",
    backdropImage: "media/scene_ontario.jpg",
    skyTop: "#365573",
    skyHorizon: "#e2c29d",
    fogColor: "#c8b39a",
    fogDensity: 0.012,
    sunColor: "#ffcf8a",
    sunIntensity: 2.2,
    sunPos: [28, 22, 18],
    ambientColor: "#8b7c68",
    groundPrimary: "#5e6a3a",
    groundSecondary: "#8a6d3b",
    spawn: [0, 15],
    nodes: [
      {
        id: "on-rec-1",
        kind: "record",
        title: "Lot 5, Concession 2 Homestead",
        subtitle: "Clachan Post Office · PROVEN",
        x: -6,
        z: 6,
        confidence: "PROVEN",
        sourceType: "[index]",
        quote: "John Kennedy and Nancy (Ann) McLean farmed Lot 5, Concession 2, Aldborough Township, Elgin County (post office Clachan), raising Donald, Mary (Leitch), Dougald, Margaret (Thompson), Roderick, and Malcolm John.",
        citation: "Aldborough Township Census & Land Records, Elgin County, Ontario",
        whatArguesAgainst: "Marriage date (~1848) and exact marriage place are inferred from children's ages rather than a surviving marriage register."
      },
      {
        id: "on-rec-2",
        kind: "record",
        title: "Deaths of John (1887) & Nancy (1890)",
        subtitle: "Elgin County · PROVEN",
        x: 7,
        z: 4,
        confidence: "PROVEN",
        sourceType: "[index]",
        quote: "John Kennedy died 25 January 1887 in Aldborough Township. Nancy (Ann) McLean died 24 January 1890, almost exactly three years later.",
        citation: "Ontario Death Registrations, Elgin County (1887, 1890)",
        whatArguesAgainst: "Death registrations from this era rarely recorded parents' names in rural Ontario, leaving John's Scottish parentage unresolved."
      },
      {
        id: "on-anc-1",
        kind: "ancestor",
        title: "Nancy (Ann) McLean (~1820–1890)",
        subtitle: "Ancestor Profile",
        x: -2,
        z: -3,
        ancestorId: "nancy-ann-mclean"
      },
      {
        id: "on-anc-2",
        kind: "ancestor",
        title: "Dugald McLean (~1794–1877)",
        subtitle: "Purcell Cemetery Grove",
        x: 9,
        z: -8,
        ancestorId: "dugald-mclean"
      },
      {
        id: "on-wall-1",
        kind: "brickwall",
        title: "Brick Wall: Ontario Pioneer Parents",
        subtitle: "McLean, McPhail & Griffin Links",
        x: -11,
        z: -7,
        confidence: "LIKELY",
        quote: "Nancy's link to Dugald McLean & Annabella McPherson is LIKELY; Neil McPhail & Mary Campbell's Scottish parish and John Griffin's 1700s parentage remain open leads.",
        brickWallSteps: [
          "Inspect Elgin County Surrogate Court probate files and land petitions for Dugald McLean (d. 1877).",
          "Search local West Elgin / Dutton Advance obituaries for John Kennedy (Jan 1887) and Nancy Kennedy (Jan 1890).",
          "Trace son Roderick Kennedy's 1881 migration to Novesta, Tuscola County, Michigan for family Bible or obituary clues."
        ]
      }
    ],
    quiz: {
      prompt: "Where was John Kennedy and Nancy McLean's Ontario family farm located?",
      options: [
        "Lot 5, Concession 2, Aldborough Township, Elgin County (Clachan PO)",
        "Addison, Steuben County, New York",
        "Wadena County, Minnesota"
      ],
      correctIndex: 0,
      explanation: "Correct! John and Nancy farmed Lot 5, Concession 2 in Aldborough Township, Elgin County, Ontario (Clachan post office), where John died in 1887 and Nancy in 1890."
    },
    howTheyLived: {
      eraTitle: "Pioneer Life in Elgin County, Ontario (1840s–1880s)",
      housing: "Settlers first raised notched-log cabins chinked with clay and moss, enclosed by zigzag split-rail cedar fences, before later building timber-frame barns and clapboard homes.",
      workAndFarming: "Clearing dense maple, beech, and pine forest took years of winter logging and stump-pulling. Potash from burned hardwood ash provided early cash, followed by wheat, oats, and dairy.",
      travelAndCommunity: "Gaelic was widely spoken in Aldborough's Scottish settlement around Clachan and Rodney. Neighbors gathered for barn-raisings, logging bees, and Presbyterian kirk services.",
      churchAndRecords: "Ontario began civil registration of births, marriages, and deaths in July 1869, so earlier family links rely heavily on censuses (1851/1861), land patents, and cemetery stones like Purcell Cemetery.",
      sources: "Elgin County pioneer histories & Ontario Archives civil registration guides."
    }
  },
  {
    id: "golconda",
    name: "Golconda, Pope County, IL",
    shortName: "Golconda",
    era: "1834",
    lineLabel: "Happy Ham & Anderson King",
    tagline: "The 1834 Ohio River frontier courthouse and a 190-year mystery",
    backdropImage: "media/scene_golconda.jpg",
    skyTop: "#2f5f87",
    skyHorizon: "#f1c78e",
    fogColor: "#d9ba91",
    fogDensity: 0.011,
    sunColor: "#ffd08a",
    sunIntensity: 2.3,
    sunPos: [-26, 20, -18],
    ambientColor: "#9c8568",
    groundPrimary: "#596b38",
    groundSecondary: "#8c724d",
    spawn: [0, 14],
    nodes: [
      {
        id: "go-rec-1",
        kind: "record",
        title: "Marriage Book A, Page 180 (1834)",
        subtitle: "Maiden Name 'Ham' · PROVEN",
        x: -5,
        z: 5,
        confidence: "PROVEN",
        sourceType: "[image]",
        quote: "Happy Ham and (W.) Anderson King, married 26/27 April 1834, Golconda, Pope County, Illinois. No parent, guardian, consent, race, or birthplace given.",
        citation: "Pope Co., IL Marriage Book A, p. 180 (FS 3:1:3QS7-L9KF-J9Q9-S)",
        url: "https://www.familysearch.org/ark:/61903/3:1:3QS7-L9KF-J9Q9-S",
        whatArguesAgainst: "An 1893 county history printed nearly 50 years after Happy's death called her 'Happy (Vaughn) King', but four primary records (1834 marriage, two 1879 children's marriages, and Mary's 1917 death certificate) prove her maiden name was Ham."
      },
      {
        id: "go-rec-2",
        kind: "record",
        title: "Mary (King) Graves's 1917 Death Cert",
        subtitle: "Missouri Archives · PROVEN",
        x: 6,
        z: 5,
        confidence: "PROVEN",
        sourceType: "[image]",
        quote: "Father: Anderson King (Giles Va); Mother's Maiden Name: Happy Ham (Giles Va); Color or Race: White. Informant J. W. Moody, Morley, MO.",
        citation: "Missouri Death Certificate File No. 158-B (1917)",
        url: "https://www.sos.mo.gov/images/archives/deathcerts/1917/1917_00000187.PDF",
        whatArguesAgainst: "Happy's children reported conflicting birthplaces for her across censuses (Illinois, Virginia, Ohio, Unknown)—never once reporting Kentucky."
      },
      {
        id: "go-rec-3",
        kind: "record",
        title: "Shelton Ham's 1817 Will ('Neppy')",
        subtitle: "Madison Co., KY · LEAD ONLY",
        x: -9,
        z: -4,
        confidence: "LEAD",
        sourceType: "[image]",
        quote: "Madison Co., KY Probate Book B, pp. 349–350 (3 Jan 1817): names wife Nancy and twice 'my beloved Daughter Neppy'. The first letter reads as N, not H.",
        citation: "Madison Co., KY Probate Book B, pp. 349–350 (FS 3:1:3QS7-99DL-NPHK)",
        url: "https://www.familysearch.org/ark:/61903/3:1:3QS7-99DL-NPHK",
        whatArguesAgainst: "Online trees treat Shelton/Chilton Ham as Happy's father, but 'Neppy' is not proven to be 'Happy', no guardianship links them, and none of Happy's children ever said she was born in Kentucky."
      },
      {
        id: "go-anc-1",
        kind: "ancestor",
        title: "Happy Ham (d. bef. 1846)",
        subtitle: "Ancestor Profile",
        x: 0,
        z: -2,
        ancestorId: "happy-ham"
      },
      {
        id: "go-cin-1",
        kind: "cinema",
        title: "Watch Story: Golconda 1834",
        subtitle: "Animated Recreation (MP4)",
        x: 9,
        z: -3,
        videoId: "vid-golconda"
      },
      {
        id: "go-wall-1",
        kind: "brickwall",
        title: "Brick Wall: Happy Ham's Parents",
        subtitle: "True Brick Wall at 1834",
        x: 4,
        z: -10,
        confidence: "LEAD",
        quote: "Happy died before Anderson's 31 Aug 1846 remarriage (so before the 1850 census). Native American check: Anderson & all three children are White in every census; no Ham, Vaughn, or King appears on Cherokee rolls (Dawes, Guion Miller, Baker, Chapman, Siler, Henderson, Old Settler).",
        brickWallSteps: [
          "Test autosomal DNA matches against documented descendants of Shelton Ham / Nancy Whitaker (KY) vs. Giles County, Virginia Ham families.",
          "Inspect unindexed Pope County, Illinois court order books, guardianship packets, and deeds (1820–1846) at the Golconda courthouse or IRAD."
        ]
      }
    ],
    quiz: {
      prompt: "Why is Shelton Ham of Madison County, Kentucky marked only a LEAD—not PROVEN—as Happy Ham's father?",
      options: [
        "Shelton Ham never lived in Kentucky",
        "His 1817 will reads 'Neppy' (not 'Happy'), and none of Happy's children ever reported Kentucky as her birthplace",
        "Happy Ham was proven to be born in Scotland"
      ],
      correctIndex: 1,
      explanation: "Correct! Viewing the original 1817 probate image shows 'Neppy' (first letter N, not H), and across 10+ records none of Happy's children ever gave Kentucky as her birthplace."
    },
    howTheyLived: {
      eraTitle: "Golconda & the Ohio River Frontier (1830s)",
      housing: "Early Pope County settlers lived in hewn-log cabins along Lusk Creek and the Ohio River bluffs, with a rustic county courthouse and ferry landing at Golconda.",
      workAndFarming: "Families grew corn, hogs, and tobacco on creek-bottom clearings and shipped surplus produce down the Ohio and Mississippi rivers by wooden flatboat.",
      travelAndCommunity: "Golconda sat directly on the Ohio River migration corridor from Virginia, Kentucky, and Tennessee into southern Illinois. Just four years after Happy and Anderson's 1834 marriage, thousands of Cherokee crossed the Ohio at Golconda on the Trail of Tears (1838–1839).",
      churchAndRecords: "Illinois county clerks kept marriage books from statehood (1818), but early entries like Book A, p. 180 recorded only the bride, groom, date, and officiant—making pre-1850 women's parentage famously difficult.",
      sources: "Pope County Historical Society; Illinois State Archives; Pope Co. Marriage Book A."
    }
  },
  {
    id: "newyork",
    name: "Upstate New York",
    shortName: "New York",
    era: "1809–1891",
    lineLabel: "Haggerty, Booth, Van Etten & Hagerty",
    tagline: "Baptist meetinghouse, Seneca County farms, and Oak Hill gravestones",
    backdropImage: "media/scene_ny_farm.jpg",
    skyTop: "#2c4669",
    skyHorizon: "#e7b47c",
    fogColor: "#cfa982",
    fogDensity: 0.011,
    sunColor: "#ffc77d",
    sunIntensity: 2.1,
    sunPos: [-24, 24, 20],
    ambientColor: "#8f7a64",
    groundPrimary: "#5d6837",
    groundSecondary: "#8a5a32",
    spawn: [0, 16],
    nodes: [
      {
        id: "ny-rec-1",
        kind: "record",
        title: "1900 Census: Minnie Varner Rebuttal",
        subtitle: "Eagle, MI · PROVEN",
        x: -8,
        z: 7,
        confidence: "PROVEN",
        sourceType: "[image]",
        quote: "Edward Haggerty 33 NY; Minnie 27 PA, married 7 yrs, mother of 0 children; Blanche 14, DAUGHTER, b. June 1886 NY; Orville 12, son. All White.",
        citation: "1900 US Census, Eagle, Clinton Co., MI, ED 10, sheet 8A (FS 3:1:S3HY-DZFS-PDM)",
        url: "https://www.familysearch.org/ark:/61903/3:1:S3HY-DZFS-PDM",
        whatArguesAgainst: "Earlier notes rejected Edward because Minnie (b. 1873) would have been 13 in 1886—but Minnie was Edward's SECOND wife (m. 1898) with 0 children, proving she was Blanche's stepmother, not her mother."
      },
      {
        id: "ny-rec-2",
        kind: "record",
        title: "Oak Hill Cemetery Stone (Varick)",
        subtitle: "Jacob & Hannah Hagerty · PROVEN",
        x: 9,
        z: 5,
        confidence: "PROVEN",
        sourceType: "[image]",
        quote: "JACOB C. HAGERTY DIED NOV. 6, 1887 AE. 78 YRS. HANNAH, HIS WIFE DIED JULY 18, 1880 AE. 69 YRS.",
        citation: "Oak Hill Cemetery, Varick, Seneca Co., NY (BillionGraves 174271806)",
        url: "https://billiongraves.com/grave/Jacob-C-Hagerty/174271806",
        whatArguesAgainst: "Jacob's Nov 1887 obituary and NY Death Index say died 3 Nov (stone says 6 Nov); obituary says middle initial 'P' while stone says 'C'. Anthony & Jemima Van Etten are RULED OUT as Hannah's parents (their 1811 child was Catharine)."
      },
      {
        id: "ny-rec-3",
        kind: "record",
        title: "Dover Baptist Ordination (1812)",
        subtitle: "Rev. Elisha Booth · LIKELY",
        x: -9,
        z: -5,
        confidence: "LIKELY",
        sourceType: "[book]",
        quote: "Records of the First Baptist Church of Dover (1915): 'A Council called, June 30th, 1812, which ordained Elisha Booth.' Hasbrouck (1909): 'April 10, 1813, it was voted that Elder Elisha Booth serve as pastor...'",
        citation: "First Baptist Church of Dover (1915); Hasbrouck, History of Dutchess County (1909)",
        whatArguesAgainst: "Fits his obituary ('native of Frederick, Dutchess county') and 1810 Patterson census, though his 1850 Addison census says born Connecticut. Elisha Booth (b. 1789 CT, d. 1868 Vienna, OH) is RULED OUT."
      },
      {
        id: "ny-anc-1",
        kind: "ancestor",
        title: "Jacob Coe Hagerty (1809–1887)",
        subtitle: "Ancestor Profile",
        x: 4,
        z: -1,
        ancestorId: "jacob-coe-hagerty"
      },
      {
        id: "ny-anc-2",
        kind: "ancestor",
        title: "Rev. Elisha Booth (~1788–1871)",
        subtitle: "Ancestor Profile",
        x: -5,
        z: -1,
        ancestorId: "elisha-booth"
      },
      {
        id: "ny-cin-1",
        kind: "cinema",
        title: "Watch Story: Elder Booth (1812)",
        subtitle: "Animated Recreation (MP4)",
        x: -11,
        z: -11,
        videoId: "vid-ny-church"
      },
      {
        id: "ny-cin-2",
        kind: "cinema",
        title: "Watch Story: Seneca Farm (1850s)",
        subtitle: "Animated Recreation (MP4)",
        x: 10,
        z: -9,
        videoId: "vid-ny-farm"
      },
      {
        id: "ny-wall-1",
        kind: "brickwall",
        title: "Brick Wall: Van Etten, Booth & Hagerty",
        subtitle: "Three Parallel NY Brick Walls",
        x: 0,
        z: -13,
        confidence: "LEAD",
        quote: "Every generation with a recorded race (1870–1930) is White; birthplaces are NY, NJ, PA, and CT (no Native American or Irish-born ancestor found). Daniel Van Etten of Owasco (b. NJ, wife b. NY) is a LEAD for Hannah's father.",
        brickWallSteps: [
          "Order Blanche G. Haggerty's 1886 NY birth certificate #18797 (Addison) and Edward & Mary Booth's ~1885 Addison marriage record.",
          "Obtain Hannah Hagerty's July 1880 obituary and Elisha Booth's Dec 1871 obituary via paid newspaper archives or local libraries.",
          "Search Lansing/Genoa & Ithaca church records (1829–1835) and Dutchess Baptist Association minutes (1810–1820)."
        ]
      }
    ],
    quiz: {
      prompt: "Why did the 1900 Eagle, Michigan census clear up the earlier objection to Edward E. Haggerty being Blanche's father?",
      options: [
        "It showed Blanche was born in 1899",
        "It proved Minnie Varner (b. 1873) was Edward's second wife with 0 children—Blanche's stepmother, not her mother",
        "It listed Edward as born in Scotland"
      ],
      correctIndex: 1,
      explanation: "Correct! Minnie Amelia Varner married Edward in 1898 and had 0 children; Blanche (b. June 1886) and Orville (b. Apr 1888) were Edward's children by his first wife, Mary Booth."
    },
    howTheyLived: {
      eraTitle: "Upstate New York: Dutchess to the Finger Lakes (1810s–1880s)",
      housing: "Rural families built timber-frame farmhouses, clapboard meetinghouses, and dry-stone pasture walls across the rolling hills between Cayuga and Seneca lakes.",
      workAndFarming: "Finger Lakes farmers grew winter wheat, apples, hay, and livestock, while village craftsmen like Elisha Booth combined carpentry with itinerant preaching.",
      travelAndCommunity: "Post-Revolution migration carried families from New Jersey and Dutchess County westward along the Finger Lakes turnpikes and Erie Canal corridor into Tompkins, Seneca, and Steuben counties—and later on to Michigan and Illinois.",
      churchAndRecords: "New York did not begin statewide vital registration until 1880–1881, making church minutes (like Dover Baptist), cemetery stones (Oak Hill, Lake Ridge, Old Ovid), and county obituaries essential.",
      sources: "Hasbrouck (1909), Seneca & Steuben County histories, and NY State Archives vital records guide."
    }
  }
];
