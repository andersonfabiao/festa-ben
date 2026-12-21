/* ============================================================
   Núcleo puro de domínio e sincronização — Ben faz 5!
   Sem dependências externas; compatível com navegador e Node test.
   ============================================================ */

(function (root) {
  "use strict";

  const shared =
    (root && root.BenShared) ||
    (typeof require === "function" ? require("./invite-defaults.js") : null);

  const norm = shared ? shared.norm : (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const parseMoney = shared ? shared.parseMoney : (v) => Math.max(0, Number(v) || 0);
  const parseQuantity = shared ? shared.parseQuantity : (v) => Math.max(0.01, Number(v) || 1);

  function isHostGuest(guest) {
    const relation = norm(guest && guest.relation);
    return relation === "pai" || relation === "mae" || relation === "papai" || relation === "mamae";
  }

  function countableGuests(list) {
    return (Array.isArray(list) ? list : []).filter((guest) => !isHostGuest(guest));
  }

  function normalizeGuestGender(value) {
    const v = norm(value).replace(/[^a-z0-9]+/g, " ").trim();
    if (!v) return "";
    if (v === "m" || v === "h" || /\b(male|masc|masculino|homem|homens|menino|meninos|boy)\b/.test(v)) {
      return "male";
    }
    if (v === "f" || /\b(female|fem|feminino|mulher|mulheres|menina|meninas|girl)\b/.test(v)) {
      return "female";
    }
    return "";
  }

  function guestGenderStats(list) {
    const guests = countableGuests(list);
    let male = 0;
    let female = 0;
    guests.forEach((guest) => {
      const gender = normalizeGuestGender(guest && guest.gender);
      if (gender === "male") male++;
      else if (gender === "female") female++;
    });
    const total = guests.length;
    return {
      total,
      male,
      female,
      uninformed: total - male - female,
      malePct: total > 0 ? Math.round((male / total) * 100) : 0,
      femalePct: total > 0 ? Math.round((female / total) * 100) : 0,
    };
  }

  function guestConfirmedSummary(list) {
    const guests = countableGuests(list);
    const confirmed = guests.filter((g) => g.status === "confirmed");
    const adults = confirmed.filter((g) => g.type === "adult");
    const children = confirmed.filter((g) => g.type === "child");
    const total = confirmed.length;
    return {
      total,
      adults: adults.length,
      children: children.length,
      adultsPct: total > 0 ? Math.round((adults.length / total) * 100) : 0,
      childrenPct: total > 0 ? Math.round((children.length / total) * 100) : 0,
      gender: guestGenderStats(confirmed),
      adultsGender: guestGenderStats(adults),
      childrenGender: guestGenderStats(children),
    };
  }

  const SUBTASK_TITLE_MAX_LENGTH = 300;

  function parseBulkSubtaskLines(text, maxLength) {
    const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : SUBTASK_TITLE_MAX_LENGTH;
    return String(text == null ? "" : text)
      .split(/\r?\n/)
      .map((line) =>
        line
          .trim()
          .replace(/^(?:[-*•▪◦‣–—✓✔☐☑□■]\s+|\[\s*[xX✓]?\s*\]\s+|\d{1,3}[.)]\s+)/, "")
          .trim()
          .slice(0, limit)
      )
      .filter(Boolean);
  }

  function subtaskMatchesQuery(subtask, query) {
    const q = norm(query);
    if (!q || !subtask) return false;
    return norm(subtask.title).includes(q);
  }

  function checklistItemMatchesQuery(item, query, stageName) {
    const q = norm(query);
    if (!q) return true;
    if (!item || typeof item !== "object") return false;
    const subtaskTitles = Array.isArray(item.subtasks)
      ? item.subtasks.map((subtask) => (subtask && subtask.title) || "")
      : [];
    const hay = norm(
      [
        item.title,
        item.supplier,
        item.supplierPhone,
        item.supplierInstagram,
        item.orderNumber,
        item.notes,
        stageName || "",
      ]
        .concat(subtaskTitles)
        .join(" ")
    );
    return hay.includes(q);
  }

  function isChecklistItemSettled(item) {
    const status = item && item.status;
    return status === "done" || status === "contracted";
  }

  function isChecklistItemPending(item) {
    if (!item || typeof item !== "object") return false;
    if (item.stage === "dia") return item.status !== "done";
    return !isChecklistItemSettled(item);
  }

  function summarizeChecklistBucket(list) {
    const items = Array.isArray(list) ? list : [];
    let done = 0;
    let doing = 0;
    let contracted = 0;
    let todo = 0;
    items.forEach((item) => {
      const status = item && item.status;
      if (status === "done") done++;
      else if (status === "doing") doing++;
      else if (status === "contracted") contracted++;
      else todo++;
    });
    const total = items.length;
    const settled = done + contracted;
    const pending = doing + todo;
    return {
      total,
      done,
      doing,
      contracted,
      todo,
      settled,
      pending,
      pct: total ? Math.round((done / total) * 100) : 0,
      settledPct: total ? Math.round((settled / total) * 100) : 0,
    };
  }

  function checklistPhaseStats(items) {
    const list = Array.isArray(items) ? items : [];
    const beforeItems = list.filter((item) => !item || item.stage !== "dia");
    const dayItems = list.filter((item) => item && item.stage === "dia");
    return {
      before: summarizeChecklistBucket(beforeItems),
      day: summarizeChecklistBucket(dayItems),
      all: summarizeChecklistBucket(list),
    };
  }

  function calculateItemCost(params) {
    const p = params || {};
    const quantity = parseQuantity(p.quantity);
    const unitPrice = parseMoney(p.unitPrice);
    const subtasks = Array.isArray(p.subtasks) ? p.subtasks : [];
    const composed = subtasks.reduce((sum, sub) => {
      const q = parseQuantity(sub && sub.quantity);
      const up = parseMoney(sub && sub.unitPrice);
      const cost = sub && sub.cost != null && Number(sub.cost) > 0 ? Number(sub.cost) : Math.round(q * up * 100) / 100;
      return sum + (Number.isFinite(cost) ? cost : 0);
    }, 0);
    const shipping = parseMoney(p.shipping);
    const surcharge = parseMoney(p.surcharge);
    const discount = parseMoney(p.discount);
    const base = composed > 0 ? composed : quantity * unitPrice;
    const total = Math.max(0, Math.round((base + shipping + surcharge - discount) * 100) / 100);
    return { base, composed, total };
  }

  function nonRsvpFingerprint(st) {
    if (!st || typeof st !== "object") return "";
    const guests = (Array.isArray(st.guests) ? st.guests : [])
      .filter((g) => g && !g.unlisted)
      .map((g) => {
        const entry = {
          id: String(g.id || ""),
          name: String(g.name || ""),
          type: g.type === "adult" ? "adult" : "child",
          phone: String(g.phone || ""),
          noPhone: !!g.noPhone,
          relation: String(g.relation || ""),
          notes: String(g.notes || ""),
          guardians: (Array.isArray(g.guardians) ? g.guardians.map(String) : []).slice().sort(),
          inviteSentAt: String(g.inviteSentAt || ""),
          inviteReminderAt: String(g.inviteReminderAt || ""),
        };
        const gender = normalizeGuestGender(g.gender);
        if (gender) entry.gender = gender;
        return entry;
      })
      .sort((a, b) => a.id.localeCompare(b.id));

    const payload = JSON.stringify({
      meta: st.meta || {},
      items: Array.isArray(st.items) ? st.items : [],
      guests,
      deletedGuestIds: (Array.isArray(st.deletedGuestIds) ? st.deletedGuestIds.map(String) : []).slice().sort(),
    });

    let hash = 2166136261;
    for (let i = 0; i < payload.length; i++) {
      hash ^= payload.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return "fp" + (hash >>> 0).toString(36) + ":" + payload.length;
  }

  function mergeRsvpsIntoState(state, remote, options) {
    if (!state || !remote || !Array.isArray(remote.guests)) return 0;
    const opts = options || {};
    const makeGuestRecord = opts.makeGuestRecord;
    let changed = 0;

    if (!Array.isArray(state.deletedGuestIds)) state.deletedGuestIds = [];
    const blocked = new Set(state.deletedGuestIds.map((id) => String(id || "").trim()).filter(Boolean));
    const remoteDeleted = Array.isArray(remote.deletedGuestIds) ? remote.deletedGuestIds : [];

    remoteDeleted.forEach((rawId) => {
      const id = String(rawId || "").trim();
      if (!id) return;
      if (!blocked.has(id)) {
        blocked.add(id);
        if (!state.deletedGuestIds.includes(id)) state.deletedGuestIds.push(id);
        changed++;
      }
      const before = state.guests.length;
      state.guests = state.guests.filter((guest) => guest.id !== id);
      if (state.guests.length !== before) changed++;
      state.guests.forEach((guest) => {
        if (guest.type === "child" && Array.isArray(guest.guardians) && guest.guardians.includes(id)) {
          guest.guardians = guest.guardians.filter((gid) => gid !== id);
          changed++;
        }
      });
    });

    const byId = new Map(remote.guests.map((g) => [g.id, g]));
    state.guests.forEach((g) => {
      if (blocked.has(g.id)) return;
      const r = byId.get(g.id);
      if (!r || !r.rsvpAt) return;
      const localAt = Date.parse(g.rsvpAt || "") || 0;
      const remoteAt = Date.parse(r.rsvpAt) || 0;
      if (remoteAt <= localAt) return;
      g.status = r.status;
      g.rsvpAt = r.rsvpAt;
      g.rsvpMessage = r.rsvpMessage || "";
      g.rsvpSource = r.rsvpSource || "guest";
      changed++;
    });

    const usedIds = new Set(state.guests.map((guest) => guest.id));
    remote.guests.forEach((raw) => {
      if (!raw || raw.unlisted !== true || usedIds.has(raw.id) || blocked.has(raw.id)) return;
      const record = typeof makeGuestRecord === "function" ? makeGuestRecord(raw, usedIds) : Object.assign({}, raw);
      if (!record) return;
      usedIds.add(record.id);
      state.guests.push(record);
      changed++;
    });

    return changed;
  }

  function parseCsvRows(text, maxRows) {
    const limit = Number.isFinite(maxRows) && maxRows > 0 ? maxRows : 2000;
    const source = String(text == null ? "" : text).replace(/^\uFEFF/, "").slice(0, 2 * 1024 * 1024);
    const firstLine = source.split(/\r?\n/, 1)[0] || "";
    const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ";" : ",";
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let index = 0; index < source.length; index++) {
      const char = source[index];
      if (char === '"') {
        if (quoted && source[index + 1] === '"') {
          cell += '"';
          index++;
        } else {
          quoted = !quoted;
        }
      } else if (char === delimiter && !quoted) {
        row.push(cell.trim());
        cell = "";
      } else if ((char === "\n" || char === "\r") && !quoted) {
        if (char === "\r" && source[index + 1] === "\n") index++;
        row.push(cell.trim());
        if (row.some((value) => value !== "")) {
          rows.push(row);
          if (rows.length >= limit) break;
        }
        row = [];
        cell = "";
      } else {
        cell += char;
      }
    }
    if (rows.length < limit) {
      row.push(cell.trim());
      if (row.some((value) => value !== "")) rows.push(row);
    }
    return rows;
  }

  function csvKey(value) {
    return norm(value).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  }

  function csvObjects(text) {
    const rows = parseCsvRows(text);
    if (rows.length < 2) return [];
    const headers = rows[0].map(csvKey);
    return rows.slice(1).map((cells, index) => {
      const obj = { _row: index + 2 };
      headers.forEach((header, col) => {
        if (header) obj[header] = cells[col] || "";
      });
      return obj;
    });
  }

  function githubHeaders(token, hasBody) {
    const headers = {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (hasBody) headers["Content-Type"] = "application/json";
    return headers;
  }

  async function verifyRepoVisibility(opts) {
    const fetchFn = opts.fetchImpl || fetch;
    const url =
      "https://api.github.com/repos/" +
      encodeURIComponent(opts.owner) +
      "/" +
      encodeURIComponent(opts.repo);
    const res = await fetchFn(url, {
      headers: githubHeaders(opts.token, false),
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(
        data.message ||
          (opts.expectPrivate
            ? "Não foi possível verificar o repositório."
            : "Não foi possível verificar o repositório público.")
      );
      error.status = res.status;
      throw error;
    }
    if (opts.expectPrivate && !data.private) {
      throw new Error(
        "Este repositório é público. Use um repositório privado separado para proteger convidados, telefones e orçamento."
      );
    }
    if (!opts.expectPrivate && data.private) {
      throw new Error("o repositório configurado é privado; o convite precisa de um repositório público.");
    }
    return data;
  }

  async function githubContentsRequest(opts) {
    const fetchFn = opts.fetchImpl || fetch;
    const cleanPath = String(opts.path || "data.json")
      .split("/")
      .filter(Boolean)
      .map(encodeURIComponent)
      .join("/");
    let url =
      "https://api.github.com/repos/" +
      encodeURIComponent(opts.owner) +
      "/" +
      encodeURIComponent(opts.repo) +
      "/contents/" +
      cleanPath;
    if (opts.method === "GET") {
      url += "?ref=" + encodeURIComponent(opts.branch || "main");
    }
    const res = await fetchFn(url, {
      method: opts.method,
      headers: githubHeaders(opts.token, !!opts.body),
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store",
    });
    if (res.status === 404) return { notFound: true };
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.message || "Erro " + res.status + " na API do GitHub");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  const core = {
    SUBTASK_TITLE_MAX_LENGTH,
    isHostGuest,
    countableGuests,
    normalizeGuestGender,
    guestGenderStats,
    guestConfirmedSummary,
    parseBulkSubtaskLines,
    subtaskMatchesQuery,
    checklistItemMatchesQuery,
    isChecklistItemSettled,
    isChecklistItemPending,
    checklistPhaseStats,
    calculateItemCost,
    nonRsvpFingerprint,
    mergeRsvpsIntoState,
    parseCsvRows,
    csvKey,
    csvObjects,
    verifyRepoVisibility,
    githubContentsRequest,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = core;
  }
  if (root) {
    root.BenCore = core;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
