import { COMMAND_DOMAINS, COMMAND_REGISTRY, resolveCommand } from "./command-registry.js";
import { GEOMETRIC_SYMBOLS } from "./geometric-symbols.js";
import { QX_KEYWORDS, tokenize } from "./lexer.js";
import { parse } from "./parser.js";
import { analyze } from "./semantic-analyzer.js";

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


const GEOMETRIC_ARGUMENT_TYPES = Object.freeze({
  DATA: ["Identifier", "Expression"],
  STORE: ["Identifier", "Expression"],
  FETCH: ["Identifier"],
  VALUE: ["Identifier", "Expression"],
  RECORD: ["Identifier", "RecordLiteral"],
  COLLECTION: ["Identifier"]
});

function closeOpenSyntax(tokens) {
  const stack = [];
  let pendingGeometricFunction = null;
  let geometricHeaderDepth = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.type === "GEOMETRIC_SYMBOL" && token.value === "FUNCTION") {
      pendingGeometricFunction = tokens[index + 2]?.type === "IDENTIFIER"
        ? tokens[index + 2].value : null;
      geometricHeaderDepth = 0;
      continue;
    }
    if (pendingGeometricFunction !== null) {
      if (token.type === "LPAREN") geometricHeaderDepth++;
      else if (token.type === "RPAREN") geometricHeaderDepth--;
      else if (token.type === "LBRACE" && geometricHeaderDepth === 0) {
        stack.push({ close: "}", functionName: pendingGeometricFunction });
        pendingGeometricFunction = null;
        continue;
      }
    }
    if (token.type === "IF" || token.type === "WHILE" || token.type === "FUNCTION") {
      stack.push({ close: "END", functionName: token.type === "FUNCTION" ? tokens[index + 1]?.value : null });
    } else if (token.type === "LPAREN") stack.push({ close: ")" });
    else if (token.type === "LBRACKET") stack.push({ close: "]" });
    else if (token.type === "LBRACE") stack.push({ close: "}" });
    else if (["END", "RPAREN", "RBRACKET", "RBRACE"].includes(token.type)) {
      const close = token.type === "END" ? "END" : token.type === "RPAREN" ? ")" : token.type === "RBRACKET" ? "]" : "}";
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].close === close) { stack.splice(i, 1); break; }
      }
    }
  }
  return stack.reverse().map(item => item.close).join("\n");
}

function activeFunctionName(tokens) {
  const stack = [];
  let pendingGeometricFunction = null;
  let geometricHeaderDepth = 0;
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.type === "GEOMETRIC_SYMBOL" && token.value === "FUNCTION") {
      pendingGeometricFunction = tokens[index + 2]?.type === "IDENTIFIER"
        ? tokens[index + 2].value : null;
      geometricHeaderDepth = 0;
      continue;
    }
    if (pendingGeometricFunction !== null) {
      if (token.type === "LPAREN") geometricHeaderDepth++;
      else if (token.type === "RPAREN") geometricHeaderDepth--;
      else if (token.type === "LBRACE" && geometricHeaderDepth === 0) {
        stack.push({ close: "}", functionName: pendingGeometricFunction });
        pendingGeometricFunction = null;
        continue;
      }
    }
    if (token.type === "FUNCTION") {
      stack.push({ close: "END", functionName: tokens[index + 1]?.value ?? null });
    } else if (token.type === "IF" || token.type === "WHILE") {
      stack.push({ close: "END", functionName: null });
    } else if (token.type === "LBRACE") {
      stack.push({ close: "}", functionName: null });
    } else if (["END", "RBRACE"].includes(token.type)) {
      const close = token.type === "END" ? "END" : "}";
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].close === close) { stack.splice(i, 1); break; }
      }
    }
  }
  return [...stack].reverse().find(item => item.functionName)?.functionName ?? null;
}

