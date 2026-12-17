import { COMMAND_DOMAINS, COMMAND_REGISTRY } from "./command-registry.js";
import { QX_KEYWORDS, tokenize } from "./lexer.js";

const MAX_SOURCE_LENGTH = 100000;
const MAX_SUGGESTIONS = 8;
const asciiUpper = value => value.replace(/[a-z]/g, ch => ch.toUpperCase());
const normalize = value => /^[\x00-\x7F]+$/.test(value) ? asciiUpper(value) : value;

function findDomain(value) {
  const key = normalize(value);
  return COMMAND_DOMAINS.find(domain => domain.aliases.some(alias => normalize(alias) === key)) ?? null;
}

function commandMatchesPrefix(command, prefix) {
  const key = normalize(prefix);
  return [command.name, ...command.aliases.map(alias => alias.command)]
    .some(alias => normalize(alias).startsWith(key));
}

function enabledCommands(domainId = null) {
  return COMMAND_REGISTRY.filter(command =>
    command.enabled === true &&
    command.statementExecutable === true &&
    command.signatureStatus === "specified" &&
    command.signature &&
    (!domainId || command.domain === domainId)
  );
}

function commandSuggestion(command, replaceStart, replaceEnd, includeDomain = true) {
  const label = includeDomain ? command.id : command.name;
  const insertText = (includeDomain ? command.id : command.name) + "()";
  const cursorOffset = insertText.length - 1;
  const parameters = command.signature.parameters ?? [];
  return {
    label,
    kind: "command",
    detail: parameters.map(parameter => parameter.name).join(", "),
    insertText,
    replaceStart,
    replaceEnd,
    cursorOffset
  };
}

function domainSuggestion(domain, replaceStart, replaceEnd) {
  return {
    label: domain.id,
    kind: "domain",
    detail: "نطاق أوامر QX",
    insertText: domain.id + ".",
    replaceStart,
    replaceEnd,
    cursorOffset: domain.id.length + 1
  };
}

function keywordSuggestion(keyword, replaceStart, replaceEnd) {
  return {
    label: keyword.alias,
    kind: "keyword",
    detail: keyword.type,
    insertText: keyword.alias + " ",
    replaceStart,
    replaceEnd,
    cursorOffset: keyword.alias.length + 1
  };
}

function finish(suggestions, context) {
  const unique = [];
  const seen = new Set();
  for (const suggestion of suggestions) {
    const key = suggestion.kind + ":" + suggestion.label;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(suggestion);
    if (unique.length >= MAX_SUGGESTIONS) break;
  }
  return { status: "ok", context, suggestions: unique };
}

/**
 * Deterministic, local QX completion sourced from the canonical lexer,
 * command catalog and enabled command signatures. It never calls a model
 * or suggests disabled/unsigned commands as executable.
 */
export function completeQXSource(source, cursor = source?.length) {
  if (typeof source !== "string" || source.length > MAX_SOURCE_LENGTH) {
    return { status: "error", error: { code: "QX_SOURCE_LIMIT", message: "Source must be text and no longer than 100,000 characters" } };
  }
  if (!Number.isInteger(cursor) || cursor < 0 || cursor > source.length) {
    return { status: "error", error: { code: "QX_COMPLETION_CURSOR", message: "Cursor offset is outside the source text" } };
  }

  const before = source.slice(0, cursor);
  const lineStart = Math.max(before.lastIndexOf("\n"), before.lastIndexOf("\r")) + 1;
  if (/^\s*\/\//.test(before.slice(lineStart))) return finish([], "comment");

  let tokens;
  try {
    tokens = tokenize(before).filter(token => token.type !== "EOF");
  } catch {
    return finish([], "invalid-prefix");
  }

  const last = tokens.at(-1) ?? null;
  const previous = tokens.at(-2) ?? null;

  if (last && ["LPAREN", "COMMA", "STRING", "NUMBER", "RPAREN", "RBRACKET", "RBRACE"].includes(last.type)) {
    return finish([], "expression");
  }
  if (last?.type === "IDENTIFIER" && previous && ["LPAREN", "COMMA"].includes(previous.type)) {
    return finish([], "expression");
  }

  if (last?.type === "IDENTIFIER" && previous?.type === "DOT") {
    const domainToken = tokens.at(-3);
    const domain = domainToken?.type === "IDENTIFIER" ? findDomain(domainToken.value) : null;
    if (!domain) return finish([], "unknown-domain");
    const prefix = last.raw;
    const suggestions = enabledCommands(domain.id)
      .filter(command => commandMatchesPrefix(command, prefix))
      .map(command => commandSuggestion(command, last.offset, last.endOffset, false));
    return finish(suggestions, "command");
  }

  if (last?.type === "DOT" && previous?.type === "IDENTIFIER") {
    const domain = findDomain(previous.value);
    if (!domain) return finish([], "unknown-domain");
    return finish(
      enabledCommands(domain.id).map(command => commandSuggestion(command, cursor, cursor, false)),
      "command"
    );
  }

  if (last && ["IF", "ELSE", "WHILE", "FUNCTION", "RETURN", "TRUE", "FALSE", "NULL", "AND", "OR", "NOT"].includes(last.type)) {
    const prefix = last.raw;
    const keywords = QX_KEYWORDS
      .filter(keyword => normalize(keyword.alias).startsWith(normalize(prefix)))
      .map(keyword => keywordSuggestion(keyword, last.offset, last.endOffset));
    return finish(keywords, "keyword");
  }

  if (last?.type === "IDENTIFIER") {
    const prefix = last.raw;
    const domains = COMMAND_DOMAINS
      .filter(domain => enabledCommands(domain.id).length > 0 &&
        domain.aliases.some(alias => normalize(alias).startsWith(normalize(prefix))))
      .map(domain => domainSuggestion(domain, last.offset, last.endOffset));
    const commands = enabledCommands()
      .filter(command => command.id.startsWith(normalize(prefix)))
      .map(command => commandSuggestion(command, last.offset, last.endOffset));
    const keywords = QX_KEYWORDS
      .filter(keyword => normalize(keyword.alias).startsWith(normalize(prefix)))
      .map(keyword => keywordSuggestion(keyword, last.offset, last.endOffset));
    return finish([...domains, ...commands, ...keywords], "identifier");
  }

  if (last && last.type !== "NEWLINE" && !["IF", "ELSE", "WHILE", "FUNCTION", "RETURN", "TRUE", "FALSE", "NULL", "AND", "OR", "NOT"].includes(last.type)) {
    return finish([], "other");
  }

  const preferredCommands = ["DATA.CREATE", "DATA.SET", "DATA.COUNT", "PROCESS.ADD", "PROCESS.CALCULATE", "UI.SHOW"];
  const commands = preferredCommands
    .map(id => enabledCommands().find(command => command.id === id))
    .filter(Boolean)
    .map(command => commandSuggestion(command, cursor, cursor));
  const preferredKeywords = ["IF", "WHILE", "FUNCTION", "RETURN"];
  const keywords = preferredKeywords
    .map(alias => QX_KEYWORDS.find(keyword => keyword.alias === alias))
    .filter(Boolean)
    .map(keyword => keywordSuggestion(keyword, cursor, cursor));
  return finish([...commands, ...keywords], "statement");
}
