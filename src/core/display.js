// Decides what is drawn where: PC panes (game.views) and phone pictures (game.streams). Pure layout logic, no rendering.
//
// session.display 'shared'     every player watches the PC; the phone is only a controller.
//                 'individual' every phone shows its own player's camera; the PC shows the main game view.
// player.streaming (individual only, per player, switchable at any time)
//                 OFF: the PC keeps a pane with that player's own camera.
//                 ON : that pane is given up for the live TV-style broadcast of the whole race.
// One PC pane exists per player that is OFF, plus one broadcast pane if anybody is ON. Both ON = full-screen broadcast.
// A player without a live phone picture always keeps a PC pane, so nobody is ever left without a view.

/** players: [{index, streaming, picture}] (picture = phone can show video now). Returns {panes:[{kind:'player',player}|{kind:'broadcast'}], streams:[player]}. */
export function planDisplay(display, players) {
  if (display !== 'individual') return { panes: players.map((p) => ({ kind: 'player', player: p.index })), streams: [] };
  const live = players.filter((p) => p.picture), away = live.filter((p) => p.streaming), panes = [];
  if (away.length) panes.push({ kind: 'broadcast' });
  for (const p of players) if (!away.includes(p)) panes.push({ kind: 'player', player: p.index });
  return { panes, streams: live.map((p) => p.index) };
}
/** Pane rectangle [x, y from the top, w, h] in 0..1 for pane i of n, stacked. */
export const paneRect = (i, n) => [0, i / n, 1, 1 / n];
export const planKey = (plan) => plan.panes.map((p) => (p.kind === 'broadcast' ? 'B' : p.player)).join() + '|' + plan.streams.join();
