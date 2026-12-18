"""Domain tabs: extra views after Home, one per entity domain (Lights, Switches, Sensors ...), split in groups.

Sensors, binary sensors, covers and media players are grouped by device class, the other domains by room.
Every entity of the domain is listed, also the hidden ones: hidden in Home Assistant (hidden_by) or hidden in a
YADASH room (hidden, hidden_devices). Hidden tiles are slightly dimmed. Switchable domains get a master switch for
the whole tab and one per group (custom:yadash-master-card); these switch only the entities that are not hidden.
Settings entities (entity_category) and the entities of YADASH itself are left out."""
from __future__ import annotations

from typing import Any

from .backgrounds import current, view_background
from .discovery import area_entities_cached, registry_map_cached

# domain -> (tab title, icon), in the default tab order
DOMAINS: dict[str, tuple[str, str]] = {
    "light": ("Lights", "mdi:lightbulb-group"), "switch": ("Switches", "mdi:toggle-switch"), "fan": ("Fans", "mdi:fan"),
    "cover": ("Covers", "mdi:window-shutter"), "climate": ("Climate", "mdi:thermostat"), "media_player": ("Media", "mdi:speaker"),
    "lock": ("Locks", "mdi:lock"), "vacuum": ("Vacuums", "mdi:robot-vacuum"), "sensor": ("Sensors", "mdi:gauge"),
    "binary_sensor": ("Binary sensors", "mdi:checkbox-marked-circle-outline"), "camera": ("Cameras", "mdi:cctv"),
    "input_boolean": ("Toggles", "mdi:toggle-switch-outline"),
}
BY_CLASS = {"sensor", "binary_sensor", "cover", "media_player"}   # grouped by device class; the others by room
SWITCHABLE = {"light", "switch", "fan", "input_boolean"}   # a master switch per tab and per group
OTHER = "\x00other"   # group key of the switches that do not power anything
HIDDEN_STYLE = ":host { opacity: .6; }"
CAM_REFRESH = 10   # s between camera pictures on the Cameras tab (HA's own picture card refreshes every 10 s too)   # bundled card_styles (`styles` option)


def hidden_entities(snap: dict[str, Any], rooms: dict[str, dict]) -> set[str]:
    """Entities the dashboard hides: hidden in Home Assistant (unless a room shows it on purpose) or hidden in a YADASH room."""
    reg = registry_map_cached(snap)
    out = {e for e, r in reg.items() if r.get("hidden_by")}
    for area, ents in area_entities_cached(snap).items():
        room = rooms.get(area) or {}
        out -= set(room.get("show_hidden") or [])
        hid, hd = set(room.get("hidden") or []), set(room.get("hidden_devices") or [])
        out |= {e for e in ents if e in hid or (reg.get(e) or {}).get("device_id") in hd}
    return out


def _area_of(snap: dict[str, Any]) -> dict[str, str]:
    return {e: a for a, ents in area_entities_cached(snap).items() for e in ents}


