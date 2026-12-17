/**
 * Lightweight zero-dependency real-time syntax highlighter & line-number code editor
 * tailored for LFS (Learn Fast Script) and JavaScript inside Aether3D Script Studio.
 */

const LFS_KEYWORDS = new Set([
  'if', 'else', 'end', 'repeat', 'times', 'while', 'each', 'in',
  'to', 'return', 'break', 'continue', 'on'
]);

const LFS_EVENTS = new Set(['start', 'update', 'touch']);

const LFS_OPERATORS = new Set([
  'is', 'not', 'and', 'or', 'above', 'below', 'at', 'least', 'most'
]);

const LFS_COMMANDS = new Set([
  'say', 'spin', 'move', 'goto', 'float', 'scale', 'color', 'glow',
  'orbit', 'burst', 'jump_player', 'set_ui', 'add_score', 'set_health',
  'heal', 'damage', 'hide', 'show'
]);

const LFS_PROPS = new Set([
  'x', 'y', 'z',
  'rot_x', 'rot_y', 'rot_z',
  'scale_x', 'scale_y', 'scale_z',
  'time', 'dt', 'name',
  'player_dist', 'player_x', 'player_y', 'player_z',
  'score', 'health'
]);

const LFS_MATH = new Set([
  'sin', 'cos', 'abs', 'round', 'min', 'max', 'floor', 'ceil', 'sqrt', 'random', 'PI'
]);

const LFS_BOOLEANS = new Set(['true', 'false']);

const JS_KEYWORDS = new Set([
  'const', 'let', 'var', 'if', 'else', 'for', 'while', 'do', 'switch', 'case',
  'break', 'continue', 'function', 'return', 'new', 'try', 'catch', 'finally',
  'throw', 'class', 'extends', 'this', 'typeof', 'instanceof', 'of', 'in', 'async', 'await'
]);

const JS_BUILTINS = new Set([
  'obj', 'dt', 'time', 'api', 'Math', 'THREE', 'console', 'Number', 'String', 'Array', 'Object'
]);

const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function span(cls, text) {
  return `<span class="tok-${cls}">${escapeHtml(text)}</span>`;
}

function highlightLFSString(raw, quote) {
  if (quote !== '"' || !raw.includes('{')) {
    return span('str', raw);
  }
  let out = '<span class="tok-str">';
  let i = 0;
  while (i < raw.length) {
    const ch = raw[i];
    if (ch === '{') {
      const close = raw.indexOf('}', i + 1);
      if (close !== -1) {
        const inner = raw.slice(i + 1, close);
        out += `</span><span class="tok-interp">{${highlightLFSCodeChunk(inner)}}</span><span class="tok-str">`;
        i = close + 1;
        continue;
      }
    }
    out += escapeHtml(ch);
    i++;
  }
  out += '</span>';
  return out;
}

function highlightLFSCodeChunk(chunk, prevWordRef = { value: '' }) {
  let out = '';
  let i = 0;

  while (i < chunk.length) {
    const ch = chunk[i];

    // Whitespace
    if (/\s/.test(ch)) {
      let j = i + 1;
      while (j < chunk.length && /\s/.test(chunk[j])) j++;
      out += escapeHtml(chunk.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(chunk[i + 1] || ''))) {
      let j = i + 1;
      while (j < chunk.length && /[\d.]/.test(chunk[j])) j++;
      out += span('num', chunk.slice(i, j));
      prevWordRef.value = '';
      i = j;
      continue;
    }

    // Identifiers & Keywords
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1;
      while (j < chunk.length && /[a-zA-Z0-9_]/.test(chunk[j])) j++;
      const word = chunk.slice(i, j);
      const nextChar = chunk.slice(j).match(/^\s*\(/) ? '(' : '';

      if (prevWordRef.value === 'on' && LFS_EVENTS.has(word)) {
        out += span('event', word);
      } else if (prevWordRef.value === 'to') {
        out += span('fn', word);
      } else if (LFS_KEYWORDS.has(word)) {
        out += span('kw', word);
      } else if (LFS_OPERATORS.has(word)) {
        out += span('op', word);
      } else if (LFS_COMMANDS.has(word)) {
        out += span('cmd', word);
      } else if (LFS_PROPS.has(word)) {
        out += span('prop', word);
      } else if (LFS_MATH.has(word)) {
        out += span('fn', word);
      } else if (LFS_BOOLEANS.has(word)) {
        out += span('num', word);
      } else if (nextChar === '(') {
        out += span('fn', word);
      } else {
        out += escapeHtml(word);
      }
      prevWordRef.value = word;
      i = j;
      continue;
    }

    // Operators & punctuation
    if (/[=+\-*/%<>!,()[\]]/.test(ch)) {
      out += span('punct', ch);
      prevWordRef.value = '';
      i++;
      continue;
    }

    out += escapeHtml(ch);
    prevWordRef.value = '';
    i++;
  }

  return out;
}

