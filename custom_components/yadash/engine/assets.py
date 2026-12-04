"""Fixed card styles, icons and look tables (ported from scripts/gen_dash.py; no entity ids, no names)."""
import json
import re

PET_TPL=("{% set ns = namespace(p=false) %}{% for e in A %}{% set s = states[e] %}"
         "{% if s and (s.state == 'on' or (s.state == 'off' and (now() - s.last_changed).total_seconds() < 300)) %}{% set ns.p = true %}{% endif %}{% endfor %}{{ ns.p }}")   # now(): re-rendered every minute
MDI_PATH={"mdi:window-open-variant":"M21 20V2H3V20H1V23H23V20M19 4V11H17V4M5 4H7V11H5M5 20V13H7V20M9 20V4H15V20M17 20V13H19V20Z","mdi:door-open":"M12,3C10.89,3 10,3.89 10,5H3V19H2V21H22V19H21V5C21,3.89 20.11,3 19,3H12M12,5H19V19H12V5M5,11H7V13H5V11Z","mdi:washing-machine":"M14.83,11.17C16.39,12.73 16.39,15.27 14.83,16.83C13.27,18.39 10.73,18.39 9.17,16.83L14.83,11.17M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M7,4A1,1 0 0,0 6,5A1,1 0 0,0 7,6A1,1 0 0,0 8,5A1,1 0 0,0 7,4M10,4A1,1 0 0,0 9,5A1,1 0 0,0 10,6A1,1 0 0,0 11,5A1,1 0 0,0 10,4M12,8A6,6 0 0,0 6,14A6,6 0 0,0 12,20A6,6 0 0,0 18,14A6,6 0 0,0 12,8Z",
          "mdi:microwave":"M4,5A2,2 0 0,0 2,7V17A2,2 0 0,0 4,19H20A2,2 0 0,0 22,17V7A2,2 0 0,0 20,5H4M4,7H16V17H4V7M19,7A1,1 0 0,1 20,8A1,1 0 0,1 19,9A1,1 0 0,1 18,8A1,1 0 0,1 19,7M13,9V15H15V9H13M19,11A1,1 0 0,1 20,12A1,1 0 0,1 19,13A1,1 0 0,1 18,12A1,1 0 0,1 19,11Z",
          "mdi:dishwasher":"M18,2H6A2,2 0 0,0 4,4V20A2,2 0 0,0 6,22H18A2,2 0 0,0 20,20V4A2,2 0 0,0 18,2M10,4A1,1 0 0,1 11,5A1,1 0 0,1 10,6A1,1 0 0,1 9,5A1,1 0 0,1 10,4M7,4A1,1 0 0,1 8,5A1,1 0 0,1 7,6A1,1 0 0,1 6,5A1,1 0 0,1 7,4M18,20H6V8H18V20M14.67,15.33C14.69,16.03 14.41,16.71 13.91,17.21C12.86,18.26 11.15,18.27 10.09,17.21C9.59,16.71 9.31,16.03 9.33,15.33C9.4,14.62 9.63,13.94 10,13.33C10.37,12.5 10.81,11.73 11.33,11L12,10C13.79,12.59 14.67,14.36 14.67,15.33",
          "mdi:stove":"M6,14H8L11,17H9L6,14M4,4H5V3A1,1 0 0,1 6,2H10A1,1 0 0,1 11,3V4H13V3A1,1 0 0,1 14,2H18A1,1 0 0,1 19,3V4H20A2,2 0 0,1 22,6V19A2,2 0 0,1 20,21V22H17V21H7V22H4V21A2,2 0 0,1 2,19V6A2,2 0 0,1 4,4M18,7A1,1 0 0,1 19,8A1,1 0 0,1 18,9A1,1 0 0,1 17,8A1,1 0 0,1 18,7M14,7A1,1 0 0,1 15,8A1,1 0 0,1 14,9A1,1 0 0,1 13,8A1,1 0 0,1 14,7M20,6H4V10H20V6M4,19H20V12H4V19M6,7A1,1 0 0,1 7,8A1,1 0 0,1 6,9A1,1 0 0,1 5,8A1,1 0 0,1 6,7M13,14H15L18,17H16L13,14Z",
          "mdi:tumble-dryer":"M6,2H18A2,2 0 0,1 20,4V20A2,2 0 0,1 18,22H6A2,2 0 0,1 4,20V4A2,2 0 0,1 6,2M7,4A1,1 0 0,0 6,5A1,1 0 0,0 7,6A1,1 0 0,0 8,5A1,1 0 0,0 7,4M10,4A1,1 0 0,0 9,5A1,1 0 0,0 10,6A1,1 0 0,0 11,5A1,1 0 0,0 10,4M12,8A6,6 0 0,0 6,14A6,6 0 0,0 12,20A6,6 0 0,0 18,14A6,6 0 0,0 12,8M8.11,10.5H10C9.76,11.88 10,12.67 10.58,13.29C11.68,14.36 12.16,15.71 11.89,17.5H10C10.24,16.12 10,15.33 9.42,14.71C8.32,13.64 7.85,12.29 8.11,10.5M12.11,10.5H14C13.76,11.88 14,12.67 14.58,13.29C15.68,14.36 16.16,15.71 15.89,17.5H14C14.24,16.12 14,15.33 13.42,14.71C12.32,13.64 11.85,12.29 12.11,10.5Z"}
