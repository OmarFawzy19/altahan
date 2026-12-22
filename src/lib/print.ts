// Prints a window opened with document.write only after its images (the banner) and fonts have loaded,
// otherwise the logo is missing from the printed page.
export function printWhenReady(w: Window) {
  const imgs = Array.from(w.document.images);
  const waits = imgs.map(img => img.complete ? Promise.resolve() : new Promise<void>(r => { img.onload = () => r(); img.onerror = () => r(); }));
  const fonts = (w.document as any).fonts?.ready ?? Promise.resolve();
  const timeout = new Promise<void>(r => w.setTimeout(r, 4000));
  Promise.race([Promise.all([...waits, fonts]), timeout]).then(() => { w.focus(); w.print(); });
}
