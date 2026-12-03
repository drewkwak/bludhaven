// Work a press causes but that its first frame doesn't need, run once that frame is on screen.
// React runs the effects of a click before the browser paints, so an effect that repaints every
// area of the map (thousands of feature states, each re-uploaded for every tile) would hold the
// panel's own change off the screen until it finished: on a phone, seconds. Moved here, the press
// shows at once and the map follows a frame later.
//
// Returns a cancel function, so an effect's cleanup drops a run that a newer one has replaced.
export function afterPaint(run: () => void): () => void {
  if (typeof requestAnimationFrame !== "function") {
    run();
    return () => {};
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  // A frame callback runs just before the paint; a task queued from it runs just after.
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(run, 0);
  });
  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
  };
}
