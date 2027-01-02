// Loaded only when a data action is chosen. The diary, including custom foods,
// is self-contained: each entry stores its food and the unit used at the time.
const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && !!value.trim();
const numeric = value => Number.isFinite(value) && value >= 0;
const dateKey = key => /^\d{4}-\d{2}-\d{2}$/.test(key) &&
  Number.isFinite(Date.parse(key)) && new Date(key).toISOString().slice(0,10) === key;

function validate(data,meals,nutrients) {
  const check = condition => { if (!condition) throw Error("Invalid backup"); };
  check(record(data) && data.app === "Sprig" && data.version === 1 && text(data.created) && Number.isFinite(Date.parse(data.created)));
  const {days,recent,targets,preferences} = data;
  check(record(days) && Array.isArray(recent) && record(targets) && record(preferences));
  check(Object.keys(targets).length === 5 && Number.isInteger(targets.kcal) && targets.kcal > 0 && targets.kcal <= 99999);
  check(Number.isInteger(targets.Fiber) && targets.Fiber >= 0 && targets.Fiber <= 999);
  const macros = [targets.protein,targets.carbs,targets.fat];
  check(macros.every(n => Number.isInteger(n) && n >= 0) && macros.reduce((a,b) => a+b) === 100);
  const choice = preferences.mealChoice;
  check(typeof preferences.welcomeSeen === "boolean" &&
    (choice === null || (record(choice) && text(choice.key) && meals.includes(choice.meal))));
  const ids = new Set(), custom = new Set();
  function food(f) {
    check(record(f) && text(f.id) && text(f.name) && numeric(f.kcal));
    check(!Object.hasOwn(f,"__proto__") && !Object.hasOwn(f,"values") && !Object.hasOwn(f,"measures"));
    for (const key of [...Object.keys(nutrients),"uses","lastAmount"]) {
      if (f[key] != null) check(numeric(f[key]));
    }
    for (const key of ["art","tile","base","serving","unit"]) {
      if (f[key] != null) check(text(f[key]));
    }
    if (f.units != null) {
      check(Array.isArray(f.units) && f.units.every(u => Array.isArray(u) && text(u[0]) && numeric(u[1]) && u[1] > 0));
      check(f.units.some(([label]) => label === f.unit));
    } else check(text(f.serving));
    if (!/^(usda|off)-/.test(f.id)) custom.add(f.id);
  }
  recent.forEach(food);
  const dates = Object.keys(days).sort();
  for (const key of dates) {
    check(dateKey(key) && Array.isArray(days[key]));
    for (const item of days[key]) {
      check(record(item) && text(item.entryId) && !ids.has(item.entryId));
      ids.add(item.entryId);
      check(item.meal == null || item.meal === "" || meals.includes(item.meal));
      check(numeric(item.portion) && item.portion > 0);
      food(item.food);
    }
  }
  const logged = dates.filter(key => days[key].length);
  const range = logged.length > 1 ? `${logged[0]} – ${logged.at(-1)}` : logged[0] || "No logged days";
  const count = (n,word,plural = word+"s") => `${n} ${n === 1 ? word : plural}`;
  return {range,summary:[count(logged.length,"day"),count(ids.size,"entry","entries"),count(custom.size,"custom food")].join(" · ")};
}

// Merge reads and writes inside one transaction. A failed write rolls back
// every change, including the clear performed by a replacement.
function diary(db,incoming,replace = false,range) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction("diary",incoming ? "readwrite" : "readonly");
    const store = tx.objectStore("diary");
    let result;
    tx.onabort = () => reject(tx.error);
    tx.oncomplete = () => resolve(result);
    if (replace) {
      try {
        result = incoming;
        store.clear();
        store.put(incoming.targets,"targets");
        store.put(incoming.recent,"recent");
        for (const [key,list] of Object.entries(incoming.days)) store.put(list,key);
      } catch { tx.abort(); }
      return;
    }
    const dates = range ?? IDBKeyRange.bound("0000-01-01","9999-12-31");
    const savedRecent = store.get("recent"), settings = store.get("targets");
    const keys = store.getAllKeys(dates);
    const rows = store.getAll(dates);
    rows.onsuccess = () => {
      try {
        const current = new Map(keys.result.map((key,i) => [key,rows.result[i]]));
        const days = Object.fromEntries([...current].filter(([key]) => dateKey(key)));
        const recent = savedRecent.result ?? [];
        result = {days,recent,targets:settings.result};
        if (!incoming) return;
        store.delete("foodIndex");
        const seen = new Set();
        for (const list of Object.values(days)) for (const row of list) seen.add(row.entryId);
        result.added = 0;
        for (const [key,list] of Object.entries(incoming.days)) {
          const fresh = list.filter(item => !seen.has(item.entryId));
          if (!fresh.length) continue;
          result.added += fresh.length;
          days[key] = (days[key] || []).concat(fresh);
          store.delete("month:"+key.slice(0,7));
          store.put(days[key],key);
        }
        const known = new Set(recent.map(f => f.id));
        result.recent = recent.concat(incoming.recent.filter(f => !known.has(f.id))).slice(0,20);
        store.put(result.recent,"recent");
      } catch { tx.abort(); }
    };
  });
}

