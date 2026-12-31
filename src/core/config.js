// Entirely fictional championship. colors: primary, secondary, accent (sRGB hex).
export const TEAMS = [
  { id: 'aurelia', name: 'Aurelia Corse', colors: ['#c8102e', '#f4efe6', '#d9a441'], sponsor: 'SOLENTE' },
  { id: 'nordlys', name: 'Nordlys Racing', colors: ['#0b1f4b', '#38e1c6', '#e9f1ff'], sponsor: 'FJORDNET' },
  { id: 'kestrel', name: 'Kestrel Works', colors: ['#0f5c3f', '#e8d9a8', '#ff6a13'], sponsor: 'BRAMLEY' },
  { id: 'voltaic', name: 'Voltaic GP', colors: ['#14161a', '#e6ff2a', '#8b93a1'], sponsor: 'AMPERA' },
  { id: 'mistral', name: 'Mistral Alpine Sport', colors: ['#1f7fe0', '#ffffff', '#ff4f81'], sponsor: 'CIMELINE' },
  { id: 'tanuki', name: 'Tanuki Engineering', colors: ['#ff7a00', '#1a1f2b', '#7fd6ff'], sponsor: 'KOMOREBI' },
];
export const DRIVERS = [ // [name, short, team index, number, skill 0..1, aggression 0..1]
  ['Ilaria Fontane', 'FON', 0, 7, 0.98, 0.6], ['Teo Marchetti', 'MRC', 0, 21, 0.93, 0.8], ['Sigrid Halvorsen', 'HAL', 1, 4, 0.97, 0.4], ['Jonas Eide', 'EID', 1, 38, 0.9, 0.5],
  ['Rowan Ashdown', 'ASH', 2, 12, 0.94, 0.7], ['Priya Nair', 'NAI', 2, 55, 0.95, 0.5], ['Dario Quint', 'QUI', 3, 9, 0.92, 0.95], ['Maren Vogt', 'VOG', 3, 88, 0.89, 0.6],
  ['Lucie Garnier', 'GAR', 4, 17, 0.91, 0.5], ['Emeka Obi', 'OBI', 4, 26, 0.96, 0.7], ['Haru Kisaragi', 'KIS', 5, 3, 0.93, 0.65], ['Noa Tamir', 'TAM', 5, 64, 0.88, 0.75],
].map(([name, short, team, number, skill, aggression]) => ({ name, short, team, number, skill, aggression }));
export const QUALITY = {
  low: { name: 'low', pixelRatio: 0.75, shadow: 1024, post: 0, foliage: 0.25, crowd: 0.2, reflections: 0, textures: 512, particles: 0.35 },
  medium: { name: 'medium', pixelRatio: 1, shadow: 2048, post: 1, foliage: 0.55, crowd: 0.5, reflections: 0, textures: 1024, particles: 0.7 },
  high: { name: 'high', pixelRatio: 1.25, shadow: 4096, post: 2, foliage: 1, crowd: 1, reflections: 1, textures: 2048, particles: 1 },
  ultra: { name: 'ultra', pixelRatio: 2, shadow: 4096, post: 3, foliage: 1.4, crowd: 1, reflections: 1, textures: 2048, particles: 1.4 },
};
export const FIXED_DT = 1 / 120;
