import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const rootDir = path.resolve(import.meta.dirname, "..");

const shared = require(path.join(rootDir, "assets", "invite-defaults.js"));
const core = require(path.join(rootDir, "assets", "app-core.js"));
const { guestKey } = require(path.join(rootDir, "assets", "guest-id.js"));

test("guestKey gera IDs estáveis, ignora acentos/maiúsculas e separa adulto de criança", () => {
  assert.equal(guestKey("João Silva", "adult"), guestKey("  joao   silva ", "adult"));
  assert.notEqual(guestKey("João Silva", "adult"), guestKey("João Silva", "child"));
  assert.match(guestKey("Maria", "adult"), /^g[0-9a-z]+$/);
});

test("shared utils: safeUrl, parseMoney, parseQuantity, displayGuestName e esc", () => {
  assert.equal(shared.safeUrl("https://maps.app.goo.gl/abc"), "https://maps.app.goo.gl/abc");
  assert.equal(shared.safeUrl("javascript:alert(1)"), "");
  assert.equal(shared.safeUrl("https://exemplo.com/com espaco"), "");
  assert.equal(shared.safeUrl("ftp://exemplo.com"), "");

  assert.equal(shared.parseMoney("R$ 1.250,50"), 1250.5);
  assert.equal(shared.parseMoney("-50"), 0);
  assert.equal(shared.parseQuantity("0"), 1);
  assert.equal(shared.parseQuantity(""), 1);
  assert.equal(shared.parseQuantity("2,5"), 2.5);

  assert.equal(shared.displayGuestName({ relation: "Tia", name: "Ana" }), "Tia Ana");
  assert.equal(shared.displayGuestName({ relation: "Tia", name: "Tia Ana" }), "Tia Ana");
  assert.equal(shared.esc('<script>"&\'</script>'), "&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");
});

test("nonRsvpFingerprint ignora apenas RSVPs e detecta qualquer alteração estrutural", () => {
  const base = {
    meta: { name: "Ben", budget: 7000 },
    items: [{ id: "i1", title: "Bolo", cost: 450, paid: 100 }],
    guests: [
      { id: "g1", name: "Maria", type: "adult", status: "pending", rsvpAt: "", rsvpMessage: "", guardians: [] },
    ],
    deletedGuestIds: [],
  };

  const onlyRsvp = structuredClone(base);
  onlyRsvp.guests[0].status = "confirmed";
  onlyRsvp.guests[0].rsvpAt = "2026-11-26T20:00:00.000Z";
  onlyRsvp.guests[0].rsvpMessage = "Estaremos lá!";
  onlyRsvp.guests.push({ id: "g2", name: "Convidado Novo", type: "adult", status: "confirmed", unlisted: true });

  assert.equal(core.nonRsvpFingerprint(base), core.nonRsvpFingerprint(onlyRsvp));

  const budgetEdited = structuredClone(onlyRsvp);
  budgetEdited.meta.budget = 8500;
  assert.notEqual(core.nonRsvpFingerprint(base), core.nonRsvpFingerprint(budgetEdited));

  const itemEdited = structuredClone(onlyRsvp);
  itemEdited.items[0].cost = 500;
  assert.notEqual(core.nonRsvpFingerprint(base), core.nonRsvpFingerprint(itemEdited));
});

