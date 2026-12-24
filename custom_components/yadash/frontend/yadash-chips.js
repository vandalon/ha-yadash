/* YADASH chips card (custom:yadash-chips-card): a row of small round chips (icon, text), in place of the Mushroom chips card.
   Same config as mushroom-chips-card: alignment (start, end, center, justify) and chips. Chip types: template (icon, icon_color, content, picture),
   entity (entity, icon, icon_color, content_info, name, use_entity_picture), weather (entity, show_conditions, show_temperature) and
   conditional (conditions, chip). Actions: tap_action, hold_action, double_tap_action, sent as Home Assistant's "hass-action" event.
   The inner parts and CSS copy Mushroom (github.com/piitaya/lovelace-mushroom, Apache License 2.0) with yadash- names: yadash-chips-card >
   ha-card > .chip-container > yadash-template-chip (shadow root: yadash-chip > ha-state-icon, span) > shadow root: ha-card > .content > slot.
   The --mush-chip-* and --chip-* variables work as in Mushroom, so styles and themes made for Mushroom chips still apply after a rename.
   Each part is made once and then only updated, so the CSS that card-styles.js puts into the shadow roots stays. */
(() => {
  if (customElements.get("yadash-chips-card")) return;
  const sheets = {};
  const sheet = (k, css) => { if (!sheets[k]) { const s = new CSSStyleSheet(); s.replaceSync(css); sheets[k] = s; } return sheets[k]; };
  const THEME = `:host {
  --default-red: 244, 67, 54;
  --default-pink: 233, 30, 99;
  --default-purple: 146, 107, 199;
  --default-deep-purple: 110, 65, 171;
  --default-indigo: 63, 81, 181;
  --default-blue: 33, 150, 243;
  --default-light-blue: 3, 169, 244;
  --default-cyan: 0, 188, 212;
  --default-teal: 0, 150, 136;
  --default-green: 76, 175, 80;
  --default-light-green: 139, 195, 74;
  --default-lime: 205, 220, 57;
  --default-yellow: 255, 235, 59;
  --default-amber: 255, 193, 7;
  --default-orange: 255, 152, 0;
  --default-deep-orange: 255, 111, 34;
  --default-brown: 121, 85, 72;
  --default-light-grey: 189, 189, 189;
  --default-grey: 158, 158, 158;
  --default-dark-grey: 96, 96, 96;
  --default-blue-grey: 96, 125, 139;
  --default-black: 0, 0, 0;
  --default-white: 255, 255, 255;
  --default-disabled: 189, 189, 189;
}
:host([dark-mode]) {
  --default-disabled: 111, 111, 111;
}
:host {
  /* RGB */
  /* Standard colors */
  --rgb-red: var(--mush-rgb-red, var(--default-red));
  --rgb-pink: var(--mush-rgb-pink, var(--default-pink));
  --rgb-purple: var(--mush-rgb-purple, var(--default-purple));
  --rgb-deep-purple: var(--mush-rgb-deep-purple, var(--default-deep-purple));
  --rgb-indigo: var(--mush-rgb-indigo, var(--default-indigo));
  --rgb-blue: var(--mush-rgb-blue, var(--default-blue));
  --rgb-light-blue: var(--mush-rgb-light-blue, var(--default-light-blue));
  --rgb-cyan: var(--mush-rgb-cyan, var(--default-cyan));
  --rgb-teal: var(--mush-rgb-teal, var(--default-teal));
  --rgb-green: var(--mush-rgb-green, var(--default-green));
  --rgb-light-green: var(--mush-rgb-light-green, var(--default-light-green));
  --rgb-lime: var(--mush-rgb-lime, var(--default-lime));
  --rgb-yellow: var(--mush-rgb-yellow, var(--default-yellow));
  --rgb-amber: var(--mush-rgb-amber, var(--default-amber));
  --rgb-orange: var(--mush-rgb-orange, var(--default-orange));
  --rgb-deep-orange: var(--mush-rgb-deep-orange, var(--default-deep-orange));
  --rgb-brown: var(--mush-rgb-brown, var(--default-brown));
  --rgb-light-grey: var(--mush-rgb-light-grey, var(--default-light-grey));
  --rgb-grey: var(--mush-rgb-grey, var(--default-grey));
  --rgb-dark-grey: var(--mush-rgb-dark-grey, var(--default-dark-grey));
  --rgb-blue-grey: var(--mush-rgb-blue-grey, var(--default-blue-grey));
  --rgb-black: var(--mush-rgb-black, var(--default-black));
  --rgb-white: var(--mush-rgb-white, var(--default-white));
  --rgb-disabled: var(--mush-rgb-disabled, var(--default-disabled));

  /* Action colors */
  --rgb-info: var(--mush-rgb-info, var(--rgb-blue));
  --rgb-success: var(--mush-rgb-success, var(--rgb-green));
  --rgb-warning: var(--mush-rgb-warning, var(--rgb-orange));
  --rgb-danger: var(--mush-rgb-danger, var(--rgb-red));

  /* State colors */
  --rgb-state-vacuum: var(--mush-rgb-state-vacuum, var(--rgb-teal));
  --rgb-state-fan: var(--mush-rgb-state-fan, var(--rgb-green));
  --rgb-state-light: var(--mush-rgb-state-light, var(--rgb-orange));
  --rgb-state-entity: var(--mush-rgb-state-entity, var(--rgb-blue));
  --rgb-state-media-player: var(
    --mush-rgb-state-media-player,
    var(--rgb-indigo)
  );
  --rgb-state-lock: var(--mush-rgb-state-lock, var(--rgb-blue));
  --rgb-state-number: var(--mush-rgb-state-number, var(--rgb-blue));
  --rgb-state-humidifier: var(--mush-rgb-state-humidifier, var(--rgb-purple));

  /* State alarm colors */
  --rgb-state-alarm-disarmed: var(
    --mush-rgb-state-alarm-disarmed,
    var(--rgb-info)
  );
  --rgb-state-alarm-armed: var(
    --mush-rgb-state-alarm-armed,
    var(--rgb-success)
  );
  --rgb-state-alarm-triggered: var(
    --mush-rgb-state-alarm-triggered,
    var(--rgb-danger)
  );

  /* State person colors */
  --rgb-state-person-home: var(
    --mush-rgb-state-person-home,
    var(--rgb-success)
  );
  --rgb-state-person-not-home: var(
    --mush-rgb-state-person-not-home,
    var(--rgb-danger)
  );
  --rgb-state-person-zone: var(--mush-rgb-state-person-zone, var(--rgb-info));
  --rgb-state-person-unknown: var(
    --mush-rgb-state-person-unknown,
    var(--rgb-grey)
  );

  /* State update colors */
  --rgb-state-update-on: var(--mush-rgb-state-update-on, var(--rgb-orange));
  --rgb-state-update-off: var(--mush-rgb-update-off, var(--rgb-green));
  --rgb-state-update-installing: var(
    --mush-rgb-update-installing,
    var(--rgb-blue)
  );

  /* State lock colors */
  --rgb-state-lock-locked: var(--mush-rgb-state-lock-locked, var(--rgb-green));
  --rgb-state-lock-unlocked: var(
    --mush-rgb-state-lock-unlocked,
    var(--rgb-red)
  );
  --rgb-state-lock-pending: var(
    --mush-rgb-state-lock-pending,
    var(--rgb-orange)
  );

  /* State cover colors */
  --rgb-state-cover-open: var(--mush-rgb-state-cover-open, var(--rgb-blue));
  --rgb-state-cover-closed: var(
    --mush-rgb-state-cover-closed,
    var(--rgb-disabled)
  );

  /* State climate colors */
  --rgb-state-climate-auto: var(
    --mush-rgb-state-climate-auto,
    var(--rgb-green)
  );
  --rgb-state-climate-cool: var(--mush-rgb-state-climate-cool, var(--rgb-blue));
  --rgb-state-climate-dry: var(--mush-rgb-state-climate-dry, var(--rgb-orange));
  --rgb-state-climate-fan-only: var(
    --mush-rgb-state-climate-fan-only,
    var(--rgb-teal)
  );
  --rgb-state-climate-heat: var(
    --mush-rgb-state-climate-heat,
    var(--rgb-deep-orange)
  );
  --rgb-state-climate-heat-cool: var(
    --mush-rgb-state-climate-heat-cool,
    var(--rgb-green)
  );
  --rgb-state-climate-idle: var(
    --mush-rgb-state-climate-idle,
    var(--rgb-disabled)
  );
  --rgb-state-climate-off: var(
    --mush-rgb-state-climate-off,
    var(--rgb-disabled)
  );
}

:host {
  --chip-spacing: var(--mush-chip-spacing, 8px);
  --chip-padding: var(--mush-chip-padding, 0 0.25em);
  --chip-height: var(--mush-chip-height, 36px);
  --chip-border-radius: var(--mush-chip-border-radius, 19px);
  --chip-border-width: var(--mush-chip-border-width, var(--ha-card-border-width, 1px));
  --chip-border-color: var(--mush-chip-border-color, var(--ha-card-border-color, var(--divider-color)));
  --chip-box-shadow: var(--mush-chip-box-shadow, var(--ha-card-box-shadow, "none"));
  --chip-font-size: var(--mush-chip-font-size, 0.3em);
  --chip-font-weight: var(--mush-chip-font-weight, bold);
  --chip-icon-size: var(--mush-chip-icon-size, 0.5em);
  --chip-avatar-padding: var(--mush-chip-avatar-padding, 0.1em);
  --chip-avatar-border-radius: var(--mush-chip-avatar-border-radius, 50%);
  --chip-background: var(--mush-chip-background, var(--ha-card-background, var(--card-background-color, white)));
}`;
  const CARD_CSS = `ha-card { background: none; box-shadow: none; border-radius: 0; border: none; }
.chip-container { display: flex; flex-direction: row; align-items: flex-start; justify-content: flex-start; flex-wrap: wrap; gap: var(--chip-spacing); }
.chip-container.align-end { justify-content: flex-end; }
.chip-container.align-center { justify-content: center; }
.chip-container.align-justify { justify-content: space-between; }`;
  const CHIP_CSS = `:host { --icon-color: var(--primary-text-color); --text-color: var(--primary-text-color); }
ha-card { box-sizing: border-box; height: var(--chip-height); min-width: var(--chip-height); font-size: var(--chip-height); width: auto; border-radius: var(--chip-border-radius);
  display: flex; flex-direction: row; align-items: center; background: var(--chip-background); border-width: var(--chip-border-width); border-color: var(--chip-border-color);
  box-shadow: var(--chip-box-shadow); box-sizing: content-box; }
.avatar { --avatar-size: calc(var(--chip-height) - 2 * var(--chip-avatar-padding)); border-radius: var(--chip-avatar-border-radius); height: var(--avatar-size); width: var(--avatar-size);
  margin-left: var(--chip-avatar-padding); box-sizing: border-box; object-fit: cover; }
.content { display: flex; flex-direction: row; align-items: center; justify-content: center; height: 100%; padding: var(--chip-padding); line-height: 0; }
::slotted(ha-icon), ::slotted(ha-state-icon) { display: flex; line-height: 0; --mdc-icon-size: var(--chip-icon-size); color: var(--icon-color); }
::slotted(svg) { width: var(--chip-icon-size); height: var(--chip-icon-size); display: flex; }
::slotted(span) { font-weight: var(--chip-font-weight); font-size: var(--chip-font-size); line-height: 1; color: var(--text-color); }
::slotted(*:not(:last-child)) { margin-right: 0.15em; }`;
  const WEATHER_CSS = `.rain { fill: var(--weather-icon-rain-color, #30b3ff); } .sun { fill: var(--weather-icon-sun-color, #fdd93c); } .moon { fill: var(--weather-icon-moon-color, #fcf497); }
.cloud-back { fill: var(--weather-icon-cloud-back-color, #d4d4d4); } .cloud-front { fill: var(--weather-icon-cloud-front-color, #f9f9f9); }`;
  const TPL_CSS = `yadash-chip { cursor: pointer; } ha-state-icon { color: var(--color); } ha-state-icon.inactive { color: inherit; }`;
  const B_ = new Set(["partlycloudy","cloudy","fog","windy","windy-variant","hail","rainy","snowy","snowy-rainy","pouring","lightning","lightning-rainy"]), Y_ = new Set(["hail","rainy","pouring"]), W_ = new Set(["windy","windy-variant"]), K_ = new Set(["snowy","snowy-rainy"]), C_ = new Set(["lightning","lightning-rainy"]);
const weatherSvg = (t, night = false) => `
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 17 17"
  >
  ${"sunny"===t?`
          <path
            class="sun"
            d="m 14.39303,8.4033507 c 0,3.3114723 -2.684145,5.9956173 -5.9956169,5.9956173 -3.3114716,0 -5.9956168,-2.684145 -5.9956168,-5.9956173 0,-3.311471 2.6841452,-5.995617 5.9956168,-5.995617 3.3114719,0 5.9956169,2.684146 5.9956169,5.995617"
          />
        `:""}
  ${"clear-night"===t?`
          <path
            class="moon"
            d="m 13.502891,11.382935 c -1.011285,1.859223 -2.976664,3.121381 -5.2405751,3.121381 -3.289929,0 -5.953329,-2.663833 -5.953329,-5.9537625 0,-2.263911 1.261724,-4.228856 3.120948,-5.240575 -0.452782,0.842738 -0.712753,1.806363 -0.712753,2.832381 0,3.289928 2.663833,5.9533275 5.9533291,5.9533275 1.026017,0 1.989641,-0.259969 2.83238,-0.712752"
          />
        `:""}
  ${"partlycloudy"===t&&night?`
          <path
            class="moon"
            d="m14.981 4.2112c0 1.9244-1.56 3.4844-3.484 3.4844-1.9244 0-3.4844-1.56-3.4844-3.4844s1.56-3.484 3.4844-3.484c1.924 0 3.484 1.5596 3.484 3.484"
          />
        `:"partlycloudy"===t?`
          <path
            class="sun"
            d="m14.981 4.2112c0 1.9244-1.56 3.4844-3.484 3.4844-1.9244 0-3.4844-1.56-3.4844-3.4844s1.56-3.484 3.4844-3.484c1.924 0 3.484 1.5596 3.484 3.484"
          />
        `:""}
  ${B_.has(t)?`
          <path
            class="cloud-back"
            d="m3.8863 5.035c-0.54892 0.16898-1.04 0.46637-1.4372 0.8636-0.63077 0.63041-1.0206 1.4933-1.0206 2.455 0 1.9251 1.5589 3.4682 3.4837 3.4682h6.9688c1.9251 0 3.484-1.5981 3.484-3.5232 0-1.9251-1.5589-3.5232-3.484-3.5232h-1.0834c-0.25294-1.6916-1.6986-2.9083-3.4463-2.9083-1.7995 0-3.2805 1.4153-3.465 3.1679"
          />
          <path
            class="cloud-front"
            d="m4.1996 7.6995c-0.33902 0.10407-0.64276 0.28787-0.88794 0.5334-0.39017 0.38982-0.63147 0.92322-0.63147 1.5176 0 1.1896 0.96414 2.1431 2.1537 2.1431h4.3071c1.1896 0 2.153-0.98742 2.153-2.1777 0-1.1896-0.96344-2.1777-2.153-2.1777h-0.66992c-0.15593-1.0449-1.0499-1.7974-2.1297-1.7974-1.112 0-2.0274 0.87524-2.1417 1.9586"
          />
        `:""}
  ${Y_.has(t)?`
          <path
            class="rain"
            d="m5.2852 14.734c-0.22401 0.24765-0.57115 0.2988-0.77505 0.11395-0.20391-0.1845-0.18732-0.53481 0.036689-0.78281 0.14817-0.16298 0.59126-0.32914 0.87559-0.42369 0.12453-0.04092 0.22684 0.05186 0.19791 0.17956-0.065617 0.2921-0.18732 0.74965-0.33514 0.91299"
          />
          <path
            class="rain"
            d="m11.257 14.163c-0.22437 0.24765-0.57115 0.2988-0.77505 0.11395-0.2039-0.1845-0.18768-0.53481 0.03669-0.78281 0.14817-0.16298 0.59126-0.32914 0.8756-0.42369 0.12453-0.04092 0.22684 0.05186 0.19791 0.17956-0.06562 0.2921-0.18732 0.74965-0.33514 0.91299"
          />
          <path
            class="rain"
            d="m8.432 15.878c-0.15452 0.17039-0.3937 0.20567-0.53446 0.07867-0.14041-0.12735-0.12876-0.36865 0.025753-0.53975 0.10195-0.11218 0.40711-0.22684 0.60325-0.29175 0.085725-0.02858 0.15628 0.03563 0.13652 0.12382-0.045508 0.20108-0.12912 0.51647-0.23107 0.629"
          />
          <path
            class="rain"
            d="m7.9991 14.118c-0.19226 0.21237-0.49001 0.25612-0.66499 0.09737-0.17462-0.15804-0.16051-0.45861 0.03175-0.67098 0.12665-0.14005 0.50729-0.28293 0.75071-0.36336 0.10689-0.03563 0.19473 0.0441 0.17004 0.15346-0.056092 0.25082-0.16051 0.64347-0.28751 0.78352"
          />
        `:""}
  ${"pouring"===t?`
          <path
            class="rain"
            d="m10.648 16.448c-0.19226 0.21449-0.49001 0.25894-0.66499 0.09878-0.17498-0.16016-0.16087-0.4639 0.03175-0.67874 0.12665-0.14146 0.50694-0.2854 0.75071-0.36724 0.10689-0.03563 0.19473 0.0448 0.17004 0.15558-0.05645 0.25365-0.16051 0.65017-0.28751 0.79163"
          />
          <path
            class="rain"
            d="m5.9383 16.658c-0.22437 0.25012-0.5715 0.30162-0.77505 0.11501-0.20391-0.18627-0.18768-0.54046 0.036689-0.79093 0.14817-0.1651 0.59126-0.33267 0.87559-0.42827 0.12418-0.04127 0.22648 0.05221 0.19791 0.18168-0.065617 0.29528-0.18732 0.75741-0.33514 0.92251"
          />
        `:""}
  ${W_.has(t)?`
          <path
            class="cloud-back"
            d="m 13.59616,15.30968 c 0,0 -0.09137,-0.0071 -0.250472,-0.0187 -0.158045,-0.01235 -0.381353,-0.02893 -0.64382,-0.05715 -0.262466,-0.02716 -0.564444,-0.06385 -0.877358,-0.124531 -0.156986,-0.03034 -0.315383,-0.06844 -0.473781,-0.111478 -0.157691,-0.04551 -0.313266,-0.09842 -0.463902,-0.161219 l -0.267406,-0.0949 c -0.09984,-0.02646 -0.205669,-0.04904 -0.305153,-0.06738 -0.193322,-0.02716 -0.3838218,-0.03316 -0.5640912,-0.02011 -0.3626556,0.02611 -0.6847417,0.119239 -0.94615,0.226483 -0.2617611,0.108656 -0.4642556,0.230364 -0.600075,0.324203 -0.1358195,0.09419 -0.2049639,0.160514 -0.2049639,0.160514 0,0 0.089958,-0.01623 0.24765,-0.04445 0.1559278,-0.02575 0.3764139,-0.06174 0.6367639,-0.08714 0.2596444,-0.02646 0.5591527,-0.0441 0.8678333,-0.02328 0.076905,0.0035 0.1538111,0.01658 0.2321278,0.02293 0.077611,0.01058 0.1534581,0.02893 0.2314221,0.04022 0.07267,0.01834 0.1397,0.03986 0.213078,0.05644 l 0.238125,0.08925 c 0.09207,0.03281 0.183444,0.07055 0.275872,0.09878 0.09243,0.0261 0.185208,0.05327 0.277636,0.07161 0.184856,0.0388 0.367947,0.06174 0.543983,0.0702 0.353131,0.01905 0.678745,-0.01341 0.951442,-0.06456 0.27305,-0.05292 0.494595,-0.123119 0.646642,-0.181681 0.152047,-0.05785 0.234597,-0.104069 0.234597,-0.104069"
          />
          <path
            class="cloud-back"
            d="m 4.7519154,13.905801 c 0,0 0.091369,-0.0032 0.2511778,-0.0092 0.1580444,-0.0064 0.3820583,-0.01446 0.6455833,-0.03281 0.2631722,-0.01729 0.5662083,-0.04269 0.8812389,-0.09137 0.1576916,-0.02434 0.3175,-0.05609 0.4776611,-0.09384 0.1591027,-0.03951 0.3167944,-0.08643 0.4699,-0.14358 l 0.2702277,-0.08467 c 0.1008945,-0.02222 0.2074334,-0.04127 0.3072695,-0.05574 0.1943805,-0.01976 0.3848805,-0.0187 0.5651499,0.0014 0.3608917,0.03951 0.67945,0.144639 0.936625,0.261761 0.2575278,0.118534 0.4554364,0.247297 0.5873754,0.346781 0.132291,0.09913 0.198966,0.168275 0.198966,0.168275 0,0 -0.08925,-0.01976 -0.245886,-0.05397 C 9.9423347,14.087088 9.7232597,14.042988 9.4639681,14.00736 9.2057347,13.97173 8.9072848,13.94245 8.5978986,13.95162 c -0.077258,7.06e-4 -0.1541638,0.01058 -0.2328333,0.01411 -0.077964,0.0078 -0.1545166,0.02328 -0.2331861,0.03175 -0.073025,0.01588 -0.1404055,0.03422 -0.2141361,0.04798 l -0.2420055,0.08008 c -0.093486,0.02963 -0.1859139,0.06421 -0.2794,0.0889 C 7.3028516,14.23666 7.2093653,14.2603 7.116232,14.27512 6.9303181,14.30722 6.7465209,14.3231 6.5697792,14.32486 6.2166487,14.33046 5.8924459,14.28605 5.6218654,14.224318 5.3505793,14.161565 5.1318571,14.082895 4.9822793,14.01869 4.8327015,13.95519 4.7519154,13.905801 4.7519154,13.905801"
          />
        `:""}
  ${K_.has(t)?`
          <path
            class="rain"
            d="m 8.4319893,15.348341 c 0,0.257881 -0.209197,0.467079 -0.467078,0.467079 -0.258586,0 -0.46743,-0.209198 -0.46743,-0.467079 0,-0.258233 0.208844,-0.467431 0.46743,-0.467431 0.257881,0 0.467078,0.209198 0.467078,0.467431"
          />
          <path
            class="rain"
            d="m 11.263878,14.358553 c 0,0.364067 -0.295275,0.659694 -0.659695,0.659694 -0.364419,0 -0.6596937,-0.295627 -0.6596937,-0.659694 0,-0.364419 0.2952747,-0.659694 0.6596937,-0.659694 0.36442,0 0.659695,0.295275 0.659695,0.659694"
          />
          <path
            class="rain"
            d="m 5.3252173,13.69847 c 0,0.364419 -0.295275,0.660047 -0.659695,0.660047 -0.364067,0 -0.659694,-0.295628 -0.659694,-0.660047 0,-0.364067 0.295627,-0.659694 0.659694,-0.659694 0.36442,0 0.659695,0.295627 0.659695,0.659694"
          />
        `:""}
  ${C_.has(t)?`
          <path
            class="sun"
            d="m 9.9252695,10.935875 -1.6483986,2.341014 1.1170184,0.05929 -1.2169864,2.02141 3.0450261,-2.616159 H 9.8864918 L 10.97937,11.294651 10.700323,10.79794 h -0.508706 l -0.2663475,0.137936"
          />
        `:""}
  </svg>`;
  const COLORS = ["primary", "accent", "red", "pink", "purple", "deep-purple", "indigo", "blue", "light-blue", "cyan", "teal", "green", "light-green", "lime", "yellow", "amber", "orange",
    "deep-orange", "brown", "light-grey", "grey", "dark-grey", "blue-grey", "black", "white", "disabled"];
  const rgb = c => {   // a Mushroom color name, #hex or "r, g, b" -> the inside of rgb()
    if (c === "primary" || c === "accent") return `var(--rgb-${c}-color)`;
    if (COLORS.includes(c)) return `var(--rgb-${c})`;
    if (c.startsWith("#")) { let h = c.slice(1); if (h.length === 3) h = [...h].map(x => x + x).join(""); const n = parseInt(h.slice(0, 6), 16); return isNaN(n) ? "" : `${n >> 16 & 255}, ${n >> 8 & 255}, ${n & 255}`; }
    return c;
  };
  const OFF = ["off", "unavailable", "unknown", "idle", "standby", "closed", "docked", "not_home", "disarmed", "paused", "locked"];
  const isTpl = v => typeof v === "string" && v.includes("{");

  // ---- conditions (the subset Home Assistant cards use: state, numeric_state, user, screen, and, or, not; the old {entity, state} form)
  const condIds = (cs) => {   // the entities that the conditions read; null when a screen condition is in them (that one does not follow the states)
    const out = [];
    const walk = c => { if (!c) return true; const k = c.condition || (c.entity ? "state" : "");
      if (k === "screen") return false;
      if (c.entity) out.push(c.entity);
      for (const x of [c.above, c.below]) if (typeof x === "string" && x.includes(".")) out.push(x);
      return (c.conditions || []).every(walk); };
    return cs.every(walk) ? out : null;
  };
  const met = (c, hass) => {
    if (!c) return true;
    const k = c.condition || (c.entity ? "state" : "");
    const arr = v => Array.isArray(v) ? v : [v];
    if (k === "state") { const s = hass.states[c.entity]; const v = s ? s.state : "unavailable";
      if (c.state !== undefined) return arr(c.state).map(String).includes(v);
      if (c.state_not !== undefined) return !arr(c.state_not).map(String).includes(v); return true; }
    if (k === "numeric_state") { const s = hass.states[c.entity]; const v = s ? Number(s.state) : NaN; if (isNaN(v)) return false;
      const n = x => typeof x === "string" && hass.states[x] ? Number(hass.states[x].state) : Number(x);
      return (c.above === undefined || v > n(c.above)) && (c.below === undefined || v < n(c.below)); }
    if (k === "user") return !c.users || (hass.user && c.users.includes(hass.user.id));
    if (k === "screen") return !c.media_query || matchMedia(c.media_query).matches;
    if (k === "and") return (c.conditions || []).every(x => met(x, hass));
    if (k === "or") return (c.conditions || []).some(x => met(x, hass));
    if (k === "not") return !(c.conditions || []).some(x => met(x, hass));
    return true;
  };

  // ---- the chip itself: a rounded ha-card with the icon and the text slotted in
  class YadashChip extends HTMLElement {
    constructor() { super(); const r = this.attachShadow({ mode: "open" }); r.adoptedStyleSheets = [sheet("chip", CHIP_CSS)];
      r.innerHTML = `<ha-card><img class="avatar" hidden><div class="content"><slot></slot></div></ha-card>`; }
    set avatar(v) { const i = this.shadowRoot.querySelector(".avatar"); if (v) { if (i.getAttribute("src") !== v) i.src = v; i.hidden = false; } else i.hidden = true; }
    set avatarOnly(v) { this.shadowRoot.querySelector(".content").hidden = !!v; }
  }
  customElements.define("yadash-chip", YadashChip);

  // ---- tap, hold (500 ms) and double tap, as Home Assistant cards do
  const HOLD_MS = 500, DOUBLE_MS = 250;
  const has = a => !!a && a.action !== "none";
  const bindActions = (el, chipOf) => {
    let t = null, held = false, last = 0, single = null, x0 = 0, y0 = 0;
    const fire = action => el.dispatchEvent(new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: chipOf(), action } }));
    el.addEventListener("pointerdown", e => { if (e.button) return; held = false; x0 = e.clientX; y0 = e.clientY;
      clearTimeout(t); t = has(chipOf().hold_action) ? setTimeout(() => { held = true; t = null; fire("hold"); }, HOLD_MS) : null; });
    el.addEventListener("pointermove", e => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 10) { clearTimeout(t); t = null; } });
    const cancel = () => { clearTimeout(t); t = null; };
    el.addEventListener("pointercancel", cancel); el.addEventListener("pointerleave", cancel);
    el.addEventListener("click", e => {
      clearTimeout(t); t = null;
      if (held) { held = false; return; }
      const c = chipOf();
      if (has(c.double_tap_action)) {
        const now = Date.now();
        if (now - last < DOUBLE_MS) { clearTimeout(single); single = null; last = 0; fire("double_tap"); return; }
        last = now; single = setTimeout(() => { single = null; fire("tap"); }, DOUBLE_MS); return;
      }
      fire("tap");
    });
    el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fire("tap"); } });
    return () => { cancel(); clearTimeout(single); single = null; last = 0; held = false; };
  };

  // ---- template results: one subscription per templated key, the last result kept for the next connect (no blank chip on re-render)
  const CACHE = new Map();
  class Base extends HTMLElement {
    constructor() { super(); this._res = {}; this._subs = new Map(); const r = this.attachShadow({ mode: "open" });
      r.adoptedStyleSheets = [sheet("tpl", TPL_CSS), sheet("weather", WEATHER_CSS)];
      this._chip = document.createElement("yadash-chip"); r.appendChild(this._chip);
      this._cancelActions = bindActions(this._chip, () => this._config || {}); }
    setConfig(c) {
      const config = { tap_action: { action: this.constructor.TAP || "more-info" }, hold_action: { action: "more-info" }, ...c };
      const key = JSON.stringify(config);
      if (key !== this._key) {
        this._cancelActions();
        this._disconnectTemplates();
        this._config = config;
        this._key = key;
        this._res = { ...CACHE.get(this._cacheKey()) };
      }
      this._connect();
      this._render();
    }
    set hass(h) {
      const changed = this._hass?.connection !== h?.connection || this._hass?.user?.id !== h?.user?.id;
      if (changed) { this._cancelActions(); this._disconnectTemplates(); }
      this._hass = h;
      if (changed) {
        this._res = { ...CACHE.get(this._cacheKey()) };
        this._connect();
      }
      this._render();
    }
    get hass() { return this._hass; }
    connectedCallback() { this._connect(); }
    disconnectedCallback() { this._cancelActions(); this._disconnectTemplates(); }
    _cacheKey() {
      const user = this._hass?.user?.id;
      return user && this._key ? JSON.stringify([user, this._key]) : undefined;
    }
    _disconnectTemplates() {
      for (const key of [...this._subs.keys()]) this._unsub(key);
      const cache = this._cacheKey();
      if (cache) CACHE.set(cache, this._res);
    }
    val(k) { const v = this._config && this._config[k]; return isTpl(v) ? (this._res[k] !== undefined ? String(this._res[k]) : undefined) : v; }
    _connect() {
      const h = this._hass, c = this._config; if (!h || !c || !this.isConnected) return;
      for (const k of this.constructor.TPL || []) {
        if (!isTpl(c[k]) || this._subs.has(k)) continue;
        const p = h.connection.subscribeMessage(m => {
          if (this._subs.get(k) !== p || !m || !("result" in m)) return;
          this._res = { ...this._res, [k]: m.result };
          this._render();
        }, { type: "render_template", template: c[k], entity_ids: c.entity_id, variables: { config: c, user: h.user && h.user.name, entity: c.entity }, strict: true });
        this._subs.set(k, p);
        p.catch(() => { if (this._subs.get(k) === p) this._subs.delete(k); });
      }
    }
    _unsub(k) { const p = this._subs.get(k); if (!p) return; this._subs.delete(k); p.then(u => u && u()).catch(() => {}); }
    _icon(icon, color, stateObj, active = true) {   // one ha-state-icon, kept and updated in place
      let i = this._iconEl; if (!i) { i = this._iconEl = document.createElement("ha-state-icon"); }
      i.hass = this._hass; i.icon = icon || undefined; if (stateObj) i.stateObj = stateObj;
      if (color) i.style.setProperty("--color", `rgb(${rgb(color)})`); else i.style.removeProperty("--color");
      this.toggleAttribute("colored", !!color);   // the theme can mark a coloured (active) chip as a whole (glass.js: the media player chips)
      i.classList.toggle("inactive", !active);
      return i;
    }
    _text(t) { let s = this._span; if (!s) s = this._span = document.createElement("span"); if (s.textContent !== t) s.textContent = t; return s; }
    _fill(nodes) {   // the chip's light DOM: only the given nodes, in order, without re-creating them
      const ch = this._chip; const want = nodes.filter(Boolean);
      [...ch.childNodes].forEach(n => { if (!want.includes(n)) n.remove(); });
      want.forEach((n, i) => { if (ch.childNodes[i] !== n) ch.insertBefore(n, ch.childNodes[i] || null); });
    }
  }

  class TemplateChip extends Base {
    static get TPL() { return ["icon", "icon_color", "content", "picture"]; }
    static get TAP() { return "toggle"; }
    _render() {
      const h = this._hass, c = this._config; if (!h || !c) return;
      const icon = this.val("icon"), color = this.val("icon_color"), content = this.val("content"), pic = this.val("picture");
      this._chip.avatar = pic ? h.hassUrl(pic) : ""; this._chip.avatarOnly = !!pic && !content;
      let ic = null;
      if (!pic && icon) {
        const w = icon.startsWith("weather-") && WEATHER.has(icon.slice(8)) ? icon.slice(8) : null;
        if (w) { if (this._wKey !== w) { this._wKey = w; const d = document.createElement("div"); d.innerHTML = weatherSvg(w).trim(); this._svg = d.firstElementChild; } ic = this._svg; }
        else ic = this._icon(icon, color);
      }
      this._fill([ic, content ? this._text(content) : null]);
    }
  }
  const WEATHER = new Set(["clear-night", "cloudy", "fog", "lightning", "lightning-rainy", "partlycloudy", "pouring", "rainy", "hail", "snowy", "snowy-rainy", "sunny", "windy", "windy-variant"]);

  class EntityChip extends Base {
    _render() {
      const h = this._hass, c = this._config; if (!h || !c || !c.entity) return;
      const s = h.states[c.entity]; this.hidden = !s; if (!s) return;
      const name = c.name || s.attributes.friendly_name || c.entity, state = h.formatEntityState ? h.formatEntityState(s) : s.state;
      const info = c.content_info || "state";
      const text = info === "name" ? name : info === "none" ? "" : info === "last-changed" ? new Date(s.last_changed).toLocaleString() : info === "last-updated" ? new Date(s.last_updated).toLocaleString() : state;
      const pic = c.use_entity_picture ? s.attributes.entity_picture : "";
      this._chip.avatar = pic ? h.hassUrl(pic) : ""; this._chip.avatarOnly = !!pic && !text;
      this._fill([pic ? null : this._icon(c.icon, c.icon_color, s, !OFF.includes(s.state)), text ? this._text(text) : null]);
    }
  }

  class WeatherChip extends Base {
    _render() {
      const h = this._hass, c = this._config; if (!h || !c || !c.entity) return;
      const s = h.states[c.entity]; this.hidden = !s; if (!s) return;
      if (this._wKey !== s.state) { this._wKey = s.state; const d = document.createElement("div"); d.innerHTML = weatherSvg(s.state).trim(); this._svg = d.firstElementChild; }
      const parts = [];
      if (c.show_conditions) parts.push(h.formatEntityState ? h.formatEntityState(s) : s.state);
      if (c.show_temperature) parts.push(h.formatEntityAttributeValue ? h.formatEntityAttributeValue(s, "temperature") : s.attributes.temperature);
      this._fill([this._svg, parts.length ? this._text(parts.join(" ⸱ ")) : null]);
    }
  }

  class ConditionalChip extends HTMLElement {   // holds its chip in its light DOM, as Mushroom does
    setConfig(c) { this._config = c; const inner = c.chip || {}; if (!this._el || this._el.__type !== inner.type) { if (this._el) this._el.remove(); this._el = makeChip(inner); if (this._el) { this._el.__type = inner.type; this.appendChild(this._el); } } else this._el.setConfig(inner); this._ids = undefined; this._lh = null; this._upd(); }
    set hass(h) { this._hass = h; if (this._el) this._el.hass = h; this._upd(); }
    _upd() {
      const h = this._hass; if (!h || !this._config) return;
      if (this._ids === undefined) this._ids = condIds(this._config.conditions || []);
      const p = this._lh; if (this._ids && p && p.user === h.user && this._ids.every(e => p.states[e] === h.states[e])) return;   // none of its entities changed: no check at every update of the house
      this._lh = h; this.hidden = !(this._config.conditions || []).every(x => met(x, h));
    }
  }

  const TYPES = { template: TemplateChip, entity: EntityChip, weather: WeatherChip, conditional: ConditionalChip };
  for (const [t, C] of Object.entries(TYPES)) customElements.define(`yadash-${t}-chip`, C);
  function makeChip(c) {
    if (!c || !TYPES[c.type]) { console.warn("YADASH chips: unknown chip type", c && c.type); return null; }
    const el = document.createElement(`yadash-${c.type}-chip`); el.setConfig(c); return el;
  }

  class YadashChipsCard extends HTMLElement {
    constructor() { super(); const r = this.attachShadow({ mode: "open" }); r.adoptedStyleSheets = [sheet("theme", THEME), sheet("card", CARD_CSS)];
      r.innerHTML = `<ha-card><div class="chip-container"></div></ha-card>`; this._cc = r.querySelector(".chip-container"); this._els = []; }
    get updateComplete() { return Promise.resolve(true); }   // card-styles.js waits on it
    static getStubConfig() { return { chips: [{ type: "template", icon: "mdi:home", content: "Home" }] }; }
    setConfig(c) {
      if (!c || !Array.isArray(c.chips)) throw new Error("chips: a list is needed");
      this._config = c;
      this._cc.className = "chip-container" + (c.alignment ? " align-" + c.alignment : "");
      const chips = c.chips;   // keep a chip element while its type stays (its shadow roots keep the CSS from card-styles.js)
      const els = chips.map((x, i) => { const o = this._els[i]; if (o && o.__type === (x && x.type)) { o.setConfig(x); return o; } const n = makeChip(x); if (n) n.__type = x.type; return n; });
      this._els.forEach(o => { if (o && !els.includes(o)) o.remove(); });
      this._els = els;
      els.forEach((e, i) => { if (!e) return; if (this._cc.children[i] !== e) this._cc.insertBefore(e, this._cc.children[i] || null); if (this._hass) e.hass = this._hass; });
      this.updated();
    }
    set hass(h) {
      const dark = !!(h && h.themes && h.themes.darkMode); if (dark !== this.hasAttribute("dark-mode")) this.toggleAttribute("dark-mode", dark);
      this._hass = h; this._els.forEach(e => { if (e) e.hass = h; });
    }
    get hass() { return this._hass; }
    updated() {}   // after each new config (as on Mushroom's card)
    getCardSize() { return 1; }
  }
  customElements.define("yadash-chips-card", YadashChipsCard);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: "yadash-chips-card", name: "YADASH chips", description: "A row of small chips (YADASH)." });
})();
