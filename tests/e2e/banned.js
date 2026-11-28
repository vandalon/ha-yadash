// Terms that must not appear in the UI (docs/yadash/text-style-guide.md section 4 and the glossary). Regexes, case-sensitive unless /i.
module.exports = [
  /\b(?:the|a|its|tap|The) cogs?\b/, /\bcog (?:opens|icon|button)/, /[Qq]uick phrases?/, /Reset to defaults?/, /[Rr]egenerat\w*/, /\bcolour/, /favourite/, /[Tt]alk field/, /[Tt]alk presets?/,
  /tts pill/i, /Home carousel/i, /\bentit(?:y|ies)\b/i, /\bslug\b/i, /\bfall(?:s)? ?back\b/i, /\beligible\b/i, /\btakeover\b/i, /\bregistry\b/i, /\boverrides?\b/i, /\btoast\b/i, /\bhaptic\b/i, /\btwelfths\b/i,
  /\bundefined\b/, /\bnull\b/, /\[object Object\]/, /\bNaN\b/, /\{\{|\}\}/, /\b(?:light|switch|sensor|media_player|climate|cover|lock|camera|fan|vacuum|input_boolean)\.[a-z0-9_]{3,}\b/,
];