test("mergeRsvpsIntoState respeita timestamps, importa unlisted e limpa guardians de tombstones", () => {
  const state = {
    guests: [
      { id: "a1", name: "João", type: "adult", status: "confirmed", rsvpAt: "2026-11-26T15:00:00.000Z", rsvpSource: "owner", guardians: [] },
      { id: "a2", name: "Removido", type: "adult", status: "pending", rsvpAt: "", guardians: [] },
      { id: "c1", name: "Lia", type: "child", status: "pending", rsvpAt: "", guardians: ["a1", "a2"] },
    ],
    deletedGuestIds: [],
  };

  const remote = {
    guests: [
      // RSVP mais antigo não deve sobrescrever edição manual mais recente
      { id: "a1", name: "João", type: "adult", status: "declined", rsvpAt: "2026-11-26T10:00:00.000Z", rsvpSource: "guest" },
      // RSVP mais novo deve atualizar
      { id: "c1", name: "Lia", type: "child", status: "confirmed", rsvpAt: "2026-11-26T16:00:00.000Z", rsvpMessage: "Oba!", rsvpSource: "guest" },
      // Novo convidado não listado
      { id: "u1", name: "Carla", type: "adult", status: "confirmed", unlisted: true, rsvpAt: "2026-11-26T16:05:00.000Z" },
    ],
    deletedGuestIds: ["a2"],
  };

  const changed = core.mergeRsvpsIntoState(state, remote);
  assert.ok(changed > 0);
  assert.equal(state.guests.find((g) => g.id === "a1").status, "confirmed");
  assert.equal(state.guests.find((g) => g.id === "a2"), undefined);
  assert.deepEqual(state.guests.find((g) => g.id === "c1").guardians, ["a1"]);
  assert.equal(state.guests.find((g) => g.id === "c1").status, "confirmed");
  assert.equal(state.guests.find((g) => g.id === "u1").name, "Carla");
});

test("calculateItemCost, isHostGuest e parseCsvRows", () => {
  assert.equal(core.calculateItemCost({ quantity: 10, unitPrice: 12.5, shipping: 20, discount: 5 }).total, 140);
  assert.equal(
    core.calculateItemCost({
      quantity: 1,
      unitPrice: 999,
      subtasks: [
        { quantity: 2, unitPrice: 50, cost: 100 },
        { quantity: 3, unitPrice: 20, cost: 60 },
      ],
      shipping: 10,
    }).total,
    170
  );

  assert.equal(core.isHostGuest({ relation: "Mãe", name: "Ana" }), true);
  assert.equal(core.isHostGuest({ relation: "Tia", name: "Ana" }), false);
  assert.equal(core.countableGuests([{ relation: "Pai" }, { relation: "Tio" }]).length, 1);

  const csv = '\uFEFFnome;tipo;observacoes\r\n"Maria; Silva";adulto;"Gosta de ""bolo"""\r\nLucas;crianca;Sem alergias';
  const objs = core.csvObjects(csv);
  assert.equal(objs.length, 2);
  assert.equal(objs[0].nome, "Maria; Silva");
  assert.equal(objs[0].observacoes, 'Gosta de "bolo"');
});

test("verifyRepoVisibility e githubContentsRequest impõem privacidade e tratam 404", async () => {
  await assert.rejects(
    () =>
      core.verifyRepoVisibility({
        owner: "user",
        repo: "public-site",
        token: "tok",
        expectPrivate: true,
        fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ private: false }) }),
      }),
    /público/i
  );

  const notFound = await core.githubContentsRequest({
    owner: "user",
    repo: "priv",
    branch: "main",
    path: "data.json",
    token: "tok",
    method: "GET",
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({}) }),
  });
  assert.deepEqual(notFound, { notFound: true });
});

