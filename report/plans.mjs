// Each row is an authored floor plan, in mm. The builders only expand repeated syntax.
// Labels are followed by a slash and an optional explicit use list. A leading ?
// records a room schedule to insert on the second pass, omitted from the input.
const dims = {
  wc: "400x700",
  toilet: "400x700",
  shower: "900x900",
  tub: "1700x750",
  bath: "1700x750",
  bathtub: "1700x750",
  basin: "600x450",
  sink: "700x500",
  urinal: "400x350",
  bidet: "400x600",
  washer: "650x650",
  double_bed: "1800x2100",
  bed: "1000x2000",
  bunk_bed: "1000x2100",
  nightstand: "500x500",
  wardrobe: "1600x600",
  desk: "1300x650",
  chair: "450x450",
  stool: "400x400",
  bench: "1600x500",
  locker: "1000x500",
  hospital_bed: "1050x2200",
  privacy_screen: "1400x100",
  shelf: "1200x400",
  kitchen_sink: "900x600",
  stove: "900x600",
  counter: "1600x600",
  bar_counter: "2400x650",
  fridge: "800x800",
  dishwasher: "600x600",
  worktop: "1500x600",
  table: "1200x800",
  sofa: "2100x900",
  coffee_table: "1100x500",
  treadmill: "900x1800",
  hot_tub: "1800x1800",
  plant: "400x400",
  rug: "2200x1600",
  car: "1800x4300",
  laundry_tub: "800x600",
  reception_desk: "2200x800",
  dryer: "650x650",
};
function pieces(list) {
  return list
    .split(" ")
    .filter(Boolean)
    .map((item) => {
      const [kind, x, y, angle] = item.split(",");
      if (!dims[kind] || !x || !y) throw Error(item);
      return `furniture ${kind} at (${x},${y}) size ${dims[kind]}${angle ? " rotate " + angle : ""}`;
    });
}

function floor(w, h, schedule, list, { cut, shell = "closed", door = true, extra = [], outline, shape } = {}) {
  const lines = [];
  const rooms = [];
  const points = outline || `(0,0) (${w},0) (${w},${h}) (0,${h})`;
  if (shell === "segments") {
    const corners = points.split(" ");
    corners.forEach((p, i) => {
      lines.push(`wall id=s${i} exterior thickness 200 { ${p} ${corners[(i + 1) % corners.length]} }`);
    });
  } else if (shell !== "none") {
    lines.push(`wall id=outer exterior thickness 200 { ${points}${shell === "closed" ? " close" : ""} }`);
  }
  if (cut) lines.push(`wall id=divider partition thickness 100 { (${cut},0) (${cut},${h}) }`);
  if (door && shell === "closed") lines.push(`door at (${Math.floor((cut || w) / 2)},${h}) width 900 wall outer`);
  if (cut && door) lines.push(`door at (${cut},${h - 1000}) width 850 wall divider`);
  if (schedule) {
    for (const [i, part] of schedule.replace(/^\?/, "").split("|").entries()) {
      const [label, uses] = part.split("/");
      const xy = shape || `at (${i ? cut : 0},0) size ${i ? w - cut : cut || w}x${h}`;
      rooms.push(`room id=r${i + 1} ${xy}${label ? ' label "' + label + '"' : ""}${uses ? " uses " + uses : ""}`);
    }
  }
  const missing = schedule.startsWith("?");
  return { body: [...lines, ...extra, ...(missing ? [] : rooms), ...pieces(list)], add: missing ? rooms : [] };
}
const suite = "double_bed,450,100 nightstand,2400,100";
const bunks = "bunk_bed,250,100 bunk_bed,1700,100 desk,3200,100";
const stalls = "wc,500,100 wc,1900,100 toilet,3300,100 basin,4800,100";
const screens = [
  "wall partition thickness 80 { (1400,0) (1400,1700) }",
  "wall partition thickness 80 { (2800,0) (2800,1700) }",
  "wall partition thickness 80 { (4200,0) (4200,1700) }",
];
const lockers = "locker,300,100 locker,1500,100 bench,300,1400";
const line = "fridge,100,100 counter,900,100 stove,2500,100 kitchen_sink,3400,100";
const waiting = "reception_desk,400,250 chair,350,1900 chair,1050,1900";
const bed = "hospital_bed,350,100 stool,1600,700";
const living = "sofa,300,100 coffee_table,700,1500";
const plain = { door: false };
const loose = { shell: "none", door: false };
const plans = [];
function plan(id, brief, ...floors) {
  plans.push({ id, brief, floors });
}
function level(n, body) {
  return { ...body, n };
}

