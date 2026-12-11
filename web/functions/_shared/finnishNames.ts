// The NHL drops ä and ö from many Finnish surnames (but not all). The list: landing's lastName.fi for every
// Finn in NHL history, plus current players the NHL has no Finnish spelling for.
// ponytail: matched by surname alone and kept by hand; a new Finn with ä/ö needs a line here.
const NAMES = ("Bäckström Björkqvist Borgström Grönman Grönstrand Haanpää Hämeenaho Hyvönen Järvenpää Järventie Järvi " +
  "Kähkönen Kaskimäki Kekäläinen Kyllönen Lepistö Määttä Mäki Mäkelä Marjamäki Merelä Meriläinen Niittymäki Pärssinen " +
  "Pirjetä Pitkänen Puljujärvi Pyörälä Pyyhtiä Räty Salomäki Selänne Sirén Teräväinen Törmänen Väänänen Välimäki Ylönen").split(" ");
const BY_PLAIN = new Map(NAMES.map((n) => [n.normalize("NFD").replace(/\p{M}/gu, ""), n]));
const PATTERN = new RegExp(`\\b(${[...BY_PLAIN.keys()].join("|")})\\b`, "g");

export const finnishNames = (text: string): string => text.replace(PATTERN, (name) => BY_PLAIN.get(name)!);
