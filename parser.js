/**
 * parser.js — Homework text parser
 *
 * Converts raw OCR text into structured task objects.
 * Uses regex-based NLP to detect:
 *  — Task/assignment descriptions
 *  — Subject names (Math, Science, English, …)
 *  — Deadline expressions (due Thursday, tomorrow, next Monday, …)
 * Then calculates priority based on how close the deadline is.
 */

const Parser = (() => {

  // ─── Subject dictionary ──────────────────────────────────────────────────
  const SUBJECT_MAP = {
    'Math':             ['math', 'mathematics', 'algebra', 'geometry', 'calculus',
                         'trigonometry', 'arithmetic', 'statistics', 'maths'],
    'Physics':          ['physics'],
    'Chemistry':        ['chemistry', 'chem'],
    'Biology':          ['biology', 'bio'],
    'Science':          ['science', 'sci', 'geology', 'ecology', 'astronomy'],
    'English':          ['english', 'literature', 'lit', 'writing', 'essay',
                         'grammar', 'reading', 'composition', 'language arts'],
    'History':          ['history', 'hist', 'civics', 'social studies', 'government',
                         'politics', 'economics', 'econ'],
    'Geography':        ['geography', 'geo'],
    'Computer Science': ['computer science', 'cs', 'programming', 'coding', 'it',
                         'technology', 'comp sci'],
    'French':           ['french'],
    'Spanish':          ['spanish', 'espanol', 'español'],
    'German':           ['german', 'deutsch'],
    'Art':              ['art', 'arts', 'drawing', 'painting'],
    'Music':            ['music', 'choir', 'band', 'orchestra'],
    'PE':               ['pe', 'physical education', 'gym', 'sport', 'sports'],
  };

  // ─── Deadline trigger words ───────────────────────────────────────────────
  const DEADLINE_TRIGGER_RE =
    /\b(due|deadline|submit|turn\s+in|hand\s+in|by|before|complete|finish|for|assigned|return)\b/i;

  // ─── Day-of-week names ────────────────────────────────────────────────────
  const DAYS = ['sunday','monday','tuesday','wednesday','thursday','friday','saturday'];
  const MONTHS = {
    jan:1,january:1, feb:2,february:2, mar:3,march:3, apr:4,april:4,
    may:5, jun:6,june:6, jul:7,july:7, aug:8,august:8,
    sep:9,september:9, oct:10,october:10, nov:11,november:11, dec:12,december:12
  };

  // ─── Unique ID generator ─────────────────────────────────────────────────
  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  // ─── Resolve a relative/named date string to a Date object ───────────────
  function resolveDate(text) {
    const s = text.toLowerCase().trim();
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // today / tonight
    if (/\b(today|tonight)\b/.test(s)) return new Date(today);

    // tomorrow
    if (/\btomorrow\b/.test(s)) {
      const d = new Date(today); d.setDate(d.getDate() + 1); return d;
    }

    // "in N days"
    const inN = s.match(/\bin\s+(\d+)\s+days?\b/);
    if (inN) {
      const d = new Date(today); d.setDate(d.getDate() + parseInt(inN[1])); return d;
    }

    // "next week"
    if (/\bnext\s+week\b/.test(s)) {
      const d = new Date(today); d.setDate(d.getDate() + 7); return d;
    }

    // "next <weekday>" or bare "<weekday>"
    const nextDay = s.match(/\b(?:next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
    if (nextDay) {
      const target = DAYS.indexOf(nextDay[1]);
      const current = today.getDay();
      const isNext = /\bnext\b/.test(s);
      let diff = target - current;
      if (diff <= 0 || isNext) diff += 7;
      const d = new Date(today); d.setDate(d.getDate() + diff); return d;
    }

    // "<Month> <day>" e.g. "May 15" or "15 May"
    const monthDay = s.match(
      /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})\b/
    ) || s.match(/\b(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\b/);
    if (monthDay) {
      const monthKey = /[a-z]/.test(monthDay[1]) ? monthDay[1] : monthDay[2];
      const dayNum   = /\d/.test(monthDay[1]) ? parseInt(monthDay[1]) : parseInt(monthDay[2]);
      const monthNum = MONTHS[monthKey.slice(0, 3).toLowerCase()];
      if (monthNum) {
        const d = new Date(today.getFullYear(), monthNum - 1, dayNum);
        if (d < today) d.setFullYear(d.getFullYear() + 1); // next year if passed
        return d;
      }
    }

    // MM/DD or MM-DD (or MM/DD/YYYY)
    const slashDate = s.match(/\b(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?\b/);
    if (slashDate) {
      const month = parseInt(slashDate[1]) - 1;
      const day   = parseInt(slashDate[2]);
      const year  = slashDate[3] ? parseInt(slashDate[3].length === 2
        ? '20' + slashDate[3] : slashDate[3])
        : today.getFullYear();
      const d = new Date(year, month, day);
      if (d < today && !slashDate[3]) d.setFullYear(d.getFullYear() + 1);
      return d;
    }

    return null; // could not resolve
  }

  // ─── Calculate priority from a deadline Date ─────────────────────────────
  function priorityFromDate(date) {
    if (!date) return 'low';
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.ceil((date - today) / 86400000); // days
    if (diff <= 1)  return 'urgent';
    if (diff <= 4)  return 'high';
    if (diff <= 9)  return 'medium';
    return 'low';
  }

  // ─── Format a Date for display ────────────────────────────────────────────
  function formatDate(date) {
    if (!date) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.ceil((date - today) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Tomorrow';
    if (diff === -1) return 'Yesterday (overdue)';
    if (diff < -1) return `${Math.abs(diff)} days overdue`;
    if (diff <= 7) return date.toLocaleDateString('en-US', { weekday: 'long' });
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  // ─── Detect subject in a text string ─────────────────────────────────────
  function detectSubject(text) {
    const lower = text.toLowerCase();
    for (const [subject, keywords] of Object.entries(SUBJECT_MAP)) {
      for (const kw of keywords) {
        // match as whole word or phrase
        const re = new RegExp('(?:^|[\\s\\-:,])' + kw.replace(' ', '\\s') + '(?:[\\s\\-:,]|$)', 'i');
        if (re.test(lower)) return subject;
      }
    }
    return '';
  }

  // ─── Extract deadline text from a line ───────────────────────────────────
  function extractDeadlineText(line) {
    // Patterns to search for due-date markers
    const patterns = [
      // "due: <date>", "deadline: <date>", "by: <date>"
      /(?:due|deadline|by|submit|turn in|hand in)[\s:]*([^\n,;]+)/i,
      // "for <weekday|tomorrow|today>"
      /for\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|next\s+\w+)/i,
      // standalone date phrases
      /(today|tonight|tomorrow|next\s+\w+|this\s+\w+|in\s+\d+\s+days?|\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?)/i,
      // month day
      /((?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+\d{1,2})/i,
    ];

    for (const re of patterns) {
      const m = line.match(re);
      if (m) return (m[1] || m[0]).trim();
    }
    return null;
  }

  // ─── Clean a line to form a task name ────────────────────────────────────
  function cleanTaskName(line, subject, deadlineText) {
    let s = line;
    // Remove the deadline portion
    if (deadlineText) {
      const idx = s.toLowerCase().indexOf(deadlineText.toLowerCase());
      if (idx !== -1) {
        // Also remove the preceding trigger word
        s = s.slice(0, idx).replace(DEADLINE_TRIGGER_RE, '').trim();
      }
    }
    // Remove subject prefix (e.g. "Math - " or "Math:")
    if (subject) {
      const subjectWords = [subject, ...SUBJECT_MAP[subject]];
      for (const kw of subjectWords) {
        const re = new RegExp('^' + kw.replace(' ', '\\s') + '[:\\s\\-–]+', 'i');
        s = s.replace(re, '');
      }
    }
    // Remove leading punctuation, "HW", "homework", "#N", etc.
    s = s.replace(/^(homework|hw|assignment|task|#\d+|[\d]+[.)]\s*)/i, '').trim();
    // Remove trailing punctuation
    s = s.replace(/[.,:;\-–]+$/, '').trim();
    return s;
  }

  // ─── Main entry: parse raw OCR / text input into task objects ────────────
  function parse(rawText) {
    if (!rawText || !rawText.trim()) return [];

    // Split into lines, merge continuation lines (next line starts with lowercase
    // or is an obvious continuation of the previous)
    const rawLines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
    const blocks = [];
    let current = [];

    rawLines.forEach((line, i) => {
      const isContinuation =
        current.length > 0 &&
        // starts with lowercase → probably continues previous line
        (/^[a-z]/.test(line) ||
         // or starts with a page number / details like "pg 102"
         /^(pg|pp|p\.|pages?|ch\.|chapter)\s/i.test(line));

      if (isContinuation) {
        current.push(line);
      } else {
        if (current.length) blocks.push(current.join(' '));
        current = [line];
      }
    });
    if (current.length) blocks.push(current.join(' '));

    const tasks = [];

    blocks.forEach(block => {
      // Skip very short or header-like lines
      if (block.length < 4) return;
      if (/^(assignments?|homework|to[\s\-]?do|tasks?|class|schedule|today|week|subject)\s*:?\s*$/i.test(block)) return;

      const subject      = detectSubject(block);
      const deadlineText = extractDeadlineText(block);
      const deadline     = deadlineText ? resolveDate(deadlineText) : null;
      const priority     = priorityFromDate(deadline);
      const name         = cleanTaskName(block, subject, deadlineText);

      // Require a meaningful task name
      if (!name || name.length < 3) return;

      // Extract any notes (numeric detail like page numbers, word counts)
      const notes = extractNotes(block);

      tasks.push({
        id:           uid(),
        name,
        subject,
        deadlineText: deadlineText || null,
        deadlineDate: deadline ? deadline.toISOString().slice(0, 10) : null,
        deadlineDisplay: formatDate(deadline),
        priority,
        notes,
        completed:    false,
        createdAt:    new Date().toISOString(),
      });
    });

    // Deduplicate by name (same name = same task from a repeated line)
    const seen = new Set();
    return tasks.filter(t => {
      const key = t.name.toLowerCase().replace(/\s+/g, ' ');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // ─── Extract secondary notes from a block ─────────────────────────────────
  function extractNotes(text) {
    const parts = [];
    // page numbers
    const pg = text.match(/\b(pg?|pages?)\.?\s*(\d+(?:\s*[-–]\s*\d+)?)\b/i);
    if (pg) parts.push('Pages ' + pg[2]);
    // word count
    const wc = text.match(/\b(\d+)\s*words?\b/i);
    if (wc) parts.push(wc[1] + ' words');
    // chapters
    const ch = text.match(/\b(ch(?:apter)?\.?\s*\d+)\b/i);
    if (ch) parts.push(ch[1]);
    return parts.join(' · ') || null;
  }

  // ─── Sort tasks ────────────────────────────────────────────────────────────
  const PRIORITY_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 };

  function sort(tasks, by = 'priority') {
    return [...tasks].sort((a, b) => {
      switch (by) {
        case 'priority':
          return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
        case 'deadline':
          if (!a.deadlineDate && !b.deadlineDate) return 0;
          if (!a.deadlineDate) return 1;
          if (!b.deadlineDate) return -1;
          return a.deadlineDate.localeCompare(b.deadlineDate);
        case 'subject':
          return (a.subject || 'zzz').localeCompare(b.subject || 'zzz');
        case 'created':
          return new Date(b.createdAt) - new Date(a.createdAt);
        default:
          return 0;
      }
    });
  }

  return { parse, sort, formatDate, priorityFromDate, resolveDate, uid };
})();
