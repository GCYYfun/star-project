import type { Contact, Line } from '@star/contacts';

export type LegacyLine = Omit<Line, 'source'> & { source: 'archive' };

// The original demo had no owner ID. Never attribute these messages to a new profile.
export function readArchive(): LegacyLine[] {
  try {
    const rows = JSON.parse(localStorage.getItem('star-link.demo.v1') ?? '[]');
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row, index) => {
      if (
        !row ||
        !['assistant', 'keeper'].includes(row.contact) ||
        typeof row.mine !== 'boolean' ||
        typeof row.text !== 'string' ||
        !Number.isFinite(row.time) ||
        !Number.isFinite(new Date(row.time).getTime())
      )
        return [];
      return [
        {
          id: 'archive-' + index,
          contact: row.contact,
          time: row.time,
          mine: row.mine,
          text: row.text,
          source: 'archive' as const
        }
      ];
    });
  } catch {
    return [];
  }
}

// Only store read positions on the device. A blocked storage API falls back to memory.
export class ReadPositions {
  private prefix: string;
  private seen = $state<Record<string, string>>({});

  constructor(owner: string) {
    this.prefix = 'star-link.read.v1.' + owner + '.';
  }

  load(contacts: Contact[]) {
    for (const { id } of contacts) {
      try {
        this.seen[id] = localStorage.getItem(this.prefix + id) ?? '';
      } catch {
        // Keep the current tab's position.
      }
    }
  }

  mark(line: Line) {
    if (this.seen[line.contact] === line.id) return;
    this.seen[line.contact] = line.id;
    try {
      localStorage.setItem(this.prefix + line.contact, line.id);
    } catch {
      // Read receipts are optional.
    }
  }

  summarize(contacts: Contact[], lines: Line[]) {
    return contacts.map((contact) => {
      const thread = lines.filter((line) => line.contact === contact.id);
      const seen = thread.findLastIndex((line) => line.id === this.seen[contact.id]);
      const unread = thread.slice(seen + 1).filter((line) => !line.mine);
      return { ...contact, thread, unread: unread.length, incoming: unread.at(-1) };
    });
  }
}
