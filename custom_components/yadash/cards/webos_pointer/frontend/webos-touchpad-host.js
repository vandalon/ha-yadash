/** YADASH's generated remote owns one revision-checked config entry in its dashboard. */
class ManagedSettings {
  constructor(card, config, url) {
    this.card = card;
    this.url = url;
    this.id = config.yadash_remote_id;
    this.entity = config.entity;
    this.before = structuredClone(config);
  }

  get readOnly() { return this.card._hass?.user?.is_admin !== true; }

  matches(config, url = this.url) {
    return url === this.url && config.yadash_remote_id === this.id && config.entity === this.entity;
  }

  read(config) {
    if (!this.pending && !this.saving) this.before = structuredClone(config);
  }

  save(patch, restore) {
    if (this.readOnly) return Promise.reject(Error("Only administrators can change this remote"));
    return new Promise((resolve, reject) => {
      this.pending ||= { patch: {}, waiters: [] };
      Object.assign(this.pending.patch, patch);
      this.pending.waiters.push({ resolve, reject, restore });
      if (!this.card._panelOn()) this.flush();
    });
  }

  discard() {
    this.pending?.waiters.forEach(waiter => waiter.reject(Error("This remote was replaced")));
    this.pending = null;
  }

  async flush() {
    if (!this.pending || this.saving) return;
    const batch = this.pending;
    this.pending = null;
    this.saving = true;
    try {
      const before = this.before;
      const card = structuredClone(before);
      for (const [key, value] of Object.entries(batch.patch)) {
        if (value === null) delete card[key];
        else card[key] = value;
      }
      if (JSON.stringify(card) !== JSON.stringify(before)) {
        const response = await this.card._hass.connection.sendMessagePromise({
          type: "yadash/edit/remote/set", url_path: this.url, remote_id: this.id, before, card,
        });
        if (!response?.card || !this.matches(response.card)) throw Error("The dashboard did not confirm this remote");
        this.before = structuredClone(response.card);
      }
      batch.waiters.forEach(waiter => waiter.resolve());
    } catch (error) {
      // A stale or uncertain response needs a new authoritative card config.
      // Never replay queued changes against an unconfirmed revision.
      const waiters = [...batch.waiters, ...(this.pending?.waiters || [])];
      this.pending = null;
      waiters.forEach(waiter => waiter.reject(error));
      const authoritative = structuredClone(this.before);
      queueMicrotask(() => waiters.at(-1)?.restore(authoritative));
    } finally {
      this.saving = false;
    }
    if (!this.card._panelOn()) this.flush();
  }
}

const GEAR_EVENTS = ["location-changed", "popstate", "resize"];

customElements.whenDefined("yadash-webos-touchpad-base").then(Card => {
  if (customElements.get("yadash-webos-touchpad")) return;
  customElements.define("yadash-webos-touchpad", class extends Card {
    setConfig(config) {
      const url = location.pathname.split("/")[1];
      if (config?.yadash_remote_id) {
        if (!this._managedSettings?.matches(config, url)) {
          this._managedSettings?.discard();
          this._managedSettings = new ManagedSettings(this, config, url);
          this.quickSettingsHost = this._managedSettings;
        } else {
          this._managedSettings.read(config);
        }
      } else if (this._managedSettings) {
        this._managedSettings.discard();
        this._managedSettings = null;
        this.quickSettingsHost = null;
      }
      super.setConfig(config);
    }

    _build() {
      super._build();
      if (this._c.style === "transparent") {
        this.shadowRoot.querySelector("ha-card").style.setProperty("border-radius", "0", "important");
      }
    }

    _prefsOpen(open) {
      super._prefsOpen(open);
      if (!open) this._managedSettings?.flush();
    }

    _syncGear = () => this._gearSeen();

    _gearSeen() {
      let popup = this;
      while (popup && popup.localName !== "popup-card") popup = popup.parentNode || popup.host;
      if ((popup?._config || popup?.config)?.hash !== location.hash) {
        super._gearSeen(false);
        return;
      }

      const panel = popup.shadowRoot?.querySelector(".panel")?.getBoundingClientRect();
      const cog = document.querySelector(".hd-cog")?.getBoundingClientRect();
      // The hidden gear has no layout box. Use its normal bottom-right position.
      const gear = cog?.width ? cog : {
        left: innerWidth - 60, top: innerHeight - 60, right: innerWidth - 16, bottom: innerHeight - 16,
      };
      const margin = 8;
      super._gearSeen(!panel?.width || (
        panel.left < gear.right + margin && panel.right > gear.left - margin &&
        panel.top < gear.bottom + margin && panel.bottom > gear.top - margin
      ));
    }

    connectedCallback() {
      super.connectedCallback();
      for (const event of GEAR_EVENTS) window.addEventListener(event, this._syncGear);
    }

    disconnectedCallback() {
      for (const event of GEAR_EVENTS) window.removeEventListener(event, this._syncGear);
      this._managedSettings?.flush();
      super.disconnectedCallback();
    }
  });
});