// Open master suites, including separate wet cells and two shape controls
plan("S01", "Open sleeping suite with soaking tub", floor(6100, 4500, "Owner/bedroom", suite + " bathtub,4100,100"));
plan(
  "S02",
  "Loft with a screened rain shower",
  floor(5700, 4200, "Loft/bedroom", suite + " shower,4550,100 privacy_screen,4050,1400"),
);
plan(
  "S03",
  "Open vanity and tub with combined uses",
  floor(6500, 4100, "Studio/bedroom bath", suite + " basin,3350,100 tub,4300,100"),
);
plan(
  "S04",
  "Enclosed suite washroom left as a closet",
  floor(7100, 4000, "Owner/bedroom|Closet/storage", suite + " shower,4600,100 wc,6100,100 basin,5300,2200", {
    cut: 4300,
  }),
);
plan(
  "S05",
  "Private dressing alcove with a freestanding bath",
  floor(6800, 4900, "Retreat/bedroom", suite + " wardrobe,3100,100 bath,4750,2450"),
);
plan(
  "S06",
  "Separate wet room identified by label alone",
  floor(7000, 4200, "Sleep/bedroom|Bathroom", suite + " tub,4900,100 basin,5100,1550", { cut: 4500 }),
);
plan(
  "S07",
  "Finished suite missing both room records",
  floor(7200, 4100, "?Master/bedroom|Ensuite/bath", suite + " shower,4900,100 basin,6100,100", { cut: 4600 }),
);
plan(
  "S08",
  "Independent WC wrongly tagged as bedroom",
  floor(6200, 3400, "Master/bedroom|WC/bedroom", suite + " toilet,5000,100 basin,5500,100", { cut: 4400 }),
);
plan(
  "S09",
  "Patio shower in the notch outside the bedroom",
  floor(6500, 4400, "Retreat/bedroom", suite + " shower,5200,200", {
    outline: "(0,0) (4000,0) (4000,2000) (6500,2000) (6500,4400) (0,4400)",
    shape: "polygon (0,0) (4000,0) (4000,2000) (6500,2000) (6500,4400) (0,4400)",
  }),
);
plan(
  "S10",
  "Circular sleep pavilion with a tub inside",
  floor(6000, 6000, "Pavilion/bedroom", "double_bed,1150,1700 tub,3400,2800", {
    ...loose,
    shape: "circle at (3000,3000) radius 2900",
  }),
);

// Dormitories
plan(
  "D01",
  "Four bunks share a dedicated unnamed wash bay",
  floor(
    9000,
    5500,
    "Dorm/bedroom|Bay",
    bunks + " bunk_bed,250,3000 bunk_bed,1700,3000 shower,6300,100 shower,7600,100",
    { cut: 6000 },
  ),
);
plan(
  "D02",
  "Student microflat with open shower",
  floor(5200, 3900, "Bedsit/bedroom", "bed,250,100 desk,1600,100 shower,4100,100"),
);
plan(
  "D03",
  "Floor warden delivered the fit-out without room annotations",
  floor(6400, 4400, "?Study dorm/bedroom", bunks + " shelf,4750,100"),
);
plan(
  "D04",
  "Communal latrine tagged as circulation",
  floor(6000, 3400, "Landing/hall circulation", stalls, { extra: screens }),
);
plan("D05", "Bunk room with hand basin only", floor(6000, 4200, "Dorm/bedroom", bunks + " basin,4900,100"));
plan(
  "D06",
  "Toilet cubicle schedule present",
  floor(6500, 3800, "Bunks/bedroom|Cubicle/wc", bunks + " wc,5500,100 basin,4500,100", { cut: 4350 }),
);
plan(
  "D07",
  "Laundry and shower in a combined student utility",
  floor(4200, 3300, "Laundry/utility", "washer,250,100 dryer,1100,100 shower,3000,100"),
);
plan(
  "D08",
  "Bed pitch option before room planning",
  floor(7200, 3700, "?Dorm/bedroom", bunks + " bunk_bed,5400,100", plain),
);
plan(
  "D09",
  "Dorm wet core with two accidentally dry tags",
  floor(6300, 3500, "East/storage|West/office", "shower,200,100 basin,1550,100 wc,3900,100 basin,4900,100", {
    cut: 3000,
  }),
);