function highlightLFSLine(line) {
  let out = '';
  let i = 0;
  const prevWordRef = { value: '' };

  while (i < line.length) {
    const ch = line[i];

    // Comment to end of line
    if (ch === '#') {
      out += span('comment', line.slice(i));
      break;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\' && j + 1 < line.length) { j += 2; continue; }
        if (line[j] === quote) { j++; break; }
        j++;
      }
      out += highlightLFSString(line.slice(i, j), quote);
      prevWordRef.value = '';
      i = j;
      continue;
    }

    // Collect non-string, non-comment chunk
    let j = i;
    while (j < line.length && line[j] !== '#' && line[j] !== '"' && line[j] !== "'") {
      j++;
    }
    out += highlightLFSCodeChunk(line.slice(i, j), prevWordRef);
    i = j;
  }

  return out;
}

function highlightJSLine(line) {
  let out = '';
  let i = 0;

  while (i < line.length) {
    const ch = line[i];

    // Single-line comment
    if (ch === '/' && line[i + 1] === '/') {
      out += span('comment', line.slice(i));
      break;
    }

    // Inline block comment
    if (ch === '/' && line[i + 1] === '*') {
      const end = line.indexOf('*/', i + 2);
      const sliceEnd = end === -1 ? line.length : end + 2;
      out += span('comment', line.slice(i, sliceEnd));
      i = sliceEnd;
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      let j = i + 1;
      while (j < line.length) {
        if (line[j] === '\\' && j + 1 < line.length) { j += 2; continue; }
        if (line[j] === quote) { j++; break; }
        j++;
      }
      out += span('str', line.slice(i, j));
      i = j;
      continue;
    }

    // Numbers
    if (/\d/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[\d.xXa-fA-F]/.test(line[j])) j++;
      out += span('num', line.slice(i, j));
      i = j;
      continue;
    }

    // Identifiers
    if (/[a-zA-Z_$]/.test(ch)) {
      let j = i + 1;
      while (j < line.length && /[a-zA-Z0-9_$]/.test(line[j])) j++;
      const word = line.slice(i, j);
      const isCall = line.slice(j).match(/^\s*\(/);
      if (JS_KEYWORDS.has(word)) out += span('kw', word);
      else if (JS_LITERALS.has(word)) out += span('num', word);
      else if (JS_BUILTINS.has(word)) out += span('prop', word);
      else if (isCall) out += span('fn', word);
      else out += escapeHtml(word);
      i = j;
      continue;
    }

    if (/[=+\-*/%<>!&|?:;,.()[\]{}]/.test(ch)) {
      out += span('punct', ch);
      i++;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}

export function highlightCode(code, lang = 'lfs') {
  const lines = String(code || '').split('\n');
  const htmlLines = lines.map((line) => (lang === 'js' ? highlightJSLine(line) : highlightLFSLine(line)));
  // Trailing newline ensures the final blank line matches textarea height & scroll
  return htmlLines.join('\n') + '\n';
}

export function extractErrorLine(errorMessage) {
  if (!errorMessage) return null;
  const m = String(errorMessage).match(/Line\s+(\d+)/i);
  return m ? Number(m[1]) : null;
}

const LFS_BLOCK_OPEN_RE = /^\s*(if\b|else\b|repeat\b|while\b|each\b|to\b|on\s+(?:start|update|touch)\b)/;

export class CodeEditorController {
  constructor({ textarea, highlightPre, highlightCodeEl, gutterEl, cursorPosEl, lineCountEl, liveStatusEl, errorBoxEl, onValidate }) {
    this.ta = textarea;
    this.pre = highlightPre;
    this.codeEl = highlightCodeEl;
    this.gutter = gutterEl;
    this.cursorPosEl = cursorPosEl;
    this.lineCountEl = lineCountEl;
    this.liveStatusEl = liveStatusEl;
    this.errorBoxEl = errorBoxEl;
    this.onValidate = onValidate || (() => ({ ok: true }));

    this.lang = 'lfs';
    this.activeLine = 1;
    this.errorLine = null;
    this.validateTimer = null;

    this.bindEvents();
    this.render();
  }

  setLanguage(lang) {
    this.lang = lang === 'js' ? 'js' : 'lfs';
    this.errorLine = null;
    this.render();
    this.runLiveValidation();
  }

  setValue(code, lang) {
    if (lang) this.lang = lang === 'js' ? 'js' : 'lfs';
    this.ta.value = code || '';
    this.errorLine = null;
    this.activeLine = 1;
    this.render();
    this.syncScroll();
    this.updateCursorStats();
    this.runLiveValidation();
  }

  getValue() {
    return this.ta.value;
  }

  setError(errorMessage) {
    this.errorLine = extractErrorLine(errorMessage);
    if (errorMessage) {
      if (this.errorBoxEl) {
        this.errorBoxEl.textContent = errorMessage;
        this.errorBoxEl.classList.remove('hidden');
      }
      if (this.liveStatusEl) {
        this.liveStatusEl.textContent = this.errorLine ? `Error on Ln ${this.errorLine}` : 'Syntax Error';
        this.liveStatusEl.className = 'sw-status-err';
      }
    } else {
      if (this.errorBoxEl) this.errorBoxEl.classList.add('hidden');
      if (this.liveStatusEl) {
        this.liveStatusEl.textContent = `${this.lang.toUpperCase()} Valid`;
        this.liveStatusEl.className = 'sw-status-ok';
      }
    }
    this.renderGutter();
  }

  insertAtCursor(text) {
    const start = this.ta.selectionStart ?? this.ta.value.length;
    const end = this.ta.selectionEnd ?? start;
    const before = this.ta.value.slice(0, start);
    const after = this.ta.value.slice(end);
    const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
    const insertion = (needsLeadingNewline ? '\n' : '') + text;

    this.ta.value = before + insertion + after;
    const nextPos = start + insertion.length;
    this.ta.selectionStart = this.ta.selectionEnd = nextPos;
    this.ta.focus();
    this.onInput();
  }

  bindEvents() {
    this.ta.addEventListener('input', () => this.onInput());
    this.ta.addEventListener('scroll', () => this.syncScroll());
    this.ta.addEventListener('click', () => this.updateCursorStats());
    this.ta.addEventListener('keyup', () => this.updateCursorStats());
    this.ta.addEventListener('keydown', (e) => this.handleKeyDown(e));
  }

  onInput() {
    this.render();
    this.syncScroll();
    this.updateCursorStats();
    clearTimeout(this.validateTimer);
    this.validateTimer = setTimeout(() => this.runLiveValidation(), 220);
  }

  runLiveValidation() {
    const code = this.ta.value;
    if (!code.trim()) {
      this.errorLine = null;
      if (this.errorBoxEl) this.errorBoxEl.classList.add('hidden');
      if (this.liveStatusEl) {
        this.liveStatusEl.textContent = `${this.lang.toUpperCase()} Ready`;
        this.liveStatusEl.className = 'sw-status-ok';
      }
      this.renderGutter();
      return { ok: true };
    }
    const res = this.onValidate(code, this.lang);
    if (!res.ok) {
      this.setError(res.error);
    } else {
      this.setError(null);
    }
    return res;
  }

  handleKeyDown(e) {
    // Tab / Shift+Tab indentation
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = this.ta.selectionStart;
      const end = this.ta.selectionEnd;
      const val = this.ta.value;

      if (e.shiftKey) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const linePrefix = val.slice(lineStart, lineStart + 4);
        const spaces = linePrefix.match(/^ {1,4}/)?.[0].length || 0;
        if (spaces > 0) {
          this.ta.value = val.slice(0, lineStart) + val.slice(lineStart + spaces);
          this.ta.selectionStart = Math.max(lineStart, start - spaces);
          this.ta.selectionEnd = Math.max(lineStart, end - spaces);
          this.onInput();
        }
      } else {
        this.ta.value = val.slice(0, start) + '    ' + val.slice(end);
        this.ta.selectionStart = this.ta.selectionEnd = start + 4;
        this.onInput();
      }
      return;
    }

    // Smart auto-indent on Enter
    if (e.key === 'Enter') {
      e.preventDefault();
      const start = this.ta.selectionStart;
      const end = this.ta.selectionEnd;
      const val = this.ta.value;
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const currentLine = val.slice(lineStart, start);
      const baseIndent = currentLine.match(/^\s*/)?.[0] || '';

      let extraIndent = '';
      if (this.lang === 'lfs' && LFS_BLOCK_OPEN_RE.test(currentLine)) {
        extraIndent = '    ';
      } else if (this.lang === 'js' && /\{\s*$/.test(currentLine)) {
        extraIndent = '    ';
      }

      const insertion = '\n' + baseIndent + extraIndent;
      this.ta.value = val.slice(0, start) + insertion + val.slice(end);
      this.ta.selectionStart = this.ta.selectionEnd = start + insertion.length;
      this.onInput();
    }
  }

  syncScroll() {
    this.pre.scrollTop = this.ta.scrollTop;
    this.pre.scrollLeft = this.ta.scrollLeft;
    this.gutter.scrollTop = this.ta.scrollTop;
  }

  updateCursorStats() {
    const pos = this.ta.selectionStart ?? 0;
    const before = this.ta.value.slice(0, pos);
    const linesBefore = before.split('\n');
    const ln = linesBefore.length;
    const col = linesBefore[linesBefore.length - 1].length + 1;
    const totalLines = this.ta.value.split('\n').length;

    if (ln !== this.activeLine) {
      this.activeLine = ln;
      this.renderGutter();
    }

    if (this.cursorPosEl) this.cursorPosEl.textContent = `Ln ${ln}, Col ${col}`;
    if (this.lineCountEl) this.lineCountEl.textContent = `${totalLines} ${totalLines === 1 ? 'line' : 'lines'}`;
  }

  renderGutter() {
    const totalLines = Math.max(1, this.ta.value.split('\n').length);
    let html = '';
    for (let i = 1; i <= totalLines; i++) {
      const cls =
        i === this.errorLine
          ? 'sw-ln error'
          : i === this.activeLine
            ? 'sw-ln active'
            : 'sw-ln';
      html += `<div class="${cls}">${i}</div>`;
    }
    this.gutter.innerHTML = html;
    this.gutter.scrollTop = this.ta.scrollTop;
  }

  render() {
    this.codeEl.innerHTML = highlightCode(this.ta.value, this.lang);
    this.renderGutter();
  }
}