test("apps-script/rsvp.gs impõe inviteMode=links, permite pending em criança e limpar recado", () => {
  const gsCode = fs.readFileSync(path.join(rootDir, "apps-script", "rsvp.gs"), "utf8");
  let remoteData = {
    meta: { inviteMode: "search", fatherPhone: "83999990001", motherPhone: "83999990002" },
    guests: [
      { id: "a1", name: "João", type: "adult", status: "confirmed", rsvpMessage: "Recado antigo", guardians: [] },
      { id: "c1", name: "Lia", type: "child", status: "confirmed", guardians: ["a1"] },
    ],
  };

  const sandbox = {
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => ({ GH_TOKEN: "t", GH_OWNER: "o", GH_REPO: "r", GH_BRANCH: "main", GH_PATH: "data.json" }[k] || ""),
      }),
    },
    CacheService: { getScriptCache: () => null },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (txt) => ({ text: txt, setMimeType() { return this; } }),
    },
    Utilities: {
      Charset: { UTF_8: "UTF-8" },
      sleep: () => {},
      base64Decode: (b64) => Buffer.from(b64, "base64"),
      base64Encode: (str) => Buffer.from(str, "utf8").toString("base64"),
      newBlob: (buf) => ({ getDataAsString: () => buf.toString("utf8") }),
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        if (url.endsWith("/repos/o/r")) {
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ private: true }) };
        }
        if (opts.method === "get") {
          return {
            getResponseCode: () => 200,
            getContentText: () =>
              JSON.stringify({
                sha: "sha1",
                content: Buffer.from(JSON.stringify(remoteData), "utf8").toString("base64"),
              }),
          };
        }
        if (opts.method === "put") {
          const payload = JSON.parse(opts.payload);
          remoteData = JSON.parse(Buffer.from(payload.content, "base64").toString("utf8"));
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ content: { sha: "sha2" } }) };
        }
        throw new Error("Unexpected URL: " + url);
      },
    },
  };
  vm.runInNewContext(gsCode, sandbox);

  // 1. Paridade de guestKey
  assert.equal(sandbox.guestKey_("João Silva", "adult"), guestKey("João Silva", "adult"));

  // 2. ?ping=1 não expõe repo privado
  const ping = JSON.parse(sandbox.doGet({ parameter: { ping: "1" } }).text);
  assert.equal(ping.ok, true);
  assert.equal(ping.repo, undefined);
  assert.equal(ping.guests, 2);

  // 3. ?action=config continua retornando telefones dos pais (Opção A)
  const cfg = JSON.parse(sandbox.doGet({ parameter: { action: "config" } }).text);
  assert.equal(cfg.ok, true);
  assert.equal(cfg.fatherPhone, "83999990001");

  // 4. Permite limpar recado e voltar criança para pending
  const postRes = JSON.parse(
    sandbox.doPost({
      postData: {
        contents: JSON.stringify({
          id: "a1",
          name: "João",
          type: "adult",
          status: "confirmed",
          message: "",
          children: [{ id: "c1", status: "pending" }],
        }),
      },
    }).text
  );
  assert.equal(postRes.ok, true);
  assert.equal(remoteData.guests[0].rsvpMessage, "");
  assert.equal(remoteData.guests[1].status, "pending");

  // 5. Modo somente links bloqueia busca por texto e unlisted-rsvp, mas libera busca por id
  remoteData.meta.inviteMode = "links";
  const blockedSearch = JSON.parse(sandbox.doGet({ parameter: { action: "lookup", q: "joa" } }).text);
  assert.equal(blockedSearch.ok, false);
  const allowedId = JSON.parse(sandbox.doGet({ parameter: { action: "lookup", id: "a1" } }).text);
  assert.equal(allowedId.ok, true);
  assert.equal(allowedId.guests.length, 1);

  const blockedUnlisted = JSON.parse(
    sandbox.doPost({
      postData: { contents: JSON.stringify({ action: "unlisted-rsvp", name: "Pessoa Nova", startedAt: Date.now() - 5000 }) },
    }).text
  );
  assert.equal(blockedUnlisted.ok, false);
});