// Public conveniences
plan("P01", "Station toilet block under a neutral code", floor(6000, 3200, "Zone A", stalls, { extra: screens }));
plan(
  "P02",
  "Library conveniences classified by WC label",
  floor(6200, 3800, "WC", stalls + " urinal,5600,100", { extra: screens }),
);
plan(
  "P03",
  "Family change and feeding room with a companion toilet",
  floor(5000, 3700, "Family care/utility", "bench,300,100 chair,600,1400 basin,3000,100 toilet,4100,100"),
);
plan(
  "P04",
  "Accessible cubicle classified as lobby",
  floor(3000, 2700, "Accessible WC/entry", "wc,550,100 basin,1750,100"),
);
plan(
  "P05",
  "Urinal bank with no pans",
  floor(4000, 2500, "North hall/hall", "urinal,350,100 urinal,1300,100 basin,2800,100"),
);
plan(
  "P06",
  "Completed station facility omits the room schedule",
  floor(6400, 3900, "?Public/wc", stalls, { extra: screens }),
);
plan("P07", "Single public cubicle with explicit use", floor(2400, 2300, "Booth/wc", "toilet,350,100 basin,1300,100"));
plan(
  "P08",
  "Two complete toilet banks with no room records",
  floor(
    8000,
    4300,
    "?West/wc|East/wc",
    "wc,500,100 wc,1800,100 basin,2700,100 wc,4500,100 wc,5700,100 basin,6900,100",
    { cut: 4000 },
  ),
);
plan(
  "P09",
  "Wash station with a shower and an explicit wet use",
  floor(4200, 3100, "Changing/utility bath", "shower,300,100 bench,2000,100"),
);

// Clinics
plan("C01", "Exam suite with a clinical hand basin", floor(4900, 3800, "Exam/office", bed + " basin,3900,100"));
plan(
  "C02",
  "Decontamination shower inside the treatment bay",
  floor(5700, 4400, "Treatment/office", bed + " shower,4500,100 privacy_screen,4100,1650"),
);
plan(
  "C03",
  "Patient WC retained an equipment-store tag",
  floor(7800, 4100, "Reception/office|Supplies/storage", waiting + " toilet,6100,100 basin,6900,100", { cut: 5350 }),
);
plan(
  "C04",
  "Water birth room with clinical bed",
  floor(6100, 4700, "Delivery/utility", bed + " bathtub,3600,100 basin,2750,100"),
);
plan(
  "C05",
  "Assisted bathing room with a hoist bay",
  floor(5500, 4200, "Assisted/bath", "bath,300,100 bench,2900,100 shower,4000,2200"),
);
plan("C06", "Dedicated staff WC missing its use", floor(3100, 3000, "Staff only", "wc,650,100 basin,1900,100"));
plan(
  "C07",
  "Reception and exam rooms stripped during export",
  floor(8800, 4300, "?Reception/entry|Exam/office", waiting + " hospital_bed,5050,100 basin,7750,100", { cut: 4500 }),
);
plan(
  "C08",
  "Exam pod furniture approval detail only",
  floor(4600, 3600, "?Exam/office", bed + " desk,2750,100", plain),
);
plan("C09", "Therapy pool with changing bench", floor(5800, 3900, "Rehab/utility", "hot_tub,350,300 bench,3200,100"));

