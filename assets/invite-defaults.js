/* ============================================================
   Configurações padrão e utilidades compartilhadas — Ben faz 5!
   Fonte única usada pelo painel, convite animado e RSVP.
   ============================================================ */

(function (root) {
  "use strict";

  const PARTY_LOCATION =
    "Enjoy Kids, Liv Mall Shopping — Av. Gov. Flávio Ribeiro Coutinho, 500 - Jardim Oceania, João Pessoa - PB, 58037-005";

  const DEFAULT_GIFTS = ["Visto: 6 anos", "Calço: 27"];

  const ALLOWED_UNITS = ["un.", "pacote", "caixa", "cento", "pessoa", "kg", "litro"];

  const INVITE_COPY_DEFAULTS = {
    openingEyebrow: "Uma mensagem especial chegou para você",
    openingTitle: "Prepare-se para uma",
    openingHighlight: "grande aventura!",
    startLabel: "Clique para abrir o convite",
    openingSoundHint: "Ative o som para entrar na brincadeira",
    buzzSoundHint: "Toque para ativar o som e entrar na brincadeira!",
    missionText: "Você foi escolhido para esta missão!",
    message: "Venha brincar, sorrir e viver uma aventura inesquecível com a gente.",
    calendarHint: "adicionar à agenda",
    timeLabel: "Hora da missão",
    mapHint: "abrir mapa ↗",
    giftTitle: "Diquinha de presente",
    giftLoveLabel: "Gosto de",
    giftLoveValue: "Tudo do universo Toy Story\nUniverso do Harry Potter\nBloquinhos de montar",
    deadlinePrefix: "Confirme sua presença até",
    deadlineSuffix: "💫",
    confirmLabel: "Confirmar presença",
    confirmNote: "Clique no botão para encontrar seu nome e responder.",
    voiceCueTitle: "Um recado do Ben",
    voiceCueHint: "Escute só um pouquinho…",
    voiceCueTapHint: "Toque para ouvir o Ben",
    rsvpEyebrow: "Confirmação de presença",
    rsvpSubtitle: "Que bom ter você por aqui. Encontre seu nome para responder.",
    rsvpPickerSubtitle: "Encontre seu nome para confirmar a presença.",
    rsvpGreeting: "Confirme sua presença.",
    rsvpLinksMessage: "Abra o link pessoal que você recebeu.",
    rsvpTitle: "Vamos confirmar?",
    rsvpIntro: "Sua resposta ajuda a gente a preparar tudo com carinho.",
    rsvpDeadlinePrefix: "Prazo para confirmar:",
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]));
  }

  function norm(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function safeUrl(url) {
    const u = String(url || "").trim();
    if (!u || /\s/.test(u)) return "";
    try {
      const parsed = new URL(u);
      return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
    } catch (e) {
      return "";
    }
  }

  function displayGuestName(guest) {
    const relation = String(guest && guest.relation || "").trim();
    const name = String(guest && guest.name || "").trim();
    if (relation && norm(name).startsWith(norm(relation) + " ")) return name;
    if (relation && norm(name) === norm(relation)) return name;
    return [relation, name].filter(Boolean).join(" ");
  }

  function parseQuantity(raw) {
    const cleaned = String(raw == null ? "" : raw).replace(",", ".").trim();
    if (!cleaned) return 1;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed) || parsed <= 0) return 1;
    return Math.max(0.01, parsed);
  }

  function parseMoney(value) {
    if (typeof value === "number") return Number.isFinite(value) ? Math.max(0, value) : 0;
    if (value == null) return 0;
    let s = String(value).trim().replace(/[R$\s]/g, "");
    if (!s) return 0;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    const n = parseFloat(s);
    return Number.isFinite(n) ? Math.max(0, Math.round(n * 100) / 100) : 0;
  }

  const shared = {
    PARTY_LOCATION,
    DEFAULT_GIFTS,
    ALLOWED_UNITS,
    INVITE_COPY_DEFAULTS,
    esc,
    norm,
    safeUrl,
    displayGuestName,
    parseQuantity,
    parseMoney,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = shared;
  }
  if (root) {
    root.BenShared = shared;
  }
})(typeof globalThis !== "undefined" ? globalThis : window);