test("normalizeGuestGender, guestGenderStats e compatibilidade de nonRsvpFingerprint com gênero", () => {
  assert.equal(core.normalizeGuestGender("Masculino"), "male");
  assert.equal(core.normalizeGuestGender("homem"), "male");
  assert.equal(core.normalizeGuestGender("M"), "male");
  assert.equal(core.normalizeGuestGender("Feminino"), "female");
  assert.equal(core.normalizeGuestGender("mulher"), "female");
  assert.equal(core.normalizeGuestGender("f"), "female");
  assert.equal(core.normalizeGuestGender("não informado"), "");
  assert.equal(core.normalizeGuestGender(""), "");

  const stats = core.guestGenderStats([
    { id: "h1", name: "Anderson", relation: "Pai", gender: "male" },
    { id: "h2", name: "Camila", relation: "Mãe", gender: "female" },
    { id: "g1", name: "João", type: "adult", gender: "male" },
    { id: "g2", name: "Maria", type: "adult", gender: "female" },
    { id: "g3", name: "Lia", type: "child", gender: "female" },
    { id: "g4", name: "Lucas", type: "child" },
  ]);
  assert.deepEqual(stats, { total: 4, male: 1, female: 2, uninformed: 1, malePct: 25, femalePct: 50 });
  assert.deepEqual(core.guestGenderStats([]), { total: 0, male: 0, female: 0, uninformed: 0, malePct: 0, femalePct: 0 });

  const confirmedSummary = core.guestConfirmedSummary([
    { id: "h1", name: "Anderson", relation: "Pai", type: "adult", status: "confirmed", gender: "male" },
    { id: "a1", name: "João", type: "adult", status: "confirmed", gender: "male" },
    { id: "a2", name: "Maria", type: "adult", status: "confirmed", gender: "female" },
    { id: "a3", name: "Pedro", type: "adult", status: "pending", gender: "male" },
    { id: "c1", name: "Lia", type: "child", status: "confirmed", gender: "female" },
    { id: "c2", name: "Lucas", type: "child", status: "confirmed", gender: "male" },
    { id: "c3", name: "Sofia", type: "child", status: "declined", gender: "female" },
  ]);
  assert.equal(confirmedSummary.total, 4);
  assert.equal(confirmedSummary.adults, 2);
  assert.equal(confirmedSummary.children, 2);
  assert.equal(confirmedSummary.adultsPct, 50);
  assert.equal(confirmedSummary.childrenPct, 50);
  assert.deepEqual(confirmedSummary.gender, { total: 4, male: 2, female: 2, uninformed: 0, malePct: 50, femalePct: 50 });
  assert.deepEqual(confirmedSummary.adultsGender, { total: 2, male: 1, female: 1, uninformed: 0, malePct: 50, femalePct: 50 });
  assert.deepEqual(confirmedSummary.childrenGender, { total: 2, male: 1, female: 1, uninformed: 0, malePct: 50, femalePct: 50 });

  const legacyState = {
    meta: { name: "Ben", budget: 7000 },
    items: [],
    guests: [{ id: "g1", name: "João", type: "adult", status: "pending", guardians: [] }],
    deletedGuestIds: [],
  };
  const emptyGenderState = structuredClone(legacyState);
  emptyGenderState.guests[0].gender = "";
  assert.equal(core.nonRsvpFingerprint(legacyState), core.nonRsvpFingerprint(emptyGenderState));

  const maleState = structuredClone(legacyState);
  maleState.guests[0].gender = "male";
  assert.notEqual(core.nonRsvpFingerprint(legacyState), core.nonRsvpFingerprint(maleState));
});

