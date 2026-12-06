// The code a search reads with, fetched when a search box takes focus, so Enter starts reading at
// once instead of waiting on chunks the first search of a visit would load one after another. Code
// only: the data files a search may need stay with the searches that need them. Once per page.
let warmed = false;

export function warmSearch(): void {
  if (warmed) return;
  warmed = true;
  const all = [
    import("../features/search/route"),
    import("./questions"),
    import("./namedPlaces"),
    import("./askLocal"),
    import("./askFit"),
    import("./askFits"),
    import("./queryView"),
    import("./businessName"),
    import("./nonsense"),
  ];
  // A failed fetch here is retried by the search itself.
  void Promise.allSettled(all);
}