function visibleSymbols(source, cursor) {
  try {
    const before = source.slice(0, cursor);
    const lineStart = Math.max(before.lastIndexOf("\n"), before.lastIndexOf("\r")) + 1;
    const completedPrefix = before.slice(0, lineStart);
    const tokens = tokenize(completedPrefix).filter(token => token.type !== "EOF");
    const ast = parse(completedPrefix + closeOpenSyntax(tokens));
    const result = analyze(ast, { includeFunctionSymbols: true });
    const activeFunction = activeFunctionName(tokens);
    const locals = activeFunction
      ? result.functions.find(fn => fn.name === activeFunction)?.symbols ?? []
      : [];
    const all = [
      ...(result.symbols ?? []).map(symbol => ({ ...symbol, scope: "module" })),
      ...locals.map(symbol => ({ ...symbol, scope: "function" }))
    ];
    const unique = new Map();
    for (const symbol of all) unique.set(symbol.name, symbol);
    return { symbols: [...unique.values()], inFunction: Boolean(activeFunction) };
  } catch {
    return { symbols: [], inFunction: false };
  }
}

function callFrame(tokens) {
  const stack = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (token.type === "LPAREN") {
      const previous = tokens[index - 1];
      const beforePrevious = tokens[index - 2];
      const beforeBeforePrevious = tokens[index - 3];
      let command = null;
      let geometric = null;
      if (previous?.type === "IDENTIFIER" && beforePrevious?.type === "DOT" &&
          beforeBeforePrevious?.type === "IDENTIFIER") {
        command = resolveCommand(beforeBeforePrevious.value, previous.value);
      } else if (previous?.type === "GEOMETRIC_SYMBOL") {
        geometric = previous.value;
      }
      if (stack.length) stack[stack.length - 1].currentArgumentTokens.push(token);
      stack.push({ command, geometric, argumentIndex: 0, currentArgumentTokens: [], firstArgumentTokens: null });
    } else if (token.type === "COMMA" && stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.argumentIndex === 0) frame.firstArgumentTokens = [...frame.currentArgumentTokens];
      frame.argumentIndex++;
      frame.currentArgumentTokens = [];
    } else if (token.type === "RPAREN" && stack.length) {
      stack.pop();
      if (stack.length) stack[stack.length - 1].currentArgumentTokens.push(token);
    } else if (stack.length) {
      stack[stack.length - 1].currentArgumentTokens.push(token);
    }
  }
  return stack.at(-1) ?? null;
}

