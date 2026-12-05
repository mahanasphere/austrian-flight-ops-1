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
    editing = null,
    version = 0,
    partnerError = false;
  function toggleTheme() {
    const seasonal = christmas && location.hash !== "#alliance";
    document.documentElement.classList.toggle("winter", seasonal);
    document.querySelector(".brand-logo").src = seasonal
      ? "assets/christmas-logo.webp"
      : "assets/austrian-logo.png";
    byId("christmasSwitch").checked = christmas;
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
      if (partner.visible) directory.append(card(partner));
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
        .select("christmas")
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
  refresh();
})();