TPL_VAR=re.compile(r"\{\{\s*(.*?)\s*\}\}")
TPL_IF=re.compile(r"^'([^']*)' if is_state\('([^']+)','([^']+)'\)(?: else '([^']*)' if is_state\('\2','([^']+)'\))? else '([^']*)'$")
def tpl_vars(css):   # card_mod templates of the form 'a' if is_state(e,s1) [else 'b' if is_state(e,s2)] else 'c' -> var(--tile-vN) + card_styles style_vars map (step 5); None if another template
    sv={}
    def rep(m):
        a=TPL_IF.match(m.group(1))
        if not a: raise ValueError(m.group(1))
        x,ent,s1,y,s2,z=a.groups(); mp={s1:x}
        if s2: mp[s2]=y
        mp["*"]=z; n="tile-v%d"%(len(sv)+1); sv[n]={"entity":ent,"map":mp,"default":z}
        return "var(--%s)"%n
    try: out=TPL_VAR.sub(rep,css)
    except ValueError: return None
    return None if "{{" in out or "{%" in out else (out,sv)
FIT_NAME_CSS="\n:host { --fit-name: 1; }\n"
def styles_pass(node):   # card_mod -> `styles` (custom_components/card_styles, same CSS, applied once), pop-ups included; simple state templates -> style_vars; dict form (chips) kept as is
    if isinstance(node,list):
        for x in node: styles_pass(x)
        return
    if not isinstance(node,dict): return
    cm=node.get("card_mod")
    if isinstance(cm,dict) and set(cm)=={"style"} and "styles" not in node and node.get("type")!="custom:apexcharts-card":   # apexcharts-card strict-checks its config and rejects an unknown `styles` key: it keeps card_mod
        j=json.dumps(cm)
        if "{{" not in j and "{%" not in j: node["styles"]=cm["style"]; del node["card_mod"]
        elif isinstance(cm["style"],str):
            r=tpl_vars(cm["style"])
            if r: node["styles"],node["style_vars"]=r; del node["card_mod"]
    t=node.get("type")
    if (t=="tile" or (isinstance(t,str) and t.startswith("custom:mushroom-") and t not in ("custom:mushroom-chips-card","custom:mushroom-title-card"))) and "card_mod" not in node:
        st=node.get("styles")   # a name too long for a half-width card: card_styles makes it smaller (down to 80%) before the ellipsis
        if st is None or isinstance(st,str): node["styles"]=(st or "")+FIT_NAME_CSS
        elif isinstance(st,dict) and isinstance(st.get(".",""),str): st["."]=st.get(".","")+FIT_NAME_CSS
    for v in node.values(): styles_pass(v)
APPLIANCE_CSS=("ha-card { container-type: inline-size; }\n"   # 100cqw = the tile width, for hiding the time when it does not fit
  "ha-card::after { content: var(--app-text, ''); position: absolute; right: 12px; top: 11px; height: 18px; pointer-events: none; box-sizing: border-box;"
  " min-width: var(--app-w, 0px); padding-left: min(var(--app-pad, 0px), calc(var(--app-w, 0px) + clamp(0px, (100cqw - var(--app-need, 0px)) * 1000, 5px))); display: var(--app-display, none); font-size: clamp(0px, (100cqw - var(--app-need, 0px)) * 1000, 12px); font-weight: 600; line-height: 18px;"
  " white-space: nowrap; color: var(--secondary-text-color); animation: var(--app-anim, none); background: no-repeat left center / var(--app-w, 0px) 18px var(--app-art, none); }\n"
  "@keyframes appliance-pulse { 50% { opacity: .55; } }\n")   # appliance icons (+ time left) on the name line, values from the room sensor (appliance_attrs)
