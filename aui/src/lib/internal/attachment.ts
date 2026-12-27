export function fileSize(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) {
    bytes /= 1024;
    i++;
  }
  return Number(bytes.toFixed(i === 0 || bytes >= 10 ? 0 : 1)) + ' ' + units[i];
}

// Use opaque bytes for download links, including when opened in a new tab.
export function downloadBlob(file: File) {
  return file.slice(0, file.size, 'application/octet-stream');
}

export function extension(file: File) {
  return file.name.match(/\.([\da-z]{1,12})$/i)?.[1].toUpperCase();
}

export function previewKind(file: File) {
  const type = file.type.toLowerCase().split(';')[0];
  const ext = extension(file) ?? '';
  if (type.startsWith('image/') || /^(PNG|JPE?G|GIF|WEBP|AVIF|SVG|BMP|HEIC)$/.test(ext)) return 'image';
  if (type.startsWith('audio/') || /^(MP3|WAV|M4A|FLAC|OGA)$/.test(ext)) return 'audio';
  if (type.startsWith('video/') || /^(MP4|MOV|WEBM|M4V|OGV)$/.test(ext)) return 'video';
  if (type === 'application/pdf' || ext === 'PDF') return 'pdf';
  if (type === 'text/csv' || type === 'text/tab-separated-values' || /^(CSV|TSV)$/.test(ext))
    return 'table';
  if (type === 'application/json' || ext === 'JSON') return 'json';
  if (type === 'text/markdown' || /^(MD|MARKDOWN)$/.test(ext)) return 'markdown';
  if (
    type.startsWith('text/') ||
    /^(TXT|LOG|INI|TOML|YA?ML|HTML?|XML|CSS|SCSS|JS|MJS|TS|TSX|JSX|SVELTE|VUE|PY|GO|RS|JAVA|SQL|SH|C|CPP|H)$/.test(
      ext
    )
  )
    return 'text';
  return 'unknown';
}

// Cap both the bytes decoded and the nodes produced by a very dense table.
const maxBytes = 256 * 1024;
const maxRows = 200;
const maxColumns = 24;

function parseTable(text: string, separator: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let clipped = false;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"' && (quoted || !cell)) {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === undefined || (!quoted && (c === separator || c === '\n'))) {
      if (c === undefined && !row.length && !cell) break;
      if (row.length < maxColumns) row.push(cell);
      else clipped = true;
      cell = '';
      if (c === separator) continue;
      rows.push(row);
      row = [];
      if (rows.length === maxRows) {
        clipped ||= i + 1 < text.length;
        break;
      }
    } else cell += c;
  }
  return { rows, clipped };
}

// A small block subset keeps Markdown readable without parsing HTML or fetching embeds.
function markdownBlocks(lines: string[]) {
  type Block = { kind: 'title' | 'heading' | 'paragraph' | 'list' | 'code'; lines: string[] };
  const blocks: Block[] = [];
  let current: Block | undefined;
  let fence = '';
  for (const line of lines) {
    if (fence) {
      if (line.startsWith(fence)) {
        fence = '';
        current = undefined;
      } else current?.lines.push(line);
      continue;
    }
    if (!line.trim()) {
      current = undefined;
      continue;
    }
    const marker = line.match(/^(```+|~{3,})/);
    if (marker) {
      fence = marker[0];
      current = { kind: 'code', lines: [] };
    } else if (/^#{1,6}\s/.test(line)) {
      current = {
        kind: line.startsWith('# ') ? 'title' : 'heading',
        lines: [line.replace(/^#+\s/, '')]
      };
    } else {
      const kind = /^[-*+]\s/.test(line) ? 'list' : 'paragraph';
      const text = kind === 'list' ? line.slice(2) : line;
      if (current?.kind === kind) {
        current.lines.push(text);
        continue;
      }
      current = { kind, lines: [text] };
    }
    blocks.push(current);
  }
  return blocks;
}

function withinDepth(value: unknown, depth: number): boolean {
  if (!value || typeof value !== 'object') return true;
  return depth > 0 && Object.values(value).every((child) => withinDepth(child, depth - 1));
}

export async function readDocument(file: File) {
  const kind = previewKind(file);
  if (kind === 'pdf') {
    if (!navigator.pdfViewerEnabled || (await file.slice(0, 5).text()) !== '%PDF-') return;
    // Never load arbitrary File content as an HTML browsing context.
    return { kind, pdf: file.slice(0, file.size, 'application/pdf') };
  }
  const clipped = file.size > maxBytes;
  const text = (await file.slice(0, maxBytes).text()).replace(/\r\n?/g, '\n');
  if (text.includes('\0')) return;
  if (kind === 'table') {
    const separator =
      extension(file) === 'TSV' || file.type === 'text/tab-separated-values' ? '\t' : ',';
    const table = parseTable(text, separator);
    return { kind, rows: table.rows, clipped: clipped || table.clipped };
  }
  if (kind === 'json' && !clipped) {
    try {
      // Indenting deeply nested data can exceed the input limit many times over.
      const data: unknown = JSON.parse(text);
      const formatted = withinDepth(data, 32) ? JSON.stringify(data, null, 2) : text;
      if (formatted.length <= maxBytes) return { kind, text: formatted, clipped };
    } catch {
      // Malformed JSON is still useful as source text.
    }
  }
  if (kind === 'markdown') {
    const lines = text.split('\n', 1001);
    return {
      kind,
      blocks: markdownBlocks(lines.slice(0, 1000)),
      clipped: clipped || lines.length > 1000
    };
  }
  return { kind: 'text' as const, text, clipped };
}
