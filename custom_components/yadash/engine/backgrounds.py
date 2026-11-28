"""Background presets (docs/dashboard_backgrounds.md): CSS for views[].background; light/dark via light-dark(). Appended " fixed" keeps them in place."""
PRESETS = {
    'graphite': ('Graphite', 'linear-gradient(180deg, light-dark(#ffffff, #222226) 0%, light-dark(#e4e4e9, #000000) 100%) fixed'),
    'indigo': ('Indigo', 'linear-gradient(180deg, light-dark(#eef0ff, #262c52) 0%, light-dark(#e5e6f0, #0b0c16) 55%, light-dark(#dcdde8, #000000) 100%) fixed'),
    'violet': ('Violet', 'linear-gradient(180deg, light-dark(#f3eeff, #33264f) 0%, light-dark(#eae5f2, #110c19) 55%, light-dark(#e1dce9, #000000) 100%) fixed'),
    'ocean': ('Ocean', 'linear-gradient(180deg, light-dark(#eaf5fb, #173445) 0%, light-dark(#e1ebf0, #08131a) 55%, light-dark(#d9e2e7, #000000) 100%) fixed'),
    'ember': ('Ember', 'linear-gradient(180deg, light-dark(#fff3ea, #3d2a20) 0%, light-dark(#f4eae3, #150e0b) 55%, light-dark(#e9e1dc, #000000) 100%) fixed'),
    'short_fade': ('Short fade', 'linear-gradient(180deg, light-dark(#e9e9f2, #2a2a33) 0%, light-dark(#fafafa, #000000) 35%, light-dark(#fafafa, #000000) 100%) fixed'),
    'mist': ('Mist', 'linear-gradient(180deg, light-dark(#eef1f8, #141824) 0%, light-dark(#f6f4f9, #121217) 55%, light-dark(#faf8f5, #0f0f10) 100%) fixed'),
    'top_glow': ('Top glow', 'radial-gradient(90% 45% at 50% 0%, light-dark(#dfe7ff, #1f2a4d) 0%, transparent 70%), light-dark(#f8f8fa, #0d0d10) fixed'),
    'aurora': ('Aurora', 'radial-gradient(120% 60% at 15% 0%, light-dark(#e3dcff, #2a2150) 0%, transparent 60%), radial-gradient(100% 55% at 100% 10%, light-dark(#d6ecff, #142a40) 0%, transparent 60%), light-dark(#f7f7fa, #0e0e12) fixed'),
    'aurora_subtle_full_height': ('Aurora subtle (full height)', 'radial-gradient(150% 65% at 0% 0%, light-dark(#ece8fa, #1c1834) 0%, transparent 70%), radial-gradient(150% 65% at 100% 50%, light-dark(#e6eef8, #111d2a) 0%, transparent 70%), radial-gradient(150% 65% at 0% 100%, light-dark(#ede9f8, #1a1630) 0%, transparent 70%), light-dark(#f7f7fa, #0e0e12) fixed'),
    'dusk': ('Dusk', 'linear-gradient(165deg, light-dark(#f3eefe, #1e1830) 0%, light-dark(#fdf0ec, #1c1418) 50%, light-dark(#f7f6f4, #0f0f11) 100%) fixed'),
    'sage': ('Sage', 'linear-gradient(180deg, light-dark(#edf4f0, #13201b) 0%, light-dark(#f6f7f4, #111513) 60%, light-dark(#f9f8f6, #0f0f0f) 100%) fixed'),
    'mesh': ('Mesh', 'radial-gradient(70% 40% at 0% 0%, light-dark(#ffe4d6, #3a2018) 0%, transparent 70%), radial-gradient(70% 40% at 100% 30%, light-dark(#e2dcff, #261f4a) 0%, transparent 70%), radial-gradient(80% 40% at 30% 100%, light-dark(#d9f1ff, #10283a) 0%, transparent 70%), light-dark(#f7f7f9, #0d0d10) fixed'),
    'ha_blue': ('HA blue', 'radial-gradient(110% 50% at 0% 0%, light-dark(#d6f1fc, #0b3346) 0%, transparent 70%), radial-gradient(80% 35% at 100% 100%, light-dark(#e3f4fb, #08202c) 0%, transparent 70%), light-dark(#f5f7f9, #0a0c0f) fixed'),
    'circuit_image': ('Circuit (image file)', 'url("/local/backgrounds/circuit.svg?v=1") center top / 2400px 2400px no-repeat fixed, linear-gradient(180deg, light-dark(#f6f8fa, #16181d), light-dark(#eef1f4, #060709)) fixed'),
}