MEDIA_KIND=("{% set k = namespace(v=0,m=0,t=0) %}{% set VID = ['video','movie','tvshow','episode','channel'] %}{% for p in P %}{% set st = states(p) %}{% set dc = state_attr(p,'device_class') %}{% set ct = state_attr(p,'media_content_type') %}"
            "{% set src = [state_attr(p,'source'), state_attr(p | replace('media_player.ma_','media_player.'),'source')] %}"
            
            "{% set cid = state_attr(p,'media_content_id') | string %}{% set ttl = state_attr(p,'media_title') | string %}"
            "{% set inp = cid.startswith('x-sonos-htastream') or cid.startswith('x-sonos-vli') or cid.startswith('homeTheater-input') or ('TV' in src and ttl in ['TV','TV Audio']) %}"   # a speaker's own TV / line-in input is no content
            "{% if inp %}{% elif dc == 'tv' and (st == 'playing' or (st in ['on','paused'] and (ct in VID or state_attr(p,'media_title')))) %}{% if ct in VID %}{% set k.v = 1 %}{% else %}{% set k.t = 1 %}{% endif %}{% elif st == 'playing' %}"
            "{% if 'TV' in src or ct in VID or (dc != 'speaker' and ct != 'music') %}{% set k.v = 1 %}"
            "{% else %}{% set k.m = 1 %}{% endif %}{% endif %}{% endfor %}"
            "{{ 'video' if k.v or (k.t and not k.m) else 'music' if k.m else '' }}")
PERSON_MAP_LAND="@media (orientation: landscape) { ha-card { height: calc(100dvh - var(--person-map-top, 0px) - 24px) !important; } #root { padding-bottom: 0 !important; height: 100% !important; } }"   # landscape: the map fills the pop-up: screen height - top bar (--person-map-top, set in POPUP_PERSON_LAND) - 2 x 12 px margin
PERSON_PIC_LAND="@media (orientation: landscape) { ha-card { background: none !important; box-shadow: none !important; border: none !important; padding: 0 !important; width: auto !important; } mushroom-state-info { display: none !important; } mushroom-shape-avatar { --icon-size: 48px; filter: drop-shadow(0 1px 4px rgba(0,0,0,.5)); } }"   # landscape: only the picture, over the map
def _glow(c,base="#000"): return "radial-gradient(120% 150% at 88% 0%,"+c+" 0%,"+base+" 62%)"
APP_BG=[("youtube",_glow("#3a0a0a","#0f0f0f"),"youtube","YouTube",150,34),("netflix",_glow("#4a060b"),"netflix","NETFLIX",150,42),
        ("disney","linear-gradient(135deg,#13298a,#040714 70%)","disney","Disney+",120,66),("hbo",_glow("#3a1470","#06010f"),"hbo","HBO Max",130,60),
        ("prime","linear-gradient(135deg,#1b3447,#0f171e 70%)","prime","prime video",150,48),("amazon","linear-gradient(135deg,#1b3447,#0f171e 70%)","prime","prime video",150,48),
        ("f1",_glow("#5a0500","#15151e"),"f1","F1 TV",130,34),("arte",_glow("#5a1a08"),"arte","arte",30,108),("zdf",_glow("#5a2c06"),"zdf","ZDF",70,70),
        ("npo",_glow("#ff6d00","#1c0c00"),"","NPO",0,0),("nos",_glow("#7a0010","#14060a"),"nos","NOS",130,46),("ard","linear-gradient(135deg,#0a4fc4,#001a4d 75%)","ard","ARD",120,55),("viki",_glow("#0c9bff","#03131f"),"","Viki",0,0)]