// Gym changing rooms
plan(
  "G01",
  "Changing area with open shower row",
  floor(6500, 4200, "Changing/utility", lockers + " shower,3600,100 shower,4600,100 shower,5500,100"),
);
plan(
  "G02",
  "Locker room with a screened shower",
  floor(5600, 3400, "Lockers/storage", lockers + " shower,4350,100 privacy_screen,3900,1400"),
);
plan(
  "G03",
  "Dedicated shower block wrongly marked as store",
  floor(8200, 4300, "Changing/utility|Store/storage", lockers + " shower,4900,100 shower,6350,100", { cut: 4250 }),
);
plan(
  "G04",
  "Shower and changing explicitly combined",
  floor(5900, 3900, "Change/utility bath", lockers + " shower,4450,100"),
);
plan(
  "G05",
  "Changing equipment option inside a shell",
  floor(5100, 3100, "?Lockers/utility", lockers + " locker,3200,100", plain),
);
plan(
  "G06",
  "Fitness club issued plan without spaces",
  floor(
    9200,
    4800,
    "?Gym/living|Lockers/utility bath",
    "treadmill,400,100 treadmill,1900,100 bench,5250,100 shower,7850,100",
    { cut: 4650 },
  ),
);
plan(
  "G07",
  "Toilet bay in the wrong circulation zone",
  floor(4800, 3400, "Passage/hall", "wc,350,100 wc,1750,100 basin,2900,100"),
);
plan("G08", "Dry lockers with a bottle sink", floor(5200, 3700, "Lockers/storage", lockers + " sink,3700,100"));
plan("G09", "Poolside rinse shower outdoors", floor(4700, 3500, "Change/utility", lockers + " shower,4950,200"));

// Commercial kitchens and the PS2.30 boundary
plan("K01", "Restaurant cook line", floor(7000, 4200, "Galley/kitchen", line + " dishwasher,4300,100"));
plan("K02", "Kitchen renamed as living to suppress a use check", floor(6300, 3500, "Lounge/living", line));
plan(
  "K03",
  "Emergency drench station in a chemical wash area",
  floor(6900, 4300, "Pot wash/kitchen", line + " shower,5650,100"),
);
plan(
  "K04",
  "Staff lavatory accidentally copied as kitchen",
  floor(8200, 3900, "Prep/kitchen|Staff/kitchen", line + " toilet,6350,100 basin,7200,100", { cut: 5600 }),
);
plan(
  "K05",
  "Counter room with no use and just a bar",
  floor(4800, 2900, "Counter", "bar_counter,400,100 stool,750,1000 stool,1700,1000"),
);
plan(
  "K06",
  "Fit-out schedule forgot to export prep room",
  floor(7100, 4100, "?Prep/kitchen", line + " worktop,4900,100"),
);
plan(
  "K07",
  "Catering equipment layout for manufacturer only",
  floor(5600, 3000, "?Demo/kitchen", line + " dishwasher,4350,100", plain),
);
plan(
  "K08",
  "Laundry tub and prep sink in wash-up",
  floor(5900, 3600, "Utility/utility", "laundry_tub,500,100 sink,1850,100 washer,3000,100"),
);
plan(
  "K09",
  "Kitchen staff bathroom explicitly separated",
  floor(8000, 3700, "Line/kitchen|Staff/wc", line + " wc,5900,100 basin,7000,100", { cut: 5100 }),
);

// Early studies and near misses
plan("E01", "Massing study with a scale sofa", floor(7300, 5000, "?Lounge/living", "sofa,300,100", plain));
plan(
  "E02",
  "First pass at desk spacing behind four independent walls",
  floor(6000, 4500, "?Studio/office", "desk,400,100 desk,2400,100 chair,700,1200", { shell: "segments", door: false }),
);
plan(
  "E03",
  "Door swing sketch with table for scale",
  floor(5000, 3600, "?Dining/dining", "table,1400,950 chair,900,950"),
);
plan("E04", "Three-sided concept with one missing wall", floor(5200, 4200, "", living, { shell: "open", door: false }));
plan("E05", "Closed empty shell before fit-out", floor(4600, 3500, "", "", plain));
plan("E06", "Temporary stair landing study with bench", floor(4100, 2800, "?Landing/hall", "bench,1000,100", plain));
plan(
  "E07",
  "Two-zone blocking exercise before room allocation",
  floor(7700, 4300, "?Lounge/living|Study/office", living + " desk,5200,100", { cut: 4200, door: false }),
);
plan(
  "E08",
  "L-shaped concept with loose seating",
  floor(6500, 4700, "?Den/living", "sofa,300,250 chair,5400,3400", {
    door: false,
    outline: "(0,0) (3700,0) (3700,2500) (6500,2500) (6500,4700) (0,4700)",
    shape: "polygon (0,0) (3700,0) (3700,2500) (6500,2500) (6500,4700) (0,4700)",
  }),
);
plan(
  "E09",
  "Only furniture outside a closed equipment yard",
  floor(4600, 3000, "", "bench,4900,300 plant,5100,1200", plain),
);

