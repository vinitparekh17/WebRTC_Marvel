// Everything in the game that somebody else made. One list; the Credits screen in menus.js only lays it out. Keep it in step with CREDITS.md.
// BY recordings must stay visible with their author, page and licence for as long as the game uses them.
const CC0 = 'CC0', BY = 'CC BY 4.0', tex = (name, by) => ({ name, by }), rec = (id, name, by, licence) => ({ name, by, licence, page: `freesound.org/s/${id}/`, edited: true });
export const LICENCES = { [CC0]: 'creativecommons.org/publicdomain/zero/1.0/', [BY]: 'creativecommons.org/licenses/by/4.0/' };
export const CREDITS = {
  intro: 'A non-commercial project',
  sound: [
    { name: 'Essentials series', by: 'NOX SOUND', licence: CC0, page: 'nox-sound-design.itch.io', edited: true },
    rec(98479, 'Flock of seagulls', 'juskiddink', BY),
    rec(480725, 'Large crowd screaming and whistling', 'craigsmith', CC0),
    rec(486218, 'Cheering crowd at sporting event', 'craigsmith', CC0),
    rec(71736, 'Chrysler LHS tire squeal 01', 'audible-edge', CC0),
    rec(685230, 'Car driving on gravel dirt road', 'felix.blume', CC0),
  ],
  textures: { from: 'Poly Haven', licence: CC0, page: 'polyhaven.com', items: [
    tex('Asphalt Pit Lane, Clean Asphalt, Pine Bark', 'Dimitrios Savva'), tex('Palm Tree Bark', 'Dimitrios Savva, Rico Cilliers'), tex('Gravelly Sand', 'Dario Barresi'), tex('Concrete Wall 008', 'Dario Barresi, Charlotte Baglioni'),
    tex('Rock Face 03', 'Dario Barresi, Rico Cilliers'), tex('Leafy Grass, Withered Grass', 'Charlotte Baglioni'), tex('Sparse Grass, Clay Roof Tiles 02', 'Amal Kumar'),
  ] },
};
