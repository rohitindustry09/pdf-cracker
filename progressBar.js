// Lightweight, dependency-free terminal progress bar. Renders in place
// using only a plain carriage return (no ANSI escape codes), clamped and
// padded to the terminal's actual column width.
//
// Earlier version used ANSI color + "erase to end of line" codes. On a
// console host that doesn't interpret ANSI sequences (classic PowerShell/
// conhost without virtual terminal processing enabled), those escape
// bytes are printed as literal characters instead of being consumed as
// control codes. That inflates the line's apparent length past the
// terminal's column width, forcing it to wrap onto a new row - and since
// \r only rewinds to the start of whichever row the cursor is currently
// on (after wrapping), each tick stacked a new block below the last one
// instead of overwriting it. Avoiding ANSI entirely and clamping to the
// real terminal width sidesteps that regardless of the terminal in use.

function formatDuration(seconds) {
  if (!isFinite(seconds) || seconds < 0) return '--';
  seconds = Math.round(seconds);
  const d = Math.floor(seconds / 86400); seconds %= 86400;
  const h = Math.floor(seconds / 3600); seconds %= 3600;
  const m = Math.floor(seconds / 60); seconds %= 60;
  const s = seconds;
  const parts = [];
  if (d) parts.push(d + 'd');
  if (h || d) parts.push(h + 'h');
  if (m || h || d) parts.push(m + 'm');
  parts.push(s + 's');
  return parts.join(' ');
}

function renderProgress({ done, total, startTime, baseDone = 0, label }) {
  const ratio = total > 0 ? Math.min(Math.max(done / total, 0), 1) : 0;

  // Rate/ETA are based on progress made THIS run (done - baseDone), so
  // resuming a run that already had e.g. 40% done from a previous session
  // doesn't report an inflated "average since forever" rate.
  const elapsed = (Date.now() - startTime) / 1000;
  const newDone = Math.max(done - baseDone, 0);
  const rate = elapsed > 0 ? newDone / elapsed : 0;
  const remaining = Math.max(total - done, 0);
  const eta = rate > 0 ? remaining / rate : Infinity;

  const pct = (ratio * 100).toFixed(2).padStart(6) + '%';
  const tail = '  ' + done.toLocaleString() + ' / ' + total.toLocaleString() +
    '  ' + Math.round(rate).toLocaleString() + '/sec  ETA ' + formatDuration(eta) +
    (label ? '  ' + label : '');

  if (!process.stdout.isTTY) {
    // Non-interactive output (redirected to a file, CI, etc.): one plain
    // line per tick, no in-place overwrite.
    console.log(pct + tail);
    return;
  }

  const columns = Math.max(40, process.stdout.columns || 80);
  // Reserve room for "[bar] pct" + tail text; keep the bar itself modest
  // so the whole line reliably fits on one row regardless of terminal size.
  const barWidth = Math.max(10, Math.min(28, columns - (tail.length + 12)));
  const filled = Math.max(0, Math.min(barWidth, Math.round(ratio * barWidth)));
  const bar = '#'.repeat(filled) + '-'.repeat(barWidth - filled);

  let line = '[' + bar + '] ' + pct + tail;
  // Clamp to the terminal width (minus 1, to avoid an auto-wrap some
  // consoles trigger when a line exactly fills the last column) so this
  // can never spill onto a new row, and pad with spaces so a shorter line
  // fully overwrites any longer previous one.
  const maxLen = columns - 1;
  if (line.length > maxLen) line = line.slice(0, maxLen);
  else line = line.padEnd(maxLen, ' ');

  process.stdout.write('\r' + line);
}

// Call once before printing anything else after the bar (a found/not-found
// message, an error, etc.) so it doesn't land on the same line as the bar.
function endProgressLine() {
  if (process.stdout.isTTY) process.stdout.write('\n');
}

module.exports = { renderProgress, endProgressLine, formatDuration };