function csv(days,nutrients,scale) {
  const cell = value => {
    if (typeof value === "number") return String(Number(value.toFixed(6)));
    const str = String(value ?? "");
    const safe = /^\s*[=+@-]/.test(str) ? "'"+str : str;
    return `"${safe.replaceAll('"','""')}"`;
  };
  const header = ["Date","Meal","Food","Quantity","Unit","Calories (kcal)",
    ...Object.entries(nutrients).map(([key,unit]) => `${key[0].toUpperCase()+key.slice(1)} (${unit})`)];
  const lines = [header.map(cell).join(",")];
  for (const key of Object.keys(days).sort()) {
    for (const {meal,food,portion} of days[key]) {
      const factor = scale(food,portion);
      const values = Object.keys(nutrients).map(k => food[k] == null ? "" : food[k]*factor);
      lines.push([key,meal,food.name,portion,food.unit || food.serving,food.kcal*factor,...values].map(cell).join(","));
    }
  }
  return lines.length > 1 ? "\uFEFF"+lines.join("\r\n")+"\r\n" : "";
}

export function setupData({$,db,dayKey,shift,today,scale,nutrientUnits,meals,mealChoiceKey,welcomeKey,getTargets,refreshBackupDate,restored}) {
  $("data-panel").innerHTML = `
    <form id="csv-form" hidden>
      <label>Date range<select id="csv-range">
        <option value="7">Last 7 days</option><option value="30">Last 30 days</option>
        <option value="all">All time</option><option value="custom">Custom</option>
      </select></label>
      <fieldset id="csv-dates" hidden disabled>
        <label class="field">From<input id="csv-from" type="date" required></label>
        <label class="field">Through<input id="csv-to" type="date" required></label>
      </fieldset>
      <button class="primary">Create CSV</button>
    </form>
    <div id="restore-panel" hidden>
      <p>Choose a Sprig backup (.json) to preview it before importing.</p>
      <input type="file" id="backup-file" accept=".json,application/json" hidden>
      <button class="text-button" id="choose-backup">Choose file</button>
      <div id="restore-options" hidden>
        <h3 id="restore-summary"></h3>
        <p id="restore-count"></p>
        <button class="primary" id="merge-backup">Merge</button>
        <p>Add missing entries. Keep current entries, targets and preferences.</p>
        <button class="text-button danger" id="replace-backup">Replace existing data…</button>
      </div>
      <div id="replace-confirm" hidden>
        <h3>Replace all data?</h3>
        <p>This will overwrite your entire diary, recent foods, targets and preferences with this backup. This can’t be undone.</p>
        <button class="text-button danger" id="confirm-replace">Replace all data</button>
        <button class="text-button" id="cancel-replace">Cancel</button>
      </div>
    </div>
    <p id="file-status" role="status"></p>
    <div id="file-actions" hidden>
      <button id="share-file" class="primary">Share or save</button>
      <button id="download-file" class="text-button">Download</button>
    </div>`;
  const status = $("file-status"), panel = $("data-panel"), settings = $("settings-body");
  let origin, file, backup, generation = 0, writing = false;
  function back() {
    generation++;
    file = backup = null;
    $("backup-file").value = "";
    $("targets-title").textContent = "Settings";
    panel.hidden = $("data-back").hidden = true;
    settings.hidden = false;
    if ($("targets").open) origin?.focus();
  }
  $("data-back").onclick = back;
  $("targets").addEventListener("cancel",event => { if (writing) event.preventDefault(); });
  $("targets").addEventListener("close",back);
  function ready(output,description) {
    file = output;
    status.textContent = `${description}\n${file.name}`;
    const share = navigator.share && navigator.canShare?.({files:[file]});
    $("share-file").hidden = !share;
    $("download-file").className = share ? "text-button" : "primary";
    $("file-actions").hidden = false;
  }
  function exported(output) {
    if (output.type !== "application/json") return;
    try {
      localStorage.setItem("sprig-last-backup",new Date().toISOString());
      refreshBackupDate();
    } catch {}
  }
  // A separate tap keeps native file sharing inside iOS's user gesture window.
  $("share-file").onclick = async () => {
    const output = file;
    try {
      await navigator.share({files:[output]});
      exported(output);
    } catch (error) {
      if (file === output && error.name !== "AbortError") status.textContent = "Couldn’t share. Try Download instead.";
    }
  };
  $("download-file").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    panel.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href),60000);
    exported(file);
  };
  const range = $("csv-range"), from = $("csv-from"), to = $("csv-to");
  $("csv-form").oninput = () => {
    generation++;
    $("csv-dates").hidden = $("csv-dates").disabled = range.value !== "custom";
    $("file-actions").hidden = true;
    status.textContent = "";
  };
  $("csv-form").onsubmit = async event => {
    event.preventDefault();
    const turn = ++generation;
    const end = range.value === "custom" ? to.value : dayKey(today());
    const start = range.value === "custom" ? from.value : range.value === "all" ? "0000-01-01" : dayKey(shift(today(),1-Number(range.value)));
    if (start > end) {
      status.textContent = "The start date must be on or before the end date.";
      return;
    }
    status.textContent = "Preparing CSV…";
    try {
      const {days} = await diary(db,null,false,IDBKeyRange.bound(start,range.value === "all" ? "9999-12-31" : end));
      if (turn !== generation) return;
      const content = csv(days,nutrientUnits,scale);
      if (!content) { status.textContent = "No entries in this date range."; return; }
      const dates = range.value === "all" ? "All" : `${start}_${end}`;
      ready(new File([content],`Sprig-Diary-${dates}.csv`,{type:"text/csv"}),"Spreadsheet ready");
    } catch { if (turn === generation) status.textContent = "Couldn’t export the diary."; }
  };
  $("choose-backup").onclick = () => $("backup-file").click();
  $("backup-file").onchange = async event => {
    const input = event.target.files[0];
    if (!input) return;
    event.target.value = "";
    const turn = ++generation;
    backup = null;
    $("restore-options").hidden = $("replace-confirm").hidden = true;
    status.textContent = "Checking backup…";
    try {
      const data = JSON.parse(await input.text());
      if (turn !== generation) return;
      const {range,summary} = validate(data,meals,nutrientUnits);
      backup = data;
      $("restore-summary").textContent = range;
      $("restore-count").textContent = summary;
      $("restore-options").hidden = false;
      status.textContent = "";
    } catch {
      if (turn === generation) status.textContent = "Not a supported Sprig backup. Choose a valid JSON backup.";
    }
  };
  function confirmReplace(confirm) {
    $("restore-options").hidden = $("choose-backup").hidden = confirm;
    $("replace-confirm").hidden = !confirm;
    $(confirm ? "cancel-replace" : "replace-backup").focus();
  }
  $("replace-backup").onclick = () => confirmReplace(true);
  $("cancel-replace").onclick = () => confirmReplace(false);
  async function restore(replace) {
    if (writing || !backup) return;
    const data = backup;
    writing = $("targets").inert = true;
    status.textContent = "Importing…";
    try {
      const result = await diary(db,data,replace);
      let message = replace ? "Backup restored." : `${result.added} new ${result.added === 1 ? "entry" : "entries"} imported.`;
      if (replace) {
        try {
          const {mealChoice,welcomeSeen} = data.preferences;
          if (mealChoice) localStorage.setItem(mealChoiceKey,JSON.stringify(mealChoice));
          else localStorage.removeItem(mealChoiceKey);
          if (welcomeSeen) localStorage.setItem(welcomeKey,"1");
          else localStorage.removeItem(welcomeKey);
        } catch { message += " Device preferences couldn’t be restored."; }
      }
      restored(result.days,result.recent,replace ? result.targets : null);
      $("targets").inert = false;
      back();
      $("data-message").textContent = message;
      $("data-message").scrollIntoView({block:"nearest"});
    } catch { status.textContent = "Couldn’t finish importing. Check device storage and try again."; }
    finally { writing = $("targets").inert = false; }
  }
  $("merge-backup").onclick = () => restore(false);
  $("confirm-replace").onclick = () => restore(true);
  return async button => {
    if (writing) return;
    origin = button;
    const turn = ++generation;
    const exporting = button.id === "export-backup";
    $("targets-title").textContent = exporting ? "Backup" : button.id === "export-csv" ? "Spreadsheet" : "Import";
    settings.hidden = true;
    $("data-back").hidden = panel.hidden = false;
    $("csv-form").hidden = button.id !== "export-csv";
    $("restore-panel").hidden = button.id !== "import-backup";
    $("restore-options").hidden = $("replace-confirm").hidden = $("file-actions").hidden = true;
    $("choose-backup").hidden = false;
    if (!from.value) from.value = dayKey(shift(today(),-6));
    if (!to.value) to.value = dayKey(today());
    status.textContent = exporting ? "Preparing backup…" : "";
    panel.scrollTop = 0;
    $("data-back").focus();
    if (!exporting) return;
    try {
      const snapshot = await diary(db);
      if (turn !== generation) return;
      const data = {app:"Sprig",version:1,created:new Date().toISOString(),...snapshot,
        targets:snapshot.targets ?? getTargets(),preferences:{
          welcomeSeen:!!localStorage.getItem(welcomeKey),mealChoice:JSON.parse(localStorage.getItem(mealChoiceKey))
        }};
      const content = JSON.stringify(data);
      const {summary} = validate(data,meals,nutrientUnits);
      ready(new File([content],`Sprig-Backup-${dayKey(today())}.json`,{type:"application/json"}),summary);
    } catch { if (turn === generation) status.textContent = "Couldn’t create a complete backup. Your diary hasn’t changed."; }
  };
}
