// Coordenadas de ciudades, provincias y comunidades de España para el mapa.
// La ciudad de una licencia es texto libre: aquí se busca sin distinguir
// mayúsculas, tildes ni guiones. Una provincia o comunidad se sitúa en su capital.

export interface Coordenadas {
  lat: number;
  lng: number;
}

/** Recuadro de la España peninsular y Baleares: vista inicial del mapa. */
export const LIMITES_ESPANA: [[number, number], [number, number]] = [
  [36.0, -9.4],
  [43.8, 4.3],
];

const CIUDADES: Record<string, [number, number]> = {
  'a coruna': [43.3623, -8.4115],
  albacete: [38.9943, -1.8585],
  alicante: [38.3452, -0.481],
  almeria: [36.834, -2.4637],
  avila: [40.6566, -4.6818],
  badajoz: [38.8794, -6.9707],
  barcelona: [41.3874, 2.1686],
  bilbao: [43.263, -2.935],
  burgos: [42.3439, -3.6969],
  caceres: [39.4753, -6.3724],
  cadiz: [36.5271, -6.2886],
  castellon: [39.9864, -0.0513],
  'ciudad real': [38.9848, -3.9274],
  cordoba: [37.8882, -4.7794],
  cuenca: [40.0704, -2.1374],
  girona: [41.9794, 2.8214],
  granada: [37.1773, -3.5986],
  guadalajara: [40.6337, -3.1667],
  huelva: [37.2614, -6.9447],
  huesca: [42.1401, -0.4089],
  jaen: [37.7796, -3.7849],
  leon: [42.5987, -5.5671],
  lleida: [41.6176, 0.62],
  logrono: [42.4627, -2.445],
  lugo: [43.0097, -7.5568],
  madrid: [40.4168, -3.7038],
  malaga: [36.7213, -4.4214],
  murcia: [37.9922, -1.1307],
  ourense: [42.3358, -7.8639],
  oviedo: [43.3619, -5.8494],
  palencia: [42.0097, -4.5288],
  palma: [39.5696, 2.6502],
  'las palmas': [28.1235, -15.4363],
  pamplona: [42.8125, -1.6458],
  pontevedra: [42.431, -8.6444],
  salamanca: [40.9701, -5.6635],
  'san sebastian': [43.3183, -1.9812],
  'santa cruz de tenerife': [28.4636, -16.2518],
  santander: [43.4623, -3.81],
  segovia: [40.9429, -4.1088],
  sevilla: [37.3891, -5.9845],
  soria: [41.764, -2.4688],
  tarragona: [41.1189, 1.2445],
  teruel: [40.3456, -1.1065],
  toledo: [39.8628, -4.0273],
  valencia: [39.4699, -0.3763],
  valladolid: [41.6523, -4.7245],
  vitoria: [42.8467, -2.6716],
  zamora: [41.5035, -5.7446],
  zaragoza: [41.6488, -0.8891],
  ceuta: [35.8894, -5.3213],
  melilla: [35.2923, -2.9381],
  // otras ciudades grandes que no son capital
  vigo: [42.2406, -8.7207],
  gijon: [43.5322, -5.6611],
  'santiago de compostela': [42.8782, -8.5448],
  marbella: [36.5101, -4.8824],
  'jerez de la frontera': [36.685, -6.1261],
  elche: [38.2669, -0.6983],
  cartagena: [37.6257, -0.9966],
  merida: [38.9161, -6.3437],
  ibiza: [38.9067, 1.4206],
  benidorm: [38.5411, -0.1225],
  algeciras: [36.1408, -5.4562],
  torremolinos: [36.6218, -4.4999],
};

/** Otros nombres (provincias, comunidades, nombres cooficiales) -> clave de CIUDADES. */
const ALIAS: Record<string, string> = {
  coruna: 'a coruna',
  'la coruna': 'a coruna',
  alacant: 'alicante',
  bilbo: 'bilbao',
  vizcaya: 'bilbao',
  bizkaia: 'bilbao',
  'castellon de la plana': 'castellon',
  castello: 'castellon',
  gerona: 'girona',
  lerida: 'lleida',
  'la rioja': 'logrono',
  rioja: 'logrono',
  'comunidad de madrid': 'madrid',
  'region de murcia': 'murcia',
  orense: 'ourense',
  asturias: 'oviedo',
  'principado de asturias': 'oviedo',
  'palma de mallorca': 'palma',
  mallorca: 'palma',
  baleares: 'palma',
  'islas baleares': 'palma',
  'illes balears': 'palma',
  'las palmas de gran canaria': 'las palmas',
  'gran canaria': 'las palmas',
  canarias: 'las palmas',
  'islas canarias': 'las palmas',
  navarra: 'pamplona',
  iruna: 'pamplona',
  donostia: 'san sebastian',
  'donostia san sebastian': 'san sebastian',
  guipuzcoa: 'san sebastian',
  gipuzkoa: 'san sebastian',
  tenerife: 'santa cruz de tenerife',
  cantabria: 'santander',
  andalucia: 'sevilla',
  'comunidad valenciana': 'valencia',
  'comunitat valenciana': 'valencia',
  'castilla y leon': 'valladolid',
  'castilla la mancha': 'toledo',
  'vitoria gasteiz': 'vitoria',
  gasteiz: 'vitoria',
  alava: 'vitoria',
  araba: 'vitoria',
  'pais vasco': 'vitoria',
  euskadi: 'vitoria',
  aragon: 'zaragoza',
  cataluna: 'barcelona',
  catalunya: 'barcelona',
  galicia: 'santiago de compostela',
  santiago: 'santiago de compostela',
  extremadura: 'merida',
  jerez: 'jerez de la frontera',
  elx: 'elche',
  eivissa: 'ibiza',
  xixon: 'gijon',
};

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-/.,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Coordenadas de una ciudad, provincia o comunidad. null si no se reconoce. */
export function coordenadasDe(ciudad: string | null | undefined): Coordenadas | null {
  if (!ciudad) return null;
  const clave = normalizar(ciudad);
  const par = CIUDADES[clave] ?? CIUDADES[ALIAS[clave] ?? ''];
  return par ? { lat: par[0], lng: par[1] } : null;
}