function parameterSuggestions(frame, tokens, source, cursor) {
  if (!frame) return [];
  const parameter = frame.command?.signature?.parameters?.[frame.argumentIndex];
  const geometricType = frame.geometric
    ? GEOMETRIC_ARGUMENT_TYPES[frame.geometric]?.[frame.argumentIndex] : null;
  if (!parameter && !geometricType) return [];

  const last = tokens.at(-1);
  const hasIdentifierPrefix = last?.type === "IDENTIFIER";
  const prefix = hasIdentifierPrefix ? normalize(last.raw) : "";
  const replaceStart = hasIdentifierPrefix ? last.offset : cursor;
  const replaceEnd = hasIdentifierPrefix ? last.endOffset : cursor;
  const visibleContext = visibleSymbols(source, cursor);
  const visible = visibleContext.symbols;
  const suggestions = [];

  const identifierOnly = (parameter?.type === "Identifier" || geometricType === "Identifier");
  const mustResolve = parameter?.mustBeDeclared === true ||
    typeof parameter?.variableType === "string" ||
    (["STORE", "FETCH"].includes(frame.geometric) && frame.argumentIndex === 0);
  if (identifierOnly && mustResolve) {
    const required = parameter?.variableType ?? null;
    for (const symbol of visible) {
      const commandId = frame.command?.id;
      if (commandId === "DATA.SET_GLOBAL" && symbol.scope !== "module") continue;
      if (["DATA.SET", "PROCESS.ADD", "PROCESS.CALCULATE", "PROCESS.COMPARE"].includes(commandId) || frame.geometric === "STORE") {
        if (symbol.scope !== (visibleContext.inFunction ? "function" : "module")) continue;
      }
      if (["DATA.SET", "DATA.SET_GLOBAL"].includes(commandId) && ["value", "recover_error"].includes(symbol.kind)) continue;
      if (["PROCESS.ADD", "PROCESS.CALCULATE", "PROCESS.COMPARE"].includes(commandId) && symbol.kind === "value") continue;
      if (frame.geometric === "STORE" && !["data", "collection"].includes(symbol.kind)) continue;
      if (required && symbol.type !== required) continue;
      if (!normalize(symbol.name).startsWith(prefix)) continue;
      suggestions.push({
        label: symbol.name, kind: "variable", detail: symbol.type,
        insertText: symbol.name, replaceStart, replaceEnd, cursorOffset: symbol.name.length
      });
    }
    return suggestions;
  }

  if (geometricType === "RecordLiteral") {
    return [{
      label: "سجل جديد", kind: "value", detail: "RECORD",
      insertText: "{}", replaceStart, replaceEnd, cursorOffset: 1
    }];
  }

  let allowed = parameter?.types ??
    (parameter?.resultType ? [parameter.resultType] :
      parameter?.type && !["Identifier", "Expression"].includes(parameter.type) ? [parameter.type] : []);
  if (!allowed.length && parameter?.sameTypeAsTarget && frame.firstArgumentTokens?.length === 1 &&
      frame.firstArgumentTokens[0]?.type === "IDENTIFIER") {
    const targetScope = frame.command?.id === "DATA.SET_GLOBAL"
      ? "module" : (visibleContext.inFunction ? "function" : "module");
    const target = visible.find(symbol => symbol.name === frame.firstArgumentTokens[0].value &&
      symbol.scope === targetScope);
    if (target && ["NUM", "TXT", "BOOL", "LIST"].includes(target.type)) allowed = [target.type];
  }
  if (!allowed.length) return [];

  const literals = [];
  if (allowed.includes("NUM")) literals.push({ label: "0", type: "NUM", insertText: "0" }, { label: "1", type: "NUM", insertText: "1" });
  if (allowed.includes("TXT")) literals.push({ label: '""', type: "TXT", insertText: '""' });
  if (allowed.includes("BOOL")) literals.push({ label: "TRUE", type: "BOOL", insertText: "TRUE" }, { label: "FALSE", type: "BOOL", insertText: "FALSE" });
  if (allowed.includes("LIST")) literals.push({ label: "[]", type: "LIST", insertText: "[]" });
  if (allowed.includes("RECORD")) literals.push({ label: "{}", type: "RECORD", insertText: "{}" });
  if (allowed.includes("NULL")) literals.push({ label: "NULL", type: "NULL", insertText: "NULL" });

  for (const literal of literals) {
    if (prefix && !normalize(literal.label).startsWith(prefix)) continue;
    suggestions.push({
      label: literal.label, kind: "value", detail: literal.type,
      insertText: literal.insertText, replaceStart, replaceEnd,
      cursorOffset: literal.insertText.length
    });
  }
  for (const symbol of visible) {
    if (!allowed.includes(symbol.type) || !normalize(symbol.name).startsWith(prefix)) continue;
    suggestions.push({
      label: symbol.name, kind: "variable", detail: symbol.type,
      insertText: symbol.name, replaceStart, replaceEnd, cursorOffset: symbol.name.length
    });
  }
  return suggestions;
}

function geometricSuggestions(cursor, prefix = "") {
  const matches = GEOMETRIC_SYMBOLS.filter(symbol => !prefix || normalize(symbol.name).startsWith(normalize(prefix)));
  return matches.slice(0, MAX_SUGGESTIONS).map(symbol => ({
    label: symbol.glyph + " " + symbol.name,
    kind: "geometric",
    detail: symbol.group,
    insertText: symbol.glyph + "()",
    replaceStart: cursor,
    replaceEnd: cursor,
    cursorOffset: symbol.glyph.length + 1
  }));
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

  if (last && ["STRING", "NUMBER", "RPAREN", "RBRACKET", "RBRACE"].includes(last.type)) {
    return finish([], "expression");
  }
  if (last?.type === "LPAREN" || last?.type === "COMMA" ||
      (last?.type === "IDENTIFIER" && previous && ["LPAREN", "COMMA"].includes(previous.type))) {
    const suggestions = parameterSuggestions(callFrame(tokens), tokens, source, cursor);
    return finish(suggestions, suggestions.length ? "parameter" : "expression");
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
    const geometric = geometricSuggestions(last.offset, prefix).map(item => ({
      ...item, replaceEnd: last.endOffset
    }));
    return finish([...domains, ...commands, ...keywords, ...geometric], "identifier");
  }

  if (last && last.type !== "NEWLINE" && !["IF", "ELSE", "WHILE", "FUNCTION", "RETURN", "TRUE", "FALSE", "NULL", "AND", "OR", "NOT"].includes(last.type)) {
    return finish([], "other");
  }

  if (!last || last.type === "NEWLINE") return finish(geometricSuggestions(cursor), "geometric");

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
