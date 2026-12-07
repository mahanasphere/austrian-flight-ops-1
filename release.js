(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const local = (en, de, fr) =>
    ({ en, de, fr })[document.documentElement.lang] || en;
  const scenarios = {
    atc24_pilot: [
      "ATC gives a clearance you did not understand. What do you say and do?",
      "Du hast eine Freigabe nicht verstanden. Wie reagierst du am Funk?",
      "Vous n’avez pas compris une clairance. Comment réagissez-vous à la radio ?",
    ],
    event_pilot: [
      "Your crew is delayed before an event departure. Who needs an update and what do you coordinate?",
      "Deine Crew verspätet sich vor einem Event-Flug. Wen informierst du und was stimmst du ab?",
      "Votre équipage prend du retard avant un événement. Qui prévenez-vous et que coordonnez-vous ?",
    ],
    atc: [
      "Two aircraft call at once in a busy circuit. How do you prioritise and communicate?",
      "Zwei Flugzeuge rufen gleichzeitig in einer vollen Platzrunde. Wie setzt du Prioritäten?",
      "Deux appareils vous appellent dans un circuit chargé. Comment gérez-vous les priorités et les échanges ?",
    ],
  };
  let partners = [],
    intake = {},
    christmas = false,
    allianceEnabled = false,
    allianceReady = false,
    allianceSaving = false,
    editing = null,
    version = 0,
    partnerError = false;
  function toggleTheme() {
    const seasonal = christmas && !(allianceEnabled && location.hash === "#alliance");
    document.documentElement.classList.toggle("winter", seasonal);
    document.querySelector(".brand-logo").src = seasonal
      ? "assets/christmas-logo-transparent.svg"
      : "assets/austrian-logo.png";
    byId("christmasSwitch").checked = christmas;
  }
  function applyAllianceVisibility() {
    const previous = document.documentElement.dataset.allianceEnabled === "true";
    document.documentElement.dataset.allianceEnabled = String(allianceEnabled);
    document.querySelectorAll("[data-alliance-public]").forEach(el => { el.hidden = !allianceEnabled; });
    const control = byId("allianceSwitch");
    control.checked = allianceEnabled;
    control.disabled = !allianceReady || allianceSaving || !admin();
    if (!allianceEnabled && location.hash === "#alliance" && allianceReady) {
      history.replaceState(null, "", "#home");
      window.AFO_UI?.showView();
    } else if (previous !== allianceEnabled && location.hash === "#alliance") {
      window.AFO_UI?.showView();
    }
  }
  function applyCategory(category) {
    const open = ["open", "limited"].includes(intake[category]);
    byId("applyPanel").hidden = !open;
    byId("academyApplicationType").value = open ? category : "";
    byId("scenarioLabel").textContent = open
      ? local(...scenarios[category])
      : "";
  }
  function renderIntake() {
    for (const tile of document.querySelectorAll(".intake-tile")) {
      const key = tile.dataset.category,
        state = intake[key];
      tile.disabled = !state || state === "closed";
      tile.querySelector("b").textContent = state
        ? t("state." + state)
        : local("Unavailable", "Derzeit nicht verfügbar", "Indisponible");
      const option = byId("academyApplicationType").querySelector(
        'option[value="' + key + '"]',
      );
      option.disabled = tile.disabled;
      document.querySelector('[data-intake="' + key + '"]').value = state || "";
    }
    applyCategory(byId("academyApplicationType").value);
  }
  function validPartner(p) {
    return (
      /^https:\/\/(discord\.gg\/|discord\.com\/invite\/)[\w-]+\/?$/.test(
        p.invite,
      ) && /^https:\/\/[a-z\d.-]+\/\S+$/i.test(p.logo)
    );
  }
  function card(p) {
    const node = document.createElement("article");
    if (!validPartner(p)) return node;
    const link = document.createElement("a"),
      logo = new Image(),
      desc = document.createElement("p");
    logo.loading = "lazy";
    logo.referrerPolicy = "no-referrer";
    logo.alt = "";
    logo.src = p.logo;
    link.href = p.invite;
    link.textContent = p.name;
    desc.textContent = p[document.documentElement.lang] || p.en;
    node.append(logo, link, desc);
    return node;
  }
  // Public partner directory; the admin cards remain unchanged.
  const partnerStyles = document.createElement("style");
  partnerStyles.textContent = `
    #partnerDirectory {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: 1.6rem;
      align-items: start;
      overflow: visible;
    }
    #partnerDirectory .partner-tile {
      position: relative; display: block; min-width: 0;
      max-width: 340px; width: 100%; isolation: isolate;
    }
    #partnerDirectory .partner-tile[data-open="true"] { z-index: 20; }
    #partnerDirectory .partner-logo-button {
      display: flex; align-items: center; justify-content: center;
      width: 100%; aspect-ratio: 2.45 / 1; padding: 0; margin: 0;
      border: 1px solid #ffffff26; border-radius: 12px;
      background: #222426; color: #fff; cursor: pointer;
      overflow: hidden; position: relative; z-index: 1;
      transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
    }
    #partnerDirectory .partner-logo-button img {
      width: 100%; height: 100%; max-width: none; max-height: none;
      object-fit: contain; display: block; background: transparent;
      border: 0; border-radius: inherit; margin: 0;
    }
    #partnerDirectory .partner-logo-button img[data-fill="true"] { object-fit: cover; }
    #partnerDirectory .partner-tile[data-open="true"] .partner-logo-button {
      transform: scale(1.05); border-color: #d8b77c;
      box-shadow: 0 8px 25px #0008;
    }
    #partnerDirectory .partner-logo-button:focus-visible,
    #partnerDirectory .partner-discord:focus-visible {
      outline: 2px solid #e4c48a; outline-offset: 3px;
    }
    #partnerDirectory .partner-details {
      position: absolute; top: 100%; left: 0; right: 0;
      padding-top: 9px; z-index: 2;
    }
    #partnerDirectory .partner-details[hidden] { display: none; }
    #partnerDirectory .partner-details-inner {
      background: #222426; border: 1px solid #ffffff30; border-radius: 12px;
      padding: 1rem; box-shadow: 0 12px 30px #0007;
      animation: partner-reveal .18s ease-out;
      overflow-wrap: anywhere;
    }
    #partnerDirectory .partner-details h3 { margin: 0 0 .6rem; color: #fff; font-size: 1rem; }
    #partnerDirectory .partner-details p { margin: 0 0 .85rem; color: #ddd; font-size: .9rem; line-height: 1.55; }
    #partnerDirectory .partner-discord { color: #e4c48a; display: inline-block; text-decoration: underline; }
    @keyframes partner-reveal { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
    @media (hover: none), (pointer: coarse), (max-width: 600px) {
      #partnerDirectory .partner-details { position: relative; top: auto; }
      #partnerDirectory .partner-tile { max-width: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      #partnerDirectory .partner-logo-button { transition: none; }
      #partnerDirectory .partner-details-inner { animation: none; }
    }
  `;
  document.head.append(partnerStyles);
  let partnerCardNumber = 0;
  function publicPartnerCard(p) {
    const node = document.createElement("article");
    if (!validPartner(p)) return node;
    node.className = "partner-tile";
    node.dataset.open = "false";
    const button = document.createElement("button"),
      logo = new Image(),
      panel = document.createElement("div"),
      inner = document.createElement("div"),
      title = document.createElement("h3"),
      desc = document.createElement("p"),
      link = document.createElement("a");
    button.type = "button";
    button.className = "partner-logo-button";
    button.setAttribute("aria-label", p.name);
    button.setAttribute("aria-expanded", "false");
    panel.id = "partner-details-" + (++partnerCardNumber);
    button.setAttribute("aria-controls", panel.id);
    panel.className = "partner-details";
    panel.hidden = true;
    inner.className = "partner-details-inner";
    logo.alt = p.name;
    logo.loading = "lazy";
    logo.referrerPolicy = "no-referrer";
    logo.addEventListener("load", () => {
      // Only crop near-matching images. Keep unusually shaped wordmarks intact.
      const ratio = logo.naturalWidth / logo.naturalHeight;
      logo.dataset.fill = String(Math.abs(ratio / 2.45 - 1) < .035);
    });
    logo.addEventListener("error", () => {
      logo.remove();
      button.textContent = p.name;
    });
    logo.src = p.logo;
    title.textContent = p.name;
    desc.textContent = p[document.documentElement.lang] || p.en;
    link.href = p.invite;
    link.className = "partner-discord";
    link.textContent = local("Join Discord ↗", "Discord beitreten ↗", "Rejoindre Discord ↗");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    inner.append(title, desc, link);
    panel.append(inner);
    button.append(logo);
    node.append(button, panel);
    let hovering = false;
    function setOpen(open) {
      node.dataset.open = String(open);
      button.setAttribute("aria-expanded", String(open));
      panel.hidden = !open;
    }
    node.addEventListener("pointerenter", (e) => {
      if (e.pointerType === "mouse") { hovering = true; setOpen(true); }
    });
    node.addEventListener("pointerleave", (e) => {
      if (e.pointerType === "mouse") {
        hovering = false;
        if (!link.matches(":focus-visible")) setOpen(false);
      }
    });
    button.addEventListener("click", () => {
      setOpen(hovering || panel.hidden);
    });
    node.addEventListener("focusout", (e) => {
      if (!node.contains(e.relatedTarget) && !hovering) setOpen(false);
    });
    node.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { setOpen(false); button.focus(); }
    });
    return node;
  }
  document.addEventListener("pointerdown", (e) => {
    for (const tile of byId("partnerDirectory").querySelectorAll('.partner-tile[data-open="true"]')) {
      if (!tile.contains(e.target)) {
        tile.dataset.open = "false";
        tile.querySelector("button").setAttribute("aria-expanded", "false");
        tile.querySelector(".partner-details").hidden = true;
      }
    }
  });
  const form = byId("partnerForm");
  function data() {
    const value = Object.fromEntries(new FormData(form));
    value.visible = form.elements.visible.checked;
    value.position = Number(value.position);
    return value;
  }
  function drawPartners() {
    const directory = byId("partnerDirectory"),
      list = byId("partnerList");
    directory.replaceChildren();
    list.replaceChildren();
    for (const partner of partners) {
      if (allianceEnabled && partner.visible) directory.append(publicPartnerCard(partner));
      if (!admin()) continue;
      const row = card(partner);
      for (const [caption, action] of [
        [
          local("Edit", "Bearbeiten", "Modifier"),
          () => {
            editing = partner.id;
            for (const input of form.querySelectorAll("input")) {
              if (input.type === "checkbox")
                input.checked = partner[input.name];
              else input.value = partner[input.name];
            }
            form.elements.name.focus();
          },
        ],
        [
          t("admin.delete"),
          async () => {
            if (confirm(t("admin.delete") + " · " + partner.name + "?"))
              await change(
                supabaseClient
                  .from("alliance_partners")
                  .delete()
                  .eq("id", partner.id)
                  .select("id")
                  .single(),
              );
          },
        ],
      ]) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn btn-secondary";
        btn.textContent = caption;
        btn.onclick = action;
        row.append(btn);
      }
      list.append(row);
    }
    if (!directory.children.length)
      directory.textContent = partnerError
        ? local(
            "Directory unavailable.",
            "Verzeichnis derzeit nicht verfügbar.",
            "Annuaire indisponible.",
          )
        : local(
            "Our member directory will appear here as airlines are announced.",
            "Hier findest du unsere Partner, sobald sie vorgestellt werden.",
            "Nos compagnies membres seront présentées ici dès leur annonce.",
          );
  }
  async function refresh() {
    const req = ++version;
    const [theme, categories, directory] = await Promise.all([
      supabaseClient
        .from("site_season")
        .select("christmas,alliance_enabled")
        .eq("id", true)
        .single(),
      supabaseClient.from("academy_intake").select("*"),
      supabaseClient
        .from("alliance_partners")
        .select("*")
        .order("position")
        .order("name"),
    ]);
    if (req !== version) return;
    if (theme.data) christmas = theme.data.christmas;
    allianceReady = !theme.error && !!theme.data;
    allianceEnabled = allianceReady && theme.data.alliance_enabled === true;
    applyAllianceVisibility();
    intake = Object.fromEntries(
      (categories.data || []).map((x) => [x.category, x.availability]),
    );
    partners = directory.data || [];
    partnerError = !!directory.error;
    toggleTheme();
    renderIntake();
    drawPartners();
  }
  async function change(query) {
    const result = await query;
    msg(
      result.error
        ? result.error.message
        : local("Saved.", "Gespeichert.", "Modifications enregistrées."),
      result.error ? "error" : "success",
    );
    await refresh();
    return !result.error;
  }
  document.querySelectorAll(".intake-tile").forEach(
    (tile) =>
      (tile.onclick = () => {
        applyCategory(tile.dataset.category);
        byId("academyMotivation").focus();
      }),
  );
  byId("academyApplicationType").onchange = (e) =>
    applyCategory(e.target.value);
  byId("reviewCategory").onchange = () =>
    byId("academyAdminStatusFilter").dispatchEvent(new Event("change"));
  byId("allianceSwitch").onchange = async (e) => {
    if (!admin() || !allianceReady || allianceSaving) return;
    const enabled = e.target.checked;
    allianceSaving = true;
    applyAllianceVisibility();
    try {
      await change(supabaseClient.from("site_season")
        .update({ alliance_enabled: enabled })
        .eq("id", true).select("id").single());
    } catch (error) {
      msg(error.message || String(error), "error");
      await refresh();
    } finally {
      allianceSaving = false;
      applyAllianceVisibility();
    }
  };
  byId("christmasSwitch").onchange = (e) =>
    change(
      supabaseClient
        .from("site_season")
        .update({ christmas: e.target.checked })
        .eq("id", true)
        .select("id")
        .single(),
    );
  document
    .querySelectorAll("[data-intake]")
    .forEach(
      (input) =>
        (input.onchange = () =>
          change(
            supabaseClient
              .from("academy_intake")
              .update({ availability: input.value })
              .eq("category", input.dataset.intake)
              .select("category")
              .single(),
          )),
    );
  function checkedData() {
    if (!form.reportValidity()) return;
    const p = data();
    if (validPartner(p)) return p;
    msg(
      local(
        "Check the Discord invite and HTTPS logo URL.",
        "Prüfe den Discord-Link und die HTTPS-Adresse des Logos.",
        "Vérifiez l’invitation Discord et l’adresse HTTPS du logo.",
      ),
      "error",
    );
  }
  byId("previewPartner").onclick = () => {
    const p = checkedData();
    if (p) byId("partnerPreview").replaceChildren(card(p));
  };
  form.onreset = () => {
    editing = null;
    byId("partnerPreview").replaceChildren();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const p = checkedData();
    if (!p) return;
    const table = supabaseClient.from("alliance_partners");
    if (
      await change(
        (editing ? table.update(p).eq("id", editing) : table.insert(p))
          .select("id")
          .single(),
      )
    )
      form.reset();
  };
  document.addEventListener("afo-language-change", () => {
    renderIntake();
    drawPartners();
  });
  document.addEventListener("afo-admin-change", refresh);
  window.addEventListener("hashchange", () => {
    toggleTheme();
    refresh();
  });
  window.addEventListener("focus", refresh);
  // Check visibility without redrawing active forms or directories unnecessarily.
  setInterval(async () => {
    if (document.hidden || allianceSaving) return;
    try {
      const result = await supabaseClient.from("site_season")
        .select("alliance_enabled").eq("id", true).single();
      if (allianceSaving) return;
      const next = !result.error && result.data?.alliance_enabled === true;
      if (next !== allianceEnabled || allianceReady !== (!result.error && !!result.data)) await refresh();
    } catch (error) { console.error(error); }
  }, 60000);
  refresh();
})();
