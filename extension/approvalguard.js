// The approval card (sidepanel.js renderApproval) when what it shows changes while it's open. The helper
// refuses an Allow for a version other than the one waiting (held.js), but the card redraws a new version's
// lines in place and its Allow sends the new version's hash: an agent that rewrites its mod as the person
// moves to click gets that click, and after an Allow the next mod's card is drawn where the last one's was.
// So when an open card comes to show something else, Allow waits a moment and the focus goes to the card's ×
// (Not now): a click or an Enter already on its way allows nothing the person hasn't seen.

/** How long Allow waits after the open card came to show something else. */
export const ALLOW_WAIT_MS = 800;

/**
 * Is the card about to show something other than what the person was looking at?
 * `open`: the card is open now (opening it is the person's own look at it: no wait); `asked`: the person asked
 * for the next one (Not now); `shown`: what the card shows, {key, needs} (null: nothing, as after an Allow or
 * a Don't allow moved it on); `next`: what it's about to show. key: the mod and its waiting version's hash
 * (a request's mods: all of them); needs: what the hold waits for.
 */
export function changedUnderHand({ open, asked = false, shown, next }) {
  if (!open || asked) return false;
  return !shown || shown.key !== next.key || shown.needs !== next.needs;
}
