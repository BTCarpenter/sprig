// Local preview only. Wait for edits to settle and open forms to close.
let initial, previous;
async function check() {
  try {
    if (document.hidden) return;
    const stamps = await Promise.all(["index.html", "catalog.js", "data.js", "timings.js"].map(async path => {
      const response = await fetch(`${path}?preview`, {method:"HEAD", cache:"no-store"});
      if (!response.ok) throw Error("Preview offline");
      return response.headers.get("last-modified") + response.headers.get("content-length");
    }));
    const current = stamps.join("/");
    initial ??= current;
    if (current !== initial && previous === current && !document.querySelector("dialog[open],.dock.expanded")) {
      location.reload();
    }
    previous = current;
  } catch {
    // Keep the diary usable when the preview server is offline.
  } finally {
    setTimeout(check, 1800);
  }
}
check();