test("parseBulkSubtaskLines, limite de 300 caracteres e busca em subitens", () => {
  assert.equal(core.SUBTASK_TITLE_MAX_LENGTH, 300);

  const parsed = core.parseBulkSubtaskLines([
    "  - Salgados tradicionais: coxinha, empada de frango  ",
    "",
    "• Finger food: escondidinho de macaxeira com carne de sol",
    "1. Mini pizza: calabresa e frango",
    "2) Mini hot dog",
    "[ ] Sucos: uva e cajá",
    "✓ Bolo de chocolate com calda e sorvete",
    "   ",
  ].join("\r\n"));

  assert.deepEqual(parsed, [
    "Salgados tradicionais: coxinha, empada de frango",
    "Finger food: escondidinho de macaxeira com carne de sol",
    "Mini pizza: calabresa e frango",
    "Mini hot dog",
    "Sucos: uva e cajá",
    "Bolo de chocolate com calda e sorvete",
  ]);

  const longLine = "a".repeat(350);
  assert.equal(core.parseBulkSubtaskLines(longLine)[0].length, 300);

  const buffetItem = {
    title: "Buffet Completo",
    supplier: "Enjoy Kids",
    orderNumber: "CONTRATO-42",
    notes: "Confirmar 7 dias antes",
    subtasks: [
      { title: "Salgados tradicionais: empanado de camarão e bolinho de sertanejo" },
      { title: "Docinhos tradicionais: ninho com Nutella e Oreo" },
    ],
  };

  assert.equal(core.subtaskMatchesQuery(buffetItem.subtasks[0], "camarao"), true);
  assert.equal(core.subtaskMatchesQuery(buffetItem.subtasks[1], "camarao"), false);
  assert.equal(core.checklistItemMatchesQuery(buffetItem, "camarao", "Comida & Bolo"), true);
  assert.equal(core.checklistItemMatchesQuery(buffetItem, "nutella", "Comida & Bolo"), true);
  assert.equal(core.checklistItemMatchesQuery(buffetItem, "contrato-42", "Comida & Bolo"), true);
  assert.equal(core.checklistItemMatchesQuery(buffetItem, "pipoca", "Comida & Bolo"), false);
  assert.equal(core.checklistItemMatchesQuery(buffetItem, "", "Comida & Bolo"), true);
});

test("checklistPhaseStats separa estatísticas de antes da festa e no dia da festa", () => {
  const stats = core.checklistPhaseStats([
    { stage: "planejamento", status: "done" },
    { stage: "local", status: "done" },
    { stage: "comida", status: "contracted" },
    { stage: "decoracao", status: "doing" },
    { stage: "lembrancinhas", status: "todo" },
    { stage: "dia", status: "todo" },
    { stage: "dia", status: "todo" },
    { stage: "dia", status: "done" },
  ]);

  assert.deepEqual(stats.before, {
    total: 5,
    done: 2,
    doing: 1,
    contracted: 1,
    todo: 1,
    settled: 3,
    pending: 2,
    pct: 40,
    settledPct: 60,
  });
  assert.deepEqual(stats.day, {
    total: 3,
    done: 1,
    doing: 0,
    contracted: 0,
    todo: 2,
    settled: 1,
    pending: 2,
    pct: 33,
    settledPct: 33,
  });
  assert.equal(stats.all.total, 8);
  assert.equal(stats.all.done, 3);
  assert.equal(stats.all.todo, 3);
  assert.equal(stats.all.pending, 4);
});

test("isChecklistItemSettled e isChecklistItemPending consideram contratado como encaminhado antes da festa", () => {
  assert.equal(core.isChecklistItemSettled({ stage: "comida", status: "contracted" }), true);
  assert.equal(core.isChecklistItemSettled({ stage: "comida", status: "done" }), true);
  assert.equal(core.isChecklistItemSettled({ stage: "comida", status: "doing" }), false);
  assert.equal(core.isChecklistItemSettled({ stage: "comida", status: "todo" }), false);

  assert.equal(core.isChecklistItemPending({ stage: "comida", status: "contracted" }), false);
  assert.equal(core.isChecklistItemPending({ stage: "comida", status: "done" }), false);
  assert.equal(core.isChecklistItemPending({ stage: "comida", status: "doing" }), true);
  assert.equal(core.isChecklistItemPending({ stage: "comida", status: "todo" }), true);

  assert.equal(core.isChecklistItemPending({ stage: "dia", status: "contracted" }), true);
  assert.equal(core.isChecklistItemPending({ stage: "dia", status: "done" }), false);
  assert.equal(core.isChecklistItemPending({ stage: "dia", status: "todo" }), true);
});