// Detail views
plan("F01", "Detached sanitary symbols", floor(0, 0, "", "toilet,200,100 shower,1200,100 bathtub,2600,100", loose));
plan("F02", "Furniture-only bedroom vignette", floor(0, 0, "", suite + " wardrobe,3500,100", loose));
plan("F03", "Loose restaurant furniture", floor(0, 0, "", "table,1000,900 chair,450,950 chair,2300,950", loose));
plan(
  "F04",
  "Single wall of lockers",
  floor(4800, 0, "", lockers, { shell: "open", door: false, outline: "(0,0) (4800,0)" }),
);
plan(
  "F05",
  "WC installation detail with four return walls",
  floor(2400, 2200, "?Prototype/wc", "wc,450,100 basin,1400,100", plain),
);
plan(
  "F06",
  "Partial dwelling with one named room and one blank half",
  floor(8900, 4300, "Den/living", living + " desk,5700,100 chair,6000,1100", { cut: 4600 }),
);
plan(
  "F07",
  "Unconnected test cell beside loose furniture",
  floor(3000, 2200, "", "bed,3700,100 table,5900,400", { shell: "segments", door: false }),
);

// Storeys are independent even with identical coordinates and room IDs
const base = floor(6700, 4300, "Den/living", living);
plan(
  "M01",
  "Finished upper flat exported without rooms",
  level(0, base),
  level(1, floor(6700, 4300, "?Master/bedroom", suite)),
);
plan(
  "M02",
  "Upper wet room has the wrong use",
  level(0, base),
  level(1, floor(3500, 3100, "Store/storage", "shower,250,100 basin,1900,100")),
);
plan(
  "M03",
  "Two room schedules missing in duplex",
  level(0, floor(6100, 4200, "?Den/living", living)),
  level(1, floor(6100, 4200, "?Study/office", "desk,1200,100 chair,1500,1100")),
);
plan(
  "M04",
  "Roof deck furniture only above enclosed den",
  level(0, base),
  level(2, floor(0, 0, "", "bench,500,200 plant,2800,350", loose)),
);
plan(
  "M05",
  "Basement garage survey for vehicle sweep only",
  level(-1, floor(6800, 6000, "?Garage/garage", "car,1200,600", plain)),
  level(0, base),
);
plan(
  "M06",
  "Guest bath above living with the same room id",
  level(0, base),
  level(1, floor(4600, 3600, "Bathroom", "bathtub,500,100 wc,3100,100")),
);
plan(
  "M07",
  "Third floor furniture test above two complete floors",
  level(0, base),
  level(1, floor(6500, 4000, "Office/office", "desk,1200,100")),
  level(2, floor(6400, 3900, "?Studio/office", "desk,300,100 desk,2100,100", plain)),
);
plan(
  "M08",
  "Ground WC mislabelled and missing upstairs bedroom",
  level(0, floor(2900, 2600, "Lobby/entry", "wc,400,100 basin,1500,100")),
  level(1, floor(5600, 3700, "?Bedroom/bedroom", "bed,300,100 wardrobe,3050,100")),
);
plan(
  "M09",
  "Building services survey of laundry and boiler bays",
  level(-1, floor(5000, 3600, "?Laundry/utility", "washer,500,100 dryer,1300,100", plain)),
  level(0, floor(5300, 3700, "?Plant/utility", "laundry_tub,500,100 shelf,2300,100", plain)),
);

export { plans };
export function render({ id, brief, floors }, edits = []) {
  const lines = [`plan "${id} ${brief}" {`, "units mm", "grid 1"];
  for (const { n, body, add } of floors) {
    if (n !== undefined) lines.push(`level ${n} {`);
    const here = edits.filter((hit) => hit.level === (n ?? null));
    for (const line of body) {
      const use = here.find((hit) => hit.rule === 791 && line.startsWith("room id=" + hit.room + " "));
      if (use) {
        const suggestion = use.message.match(/uses [a-z ]+(?=\x60)/g).at(use.dedicated ? 0 : -1);
        lines.push(line.replace(/ uses .+$/, "") + " " + suggestion);
      } else lines.push(line);
    }
    if (here.some((hit) => hit.rule === 792)) lines.push(...add);
    if (n !== undefined) lines.push("}");
  }
  return [...lines, "}"].join("\n") + "\n";
}
