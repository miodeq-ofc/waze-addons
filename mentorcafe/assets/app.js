/* =========================================================
   Mentor Café 2026 · Łódź — logika strony
   Czysty HTML/CSS/JS: brak backendu, brak PHP.
   Zadania leżą w data.json, teksty strony i osoby w content.json.
   Każda zmiana admina leci na GitHub przez API po krótkiej chwili.
   ========================================================= */
(() => {
  "use strict";

  const STORE_KEY = "mentor-cafe-2026:data:v5";
  const CONTENT_KEY = "mentor-cafe-2026:content:v1";
  const ADMIN_KEY = "mentor-cafe-2026:admin";
  const TOKEN_KEY = "mentor-cafe-2026:gh-token";
  const DATA_FILE = "data.json";
  const CONTENT_FILE = "content.json";
  const REFRESH_MS = 10000;
  const PUSH_DELAY_MS = 5000;
  const DOWNLOAD_TITLE_MAX = 35;
  const DOWNLOAD_DEFAULT_TITLE = "Skrypt";
  const WAZE_PROFILE = "https://www.waze.com/pl/user/editor/";

  /* Repozytorium, w którym leżą strona, data.json i content.json */
  const GITHUB = {
    owner: "miodeq-ofc",
    repo: "waze-addons",
    branch: "main",
    path: "mentorcafe/data.json",
    api: "https://api.github.com/repos/miodeq-ofc/waze-addons/contents/mentorcafe/data.json",
    contentPath: "mentorcafe/content.json",
    contentApi: "https://api.github.com/repos/miodeq-ofc/waze-addons/contents/mentorcafe/content.json"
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

  /* Domyślny skład spotkania. Prawdziwa lista osób jest w content.json. */
  const DEFAULT_ROSTER = [
    { nick: "Wcrhu", role: "mentor", level: 6 },
    { nick: "Miodeq", role: "mentor", level: 4 },
    { nick: "rosmana06", role: "editor", level: 2 },
    { nick: "squnxik", role: "editor", level: 3 },
    { nick: "tlewandster", role: "editor", level: 2 }
  ];

  /* Domyślne teksty strony. Prawdziwe teksty są w content.json. */
  const DEFAULT_TEXTS = {
    eventName: "Mentor Café",
    year: "2026",
    city: "Łódź",
    heroEyebrow: "Waze Community · Polska",
    eventSub: "Kameralne spotkanie edytorów Waze na poziomach 1–3 w Łodzi, prowadzone przez mentorów. Odbędzie się 19 grudnia o 9:00. Każdy uczestnik otrzyma kilka segmentów do edycji, a mentorzy będą służyć pomocą na miejscu. Omówimy zagadnienia od podstaw rysowania segmentów po bardziej skomplikowane skrzyżowania.",
    tag2: "#MentorCafe2026",
    tag3: "Edytorzy LEVEL 1–3",
    tag4: "3 edytorów · 2 mentorów",
    statTasks: "Zadania",
    statDone: "Zaliczone",
    statEditors: "Edytorzy",
    statProgress: "Postęp",
    mentorsEyebrow: "Mentorzy",
    mentorsTitle: "Kto prowadzi spotkanie",
    mentorSub: "Poprawiamy mapę razem.",
    editorsEyebrow: "Ekipa",
    editorsTitle: "Uczestnicy spotkania",
    tasksEyebrow: "Mapa zadań",
    tasksTitle: "Zadania",
    searchPlaceholder: "Szukaj zadania, edytora, linku…",
    tasksHint: "W tym roku każdy edytor otrzyma możliwość edytowania miasta, w którym na co dzień nie mieszka. Tym razem będzie to Radom. To świetna okazja do nauki edycji i zdobycia doświadczenia w nieznanym sobie obszarze.",
    downloadsEyebrow: "Do pobrania",
    downloadsTitle: "Materiały do pobrania",
    colLink: "Link",
    colEditor: "Edytor",
    colTask: "Zadanie do wykonania",
    colDone: "Status",
    colActions: "Akcje",
    mapEyebrow: "Miejsce spotkania",
    mapTitle: "Gdzie się spotykamy",
    mapText: "Qubus Hotel Łódź — 19 grudnia, 9:00, sala konferencyjna",
    mapEmbed: "https://embed.waze.com/iframe?zoom=17&lat=51.757544&lon=19.449296&pin=1&ct=livemap",
    footerVersion: "Wersja 2026.9"
  };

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
    content.people.find((person) => person.nick.toLowerCase() === String(nick || "").toLowerCase()) || null;

  const canonicalNick = (nick) => {
    const person = personByNick(nick);
    return person ? person.nick : "";
  };

  const validLevel = (value) => {
    const level = parseInt(value, 10);
    return level >= 1 && level <= 6 ? level : null;
  };

  const defaultLevelsFor = (people) => {
    const levels = {};
    people.forEach((person) => {
      const known = DEFAULT_ROSTER.find((item) => item.nick.toLowerCase() === person.nick.toLowerCase());
      levels[person.nick] = known ? known.level : null;
    });
    return levels;
  };

  /* Awaryjny stan, gdy data.json jest chwilowo nieosiągalny: zero zadań, zero dopisywania */
  const DEFAULT_DATA = {
    version: 5,
    updatedAt: "",
    showLinks: false,
    levels: defaultLevelsFor(DEFAULT_ROSTER),
    tasks: []
  };

  let data = clone(DEFAULT_DATA);
  let content = normalizeContent(null);
  let admin = false;
  let query = "";

  /* ---------------- dane ---------------- */

  function normalize(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const levels = {};

    content.people.forEach((person) => {
      const known = DEFAULT_ROSTER.find((item) => item.nick.toLowerCase() === person.nick.toLowerCase());
      const value = source.levels && Object.prototype.hasOwnProperty.call(source.levels, person.nick)
        ? source.levels[person.nick]
        : (known ? known.level : null);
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

  /* ---------------- treść strony (content.json) ---------------- */

  function normalizeContent(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const texts = {};

    Object.keys(DEFAULT_TEXTS).forEach((key) => {
      const value = source.texts && typeof source.texts[key] === "string"
        ? source.texts[key].replace(/\s+/g, " ").trim()
        : "";
      texts[key] = value || DEFAULT_TEXTS[key];
    });

    const people = Array.isArray(source.people)
      ? source.people
          .filter((person) => person && typeof person === "object" && String(person.nick || "").trim())
          .map((person) => ({
            nick: String(person.nick).trim().slice(0, 32),
            role: person.role === "mentor" ? "mentor" : "editor"
          }))
      : DEFAULT_ROSTER.map((person) => ({ nick: person.nick, role: person.role }));

    const downloads = (Array.isArray(source.downloads) ? source.downloads : [])
      .filter((item) => item && typeof item === "object")
      .map((item) => ({
        id: String(item.id || uid("d")),
        title: String(item.title || "").replace(/\s+/g, " ").trim().slice(0, DOWNLOAD_TITLE_MAX),
        url: String(item.url || "").trim()
      }))
      .filter((item) => item.title || item.url);

    return {
      version: 1,
      updatedAt: typeof source.updatedAt === "string" ? source.updatedAt : "",
      texts: texts,
      people: people,
      downloads: downloads
    };
  }

  const T = (key) => (content.texts && content.texts[key]) || DEFAULT_TEXTS[key] || "";

  function saveContentLocal() {
    try {
      localStorage.setItem(CONTENT_KEY, JSON.stringify(content));
    } catch (error) {
      /* brak miejsca w przeglądarce: strona dalej działa */
    }
  }

  function readContentStore() {
    try {
      const raw = localStorage.getItem(CONTENT_KEY);
      return raw ? normalizeContent(JSON.parse(raw)) : null;
    } catch (error) {
      return null;
    }
  }

  async function readRepoContent() {
    try {
      const response = await fetch(CONTENT_FILE + "?nocache=" + Date.now() + "-" + Math.random().toString(36).slice(2, 7), {
        cache: "no-store"
      });
      if (!response.ok) return null;
      const json = await response.json();
      return json && typeof json === "object" ? normalizeContent(json) : null;
    } catch (error) {
      return null;
    }
  }

  /* Wstawia teksty z content.json w całą stronę. Pole w trakcie edycji jest pomijane. */
  function applyContent() {
    document.title = (T("eventName") + " " + T("year") + " · " + T("city")).replace(/\s+/g, " ").trim();

    const brand = $("#brandYearCity");
    if (brand) brand.textContent = T("year") + " · " + T("city").toLowerCase();

    document.querySelectorAll("[data-edit]").forEach((element) => {
      if (element === document.activeElement) return;
      const key = element.dataset.edit;
      if (Object.prototype.hasOwnProperty.call(content.texts, key)) element.textContent = content.texts[key];
    });

    const frame = $("#mapFrame");
    if (frame && frame.getAttribute("src") !== T("mapEmbed")) frame.setAttribute("src", T("mapEmbed"));

    const search = $("#searchInput");
    if (search) search.placeholder = T("searchPlaceholder");
  }

  /* W trybie admina każdy tekst z data-edit można kliknąć i zmienić na żywo. */
  const PLAIN_TEXT_EDIT = (() => {
    try {
      const probe = document.createElement("div");
      probe.contentEditable = "plaintext-only";
      return probe.contentEditable === "plaintext-only";
    } catch (error) {
      return false;
    }
  })();

  function applyEditability() {
    document.querySelectorAll("[data-edit], [data-edit-person]").forEach((element) => {
      if (admin) {
        if (!element.isContentEditable) {
          element.setAttribute("contenteditable", PLAIN_TEXT_EDIT ? "plaintext-only" : "true");
        }
        element.classList.add("is-editable");
        element.setAttribute("spellcheck", "false");
        element.setAttribute("title", "Kliknij, aby edytować");
      } else {
        element.removeAttribute("contenteditable");
        element.classList.remove("is-editable");
        element.removeAttribute("spellcheck");
        element.removeAttribute("title");
      }
    });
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

  /* Dwa pliki w repozytorium: zadania w data.json, teksty i osoby w content.json */
  const FILES = {
    data: { api: GITHUB.api, get: () => data },
    content: { api: GITHUB.contentApi, get: () => content }
  };

  async function ghGetFile(token, api) {
    const response = await fetch(api + "?ref=" + GITHUB.branch + "&t=" + Date.now(), {
      headers: ghHeaders(token),
      cache: "no-store"
    });

    if (response.status === 404) return null;
    if (response.status === 401) throw new Error("token odrzucony (401)");
    if (!response.ok) throw new Error("GitHub " + response.status);

    const json = await response.json();
    return { sha: json.sha };
  }

  async function ghWrite(kind, labels, token) {
    const file = FILES[kind];
    const message = "Mentor Café: " + labels.join(", ");
    const encoded = toBase64(JSON.stringify(file.get(), null, 2) + "\n");

    for (let attempt = 0; attempt < 2; attempt++) {
      const head = await ghGetFile(token, file.api);
      const body = { message: message, content: encoded, branch: GITHUB.branch };
      if (head && head.sha) body.sha = head.sha;

      const response = await fetch(file.api, {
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

  const pendingLabels = { data: new Set(), content: new Set() };
  let pushTimer = null;
  let pushBusy = false;

  const hasPending = () => pendingLabels.data.size > 0 || pendingLabels.content.size > 0;

  function timeNow() {
    return new Date().toLocaleTimeString("pl-PL", { hour: "2-digit", minute: "2-digit" });
  }

  function setSync(state, text) {
    const element = $("#syncState");
    if (!element) return;
    element.dataset.state = state;
    element.textContent = text;
  }

  /* Zmiany zbierają się w paczkę i lecą na GitHub dopiero po PUSH_DELAY_MS od ostatniej. */
  function queuePush(kind, label) {
    if (!admin) return;

    if (label) pendingLabels[kind].add(label);

    if (!getToken()) {
      setSync("warn", "Brak tokenu — zmiany tylko w tej przeglądarce");
      return;
    }

    setSync("busy", "Zapisuję na GitHub…");
    clearTimeout(pushTimer);
    pushTimer = setTimeout(flushPush, PUSH_DELAY_MS);
  }

  async function flushPush() {
    if (pushBusy) return;
    clearTimeout(pushTimer);
    if (!hasPending()) return;

    const token = getToken();
    if (!token) return;

    const kinds = ["data", "content"].filter((kind) => pendingLabels[kind].size > 0);
    pushBusy = true;

    try {
      for (const kind of kinds) {
        const labels = Array.from(pendingLabels[kind]);
        pendingLabels[kind].clear();
        try {
          await ghWrite(kind, labels, token);
        } catch (error) {
          labels.forEach((label) => pendingLabels[kind].add(label));
          throw error;
        }
      }
      setSync("ok", "Na GitHubie · " + timeNow());
      toast("Zapisane na GitHubie. Wszyscy zobaczą zmianę w ciągu minuty.");
    } catch (error) {
      setSync("error", "Błąd zapisu: " + error.message);
      toast("GitHub nie przyjął zapisu: " + error.message);
    } finally {
      pushBusy = false;
      if (hasPending() && getToken()) {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(flushPush, PUSH_DELAY_MS);
      }
    }
  }

  /* Zapis danych lokalnie + wysyłka data.json na GitHub po chwili */
  function commit(label) {
    data.updatedAt = new Date().toISOString();
    saveLocal();
    queuePush("data", label);
  }

  /* Zapis treści lokalnie + wysyłka content.json na GitHub po chwili */
  function commitContent(label) {
    content.updatedAt = new Date().toISOString();
    saveContentLocal();
    queuePush("content", label || "edycja treści");
  }

  /* ---------------- pomocnicze ---------------- */

  const levelOf = (nick) => (data.levels ? data.levels[canonicalNick(nick)] : null) || null;
  const levelSrc = (level) => (level ? LEVELS[level - 1].file : UNKNOWN_LEVEL_ICON);
  const levelLabel = (level) => (level ? LEVELS[level - 1].label : "poziom nieznany");

  const editorCount = () => content.people.filter((person) => person.role === "editor").length;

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
      { key: "statTasks", value: total },
      { key: "statDone", value: done },
      { key: "statEditors", value: editorCount() },
      { key: "statProgress", value: percent + "%" }
    ];

    $("#heroStats").innerHTML = items
      .map((item) =>
        '<div class="stat"><strong>' + esc(item.value) + '</strong>' +
          '<span data-edit="' + item.key + '">' + esc(T(item.key)) + "</span></div>"
      )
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

  function personChip(person, index) {
    const level = levelOf(person.nick);
    const own = data.tasks.filter((task) => task.assignee === person.nick);
    const done = own.filter((task) => task.done).length;

    const nameControl = admin
      ? '<strong data-edit-person="' + index + '" data-orig="' + esc(person.nick) + '">' + esc(person.nick) + "</strong>"
      : "<strong>" + esc(person.nick) + "</strong>";

    const levelControl = admin
      ? '<select class="chip-level" data-act="level" data-nick="' + esc(person.nick) + '" aria-label="Poziom ' + esc(person.nick) + '">' +
          '<option value=""' + (level ? "" : " selected") + ">poziom ?</option>" +
          LEVELS.map(
            (item) => '<option value="' + item.n + '"' + (item.n === level ? " selected" : "") + ">" + item.label + "</option>"
          ).join("") +
        "</select>"
      : "<span>" + esc(levelLabel(level)) + " · " + done + "/" + own.length + " zadań</span>";

    const adminControls = admin
      ? '<span class="person-controls">' +
          levelControl +
          '<select class="chip-level" data-act="role" data-index="' + index + '" aria-label="Rola ' + esc(person.nick) + '">' +
            '<option value="mentor"' + (person.role === "mentor" ? " selected" : "") + ">mentor</option>" +
            '<option value="editor"' + (person.role === "editor" ? " selected" : "") + ">edytor</option>" +
          "</select>" +
          '<button class="icon-btn person-del" type="button" data-act="del-person" data-index="' + index + '" title="Usuń osobę" aria-label="Usuń osobę">✕</button>' +
        "</span>"
      : levelControl;

    return (
      '<div class="person' + (person.role === "mentor" ? " is-mentor" : "") + '">' +
        '<img class="person-ava" src="' + levelSrc(level) + '" alt="' + esc(levelLabel(level)) + '" width="42" height="42" loading="lazy" />' +
        '<div class="person-meta">' + nameControl + adminControls + "</div>" +
        '<a class="person-link" href="' + esc(WAZE_PROFILE + encodeURIComponent(person.nick)) + '" target="_blank" rel="noopener noreferrer" title="Profil Waze: ' + esc(person.nick) + '">↗</a>' +
      "</div>"
    );
  }

  function renderPeople() {
    const mentors = [];
    const editors = [];

    content.people.forEach((person, index) => {
      (person.role === "mentor" ? mentors : editors).push([person, index]);
    });

    $("#mentorList").innerHTML = mentors.map(([person, index]) => personChip(person, index)).join("");
    $("#editorList").innerHTML = editors.map(([person, index]) => personChip(person, index)).join("");

    const assigned = data.tasks.filter((task) => task.assignee).length;
    const mentorNames = mentors.map(([person]) => person.nick);
    $("#mentorSummary").textContent = mentorNames.length === 0
      ? "Brak mentorów."
      : mentorNames.length === 1
        ? mentorNames[0] + " prowadzi spotkanie."
        : mentorNames.join(" i ") + " prowadzą spotkanie.";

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
    const options = content.people.map(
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

    $("#tasksSummary").innerHTML = total
      ? "<strong>" + done + "</strong> z <strong>" + total + "</strong> zadań zaliczonych" +
        (query.trim() ? " · filtr: " + rows.length : "")
      : "Brak zadań.";

    $("#emptyState").textContent = admin || query.trim()
      ? "Brak wyników — zmień frazę w wyszukiwaniu."
      : "Brak zadań.";
  }

  /* ---------------- render: materiały do pobrania ---------------- */

  function downloadUrl(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    if (/^https?:\/\//i.test(text)) return text;
    if (/^[\w-]+(\.[\w-]+)+(\/.*)?$/i.test(text)) return "https://" + text;
    return text;
  }

  const safeDownloadUrl = (value) => (/^https?:\/\//i.test(downloadUrl(value)) ? downloadUrl(value) : "");

  const DOWNLOAD_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>';

  function downloadViewTile(item) {
    const url = safeDownloadUrl(item.url);
    const title = esc(item.title || DOWNLOAD_DEFAULT_TITLE);
    const inner =
      '<span class="download-ico">' + DOWNLOAD_ICON + "</span>" +
      '<strong class="download-title">' + title + "</strong>" +
      (url
        ? '<span class="download-go">Pobierz <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 16 16 8M9 8h7v7" /></svg></span>'
        : "");

    return url
      ? '<a class="download-tile" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="' + title + '">' + inner + "</a>"
      : '<div class="download-tile is-empty" title="' + title + '">' + inner + "</div>";
  }

  function downloadAdminTile(item) {
    return (
      '<div class="download-tile is-admin">' +
        '<span class="download-ico">' + DOWNLOAD_ICON + "</span>" +
        '<button class="icon-btn download-del" type="button" data-act="del-download" data-id="' + esc(item.id) + '" title="Usuń materiał" aria-label="Usuń materiał">✕</button>' +
        '<input class="download-input" type="text" maxlength="' + DOWNLOAD_TITLE_MAX + '" data-act="dl-title" data-id="' + esc(item.id) + '" value="' + esc(item.title) + '" placeholder="Tytuł (max ' + DOWNLOAD_TITLE_MAX + ' znaków)" aria-label="Tytuł materiału" />' +
        '<input class="download-input" type="text" inputmode="url" data-act="dl-url" data-id="' + esc(item.id) + '" value="' + esc(item.url) + '" placeholder="https://…" spellcheck="false" aria-label="Link do materiału" />' +
      "</div>"
    );
  }

  function renderDownloads() {
    const section = $("#downloads");
    const grid = $("#downloadsGrid");
    if (!section || !grid) return;

    const items = content.downloads || [];
    section.hidden = items.length === 0;
    grid.innerHTML = items.map(admin ? downloadAdminTile : downloadViewTile).join("");
  }

  /* ---------------- render zbiorczy ---------------- */

  function renderAll() {
    document.body.classList.toggle("is-admin", admin);
    applyContent();
    renderHeroStats();
    renderLevelsLegend();
    renderPeople();
    renderTable();
    renderDownloads();
    applyEditability();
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
    content = readContentStore() || content;
    applyContent();
    setAdmin(false);
    toast("Wylogowano. Tryb tylko do odczytu.");
  }

  function openLogin() {
    const input = $("#loginLink");
    input.value = "";
    $("#loginError").hidden = true;
    $("#loginSubmit").disabled = false;
    $("#loginSubmit").textContent = "Połącz";
    $("#loginModal").hidden = false;
    setTimeout(() => input.focus(), 80);
  }

  const closeLogin = () => { $("#loginModal").hidden = true; };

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

  /* ---------------- logowanie: link GitHub z kluczem, sprawdzanie połączenia ---------------- */

  /* Klucza nie ma nigdzie w kodzie. Link ma postać:
     https://<klucz>@github.com/miodeq-ofc/waze-addons/blob/main/mentorcafe/data.json
     albo wystarczy sam klucz github_pat_… */
  function keyFromLink(raw) {
    const text = String(raw || "").trim();
    if (!text) return "";
    if (/^(github_pat_|ghp_|gho_|ghu_|ghs_|ghr_)/.test(text)) return text;

    let url;
    try {
      url = new URL(text);
    } catch (error) {
      return "";
    }

    const host = url.hostname.toLowerCase();
    if (host !== "github.com" && host !== "api.github.com") return "";

    const queryKey = url.searchParams.get("token") || "";
    return decodeURIComponent(url.password || url.username || queryKey);
  }

  /* Sprawdza połączenie: klucz musi istnieć, widzieć plik i mieć prawo zapisu do repo */
  async function verifyGitHubAccess(token) {
    const repoResponse = await fetch("https://api.github.com/repos/" + GITHUB.owner + "/" + GITHUB.repo, {
      headers: ghHeaders(token),
      cache: "no-store"
    });

    if (repoResponse.status === 401) throw new Error("GitHub odrzucił klucz");
    if (!repoResponse.ok) throw new Error("GitHub odpowiedział " + repoResponse.status);

    const repo = await repoResponse.json();
    if (repo.permissions && repo.permissions.push !== true) {
      throw new Error("klucz nie ma prawa zapisu do repozytorium");
    }

    const head = await ghGetFile(token, GITHUB.api);
    if (!head) throw new Error("nie znaleziono data.json w repozytorium");
  }

  async function submitLogin() {
    const input = $("#loginLink");
    const error = $("#loginError");
    const button = $("#loginSubmit");
    error.hidden = true;

    const token = keyFromLink(input.value);
    if (!token) {
      error.textContent = "To nie jest link GitHub z kluczem. Sprawdź link i spróbuj ponownie.";
      error.hidden = false;
      input.focus();
      return;
    }

    button.disabled = true;
    button.textContent = "Łączę z GitHub…";

    try {
      await verifyGitHubAccess(token);
    } catch (failure) {
      error.textContent = "Brak połączenia z GitHub: " + failure.message + ".";
      error.hidden = false;
      button.disabled = false;
      button.textContent = "Połącz";
      return;
    }

    storeToken(token, true);
    closeLogin();
    setAdmin(true);
    toast("Połączono z GitHub. Tryb admina włączony.");
  }

  $("#loginForm").addEventListener("submit", (event) => {
    event.preventDefault();
    submitLogin();
  });

  /* ---------------- zmiana mapy (iframe) w trybie admina ---------------- */

  function openMapModal() {
    const input = $("#mapSrcInput");
    input.value = T("mapEmbed");
    $("#mapError").hidden = true;
    $("#mapModal").hidden = false;
    setTimeout(() => input.focus(), 60);
  }

  const closeMapModal = () => { $("#mapModal").hidden = true; };

  $("#mapEditBtn").addEventListener("click", () => {
    if (admin) openMapModal();
  });

  $("#mapForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!admin) return;

    const input = $("#mapSrcInput");
    const error = $("#mapError");
    const value = input.value.trim();
    error.hidden = true;

    if (!value) {
      error.textContent = "Wklej link do mapy.";
      error.hidden = false;
      return;
    }
    if (!/^https:\/\//i.test(value)) {
      error.textContent = "Link musi zaczynać się od https://";
      error.hidden = false;
      return;
    }

    content.texts.mapEmbed = value;
    applyContent();
    commitContent("zmiana mapy");
    closeMapModal();
    toast("Mapa zmieniona. Zapisuję na GitHubie.");
  });

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-close]")) closeLogin();
    if (event.target.closest("[data-close-map]")) closeMapModal();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (!$("#mapModal").hidden) closeMapModal();
    if (!$("#loginModal").hidden) closeLogin();
  });

  /* „Zapisz teraz” wysyła od razu wszystko, co czeka na wysłanie */
  $("#saveNowBtn").addEventListener("click", async () => {
    if (!admin) return;
    if (!getToken()) {
      setSync("warn", "Brak tokenu — zmiany tylko w tej przeglądarce");
      toast("Brak tokenu GitHub. Zaloguj się ponownie linkiem z kluczem.");
      return;
    }
    if (!hasPending()) {
      toast("Wszystko jest już zapisane na GitHubie.");
      return;
    }
    setSync("busy", "Zapisuję na GitHub…");
    await flushPush();
  });

  /* Nowa osoba w content.json. Nick zmieniasz potem klikając go na liście. */
  $("#addPersonBtn").addEventListener("click", () => {
    if (!admin) return;
    let number = content.people.length + 1;
    let nick = "nowy" + number;
    while (content.people.some((person) => person.nick.toLowerCase() === nick.toLowerCase())) {
      number += 1;
      nick = "nowy" + number;
    }
    content.people.push({ nick: nick, role: "editor" });
    commitContent("dodano osobę");
    renderAll();
    toast("Dodano osobę. Kliknij jej nick na liście, aby go zmienić.");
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

  /* ---------------- materiały do pobrania: dodawanie, edycja, usuwanie ---------------- */

  $("#addMaterialBtn").addEventListener("click", () => {
    if (!admin) return;
    const item = { id: uid("d"), title: DOWNLOAD_DEFAULT_TITLE, url: "" };
    content.downloads.push(item);
    commitContent("dodano materiał");
    renderAll();

    const input = $('#downloadsGrid [data-act="dl-title"][data-id="' + item.id + '"]');
    if (input) {
      input.focus();
      input.select();
      input.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    toast("Dodano materiał. Wpisz tytuł (max 35 znaków) i link.");
  });

  $("#downloadsGrid").addEventListener("input", (event) => {
    if (!admin) return;
    const field = event.target.closest("[data-act]");
    if (!field) return;
    const item = (content.downloads || []).find((entry) => entry.id === field.dataset.id);
    if (!item) return;

    if (field.dataset.act === "dl-title") {
      const value = field.value.slice(0, DOWNLOAD_TITLE_MAX);
      if (field.value !== value) field.value = value;
      item.title = value;
      commitContent("edycja tytułu materiału");
    } else if (field.dataset.act === "dl-url") {
      item.url = field.value.trim();
      commitContent("edycja linku materiału");
    }
  });

  $("#downloadsGrid").addEventListener("change", (event) => {
    if (!admin) return;
    const field = event.target.closest("[data-act]");
    if (!field) return;
    const item = (content.downloads || []).find((entry) => entry.id === field.dataset.id);
    if (!item) return;

    if (field.dataset.act === "dl-title") {
      const value = field.value.replace(/\s+/g, " ").trim().slice(0, DOWNLOAD_TITLE_MAX) || DOWNLOAD_DEFAULT_TITLE;
      if (item.title !== value) {
        item.title = value;
        commitContent("edycja tytułu materiału");
      }
      renderDownloads();
      return;
    }

    if (field.dataset.act === "dl-url") {
      const value = downloadUrl(field.value);
      if (item.url !== value) {
        item.url = value;
        commitContent("edycja linku materiału");
      }
      if (value && !safeDownloadUrl(value)) {
        toast("Link musi zaczynać się od https:// lub http://");
      }
      renderDownloads();
    }
  });

  $("#downloadsGrid").addEventListener("click", async (event) => {
    if (!admin) return;
    const button = event.target.closest('[data-act="del-download"]');
    if (!button) return;
    const item = (content.downloads || []).find((entry) => entry.id === button.dataset.id);
    if (!item) return;

    const confirmed = await askConfirm(
      "Usunąć materiał?",
      "„" + (item.title || DOWNLOAD_DEFAULT_TITLE) + "” zniknie z kafelków. Tej operacji nie da się cofnąć.",
      "Tak, usuń"
    );
    if (!confirmed) return;

    content.downloads = content.downloads.filter((entry) => entry.id !== item.id);
    commitContent("usunięto materiał");
    renderAll();
    toast("Usunięto materiał.");
  });

  /* ---------------- zdarzenia: osoby ---------------- */

  function bindPeople(container) {
    container.addEventListener("change", (event) => {
      if (!admin) return;

      const levelField = event.target.closest('[data-act="level"]');
      if (levelField) {
        const person = personByNick(levelField.dataset.nick);
        if (!person) return;

        data.levels[person.nick] = validLevel(levelField.value);
        commit("zmieniono poziom " + person.nick);
        renderAll();
        return;
      }

      const roleField = event.target.closest('[data-act="role"]');
      if (roleField) {
        const person = content.people[Number(roleField.dataset.index)];
        if (!person) return;

        person.role = roleField.value === "mentor" ? "mentor" : "editor";
        commitContent("zmieniono rolę " + person.nick);
        renderAll();
      }
    });

    container.addEventListener("click", async (event) => {
      if (!admin) return;

      const button = event.target.closest('[data-act="del-person"]');
      if (!button) return;

      const index = Number(button.dataset.index);
      const person = content.people[index];
      if (!person) return;

      const confirmed = await askConfirm(
        "Usunąć osobę?",
        person.nick + " zniknie z listy uczestników. Zadania przypisane do tej osoby zostaną odpięte.",
        "Tak, usuń"
      );
      if (!confirmed) return;

      content.people.splice(index, 1);
      if (data.levels) delete data.levels[person.nick];
      let touched = false;
      data.tasks.forEach((task) => {
        if (task.assignee === person.nick) { task.assignee = ""; touched = true; }
        if (task.doneBy === person.nick) { task.doneBy = ""; touched = true; }
      });
      if (touched) {
        data.updatedAt = new Date().toISOString();
        saveLocal();
        queuePush("data", "odpięto osobę");
      }
      commitContent("usunięto osobę");
      renderAll();
      toast("Usunięto osobę.");
    });
  }

  bindPeople($("#mentorList"));
  bindPeople($("#editorList"));

  /* ---------------- edycja treści i osób na żywo (tylko admin) ---------------- */

  const editableText = (element) => element.textContent.replace(/\s+/g, " ");

  let refreshTimer = null;

  /* Po zmianie nicku odśwież tabelę i podsumowania, ale poczekaj, aż skończysz pisać. */
  function refreshAfterRename() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      const active = document.activeElement;
      if (active && active.isContentEditable) {
        refreshAfterRename();
        return;
      }
      renderAll();
    }, 180);
  }

  document.addEventListener("input", (event) => {
    if (!admin || !event.target.closest) return;

    const personEl = event.target.closest("[data-edit-person]");
    if (personEl) {
      const person = content.people[Number(personEl.dataset.editPerson)];
      if (!person) return;
      const nick = editableText(personEl).trim().slice(0, 32);
      if (!nick) return;
      person.nick = nick;
      commitContent("zmieniono osobę");
      return;
    }

    const textEl = event.target.closest("[data-edit]");
    if (!textEl) return;
    const key = textEl.dataset.edit;
    if (!Object.prototype.hasOwnProperty.call(content.texts, key)) return;

    const value = editableText(textEl);
    if (content.texts[key] === value) return;

    content.texts[key] = value;
    applyContent();
    commitContent("edycja treści");
  });

  document.addEventListener("focusout", (event) => {
    const target = event.target;
    if (!admin || !target || !target.closest) return;

    const personEl = target.closest("[data-edit-person]");
    if (personEl) {
      const index = Number(personEl.dataset.editPerson);
      const person = content.people[index];
      if (!person) return;

      const orig = personEl.dataset.orig || person.nick;
      const value = editableText(personEl).trim().slice(0, 32) || orig;
      personEl.textContent = value;

      if (person.nick !== value) {
        person.nick = value;
        commitContent("zmieniono osobę");
      }

      if (orig && orig !== value) {
        if (data.levels && Object.prototype.hasOwnProperty.call(data.levels, orig)) {
          data.levels[value] = data.levels[orig];
          delete data.levels[orig];
        }
        let touched = false;
        data.tasks.forEach((task) => {
          if (task.assignee === orig) { task.assignee = value; touched = true; }
          if (task.doneBy === orig) { task.doneBy = value; touched = true; }
        });
        personEl.dataset.orig = value;
        if (touched) {
          data.updatedAt = new Date().toISOString();
          saveLocal();
          queuePush("data", "zmieniono nick");
        }
        refreshAfterRename();
      }
      return;
    }

    const textEl = target.closest("[data-edit]");
    if (!textEl) return;
    const key = textEl.dataset.edit;
    if (!Object.prototype.hasOwnProperty.call(content.texts, key)) return;

    const value = editableText(textEl).trim();
    if (!value) {
      textEl.textContent = content.texts[key];
      return;
    }
    textEl.textContent = value;
    if (content.texts[key] !== value) {
      content.texts[key] = value;
      applyContent();
      commitContent("edycja treści");
    }
  });

  /* Enter kończy edycję tekstu zamiast wstawiać nową linię */
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !admin || !event.target.closest) return;
    const editable = event.target.closest("[data-edit], [data-edit-person]");
    if (!editable) return;
    event.preventDefault();
    editable.blur();
  });

  /* W trybie admina klik w edytowalny tekst w linku nie przenosi na górę strony */
  document.addEventListener("click", (event) => {
    if (!admin || !event.target.closest) return;
    if (!event.target.closest("[data-edit], [data-edit-person]")) return;
    const link = event.target.closest("a");
    if (link) event.preventDefault();
  }, true);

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

  /* ---------------- odświeżanie z GitHuba (co 10 s) ---------------- */

  /* Odświeżanie strony bez przeładowania: najpierw content.json, potem data.json */
  async function pollRemote() {
    if (pushBusy || hasPending()) return;

    let changed = false;

    const remoteContent = await readRepoContent();
    if (remoteContent) {
      const localNewer = content.updatedAt && (!remoteContent.updatedAt || content.updatedAt > remoteContent.updatedAt);
      if (!localNewer && JSON.stringify(remoteContent) !== JSON.stringify(content)) {
        content = remoteContent;
        saveContentLocal();
        applyContent();
        changed = true;
      }
    }

    const remote = await readRepoData();
    if (remote) {
      const localNewer = data.updatedAt && (!remote.updatedAt || data.updatedAt > remote.updatedAt);
      if (!localNewer && JSON.stringify(remote) !== JSON.stringify(data)) {
        data = remote;
        saveLocal();
        changed = true;
      }
    }

    if (changed) renderAll();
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
    /* content.json jest źródłem prawdy dla tekstów i osób; localStorage to podręczna kopia */
    const remoteContent = await readRepoContent();
    if (remoteContent) {
      content = remoteContent;
      saveContentLocal();
    } else {
      content = readContentStore() || normalizeContent(null);
    }
    applyContent();

    const remote = await readRepoData();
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
