// The NHL drops ä and ö from many Finnish surnames (but not all). The list: landing's lastName.fi for every
// Finn in NHL history, plus current players the NHL has no Finnish spelling for.
// ponytail: matched by surname alone and kept by hand; a new Finn with ä/ö needs a line here.
const NAMES = ("Bäckström Björkqvist Borgström Grönman Grönstrand Haanpää Hämeenaho Hyvönen Järvenpää Järventie Järvi " +
  "Kähkönen Kaskimäki Kekäläinen Kyllönen Lepistö Määttä Mäki Mäkelä Marjamäki Merelä Meriläinen Niittymäki Pärssinen " +
  "Pirjetä Pitkänen Puljujärvi Pyörälä Pyyhtiä Räty Salomäki Selänne Sirén Teräväinen Törmänen Väänänen Välimäki Ylönen").split(" ");
// Swedes: landing's lastName.sv plus the ones it lacks. Left out where many share the plain spelling (Jonsson, Nystrom, Moller).
const SWEDISH = "Åberg Åman Åström Bäckman Bemström Björck Björk Björnfot Brännström Brunnström Carnbäck Dahlén Dahlström Edström Engström Enström Franzén Frödén Frögren Grundström Hägg Hägglund Håkansson Hammarström Hävelid Hedström Högberg Höglander Höglund Holmström Hörnqvist Järnkrok Källgren Karlström Lekkerimäki Lidström Lindbäck Lindström Mårtensson Markström Näslund Nordström Norström Nygård Öhgren Öhlund Ölvestad Östlund Östman Pääjärvi Påhlsson Rönnqvist Sandström Sjöberg Sjödin Sjöström Söderberg Söderblom Söderström Stålberg Strålman Strömgren Sundström Tärnström Thelvén Tjärnqvist Ullström Zetterström".split(" ");
// Danes and Norwegians: ø does not decompose like ö, so the plain spelling is the key without it.
const NORDIC = "Holøs Mølgaard Røndbjerg Søgaard".split(" ");
// Germans, Swiss and Austrians. Names the NHL writes out as ae/ue (Baertschi, Mueller) stay: a search with the umlaut would not find them.
const GERMAN = "Butenschön Kölzig Kühnhackl Nödl Pöck Thürkauf".split(" ");
const BY_PLAIN = new Map([...NAMES, ...SWEDISH, ...NORDIC, ...GERMAN].map((n) => [n.normalize("NFD").replace(/\p{M}/gu, "").replace(/ø/g, "o"), n]));
const PATTERN = new RegExp(`\\b(${[...BY_PLAIN.keys()].join("|")})\\b`, "g");

export const finnishNames = (text: string): string => text.replace(PATTERN, (name) => BY_PLAIN.get(name)!);

/** A LIKE pattern for a typed name: å, ä, ö, ø, ü and é match any letter, so "Määttä" finds the stored "Maatta" and the other way round for real ones. */
export const likeName = (typed: string): string => `%${typed.replace(/[%_]/g, "").replace(/[åäöøüé]/gi, "_")}%`;
