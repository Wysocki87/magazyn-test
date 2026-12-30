export const DEFAULT_LOCATIONS = [
  "Lodówka",
  "Szafa w przedpokoju",
  "Składzik",
  "Szafka przy lodówce",
  "Szafka nad zlewem",
  "Zamrażarka"
];

export const DEFAULT_CATEGORIES = [
  "Nabiał",
  "Mięso",
  "Warzywa",
  "Owoce",
  "Pieczywo",
  "Sypkie",
  "Konserwy",
  "Napoje",
  "Chemia",
  "Kosmetyki",
  "Dla zwierząt"
];

export const state = {
  products: [],
  locations: [],
  categories: [],
  currentTab: 'inventory',
  expandedGroups: new Set(),
  selectedLocations: new Set(),
  lastShoppingGroups: [],
  parsedReceiptItems: []
};