ATV_BG="linear-gradient(135deg,#3a3a40,#121214)"
ATV_BG_LIGHT="linear-gradient(135deg,#ececf0,#d5d5db)"   # light theme versions (advanced-media-card bg_light; card_mod CSS uses light-dark(), which follows the HA theme mode)
TV_BG,TV_BG_LIGHT="linear-gradient(135deg,#1d3557,#0b1320)","linear-gradient(135deg,#d3e2f2,#eef3f9)"
ATV_PATH="M18.71,19.5C17.88,20.74 17,21.95 15.66,21.97C14.32,22 13.89,21.18 12.37,21.18C10.84,21.18 10.37,21.95 9.1,22C7.79,22.05 6.8,20.68 5.96,19.47C4.25,17 2.94,12.45 4.7,9.39C5.57,7.87 7.13,6.91 8.82,6.88C10.1,6.86 11.32,7.75 12.11,7.75C12.89,7.75 14.37,6.68 15.92,6.84C16.57,6.87 18.39,7.1 19.56,8.82C19.47,8.88 17.39,10.1 17.41,12.63C17.44,15.65 20.06,16.66 20.09,16.67C20.06,16.74 19.67,18.11 18.71,19.5M13,3.5C13.73,2.67 14.94,2.04 15.94,2C16.07,3.17 15.6,4.35 14.9,5.19C14.21,6.04 13.07,6.7 11.95,6.61C11.8,5.46 12.36,4.26 13,3.5Z"
NOGAP=":host{position:relative;display:block;--stack-card-gap:0px;--chip-background:rgba(var(--rgb-card-background-color,28,28,28),.6)} #root{gap:0 !important}"   # overlay stacks: the absolute children must not add stack gaps above/below the tile
POPUP_LANDSCAPE="@media (orientation: landscape) { .panel { left: 0 !important; top: 0 !important; right: 0 !important; bottom: 0 !important; width: 100vw !important; height: 100dvh !important; max-height: none !important; translate: none !important; border-radius: 0 !important; } }"   # radar / person map: full screen in landscape
POPUP_PERSON_LAND=POPUP_LANDSCAPE+"\n@media (orientation: landscape) { .panel { --person-map-top: 28px; } .panel:is(.side-l, .side-r) { --person-map-top: 0px; } .panel.win { --person-map-top: 44px; } .body { position: relative; } .grid > :first-child { position: absolute; left: 22px; bottom: 22px; z-index: 2; width: auto; } .body { padding: 12px !important; } .body::after { display: none !important; } .panel:is(.side-l, .side-r) { padding-left: 0 !important; padding-right: 0 !important; } .panel:is(.side-l, .side-r) .top { height: 0 !important; } .panel:is(.side-l, .side-r) .close { top: 8px; margin-top: 0; } }\n.panel .close { opacity: 1 !important; background: var(--card-background-color, #fff); box-shadow: 0 1px 6px rgba(0,0,0,.35); }"   # person map in landscape: no person row above the map, the picture sits in the map's bottom-left corner (top-left = zoom buttons; anchored to .body, 12 px margin + 10: the grid as containing block put it mid-left); equal 12 px margin around the map (the side handle sits in it; a tablet window keeps its top bar with the x)
CHEV=("ha-card { position: relative; padding-right: 52px !important; cursor: pointer; }\n"
              "ha-card::after { content: ''; position: absolute; right: 12px; top: 50%; width: 32px; height: 32px; margin-top: -16px; border-radius: 50%; pointer-events: none;"
              " background: rgba(var(--rgb-primary-text-color, 255,255,255), 0.10) center / 24px no-repeat url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath fill='%23999' d='M7.41,15.41L12,10.83L16.59,15.41L18,14L12,8L6,14L7.41,15.41Z'/%3E%3C/svg%3E\");"
              " transition: transform .2s; transform: rotate(var(--fold-rot, 0deg)); }\n")
ASSIST_CHIP_CSS=":host{display:block;margin-right:0;--chip-height:30px;--mush-chip-height:30px;--chip-border-radius:15px;--chip-padding:0 15px;--chip-box-shadow:none;--chip-border-width:0px;--chip-spacing:0px;} ha-card{--chip-height:30px;--mush-chip-height:30px;--chip-border-radius:15px;--chip-padding:0 15px;--chip-box-shadow:none;--chip-border-width:0px;--chip-spacing:0px;background:none !important;border:none !important;box-shadow:none !important;--chip-background:rgba(var(--rgb-primary-text-color, 255, 255, 255), .08);} mushroom-chip{width:46px !important;min-width:46px;box-sizing:border-box;padding:0 !important;justify-content:center;background:rgba(var(--rgb-primary-text-color, 255, 255, 255), .08) !important;backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);height:30px !important;border-radius:15px !important;border:none !important;box-shadow:none !important} mushroom-chip ha-icon{--mdc-icon-size:16px;color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important} mushroom-chip{--chip-padding:0 15px !important} mushroom-chip{--chip-background:rgba(var(--rgb-primary-text-color, 255, 255, 255), .08) !important;--color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important;--icon-color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important;--mdc-icon-color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important} mushroom-chip ha-card{background:rgba(var(--rgb-primary-text-color, 255, 255, 255), .08) !important} mushroom-chip ha-icon{color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important;opacity:1} mushroom-template-chip{color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important;--color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important;--icon-color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important;--primary-text-color:rgba(var(--rgb-primary-text-color, 255, 255, 255), .5) !important}\n@media (min-width: 768px) { :host { margin-top:-17px !important; margin-bottom:0 !important; } }\n@media (max-width: 767px) { :host { margin-top:-12px !important; margin-bottom:0 !important; } }\n"   # Assist chip next to the Home talk pill
VACUUM_POPUP_CSS="@media (orientation: landscape) { .panel.win.mcol .grid>:nth-child(-n+3){grid-column:1 !important} .panel.win.mcol .grid>:nth-child(n+4){grid-column:2 !important} } @media (orientation: portrait) { .panel.win.mcol .grid{grid-template-columns:minmax(0,1fr) !important} .panel.win.mcol .grid>*{grid-column:1 !important} }"   # landscape window: controls left, map right
