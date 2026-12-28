/* ICS (iCalendar) import/export — works with Google Calendar's
 * "secret address in iCal format" URL or an exported .ics file.
 * Two-way OAuth sync would need a Google Cloud OAuth client + token
 * storage in the Worker; see README. This file is the no-account route.
 */
import { uid, pad } from './store.js';

const unescapeText = s => (s || '').normalize('NFC').replace(/\\(.)/g,
  (_, c) => c === 'n' || c === 'N' ? '\n' : c); // single pass
const escapeText = s => (s || '')
  .replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

/* "20261227", "20261227T180000", "20261227T180000Z" -> {date, time} (local) */
function parseIcsDate(value) {
  const m = value.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/);
  if (!m) return null;
  const [, y, mo, d, h, mi, , z] = m;
  if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31 || (h !== undefined && (+h > 23 || +mi > 59))) return null;
  const probe = new Date(+y, +mo - 1, +d);
  if (probe.getMonth() !== +mo - 1 || probe.getDate() !== +d) return null;
  if (h === undefined) return { date: `${y}-${mo}-${d}`, time: '' };
  if (z) {
    const dt = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
    return {
      date: `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`,
      time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`,
    };
  }
  return { date: `${y}-${mo}-${d}`, time: `${h}:${mi}` };
}

export function parseIcs(text) {
  const unfolded = text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
  const events = [];
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const body = block.split('END:VEVENT')[0].replace(/BEGIN:VALARM[\s\S]*?END:VALARM/g, '');
    const get = name => {
      const m = body.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'mi'));
      return m ? m[1].trim() : '';
    };
    const start = parseIcsDate(get('DTSTART'));
    if (!start) continue;
    const endRaw = parseIcsDate(get('DTEND'));
    let end = endRaw?.date || start.date;
    // All-day DTEND is exclusive in iCalendar: step back one day.
    if (endRaw && !endRaw.time && end > start.date) {
      const d = new Date(end + 'T12:00:00');
      d.setDate(d.getDate() - 1);
      end = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    }
    if (end < start.date) end = start.date;
    const rrule = get('RRULE');
    events.push({
      id: uid(), icsUid: get('UID') || '',
      title: unescapeText(get('SUMMARY')) || 'Event',
      start: start.date, end, time: start.time,
      category: 'Google', status: null, priority: null,
      repeat: /FREQ=WEEKLY/.test(rrule) ? 'weekly' : /FREQ=MONTHLY/.test(rrule) ? 'monthly' : /FREQ=YEARLY/.test(rrule) ? 'yearly' : '',
      sometime: '', people: '',
      location: unescapeText(get('LOCATION')),
      locations: unescapeText(get('LOCATION')) ? [unescapeText(get('LOCATION'))] : [],
      delivery: unescapeText(get('X-DELIVERY-PLACE')),
      description: unescapeText(get('DESCRIPTION')),
    });
  }
  return events;
}

const icsDate = (date, time) =>
  date.replaceAll('-', '') + (time ? `T${time.replace(':', '')}00` : '');

export function eventsToIcs(events, s = null) {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Linear Calendar//EN'];
  for (const e of events) {
    if (e.sometime || !e.start) continue;
    const time = e.time || '';
    lines.push('BEGIN:VEVENT',
      `UID:${e.icsUid || e.id + '@linear-calendar'}`,
      `DTSTAMP:${stamp}`,
      `SUMMARY:${escapeText(e.title)}`,
      time ? `DTSTART:${icsDate(e.start, time)}` : `DTSTART;VALUE=DATE:${icsDate(e.start)}`);
    if (time) lines.push(`DTEND:${icsDate(e.end || e.start, time)}`);
    else if (e.end && e.end !== e.start) {
      {
        const d = new Date(e.end + 'T12:00:00');
        d.setDate(d.getDate() + 1); // exclusive end for all-day
        lines.push(`DTEND;VALUE=DATE:${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`);
      }
    }
    if (e.repeat) lines.push(`RRULE:FREQ=${e.repeat.toUpperCase()}`);
    const locs = Array.isArray(e.locations) && e.locations.length ? e.locations
      : (e.location ? [e.location] : []);
    if (locs.length) lines.push(`LOCATION:${escapeText(locs.join(' · '))}`);
    if (e.delivery) lines.push(`X-DELIVERY-PLACE:${escapeText(e.delivery)}`);
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const fold = line => {
    const out = [];
    let rest = line;
    while (new TextEncoder().encode(rest).length > 73) {
      let cut = 73;
      while (new TextEncoder().encode(rest.slice(0, cut)).length > 73) cut--;
      out.push(rest.slice(0, cut)); rest = ' ' + rest.slice(cut);
    }
    out.push(rest); return out;
  };
  return lines.flatMap(fold).join('\r\n');
}
