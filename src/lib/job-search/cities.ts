// hunt: cities and a few regions that company boards give as a place with no
// country ("Nairobi; Cape Town; Lagos", "Kigali"), folded as regions.ts folds
// them, to the countries they're in. A name that's also another country's
// (Birmingham, Perth) lists both, so a search from either keeps it. It's
// short on purpose: the cities that East Africa's and the big hiring
// employers' boards use, not every place. Each country's names are listed
// with a comma and a space between.

const BY_COUNTRY: Record<string, string> = {
  // East Africa and the Great Lakes
  rw: "kigali, huye, butare, musanze, rubavu, gisenyi, rusizi, muhanga, nyagatare, rwamagana, karongi, nyamasheke, bugesera, rubengera",
  ke: "nairobi, mombasa, kisumu, nakuru, eldoret, thika, magarini, kilifi, nyeri, machakos",
  ug: "kampala, entebbe, gulu, jinja, mbarara",
  tz: "dar es salaam, dodoma, arusha, zanzibar, mwanza",
  et: "addis ababa, addis abeba, dire dawa",
  bi: "bujumbura",
  ss: "juba",
  so: "mogadishu, hargeisa",
  sd: "khartoum",
  cd: "drc, kinshasa, goma, lubumbashi, bukavu",
  // Southern, West and North Africa
  za: "cape town, johannesburg, pretoria, durban, sandton",
  mz: "maputo, beira",
  zm: "lusaka, ndola",
  zw: "harare, bulawayo",
  mw: "lilongwe, blantyre",
  na: "windhoek",
  bw: "gaborone",
  ao: "luanda",
  mu: "port louis",
  ng: "port harcourt, benin city, ondo state, oyo state, osun state, ogun state, abuja, ibadan, kano, enugu, kaduna, warri, ondo, oyo, osun, ogun",
  gh: "accra, kumasi, tema",
  sn: "dakar",
  ci: "abidjan",
  cm: "douala, yaounde",
  ml: "bamako",
  bf: "ouagadougou",
  ne: "niamey",
  td: "n djamena, ndjamena",
  ga: "libreville",
  sl: "freetown",
  lr: "monrovia",
  gm: "banjul",
  eg: "cairo",
  ma: "casablanca, rabat",
  tn: "tunis",
  dz: "algiers",
  // Europe
  gb: "edinburgh, glasgow, leeds, liverpool, cardiff",
  ie: "cork",
  de: "berlin, munich, hamburg, frankfurt, cologne",
  nl: "amsterdam, rotterdam",
  be: "brussels",
  es: "madrid, barcelona",
  pt: "lisbon, porto",
  it: "rome, milan",
  ch: "zurich, geneva",
  se: "stockholm",
  dk: "copenhagen",
  no: "oslo",
  fi: "helsinki",
  pl: "warsaw, krakow",
  cz: "prague",
  hu: "budapest",
  ro: "bucharest",
  tr: "istanbul",
  ru: "moscow",
  ua: "kyiv",
  ee: "tallinn",
  lv: "riga",
  lt: "vilnius",
  // The Americas
  us: "san francisco, los angeles, seattle, boston, chicago, austin, denver, atlanta, miami",
  ca: "toronto, montreal, ottawa",
  mx: "mexico city",
  br: "sao paulo, rio de janeiro",
  ar: "buenos aires",
  co: "bogota, medellin",
  pe: "lima",
  // Asia and Oceania
  ae: "abu dhabi, dubai",
  sa: "riyadh",
  qa: "doha",
  il: "tel aviv",
  in: "new delhi, mumbai, bangalore, bengaluru, pune, chennai",
  pk: "karachi, lahore",
  bd: "dhaka",
  lk: "colombo",
  np: "kathmandu",
  my: "kuala lumpur",
  id: "jakarta",
  ph: "manila",
  th: "bangkok",
  vn: "ho chi minh city, hanoi",
  jp: "tokyo",
  kr: "seoul",
  cn: "beijing, shanghai, shenzhen",
  au: "sydney, melbourne, brisbane",
  nz: "auckland, wellington",
};

// Names that are places in more than one country.
const SHARED: Record<string, string> = {
  london: "gb ca",
  manchester: "gb us",
  bristol: "gb us",
  belfast: "gb us",
  birmingham: "gb us",
  newcastle: "gb au",
  perth: "au gb",
  dublin: "ie us",
  paris: "fr us",
  vienna: "at us",
  athens: "gr us",
  vancouver: "ca us",
  hyderabad: "in pk",
  lagos: "ng pt",
  delta: "ng ca us",
  santiago: "cl es",
};

/** Each name and the countries it's in. */
export function cityNames(): Map<string, string> {
  const names = new Map<string, string>();
  for (const [code, list] of Object.entries(BY_COUNTRY)) {
    for (const name of list.split(", ")) names.set(name, code);
  }
  for (const [name, codes] of Object.entries(SHARED)) names.set(name, codes);
  return names;
}
