import {
  answerVersion,
  programAnswerVersion,
  validText,
  checkVersion,
  type AnswerVersion,
  freeze,
  limits,
  validAnswerId,
  type AnswerBlock,
  type AnswerFrame,
  type AnswerStatus
} from './protocol.js';
import { declare, label, type Controls } from './validation.js';

const marker = '@ui ';
const appMarker = '@app ';

/** Append-only compiler for a single answer. Prose can stream even before its first newline. */
export class AnswerCompiler {
  readonly #id: string;
  readonly #version: AnswerVersion;
  readonly #controls: Controls = new Map();
  #revision = 0;
  #done = false;
  #limited = false;
  #size = 0;
  #declarations = 0;
  #plots = 0;
  #line = '';
  #sent = 0;
  #fence = '';
  #started = false;
  #app?: { label: string; source: string };
  #blocks: AnswerBlock[] = [];

  constructor(answerId: string, version: AnswerVersion = answerVersion) {
    if (!validAnswerId(answerId)) throw new TypeError('Invalid answer id');
    this.#id = answerId;
    this.#version = checkVersion(version);
  }

  push(delta: string): AnswerFrame | null {
    this.#read(delta);
    return this.#blocks.length ? this.#frame('streaming') : null;
  }

  #read(delta: string) {
    if (this.#done || this.#limited || !delta) return;
    const accepted = delta.slice(0, limits.source - this.#size);
    this.#size += accepted.length;
    let offset = 0;
    while (offset < accepted.length && !this.#limited) {
      const end = accepted.indexOf('\n', offset);
      if (end === -1) {
        this.#line += accepted.slice(offset);
        this.#flush('streaming');
        break;
      }
      this.#line += accepted.slice(offset, end);
      this.#flush('newline');
      this.#line = '';
      this.#sent = 0;
      offset = end + 1;
    }
    if (accepted.length < delta.length) this.#limit();
  }

  finish(status: Exclude<AnswerStatus, 'streaming'> = 'complete', tail = ''): AnswerFrame | null {
    if (this.#done) return null;
    this.#read(tail);
    this.#done = true;
    if (!this.#limited && this.#line) this.#flush(status);
    if (!this.#limited && this.#app) this.#blocks.push({ type: 'notice', reason: 'incomplete' });
    return this.#frame(status);
  }

  #frame(status: AnswerStatus): AnswerFrame {
    const blocks = this.#blocks;
    this.#blocks = [];
    return freeze({
      version: this.#version,
      answerId: this.#id,
      revision: ++this.#revision,
      status,
      blocks
    });
  }

  #limit() {
    if (!this.#limited) this.#blocks.push({ type: 'notice', reason: 'limit' });
    this.#limited = true;
  }

  // Hide unfinished programs, including malformed and duplicate ones. A code
  // line can never be mistaken for another UI declaration or normal prose.
  #program(end: AnswerStatus | 'newline') {
    if (this.#version !== programAnswerVersion || this.#fence) return false;
    const line = this.#line;
    if (end === 'streaming' && (this.#app || appMarker.startsWith(line) || line.startsWith(appMarker)))
      return true;
    if (this.#app) {
      if (line.trim() !== '@end') {
        this.#app.source += line.replace(/\r$/, '') + '\n';
        return true;
      }
      const { label: name, source } = this.#app;
      this.#app = undefined;
      if (end === 'stopped' || end === 'error')
        this.#blocks.push({ type: 'notice', reason: 'incomplete' });
      else if (name && validText(source, limits.program) && source.trim())
        this.#blocks.push({ type: 'app', label: name, source });
      else this.#blocks.push({ type: 'notice', reason: 'invalid' });
      return true;
    }
    if (!line.startsWith(appMarker) && line.trimEnd() !== '@app') return false;
    if (++this.#declarations > limits.declarations) {
      this.#limit();
      return true;
    }
    const name = line.slice(appMarker.length).trim();
    const valid = !this.#started && label(name);
    this.#app = { label: valid ? name : '', source: '' };
    this.#started = true;
    if (valid) this.#blocks.push({ type: 'building', label: name });
    return true;
  }

  #flush(end: AnswerStatus | 'newline') {
    if (this.#program(end)) return;
    const line = this.#line;
    if (!this.#fence && line.startsWith(marker)) {
      if (end === 'streaming') return;
      if (++this.#declarations > limits.declarations) return this.#limit();
      if (end === 'stopped' || end === 'error') {
        this.#blocks.push({ type: 'notice', reason: 'incomplete' });
        return;
      }
      const source = line.slice(marker.length).replace(/\r$/, '');
      let block: unknown;
      if (source.length <= limits.declaration) {
        try {
          block = JSON.parse(source);
        } catch {
          // Recover at the next line. Do not echo untrusted declarations into the UI.
        }
      }
      if (
        declare(block, this.#controls, this.#version) &&
        ((block.type !== 'plot' && block.type !== 'bars') || ++this.#plots <= limits.plots)
      ) {
        this.#blocks.push(block);
      } else {
        this.#blocks.push({ type: 'notice', reason: 'invalid' });
      }
      return;
    }
    if (end === 'streaming' && !this.#fence && marker.startsWith(line)) return;

    // A transport may split UTF-16 pairs. SWP requires each emitted string to contain scalars.
    const count = line.length - Number(end === 'streaming' && /[\uD800-\uDBFF]$/.test(line));
    const text =
      line.slice(this.#sent, count).replace(/[\uD800-\uDFFF]/gu, '\uFFFD') +
      (end === 'newline' ? '\n' : '');
    this.#sent = count;
    if (text) {
      const last = this.#blocks.at(-1);
      if (last?.type === 'text') last.text += text;
      else this.#blocks.push({ type: 'text', text });
    }

    if (end === 'newline') {
      const run = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ''));
      if (!run) return;
      if (!this.#fence) this.#fence = run[1];
      else if (run[1].startsWith(this.#fence) && !run[2].trim()) this.#fence = '';
    }
  }
}
