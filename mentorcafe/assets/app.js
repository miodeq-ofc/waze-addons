/* =========================================================
   Mentor Café 2026 · Łódź — logika strony
   Czysty HTML/CSS/JS: brak backendu, brak PHP.
   Stała lista: 2 mentorów + 3 edytorów, poziomy wpisane na stałe.
   Tabela: każda zmiana admina od razu commituje data.json przez GitHub API.
   ========================================================= */
(() => {
  "use strict";

  const STORE_KEY = "mentor-cafe-2026:data:v5";
  const ADMIN_KEY = "mentor-cafe-2026:admin";
  const TOKEN_KEY = "mentor-cafe-2026:gh-token";
  const DATA_FILE = "data.json";
  const ADMIN_PASSWORD = "1912";
  const REFRESH_MS = 10000;
  const PUSH_DELAY_MS = 1200;
  const WAZE_PROFILE = "https://www.waze.com/pl/user/editor/";

  /* Repozytorium, w którym leży strona i data.json */
  const GITHUB = {
    owner: "miodeq-ofc",
    repo: "waze-addons",
    branch: "main",
    path: "mentorcafe/data.json",
    api: "https://api.github.com/repos/miodeq-ofc/waze-addons/contents/mentorcafe/data.json"
  };

  /* Oficjalne ikony poziomów WME — pobrane raz, leżą lokalnie */
  const LEVELS = [
    { n: 1, label: "Level 1", file: "assets/levels/L1.svg" },
    { n: 2, label: "Level 2", file: "assets/levels/L2.svg" },
    { n: 3, label: "Level 3", file: "assets/levels/L3.svg" },
    { n: 4, label: "Level 4", file: "assets/levels/L4.svg" },
    { n: 5, label: "Level 5", file: "assets/levels/L5.svg" },
    { n: 6, label: "Level 6", file: "assets/levels/L6.svg" }
  ];

  const UNKNOWN_LEVEL_ICON = "assets/levels/unknown.svg";

  /* Skład spotkania na stałe — bez zapisów, bez dodawania osób */
  /* Wcrhu pierwszy jako mentor, miodeq pod nim */
  const ROSTER = [
    { nick: "Wcrhu", role: "mentor", level: 6 },
    { nick: "Miodeq", role: "mentor", level: 4 },
    { nick: "rosmana06", role: "editor", level: 2 },
    { nick: "squnxik", role: "editor", level: 3 },
    { nick: "tlewandster", role: "editor", level: 2 }
  ];

  /* Lista zadań NIE jest wpisana w kod — jedynym źródłem jest zawsze data.json */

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

  const clone = (value) => JSON.parse(JSON.stringify(value));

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

  const defaultLevels = () => {
    const levels = {};
    ROSTER.forEach((person) => { levels[person.nick] = person.level; });
    return levels;
  };

  /* Awaryjny stan, gdy data.json jest chwilowo nieosiągalny: zero zadań, zero dopisywania */
  const DEFAULT_DATA = {
    version: 5,
    updatedAt: "",
    showLinks: false,
    levels: defaultLevels(),
    tasks: []
  };

  let data = clone(DEFAULT_DATA);
  let admin = false;
  let query = "";

  /* ---------------- dane ---------------- */

  function normalize(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const levels = {};

    ROSTER.forEach((person) => {
      const value = source.levels && Object.prototype.hasOwnProperty.call(source.levels, person.nick)
        ? source.levels[person.nick]
        : person.level;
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
      version: 5,
      updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : "",
      showLinks: Boolean(source.showLinks),
      levels: levels,
      tasks: tasks
    };
  }

  function saveLocal() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (error) {
      toast("Nie udało się zapisać w przeglądarce");
    }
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
      const response = await fetch(DATA_FILE + "?nocache=" + Date.now() + "-" + Math.random().toString(36).slice(2, 7), {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" }
      });
      if (!response.ok) return null;
      const json = await response.json();
      return json && typeof json === "object" ? normalize(json) : null;
    } catch (error) {
      return null;
    }
  }

  /* ---------------- token + GitHub ---------------- */

  function getToken() {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || "";
  }

  function storeToken(value, remember) {
    sessionStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_KEY);
    if (!value) return;
    (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, value);
  }

  function ghHeaders(token) {
    return {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    };
  }

  function toBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary);
  }

  async function ghGetFile(token) {
    const response = await fetch(GITHUB.api + "?ref=" + GITHUB.branch + "&t=" + Date.now(), {
      headers: ghHeaders(token),
      cache: "no-store"
    });

    if (response.status === 404) return null;
    if (response.status === 401) throw new Error("token odrzucony (401)");
    if (!response.ok) throw new Error("GitHub " + response.status);

    const json = await response.json();
    return { sha: json.sha };
  }

  async function ghWrite(labels, token) {
    const message = "Mentor Café: " + labels.join(", ");
    const content = toBase64(JSON.stringify(data, null, 2) + "\n");

    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await ghGetFile(token);
      const body = { message: message, content: content, branch: GITHUB.branch };
      if (head && head.sha) body.sha = head.sha;

      const response = await fetch(GITHUB.api, {
        method: "PUT",
        headers: ghHeaders(token),
        body: JSON.stringify(body)
      });

      if (response.ok) return;

      if (response.status === 409 || response.status === 422) continue;

      const info = await response.json().catch(() => null);
      if (response.status === 401 || response.status === 403) {
        throw new Error("token bez uprawnień do zapisu (Contents: Read and write)");
      }
      throw new Error((info && info.message) || "HTTP " + response.status);
    }

    throw new Error("konflikt wersji pliku — spróbuj jeszcze raz");
  }

  const pendingLabels = new Set();
  let pushTimer = null;
  let pushBusy = false;

  function timeNow() {
    return new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  }

  function setSync(state, text) {
    const element = $("#syncState");
    if (!element) return;
    element.dataset.state = state;
    element.textContent = text;
  }

  function queuePush(label) {
    if (!admin) return;

    if (label) pendingLabels.add(label);

    if (!getToken()) {
      setSync("warn", "Brak tokenu — zmiany tylko w tej przeglądarce");
      return;
    }

    setSync("busy", "Zapisuję na GitHub…");
    clearTimeout(pushTimer);
    pushTimer = setTimeout(flushPush, PUSH_DELAY_MS);
  }

  async function flushPush() {
    if (pushBusy || pendingLabels.size === 0) return;

    const token = getToken();
    if (!token) return;

    const labels = Array.from(pendingLabels);
    pendingLabels.clear();
    pushBusy = true;

    try {
      await ghWrite(labels, token);
      setSync("ok", "Na GitHubie · " + timeNow());
      toast("Zapisane na GitHubie — wszyscy zobaczą zmianę w ciągu minuty");
    } catch (error) {
      labels.forEach((label) => pendingLabels.add(label));
      setSync("error", "Błąd zapisu: " + error.message);
      toast("GitHub nie przyjął zapisu: " + error.message);
    } finally {
      pushBusy = false;
    }
  }

  /* Zapis lokalny + natychmiastowa wysyłka na GitHub */
  function commit(label) {
    data.updatedAt = new Date().toISOString();
    saveLocal();
    queuePush(label);
  }

  /* ---------------- pomocnicze ---------------- */

  const levelOf = (nick) => (data.levels ? data.levels[canonicalNick(nick)] : null) || null;
  const levelSrc = (level) => (level ? LEVELS[level - 1].file : UNKNOWN_LEVEL_ICON);
  const levelLabel = (level) => (level ? LEVELS[level - 1].label : "poziom nieznany");

  const editorCount = () => ROSTER.filter((person) => person.role === "editor").length;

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
    }, 3000);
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
      : "<span>" + esc(levelLabel(level)) + " · " + done + "/" + own.length + " zadań</span>";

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

  /* ---------------- render: tabela ---------------- */

  /* Bez admina widać wszystkie zadania: link, edytor, treść i status */
  function filteredTasks() {
    const visible = data.tasks;
    const needle = query.trim().toLowerCase();
    if (!needle) return visible;

    return visible.filter((task) =>
      [task.task, task.link, task.assignee].join(" ").toLowerCase().includes(needle)
    );
  }

  function doneCell(task) {
    if (task.done) return '<span class="done-pill">✓ Zaliczone</span>';
    return '<span class="todo-pill">Do wykonania</span>';
  }

  function viewRow(task) {
    const link = String(task.link || "").trim();
    const person = personByNick(task.assignee);
    const level = person ? levelOf(person.nick) : null;

    /* linki są ukryte, dopóki admin nie włączy ich przełącznikiem */
    const linkCell = link && data.showLinks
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
        '<td class="col-link" data-label="Link">' + linkCell + "</td>" +
        '<td class="col-editor" data-label="Edytor">' + editorCell + "</td>" +
        /* treść zadania widać dopiero po zaliczeniu — wcześniej tylko kreska */
        '<td class="col-task" data-label="Zadanie do wykonania">' + (task.done ? (esc(task.task) || '<span class="muted">—</span>') : '<span class="muted">—</span>') + "</td>" +
        '<td class="col-done" data-label="Status">' + doneCell(task) + "</td>" +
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
        '<td class="col-link" data-label="Link">' +
          '<input class="cell-input" type="url" data-act="link" data-id="' + esc(task.id) + '" value="' + esc(task.link) + '" placeholder="https://www.waze.com/pl/editor?…" spellcheck="false" aria-label="Link permalink" />' +
        "</td>" +
        '<td class="col-editor" data-label="Edytor">' +
          '<select class="cell-select" data-act="assignee" data-id="' + esc(task.id) + '" aria-label="Przypisz edytora">' +
            '<option value=""' + (task.assignee ? "" : " selected") + ">— nieprzypisany —</option>" +
            options +
          "</select>" +
        "</td>" +
        '<td class="col-task" data-label="Zadanie do wykonania">' +
          '<input class="cell-input" type="text" data-act="task" data-id="' + esc(task.id) + '" value="' + esc(task.task) + '" placeholder="Co trzeba zrobić?" aria-label="Zadanie do wykonania" />' +
        "</td>" +
        '<td class="col-done" data-label="Status">' +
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

    $("#tasksTitle").textContent = admin ? "Zadania do wykonania" : "Zadania";

    $("#tasksSummary").innerHTML = total
      ? "<strong>" + done + "</strong> z <strong>" + total + "</strong> zadań zaliczonych" +
        (query.trim() ? " · filtr: " + rows.length : "")
      : "Brak zadań.";

    $("#emptyState").textContent = admin || query.trim()
      ? "Brak wyników — zmień frazę w wyszukiwaniu."
      : "Brak zadań.";
  }

  /* ---------------- render zbiorczy ---------------- */

  function renderAll() {
    document.body.classList.toggle("is-admin", admin);
    renderHeroStats();
    renderLevelsLegend();
    renderPeople();
    renderTable();
  }

  /* ---------------- tryb admina ---------------- */

  function applyAdminChrome() {
    document.body.classList.toggle("is-admin", admin);
    $("#adminBar").hidden = !admin;
    $("#adminBtn").classList.toggle("active", admin);
    $("#adminBtnLabel").textContent = admin ? "Wyloguj" : "Admin";

    const linksToggle = $("#showLinksToggle");
    if (linksToggle) linksToggle.checked = Boolean(data.showLinks);
  }

  function setAdmin(next) {
    admin = Boolean(next);
    sessionStorage.removeItem(ADMIN_KEY);
    applyAdminChrome();
    renderAll();
    if (admin) {
      if (getToken()) setSync("idle", "Gotowe do zapisu");
      else setSync("warn", "Brak tokenu — zmiany tylko w tej przeglądarce");
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    data = readStore() || data;
    setAdmin(false);
    toast("Wylogowano — tryb tylko do odczytu");
  }

  function openLogin() {
    $("#loginModal").hidden = false;
    resetOtp(false);
    setTimeout(() => {
      const first = otpCells()[0];
      if (first) first.focus();
    }, 80);
  }

  const closeLogin = () => { $("#loginModal").hidden = true; };

  function openToken() {
    const input = $("#tokenInput");
    input.value = getToken();
    $("#tokenRemember").checked = true;
    $("#tokenError").hidden = true;
    $("#tokenModal").hidden = false;
    setTimeout(() => input.focus(), 60);
  }

  const closeToken = () => { $("#tokenModal").hidden = true; };

  /* ---------------- potwierdzanie usunięcia ---------------- */

  let confirmResolve = null;

  function askConfirm(title, text, okLabel) {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      $("#confirmTitle").textContent = title;
      $("#confirmText").textContent = text;
      $("#confirmOk").textContent = okLabel || "Usuń";
      $("#confirmModal").hidden = false;
      setTimeout(() => $("#confirmOk").focus(), 60);
    });
  }

  function closeConfirm(result) {
    if ($("#confirmModal").hidden) return;
    $("#confirmModal").hidden = true;
    const resolve = confirmResolve;
    confirmResolve = null;
    if (resolve) resolve(Boolean(result));
  }

  $("#confirmOk").addEventListener("click", () => closeConfirm(true));
  $("#confirmModal").addEventListener("click", (event) => {
    if (event.target.closest("[data-close-confirm]")) closeConfirm(false);
  });

  /* ---------------- zdarzenia: admin ---------------- */

  $("#adminBtn").addEventListener("click", () => {
    if (admin) logout();
    else openLogin();
  });

  $("#logoutBtn").addEventListener("click", logout);

  /* przełącznik: linki widoczne dla wszystkich czy tylko dla admina */
  $("#showLinksToggle").addEventListener("change", (event) => {
    data.showLinks = event.target.checked;
    commit(data.showLinks ? "pokazano linki" : "ukryto linki");
    renderAll();
    applyAdminChrome();
    toast(
      data.showLinks
        ? "Linki widoczne dla wszystkich — zapisuję na GitHubie"
        : "Linki znów ukryte — zapisuję na GitHubie"
    );
  });

  /* ---------------- logowanie: 4 cyfry, sprawdzanie od razu ---------------- */

  const otpCells = () => Array.from(document.querySelectorAll("#otpInputs .otp-cell"));
  const otpValue = () => otpCells().map((cell) => cell.value).join("");
  const setOtpState = (state) => { $("#otpInputs").dataset.state = state; };

  function resetOtp(focus) {
    otpCells().forEach((cell) => {
      cell.value = "";
      cell.classList.remove("filled");
    });
    setOtpState("idle");
    $("#loginError").hidden = true;
    if (focus) {
      const first = otpCells()[0];
      if (first) first.focus();
    }
  }

  function failOtp() {
    setOtpState("error");
    $("#loginError").hidden = false;
    const form = $("#loginForm");
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
    setTimeout(() => resetOtp(true), 420);
  }

  function submitLogin() {
    if (otpValue().length < otpCells().length) return;

    if (otpValue() !== ADMIN_PASSWORD) {
      failOtp();
      return;
    }

    resetOtp(false);
    closeLogin();
    setAdmin(true);
    toast("Zalogowano — zmiany zapisują się od razu na GitHub");
    if (!getToken()) openToken();
  }

  $("#otpInputs").addEventListener("input", (event) => {
    const cell = event.target.closest(".otp-cell");
    if (!cell) return;

    cell.value = cell.value.replace(/\D/g, "").slice(-1);
    cell.classList.toggle("filled", Boolean(cell.value));
    $("#loginError").hidden = true;
    if (cell.value) setOtpState("idle");
    if (!cell.value) return;

    const cells = otpCells();
    const index = cells.indexOf(cell);

    if (otpValue().length === cells.length) submitLogin();
    else if (index < cells.length - 1) cells[index + 1].focus();
  });

  $("#otpInputs").addEventListener("keydown", (event) => {
    const cell = event.target.closest(".otp-cell");
    if (!cell) return;

    const cells = otpCells();
    const index = cells.indexOf(cell);

    if (event.key === "Backspace" && !cell.value && index > 0) {
      event.preventDefault();
      const previous = cells[index - 1];
      previous.value = "";
      previous.classList.remove("filled");
      previous.focus();
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      cells[index - 1].focus();
    } else if (event.key === "ArrowRight" && index < cells.length - 1) {
      event.preventDefault();
      cells[index + 1].focus();
    }
  });

  $("#otpInputs").addEventListener("paste", (event) => {
    const raw = (event.clipboardData || window.clipboardData).getData("text") || "";
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    if (!digits) return;

    event.preventDefault();
    const cells = otpCells();
    cells.forEach((cell, index) => {
      cell.value = digits[index] || "";
      cell.classList.toggle("filled", Boolean(cell.value));
    });

    if (digits.length === cells.length) submitLogin();
    else cells[Math.min(digits.length, cells.length - 1)].focus();
  });

  $("#loginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    submitLogin();
  });

  $("#tokenBtn").addEventListener("click", openToken);

  $("#tokenForm").addEventListener("submit", async (event) => {
    event.preventDefault();

    const input = $("#tokenInput");
    const error = $("#tokenError");
    const token = input.value.trim();
    error.hidden = true;

    if (!token) {
      storeToken("", false);
      closeToken();
      setSync("warn", "Brak tokenu — zmiany tylko w tej przeglądarce");
      return;
    }

    try {
      await ghGetFile(token);
    } catch (failure) {
      error.textContent = "GitHub odrzucił token: " + failure.message + ". Sprawdź, czy ma Contents: Read and write dla miodeq-ofc/waze-addons.";
      error.hidden = false;
      return;
    }

    storeToken(token, $("#tokenRemember").checked);
    closeToken();
    setSync("idle", "Gotowe do zapisu");
    toast("Token zapisany — zmiany idą prosto na GitHub");
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) closeLogin();
    if (event.target.closest("[data-close-token]")) closeToken();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!$("#loginModal").hidden) closeLogin();
    if (!$("#tokenModal").hidden) closeToken();
  });

  /* Zadania żyją tylko w data.json — „odśwież” pobiera je stamtąd ponownie */
  $("#resetBtn").addEventListener("click", async () => {
    const remote = await readRepoData();
    if (!remote) {
      toast("Nie udało się pobrać data.json — spróbuj za chwilę");
      return;
    }
    data = remote;
    saveLocal();
    renderAll();
    toast("Wczytano zadania prosto z data.json");
  });

  $("#addTaskBtn").addEventListener("click", () => {
    const task = { id: uid("t"), link: "", task: "", assignee: "", done: false, doneBy: "", doneAt: "" };
    data.tasks.push(task);
    commit("dodano zadanie");
    renderAll();

    const input = $('#tasksBody [data-act="task"][data-id="' + task.id + '"]');
    if (input) {
      input.focus();
      input.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  });

  /* ---------------- zdarzenia: osoby ---------------- */

  function bindPeople(container) {
    container.addEventListener("change", (event) => {
      const field = event.target.closest('[data-act="level"]');
      if (!field || !admin) return;

      const person = personByNick(field.dataset.nick);
      if (!person) return;

      data.levels[person.nick] = validLevel(field.value);
      commit("zmieniono poziom " + person.nick);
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
      commit("edycja linku");
    } else if (field.dataset.act === "task") {
      task.task = field.value;
      commit("edycja zadania");
    }
  });

  $("#tasksBody").addEventListener("change", (event) => {
    const field = event.target.closest("[data-act]");
    if (!field || !admin) return;

    const task = data.tasks.find((item) => item.id === field.dataset.id);
    if (!task) return;

    if (field.dataset.act === "assignee") {
      task.assignee = canonicalNick(field.value);
      commit(task.assignee ? "przypisano " + task.assignee : "odpięto edytora");
      renderPeople();
      renderHeroStats();
    } else if (field.dataset.act === "toggle") {
      task.done = field.checked;
      task.doneBy = field.checked ? task.assignee || "admin" : "";
      task.doneAt = field.checked ? new Date().toISOString() : "";
      commit(task.done ? "zaliczono zadanie" : "cofnięto zaliczenie");
      renderAll();
    }
  });

  $("#tasksBody").addEventListener("click", async (event) => {
    if (!admin) return;
    const deleteButton = event.target.closest('[data-act="del-task"]');
    if (!deleteButton) return;

    const task = data.tasks.find((item) => item.id === deleteButton.dataset.id);
    if (!task) return;

    /* usuwanie tylko po potwierdzeniu — nic nie znika od razu po kliknięciu */
    const label = (task.task || "zadanie bez treści").trim();
    const shortLabel = label.length > 90 ? label.slice(0, 90) + "…" : label;
    const confirmed = await askConfirm(
      "Czy na pewno chcesz usunąć?",
      "„" + shortLabel + "” zniknie z tabeli i z data.json na GitHubie. Tej operacji nie da się cofnąć.",
      "Tak, usuń"
    );
    if (!confirmed) return;

    data.tasks = data.tasks.filter((item) => item.id !== deleteButton.dataset.id);
    commit("usunięto zadanie");
    renderAll();
    toast("Usunięto zadanie — zapisane na GitHubie");
  });

  /* ---------------- wyszukiwanie ---------------- */

  $("#searchInput").addEventListener("input", (event) => {
    query = event.target.value;
    renderTable();
  });

  /* ---------------- odświeżanie z data.json (co 60 s) ---------------- */

  /* Odświeżanie tylko danych tabeli — strona się nie przeładowuje */
  async function pollRemote() {
    if (pushBusy || pendingLabels.size > 0) return;

    const remote = await readRepoData();
    if (!remote) return;

    /* nie nadpisuj świeższych zmian lokalnych, które dopiero lecą na GitHub */
    if (remote.updatedAt && data.updatedAt && remote.updatedAt < data.updatedAt) return;

    /* porównanie treści: działa też, gdy znacznik czasu się nie zmienił */
    if (JSON.stringify(remote) === JSON.stringify(data)) return;

    data = remote;
    saveLocal();
    renderAll();
  }

  setInterval(pollRemote, REFRESH_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pollRemote();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeConfirm(false);
  }, true);

  /* ---------------- start ---------------- */

  async function boot() {
    const remote = await readRepoData();

    /* data.json jest źródłem prawdy; localStorage to tylko podręczna kopia */
    if (remote) {
      data = remote;
      saveLocal();
    } else {
      data = readStore() || clone(DEFAULT_DATA);
    }

    applyAdminChrome();
    renderAll();
    if (admin) {
      if (getToken()) setSync("idle", "Gotowe do zapisu");
      else setSync("warn", "Brak tokenu — zmiany tylko w tej przeglądarce");
    }
  }

  boot();
})();
