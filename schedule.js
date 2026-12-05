(() => {
  "use strict";
  const get = (id) => document.getElementById(id);
  const fields = {
    flightNumber: "flight_number",
    departure: "departure_airport",
    arrival: "arrival_airport",
    aircraft: "aircraft_model",
    operator: "operator_airline",
    livery: "livery_airline",
    recurrence: "recurrence",
    additionalInfo: "additional_info",
    duration: "duration_minutes",
  };
  const words = {
    selectFlight: ["Select flight", "Flug auswählen", "Sélectionner le vol"],
    offset: [
      "Shift selected departures by minutes (negative for earlier)",
      "Gewählte Abflüge um Minuten verschieben (negativ für früher)",
      "Décaler les départs sélectionnés en minutes (valeur négative pour les avancer)",
    ],
    shiftPreview: [
      "Preview time changes",
      "Zeitänderungen prüfen",
      "Vérifier les nouveaux horaires",
    ],
    shiftSave: [
      "Apply time changes",
      "Zeitänderungen speichern",
      "Appliquer les nouveaux horaires",
    ],
    duration: [
      "Flight duration (minutes)",
      "Flugdauer (Minuten)",
      "Durée du vol (minutes)",
    ],
    templates: ["Route templates", "Streckenvorlagen", "Modèles de ligne"],
    template: ["Template name", "Name der Vorlage", "Nom du modèle"],
    save: ["Save route", "Strecke speichern", "Enregistrer la ligne"],
    remove: ["Delete template", "Vorlage löschen", "Supprimer le modèle"],
    batch: [
      "Bulk & recurring schedules",
      "Serien- und Sammelplanung",
      "Planification groupée et périodique",
    ],
    format: [
      "One flight per line: number | departure | arrival | aircraft | local date and time | minutes. Leave the number empty for automatic numbering.",
      "Pro Zeile ein Flug: Nummer | Abflug | Ziel | Flugzeug | lokales Datum und Uhrzeit | Minuten. Ohne Nummer erfolgt die Vergabe automatisch.",
      "Un vol par ligne : numéro | départ | arrivée | appareil | date et heure locales | minutes. Laissez le numéro vide pour une attribution automatique.",
    ],
    until: ["Generate through", "Serienende", "Fin de la série"],
    interval: [
      "Interval in weeks",
      "Intervall in Wochen",
      "Intervalle en semaines",
    ],
    generate: [
      "Generate dates from quick flight",
      "Termine aus Einzelflug erzeugen",
      "Générer les dates à partir du vol",
    ],
    preview: ["Preview", "Vorschau", "Aperçu"],
    publish: [
      "Save previewed flights",
      "Flüge aus Vorschau speichern",
      "Enregistrer les vols affichés",
    ],
    saved: ["Saved.", "Gespeichert.", "Enregistré."],
    invalid: [
      "Check the route, dates and flight duration.",
      "Prüfe Strecke, Termine und Flugdauer.",
      "Vérifiez la ligne, les dates et la durée.",
    ],
    edit: ["Edit", "Bearbeiten", "Modifier"],
    duplicate: ["Duplicate", "Duplizieren", "Dupliquer"],
    cancel: ["Cancel edit", "Bearbeiten abbrechen", "Annuler la modification"],
    auto: [
      "Choose free OS number",
      "Freie OS-Nummer wählen",
      "Attribuer un numéro OS disponible",
    ],
    training: [
      "Edit scheduled training",
      "Geplantes Training bearbeiten",
      "Modifier une formation programmée",
    ],
  };
  const L = (key) =>
    words[key][{ en: 0, de: 1, fr: 2 }[document.documentElement.lang] || 0];
  const box = document.createElement("section");
  box.id = "scheduleTools";
  const editor = get("adminPanel").querySelector(".admin-form");
  editor.after(box);
  const node = (type, attrs = {}) =>
    Object.assign(document.createElement(type), attrs);

  function caption(tag, key) {
    const el = node(tag, { textContent: L(key) });
    el.dataset.scheduleLabel = key;
    return el;
  }
  function label(parent, key, control) {
    const el = node("label");
    el.append(caption("span", key), control);
    parent.append(el);
    return control;
  }
  function btn(parent, key, action) {
    const el = caption("button", key);
    el.type = "button";
    el.className = "btn btn-secondary";
    el.onclick = async () => {
      el.disabled = true;
      try {
        await action();
      } catch (e) {
        msg(e.message, "error");
      } finally {
        el.disabled = false;
      }
    };
    parent.append(el);
    return el;
  }
  const val = (id) => get(id).value.trim();
  const checked = async (query) => {
    const r = await query;
    if (r.error) throw Error(r.error.message);
    return r.data;
  };
  const saved = () => msg(L("saved"), "success");
  const invalid = () => {
    throw Error(L("invalid"));
  };
  const localDate = (d) =>
    new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const duration = label(
    editor,
    "duration",
    node("input", { id: "duration", type: "number", min: 1, max: 1440 }),
  );
  get("operator").value = get("livery").value = "Austrian Airlines";
  async function numbers() {
    const used = new Set();
    for (let start = 0; ; start += 500) {
      const rows = await checked(
        supabaseClient
          .from("flights")
          .select("flight_number,id")
          .order("id")
          .range(start, start + 499),
      );
      rows.forEach((r) => used.add(r.flight_number.toUpperCase()));
      if (rows.length < 500) break;
    }
    return used;
  }
  function allocate(used) {
    let n = 100;
    while (used.has("OS" + n)) n++;
    const number = "OS" + n;
    used.add(number);
    return number;
  }
  btn(editor, "auto", async () => {
    get("flightNumber").value = allocate(await numbers());
  });
  let editing = null;
  const create = editor.querySelector('[onclick="createFlight()"]');
  create.removeAttribute("onclick");
  const cancel = btn(editor, "cancel", () => stopEditing(true));
  cancel.hidden = true;
  function stopEditing(clear) {
    editing = null;
    cancel.hidden = true;
    create.dataset.i18n = "admin.createAtc24";
    create.textContent = t("admin.createAtc24");
    if (clear) {
      for (const id of Object.keys(fields)) get(id).value = "";
      get("scheduled").value = "";
      get("recurrence").value = "once";
      get("operator").value = get("livery").value = "Austrian Airlines";
    }
  }
  function fromForm() {
    const row = Object.fromEntries(
      Object.entries(fields).map(([id, col]) => [col, val(id)]),
    );
    if (
      !row.flight_number ||
      !row.departure_airport ||
      !row.arrival_airport ||
      !row.aircraft_model ||
      !row.operator_airline ||
      !row.livery_airline ||
      !val("scheduled") ||
      !duration.checkValidity()
    )
      invalid();
    row.duration_minutes = Number(row.duration_minutes) || null;
    row.scheduled_departure = new Date(val("scheduled")).toISOString();
    return row;
  }
  create.onclick = async () => {
    create.disabled = true;
    try {
      const r = fromForm();
      if (editing)
        await checked(
          supabaseClient.rpc("edit_available_flight", {
            p_id: editing,
            p_number: r.flight_number,
            p_from: r.departure_airport,
            p_to: r.arrival_airport,
            p_time: r.scheduled_departure,
            p_aircraft: r.aircraft_model,
            p_minutes: r.duration_minutes,
            p_info: r.additional_info,
            p_recurrence: r.recurrence,
            p_operator: r.operator_airline,
            p_livery: r.livery_airline,
          }),
        );
      else
        await checked(
          supabaseClient.from("flights").insert({ ...r, status: "available" }),
        );
      stopEditing(true);
      saved();
      await Promise.all([loadAdminFlights(), loadFlights()]);
    } catch (e) {
      msg(e.message, "error");
    } finally {
      create.disabled = false;
    }
  };
  const offset = label(
    box,
    "offset",
    node("input", {
      type: "number",
      min: -10080,
      max: 10080,
      step: 1,
      value: 30,
    }),
  );
  const changes = node("pre");
  changes.setAttribute("aria-live", "polite");
  let proposed = null;
  function clearShift() {
    proposed = null;
    shifts.hidden = true;
    changes.textContent = "";
  }
  function selectedFlights() {
    return [...document.querySelectorAll("[data-shift-flight]:checked")].map(
      (input) => ({
        id: input.value,
        previous_time: input.dataset.departure,
        number: input.dataset.number,
      }),
    );
  }
  btn(box, "shiftPreview", () => {
    clearShift();
    const selected = selectedFlights(),
      minutes = Number(offset.value);
    if (!selected.length || !minutes || !offset.checkValidity()) invalid();
    proposed = selected;
    changes.textContent = selected
      .map(
        (r) =>
          r.number +
          " · " +
          localDate(new Date(r.previous_time)) +
          " → " +
          localDate(new Date(Date.parse(r.previous_time) + minutes * 60000)),
      )
      .join("\n");
    shifts.hidden = false;
  });
  box.append(changes);
  const shifts = btn(box, "shiftSave", async () => {
    if (
      !proposed ||
      JSON.stringify(proposed) !== JSON.stringify(selectedFlights())
    ) {
      clearShift();
      invalid();
    }
    await checked(
      supabaseClient.rpc("shift_available_flights", {
        p_flights: proposed.map(({ id, previous_time }) => ({
          id,
          previous_time,
        })),
        p_minutes: Number(offset.value),
      }),
    );
    clearShift();
    saved();
    await Promise.all([loadFlights(), loadAdminFlights()]);
  });
  clearShift();
  offset.oninput = clearShift;
  document.addEventListener("afo-flight-row", (e) => {
    const { row, flight } = e.detail;
    function populate(edit) {
      for (const [id, col] of Object.entries(fields))
        get(id).value = flight[col] ?? "";
      get("scheduled").value = localDate(new Date(flight.scheduled_departure));
      editing = edit ? flight.id : null;
      cancel.hidden = false;
      create.dataset.i18n = edit ? "save" : "admin.createAtc24";
      create.textContent = t(create.dataset.i18n);
      get("scheduled").focus();
    }
    btn(row, "duplicate", () => populate(false));
    if (flight.status === "available" && !flight.claimed_by) {
      btn(row, "edit", () => populate(true));
      const input = node("input", { type: "checkbox", value: flight.id });
      input.dataset.shiftFlight = "";
      input.dataset.departure = flight.scheduled_departure;
      input.dataset.number = flight.flight_number;
      input.onchange = clearShift;
      label(row, "selectFlight", input);
    }
  });
  const templates = label(box, "templates", node("select"));
  const name = label(box, "template", node("input", { maxLength: 100 }));
  let routes = [];
  async function refreshTemplates() {
    if (!admin()) return;
    routes = await checked(
      supabaseClient.from("flight_templates").select("*").order("name"),
    );
    templates.replaceChildren(
      new Option("—", ""),
      ...routes.map((r) => new Option(r.name, r.id)),
    );
  }
  templates.onchange = () => {
    const r = routes.find((x) => x.id === templates.value);
    if (!r) return;
    name.value = r.name;
    for (const id of ["departure", "arrival", "aircraft"])
      get(id).value = r[id];
    duration.value = r.minutes;
  };
  btn(box, "save", async () => {
    if (
      !name.value.trim() ||
      !val("departure") ||
      !val("arrival") ||
      !val("aircraft") ||
      !val("duration") ||
      !duration.checkValidity()
    )
      invalid();
    await checked(
      supabaseClient.from("flight_templates").upsert(
        {
          name: name.value.trim(),
          departure: val("departure"),
          arrival: val("arrival"),
          aircraft: val("aircraft"),
          minutes: Number(duration.value),
        },
        { onConflict: "name" },
      ),
    );
    await refreshTemplates();
    saved();
  });
  btn(box, "remove", async () => {
    if (templates.value && confirm(L("remove") + "?")) {
      await checked(
        supabaseClient
          .from("flight_templates")
          .delete()
          .eq("id", templates.value),
      );
      await refreshTemplates();
      saved();
    }
  });
  box.append(caption("h3", "batch"));
  const textarea = label(
    box,
    "format",
    node("textarea", {
      placeholder: "OS101 | VIE | LHR | A320 | 2026-12-20T14:00 | 90",
    }),
  );
  const until = label(box, "until", node("input", { type: "date" })),
    interval = label(
      box,
      "interval",
      node("input", { type: "number", value: 1, min: 1, max: 52 }),
    );
  const days = node("div");
  box.append(days);
  const checks = [];
  function weekdayNames() {
    checks.forEach(([input, span], i) => {
      span.textContent = new Intl.DateTimeFormat(
        document.documentElement.lang,
        { weekday: "short", timeZone: "UTC" },
      ).format(Date.UTC(2026, 0, 5 + i));
    });
  }
  for (let i = 0; i < 7; i++) {
    const item = node("label"),
      input = node("input", { type: "checkbox", checked: true }),
      span = node("span");
    item.append(input, span);
    days.append(item);
    checks.push([input, span]);
    item.style.display = "inline-flex";
  }
  weekdayNames();
  btn(box, "generate", () => {
    if (
      !val("scheduled") ||
      !until.value ||
      !interval.checkValidity() ||
      !checks.some(([c]) => c.checked)
    )
      invalid();
    const start = new Date(val("scheduled")),
      end = new Date(until.value + "T23:59");
    if (end < start || end - start > 366 * 86400000) invalid();
    const monday = (start.getDay() + 6) % 7,
      lines = [];
    for (
      let day = new Date(start), i = 0;
      day <= end;
      i++, day.setDate(day.getDate() + 1)
    ) {
      if (
        checks[(day.getDay() + 6) % 7][0].checked &&
        Math.floor((monday + i) / 7) % Number(interval.value) === 0
      )
        lines.push(
          [
            val("flightNumber"),
            val("departure"),
            val("arrival"),
            val("aircraft"),
            localDate(day),
            duration.value,
          ].join(" | "),
        );
    }
    textarea.value = lines.join("\n");
    invalidate();
  });
  let preview = null;
  const output = node("pre", { id: "bulkPreview" });
  output.setAttribute("aria-live", "polite");
  btn(box, "preview", async () => {
    invalidate();
    const source = textarea.value,
      lines = source.trim().split(/\n/);
    if (!source.trim() || lines.length > 366) invalid();
    const parts = lines.map((line) => line.split("|").map((x) => x.trim()));
    const used = parts.some((p) => !p[0]) ? await numbers() : new Set();
    parts.forEach((p) => {
      if (p[0]) used.add(p[0].toUpperCase());
    });
    const seen = new Set(),
      rows = parts.map((p) => {
        let [number, departure, arrival, aircraft, date, minutes] = p;
        if (
          p.length !== 6 ||
          !departure ||
          !arrival ||
          !aircraft ||
          !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(date) ||
          !Number.isInteger(+minutes) ||
          +minutes < 1 ||
          +minutes > 1440
        )
          invalid();
        const when = new Date(date);
        if (!Number.isFinite(+when) || localDate(when) !== date) invalid();
        number = (number || allocate(used)).toUpperCase();
        const key = number + " " + date;
        if (seen.has(key)) invalid();
        seen.add(key);
        return {
          flight_number: number,
          departure_airport: departure,
          arrival_airport: arrival,
          aircraft_model: aircraft,
          scheduled_departure: when.toISOString(),
          duration_minutes: +minutes,
          operator_airline: "Austrian Airlines",
          livery_airline: "Austrian Airlines",
          recurrence: "once",
          status: "available",
        };
      });
    if (source !== textarea.value) return;
    preview = rows;
    publish.hidden = false;
    output.textContent = rows
      .map((r) =>
        [
          r.flight_number,
          r.departure_airport + " → " + r.arrival_airport,
          r.aircraft_model,
          localDate(new Date(r.scheduled_departure)),
          r.duration_minutes + " min",
        ].join(" · "),
      )
      .join("\n");
  });
  box.append(output);
  const publish = btn(box, "publish", async () => {
    if (!preview) return;
    await checked(supabaseClient.from("flights").insert(preview));
    textarea.value = "";
    invalidate();
    await Promise.all([loadAdminFlights(), loadFlights()]);
    saved();
  });
  function invalidate() {
    preview = null;
    publish.hidden = true;
    output.textContent = "";
  }
  invalidate();
  textarea.oninput = invalidate;
  const trainingSelect = label(
    get("academyTrainingForm"),
    "training",
    node("select"),
  );
  let trainings = [];
  async function reloadAdmin() {
    if (!admin()) {
      stopEditing(false);
      return;
    }
    try {
      await refreshTemplates();
      trainings = await checked(supabaseClient.rpc("list_academy_trainings"));
      trainingSelect.replaceChildren(
        new Option("—", ""),
        ...trainings
          .filter((x) => x.status === "scheduled")
          .map((x) => new Option(x.title, x.training_id)),
      );
    } catch (e) {
      msg(e.message, "error");
    }
  }
  trainingSelect.onchange = () => {
    const r = trainings.find(
      (x) => String(x.training_id) === trainingSelect.value,
    );
    const form = get("academyTrainingForm");
    for (const id of ["academyTrainingCategory", "academyTrainingInstructor"])
      get(id).disabled = !!r;
    if (!r) {
      form.reset();
      return;
    }
    for (const [id, value] of Object.entries({
      Title: r.title,
      Category: r.application_type,
      Start: localDate(new Date(r.starts_at)),
      Duration: r.duration_minutes,
      Capacity: r.capacity,
      Description: r.description || "",
    }))
      get("academyTraining" + id).value = value;
  };
  get("academyTrainingForm").addEventListener(
    "submit",
    async (e) => {
      if (!trainingSelect.value) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      try {
        await checked(
          supabaseClient.rpc("edit_academy_training", {
            p_id: Number(trainingSelect.value),
            p_title: val("academyTrainingTitle"),
            p_time: new Date(val("academyTrainingStart")).toISOString(),
            p_minutes: Number(val("academyTrainingDuration")),
            p_capacity: Number(val("academyTrainingCapacity")),
            p_description: val("academyTrainingDescription"),
          }),
        );
        location.reload();
      } catch (err) {
        msg(err.message, "error");
      }
    },
    true,
  );
  document.addEventListener("afo-language-change", () => {
    document.querySelectorAll("[data-schedule-label]").forEach((el) => {
      el.textContent = L(el.dataset.scheduleLabel);
    });
    weekdayNames();
  });
  document.addEventListener("afo-admin-change", reloadAdmin);
  document
    .querySelector('[data-admin-target="adminTrainings"]')
    .addEventListener("click", reloadAdmin);
})();
