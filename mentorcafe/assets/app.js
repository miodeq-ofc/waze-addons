/* =========================================================
   Mentor Café 2026 · Łódź — logika strony
   Czysty HTML/CSS/JS: brak backendu, brak PHP.
   Stała lista: 2 mentorów + 3 edytorów (LEVEL 1–3).
   Tabela: data.json obok index.html + odświeżanie co 60 s.
   ========================================================= */
(() => {
  "use strict";

  const STORE_KEY = "mentor-cafe-2026:data:v4";
  const LEVELS_CHECKED_KEY = "mentor-cafe-2026:levels-checked";
  const DATA_FILE = "data.json";
  const ADMIN_PASSWORD = "1912";
  const REFRESH_MS = 60000;
  const WAZE_PROFILE = "https://www.waze.com/pl/user/editor/";

  /* Oficjalne ikony poziomów WME — te same pliki, których używa profil Waze */
  const LEVELS = [
    { n: 1, label: "Level One", file: "assets/levels/L1.svg" },
    { n: 2, label: "Level Two", file: "assets/levels/L2.svg" },
    { n: 3, label: "Level Three", file: "assets/levels/L3.svg" },
    { n: 4, label: "Level Four", file: "assets/levels/L4.svg" },
    { n: 5, label: "Level Five", file: "assets/levels/L5.svg" },
    { n: 6, label: "Level Six", file: "assets/levels/L6.svg" }
  ];

  const UNKNOWN_LEVEL_ICON = "assets/levels/unknown.svg";

  /* Skład spotkania — na stałe, bez zapisów i bez wpisywania edytorów */
  const ROSTER = [
    { nick: "miodeq", role: "mentor" },
    { nick: "Wcrhu", role: "mentor" },
    { nick: "rosmana06", role: "editor" },
    { nick: "squnxik", role: "editor" },
    { nick: "tlewandster", role: "editor" }
  ];

  const $ = (selector, root = document) => root.querySelector(selector);

  const esc = (value) =>
    String(value === undefined || value === null ? "" : value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[character]));

  const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const wazeLink = (lon, lat, segment) =>
    "https://www.waze.com/pl/editor?env=row&lon=" + lon + "&lat=" + lat + "&zoom=5&segments=" + segment;

  const personByNick = (nick) =>
    ROSTER.find((person) => person.nick.toLowerCase() === String(nick || "").toLowerCase()) || null;

  const canonicalNick = (nick) => {
    const person = personByNick(nick);
    return person ? person.nick : "";
  };

  const validLevel = (value) => {
    const level = parseInt(value, 10);
    return level >= 1 && level <= 6 ? level : null;
  };

  /* ---------------- dane ---------------- */

  const DEFAULT_DATA = {
    version: 4,
    updatedAt: "",
    levels: {},
    tasks: [
      { id: "t01", link: wazeLink("19.457512", "51.759282", "395128372"), task: "Split, poprawa segmentów", assignee: "", done: false, doneBy: "", doneAt: "" },
      { id: "t02", link: wazeLink("19.461004", "51.761977", "395128399"), task: "Zawracanie do poprawy", assignee: "", done: false, doneBy: "", doneAt: "" },
      { id: "t03", link: wazeLink("19.450288", "51.756664", "395128412"), task: "Skrzyżowanie typu H — przeciągnięcie pn–pd", assignee: "", done: false, doneBy: "", doneAt: "" },
      { id: "t04", link: wazeLink("19.468855", "51.754101", "395128455"), task: "Brakuje segmentu, przerobić na H", assignee: "", done: false, doneBy: "", doneAt: "" },
      { id: "t05", link: wazeLink("19.443920", "51.763830", "395128501"), task: "Ścieżki się rozjeżdżają", assignee: "", done: false, doneBy: "", doneAt: "" },
      { id: "t06", link: wazeLink("19.472611", "51.758240", "395128544"), task: "Poprawa geometrii po nowym rondzie", assignee: "", done: false, doneBy: "", doneAt: "" }
    ]
  };

  const clone = (value) => JSON.parse(JSON.stringify(value));

  let data = clone(DEFAULT_DATA);
  let admin = sessionStorage.getItem("mentor-cafe-2026:admin") === "1";
  let dirty = false;
  let query = "";

  /* ---------------- zapis / odczyt ---------------- */

  function normalize(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const levels = {};

    ROSTER.forEach((person) => {
      const value = source.levels && source.levels[person.nick];
      levels[person.nick] = validLevel(value);
    });

    const tasks = (Array.isArray(source.tasks) ? source.tasks : [])
      .filter((task) => task && typeof task === "object" && task.id)
      .map((task) => ({
        id: String(task.id),
        link: String(task.link || ""),
        task: String(task.task || ""),
        assignee: canonicalNick(task.assignee),
        done: Boolean(task.done),
        doneBy: task.done && typeof task.doneBy === "string" ? task.doneBy.slice(0, 32) : "",
        doneAt: task.done && typeof task.doneAt === "string" ? task.doneAt : ""
      }));

    return {
      version: 4,
      updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : "",
      levels: levels,
      tasks: Array.isArray(source.tasks) ? tasks : clone(DEFAULT_DATA.tasks)
    };
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (error) {
      toast("Nie udało się zapisać w przeglądarce");
    }
  }

  function persist() {
    data.updatedAt = new Date().toISOString();
    saveLocal();
    dirty = false;
    syncSaveButton();
  }

  function markDirty() {
    dirty = true;
    syncSaveButton();
  }

  function syncSaveButton() {
    const button = $("#saveBtn");
    if (!button) return;
    button.disabled = !dirty;
    button.classList.toggle("is-dirty", dirty);
  }

  function readStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? normalize(JSON.parse(raw)) : null;
    } catch (error) {
      return null;
    }
  }

  async function readRepoData() {
    try {
      const response = await fetch(DATA_FILE + "?t=" + Date.now(), { cache: "no-store" });
      if (!response.ok) return null;
      const json = await response.json();
      return json && typeof json === "object" ? normalize(json) : null;
    } catch (error) {
      return null;
    }
  }

  /* ---------------- pomocnicze ---------------- */

  const levelOf = (nick) => (data.levels ? data.levels[canonicalNick(nick)] : null) || null;
  const levelSrc = (level) => (level ? LEVELS[level - 1].file : UNKNOWN_LEVEL_ICON);
  const levelLabel = (level) => (level ? LEVELS[level - 1].label : "poziom nieznany");

  const editorCount = () => ROSTER.filter((person) => person.role === "editor").length;

  const formatWhen = (iso) => {
    if (!iso) return "";
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("pl-PL", { day: "2-digit", month: "2-digit" }) +
      ", " + date.toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  };

  let toastTimer = null;

  function toast(message) {
    const element = $("#toast");
    if (!element) return;
    element.textContent = message;
    element.hidden = false;
    requestAnimationFrame(() => element.classList.add("show"));
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      element.classList.remove("show");
      toastTimer = setTimeout(() => { element.hidden = true; }, 240);
    }, 2800);
  }

  /* ---------------- render: karta wydarzenia ---------------- */

  function renderHeroStats() {
    const total = data.tasks.length;
    const done = data.tasks.filter((task) => task.done).length;
    const percent = total ? Math.round((done / total) * 100) : 0;

    const items = [
      { label: "Zadania", value: total },
      { label: "Zaliczone", value: done },
      { label: "Edytorzy", value: editorCount() },
      { label: "Postęp", value: percent + "%" }
    ];

    $("#heroStats").innerHTML = items
      .map((item) => '<div class="stat"><strong>' + esc(item.value) + "</strong><span>" + esc(item.label) + "</span></div>")
      .join("");
  }

  function renderLevelsLegend() {
    $("#levelsLegend").innerHTML = LEVELS.map(
      (level) =>
        '<div class="level-cell">' +
          '<img src="' + level.file + '" alt="' + esc(level.label) + '" width="52" height="52" loading="lazy" />' +
          "<span>" + esc(level.label).toUpperCase() + "</span>" +
        "</div>"
    ).join("");
  }

  /* ---------------- render: osoby ---------------- */

  function personChip(person) {
    const level = levelOf(person.nick);
    const own = data.tasks.filter((task) => task.assignee === person.nick);
    const done = own.filter((task) => task.done).length;

    const levelControl = admin
      ? '<select class="chip-level" data-act="level" data-nick="' + esc(person.nick) + '" aria-label="Poziom ' + esc(person.nick) + '">' +
          '<option value=""' + (level ? "" : " selected") + ">poziom ?</option>" +
          LEVELS.map(
            (item) => '<option value="' + item.n + '"' + (item.n === level ? " selected" : "") + ">" + item.label + "</option>"
          ).join("") +
        "</select>"
      : "<span>" + (level ? esc(levelLabel(level)) : "poziom do pobrania") + " · " + done + "/" + own.length + " zadań</span>";

    return (
      '<div class="person' + (person.role === "mentor" ? " is-mentor" : "") + '">' +
        '<img class="person-ava" src="' + levelSrc(level) + '" alt="' + esc(levelLabel(level)) + '" width="42" height="42" loading="lazy" />' +
        '<div class="person-meta"><strong>' + esc(person.nick) + "</strong>" + levelControl + "</div>" +
        '<a class="person-link" href="' + esc(WAZE_PROFILE + encodeURIComponent(person.nick)) + '" target="_blank" rel="noopener noreferrer" title="Profil Waze: ' + esc(person.nick) + '">↗</a>' +
      "</div>"
    );
  }

  function renderPeople() {
    const mentors = ROSTER.filter((person) => person.role === "mentor");
    const editors = ROSTER.filter((person) => person.role === "editor");

    $("#mentorList").innerHTML = mentors.map(personChip).join("");
    $("#editorList").innerHTML = editors.map(personChip).join("");

    const assigned = data.tasks.filter((task) => task.assignee).length;
    $("#mentorSummary").textContent = mentors.map((person) => person.nick).join(" i ") + " prowadzą spotkanie.";

    const done = data.tasks.filter((task) => task.done).length;
    $("#editorSummary").textContent =
      editors.length + " edytorów · " + assigned + " z " + data.tasks.length + " zadań przypisanych · " + done + " zaliczonych.";
  }

  function setLevelStatus(state, text) {
    const element = $("#levelStatus");
    if (!element) return;
    element.dataset.state = state;
    element.textContent = text;
  }

  /* ---------------- render: tabela ---------------- */

  function filteredTasks() {
    const needle = query.trim().toLowerCase();
    if (!needle) return data.tasks;

    return data.tasks.filter((task) =>
      [task.task, task.link, task.assignee].join(" ").toLowerCase().includes(needle)
    );
  }

  function doneCell(task) {
    const allowed = admin || Boolean(task.assignee);

    if (task.done) {
      const meta = task.doneBy
        ? '<span class="done-meta">' + esc(task.doneBy) + " · " + esc(formatWhen(task.doneAt)) + "</span>"
        : "";

      if (allowed) {
        return (
          '<button class="mark-btn is-done" type="button" data-act="mark" data-id="' + esc(task.id) + '" title="Cofnij zaliczenie">✓ Zaliczone</button>' + meta
        );
      }
      return '<span class="done-pill">✓ Zaliczone</span>' + meta;
    }

    if (allowed) {
      return '<button class="mark-btn" type="button" data-act="mark" data-id="' + esc(task.id) + '" title="Oznacz jako zaliczone">Zalicz ✓</button>';
    }

    return '<span class="muted small">nieprzypisane</span>';
  }

  function viewRow(task) {
    const link = String(task.link || "").trim();
    const person = personByNick(task.assignee);
    const level = person ? levelOf(person.nick) : null;

    const linkCell = link
      ? '<a class="link-chip" href="' + esc(link) + '" target="_blank" rel="noopener noreferrer" title="' + esc(link) + '">' +
          '<span class="link-dot"></span>' +
          '<span class="link-text">' + esc(link) + "</span>" +
          '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16 16 8M9 8h7v7"/></svg>' +
        "</a>"
      : '<span class="muted">—</span>';

    const editorCell = person
      ? '<span class="editor"><img src="' + levelSrc(level) + '" alt="' + esc(levelLabel(level)) + '" title="' + esc(levelLabel(level)) + '" /><span>' + esc(person.nick) + "</span></span>"
      : '<span class="muted small">nieprzypisany</span>';

    return (
      '<tr class="' + (task.done ? "done" : "") + '">' +
        '<td class="col-link">' + linkCell + "</td>" +
        '<td class="col-editor">' + editorCell + "</td>" +
        '<td class="col-task">' + (esc(task.task) || '<span class="muted">—</span>') + "</td>" +
        '<td class="col-done">' + doneCell(task) + "</td>" +
      "</tr>"
    );
  }

  function editRow(task) {
    const options = ROSTER.map(
      (person) =>
        '<option value="' + esc(person.nick) + '"' + (person.nick === task.assignee ? " selected" : "") + ">" +
          esc(person.nick) + (person.role === "mentor" ? " (mentor)" : "") +
        "</option>"
    ).join("");

    return (
      '<tr class="' + (task.done ? "done" : "") + '">' +
        '<td class="col-link">' +
          '<input class="cell-input" type="url" data-act="link" data-id="' + esc(task.id) + '" value="' + esc(task.link) + '" placeholder="https://www.waze.com/pl/editor?…" spellcheck="false" aria-label="Link permalink" />' +
        "</td>" +
        '<td class="col-editor">' +
          '<select class="cell-select" data-act="assignee" data-id="' + esc(task.id) + '" aria-label="Przypisz edytora">' +
            '<option value=""' + (task.assignee ? "" : " selected") + ">— nieprzypisany —</option>" +
            options +
          "</select>" +
        "</td>" +
        '<td class="col-task">' +
          '<input class="cell-input" type="text" data-act="task" data-id="' + esc(task.id) + '" value="' + esc(task.task) + '" placeholder="Co trzeba zrobić?" aria-label="Zadanie do wykonania" />' +
        "</td>" +
        '<td class="col-done">' +
          '<label class="check">' +
            '<input type="checkbox" data-act="toggle" data-id="' + esc(task.id) + '"' + (task.done ? " checked" : "") + ' aria-label="Zadanie zaliczone" />' +
            '<span class="check-box" aria-hidden="true"></span>' +
          "</label>" +
        "</td>" +
        '<td class="col-actions">' +
          '<button class="icon-btn" type="button" data-act="del-task" data-id="' + esc(task.id) + '" title="Usuń zadanie" aria-label="Usuń zadanie">✕</button>' +
        "</td>" +
      "</tr>"
    );
  }

  function renderTable() {
    const rows = filteredTasks();
    $("#tasksBody").innerHTML = rows.map(admin ? editRow : viewRow).join("");

    const total = data.tasks.length;
    const done = data.tasks.filter((task) => task.done).length;
    const percent = total ? Math.round((done / total) * 100) : 0;

    $("#progressBar").style.width = percent + "%";
    $("#progressLabel").textContent = percent + "%";
    $("#emptyState").hidden = rows.length > 0;

    $("#tasksSummary").innerHTML = total
      ? "<strong>" + done + "</strong> z <strong>" + total + "</strong> zadań zaliczonych" +
        (rows.length !== total ? " · filtr: " + rows.length : "")
      : "Brak zadań — admin dodaje je przyciskiem „+ Zadanie”.";

    $("#tasksHint").textContent = admin
      ? "Tryb admina: przypisz edytora, zmień treść lub usuń zadanie, potem „Zapisz zmiany” i pobierz data.json."
      : "Kliknij „Zalicz”, gdy zadanie jest zrobione — zapisze się nick przypisanego edytora i godzina.";
  }

  /* ---------------- render zbiorczy ---------------- */

  function renderAll() {
    document.body.classList.toggle("is-admin", admin);
    renderHeroStats();
    renderLevelsLegend();
    renderPeople();
    renderTable();
    syncSaveButton();
  }

  /* ---------------- tryb admina ---------------- */

  function applyAdminChrome() {
    document.body.classList.toggle("is-admin", admin);
    $("#adminBar").hidden = !admin;
    $("#adminBtn").classList.toggle("active", admin);
    $("#adminBtnLabel").textContent = admin ? "Wyloguj" : "Admin";
  }

  function setAdmin(next) {
    admin = Boolean(next);
    if (admin) sessionStorage.setItem("mentor-cafe-2026:admin", "1");
    else sessionStorage.removeItem("mentor-cafe-2026:admin");
    applyAdminChrome();
    renderAll();
  }

  function logout() {
    if (dirty && !window.confirm("Masz niezapisane zmiany. Wylogować i je odrzucić?")) return;
    data = readStore() || data;
    dirty = false;
    setAdmin(false);
    toast("Wylogowano — tryb tylko do odczytu");
  }

  function openLogin() {
    $("#loginModal").hidden = false;
    $("#loginError").hidden = true;
    $("#loginPassword").value = "";
    setTimeout(() => $("#loginPassword").focus(), 60);
  }

  const closeLogin = () => { $("#loginModal").hidden = true; };

  /* ---------------- poziomy z Waze (best effort) ---------------- */

  const PROXY_BUILDERS = [
    (url) => "https://api.allorigins.win/raw?url=" + encodeURIComponent(url),
    (url) => "https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(url),
    (url) => "https://corsproxy.io/?url=" + encodeURIComponent(url)
  ];

  async function fetchProfileHtml(buildUrl, url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(buildUrl(url), { signal: controller.signal, credentials: "omit", cache: "no-store" });
      if (!response.ok) return "";
      return await response.text();
    } catch (error) {
      return "";
    } finally {
      clearTimeout(timer);
    }
  }

  async function detectLevel(nick) {
    const url = WAZE_PROFILE + encodeURIComponent(nick);
    const pages = await Promise.all(PROXY_BUILDERS.map((build) => fetchProfileHtml(build, url)));

    for (const html of pages) {
      if (!html || html.length < 200) continue;
      if (html.toLowerCase().indexOf(nick.toLowerCase()) === -1) continue;
      const match = html.match(/user-icon-level-([1-6])\b/);
      if (match) return parseInt(match[1], 10);
    }
    return null;
  }

  async function syncLevels(force) {
    const lastCheck = Number(localStorage.getItem(LEVELS_CHECKED_KEY) || 0);
    const stale = Date.now() - lastCheck > 12 * 60 * 60 * 1000;
    const missing = ROSTER.filter((person) => !levelOf(person.nick));
    const targets = force || stale ? ROSTER : missing;

    if (!targets.length) {
      setLevelStatus("ok", "Poziomy są już w danych tabeli.");
      return;
    }

    setLevelStatus("loading", "Pobieram poziomy z profili Waze…");

    const found = await Promise.all(targets.map((person) => detectLevel(person.nick)));
    const hits = [];

    targets.forEach((person, index) => {
      if (found[index]) {
        data.levels[person.nick] = found[index];
        hits.push(person.nick);
      }
    });

    localStorage.setItem(LEVELS_CHECKED_KEY, String(Date.now()));

    if (hits.length) {
      saveLocal();
      renderPeople();
      renderTable();
      setLevelStatus("ok", "Poziomy pobrane z Waze: " + hits.join(", ") + ".");
      return;
    }

    setLevelStatus(
      "fallback",
      "Waze udostępnia profil tylko zalogowanym edytorom (gość dostaje 403), więc poziom ustawia admin w kartach osób."
    );
  }

  /* ---------------- zdarzenia: admin ---------------- */

  $("#adminBtn").addEventListener("click", () => {
    if (admin) logout();
    else openLogin();
  });

  $("#logoutBtn").addEventListener("click", logout);

  $("#loginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#loginPassword");

    if (input.value === ADMIN_PASSWORD) {
      input.value = "";
      closeLogin();
      setAdmin(true);
      toast("Zalogowano — przypisujesz edytorów i edytujesz zadania");
      return;
    }

    $("#loginError").hidden = false;
    const card = $(".modal-card");
    card.classList.remove("shake");
    void card.offsetWidth;
    card.classList.add("shake");
    input.select();
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) closeLogin();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("#loginModal").hidden) closeLogin();
  });

  $("#saveBtn").addEventListener("click", () => {
    persist();
    renderAll();
    toast("Zapisano zmiany — pobierz data.json, żeby wszyscy je zobaczyli");
  });

  $("#resetBtn").addEventListener("click", () => {
    if (!window.confirm("Wyczyścić tabelę do stanu startowego? Znikną przypisania, zaliczenia i poziomy.")) return;
    data = clone(DEFAULT_DATA);
    localStorage.removeItem(LEVELS_CHECKED_KEY);
    persist();
    renderAll();
    toast("Dane wyczyszczone");
  });

  $("#addTaskBtn").addEventListener("click", () => {
    const task = { id: uid("t"), link: "", task: "", assignee: "", done: false, doneBy: "", doneAt: "" };
    data.tasks.unshift(task);
    markDirty();
    renderTable();
    renderHeroStats();

    const input = $('#tasksBody [data-act="task"][data-id="' + task.id + '"]');
    if (input) {
      input.focus();
      input.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });

  $("#exportBtn").addEventListener("click", () => {
    persist();
    renderAll();

    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = DATA_FILE;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast("Pobrano data.json — wgraj go do repozytorium obok index.html");
  });

  $("#importBtn").addEventListener("click", () => $("#importFile").click());

  $("#importFile").addEventListener("change", (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (!parsed || !Array.isArray(parsed.tasks)) throw new Error("zły format");
        data = normalize(parsed);
        persist();
        renderAll();
        toast("Wczytano data.json: " + data.tasks.length + " zadań");
      } catch (error) {
        toast("Nie udało się wczytać pliku JSON");
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  });

  /* ---------------- zdarzenia: osoby ---------------- */

  function bindPeople(container) {
    container.addEventListener("change", (event) => {
      const field = event.target.closest('[data-act="level"]');
      if (!field || !admin) return;

      const person = personByNick(field.dataset.nick);
      if (!person) return;

      data.levels[person.nick] = validLevel(field.value);
      markDirty();
      renderAll();
    });
  }

  bindPeople($("#mentorList"));
  bindPeople($("#editorList"));

  /* ---------------- zdarzenia: tabela ---------------- */

  $("#tasksBody").addEventListener("input", (event) => {
    const field = event.target.closest("[data-act]");
    if (!field || !admin) return;

    const task = data.tasks.find((item) => item.id === field.dataset.id);
    if (!task) return;

    if (field.dataset.act === "link") {
      task.link = field.value.trim();
      markDirty();
    } else if (field.dataset.act === "task") {
      task.task = field.value;
      markDirty();
    }
  });

  $("#tasksBody").addEventListener("change", (event) => {
    const field = event.target.closest("[data-act]");
    if (!field || !admin) return;

    const task = data.tasks.find((item) => item.id === field.dataset.id);
    if (!task) return;

    if (field.dataset.act === "assignee") {
      task.assignee = canonicalNick(field.value);
      markDirty();
      renderPeople();
      renderHeroStats();
    } else if (field.dataset.act === "toggle") {
      task.done = field.checked;
      task.doneBy = field.checked ? task.assignee || "admin" : "";
      task.doneAt = field.checked ? new Date().toISOString() : "";
      markDirty();
      renderTable();
      renderHeroStats();
      renderPeople();
    }
  });

  $("#tasksBody").addEventListener("click", (event) => {
    const markButton = event.target.closest('[data-act="mark"]');
    if (markButton) {
      const task = data.tasks.find((item) => item.id === markButton.dataset.id);
      if (!task || (!admin && !task.assignee)) return;

      task.done = !task.done;
      task.doneBy = task.done ? (admin ? "admin" : task.assignee) : "";
      task.doneAt = task.done ? new Date().toISOString() : "";
      persist();
      renderAll();
      toast(task.done ? "Zaliczone: " + task.task : "Cofnięto zaliczenie");
      return;
    }

    if (!admin) return;
    const deleteButton = event.target.closest('[data-act="del-task"]');
    if (!deleteButton) return;

    data.tasks = data.tasks.filter((task) => task.id !== deleteButton.dataset.id);
    markDirty();
    renderAll();
    toast("Usunięto zadanie");
  });

  /* ---------------- wyszukiwanie ---------------- */

  $("#searchInput").addEventListener("input", (event) => {
    query = event.target.value;
    renderTable();
  });

  window.addEventListener("beforeunload", (event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = "";
  });

  /* ---------------- odświeżanie z data.json (co 60 s) ---------------- */

  async function pollRemote() {
    if (dirty) return;

    const remote = await readRepoData();
    if (!remote || !remote.updatedAt) return;
    if (remote.updatedAt <= (data.updatedAt || "")) return;

    data = remote;
    saveLocal();
    renderAll();
    toast("Tabela zaktualizowana z data.json");
  }

  setInterval(pollRemote, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pollRemote();
  });

  /* ---------------- start ---------------- */

  async function boot() {
    const stored = readStore();
    const remote = await readRepoData();

    if (stored && remote && remote.updatedAt && remote.updatedAt > (stored.updatedAt || "")) {
      data = remote;
    } else {
      data = stored || remote || clone(DEFAULT_DATA);
    }

    applyAdminChrome();
    renderAll();
    syncLevels(false);
  }

  boot();
})();
