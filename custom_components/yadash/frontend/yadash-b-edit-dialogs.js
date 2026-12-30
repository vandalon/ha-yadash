/* YADASH edit mode: the dialogs (Settings, room, card, group, player, pick a card type, help ...). Loaded by yadash-edit.js on the first dialog (not at page load: it is
 * about a quarter of the editor and most page loads never open it). Served by the integration like the other yadash-b-*.js files (no auto-load). It shares the editor's scope
 * through X, an object of the editor's own functions and constants (the list in the destructuring below is checked by scripts/validate.py). Edit it like the editor: bump BUILD
 * in yadash-edit.js with every change of this file. */
window.__yadashDialogs = function (X) {
  const { BUILD, S, BUILTIN, hass, el, info, label, openRoom, homeCards, nameOf, hintsOn, onMove, dr, hideKey, applyDraftHides, cancelDraftHide, flushDraft, addMark, draw, groupTiles, roomGetLite, loadRoomCards, setEdit, modal, closeDialog, dropUndo, undoToast, leaveEdit, fail, confirmDialog, dbgOn, dbgSet, dbgShow, gridCell, run, open, lovelacePanel, phOn, phOff, phPend, phAdded, phRemoved, popupDefinition, watchUpdates, nextUpdate, refreshSoon } = X;
  const get_RUNNING = () => X.RUNNING;


  const ownerField = () => ({ name: "owners", selector: { entity: { domain: "person", multiple: true } } });
  const ownerHelp = "Leave empty to share with everyone. Administrators and users who see all rooms always see this.";
  async function form(step, spec) {   // ha-form with the options-flow labels and help texts
    const f = document.createElement("ha-form");
    const labels = {}; const helps = {};
    await Promise.all(spec.schema.map(async (s) => { [labels[s.name], helps[s.name]] = await Promise.all([label(step, s.name), label(step, s.name, "data_description")]); }));   // all labels at once (they were fetched one by one)
    const meta = spec.meta || {};
    f.computeLabel = (s) => s.name === "owners" ? "Belongs to" : s.name === "person_owners" ? "Who can see each person and map" : labels[s.name] || s.name;
    f.computeHelper = (s) => s.name === "owners" ? ownerHelp : [helps[s.name] || "", meta[s.name] && !/^(None|null)$/.test(String(meta[s.name])) ? "Default: " + meta[s.name] + "." : ""].filter(Boolean).join(" ");   // an empty field says what it uses
    f.auto = spec.auto || {};
    f.hass = hass(); f.data = { ...spec.data }; f.schema = spec.schema;
    f.addEventListener("value-changed", (e) => { f.data = e.detail.value; });
    tightSwitches(f); return f;
  }
  function tightSwitches(f) {   // a switch row is lower than a field: ha-form's 24px under it looks like an empty line between switches
    const go = () => f.updateComplete.then(() => { const r = f.shadowRoot && f.shadowRoot.querySelector(".root"); if (!r) return;
      [...r.children].forEach((c) => { if (c.schema && c.schema.selector && "boolean" in c.schema.selector && c.nextElementSibling) c.style.marginBottom = "4px"; }); });
    f.addEventListener("value-changed", () => setTimeout(go, 0)); setTimeout(go, 0);
    customElements.whenDefined("ha-form").then(() => requestAnimationFrame(go));
  }

  const sameVal = (a, b) => { const n = (v) => Array.isArray(v) ? JSON.stringify(v.slice().sort()) : JSON.stringify(v == null ? "" : v); return n(a) === n(b); };
  const QUIET = "font-size:12px;color:var(--secondary-text-color);text-decoration:underline;cursor:pointer;align-self:flex-start";   // a quiet text link, not a button
  function autoRow(f) {   // "Back to automatic" for every field that differs from what is used automatically
    const row = el("div", { class: "hd-auto", style: "display:flex;flex-direction:column;gap:2px;margin:0 0 6px" });
    const draw = () => {
      row.replaceChildren(...Object.keys(f.auto || {}).filter((k) => f.auto[k] != null && f.data && (k in f.data || !(Array.isArray(f.auto[k]) ? !f.auto[k].length : sameVal(f.auto[k], ""))) && (f.schema || []).some((x) => x.name === k) && !sameVal(f.data[k], f.auto[k])).map((k) =>
        el("a", { role: "button", tabindex: "0", style: QUIET, onclick: () => { f.data = { ...f.data, [k]: f.auto[k] }; f.dispatchEvent(new CustomEvent("value-changed", { detail: { value: f.data } })); draw(); } }, "Reset to automatic: " + (f.computeLabel({ name: k }) || k))));
    };
    f.addEventListener("value-changed", () => setTimeout(draw, 0)); draw();
    return row;
  }   // true / false
  function part(owner, names) {   // a second ha-form with some fields of form `owner`, shown in another place: its changes go into owner.data (saved as before)
    const p = document.createElement("ha-form");
    p.computeLabel = owner.computeLabel; p.computeHelper = owner.computeHelper; p.hass = owner.hass;
    p.auto = Object.fromEntries(Object.entries(owner.auto || {}).filter(([k]) => names.includes(k)));
    p.schema = owner.schema.filter((x) => names.includes(x.name)); p.data = owner.data; tightSwitches(p);
    p.addEventListener("value-changed", (e) => {
      p.data = e.detail.value; const o = { ...owner.data };
      for (const k of names) { if (k in p.data) o[k] = p.data[k]; else delete o[k]; }
      owner.data = o;
    });
    (owner.__parts ||= []).push(p);
    return p;
  }
  function armed(armedLabel, run) {   // a button that asks "tap again" inside the open dialog (a second dialog would replace it); the label goes back after 4 s
    let t = 0, orig = "";
    return (ev) => { const b = ev.currentTarget; if (t) { clearTimeout(t); t = 0; b.textContent = orig; run(); return; } orig = b.textContent; b.textContent = armedLabel; t = setTimeout(() => { t = 0; b.textContent = orig; }, 4000); };
  }
  // "Edit card" (an own copy) only for third-party custom cards: never for YADASH's own cards (their settings belong to YADASH). The list is every element that YADASH's JS defines (edit/info own_cards), plus yadash-* for the ones made from a template.
  const thirdParty = (type) => { const t = String(type || ""); return t.startsWith("custom:") && !t.startsWith("custom:yadash-") && !((S.info && S.info.own_cards) || []).includes(t.slice(7)); };
  function savingOn() { if (document.querySelector(".hd-saving")) return; document.body.append(el("div", { class: "hd-saving", role: "status" }, [el("div", { class: "hd-spin" }), "Saving…"])); clearTimeout(S.savT); S.savT = setTimeout(savingOff, 15000); }
  function savingOff() { clearTimeout(S.savT); document.querySelector(".hd-saving")?.remove(); }
  async function save(call, panel, first, early) {   // early: the dialog closes at once (the change already shows optimistically); an error then comes as an alert   // first: a call sent before it (the room dialog's appliances)
    panel.querySelectorAll("button").forEach((b) => (b.disabled = true));
    const T = { t0: performance.now() }; const ms = (x) => Math.round(x - T.t0); savingOn(); if (early) closeDialog();   // at once: the change can take seconds to show (regenerate, event, fetch, draw)
    try {
      await watchUpdates();
      if (first?.type === "yadash/edit/appliances/set") {
        await flushDraft();
        const base = (!call.room_base && S.rev) || (await hass().callWS({ type: "yadash/edit/options/get" })).revision;
        call = { type: "yadash/edit/batch", base_revision: base, ops: [first, call] };
      } else if (first) await hass().callWS(first);
      const upd = nextUpdate(); upd.then((got) => { T.event = got ? ms(performance.now()) : "timeout"; });
      addMark("ws send"); const res = await hass().callWS(call); T.ws = ms(performance.now()); addMark("ws reply" + (res && res.draft ? " (draft)" : "")); closeDialog();
      if (res && res.draft) { savingOff(); return true; }   // queued for Done: the lists the editor reads were updated by the queue, nothing to reload
      const refreshed = refreshSoon(upd);
      // room/get reads section boundaries from the last completed dashboard build.
      // Fetching it straight after Add group would cache the previous room layout.
      const roomCards = call.type === "yadash/edit/room_cards/set" || call.type === "yadash/edit/appliances/set" || call.ops?.some(op => op.type === "yadash/edit/appliances/set");
      if (roomCards) await refreshed;
      S.roomCards = {}; S.pops = {}; await loadRoomCards();
      if (roomCards && S.edit) draw();
      refreshed.then(() => { T.drawn = ms(performance.now()); savingOff(); console.debug("YADASH edit: save timings (ms from the tap)", T); dbgSet("save", T); });
      if (res && res.undo) undoToast(res.undo, call.reset ? "Reset." : "Saved."); return true;   // a save says Saved; only a reset says Reset
    }
    catch (e) {
      savingOff();
      if (early) { fail("Could not save.", e); return false; }
      panel.querySelectorAll("button").forEach((b) => (b.disabled = false));
      panel.querySelector(".hd-save-error")?.remove();
      const error = el("div", { class: "hd-error hd-save-error", role: "alert" }, "Could not save: " + (e.message || e.code || e));
      panel.append(error); error.scrollIntoView({ block: "nearest" });
      return false;
    }
  }

  // One drag-and-drop helper for every list of rows that has move buttons: drag the grip (touch and mouse; the rest of the row still scrolls),
  // a dashed placeholder shows the drop slot; arrow keys on the grip are the keyboard fallback. onMove(from, to) stores the new order.
  function sortable(box, onMove) {
    box.classList.add("hd-sort");
    const rowsOf = () => [...box.children].filter((r) => r.classList.contains("row") && r.querySelector(":scope > .hd-drag"));
    const reorder = (from, to) => { const r = rowsOf(); const [m] = r.splice(from, 1); r.splice(to, 0, m); r.forEach((x) => box.append(x)); onMove(from, to); };
    for (const row of rowsOf()) {
      const grip = row.querySelector(":scope > .hd-drag");
      grip.addEventListener("keydown", (e) => {
        const rows = rowsOf(); const i = rows.indexOf(row); const j = i + (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0);
        if (j === i || j < 0 || j >= rows.length) return;
        e.preventDefault(); reorder(i, j); row.querySelector(":scope > .hd-drag").focus();
      });
      grip.addEventListener("pointerdown", (e) => {
        if (e.button > 0) return;
        e.preventDefault(); grip.setPointerCapture(e.pointerId);
        const rows = rowsOf(); const from = rows.indexOf(row); const y0 = e.clientY;
        const base = box.getBoundingClientRect().top; const rects = rows.map((r) => r.getBoundingClientRect());
        const ph = el("div", { class: "hd-ph" }); box.append(ph); row.classList.add("dragging");
        let to = from;
        const place = (dy) => {
          const mid = rects[from].top + rects[from].height / 2 + dy;
          const others = rows.filter((_, i) => i !== from);
          to = others.filter((r) => { const q = rects[rows.indexOf(r)]; return q.top + q.height / 2 < mid; }).length;
          const order = others.slice(); order.splice(to, 0, row);
          let top = rects[0].top;
          for (const r of order) {
            const q = rects[rows.indexOf(r)];
            if (r === row) { ph.style.top = top - base + "px"; ph.style.height = q.height + "px"; } else r.style.transform = `translateY(${top - q.top}px)`;
            top += q.height;
          }
          row.style.transform = `translateY(${dy}px)`;
        };
        const move = (ev) => place(ev.clientY - y0);
        const end = (ev) => {
          grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", end); grip.removeEventListener("pointercancel", end);
          rows.forEach((r) => { r.style.transform = ""; }); row.classList.remove("dragging"); ph.remove();
          if (ev.type === "pointerup" && to !== from) reorder(from, to);
        };
        grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", end); grip.addEventListener("pointercancel", end);
      });
    }
    return box;
  }
  const grip = () => el("span", { class: "hd-drag", title: "Drag to reorder (arrow keys also work)", role: "button", tabindex: "0", "aria-label": "Drag to reorder" }, el("ha-icon", { icon: "mdi:drag" }));

  const RESET_STYLE = "border:0;background:none;padding:0;font:inherit;" + QUIET;
  async function appliancesBox(area, entity) {   // the room's appliances: a chip each (tap = shown / hidden), its own settings behind the cog; unset = detected
    let d = null; try { d = await hass().callWS({ type: "yadash/edit/appliances/get", area_id: area }); } catch (e) { return null; }   // an older backend: no section
    const admin = hass().user.is_admin;
    let list = d.items.map((a) => ({ ...a, customCard: d.cards?.[a.entity] })), back = false, open = -1;
    if (entity) {
      open = list.findIndex(a => a.entity === entity);
      if (open < 0 || !d.detect) return null;
    }
    const start = JSON.stringify(list);
    const revision = d.appliance_revision ? { appliance_revision: d.appliance_revision } : {};
    const warning = el("div", { class: "hd-error", role: "alert" });
    const validate = () => {
      const ids = list.map(a => a.entity);
      warning.textContent = ids.some(id => !id) ? "Choose a running sensor for each appliance."
        : new Set(ids).size !== ids.length ? "Choose a different running sensor for each appliance." : "";
      warning.hidden = !warning.textContent;
      return warning.hidden;
    };
    const det = (e) => d.detected.find((x) => x.entity === e) || {};
    const fname = (e) => ((hass().states[e] || {}).attributes || {}).friendly_name || e;
    const types = d.types || [];   // the type decides icon, color and power threshold (an older backend: no Type field)
    const tOf = (v) => types.find((t) => t.value === v) || {};
    const box = el("div", {});
    const addF = document.createElement("ha-form");
    addF.hass = hass(); addF.computeLabel = () => "Add an appliance";
    addF.style.cssText = "display:block;margin-top:24px";   // the usual gap under the chips (their 6px margin collapses into it)
    addF.schema = [{ name: "add", selector: { entity: { domain: ["binary_sensor", "sensor"] } } }]; addF.data = { add: "" };
    addF.addEventListener("value-changed", (e) => { const v = e.detail.value.add; if (v && !list.some((a) => a.entity === v)) { list.push({ entity: v, name: fname(v), shown: true }); back = false; } addF.data = { add: "" }; draw(); });
    function settings(i) {   // one appliance: name, entities, icon, card type; empty fields use the detected value (shown as the default)
      const a = list[i]; const D = det(a.entity);
      const f = document.createElement("ha-form"); f.hass = hass();
      const S_ = [["name", "Name", { text: {} }], ["entity", "Sensor that is on while it runs", { entity: { domain: ["binary_sensor", "sensor"] } }], ["remaining", "Remaining time sensor", { entity: { domain: "sensor" } }],
        ["finish", "Finish time sensor", { entity: { domain: "sensor" } }], ["progress", "Progress sensor", { entity: { domain: "sensor" } }],
        ...(types.length ? [["type", "Type", { select: { mode: "dropdown", options: types.map((t) => ({ value: t.value, label: t.label })) } }]] : []), ["icon", "Icon", { icon: {} }],
        ["card", "Card in the pop-up", { select: { mode: "dropdown", options: [{ value: "compact", label: "Compact row (icon, name, state)" }, { value: "tile", label: "Tile card" }, ...(admin || a.card === "custom" ? [{ value: "custom", label: "Custom card" }] : [])] } }]];
      const dflt = { ...D, card: "compact", name: D.name || fname(a.entity), type: tOf(D.type).label, icon: (a.type && tOf(a.type).icon) || (a.type === "other" ? "the device's own icon" : D.icon) };
      const configure = (choose) => {
        const item = list[i];
        const target = { parent: S.dialog, entity: item.entity, apply: card => {
          list[i] = { ...list[i], card: "custom", customCard: card }; back = false; draw();
        } };
        const label = item.name || fname(item.entity);
        if (choose) pickType(area, label, [], target);
        else run(() => editCard(area, label, [], null, structuredClone(item.customCard), null, null, target));
      };
      f.schema = S_.filter(([n]) => !entity || n === "card").map(([n, , sel]) => ({ name: n, selector: sel, required: n === "entity" })); f.data = { card: "compact", ...a };
      f.computeLabel = (x) => (S_.find((y) => y[0] === x.name) || [])[1] || x.name;
      f.computeHelper = (x) => "Default: " + (dflt[x.name] ? (x.name === "card" ? (dflt.card === "tile" ? "Tile card" : "Compact row") : dflt[x.name]) : "None") + ".";
      f.addEventListener("value-changed", (e) => {
        const v = e.detail.value, retype = types.length && v.type !== list[i].type;
        if (v.card === "custom" && !list[i].customCard) {
          f.data = { ...v, card: list[i].card || "compact" };
          configure(true); return;
        }
        const cardChanged = v.card !== (list[i].card || "compact");
        list[i] = { ...list[i], ...v }; back = false;
        if (!entity) {
          if (!v.entity) list[i].entity = "";   // a cleared selector may omit the field
          validate();
        }
        if (cardChanged) draw();
        if (retype) { delete list[i].threshold; draw(); }   // a new type: its own threshold; an icon or color the user set stays (the list holds only those)
      });
      const controls = admin && a.card === "custom" ? [el("div", { class: "hd-sub" }, cardName(a.customCard || {})),
          el("button", { class: "hd-btn", onclick: () => configure(false) }, "Edit card"),
          el("button", { class: "hd-btn", onclick: () => configure(true) }, "Choose another card")] : [];
      if (entity) return el("div", { style: "margin-top:16px" }, [f, ...controls]);
      return el("div", { style: "border-left:2px solid var(--divider-color);padding-left:10px;margin:4px 0 8px" }, [f, ...controls,
        el("div", { style: "display:flex;gap:12px;flex-wrap:wrap" }, [
          d.detected.some((x) => x.entity === a.entity) ? el("button", { type: "button", style: RESET_STYLE, onclick: () => { const { icon, color, threshold, ...auto } = D; list[i] = { ...auto, shown: a.shown, detected: true }; draw(); } }, "Reset to automatic: " + (a.name || fname(a.entity))) : null,
          d.detected.some((x) => x.entity === a.entity) ? null : el("button", { type: "button", style: RESET_STYLE, onclick: () => { list.splice(i, 1); open = -1; draw(); } }, "Remove")].filter(Boolean))]);
    }
    function draw() {
      if (entity) { box.replaceChildren(settings(open)); return; }
      validate();
      box.replaceChildren(
        !d.detect ? el("div", { class: "hd-sub" }, "Appliance detection is off (Settings > General).") : list.length ? el("div", { class: "hd-sub" }, "Tap to show or hide.") : "",
        el("div", { class: "hd-chips" }, list.length ? list.map((a, i) => el("span", { class: "hd-chip" + (a.shown ? " on" : "") }, [
          el("button", { title: a.shown ? "Shown: tap to hide" : "Hidden: tap to show", "aria-pressed": a.shown ? "true" : "false", onclick: () => { a.shown = !a.shown; back = false; draw(); } }, [el("ha-icon", { icon: a.shown ? (a.icon || (a.type ? tOf(a.type).icon || ((hass().states[a.entity] || {}).attributes || {}).icon : det(a.entity).icon) || "mdi:power-plug") : "mdi:eye-off-outline" }), a.name || fname(a.entity), a.shown ? el("ha-icon", { icon: "mdi:check", class: "hd-tick" }) : null]),
          el("button", { title: "Settings of this appliance", "aria-label": "Settings", onclick: () => { open = open === i ? -1 : i; draw(); } }, el("ha-icon", { icon: "mdi:cog-outline" }))])) : [el("span", { class: "hd-sub" }, "None found in this room.")]),
        ...(open >= 0 && list[open] ? [settings(open)] : []), warning, addF,
        (d.customised && !back) || JSON.stringify(list) !== start ? el("button", { type: "button", style: RESET_STYLE, onclick: () => { list = d.detected.map((a) => ({ ...a, shown: true, detected: true })); back = d.customised; open = -1; draw(); } }, "Reset to automatic") : "");
    }
    draw();
    return { node: entity ? box : el("details", list.some((a) => a.shown) ? { open: "" } : {}, [el("summary", {}, "Appliances" + (list.filter((a) => a.shown).length ? " (" + list.filter((a) => a.shown).length + ")" : "")), box]),
      state: () => JSON.stringify([list, back]), start: JSON.stringify([JSON.parse(start), false]),
      valid: () => {
        if (validate()) return true;
        box.closest("details").open = true; warning.scrollIntoView({ block: "nearest" }); return false;
      },
      call: () => back ? { type: "yadash/edit/appliances/set", area_id: area, ...revision, reset: true } : { type: "yadash/edit/appliances/set", area_id: area, ...revision,
        items: list.map(({ customCard, ...item }) => item),
        ...(admin ? { cards: Object.fromEntries(list.filter(a => a.card === "custom" && a.customCard).map(a => [a.entity, a.customCard])) } : {}) } };
  }

  // Room settings open at once: the entity pickers come without their long option lists (lazy) and get them right after (the main form) or when
  // their section is opened (Tile, More settings). An older integration knows no `lazy` / `options`: the full reply, as before.
  const roomGetFull = (area) => hass().callWS({ type: "yadash/edit/room/get", area_id: area, lazy: true }).catch((e) => { if (e && e.code === "invalid_format") return hass().callWS({ type: "yadash/edit/room/get", area_id: area }); throw e; });
  function lazyOptions(area, d, name, f, holder) {   // fill the trimmed pickers of form `name` (d.lazy[name]) from room/get options, once
    if (!f || !((d.lazy || {})[name] || []).length || f.__filled) return;
    f.__filled = true;
    const wait = holder ? el("div", { class: "hd-sub" }, "Loading the lists…") : null; if (wait) holder.append(wait);
    hass().callWS({ type: "yadash/edit/room/get", area_id: area, options: name }).then((r) => {
      const o = (r && r.options) || {};
      const fill = (sc) => sc.map((s) => (o[s.name] ? { ...s, selector: { ...s.selector, select: { ...s.selector.select, options: o[s.name] } } } : s));
      f.schema = fill(f.schema); for (const p of f.__parts || []) p.schema = fill(p.schema);   // the parts shown elsewhere (part())
    }).catch((e) => { f.__filled = false; console.warn("YADASH edit: room lists", e); }).finally(() => wait && wait.remove());
  }
  async function roomDialog(area) {
    const appP = appliancesBox(area), carP = hass().callWS({ type: "yadash/edit/carousel/get", area_id: area }).catch(() => null);   // in parallel with the room
    const d = await roomGetFull(area);
    if (d.tile) d.tile = { ...d.tile, schema: d.tile.schema.filter((x) => x.name !== "appliances"), data: Object.fromEntries(Object.entries(d.tile.data).filter(([k]) => k !== "appliances")) };   // the appliances are their own section below
    const fRoom = await form("room", d.room), fDet = await form("room_details", d.details), fTile = d.tile ? await form("room_tile", d.tile) : null;
    let app = null; const appSlot = el("div", {});   // the appliances and the media players fill in when their replies come: the form shows from the room reply
    const fLay = d.layout ? await form("room_layout", d.layout) : null;
    const state = () => JSON.stringify([fRoom.data, fDet.data, fTile && fTile.data, fLay && fLay.data]);   // the appliances compare themselves (app.state / app.start)
    const start = state();
    const ROOM_STATUS = ["temperature", "humidity"];   // shown under Tile settings > Status, saved with the room form as before
    const rStatus = part(fRoom, ROOM_STATUS); fRoom.schema = fRoom.schema.filter((x) => !ROOM_STATUS.includes(x.name));
    for (const ev of ["pointerdown", "focusin"]) rStatus.addEventListener(ev, () => lazyOptions(area, d, "room", fRoom, null), { once: true });
    const tBadge = fTile ? part(fTile, ["motion", "alert_exclude"]) : null;
    const tStatus = fTile ? part(fTile, fTile.schema.map((x) => x.name).filter((k) => !tBadge.schema.some((x) => x.name === k))) : null;   // every other tile field
    const subHead = (t, hint) => [el("div", { style: "font-weight:500;margin:12px 0 2px" }, t), ...(hint ? [el("div", { class: "hd-sub", style: "margin:0 0 6px" }, hint)] : [])];
    const tileSec = (() => {
      const x = el("details", {}, [el("summary", {}, "Tile settings"),
        ...(tBadge ? [tBadge, autoRow(tBadge)] : []),
        ...subHead("Room status"), rStatus, autoRow(rStatus), ...(tStatus ? [Object.assign(tStatus, { style: "display:block;margin-top:24px" }), autoRow(tStatus)] : [])]);   // two forms: the gap between them as inside one
      x.addEventListener("toggle", () => { if (!x.open) return; if (fTile) lazyOptions(area, d, "tile", fTile, x); lazyOptions(area, d, "room", fRoom, null); });
      return x;
    })();
    const mediaSlot = el("div", {});
    const mediaBox = (car) => car ? el("div", { class: "hd-cards" }, [el("div", { style: "display:flex;align-items:center;gap:8px;margin-bottom:4px" }, [el("span", { style: "font-weight:500;flex:1" }, "Media players"),
        el("button", { class: "hd-btn", onclick: () => run(() => carouselDialog(area)) }, "Edit")]),
      car.players.length ? el("div", { class: "hd-chips" }, car.players.map((p) => el("span", { class: "hd-chip on", style: "opacity:1;border-style:solid" }, [el("button", { onclick: () => run(() => carouselDialog(area)) }, [el("ha-icon", { icon: "mdi:speaker" }), p.name || p.entity])]))) : el("div", { class: "hd-sub" }, "None")]) : null;
    carP.then((car) => { const m = mediaBox(car); if (m) mediaSlot.replaceWith(m); else mediaSlot.remove(); });
    appP.then((a) => { app = a; if (a) appSlot.replaceWith(a.node); else appSlot.remove(); }, () => appSlot.remove());   // every room, also with 0 or 1 player: the same list as its carousel dialog
    const hidSlot = el("div", {});   // right under "Devices shown": what is hidden in this room (one entity of a shown device, a device, a pop-up part), each with a show button; only when something is hidden
    const dIx = fRoom.schema.findIndex((x) => x.name === "devices");
    const fRest = dIx >= 0 && dIx < fRoom.schema.length - 1 ? part(fRoom, fRoom.schema.slice(dIx + 1).map((x) => x.name)) : el("div", {});
    if (dIx >= 0) fRoom.schema = fRoom.schema.slice(0, dIx + 1);
    if (fRest.localName === "ha-form") fRest.style.cssText = "display:block;margin-top:24px";   // ha-form's own 24px gap stops at its last field: the same gap after "Devices shown" (with or without the hidden list)
    hass().callWS({ type: "yadash/edit/hidden_get" }).then((res) => {
      const its = (res.items || []).filter((it) => it.call && it.call.area_id === area && it.kind !== "room"); if (!its.length) { hidSlot.remove(); return; }
      const KIND = { device: "device", card: "card", part: "pop-up part" };
      const box = el("div", { class: "hd-chips" });
      for (const it of its) {
        const b = el("button", { title: "Show again", style: "background:none;border:0;color:inherit;cursor:pointer;padding:4px;display:flex", onclick: async () => {
          b.disabled = true;
          try { await watchUpdates(); const upd = nextUpdate(); const rp = hass().callWS(it.call); rp.catch(() => {}); undoToast(rp.then((r) => r && r.undo, () => null), "Shown."); await rp; chip.remove(); if (!box.children.length) hidSlot.remove(); refreshSoon(upd); S.roomCards = {}; S.pops = {}; loadRoomCards().catch(() => {}); }
          catch (e) { b.disabled = false; fail("Could not save.", e); } } }, [el("ha-icon", { icon: "mdi:eye" })]);
        const chip = el("span", { class: "hd-chip", style: "opacity:1;border-style:solid" }, [it.name + " (" + (KIND[it.kind] || it.kind) + ")", b]); box.append(chip);
      }
      hidSlot.append(el("div", { style: "font-weight:500;margin:28px 0 6px" }, "Devices hidden in this room"), box);
    }, () => hidSlot.remove());
    const panel = modal(d.name, openRoom() ? "" : "To change single cards, choose Open room and tap a card.",
      el("div", {}, [fRoom, hidSlot, fRest, autoRow(fRoom), mediaSlot, tileSec, appSlot, fLay ? el("details", {}, [el("summary", {}, "Pop-up layout"), fLay]) : null, (fDet.schema || []).length && (() => { const x = el("details", {}, [el("summary", {}, "More settings for this room"), fDet]); x.addEventListener("toggle", () => x.open && lazyOptions(area, d, "details", fDet, x)); return x; })()].filter(Boolean)),
      [d.customised ? el("button", { class: "hd-btn warn", onclick: async () => {
          const count = d.cards.length + (d.appliance_card_count || 0);
          const r = await confirmDialog("Reset " + d.name + "?", "This room goes back to automatic: devices, names, tile and layout. Custom cards are kept.", null, count ? "Also remove the " + count + " custom card" + (count === 1 ? "" : "s") : null);
          if (r) save({ type: "yadash/edit/room/set", area_id: area, reset: true, remove_cards: r.check }, panel); } }, "Reset this room") : null,
       el("span", { class: "hd-grow" }),
       openRoom() ? null : el("button", { class: "hd-btn", title: "Open the pop-up of this room to edit its cards", onclick: () => { closeDialog(true); location.replace("#" + slugOf(area)); history.replaceState(null, ""); } }, "Open room"),   // replaces the dialog's history entry
       el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
       el("button", { class: "hd-btn primary", onclick: () => {
         if (state() === start && !(app && app.state() !== app.start)) return closeDialog();
         const call = { type: "yadash/edit/room/set", area_id: area };
         const before = JSON.parse(start), after = JSON.parse(state());
         const base = {};
         ["room", "details", "tile", "layout"].forEach((section, i) => {
           if (JSON.stringify(before[i]) === JSON.stringify(after[i])) return;
           if (!d.room_patch) { call[section] = after[i]; return; }
           const keys = new Set([...Object.keys(before[i]), ...Object.keys(after[i])]);
           const changed = [...keys].filter(k => JSON.stringify(before[i][k] ?? null) !== JSON.stringify(after[i][k] ?? null));
           if (!changed.length) return;
           base[section] = Object.fromEntries(changed.map(k => [k, before[i][k] ?? null]));
           call[section] = Object.fromEntries(changed.map(k => [k, after[i][k] ?? null]));
         });
         if (Object.keys(base).length) call.room_base = base;
         const appCall = app && app.state() !== app.start ? app.call() : null;
         if (appCall && !app.valid()) return;
         if (appCall && Object.keys(call).length === 2) return save(appCall, panel);   // only the appliances changed (Undo comes with it)
         if (appCall) return save(call, panel, appCall);
         if (Object.keys(call).length > 2) save(call, panel); else closeDialog();
       } }, "Save")]);
    for (const f_ of [fRoom, fRest]) for (const ev of ["pointerdown", "focusin"]) f_.addEventListener(ev, () => lazyOptions(area, d, "room", fRoom, null), { once: true });   // fRest: its pickers (Extra entities, Belongs to ...) are fRoom's too; the main form's long lists (entities from other areas, ~260 KB) only once it is touched: the dialog opens from the small reply
  }

  const DOMAIN_KIND = { light: "Light", switch: "Switch", fan: "Fan", cover: "Cover", climate: "Climate", media_player: "Media player", vacuum: "Vacuum", lock: "Lock", camera: "Camera", sensor: "Sensor", binary_sensor: "Sensor", scene: "Scene", script: "Script", button: "Button", humidifier: "Humidifier", valve: "Valve", select: "Selector", number: "Number", input_boolean: "Switch" };
  const kindSub = (entity) => (DOMAIN_KIND[String(entity || "").split(".")[0]] || "Device") + " in this room";   // the dialog's first line: a plain sentence, never the entity id
  async function graphDialog(t) {   // a sensor graph of a room pop-up: which of its sensors stay in a graph
    const ds = await Promise.all(t.series.map((e) => hass().callWS({ type: "yadash/edit/card/get", area_id: t.area, entity_id: e })));
    const f = document.createElement("ha-form");
    f.hass = hass(); f.schema = t.series.map((e) => ({ name: e, selector: { boolean: {} } }));
    f.data = Object.fromEntries(t.series.map((e) => [e, true]));
    f.computeLabel = (x) => ds[t.series.indexOf(x.name)].name;
    f.computeHelper = (x) => x.name === t.series[0] ? "Off: the sensor is shown as a normal card again." : "";
    f.addEventListener("value-changed", (e) => { f.data = e.detail.value; });
    const panel = modal("Graph", "Sensors shown in this graph", f, [
      el("span", { class: "hd-grow" }),
      el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: async () => {
        const calls = t.series.filter((e) => !f.data[e]).map((e) => ({ type: "yadash/edit/card/set", area_id: t.area, entity_id: e, data: { graph: false } }));
        if (!calls.length) return closeDialog();
        const last = calls.pop();
        try { for (const c of calls) await hass().callWS(c); } catch (e) { return fail("Could not save.", e); }
        save(last, panel); } }, "Save")]);
  }

  async function entityDialog(t) {   // a card of a room pop-up: show / hide + the settings of this one device (same room options as the room dialog)
    const [d, app] = await Promise.all([
      hass().callWS({ type: "yadash/edit/card/get", area_id: t.area, entity_id: t.entity }),
      /^(binary_sensor|sensor)\./.test(t.entity) ? appliancesBox(t.area, t.entity) : null,
    ]);
    const mine = (o) => o.type === "yadash/edit/card/set" && o.area_id === t.area && o.entity_id === t.entity && o.data && !("shown" in o) && !o.place;   // a Save of these settings that waits for Done
    const pend = Object.assign({}, ...dr().filter(mine).map((o) => o.data));
    const tg = (d.toggles || []).map((x) => (x.name in pend ? { ...x, saved: x.on, on: !!pend[x.name] } : x));   // the dialog shows what waits for Done; saved: the stored value
    const f = document.createElement("ha-form");
    const ACT = () => ({ select: { mode: "dropdown", options: [{ value: "", label: "Automatic" }, { value: "toggle", label: "Toggle" }, { value: "more-info", label: "Show more info" }, { value: "none", label: "Nothing" }] } });   // tap / press and hold of this card
    const A0 = { tap: (d.actions || {}).tap || "", hold: (d.actions || {}).hold || "" };
    f.hass = hass(); f.schema = [{ name: "shown", selector: { boolean: {} } }, ownerField(), ...tg.map((x) => ({ name: x.name, selector: { boolean: {} } })), { name: "act_tap", selector: ACT() }, { name: "act_hold", selector: ACT() }];
    f.data = { shown: d.shown, owners: d.owners || [], ...Object.fromEntries(tg.map((x) => [x.name, x.on])), act_tap: A0.tap, act_hold: A0.hold };
    f.computeLabel = (x) => x.name === "owners" ? "Belongs to" : x.name === "act_tap" ? "Tap" : x.name === "act_hold" ? "Press and hold" : x.name === "shown" ? "Show on the dashboard" : (tg.find((y) => y.name === x.name) || {}).label || x.name;
    f.computeHelper = (x) => x.name === "owners" ? ownerHelp : x.name === "act_tap" ? "What a tap on this card does." : x.name === "act_hold" ? "What a press and hold on this card does." : x.name === "shown" ? "Off: this card is left out of the room. The device keeps working." : (tg.find((y) => y.name === x.name) || {}).helper || "";
    f.addEventListener("value-changed", (e) => { f.data = e.detail.value; });
    const call = () => { const c = { type: "yadash/edit/card/set", area_id: t.area, entity_id: t.entity };
      if (JSON.stringify(f.data.owners || []) !== JSON.stringify(d.owners || [])) c.owners = f.data.owners || [];
      if (!!f.data.shown !== d.shown) c.shown = !!f.data.shown;
      const ch = Object.fromEntries(tg.filter((x) => !!f.data[x.name] !== x.on).map((x) => [x.name, !!f.data[x.name]])); if (Object.keys(ch).length) c.data = ch;
      if ((f.data.act_tap || "") !== A0.tap || (f.data.act_hold || "") !== A0.hold) c.actions = { tap: f.data.act_tap || "", hold: f.data.act_hold || "" };   // saved at once (with any switches changed together)
      return Object.keys(c).length > 3 ? c : null; };
    const panel = modal(d.name, kindSub(t.entity), app ? el("div", {}, [f, app.node]) : f, [
      d.shown !== d.default_shown ? el("button", { class: "hd-btn warn", onclick: () => save({ type: "yadash/edit/card/set", area_id: t.area, entity_id: t.entity, shown: d.default_shown }, panel) }, "Reset to automatic") : null,
      el("span", { class: "hd-grow" }),
      el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => {
        const c = call();
        if (app && app.state() !== app.start) return c ? save(c, panel, app.call()) : save(app.call(), panel);
        if (c && c.shown === undefined && !c.actions && !c.owners) {   // only its settings: they join the draft (one change per device), measured against the stored values
          const all = Object.fromEntries(tg.filter((x) => "saved" in x || !!f.data[x.name] !== x.on).map((x) => [x.name, !!f.data[x.name]])), ch = Object.fromEntries(Object.entries(all).filter(([k, v]) => { const x = tg.find((y) => y.name === k); return v !== ("saved" in x ? x.saved : x.on); }));
          const L = dr(); for (let i = L.length - 1; i >= 0; i--) if (mine(L[i])) L.splice(i, 1);
          if (Object.keys(ch).length) save({ type: "yadash/edit/card/set", area_id: t.area, entity_id: t.entity, data: ch, __draft: true }, panel); else { closeDialog(); draw(); } return; }
        c ? save(c, panel) : closeDialog(); } }, "Save")]);   // only its settings (e.g. the power graph behind a switch): they join the draft, Done saves them, Cancel drops them
  }

  const slugOf = (area) => Object.keys(S.info.rooms).find((k) => S.info.rooms[k].area_id === area) || "";
  const cardName = (c) => { const t = String(c.type || "").replace(/^custom:/, ""); const b = BUILTIN.find((x) => x[0] === t); const w = (window.customCards || []).find((x) => x.type === t);
    return (c.title || c.name || (b && b[1]) || (w && w.name) || t) + (c.entity ? " · " + c.entity : ""); };
  const tagOf = (type) => type.startsWith("custom:") ? type.slice(7) : "hui-" + type + "-card";

  async function editorFor(type) {   // the card's own visual editor (null when the card has none)
    const helpers = await window.loadCardHelpers();
    helpers.createCardElement({ type });   // makes the frontend load the card's code
    const tag = tagOf(type);
    await Promise.race([customElements.whenDefined(tag), new Promise((r) => setTimeout(r, 4000))]);
    const cls = customElements.get(tag);
    return { cls, helpers };
  }

  async function cardDialog(area, roomName, index, list) {   // add (index null) or edit / move / remove an added card
    if (index == null) {   // the picker opens at once; the room's cards load meanwhile (they are only needed when the card is saved)
      const p = list ? Promise.resolve(list) : roomCardsOf(area);
      p.catch(() => {}); return pickType(area, roomName, p);
    }
    const cards = list || await roomCardsOf(area);
    return editCard(area, roomName, cards, index, cards[index]);
  }
  const roomCardsOf = (area) => { const q = dr().slice().reverse().find((o) => (area === "home" ? o.type === "yadash/edit/home_cards/set" : o.type === "yadash/edit/room_cards/set" && o.area_id === area) && Array.isArray(o.cards)); return q ? Promise.resolve(q.cards.slice()) : roomCardsSaved(area); };   // a card list in the draft (an Add not yet saved by Done) wins: a second Add or Add group built on the saved list dropped the first card (owner 2026-12-16)
  const roomCardsSaved = (area) => area === "home" ?info(true).then((i) => (i && i.home_cards) || []) : roomGetLite(area).then((r) => r.cards || []);   // "home": the Home column
  const cardsCall = (area, cards) => area === "home" ? { type: "yadash/edit/home_cards/set", cards } : { type: "yadash/edit/room_cards/set", area_id: area, cards };

  function headingDialog(area, key, cur) {   // a tap on a heading of a room pop-up: its name in this room (empty = the standard name)
    const name = el("input", { class: "hd-search", value: cur || "", placeholder: "Heading", maxlength: 60 });
    const ok = () => save({ type: "yadash/edit/part_name", area_id: area, key, name: name.value.trim() }, panel);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
    const panel = modal("Heading", "", el("div", {}, [name]),
      [el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"), el("button", { class: "hd-btn primary", onclick: ok }, "Save")]);
    setTimeout(() => { name.focus(); name.select(); }, 50);
  }

  async function groupDialog(area) {   // Add group: a heading that starts a group of its own in the room pop-up (cards added after it belong to it)
    const cards = await roomCardsOf(area);
    const name = el("input", { class: "hd-search", placeholder: "Group name", maxlength: 60 });
    const ok = () => { const n = name.value.trim(); if (!n) { name.focus(); return; } save(cardsCall(area, [...cards, { type: "heading", heading: n, heading_style: "title" }]), panel); };
    name.addEventListener("keydown", (e) => { if (e.key === "Enter") ok(); });
    const hid = el("div", { class: "hd-cards" });   // Home: the hidden room groups, each with a button to bring it back (the same save and Undo as the switch in Settings)
    if (area === "home") (async () => {
      let all; try { all = applyDraftHides((await hass().callWS({ type: "yadash/edit/groups_get" })).groups || []); } catch (e) { return; }
      const gs = all.filter((g) => g.hidden && g.rule);   // a hidden room (the x on a room tile) is listed too: before, only Settings showed it
      const rs = all.flatMap((g) => (g.rooms || []).filter((r) => !r.shown).map((r) => ({ ...r, grp: g.name })));
      hid.append(el("div", { class: "hd-sub", style: "margin:12px 0 4px;font-weight:500" }, "Hidden groups and rooms"));
      if (!gs.length && !rs.length) { hid.append(el("div", { class: "hd-sub" }, "None. Hide a group or a room with the x on it.")); return; }
      const item = (label, call, grp, nm) => {
        const btn = el("button", { class: "hd-btn", onclick: async () => {
          btn.disabled = true;
          const gone = () => { row.remove(); if (!hid.querySelector(".row")) hid.replaceChildren(); };
          if (cancelDraftHide(call)) { gone(); return; }   // hidden in this draft only: just drop the queued hide
          const undoView = grp ? showSoon(grp, nm) : () => {};
          try { await watchUpdates(); const upd = nextUpdate(); const rp = hass().callWS({ ...call, hidden: false }); rp.catch(() => {}); gone(); undoToast(rp.then((r) => r && r.undo, () => null), "Shown."); await rp; refreshSoon(upd).then(() => undoView()); S.roomCards = {}; S.pops = {}; loadRoomCards().catch(() => {}); }
          catch (e) { undoView(); btn.disabled = false; fail("Could not save.", e); }
        } }, "Show");
        const row = el("div", { class: "row" }, [el("span", { class: "hd-grow" }, label), btn]); hid.append(row);
      };
      for (const g of gs) item(g.name, { type: "yadash/edit/group_hide", name: g.name });
      for (const r of rs) item(r.name + " (" + r.grp + ")", { type: "yadash/edit/room_hide", area_id: r.area_id }, r.grp, r.name);
    })();
    const rg = area === "home" ? el("div", { style: "margin-top:12px" }, [el("button", { class: "hd-btn", title: "Add, change or reset the room groups", onclick: () => run(() => formDialog("floors")) }, [el("ha-icon", { icon: "mdi:floor-plan" }), "Room groups…"])]) : null;   // what the removed Rooms button opened
    const panel = modal(area === "home" ? "Sections" : "Add a section", area === "home" ? "A heading that starts a new section. Add cards under it with Add card. Hold the heading to move the section." : "A heading that starts a new section. Add a card with Add card, then drag it into the section. Hold the heading to move the section.", el("div", {}, [name, hid, rg]),
      [el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, area === "home" ? "Close" : "Cancel"), el("button", { class: "hd-btn primary", onclick: ok }, "Add section")]);
    setTimeout(() => name.focus(), 50);
  }

  const HA_INTERNAL = new Set(["section", "empty-state", "error", "starting", "recovery-mode", "entity-button"]);   // HA's own parts and old names: never offered
  function haCardTypes() {   // the card types this HA version can build, read from its own lazy card map (no labels there): [] when it cannot be found, then the fixed list alone is used
    if (window.__yadashHaTypes) return window.__yadashHaTypes;
    return (window.__yadashHaTypes = (async () => {
      const urls = [...new Set([...performance.getEntriesByType("resource").map((x) => x.name), ...[...document.scripts].map((x) => x.src)].filter((u) => /\/frontend_(latest|es5)\/[^?#]*\.js(\?|#|$)/.test(u || "")))];
      for (const u of urls) {
        let t; try { t = await (await fetch(u, { cache: "force-cache" })).text(); } catch (e) { continue; }
        const i = t.indexOf('"alarm-panel":()=>'); if (i < 0) continue;
        const a = t.lastIndexOf("{", i), b = t.indexOf("}", i); if (a < 0 || b < 0 || b - a > 20000) continue;   // the map: keys and arrow functions, no braces inside
        const keys = [...t.slice(a, b).matchAll(/(?:"([a-z][a-z0-9-]*)"|\b([a-z][a-z0-9]*)):\(\)=>/g)].map((m) => m[1] || m[2]);
        const eager = (t.slice(Math.max(0, a - 3000), a).match(/new Set\(\[([^\]]*"entities"[^\]]*)\]\)/) || [])[1];   // the cards HA loads at once (tile, entities, ...)
        const all = [...new Set([...keys, ...(eager ? [...eager.matchAll(/"([a-z][a-z0-9-]*)"/g)].map((m) => m[1]) : [])])];
        if (!["markdown", "gauge", "conditional", "calendar"].every((k) => all.includes(k))) continue;   // not the card map: keep looking
        return all.filter((k) => !HA_INTERNAL.has(k));
      }
      return [];
    })().catch(() => []));
  }
  function pickType(area, roomName, cards, target) {
    const POP = ["custom:yadash-entity", "tile", "entities", "button", "markdown", "glance", "heading", "picture-entity", "gauge"];   // the simple, common ones first
    const words = (t) => String(t).replace(/^custom:/, "").replace(/[-_]+/g, " ").replace(/\bcard\b/i, "").trim().replace(/^./, (c) => c.toUpperCase()) || String(t);
    const listed = new Set((window.customCards || []).map((c) => "custom:" + c.type)), ok = (b) => !/^custom:/.test(b[0]) || (!listed.has(b[0]) && !!customElements.get(b[0].slice(7)));   // a YADASH card of our own list: only when it is loaded here and not listed by itself already
    const pop = POP.map((t) => t === "custom:yadash-entity" ? [t, "Entity (default card)"] : BUILTIN.find((b) => b[0] === t)).filter(Boolean), rest = BUILTIN.filter((b) => !POP.includes(b[0]) && ok(b)).sort((a, b) => a[1].localeCompare(b[1]));
    const cust = (window.customCards || []).map((c) => ["custom:" + c.type, c.name && !/^custom:/.test(c.name) ? c.name : words(c.type)]).sort((a, b) => a[1].localeCompare(b[1]));
    const all = [...pop, ...rest, ...cust];
    const grid = el("div", { class: "hd-types" });
    haCardTypes().then((ts) => {   // cards of this HA version that the fixed list does not know yet: added under More with a label from their name
      const known = new Set(BUILTIN.map((b) => b[0])), more = ts.filter((k) => !known.has(k)).map((k) => [k, words(k)]);
      if (!more.length) return; rest.push(...more); rest.sort((a, b) => a[1].localeCompare(b[1])); all.push(...more); if (grid.isConnected) fill(search.value || "");
    }).catch(() => {});
    const cover = () => { const e = Object.keys(hass().states).find((k) => k.startsWith("cover.")); return { type: "tile", ...(e ? { entity: e } : {}), features: [{ type: "cover-open-close" }, { type: "cover-position" }], features_position: "inline" }; };   // HA has no cover card of its own: a tile with the cover controls
    const choose = (type, config = null) => {
      addMark("picker click", true);
      run(async () => editCard(area, roomName, await cards, null, config, type, null, target));
    };
    const btn = ([t, n]) => el("button", { class: "hd-btn", "data-type": t, onclick: () => t === "tile:cover" ? choose("tile", cover()) : choose(t) }, n);
    const head = (txt) => el("div", { class: "hd-sub", style: "grid-column:1/-1;margin:6px 0 0;font-weight:500" }, txt);
    const fill = (q) => {
      if (q) {
        const hits = all.filter(([t, n]) => (t + " " + n).toLowerCase().includes(q.toLowerCase())), ty = q.trim();
        const own = /^(custom:)?[a-z0-9][a-z0-9_-]*$/i.test(ty) && !all.some(([t]) => t === ty || t === "custom:" + ty) ? [el("button", { class: "hd-btn", onclick: () => choose(!/^custom:/.test(ty) && customElements.get(ty) ? "custom:" + ty : ty) }, "Use card type: " + ty)] : [];
        grid.replaceChildren(...hits.map(btn), ...own); return;
      }
      grid.replaceChildren(head("Common"), ...pop.map(btn), head("More"), ...rest.map(btn), ...(cust.length ? [head("Custom cards"), ...cust.map(btn)] : []));
    };   // cards: an array or a promise of one
    const search = el("input", { class: "hd-search", placeholder: "Search cards, or type a card type", oninput: (e) => fill(e.target.value) });
    fill("");
    modal("Add a card to " + roomName, "Pick the kind of card. You set it up in the next step.", el("div", {}, [search, grid]),
      [el("button", { class: "hd-btn", onclick: () => closeDialog() }, "Cancel")]);
    if (target) S.dialog.roomDialog = target.parent;
    setTimeout(() => search.focus(), 50);
  }

  function stubMore(type, c, ents) {   // a first setup for cards that bring none (or an empty one): the fields they need, from this home
    const one = (d) => ents.find((e) => e.startsWith(d + ".")), st = hass().states;
    const price = () => ents.find((e) => e.startsWith("sensor.") && /\/\s*kwh/i.test(String((st[e].attributes || {}).unit_of_measurement || ""))) || ents.find((e) => /^sensor\..*(price|prijs|tariff)/.test(e));
    const F = {
      "toggle-group": () => (c.entities && c.entities.length ? {} : { entities: ents.filter((e) => e.startsWith("light.")).slice(0, 3) }),
      "custom:price-bars": () => (c.entity ? {} : { entity: price() || "" }),
      "custom:vacuum-rooms": () => (c.entity ? {} : { entity: one("vacuum") || "" }),
      "custom:weather-panel": () => (c.entity ? {} : { entity: one("weather") || "" }),
      "custom:weather-icon": () => (c.entity ? {} : { entity: one("weather") || "" }),
      "custom:weather-chart-card": () => (c.entity ? {} : { entity: one("weather") || "" }),
      "custom:tts-pill": () => (c.players && c.players.length ? {} : { players: [one("media_player")].filter(Boolean) }),
    };
    return F[type] ? F[type]() : {};
  }
  const popupCardConfig = (cfg) => cfg?.type === "conditional" ? cfg.card : cfg;
  const hasCardType = (cfg) => typeof cfg?.type === "string" && !!cfg.type.trim();
  function canEditPopup(cfg) {
    const c = popupCardConfig(cfg);
    return c?.type === "custom:popup-card" && !c.yadash_popup_ref &&
      (c.cards === undefined || (Array.isArray(c.cards) && c.cards.every(hasCardType)));
  }

  function popupEditor(config, onChange) {
    let c = popupCardConfig(config);
    const update = (patch) => {
      c = { ...c, ...patch };
      onChange(config.type === "conditional" ? { ...config, card: c } : c);
    };
    const form = document.createElement("ha-form");
    const labels = { name: "Name", hash: "Hash", height: "Height", show_header: "Show header", close_on_backdrop: "Close when tapping outside" };
    const defaults = { name: "", hash: "", height: "auto", show_header: false, close_on_backdrop: true };
    form.hass = hass();
    form.schema = [
      { name: "name", selector: { text: {} } },
      { name: "hash", required: true, selector: { text: {} } },
      { name: "height", selector: { select: { mode: "dropdown", options: [{ value: "auto", label: "Fit content" }, { value: "full", label: "Full height" }] } } },
      { name: "show_header", selector: { boolean: {} } },
      { name: "close_on_backdrop", selector: { boolean: {} } },
    ].filter(({ name }) => c[name] === undefined || (typeof c[name] === typeof defaults[name] &&
      (name !== "height" || ["auto", "full"].includes(c[name]))));
    let values = Object.fromEntries(form.schema.map(({ name }) => [name, c[name] ?? defaults[name]]));
    form.data = { ...values };
    form.computeLabel = ({ name }) => labels[name];
    form.computeHelper = ({ name }) => name === "hash" ? "Use this hash, with a #, as the Navigate action path. Update any links if you change it." : "";
    form.addEventListener("value-changed", (e) => {
      e.stopPropagation();
      const data = Object.fromEntries(form.schema.map(({ name }) => [name, e.detail.value[name] ?? defaults[name]]));
      const patch = Object.fromEntries(Object.entries(data).filter(([name, value]) => value !== values[name]));
      values = data;
      form.data = { ...data };
      if (Object.keys(patch).length) update(patch);
    });

    const rows = el("div", { class: "hd-cards" });
    const setCards = (cards) => { update({ cards }); drawCards(); };
    const target = (index = null) => ({ parent: S.dialog, popupChild: true, apply(card) {
      const cards = [...(c.cards || [])];
      if (index == null) cards.push(card); else cards[index] = card;
      setCards(cards);
    } });
    const drawCards = () => {
      const cards = c.cards || [];
      rows.replaceChildren(...cards.map((card) => {
        const index = () => Array.prototype.indexOf.call(rows.children, row);
        const row = el("div", { class: "row" }, [
          grip(), el("span", { class: "hd-grow", style: "overflow-wrap:anywhere;min-width:0" }, cardName(card)),
          el("button", { class: "hd-btn", onclick: () => run(() => editCard("", "pop-up", [], index(), card, null, null, target(index()))) }, "Edit"),
          el("button", { class: "hd-btn", onclick: armed("Tap again to remove", () => setCards(c.cards.filter((_, i) => i !== index()))) }, "Remove"),
        ]);
        return row;
      }));
      if (cards.length > 1) sortable(rows, (from, to) => {
        const reordered = [...c.cards];
        reordered.splice(to, 0, reordered.splice(from, 1)[0]);
        update({ cards: reordered });
      });
    };
    drawCards();
    const note = config.type === "conditional" ? el("div", { class: "hd-sub" }, "This pop-up has conditions. Edit them in the code editor.") : null;
    return el("div", {}, [note, form, el("div", { style: "font-weight:500;margin-top:12px" }, "Cards"), rows,
      el("button", { class: "hd-btn", style: "margin-top:8px", onclick: () => run(() => pickType("", "pop-up", [], target())) }, "Add card")]);
  }

  async function editCard(area, roomName, cards, index, config, type, replaces, target, definition) {   // replaces: the pop-up's hidden list when this card takes the place of a generated one
    type = type || config.type;
    const popupChild = target?.popupChild;
    const { cls, helpers } = definition ? { helpers: await window.loadCardHelpers() } :
      await editorFor(type).catch(async (e) => { if (!popupChild) throw e; return { helpers: await window.loadCardHelpers() }; });
    let cfg = popupChild && config ? structuredClone(config) : config;
    if (!cfg) {
      const ents = Object.keys(hass().states);
      try { cfg = cls && cls.getStubConfig ? await cls.getStubConfig(hass(), ents, ents) : {}; } catch (e) { cfg = {}; }
      cfg = { type, ...cfg, ...stubMore(type, cfg || {}, ents), type };
      if (target && !popupChild && (["tile", "entity", "button", "gauge", "custom:yadash-entity"].includes(type) || typeof cfg.entity === "string")) cfg.entity = target.entity;
    }
    const body = el("div", {});
    const preview = el("div", { class: "hd-preview" });
    const showPreview = () => {
      if (definition) return check(!!popupDefinition(cfg), "Enter a pop-up card with a hash.");
      if (popupChild) return check(hasCardType(cfg) && (cfg.type !== "tile" ||
        (typeof cfg.entity === "string" && !!cfg.entity.trim())), "Specify an entity for the Tile card.");
      try {
        const c = helpers.createCardElement(cfg); c.hass = hass(); preview.replaceChildren(c);
        if (cfg.type === "tile" && !cfg.entity?.trim()) return check(false, "Specify an entity.");
        if (c.localName === "hui-error-card") return check(false, "Fix the card configuration before saving.");
        check(true);
      } catch (e) { preview.replaceChildren(); check(false, e.message || "Invalid card configuration."); }
    };
    // the card's own visual editor and a YAML editor, with a switch between them (not every card offers all its settings in the UI)
    { const h = hass(); if (h && h.loadFragmentTranslation) await Promise.all(["lovelace", "config"].map((f) => h.loadFragmentTranslation(f).catch(() => {}))); }   // the editors' texts (conditions, options) live in these parts: HA loads them only in its own dashboard editor
    if (!customElements.get("ha-yaml-editor")) { try { helpers.createCardElement({ type: "button" }); await customElements.get("hui-button-card").getConfigElement(); } catch (e) { /* HA's editor parts stay unloaded: UI only */ } }
    let valid = true, yaml = false, syntaxOk = true, saveBtn = null;
    const slot = el("div", {}), err = el("div", { class: "hd-error" });
    const check = (ok, text) => { valid = ok; err.textContent = ok ? "" : text; if (saveBtn) saveBtn.disabled = !ok; };
    const hasUi = () => definition ? canEditPopup(cfg) : !!cls?.getConfigElement && (!popupChild || cfg.type === type);
    const change = (config) => { cfg = config; showPreview(); };
    const showUi = async () => {
      if (definition) {
        slot.replaceChildren(popupEditor(cfg, change));
        yaml = false;
        return;
      }
      const initial = cfg;
      const e1 = await cls.getConfigElement();
      if (cfg !== initial) return;   // the YAML changed while the visual editor loaded
      const lp = lovelacePanel(), lo = lp && (S.phReal || lp.lovelace); e1.lovelace = (lo && lo.config) || undefined;   // like HA's own card editor: hass + the dashboard CONFIG (the card picker of a stack / conditional needs it), then setConfig
      const input = popupChild ? structuredClone(cfg) : cfg;
      if (popupChild) delete input.grid_options;   // this layout belongs to the pop-up, and can have options unknown to HA
      e1.hass = hass(); e1.setConfig(input);   // throws on settings the visual editor cannot show
      e1.addEventListener("config-changed", (e) => {
        e.stopPropagation();
        if (e1.parentNode !== slot || !hasCardType(e.detail.config)) return;
        // Some card editors emit only their own fields. Keep omitted settings, including the pop-up grid.
        const next = popupChild ? { ...cfg, ...e.detail.config } : e.detail.config;
        if (popupChild) {
          if ("grid_options" in cfg) next.grid_options = cfg.grid_options;
          else delete next.grid_options;
        }
        change(next);
      });
      yaml = false; slot.replaceChildren(e1);
      setTimeout(() => { if (e1.isConnected) e1.hass = hass(); }, 0);   // editors that localize labels in their first render get hass again once connected
    };
    const showYaml = () => {
      const y = document.createElement("ha-yaml-editor"); y.hass = hass(); y.defaultValue = cfg;
      y.addEventListener("value-changed", (e) => {
        e.stopPropagation(); const v = e.detail.value;
        syntaxOk = e.detail.isValid && hasCardType(v);
        if (!syntaxOk) return check(false, "Not valid YAML for a card (it needs a type).");
        change(v);
        if (swap) swap.hidden = !hasUi();
      });
      yaml = true; slot.replaceChildren(y);
    };
    const hasYaml = !!customElements.get("ha-yaml-editor");
    const swap = hasYaml && (definition || hasUi()) ? el("button", { class: "hd-btn link", onclick: async () => {
      if (!syntaxOk) return;
      try { if (yaml) await showUi(); else showYaml(); } catch (e) { err.textContent = "The visual editor cannot show these settings."; }
      swap.textContent = yaml ? "Show visual editor" : "Show code editor";
    } }, "Show code editor") : null;
    if (hasUi()) { try { await showUi(); } catch (e) { if (hasYaml) showYaml(); } }
    else if (hasYaml) showYaml();
    else slot.append(el("div", { class: "hd-error" }, "This card has no visual editor, so it cannot be set up here."));
    if (swap) { swap.hidden = !hasUi(); swap.textContent = yaml ? "Show visual editor" : "Show code editor"; }
    const owners = document.createElement("ha-form");
    owners.hass = hass(); owners.schema = [ownerField()]; owners.data = { owners: cfg.yadash_owners || [] };
    owners.computeLabel = () => "Belongs to"; owners.computeHelper = () => ownerHelp;
    owners.addEventListener("value-changed", (e) => { owners.data = e.detail.value; });
    body.append(slot, err);
    if (!definition && !popupChild) body.append(owners);
    // Automatic height (owner 2026-12-11: a camera card with a fixed height lost its bottom row on a wider tablet, and only Delete on the resize handle gave the automatic height back, with the width reset too).
    // On = no fixed height (the card is as tall as its content, on every screen width). A drag on the resize handle sets a fixed height and turns this off. One-line tiles and buttons have no height to set.
    const canH = !definition && !popupChild && !/^(tile|button|heading|entity|custom:mushroom-(template|entity|chips|title)-card|custom:yadash-chips-card|custom:bubble-card|custom:yadash-entity|custom:yadash-room-tile)$/.test(type || "");
    let autoH = typeof ((cfg.grid_options || {}).rows) !== "number";
    const sized = (c) => { if (!canH) return c; const g = { ...(c.grid_options || {}) }; if (autoH) delete g.rows; else if (typeof g.rows !== "number") g.rows = 4; const o = { ...c }; if (Object.keys(g).length) o.grid_options = g; else delete o.grid_options; return o; };
    if (canH) { const ah = el("input", { type: "checkbox" }); ah.checked = autoH; ah.addEventListener("change", () => { autoH = ah.checked; });
      body.append(el("div", { style: "margin:8px 0" }, [el("label", { style: "display:flex;gap:8px;align-items:center" }, [ah, "Automatic height"]), el("div", { class: "hd-sub", style: "margin:2px 0 0 26px" }, "The card is as tall as its content on every screen. Off: a fixed height, which you set by dragging the corner of the card.")])); }
    if (!definition && !popupChild) body.append(preview);
    showPreview();
    const saveDefinition = (card) => {
      const call = { type: "yadash/edit/custom_popups/set", before: cards };
      if (index != null) call.index = index;
      if (card) call.card = card;
      return save(call, panel).then((ok) => { if (ok) definition.refresh(); });
    };
    const put = (list, quick, draft) => { const undo = quick && !replaces ? quick() : null; if (draft) requestAnimationFrame(() => addMark("first paint after Add")); if (draft) addMark(undo ? "card shown (placeholder)" : "no placeholder (no grid found)"); if (draft && !undo && S.edit) { const tn = el("div", { class: "hd-toast" }, area === "home" && popupDefinition(cfg) ? "Pop-up saved in Settings when you press Done." : index == null && !replaces ? "Card added. It shows when you press Done." : "Card saved. It shows when you press Done."); document.body.append(tn); setTimeout(() => tn.remove(), 3500); } const call = replaces ? { type: "yadash/edit/popup/set", hash: area, added: list, hidden: replaces } : area.startsWith("#") ? { type: "yadash/edit/popup/set", hash: area, added: list } : cardsCall(area, list); if (draft) call.__draft = true; return save(call, panel, null, !!(undo && S.ph) || !!call.__draft).then((ok) => { if (!ok && undo) undo(); }); };   // quick: the optimistic placeholder change (undone when the save fails); replaces: the card takes the place of a generated one (both drafted like an add)
    const buttons = [];
    if (index != null && !popupChild) {
      const confirmRemove = definition?.removeAll ? "Tap again to remove all copies of this hash" : "Tap again to remove";
      buttons.push(el("button", { class: "hd-btn warn", onclick: armed(confirmRemove, () => definition ? saveDefinition() : put(cards.filter((_, i) => i !== index), () => phRemoved(area, index))) }, "Remove"));
    }
    buttons.push(swap, el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: () => closeDialog() }, "Cancel"));   // the YAML switch stays in view in the footer, however long the editor is
    if (hasUi() || hasYaml) buttons.push(saveBtn = el("button", { class: "hd-btn primary", onclick: () => {
      if (!valid) return;
      if (definition) return saveDefinition(cfg);
      if (popupChild) { target.apply(cfg); closeDialog(); return; }
      const out = { ...sized(cfg) }, l = cards.slice();
      if (owners.data.owners?.length) out.yadash_owners = owners.data.owners; else delete out.yadash_owners;
      if (target) { target.apply(out); closeDialog(); return; }
      const g0 = index == null && area !== "home" && !area.startsWith("#") ? l.findIndex((c) => c && c.type === "heading") : -1;   // a room pop-up: a new card goes before the first group of your own, not into the last group (owner 2026-12-16); drag it into a group
      if (index == null) { if (g0 >= 0) l.splice(g0, 0, out); else l.push(out); } else l[index] = out;
      addMark("Add click", true); const added = out;   // an add and a changed card are drafted: no real card until Done, nothing to look for (phPend walks the whole page every 250 ms)
      put(l, index == null ? () => phAdded(area, added) : null, true);
    } }, target && !popupChild ? "Use card" : index == null && !replaces ? "Add" : "Save"));
    if (saveBtn) saveBtn.disabled = !valid;
    const title = definition ? (index == null ? "New pop-up" : "Edit pop-up") : (index == null && !replaces ? "New card in " : "Card in ") + roomName;
    const panel = modal(title, definition ? popupDefinition(cfg)?.name : cardName(cfg), body, buttons.filter(Boolean));
    if (panel.isConnected && (target || definition)) S.dialog.roomDialog = (target || definition).parent;
  }

  const FORMS = { floors: ["room_groups", "Room groups", "Change the order of the groups, add a group, or go back to one group per floor. For the settings of one group, tap its heading on the dashboard."],
    media: ["media_edit", "All media players", "Every player the dashboard knows, with its own settings. Which players a carousel shows is set per carousel."],
    home: ["home_edit", "Main screen sections", "What the main screen shows."] };

  async function goHA(path) {   // leave edit mode and open a Home Assistant page (in the app, no reload)
    closeDialog(true);
    if (S.edit && !(await leaveEdit(true))) return;   // unsaved changes: saved, discarded or the user stays
    history.replaceState(null, "", path); window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: true } }));
  }

  async function formDialog(name, floor) {   // room groups / media players / Home column: the same forms as the settings and the wizard
    const [step, title, sub] = FORMS[name];
    const x = floor ? { floor } : {};
    const spec = await hass().callWS({ type: "yadash/edit/form/get", form: name, ...x });
    const canReset = spec.schema.some((s) => s.name === "reset");   // Reset is a button here (with the Home Assistant floors link next to it)
    if (canReset) { spec.schema = spec.schema.filter((s) => s.name !== "reset"); delete spec.data.reset; }
    const groups = new Set(spec.schema.map((s) => (s.name.match(/^group_(\d+)_/) || [])[1]).filter(Boolean));
    // the order of the groups (Rooms dialog) and of the rooms of one group are drag lists, not number fields / selector handles
    const gOrder = null;   // the order of the groups and of the rooms is set on the dashboard: hold a heading or a tile and drag it
    if (name === "floors" && !floor) { spec.schema = spec.schema.filter((sc) => !/_position$/.test(sc.name)); for (const k of Object.keys(spec.data)) if (/_position$/.test(k)) delete spec.data[k]; }
    const f = await form(step, spec); const start = JSON.stringify(f.data);
    const one = name === "floors" && floor && groups.size === 1;   // one group: plain labels, no "Group 1:" prefix
    if (one) { const lab = f.computeLabel; f.computeLabel = (sc) => { const t = lab(sc).replace(/^Group \d+: /, ""); return t.charAt(0).toUpperCase() + t.slice(1); }; f.schema = f.schema.slice(); }
    const sortBox = (title, hint, getRows, onMove) => { const box = el("div", { class: "hd-cards" }); const draw = () => { box.replaceChildren(el("div", { style: "font-weight:500" }, title), el("div", { class: "hd-sub", style: "margin-bottom:4px" }, hint),
      ...getRows().map((t) => el("div", { class: "row" }, [grip(), el("span", {}, t)]))); sortable(box, onMove); }; draw(); return { box, draw }; };
    let orderBox = null, rooms = null, roomsKey = null, groupsMoved = false;
    if (one) {
      const rs = spec.schema.find((sc) => /_rooms$/.test(sc.name)); roomsKey = rs && rs.name;
      const lbl = Object.fromEntries((((rs || {}).selector || {}).select ? rs.selector.select.options : []).map((o) => [o.value, o.label]));
      rooms = (f.data[roomsKey] || []).slice();
      f.addEventListener("value-changed", (e) => { const v = e.detail.value[roomsKey] || []; rooms = rooms.filter((r) => v.includes(r)).concat(v.filter((r) => !rooms.includes(r))); f.data = { ...e.detail.value, [roomsKey]: rooms.slice() }; });   // a room added joins at the end; the order is set by dragging the tiles
    }
    const payload = () => { const d = { ...f.data }; if (gOrder && groupsMoved) gOrder.forEach((g, idx) => { d["group_" + (g.i + 1) + "_position"] = idx + 1; }); return d; };
    const s0 = JSON.parse(start), sent = (d) => name !== "floors" ? d : Object.fromEntries(Object.entries(d).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(s0[k])));   // room groups: only what changed (a stale field never puts an old value back)
    const send = (data) => save({ type: "yadash/edit/form/set", form: name, data: sent(data), ...x, ...(name === "floors" && spec.group_names ? { groups: spec.group_names } : {}) }, panel);   // groups: the fields are matched to the groups by name
    const body0 = orderBox ? el("div", {}, [f, orderBox]) : f;
    const body = spec.sections ? el("div", {}, [f, el("div", { class: "hd-cards" }, [el("div", { style: "font-weight:500;margin-bottom:4px" }, "Main screen sections"),
      ...spec.sections.map((p) => el("div", { class: "row" }, [el("span", {}, p.title + (p.shown ? "" : " (off)")),
        el("button", { class: "hd-btn", onclick: () => run(() => homeSectionDialog(p.key)) }, "Open")]))])]) : body0;
    const panel = modal(one ? "Group: " + floor : title, one ? "Name, icon, floors and rooms of this group. Remove a room from \"rooms shown\" to hide it. Drag the tiles on the dashboard to change their order." : sub, body, [
      canReset ? el("button", { class: "hd-btn warn", onclick: armed("Tap again to reset", () => send({ reset: true })) }, "Reset room groups") : null,
      canReset ? el("button", { class: "hd-btn", title: "Floors and their rooms: Settings, Areas, labels and zones", onclick: () => goHA("/config/areas/dashboard") }, "Edit floors in Home Assistant") : null,
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => JSON.stringify(f.data) === start && !groupsMoved ? closeDialog() : send(payload()) }, "Save")]);
  }

  function popState(h) {   // the pop-up's generated cards with hidden / order applied
    const P = S.pops[h]; const hid = new Set(P.hidden || []); const rank = Object.fromEntries((P.order || []).map((k, i) => [k, i]));
    return (P.cards || []).map((c, i) => ({ ...c, i })).sort((a, b) => (rank[a.key] ?? 1000 + a.i) - (rank[b.key] ?? 1000 + b.i)).map((c) => ({ ...c, shown: !hid.has(c.key) }));
  }   // the grid item itself (a card host is display:contents)
  function hideNow(t) {   // a room tile / a whole group leaves the page at once; the returned function brings it back (a failed save). The refresh rebuilds the page anyway.
    const cells = [];
    if (t.kind === "talk") { const n = t.box && t.box.isConnected ? t.box : t.node, od = n.style.display; n.style.setProperty("display", "none", "important"); return () => { n.style.removeProperty("display"); if (od) n.style.display = od; }; }   // the talk field is no grid cell (fixed on phones): the field itself
    if (t.kind === "floors") { const h = gridCell(t.node); if (h) cells.push(h); for (const b of groupTiles(t)) { const c = gridCell(b); if (c && !cells.includes(c)) cells.push(c); } }
    else if (t.kind === "part") { for (const m of t.members) { const c = gridCell(m); if (c && !cells.includes(c)) cells.push(c); } }
    else { const c = gridCell(t.node); if (c) cells.push(c); }
    if (t.kind === "room" && cells[0]) {   // the last shown room of its group: the heading goes too (no empty heading; the saved dashboard leaves such a group out)
      const fl = (S.items || []).map((z) => z.t).find((z) => z.kind === "floors" && z.node && z.node.isConnected && groupTiles(z).some((b) => gridCell(b) === cells[0]));
      if (fl) { const rest = groupTiles(fl).map(gridCell).filter((c) => c && c !== cells[0] && getComputedStyle(c).display !== "none"); const h = gridCell(fl.node); if (!rest.length && h) cells.push(h); }
    }
    const old = cells.map((c) => c.style.display); cells.forEach((c) => c.style.setProperty("display", "none", "important"));
    return () => cells.forEach((c, i) => { c.style.removeProperty("display"); if (old[i]) c.style.display = old[i]; });
  }
  function showSoon(grp, label) {   // a room is being switched on: a "Showing ..." box in its group's grid until the refreshed dashboard has the real tile; the returned function removes it
    const fl = (S.items || []).map((z) => z.t).find((z) => z.kind === "floors" && z.floor === grp && z.node.isConnected); if (!fl) return () => {};
    const last = groupTiles(fl).map(gridCell).filter(Boolean).pop() || gridCell(fl.node); if (!last || !last.parentNode) return () => {};
    const r = last.getBoundingClientRect(), cs = getComputedStyle(last);
    const ph = el("div", { class: "hd-pending", style: `box-sizing:border-box;min-height:${Math.max(40, Math.round(r.height))}px;grid-column-start:${cs.gridColumnStart};border:2px dashed rgba(255,255,255,.7);border-radius:12px;background:rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center;color:#fff;font:500 13px sans-serif;pointer-events:none` }, "Showing " + label + "…");
    last.after(ph); return () => ph.remove();
  }
  async function optionsAfterDraft() {   // the options an Undo goes back to: read AFTER a pending draft is saved (the set that follows would save it anyway, and an Undo to an older snapshot would silently revert the whole draft)
    if (dr().length) await flushDraft();
    return (await hass().callWS({ type: "yadash/edit/options/get" })).options;
  }
  async function hideCard(t) {   // the x on a generated card: the same hide as "Show on the dashboard" off, with Undo
    const wait = el("div", { class: "hd-toast" }, "Saved, updating…"); document.body.append(wait); let back = null;
    try {
      let call, prev = null; const dft = t.kind === "room" || t.kind === "floors";
      back = hideNow(t);   // gone at once (before the reads below), back if the save fails
      if (t.hash && t.kind === "custom" && t.index !== undefined) { if (!S.pops[t.hash]) S.pops[t.hash] = await hass().callWS({ type: "yadash/edit/popup/get", hash: t.hash }); const l = (S.pops[t.hash].added || []).filter((_, j) => j !== t.index); call = { type: "yadash/edit/popup/set", hash: t.hash, added: l, undo: true }; }   // a card the user added to a Home pop-up: removed from its added cards, Undo puts it back
      else if (t.hash) { if (!S.pops[t.hash]) S.pops[t.hash] = await hass().callWS({ type: "yadash/edit/popup/get", hash: t.hash }); call = { type: "yadash/edit/popup/set", hash: t.hash, hidden: popState(t.hash).filter((c) => c.key !== t.pkey && !c.shown).map((c) => c.key).concat(t.pkey), undo: true }; }
      else if (t.kind === "player") {   // hide the player (the same flag as Show this player in its settings): out of every carousel and pop-up, listed (off) in the carousel dialogs
        prev = await optionsAfterDraft();
        const cg = await hass().callWS({ type: "yadash/edit/carousel/get", ...(t.area ? { area_id: t.area } : {}) }), hp = (cg.data || {}).hidden_players || [];
        call = { type: "yadash/edit/carousel/set", ...(t.area ? { area_id: t.area } : {}), data: { ...cg.data, hidden_players: hp.includes(t.entity) ? hp : [...hp, t.entity] } };
      }
      else if (t.home && t.kind === "custom" && t.index !== undefined) { const l = homeCards().filter((_, j) => j !== t.index); call = { type: "yadash/edit/home_cards/set", cards: l, undo: true }; }   // a card added to the Home column: removed from home.extra_cards, Undo puts it back
      else if (t.kind === "custom") { const l = (await roomCardsOf(t.area)).filter((_, j) => j !== t.index); call = { type: "yadash/edit/room_cards/set", area_id: t.area, cards: l, undo: true }; }   // an own card of a room pop-up (also the camera card): removed from the room's extra cards, Undo puts it back
      else if (t.kind === "talk") { const d1 = await hass().callWS({ type: "yadash/edit/talk/get", area_id: t.area }); call = { type: "yadash/edit/talk/set", area_id: t.area, data: { ...d1.data, show_tts: false } }; }   // as the talk dialog's Show switch (room option show_tts)
      else if (t.opening) { prev = await optionsAfterDraft(); const d1 = await hass().callWS({ type: "yadash/edit/home_section/get", section: "doors" }); const hid = d1.data.openings_hidden || []; call = { type: "yadash/edit/home_section/set", section: "doors", data: { ...d1.data, openings_hidden: hid.includes(t.opening) ? hid : [...hid, t.opening] } }; }   // a door or window of the doors pop-up: into Hidden (out of the tile and the pop-up)
      else if (t.kind === "carousel") { prev = await optionsAfterDraft(); const media = await hass().callWS({ type: "yadash/edit/home_section/get", section: "media" }); call = { type: "yadash/edit/home_section/set", section: "media", data: { ...media.data, shown: false } }; }   // the main screen carousel: off on the main screen only (Home section "media"), listed in Hidden items
      else if (t.section) { prev = await optionsAfterDraft(); const d1 = await hass().callWS({ type: "yadash/edit/home_section/get", section: t.section }); call = { type: "yadash/edit/home_section/set", section: t.section, data: { ...d1.data, ...(t.sub ? { [t.sub]: false } : { shown: false }) } }; }   // a Home section (or one of its tiles, t.sub): as the Home sections switch; a group heading a section makes hides that section
      else if (t.kind === "part") call = { type: "yadash/edit/part_hide", area_id: t.area, key: t.part };   // a part (section) of a room pop-up: room hidden_parts
      else if (t.kind === "floors") call = { type: "yadash/edit/group_hide", name: t.floor };   // the whole group: rule hidden: true, its rooms keep their own flags; shown again in Settings > Room groups
      else if (t.kind === "room") call = { type: "yadash/edit/room_hide", area_id: t.area };   // include: false, as the group dialog's rooms list; shown again there
      else if (t.total) call = { type: "yadash/edit/power_total", area_id: t.area, shown: false };   // the room's Total power graph: off again (listed in Hidden items), not its first sensor
      else call = { type: "yadash/edit/card/set", area_id: t.area, entity_id: t.entity, shown: false };
      await watchUpdates(); const upd = nextUpdate();
      if (dft && back) (S.hideBack = S.hideBack || {})[hideKey(call)] = back;
      const pend = !!call && /^yadash\/edit\/(home|room)_cards\/set$/.test(call.type) && dr().some((o) => o.type === call.type && (o.area_id || "") === (call.area_id || ""));   // a card added in this draft: its removal joins the draft (the op goes away)
      const rp = hass().callWS(dft || pend || (!!t.hash && !!back) ? { ...call, __draft: true } : call); rp.catch(() => {}); wait.remove();
      const snapshot = r => r?.changed === false ? null : r?.undo || (prev && { ...prev, _revision: r.revision });
      undoToast(rp.then(snapshot, () => null), "Hidden.");
      const res = await rp; if (!snapshot(res)) dropUndo();
      await refreshSoon(upd); if (!(res && res.draft)) { S.roomCards = {}; S.pops = {}; await loadRoomCards(); }
    } catch (e) { wait.remove(); dropUndo(); if (back) back(); fail("Could not hide it. Try again.", e); }
  }
  async function popCardDialog(t) {   // a generated card in a Home pop-up: show / hide + the settings of the Home section the pop-up belongs to (moving it: hold and drag it on the dashboard)
    const P = S.pops[t.hash] = await hass().callWS({ type: "yadash/edit/popup/get", hash: t.hash });
    const list = popState(t.hash); const i = list.findIndex((c) => c.key === t.pkey); const me = list[i] || { name: t.pkey, shown: true };
    const f = document.createElement("ha-form");
    const initialOwners = P.card_owners?.[me.key] || [];
    f.hass = hass(); f.schema = [{ name: "shown", selector: { boolean: {} } }, ownerField()];
    f.data = { shown: me.shown, owners: initialOwners };
    f.computeLabel = x => x.name === "owners" ? "Belongs to (this card)" : "Show on the dashboard";
    f.computeHelper = x => x.name === "owners" ? ownerHelp : "Off: this card is left out of the pop-up.";
    f.addEventListener("value-changed", (e) => { f.data = e.detail.value; });
    let sec = null, sf = null, s0 = null, secShown = true;   // the settings of the section behind this pop-up (the same fields as its Home tile): weather, people, energy, alerts, locks, cameras, climate, ...
    if (P.section) { try {
      sec = await hass().callWS({ type: "yadash/edit/home_section/get", section: P.section });
      secShown = sec.data.shown !== false;
      sec = { ...sec, schema: sec.schema.filter((x) => x.name !== "shown"), data: Object.fromEntries(Object.entries(sec.data).filter(([k]) => k !== "shown")) };
      if (sec.schema.length) { sf = await form(P.section === "power" ? "power" : "home_edit", sec); s0 = JSON.stringify(sf.data); } else sec = null;
    } catch (e) { sec = null; } }
    let top = null;   // Top consumers in Power: the sensors it leaves out (ignored with the eye-off on a row, or by themselves), each with Show; only this list leaves them out
    if (String(me.key || "").startsWith("custom:yadash-top-power")) { try {
      const items = (await hass().callWS({ type: "yadash/edit/top_power_get" })).items || [];
      const wrap = el("div", { style: "display:flex;flex-wrap:wrap;gap:6px" }), none = () => { if (!wrap.children.length) wrap.append(el("div", { class: "hd-sub", style: "margin:0" }, "No hidden devices.")); };
      top = { on: new Set(), box: el("div", {}, [el("div", { style: "margin:12px 0 2px;font-weight:500" }, "Hidden devices"),
        el("div", { class: "hd-sub", style: "margin:0 0 8px" }, "Left out of this list only. Tap \u00d7 to show one in the list again."), wrap]) };
      for (const x of items) {   // one chip per left-out sensor (ignored by you, or found by itself); its reason in the tooltip; the x shows it again on Save
        const chip = el("span", { title: x.reason, style: "display:inline-flex;align-items:center;gap:2px;max-width:100%;padding:2px 2px 2px 10px;border-radius:16px;background:rgba(127,127,127,.18);font-size:13px;line-height:28px" }, [
          el("span", { style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0" }, x.name),
          el("button", { type: "button", "aria-label": "Show " + x.name + " in the list again", title: "Show in the list again", style: "flex:none;width:28px;height:28px;border:0;border-radius:14px;background:none;color:inherit;font-size:16px;cursor:pointer;opacity:.7",
            onclick: () => { top.on.add(x); chip.remove(); none(); } }, "\u00d7")]);
        wrap.append(chip);
      }
      none();
    } catch (e) { top = null; } }
    const ent = String(me.key || "").split("|")[1], est = ent && hass().states[ent];   // a readable title: the entity's name, else the card type in words (never "tile" or "custom:...")
    const title = (top && ((t.node && (t.node.config || t.node._config) || {}).title || "Live top power users")) || (est && est.attributes && est.attributes.friendly_name) || String(me.name || "Card").replace(/^custom:/, "").replace(/[-_]+/g, " ").replace(/\bcard\b/i, "").trim().replace(/^./, (c) => c.toUpperCase()) || "Card";
    // a custom card: "Edit card" saves an own copy (it takes the generated card's place; remove the copy and show the card again to go back)
    let own = t.node && (t.node.config || t.node._config); if (own && own.type === "custom:yadash-placeholder") own = own.config;
    // groups of a car pop-up: add entities (each gets its default card); charging: the Connected switch next to "Car connected".
    // One car: the tapped group. Several cars (one switcher card): every group of every car.
    const gseen = new Set(), grps = [];
    const gwalk = (c, car) => { if (!c || typeof c !== "object") return; if (Array.isArray(c)) return c.forEach((x) => gwalk(x, car));
      if (c.yadash_group && !gseen.has(c.yadash_group.battery + c.yadash_group.group)) { gseen.add(c.yadash_group.battery + c.yadash_group.group); grps.push({ ...c.yadash_group, car }); }
      for (const [k, v] of Object.entries(c)) if (k !== "yadash_group" && v && typeof v === "object") gwalk(v, k === "cars" ? null : (c.name && Array.isArray(c.cards) && !c.type ? c.name : car)); };
    if (t.groupOnly) grps.push({ ...t.groupOnly, car: null });   // the group's cog (edit mode)
    else if (own && !own.yadash_group) gwalk(own, null);   // a card of a group: its own settings only   // a card of a group: its own settings only; the group's cog (edit mode) opens the group
    const gforms = grps.map((grp) => {
      const gf = document.createElement("ha-form"); gf.hass = hass();
      gf.schema = [{ name: "entities", selector: { entity: { multiple: true } } }, ...(grp.group === "charging" ? [{ name: "connected_switch", selector: { entity: { domain: ["input_boolean", "switch"] } } }] : [])];
      gf.data = { entities: grp.entities || [], ...(grp.group === "charging" ? { connected_switch: grp.connected_switch || "" } : {}) };
      gf.computeLabel = (x) => ({ entities: "Added entities", connected_switch: "Connected at home" })[x.name];
      gf.computeHelper = (x) => ({ entities: "Each one gets its default card in this group, the same card a room gives it.", connected_switch: "A switch or toggle that says the car is connected to the house charger. The Plugged in sensor only says that the car is plugged in somewhere." })[x.name];
      gf.addEventListener("value-changed", (e) => { gf.data = e.detail.value; });
      return { grp, gf, g0: JSON.stringify(gf.data), box: el("div", {}, [el("div", { style: "margin:12px 0 2px;font-weight:500" }, (grp.car ? grp.car + ": " : "") + grp.name + " group"), gf]) };
    });
    const grp = grps.length === 1 ? grps[0] : null;
    const editBtn = me.shown && own && thirdParty(own.type) ? el("button", { class: "hd-btn", onclick: () => editCard(t.hash, P.name, P.added || [], null, own, own.type, [...(P.hidden || []).filter((k) => k !== me.key), me.key]) }, "Edit card") : null;
    if (t.groupOnly && grp) { const gp = modal(grp.name + " group", "Group in " + P.name, el("div", {}, gforms.map((x) => x.gf)), [el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: async () => { const gcs = gforms.filter((x) => JSON.stringify(x.gf.data) !== x.g0).map(({ grp: g, gf }) => ({ type: "yadash/edit/ev_group", battery: g.battery, group: g.group, entities: (gf.data.entities || []).filter(Boolean), ...(g.group === "charging" ? { connected_switch: gf.data.connected_switch || "" } : {}) }));
        if (!gcs.length) return closeDialog(); return save(gcs[0], gp); } }, "Save")]); return gp; }
    const panel = modal(grp ? grp.name + " group" : grps.length ? "Cars" : title, "Card in " + P.name, el("div", {}, [f, ...gforms.map((x) => x.box), ...(top ? [top.box] : []), ...(sf ? [el("div", { style: "margin:10px 0 2px;font-weight:500" }, sec.title + ": settings"), el("div", { class: "hd-sub", style: "margin:0 0 6px" }, "These settings belong to the whole pop-up, not to this card."), sf, autoRow(sf)] : [])]), [
      editBtn, el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: async () => {
        const ownerCh = JSON.stringify(f.data.owners || []) !== JSON.stringify(initialOwners);
        const shownCh = ownerCh || f.data.shown !== me.shown, secCh = sf && JSON.stringify(sf.data) !== s0;
        const on = top ? [...top.on] : [], tops = on.length ? [{ type: "yadash/edit/top_power", entity_id: on[0].entity, ignored: false, auto: on[0].auto, also: on.slice(1).map((x) => ({ entity_id: x.entity, auto: x.auto })) }] : [];   // Show: saved at once, as the eye-off on a row; every ticked sensor in one call (one undo step)
        const gcs = gforms.filter((x) => JSON.stringify(x.gf.data) !== x.g0).map(({ grp: g, gf }) => ({ type: "yadash/edit/ev_group", battery: g.battery, group: g.group, entities: (gf.data.entities || []).filter(Boolean), ...(g.group === "charging" ? { connected_switch: gf.data.connected_switch || "" } : {}) }));
        try {
          if (gcs.length && !tops.length && !shownCh && !secCh) { for (const c of gcs.slice(0, -1)) await hass().callWS(c); return save(gcs[gcs.length - 1], panel); }
          for (const c of gcs) await hass().callWS(c);
          if (tops.length && !shownCh && !secCh) return save(tops[0], panel);
          for (const c of tops) await hass().callWS(c);
        } catch (e) { fail("Could not save all changes. Try again.", e); return; }
        if (!shownCh && !secCh) return closeDialog();
        const pop = { type: "yadash/edit/popup/set", hash: t.hash, hidden: list.filter((c) => (c.key === me.key ? !f.data.shown : !c.shown)).map((c) => c.key) };
        if (ownerCh) pop.card_owners = { [me.key]: f.data.owners || [] };
        const sc = { type: "yadash/edit/home_section/set", section: P.section, data: { ...sf?.data, shown: secShown } };
        shownCh && secCh ? save(sc, panel, pop) : save(shownCh ? pop : sc, panel);
      } }, "Save")]);
  }
  async function popupDialog(h) {   // every card of a Home pop-up: hidden ones can be shown again; own cards; reset
    const P = S.pops[h] = await hass().callWS({ type: "yadash/edit/popup/get", hash: h });
    const list = popState(h);
    const gen = el("div", {}, list.map((c) => el("div", { class: "row" }, [el("span", {}, c.name + (c.shown ? "" : " (hidden)")),
      el("button", { class: "hd-btn", onclick: () => run(() => popCardDialog({ hash: h, pkey: c.key })) }, "Edit")])));
    const own = el("div", {}, (P.added || []).map((c, i) => el("div", { class: "row" }, [el("span", {}, cardName(c) + " (added)"),
      el("button", { class: "hd-btn", onclick: () => run(() => editCard(h, P.name, P.added, i, c)) }, "Edit")])));
    const rows = el("div", { class: "hd-cards" }, [gen, own]);
    const panel = modal(P.name, "The cards of this pop-up: show or hide one, edit it, add your own. To move a card, hold it on the dashboard and drag. The layout (portrait or landscape) stays automatic.", rows, [
      P.customised ? el("button", { class: "hd-btn warn", onclick: armed("Tap again to reset", () => save({ type: "yadash/edit/popup/set", hash: h, reset: true }, panel)) }, "Reset this pop-up") : null,
      el("button", { class: "hd-btn", onclick: () => run(() => pickType(h, P.name, P.added || [])) }, "Add card"),
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Close")]);
  }

  async function presetsDialog(target) {   // the quick phrases of a talk field ("home" / a player) or the shared list ("shared")
    const d = await hass().callWS({ type: "yadash/edit/presets/get", target });
    const f = await form("texts", d);
    const L = { shown: ["Show presets", "Off: this announce field has no Presets button."], own: ["Own list for this announce field", "Off: it uses the shared list."], presets: ["Presets", "Drag to change the order. The label is the text on the button. Empty: the preset itself."] };
    f.computeLabel = (x) => (L[x.name] || [x.name])[0]; f.computeHelper = (x) => (L[x.name] || ["", ""])[1];
    f.schema = [...f.schema];
    const start = JSON.stringify(f.data);
    const panel = modal(d.title, target === "shared" ? "The presets every announce field uses, unless it has its own list." : "The presets of this announce field.", f, [
      target === "shared" ? null : el("button", { class: "hd-btn", onclick: () => run(() => presetsDialog("shared")) }, "Shared list"),
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => JSON.stringify(f.data) === start ? closeDialog() : save({ type: "yadash/edit/presets/set", target, data: f.data }, panel) }, "Save")]);
  }

  function doorsBox(f, p) {   // one settings page in sections (as the room dialog): p = parts of f (the sensor list, Hidden, the two group pickers, Show closed)   // the Doors and windows tile: the members of its two groups (a group helper made in HA's screens is edited here, at once) and the exceptions (a level per sensor; saved with Save)
    const KIND = [{ value: "red", label: "Critical" }, { value: "orange", label: "Warning" }, { value: "inside", label: "Ignore" }];
    const DC = ["door", "window", "opening", "garage_door"];
    const fname = (e) => ((hass().states[e] || {}).attributes || {}).friendly_name || e;
    const where = (e) => { const H = hass(), en = (H.entities || {})[e] || {}, dv = (H.devices || {})[en.device_id] || {}, ar = (H.areas || {})[en.area_id || dv.area_id] || {}, fl = (H.floors || {})[ar.floor_id] || {}; return [ar.name, fl.name].filter(Boolean).join(" · "); };
    const XB = "background:none;border:0;color:inherit;cursor:pointer;padding:4px;display:flex";
    const HELP = "font-size:12px;color:var(--secondary-text-color);margin:2px 0";   // as the help text of a form field
    const setData = (k, v) => { const o = { ...f.data }; if (v == null || (typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length)) delete o[k]; else o[k] = v; f.data = o; for (const p of f.__parts || []) p.data = o; };
    const addForm = (text, cb) => {   // a sensor picker that adds one sensor and empties itself again
      const a = document.createElement("ha-form"); a.hass = hass(); a.computeLabel = () => text; a.computeHelper = () => "";
      a.schema = [{ name: "add", selector: { entity: { domain: "binary_sensor", device_class: DC } } }]; a.data = { add: "" };
      a.style.cssText = "display:block;margin-top:8px";
      a.addEventListener("value-changed", (e) => { e.stopPropagation(); const v = e.detail.value.add; a.data = { add: "" }; if (v) cb(v); });
      return a;
    };
    const groupBox = (key, title, src) => {   // src: the form that holds the group picker
      const slot = el("div", { style: "margin:0 0 16px" }); let drawn;
      const draw = async (force) => {
        const g = f.data[key] || ""; if (!force && g === drawn) return; drawn = g;
        if (!g) {   // no group yet: make one here (a group helper of Home Assistant, on when any member is open)
          const nf = document.createElement("ha-form"); nf.hass = hass(); nf.schema = [{ name: "name", selector: { text: {} } }]; nf.data = { name: title };
          nf.computeLabel = () => "Name of the new group"; nf.addEventListener("value-changed", (e) => { e.stopPropagation(); nf.data = e.detail.value; });
          const make = el("button", { class: "hd-btn", onclick: async () => {
            make.disabled = true;
            try { const r = await hass().callWS({ type: "yadash/edit/doors_group/create", name: String(nf.data.name || title), members: [] }); if (r.entity_id) { setData(key, r.entity_id); draw(true); } else make.disabled = false; }
            catch (e) { make.disabled = false; fail("Could not make the group.", e); } } }, "New group");
          const row = el("div", { style: "display:none" }, [nf, el("div", { style: "margin-top:4px" }, [make])]);
          slot.replaceChildren(el("a", { role: "button", tabindex: "0", style: QUIET, onclick: (e) => { e.currentTarget.remove(); row.style.display = "block"; } }, "New " + title.toLowerCase()), row);
          return;
        }
        let r; try { r = await hass().callWS({ type: "yadash/edit/doors_group/get", entity_id: g }); } catch (e) { slot.replaceChildren(el("div", { style: HELP }, "Not available. Update YADASH, then restart Home Assistant.")); return; }
        if (drawn !== g) return;
        const list = r.members || [];
        const put = async (next) => { try { await hass().callWS({ type: "yadash/edit/doors_group/set", entity_id: g, members: next }); draw(true); } catch (e) { fail("Could not save.", e); } };
        slot.replaceChildren(el("div", { style: "margin:12px 0 4px" }, "In " + fname(g)),
          list.length ? el("div", { class: "hd-chips" }, list.map((m) => el("span", { class: "hd-chip", style: "opacity:1;border-style:solid", title: where(m) }, [fname(m),
            r.editable ? el("button", { title: "Take out of the group", "aria-label": "Take " + fname(m) + " out of the group", style: XB, onclick: () => put(list.filter((x) => x !== m)) }, [el("ha-icon", { icon: "mdi:close" })]) : null].filter(Boolean)))) : el("div", { style: HELP }, "No doors or windows yet."),
          r.editable ? addForm("Add a door or window", (v) => { if (!list.includes(v)) put([...list, v]); }) : el("div", { style: HELP }, "Made in YAML: edit it in your configuration."),
          r.editable ? el("div", { style: HELP }, "A change to the group saves at once.") : "");
      };
      src.addEventListener("value-changed", () => setTimeout(draw, 0)); draw();
      return slot;
    };
    const exBox = el("div", {});
    const drawEx = () => {
      const ex = f.data.opening_kind || {};
      const rows = Object.keys(ex).map((e) => {
        const sf = document.createElement("ha-form"); sf.hass = hass();
        sf.schema = [{ name: "k", required: true, selector: { select: { mode: "dropdown", options: KIND } } }]; sf.data = { k: ex[e] };
        sf.computeLabel = () => fname(e); sf.computeHelper = () => where(e);
        sf.addEventListener("value-changed", (ev) => { ev.stopPropagation(); sf.data = ev.detail.value; setData("opening_kind", { ...(f.data.opening_kind || {}), [e]: ev.detail.value.k || "red" }); });
        return el("div", { style: "display:flex;align-items:flex-start;gap:4px;margin-bottom:6px" }, [el("div", { style: "flex:1;min-width:0" }, [sf]),
          el("button", { title: "Remove: automatic again", "aria-label": "Remove the exception for " + fname(e), style: XB + ";margin-top:14px", onclick: () => { const o = { ...(f.data.opening_kind || {}) }; delete o[e]; setData("opening_kind", o); drawEx(); } }, [el("ha-icon", { icon: "mdi:close" })])]);
      });
      exBox.replaceChildren(el("div", { style: HELP + ";margin-bottom:6px" }, "Sensors that do not follow the automatic rules. Choices: Critical (red when open) · Warning (orange when open) · Ignore (shows in the pop-up, never an alert)."), ...rows,
        addForm("Add an exception", (v) => { if (!(f.data.opening_kind || {})[v]) { setData("opening_kind", { ...(f.data.opening_kind || {}), [v]: "red" }); drawEx(); } }));
    };
    drawEx();
    // one flat card, as the other settings pop-ups (Alerts): fields one under the other, no sections or dividers
    return [p.og, groupBox("outside_group", "Outside group", p.og), p.cg, groupBox("critical_group", "Critical group", p.cg),
      el("div", { style: "margin:16px 0 4px" }, "Exceptions"), exBox, p.hid, autoRow(p.hid)];
  }
  async function homeSectionDialog(sec, unit) {   // one Home section: Show on the dashboard + its own fields
    const d = await hass().callWS({ type: "yadash/edit/home_section/get", section: sec });
    const key = unit?.kind === "items" && !unit.id.startsWith("group:") ? unit.id : null;
    if (key) {
      d.schema.push({ ...ownerField(), name: "unit_owners" });
      d.data.unit_owners = d.card_owners?.[key] || [];
    }
    const f = await form(sec === "power" ? "power" : "home_edit", d);
    const lbl = f.computeLabel, help = f.computeHelper;
    f.computeLabel = (x) => x.name === "unit_owners" ? "Belongs to (this card)" : x.name === "owners" ? "Belongs to (whole section)" : x.name === "shown" ? "Show on the dashboard" : lbl(x);
    f.computeHelper = (x) => x.name === "shown" ? "Off: this section is not on the main screen." : help(x);
    f.schema = [...f.schema];
    let doors = null;
    if (sec === "doors") {   // one page in sections: the sensors, Hidden (chips: x shows one again, Add hides one), the groups with their members, the exceptions (rows, not a form field), the pop-up
      const P = (n) => part(f, [n]);
      const p = { hid: P("openings_hidden"), og: P("outside_group"), cg: P("critical_group") };   // the sensor list (openings) is not shown: it keeps its stored value
      f.schema = f.schema.filter((x) => x.name === "shown" || x.name === "owners" || x.name === "openings_show_closed");   // the two switches on top
      doors = doorsBox(f, p);
    }
    const start = JSON.stringify(f.data);
    const send = (x) => save({ type: "yadash/edit/home_section/set", section: sec, ...x,
      ...(key && x.data ? { card_owners: { [key]: x.data.unit_owners || [] } } : {}) }, panel);
    const presets = sec === "talk" ? el("div", { style: "margin-top:8px" }, [el("button", { class: "hd-btn", onclick: () => run(() => presetsDialog("home")) }, "Presets")]) : null;
    const panel = modal(d.title, "", el("div", {}, [f, autoRow(f), ...(doors || []), presets].filter(Boolean)), [
      d.customised ? el("button", { class: "hd-btn warn", onclick: armed("Tap again to reset", () => send({ reset: true })) }, "Reset this section") : null,
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => JSON.stringify(f.data) === start ? closeDialog() : send({ data: f.data }) }, "Save")]);
  }

  function sMark(label, reset) { if (reset || !S.setT) { S.setT = []; S.setT.t0 = performance.now(); } const t = S.setT; t.push(label + " +" + Math.round(performance.now() - t.t0)); console.info("YADASH edit: settings " + t[t.length - 1]); if (dbgOn()) dbgSet("settings", t.slice()); }
  function customPopupsSettings() {
    const rows = el("div", { class: "hd-cards" });
    const refresh = async () => {
      rows.replaceChildren(el("div", { class: "hd-sub" }, "Loading…"));
      let cards, conflicts;
      try { ({ cards, conflicts } = await hass().callWS({ type: "yadash/edit/custom_popups/get" })); }
      catch (e) { rows.replaceChildren(el("div", { class: "hd-error", role: "alert" }, e.message || "Could not load pop-ups.")); return; }
      const entries = cards.map((card, index) => ({ index, pc: popupDefinition(card) })).filter(({ pc }) => pc);
      const hashOf = (pc) => pc.hash.startsWith("#") ? pc.hash : "#" + pc.hash;
      const edit = (index, card, removeAll = false) => run(() => editCard("home", "Custom pop-ups", cards, index, card, null, null, null, { parent: S.dialog, refresh, removeAll }));
      rows.replaceChildren(...entries.map(({ index, pc }) => {
        const hash = hashOf(pc);
        const shadowed = entries.some((entry) => entry.index > index && hashOf(entry.pc) === hash);
        const copies = entries.filter((entry) => hashOf(entry.pc) === hash).length;
        const status = shadowed ? " · overridden by a later definition" :
          conflicts.includes(hash) ? " · hash already used on the dashboard" : "";
        return el("div", { class: "row" }, [
          el("span", { class: "hd-grow" }, [pc.name || hash, el("div", { class: "hd-sub" }, hash + status)]),
          el("button", { class: "hd-btn", onclick: () => edit(index, cards[index], !shadowed && copies > 1) }, "Edit"),
        ]);
      }), el("button", { class: "hd-btn", onclick: () => edit(null, { type: "custom:popup-card", hash: "#my-popup", name: "My pop-up", cards: [] }) }, "Add pop-up"));
    };
    const details = el("details", {}, [
      el("summary", { style: "font-weight:500;padding:8px 0" }, "Custom pop-ups"),
      el("div", { class: "hd-sub", style: "margin:0 0 8px" }, "Use a button with a Navigate action and the same hash to open a pop-up."),
      rows,
    ]);
    details.addEventListener("toggle", () => { if (details.open) refresh(); });
    return details;
  }

  async function settingsDialog() {   // the global settings: Rooms, Dashboard, Style, Texts (same option keys as before in Configure)
    sMark("click", true); const W = (m) => hass().callWS(m);   // every server read starts now, in parallel (they were asked one after the other)
    const pHs = W({ type: "yadash/edit/home_sections/get" }).catch(() => W({ type: "yadash/edit/form/get", form: "home" }));
    const pCar = W({ type: "yadash/edit/carousel/get" }).catch(() => null);
    const cached = S.setCache, pD = W({ type: "yadash/edit/settings/get" }).then((x) => { S.setCache = x; return x; });   // the last spec shows at once, the fresh one fills in behind it (the server read takes 1-3 s on this box)
    const d = cached || await pD; sMark(cached ? "settings data (cached)" : "settings data");
    const forms = {}; const starts = {}; const body = el("div", {});
    const dbgBox = el("input", { type: "checkbox" }); dbgBox.checked = dbgOn(); dbgBox.addEventListener("change", () => { try { localStorage.setItem("yadash_debug", dbgBox.checked ? "1" : "0"); } catch (e) { /* no storage */ } dbgShow(); });
    const hintBox = el("input", { type: "checkbox" }); hintBox.checked = hintsOn(); hintBox.addEventListener("change", () => { try { localStorage.setItem("yadash_hints", hintBox.checked ? "1" : "0"); if (hintBox.checked) localStorage.setItem("yadash_hint_count", "0"); } catch (e) { /* no storage */ } });
    const cb = (box, label) => el("label", { style: "display:flex;gap:8px;align-items:center;margin:0 0 8px" }, [box, label]);
    const editRows = el("div", { style: "margin-top:8px" }, [el("div", { style: "font-weight:500;padding:4px 0 8px" }, "How editing works"),   // in Settings > General, under the General fields
      cb(hintBox, "Show hints while moving or resizing"),
      cb(dbgBox, "Show debug info"), el("div", { class: "hd-sub", style: "margin:-4px 0 8px 26px" }, "For a bug report: tap Copy.")]);
    const buildLine = el("div", { class: "hd-sub", style: "margin:8px 0" }, "Editor build: " + BUILD + " (" + get_RUNNING() + ")");   // the last line of General
    const built = await Promise.all(d.sections.map((sec) => form("settings", sec))); sMark("forms built");
    for (const [si, sec] of d.sections.entries()) {
      const f = built[si]; forms[sec.key] = f; starts[sec.key] = JSON.stringify(f.data);
      let extra = null;
      if (sec.key === "style") {   // Lite mode: this device only (the browser keeps it), so it is not a stored option
        const lite = el("input", { type: "checkbox" }); try { lite.checked = localStorage.getItem("yadash_lite") === "1"; } catch (e) { /* no storage */ }
        lite.addEventListener("change", () => { try { localStorage.setItem("yadash_lite", lite.checked ? "1" : "0"); } catch (e) { /* no storage */ } window.dispatchEvent(new Event("yadash-lite-changed")); });
        S.liteRow = el("div", { style: "margin:8px 0" }, [el("label", { style: "display:flex;gap:8px;align-items:center" }, [lite, "Lite mode on this device"]), el("div", { class: "hd-sub", style: "margin:2px 0 0 26px" }, "For older tablets: no blur, shadows or animations, a simple tap flash. Only this device changes.")]);
      }
      if (sec.key === "style") {   // one Background field: the one of the mode this screen is in now (the other mode's choice stays as it is)
        const dark = !!(hass() && hass().themes && hass().themes.darkMode), drop = dark ? "background_preset" : "background_dark_preset", keep = dark ? "background_dark_preset" : "background_preset";
        f.schema = f.schema.filter((x) => x.name !== drop); const lab = f.computeLabel; f.computeLabel = (x) => x.name === keep ? "Background" : lab(x);
      }
      if (sec.key === "tabs" && f.schema.some((sc) => sc.name === "tab_domains")) {   // domain tabs: one drag list of every domain, a tick = it gets a tab; ticked ones in list order = tab order
        const sc = f.schema.find((x) => x.name === "tab_domains"); f.schema = f.schema.filter((x) => x !== sc);
        const opts = ((sc.selector && sc.selector.select && sc.selector.select.options) || []).map((o) => typeof o === "string" ? { value: o, label: o } : o);
        const on = () => f.data.tab_domains || sc.default || [];
        let all = [...on().filter((v) => opts.some((o) => o.value === v)), ...opts.map((o) => o.value).filter((v) => !on().includes(v))];
        const box = el("div", { class: "hd-cards" });
        const draw = () => { const cur = on();
          box.replaceChildren(el("div", { style: "font-weight:500;margin-top:8px" }, "Tabs and their order"), el("div", { class: "hd-sub", style: "margin-bottom:4px" }, "Tick a kind to give it a tab. Drag to change the order."),
            ...all.map((v) => { const cbx = el("input", { type: "checkbox" }); cbx.checked = cur.includes(v);
              cbx.addEventListener("change", () => { f.data = { ...f.data, tab_domains: all.filter((x) => x === v ? cbx.checked : on().includes(x)) }; });
              return el("div", { class: "row" }, [grip(), el("label", { style: "display:flex;gap:8px;align-items:center" }, [cbx, (opts.find((o) => o.value === v) || {}).label || v])]); }));
          sortable(box, (from, to) => { all.splice(to, 0, all.splice(from, 1)[0]); f.data = { ...f.data, tab_domains: all.filter((x) => on().includes(x)) }; }); };
        draw(); extra = box;
      }
      body.append(el("details", {}, [el("summary", { style: "font-weight:500;padding:8px 0" }, sec.title), f, extra, ...(sec.key === "style" && S.liteRow ? [S.liteRow] : []), ...(sec.key === "general" ? [editRows] : []), ...(sec.key === "behaviour" ? [el("div", { class: "hd-sub", style: "margin:8px 0" }, "More options are in the integration settings (Settings > Devices & services > YADASH > Configure).")] : []), autoRow(f), ...(sec.key === "general" ? [buildLine] : [])]));
    }
    let hs = { sections: [] };   // filled in after the dialog is shown. A Home section that is switched off cannot be tapped: open it from here (older backend: no order, no drag)
    let noCarousel = false;
    // (noCarousel is set with the Home sections below) no players: the carousel is not on the dashboard and cannot be tapped
    const hsBox = el("div", { class: "hd-cards" });   // every Home section in the order it is on the dashboard: grip (drag), switch + name (tap anywhere = on / off), cog (its settings)
    const reloadSections = async () => { try { const r = await hass().callWS({ type: "yadash/edit/home_sections/get" }); hs.sections = r.sections; if (r.top_tiles && JSON.stringify(ttSel) === ttStart) setTT(r.top_tiles); } catch (e) { /* older backend: keep the list */ } drawSections(); };
    const secSwitch = (p) => {
      const cb = el("input", { type: "checkbox", tabindex: "-1", style: "pointer-events:none" }); cb.checked = !!p.shown;   // the row takes the tap
      cb.addEventListener("change", async () => {
        const want = cb.checked; cb.disabled = true;
        try {
          const d1 = await hass().callWS({ type: "yadash/edit/home_section/get", section: p.key });   // the same full data the section dialog saves: only "shown" changes
          await watchUpdates(); const upd = nextUpdate();
          await hass().callWS({ type: "yadash/edit/home_section/set", section: p.key, data: { ...d1.data, ...(p.sub ? { [p.sub]: want } : { shown: want }) } });
          p.shown = want; refreshSoon(upd).then(reloadSections); S.roomCards = {}; S.pops = {}; loadRoomCards().catch(() => {});   // the list follows the new dashboard order
        } catch (e) { cb.checked = !want; fail("Could not save.", e); }
        cb.disabled = false;
      });
      return cb;
    };
    const secRow = (p, grippy) => {
      const cb = secSwitch(p);
      return el("div", { class: "row", style: "cursor:pointer", onclick: (e) => { if (!e.target.closest(".hd-drag,.hd-sec-cog") && !cb.disabled) cb.click(); } }, [
        grippy ? grip() : el("div", { style: "flex:none;width:28px" }), cb, el("span", {}, p.title),
        el("button", { class: "hd-btn hd-sec-cog", title: p.title + " settings", "aria-label": p.title + " settings", style: "flex:none;min-width:44px;min-height:44px;padding:0;display:inline-flex;align-items:center;justify-content:center", onclick: () => run(() => homeSectionDialog(p.key, p.sub)) }, el("ha-icon", { icon: "mdi:cog-outline" }))]);
    };
    const drawSections = () => {
      hsBox.replaceChildren();
      const list = hs.sections; let k = 0;
      while (k < list.length) {   // a run of the same draggable kind is one sortable box (a section moves among its own kind: top tiles or Home column)
        const kind = list[k].kind; let e = k; while (e < list.length && list[e].kind === kind && (kind || e === k)) e++;
        const run1 = list.slice(k, e); k = e;
        if (!kind || run1.length < 2) { for (const p of run1) hsBox.append(secRow(p, false)); continue; }
        const box = el("div", {}); for (const p of run1) box.append(secRow(p, true));
        sortable(box, async (from, to) => {
          const keys = run1.map((p) => p.key); const key = keys.splice(from, 1)[0]; keys.splice(to, 0, key);
          const ref = to > 0 ? keys[to - 1] : keys[1]; const after = to > 0;
          try {
            await watchUpdates(); const upd = nextUpdate();
            const res = await hass().callWS({ type: "yadash/edit/home_sections/place", key, ref, after });
            hs.sections = [...list.slice(0, list.indexOf(run1[0])), ...keys.map((x) => run1.find((p) => p.key === x)), ...list.slice(list.indexOf(run1[0]) + run1.length)];
            refreshSoon(upd).then(reloadSections); undoToast(res.undo);
          } catch (err) { fail("Could not move.", err); reloadSections(); }
        });
        hsBox.append(box);
      }
      if (noCarousel) hsBox.append(el("div", { class: "row" }, [el("span", {}, "Media players"), detectBtn(), el("button", { class: "hd-btn", onclick: () => run(() => carouselDialog(null)) }, "Open")]));
    };
    // Top tiles: the main screen's top row (people, doors and windows, locks...), shown ones in the order tapped. The same flags as the x in edit mode and Hidden items; saved with Save (yadash/edit/top_tiles/set)
    const ttBox = el("div", {}); let tt = [], ttSel = [], ttStart = "[]";
    const setTT = (list) => { tt = list || []; ttSel = tt.filter((t) => t.shown).map((t) => t.key); ttStart = JSON.stringify(ttSel); drawTT(); };
    const drawTT = () => {
      if (!tt.length) { ttBox.replaceChildren(); return; }
      const btns = tt.map((t) => { const on = ttSel.includes(t.key);
        return el("button", { type: "button", role: "checkbox", "aria-checked": String(on), title: t.title, "aria-label": t.title + (on ? ", place " + (ttSel.indexOf(t.key) + 1) : ""),
          style: `position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:84px;min-height:60px;padding:4px;border-radius:12px;cursor:pointer;font:inherit;font-size:11px;text-align:center;--mdc-icon-size:24px;color:${on ? "#fff" : "var(--primary-text-color)"};background:${on ? "var(--primary-color)" : "transparent"};border:1.5px solid ${on ? "var(--primary-color)" : "var(--divider-color)"}`,
          onclick: () => { ttSel = on ? ttSel.filter((x) => x !== t.key) : [...ttSel, t.key]; drawTT(); } },
          [el("ha-icon", { icon: t.icon }), t.title, on ? el("span", { style: "position:absolute;top:2px;right:6px;font-size:10px;font-weight:600" }, String(ttSel.indexOf(t.key) + 1)) : null]); });
      ttBox.replaceChildren(el("div", { style: "font-weight:500" }, "Top tiles"),
        el("div", { class: "hd-sub" }, "The tiles at the top of the main screen, in the order you tap them. Tap a selected tile to hide it. The ✕ in edit mode and Hidden items do the same."),
        el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px", role: "group", "aria-label": "Top tiles" }, btns));
    };
    hsBox.replaceChildren(el("div", { class: "hd-sub" }, "Loading…"));
    Promise.all([pHs, pCar]).then(([h, car]) => { hs = h; setTT(h.top_tiles); if (car) noCarousel = !(car.players || []).length; drawSections(); }).catch(() => hsBox.replaceChildren(el("div", { class: "hd-sub" }, "Not available. Reload the page.")));
    body.append(el("details", {}, [el("summary", { style: "font-weight:500;padding:8px 0" }, "Main screen sections"),
      el("div", { class: "hd-sub", style: "margin:0 0 8px" }, "Tap a section to turn it on or off, drag the grip to change its place on the main screen, tap the gear for its settings."), ttBox, hsBox]));
    const gBox = el("div", { class: "hd-cards" });   // every room group and room, hidden ones too (the x on the dashboard hides them): one switch each
    const drawGroups = async () => {
      let gs; try { gs = applyDraftHides((await hass().callWS({ type: "yadash/edit/groups_get" })).groups); } catch (e) { gBox.replaceChildren(el("div", { class: "hd-sub" }, "Not available. Update YADASH, then restart Home Assistant.")); return; }
      const sw = (on, label, call, off, indent, locked, grp) => {
        const cb = el("input", { type: "checkbox", tabindex: "-1", style: "pointer-events:none" }); cb.checked = on; cb.disabled = !!locked;
        const flip = async () => {
          if (cb.disabled) return; const want = !cb.checked; cb.checked = want; cb.disabled = true;
          let undoView = () => {};   // the page follows the switch at once: a tile leaves / a "Showing ..." box appears; both are undone when the save fails
          if (call.type === "yadash/edit/room_hide") { if (want) undoView = showSoon(grp, label); else { const it = (S.items || []).map((z) => z.t).find((z) => z.kind === "room" && z.area === call.area_id && z.node.isConnected); if (it) undoView = hideNow(it); } }
          if (want && cancelDraftHide(call)) { undoView(); await drawGroups(); cb.disabled = false; return; }   // hidden in this draft only: the queued hide is dropped, nothing is written
          try {
            await watchUpdates(); const upd = nextUpdate(); const hk = hideKey(call);
            if (!want) { if (call.type === "yadash/edit/group_hide") { const it = (S.items || []).map((z) => z.t).find((z) => z.kind === "floors" && z.floor === call.name && z.node && z.node.isConnected); if (it) undoView = hideNow(it); } (S.hideBack = S.hideBack || {})[hk] = undoView; }   // a hide joins the draft: the page follows at once
            const rp = hass().callWS({ ...call, hidden: !want, ...(!want ? { __draft: true } : {}) }); rp.catch(() => {});
            if (!want) { await rp; await drawGroups(); return; }   // queued: no write, no refresh
            undoToast(rp.then((r) => r && r.undo, () => null), "Shown."); await rp; refreshSoon(upd).then(() => { if (want) undoView(); }); S.roomCards = {}; S.pops = {}; loadRoomCards().catch(() => {}); await drawGroups(); }
          catch (e) { dropUndo(); undoView(); cb.checked = !want; cb.disabled = false; fail("Could not save.", e); }
        };
        return el("div", { class: "row", style: "cursor:pointer;" + (indent ? "padding-left:28px" : "font-weight:500"), onclick: flip }, [cb, el("span", {}, label + (off ? " (off)" : ""))]);
      };
      gBox.replaceChildren(...gs.flatMap((g) => [sw(!g.hidden, g.name, { type: "yadash/edit/group_hide", name: g.name }, g.hidden, false, !g.rule),
        ...g.rooms.map((r) => sw(r.shown, r.name, { type: "yadash/edit/room_hide", area_id: r.area_id }, !r.shown, true, false, g.name))]));
    };
    drawGroups();
    body.append(el("details", {}, [el("summary", { style: "font-weight:500;padding:8px 0" }, "Room groups and rooms"),
      el("div", { class: "hd-sub", style: "margin:0 0 8px" }, "Tap a group or a room to switch it on or off. An x on the dashboard hides it too; it stays in this list so you can switch it back on."), gBox]));
    const hBox = el("div", { class: "hd-cards" }), hSum = el("summary", { style: "font-weight:500;padding:8px 0" }, "Hidden items");   // everything hidden with an x: groups, rooms, devices, cards, pop-up parts; one Show button each
    const KIND = { group: "Group", room: "Room", empty: "Room, hidden because it has nothing to show", device: "Device", card: "Card", part: "Pop-up part", player: "Media player", section: "Main screen section" };
    const drawHidden = async () => {
      let items; try { items = (await hass().callWS({ type: "yadash/edit/hidden_get" })).items || []; } catch (e) { hBox.replaceChildren(el("div", { class: "hd-sub" }, "Not available. Update YADASH, then restart Home Assistant.")); return; }
      hSum.textContent = "Hidden items" + (items.length ? " (" + items.length + ")" : "");
      if (!items.length) { hBox.replaceChildren(el("div", { class: "hd-sub" }, "Nothing is hidden.")); return; }
      const row = (it) => {
        const btn = el("button", { class: "hd-btn", onclick: async () => {
          btn.disabled = true;
          try { await watchUpdates(); const upd = nextUpdate(); const rp = hass().callWS(it.call); rp.catch(() => {}); undoToast(rp.then((r) => r && r.undo, () => null), "Shown."); await rp; r.remove(); refreshSoon(upd); S.roomCards = {}; S.pops = {}; loadRoomCards().catch(() => {}); drawGroups(); drawHidden(); }
          catch (e) { btn.disabled = false; fail("Could not save.", e); }
        } }, "Show");
        const r = el("div", { class: "row" }, [el("span", { class: "hd-grow" }, [it.name, el("div", { class: "hd-sub" }, KIND[it.kind] + (it.room ? " in " + it.room : ""))]), btn]); return r;
      };
      const rooms = [...new Set(items.filter((it) => it.room).map((it) => it.room))];
      const top = items.filter((it) => !it.room);
      hBox.replaceChildren(...(top.length ? [el("div", { class: "hd-sub", style: "font-weight:500;margin:8px 0 4px" }, "Main screen, groups, rooms and players"), ...top.map(row)] : []),
        ...rooms.flatMap((rm) => [el("div", { class: "hd-sub", style: "font-weight:500;margin:8px 0 4px" }, rm), ...items.filter((it) => it.room === rm).map(row)]));
    };
    drawHidden();
    const hDet = el("details", {}, [hSum, el("div", { class: "hd-sub", style: "margin:0 0 8px" }, "Everything you hid with an x in edit mode. Tap Show to bring it back."), hBox]);
    hDet.addEventListener("toggle", () => { if (hDet.open) drawHidden(); });   // read again on every open: a hide undone in Home Assistant meanwhile shows at once
    if (hass().user.is_admin) body.append(customPopupsSettings());
    body.append(hDet);
    const panel = modal("Settings", "Settings for the whole dashboard. Rooms, main screen sections and pop-ups have their own: tap them.", body, [
      el("button", { class: "hd-btn warn", title: "Reset everything", onclick: async () => {
        const pv = await hass().callWS({ type: "yadash/edit/reset_all", preview: true });
        const r = await confirmDialog("Reset everything?", "Everything goes back to automatic (the name and address of the dashboard stay). Custom cards are kept unless you select the checkbox:", pv.resets, pv.cards ? "Also remove the " + pv.cards + " custom card" + (pv.cards === 1 ? "" : "s") : null);
        if (r) {
          let res; const upd = nextUpdate();
          try { res = await hass().callWS({ type: "yadash/edit/reset_all", remove_cards: r.check }); }
          catch (e) { fail("Could not reset. Try again.", e); return; }
          try { closeDialog(true); } catch (e) { console.warn("YADASH edit: close after reset", e); }
          try { setEdit(false); } catch (e) { console.warn("YADASH edit: leave edit after reset", e); }   // leave edit mode first: the reload below must not be able to block it
          try { if (res && res.undo) undoToast(res.undo); } catch (e) { console.warn("YADASH edit: undo toast", e); }
          try { refreshSoon(upd); S.roomCards = {}; S.pops = {}; await loadRoomCards(); } catch (e) { console.warn("YADASH edit: reload after reset", e); }
        } } }, "Reset everything"),
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => {
        const data = {}; for (const k of Object.keys(forms)) if (JSON.stringify(forms[k].data) !== starts[k]) data[k] = forms[k].data;
        const ttMsg = JSON.stringify(ttSel) !== ttStart ? { type: "yadash/edit/top_tiles/set", sections: ttSel.slice() } : null;   // the Top tiles picker changed
        if (ttMsg && !Object.keys(data).length) { save(ttMsg, panel); return; }
        Object.keys(data).length ? (S.setCache = null, save({ type: "yadash/edit/settings/set", data }, panel, ttMsg).then((ok) => { if (ok) hass().callWS({ type: "yadash/edit/settings/get" }).then((x) => { S.setCache = x; }).catch(() => {}); return ok; })) : closeDialog();
      } }, "Save")]);    sMark("shown");
    if (cached) pD.then((fresh) => { if (JSON.stringify(fresh) === JSON.stringify(cached)) { sMark("refreshed (unchanged)"); return; } for (const sec of fresh.sections || []) { const f = forms[sec.key]; if (f && JSON.stringify(f.data) === starts[sec.key]) { const skip = sec.key === "style" ? (hass()?.themes?.darkMode ? "background_preset" : "background_dark_preset") : sec.key === "tabs" ? "tab_domains" : null; f.schema = sec.schema.filter(sc => sc.name !== skip); f.data = { ...sec.data }; starts[sec.key] = JSON.stringify(f.data); } } sMark("refreshed"); }).catch(() => {});
  }

  const maUsed = () => Object.values(hass().entities || {}).some((e) => e && e.platform === "music_assistant");   // Detect speakers only exists with Music Assistant (as the server's ma_in_use)
  const detectBtn = () => maUsed() ? el("button", { class: "hd-btn", title: "Links each Music Assistant player to its speaker and fills in the empty settings. Settings you changed are kept.", onclick: detectSpeakers }, "Link speakers") : null;
  function detectText(r) {   // the Detect speakers result in plain sentences: per player what it is linked to and how
    if (!r.ma) return "Music Assistant is not in use, so there is nothing to link.";
    const nm = (e) => ((hass().states[e] || {}).attributes || {}).friendly_name || e;
    const links = Object.entries(r.links || {}), out = [];
    for (const [e, l] of links) {
      if (!l.speaker || l.speaker === e) out.push(nm(e) + ": uses the Music Assistant player " + nm(l.ma) + ".");
      else out.push(nm(e) + ": " + (l.how_text || "linked") + " to " + nm(l.speaker) + (l.ma && l.ma !== e ? ", music through " + nm(l.ma) : "") + ".");
    }
    for (const e of r.unlinked || []) out.push(nm(e) + ": no Music Assistant player found, so it stays a separate player.");
    if (r.ma_has_sonos === false && links.some(([, l]) => l.platform === "sonos")) out.push("Music Assistant is not linked to Sonos, so it plays on the Sonos speakers through AirPlay.");
    return (out.length ? "" : "No music players found. ") + out.join("\n");
  }
  async function detectSpeakers() {   // links every Music Assistant player to the speaker of the same room / id (server side), says what it found
    const say = (m) => { const t = el("div", { class: "hd-toast", style: "white-space:pre-line;max-width:min(560px,90vw);text-align:left" }, m); document.body.append(t); setTimeout(() => t.remove(), Math.min(15000, 4500 + m.length * 40)); };
    try { say(detectText(await hass().callWS({ type: "yadash/edit/players/detect" }))); }
    catch (e) { say("Could not detect the speakers: " + (e.message || e.code || e)); }
  }
  async function carouselDialog(area) {   // one carousel: the Home one (area null) or a room pop-up's
    const d = await hass().callWS({ type: "yadash/edit/carousel/get", ...(area ? { area_id: area } : {}) });
    const f = await form("carousel", d); let start = JSON.stringify(f.data);
    f.schema = f.schema.filter((sc) => !["players", "hidden_players", "reset"].includes(sc.name));   // the players (shown / hidden) are the list below, not fields; Reset is a link
    const allSch = f.schema, selVis = () => { f.schema = allSch.filter((sc) => sc.name !== "select_entity" || f.data.behaviour === "select"); };   // the select helper is only asked for with Follow a select helper (a stored value is kept)
    let list = (f.data.players || d.players.map((p) => p.entity)).slice(); const cand = d.candidates || [], hid = new Set([...(f.data.hidden_players || []), ...cand.filter((c) => c.hidden).map((c) => c.entity)]); f.data = { ...f.data, players: list.slice(), hidden_players: [...hid] }; start = JSON.stringify(f.data);   // after the list is filled in: Save without a change writes nothing
    selVis(); f.addEventListener("value-changed", () => selVis());
    const known = Object.fromEntries((d.known || []).map((k) => [k.value, k.label]));
    const txt = (v) => v == null || v === "null" || v === "None" ? "" : String(v);   // a missing name never shows as "null"
    const baseOf = (e) => (txt((d.players.find((p) => p.entity === e) || {}).name) || txt(known[e]) || e).replace(/^(.*\S.*?)\s*\(([^()]+)\)$/, (m, a, r) => a.includes(r.trim()) ? a : m);   // "Sonos Eetkamer (Eetkamer)": the room twice, just the name
    const everyone = () => { const out = []; for (const e of [...list, ...cand.map((c) => c.entity), ...(d.known || []).map((k) => k.value), ...hid]) if (e && !out.includes(e)) out.push(e); return out; };   // every player the dashboard knows: one list, the switch says which are in this carousel
    const nameOf = (e) => { const n = baseOf(e); return everyone().filter((x) => baseOf(x) === n).length > 1 ? n + " (" + e + ")" : n; };   // two players with one name: add the entity id
    const pickOpts = (d.known || []).map((k) => ({ value: k.value, label: txt(k.label) || k.value })).map((k, _, a) => a.filter((x) => x.label === k.label).length > 1 ? { ...k, label: k.label + " (" + k.value + ")" } : k);
    const auto = (d.auto && d.auto.players) || [];
    const box = el("div", { class: "hd-cards" });
    const hid0 = new Set(hid);   // hidden when the dialog opened
    const commit = () => { f.data = { ...f.data, players: list.slice(), hidden_players: [...hid] }; if (f.data.main && !list.includes(f.data.main) && f.data.main === (JSON.parse(start).main || "")) f.data.main = list[0] || ""; draw(); };   // the main player taken out of the list: the first one is main now (else the save puts it back)
    const shownSwitch = (e) => { const sw = document.createElement("ha-switch"); sw.checked = list.includes(e) && !hid.has(e); sw.disabled = hid.has(e); sw.title = hid.has(e) ? "Hidden everywhere. Turn on \"Show this player\" in its settings." : "Show this player in this carousel"; sw.addEventListener("change", () => { list = list.filter((x) => x !== e); if (sw.checked) list.push(e); commit(); }); return sw; };   // on: in this carousel (at the end); off: out of it
    const cogBtn = (e) => el("button", { class: "hd-btn", title: "Settings of this player (shared by every carousel that shows it)", "aria-label": "Settings of " + nameOf(e), style: "padding:4px;--mdc-icon-size:20px", onclick: () => run(() => playerDialog({ entity: e })) }, [el("ha-icon", { icon: "mdi:cog" })]);
    function draw() {   // Main player: the players of this list by their names here (the entity picker shows two "Living room" alike)
      const mains = [...list, ...cand.filter((c) => !c.hidden && !hid.has(c.entity) && !list.includes(c.entity)).map((c) => c.entity), ...(f.data.main && !list.includes(f.data.main) && !cand.some((c) => c.entity === f.data.main) ? [f.data.main] : [])];   // any shown player can be main (it joins the list)
      f.schema = f.schema.map((sc) => sc.name === "main" ? { ...sc, selector: { select: { mode: "dropdown", options: mains.map((e) => ({ value: e, label: nameOf(e) })) } } } : sc);
      const on = list.filter((e) => !hid.has(e)), all = everyone(), off = all.filter((e) => !on.includes(e) && !hid.has(e)), gone = all.filter((e) => hid.has(e));
      const nameEl = (e) => el("span", { style: "cursor:pointer;display:flex;align-items:center;gap:4px", title: "Settings of this player (shared by every carousel that shows it)", onclick: () => run(() => playerDialog({ entity: e })) }, [nameOf(e)]);
      box.replaceChildren(el("div", { style: "font-weight:500" }, "Players"),
        el("div", { class: "hd-sub", style: "margin-bottom:4px" }, "Switch a player on to show it in this carousel. Drag to change the order. Tap the gear for that player's settings."),
        ...(cand.some((c) => c.new) ? [el("div", { class: "hd-sub", style: "margin-bottom:4px;color:var(--primary-color)" }, "New player found: " + cand.filter((c) => c.new).map((c) => c.name || c.entity).join(", ") + ". It was added automatically; save to keep it in your list.")] : []),
        ...on.map((e, i) => el("div", { class: "row" }, [el("span", { class: "hd-num", style: "flex:none;width:1.4em;color:var(--secondary-text-color)" }, String(i + 1)), on.length > 1 ? grip() : null, nameEl(e), el("span", { class: "hd-grow" }), cogBtn(e), shownSwitch(e)])),
        ...off.map((e) => el("div", { class: "row", style: "opacity:.6" }, [el("span", { style: "flex:none;width:1.4em" }, ""), nameEl(e), el("span", { class: "hd-grow" }), cogBtn(e), shownSwitch(e)])),   // not in this carousel: greyed, no number, no handle
        ...gone.map((e) => el("div", { class: "row", style: "opacity:.45" }, [el("span", { style: "flex:none;width:1.4em" }, ""), nameEl(e), el("span", { class: "hd-sub", style: "margin-left:6px" }, "hidden everywhere"), el("span", { class: "hd-grow" }), cogBtn(e), shownSwitch(e)])),
        ...(on.length ? [] : [el("div", { class: "hd-sub" }, "No players: the carousel shows nothing.")]));   // replaceChildren(null) would print "null"
      if (area) box.append(el("a", { role: "button", tabindex: "0", style: QUIET, title: "The room shows all its players again, as at the start.", onclick: armed("Tap again to reset", () => save({ type: "yadash/edit/carousel/set", area_id: area, data: { ...JSON.parse(start), reset: true } }, panel)) }, "Reset players")); 
      if (!sameVal(list, auto)) box.append(el("a", { role: "button", tabindex: "0", style: QUIET, onclick: () => { list = auto.slice(); commit(); } }, "Reset to automatic: players"));
      if (list.length > 1) sortable(box, (from, to) => { list.splice(to, 0, list.splice(from, 1)[0]); commit(); });
    }
    draw();
    const rows = box;
    const panel = modal(area ? "Media players: " + (txt(d.name) || area) : "Main screen carousel",
      area ? "The players of this room. Two or more players: you swipe between them. One player: just its card." : "The players at the top of the main screen. You swipe between them. Rooms have their own. Players under \"Show on the main screen while playing\" appear only while they play and nothing here plays.",
      el("div", {}, [f, rows]), [
      el("button", { class: "hd-btn", title: "Every player the dashboard knows", onclick: () => run(() => formDialog("media")) }, "All media players"),
      detectBtn(),
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => JSON.stringify(f.data) === start ? closeDialog() : save({ type: "yadash/edit/carousel/set", ...(area ? { area_id: area } : {}), data: payload() }, panel) }, "Save")]);
    function payload() {   // only hidden / shown again: send no player list and no main player, so the stored ones (or automatic) stay as they are and a shown player comes back in its place
      const s0 = JSON.parse(start), data = { ...f.data };
      const kept = list.filter((e) => !hid.has(e) && !hid0.has(e)), kept0 = (s0.players || []).filter((e) => !hid.has(e));
      const back = list.filter((e) => hid0.has(e) && !hid.has(e) && !auto.includes(e)), newMain = data.main && data.main !== s0.main;   // a player switched back on that the automatic list does not hold, or a new main player: the list is sent as shown
      if (JSON.stringify(kept) === JSON.stringify(kept0) && !back.length && !newMain) { delete data.players; if (data.main === s0.main) delete data.main; }
      else if (back.length || newMain) data.players = list.filter((e) => !hid.has(e));
      return data;
    }
  }

  async function playerDialog(t) {
    const d = await hass().callWS({ type: "yadash/edit/player/get", entity_id: t.entity });
    const f = await form("player", d); const start = JSON.stringify(f.data);
    const call = (x) => save({ type: "yadash/edit/player/set", entity_id: t.entity, ...x }, panel);
    let body = f;
    if (f.schema.some((sc) => sc.name === "input_icon")) {   // the icon of the input button: a row of icon buttons, not a dropdown (same stored value input_icon)
      f.schema = f.schema.filter((sc) => sc.name !== "input_icon");
      const ICONS = [["", "Automatic", "mdi:auto-fix"], ["tv", "TV", "mdi:hdmi-port"], ["record", "Record player", "mdi:album"], ["cd", "CD player", "mdi:disc-player"], ["radio", "Radio", "mdi:radio"], ["game", "Game console", "mdi:controller"], ["computer", "Computer", "mdi:laptop"], ["phone", "Phone", "mdi:cellphone"], ["microphone", "Microphone", "mdi:microphone"], ["input", "Generic input", "mdi:import"]];
      const row = el("div", { style: "display:flex;flex-wrap:wrap;gap:8px;margin-top:6px", role: "radiogroup", "aria-label": "Icon for the input button" });
      const was = JSON.parse(start).input_icon || "";
      const srcs = [t.entity, f.data.fav_sonos_entity].map((x) => x && hass().states[x]).filter(Boolean).flatMap((o) => o.attributes.source_list || []);
      const found = srcs.find((v) => /^(tv|hdmi.*|line[- _]?in.*|optical.*|analog.*|aux.*|phono)$/i.test(String(v).trim()));   // as the engine (engine/options.py INPUT_RE)
      const autoKey = !found ? "input" : /^(tv|hdmi)/i.test(found) ? "tv" : /^phono/i.test(found) ? "record" : "input";   // what Automatic gives now
      const autoItem = () => ICONS.find((x) => x[0] === autoKey);
      const drawIcons = () => row.replaceChildren(...ICONS.map(([v, l, ic0]) => { const on = (f.data.input_icon || "") === v, soft = !f.data.input_icon && v === autoKey; const ic = v === "" ? autoItem()[2] : ic0;   // Automatic shows the icon it gives now
        return el("button", { type: "button", role: "radio", "aria-checked": String(on), title: l, "aria-label": l, style: `display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:72px;min-height:56px;padding:4px;border-radius:12px;cursor:pointer;font:inherit;font-size:11px;--mdc-icon-size:24px;color:var(--primary-text-color);background:${on ? "var(--primary-color)" : "transparent"};${on ? "color:#fff;" : ""}border:1.5px ${soft ? "dashed" : "solid"} ${on || soft ? "var(--primary-color)" : "var(--divider-color)"}${soft ? ";background:color-mix(in srgb,var(--primary-color) 22%,transparent)" : ""}`, ...(soft ? { "data-auto-pick": "1", title: l + " (in use, automatic)" } : {}),
          onclick: () => { const nd = { ...f.data }; if (v) nd.input_icon = v; else if (was) nd.input_icon = null; else delete nd.input_icon; f.data = nd; drawIcons(); } }, [el("ha-icon", { icon: ic }), v === "" ? "Automatic: " + autoItem()[1] : l]); }));
      drawIcons();
      body = el("div", {}, [f, el("div", { style: "font-weight:500;margin-top:12px" }, "Icon for the input button"), el("div", { class: "hd-sub" }, "The icon of the input button on the player card. Automatic: a television for TV and HDMI, a record player for phono, a plug for the others."), row]);
    }
    const st = hass().states[t.entity], tv = st && (st.attributes.device_class === "tv" || /^(media_player\.)?.*apple_?tv/i.test(t.entity));
    if (window.__amcAutoNative && !tv) { const an = window.__amcAutoNative(hass(), t.entity); if (an) body = el("div", {}, [body, an]); }   // "When the other speakers leave" (advanced-media-card.js): saved on the server at once, per Music Assistant player
    if (window.__amcArtCache && !tv) body = el("div", {}, [body, window.__amcArtCache(hass())]);   // the album art cache of the music cards (advanced-media-card.js): size limit, size now, Clear; saved at once for all of them
    const panel = modal(d.name, kindSub(t.entity), body, [
      el("button", { class: "hd-btn warn", onclick: armed("Tap again to remove", () => call({ remove: true })) }, "Remove"),
      detectBtn(),
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => JSON.stringify(f.data) === start ? closeDialog() : call({ data: f.data }) }, "Save")]);
  }

  async function talkDialog(t) {   // a room's talk field: show it or not, its text, the speakers; the quick phrases are the player's (Talk presets)
    const d = await hass().callWS({ type: "yadash/edit/talk/get", area_id: t.area });
    const f = await form("room_talk", d); const start = JSON.stringify(f.data);
    const call = (x) => save({ type: "yadash/edit/talk/set", area_id: t.area, ...x }, panel);
    const body = el("div", {}, [f, autoRow(f),
      el("div", { style: "display:flex;gap:8px;flex-wrap:wrap;margin-top:8px" }, [
        el("button", { class: "hd-btn", onclick: () => run(() => presetsDialog(t.entity)) }, "Presets"),
        el("button", { class: "hd-btn", onclick: () => run(() => playerDialog({ entity: t.entity })) }, "Player settings")])]);
    const panel = modal("Announce field: " + d.name, "Type a message under the media player and it is spoken.", body, [
      d.customised ? el("button", { class: "hd-btn warn", onclick: () => call({ reset: true }) }, "Reset") : null,
      el("span", { class: "hd-grow" }), el("button", { class: "hd-btn", onclick: closeDialog }, "Cancel"),
      el("button", { class: "hd-btn primary", onclick: () => JSON.stringify(f.data) === start ? closeDialog() : call({ data: f.data }) }, "Save")]);
  }

  function helpDialog() {   // the ? button in the bar: how editing works, short lines. Opens as a normal dialog (the bar and .hd-modal are ignored by the pop-up outside-tap close)
    const rows = [
      ["mdi:gesture-tap", "Tap an item", "Opens its settings. A room or pop-up tile opens its pop-up."],
      ["mdi:cursor-move", "Hold and drag", "Moves it: tiles inside their group, rooms between groups, cards inside a pop-up."],
      ["mdi:close", "x on an item", "Hides a room tile, a group heading or a main screen tile. Tap Undo to bring it back."],
      ["mdi:cog-outline", "Settings", "The lists of groups, rooms and hidden items, and the settings for the whole dashboard."],
      ["mdi:undo", "Undo", "Shows after a change or reset: tap it to put things back."],
      ["mdi:restore", "Reset everything", "In Settings. Everything goes back to automatic and edit mode closes. Custom cards stay unless you select the checkbox."],
      ["mdi:close-circle-outline", "Cancel", "Discards every change made since you entered edit mode."],
      ["mdi:check", "Done", "Keeps the changes and leaves edit mode."]];
    const panel = modal("How editing works", null, el("div", { style: "display:flex;flex-direction:column;gap:12px" }, rows.map(([ic, h, t]) =>
      el("div", { style: "display:flex;gap:12px;align-items:flex-start" }, [el("ha-icon", { icon: ic, style: "flex:none;--mdc-icon-size:22px;opacity:.7" }),
        el("div", {}, [el("div", { style: "font-weight:500" }, h), el("div", { class: "hd-sub" }, t)])]))),
      [el("button", { class: "hd-btn primary", onclick: () => closeDialog() }, "Close")]);
    return panel;
  }
  return { headingDialog, graphDialog, playerDialog, hideCard, helpDialog, pickType, popupDialog, homeSectionDialog, cardDialog, groupDialog, roomDialog, settingsDialog, popCardDialog, editCard, entityDialog, talkDialog, carouselDialog, presetsDialog, formDialog };
};
