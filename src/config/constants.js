export const STORAGE_KEY = 'voxstudio_tts_state_v1';
export const BOOK_PROGRESS_KEY = 'voxstudio_book_progress_v1';
export const SESSION_WORD_KEY = 'voxstudio_session_random_word_v1';
export const PAGE_SIZE = 12;

export const TXT_REPOS = [
  {
    id: 'vol1',
    baseUrl: 'https://aristides1000.github.io/libros-txt-vol1',
    indexUrl: 'https://aristides1000.github.io/libros-txt-vol1/data/books_index.json',
  },
];

export const DEFAULT_FONT_SIZE = 17;
export const MIN_FONT_SIZE = 13;
export const MAX_FONT_SIZE = 34;

export const MIN_CHUNK_CHARS = 10;
export const MAX_CHUNK_CHARS = 600;
export const DEFAULT_CHUNK_CHARS = 600;
export const LOOKAHEAD_SIZE = 3;

export const SYNC_CONSTANTS = {
  msPerCharAt1x: 50,
  minWordMsAt1x: 166,
  maxWordMsAt1x: 598,
  pauseClauseMsAt1x: 509,
  pauseSentenceMsAt1x: 300,
  pauseQuoteMsAt1x: 140,
};

export const CURATED_SPANISH_WORDS = [
  'amor', 'historia', 'tiempo', 'vida', 'noche', 'camino', 'sombra', 'fuego',
  'mar', 'viaje', 'verdad', 'sueño', 'casa', 'luz', 'sol', 'tierra', 'secreto',
  'destino', 'ciudad', 'palabra', 'memoria', 'silencio', 'libertad', 'esperanza',
  'novela', 'cuentos', 'poesía', 'filosofía', 'ciencia', 'misterio',
];

export const CATEGORY_TRANSLATIONS_ES = {
  'fiction': 'Ficción',
  'juvenile fiction': 'Ficción juvenil',
  'adventure and adventurers, fiction': 'Aventura y aventureros',
  'adventure and adventurers': 'Aventura y aventureros',
  'mystery and detective stories': 'Misterio y detectives',
  'detective and mystery stories': 'Detectives y misterio',
  "children's stories": 'Cuentos infantiles',
  'graphic novels': 'Novela gráfica',
  'time travel': 'Viajes en el tiempo',
  'ghosts': 'Fantasmas',
  'history': 'Historia',
  'science': 'Ciencia',
  'philosophy': 'Filosofía',
  'poetry': 'Poesía',
  'love': 'Amor',
  'time': 'Tiempo',
  'life': 'Vida',
  'night': 'Noche',
  'journey': 'Viaje',
  'truth': 'Verdad',
  'dreams': 'Sueños',
  'house': 'Casa',
  'light': 'Luz',
  'sun': 'Sol',
  'earth': 'Tierra',
  'secrets': 'Secretos',
  'destiny': 'Destino',
  'cities and towns': 'Ciudades',
  'memory': 'Memoria',
  'silence': 'Silencio',
  'liberty': 'Libertad',
  'hope': 'Esperanza',
  'slavery': 'Esclavitud',
  'good and evil': 'El bien y el mal',
  'indians of mexico': 'Pueblos de México',
};

export const CATEGORY_WORD_REPLACEMENTS_ES = [
  [/\bmystery\b/gi, 'misterio'],
  [/\bsecret\b/gi, 'secreto'],
  [/\badventure(s)?\b/gi, (_, p) => (p ? 'aventuras' : 'aventura')],
  [/\badventurers\b/gi, 'aventureros'],
  [/\bjuvenile\b/gi, 'juvenil'],
  [/\bfiction\b/gi, 'ficción'],
  [/\bstories\b/gi, 'historias'],
  [/\bstory\b/gi, 'historia'],
  [/\bhistory\b/gi, 'historia'],
  [/\bscience\b/gi, 'ciencia'],
  [/\bphilosophy\b/gi, 'filosofía'],
  [/\bpoetry\b/gi, 'poesía'],
  [/\bnovel(s)?\b/gi, (_, p) => (p ? 'novelas' : 'novela')],
  [/\bghost(s)?\b/gi, (_, p) => (p ? 'fantasmas' : 'fantasma')],
  [/\btime travel\b/gi, 'viajes en el tiempo'],
  [/\btime\b/gi, 'tiempo'],
  [/\blove\b/gi, 'amor'],
  [/\blife\b/gi, 'vida'],
  [/\bnight\b/gi, 'noche'],
  [/\bjourney\b/gi, 'viaje'],
  [/\btruth\b/gi, 'verdad'],
  [/\bdream(s)?\b/gi, (_, p) => (p ? 'sueños' : 'sueño')],
  [/\blight\b/gi, 'luz'],
  [/\bsun\b/gi, 'sol'],
  [/\bearth\b/gi, 'tierra'],
  [/\bmemory\b/gi, 'memoria'],
  [/\bsilence\b/gi, 'silencio'],
  [/\bhope\b/gi, 'esperanza'],
  [/\bslavery\b/gi, 'esclavitud'],
  [/\bof the\b/gi, 'de los'],
  [/\bof\b/gi, 'de'],
  [/\band\b/gi, 'y'],
  [/\bthe\b/gi, 'el'],
];
