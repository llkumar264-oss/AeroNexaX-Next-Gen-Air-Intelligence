/** Sharing an air alert, calendar export and lightweight toasts. */

let toastTimer;

/** Show a temporary status message in the global toast banner. */
export function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('is-visible'), 3500);
}

/** Build a shareable plain-text air quality alert summary. */
export function alertText({ placeName, index, air }) {
  const lines = [
    `Air in ${placeName}: ${index ? `${index.value} (${index.label})` : 'unknown'}. PM2.5 ${Math.round(air.pollutants.pm25)} µg/m³.`,
  ];
  if (air.windows) {
    lines.push(
      `Cleanest hours: ${air.windows.best.start}–${air.windows.best.end}. Worst: ${air.windows.worst.start}–${air.windows.worst.end}.`,
    );
  }
  lines.push('Keep windows shut at the peak, wear an N95 outside, and check on older neighbours.');
  return lines.join('\n');
}

/** Use the native share sheet when available, otherwise copy to the clipboard. */
export async function shareText(title, text) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url: location.origin });
      return;
    }
    await navigator.clipboard.writeText(`${text}\n${location.origin}`);
    toast('Copied. Paste it into WhatsApp or your society group.');
  } catch (error) {
    if (error.name !== 'AbortError') toast('Sharing is not available in this browser.');
  }
}

/** Copy plain text to the clipboard and show a toast confirmation. */
export async function copyText(text, message = 'Copied to clipboard.') {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast('Copy is not available. Select the text and copy it manually.');
  }
}

const icsDate = (epoch) =>
  new Date(epoch)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
const icsEscape = (text) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** Download an .ics event so the clean-air window shows up in any calendar app. */
export function downloadCalendarEvent({ title, description, startEpoch, endEpoch }) {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Urban Air Quality Assistant//EN',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@urban-air`,
    `DTSTAMP:${icsDate(Date.now())}`,
    `DTSTART:${icsDate(startEpoch)}`,
    `DTEND:${icsDate(endEpoch)}`,
    `SUMMARY:${icsEscape(title)}`,
    `DESCRIPTION:${icsEscape(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsEscape(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: 'clean-air-window.ics' });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
