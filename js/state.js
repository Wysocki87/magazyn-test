export const DEFAULT_LOCATIONS = [
  "Szafka kuchnia",
  "Szafka góra",
  "Szafka przedpokój",
  "Balkon",
  "Lodówka",
  "Zamrażarka"
];

export const DEFAULT_CATEGORIES = [
  "Nabiał",
  "Warzywa/Owoce",
  "Pieczywo",
  "Sypkie/Makarony",
  "Konserwy/Słoiki",
  "Napoje",
  "Słodycze",
  "Mięso/Ryby",
  "Przyprawy/Sos",
  "Mrożonki",
  "Chemia/Inne"
];

export const state = {
  products: [],
  archivedProducts: [],
  locations: [],
  categories: [],
  currentTab: 'inventory',
  expandedGroups: new Set(),
  selectedLocationFilters: new Set(),
  parsedReceiptItems: []
};