def domain_views(snap: dict[str, Any], P: dict[str, Any]) -> list[dict]:
    G = P["general"]
    if not G.get("domain_tabs"):
        return []
    st, reg = snap["states"], registry_map_cached(snap)
    hidden = hidden_entities(snap, P.get("rooms") or {})
    area_of = _area_of(snap)
    area_name = {a["area_id"]: a.get("name") or a["area_id"] for a in snap.get("areas", [])}
    pw_of: dict[str, list[str]] = {}   # device id -> its power sensors (W)
    for e in sorted(st):
        a = st[e].get("attributes", {})
        if e.startswith("sensor.") and a.get("device_class") == "power" and a.get("unit_of_measurement") in ("W", "kW"):
            d = (reg.get(e) or {}).get("device_id")
            if d: pw_of.setdefault(d, []).append(e)
    def power(e):   # the load (power through the switch), not the plug's own use (*_device_power, only when there is no other):
        if dom not in SWITCHABLE: return None   # sensor.<same name>_power first, then a sensor of the same device named like the switch, then the others
        obj = e.split(".", 1)[1]; q = "sensor." + obj + "_power"
        ps = sorted(set(pw_of.get((reg.get(e) or {}).get("device_id")) or []) | ({q} if st.get(q, {}).get("attributes", {}).get("device_class") == "power" else set()),
                    key=lambda p: (p.endswith("_device_power"), p != q, not p.split(".", 1)[1].startswith(obj), p))
        return ps[0] if ps else None
    name = lambda e: st[e].get("attributes", {}).get("friendly_name") or e
    def is_power(e):   # a switch that powers something: outlet class, a power sensor, or plug / socket / outlet / light / lamp in its name
        n = (name(e) + " " + e).lower()
        return st[e].get("attributes", {}).get("device_class") == "outlet" or bool(power(e)) or any(w in n for w in ("plug", "socket", "outlet", "stekker", "stopcontact", "light", "lamp"))
    wraps = [(r.get("device_id"), e.split(".", 1)[1]) for e, r in reg.items() if r.get("platform") == "switch_as_x"]
    def wrapped(e):   # hidden by its integration and a switch_as_x entity on the same device (or with the same name when there is no device)
        r = reg.get(e) or {}
        if r.get("hidden_by") != "integration": return False
        d, obj = r.get("device_id"), e.split(".", 1)[1]
        return any((d and wd == d) or (not d and wo == obj) for wd, wo in wraps)
    views = []
    for dom in G.get("tab_domains") or []:
        if dom not in DOMAINS:
            continue
        ents = [e for e in st if e.split(".", 1)[0] == dom and not (reg.get(e) or {}).get("entity_category") and (reg.get(e) or {}).get("platform") != "yadash"]
        if dom == "switch":   # switches of real devices only (owner 2026-12-09): no helpers, templates or groups without a device, no service devices (an integration's own "device")
            svc = {d["id"] for d in snap.get("devices") or [] if d.get("entry_type") == "service" or ("model" in d and not d.get("model") and not d.get("macs"))}   # also a device an integration makes up (Stateful Scenes: one per scene): no model and no hardware address (a child device has neither field and stays)
            ents = [e for e in ents if (reg.get(e) or {}).get("device_id") and (reg.get(e) or {}).get("device_id") not in svc]
        if dom == "switch":   # a switch shown as a fan / light / cover ... (HA "Show as", switch_as_x): the wrapper has its own tab, the switch stays off
            ents = [e for e in ents if not wrapped(e)]
        if not ents:
            continue
        groups: dict[str, list[str]] = {}
        for e in sorted(ents, key=lambda x: name(x).lower()):
            if dom in BY_CLASS:
                dc = st[e].get("attributes", {}).get("device_class")
                g = dc.replace("_", " ").capitalize() if dc else ""
                if dom == "sensor" and g and st[e].get("attributes", {}).get("state_class") in ("total", "total_increasing"):
                    g += " totals"   # counters (daily, monthly, lifetime): their own group, folded at first (yadash-fold.js: keys ending in -totals)
            elif dom == "switch" and not is_power(e):
                g = OTHER   # settings and feature switches: one group at the end, no master switch
            else:
                g = area_name.get(area_of.get(e), "")
            groups.setdefault(g, []).append(e)
        rest = "Other" if dom in BY_CLASS else "No room"
        order = sorted((g for g in groups if g and g != OTHER), key=str.lower) + [g for g in ("", OTHER) if g in groups]
        main = [e for e in ents if e not in hidden and e not in groups.get(OTHER, [])]
        title, icon = DOMAINS[dom]
        secs = []
        if dom == "camera":   # pictures, not buttons: a still that refreshes every 10 s; tap = more-info (the live view). One per row on a phone, up to 3 on a wide screen
            snapcard = "camera-snapshot-card" in (snap.get("cards") or [])
            cam = lambda e: ({"type": "custom:camera-snapshot-card", "entity": e, "name": name(e), "interval": CAM_REFRESH} if snapcard else   # noqa: E731
                             {"type": "picture-entity", "entity": e, "camera_view": "auto", "show_state": False, "show_name": True}) | {"tap_action": {"action": "more-info"}, "grid_options": {"columns": 12}}
            secs = [{"type": "grid", "column_span": min(3, G["max_columns"]), "cards": [{"type": "heading", "heading": g or rest},
                     *({**cam(e), **({"styles": HIDDEN_STYLE} if e in hidden else {})} for e in groups[g])]} for g in order]
            order = []
        from .generator import fold_head, FOLD_CSS, FLOORC   # (lazy: the generator imports this module)
        import re as _re
        fk = lambda g: "f-d-" + _re.sub(r"[^a-z0-9]+", "-", (dom + " " + g).lower()).strip("-")   # noqa: E731  fold key per tab and group
        allc = ({"type": "custom:yadash-master-card", "button": True, "name": "All " + title.lower(), "icon": icon, "entities": main, "power": sorted({power(e) for e in main if power(e)})}
                if dom in SWITCHABLE and len(order) > 1 else None)   # the whole tab: a button on the search field's line
        for g in order:
            label = "Other switches" if g == OTHER else g or rest
            on = [e for e in groups[g] if e not in hidden]
            allb = ([{"type": "custom:yadash-master-card", "button": True, "name": "All", "icon": icon, "entities": on, "power": sorted({power(e) for e in on if power(e)})}]
                    if dom in SWITCHABLE and len(on) > 1 and g != OTHER and dom != "camera" else [])   # the group's switch: the first button of the group, the same size as the others
            head = fold_head(fk(label), icon, FLOORC[order.index(g) % len(FLOORC)], label, len(groups[g]))
            tiles = [{**({"type": "custom:yadash-master-card", "name": name(e), "icon": st[e].get("attributes", {}).get("icon") or {"light": "mdi:lightbulb", "fan": "mdi:fan", "switch": "mdi:power-socket-eu"}.get(dom, "mdi:toggle-switch"), "entities": [e], "power": [power(e)], "grid_options": {"columns": 6}}
                         if power(e) else {"type": "tile", "entity": e}), **({"styles": HIDDEN_STYLE} if e in hidden else {})} for e in groups[g]]
            for t_ in tiles: t_.pop("grid_options", None)
            body = [{"type": "grid", "columns": 2, "square": False, "cards": allb + tiles}]
            if dom in ("sensor", "binary_sensor"):   # per device (owner 2026-12-10): a device with 2+ sensors here gets a sub-heading and short names; single ones stay together on top with their full name
                devs: dict[str, list[int]] = {}
                for i, e in enumerate(groups[g]): devs.setdefault((reg.get(e) or {}).get("device_id") or "", []).append(i)
                dname = {d["id"]: d.get("name_by_user") or d.get("name") or "" for d in snap.get("devices") or []}
                multi = [d for d, ix in devs.items() if d and len(ix) > 1 and dname.get(d)]
                if multi:
                    singles = [tiles[i] for d, ix in devs.items() if d not in multi for i in ix]
                    body = [{"type": "grid", "columns": 2, "square": False, "cards": singles}] if singles else []
                    for d in sorted(multi, key=lambda d: dname[d].lower()):
                        dn = dname[d]
                        def short(e, dn=dn):
                            n = name(e); return n[len(dn):].strip(" -·:") if n.lower().startswith(dn.lower() + " ") else n
                        body += [{"type": "heading", "heading": dn, "heading_style": "subtitle"},
                                 {"type": "grid", "columns": 2, "square": False, "cards": [{**tiles[i], "name": short(groups[g][i])} if tiles[i].get("type") == "tile" else tiles[i] for i in devs[d]]}]
            secs.append({"type": "vertical-stack", "cards": [head, {"type": "vertical-stack", "cards": body, "styles": FOLD_CSS % fk(label)}]})   # one group: the heading as on the home page (a tap folds it) over its buttons
        if dom == "camera": view = {"type": "sections", "title": title, "path": "d-" + dom.replace("_", "-"), "icon": icon, "max_columns": G["max_columns"], "sections": secs}
        else:   # masonry: each column stacks its groups without the gaps a sections view leaves next to a long list; a search field first
            cards = [{"type": "custom:yadash-tab-search", **({"all": allc} if allc else {})}] + [c for x in secs for c in (x["cards"] if x.get("type") == "grid" else [x])]
            view = {"type": "masonry", "title": title, "path": "d-" + dom.replace("_", "-"), "icon": icon, "cards": cards}
        bg, bg_modes = view_background(G)   # an old preset gets its new look; a second one for dark mode
        if bg: view["background"] = bg
        if G.get("theme") and G["theme"] != "none": view["theme"] = G["theme"]
        from .assets import styles_pass
        styles_pass(view)   # card_mod -> styles, as on the home page (the group headings)
        if snap.get("admins"): view["visible"] = [{"user": u} for u in snap["admins"]]   # the tab shows for administrators only (owner 2026-12-18)
        views.append(view)
    return views
