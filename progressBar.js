// Lightweight, dependency-free terminal progress bar. Renders in place
// using a carriage return + ANSI "erase to end of line", so it updates
// smoothly instead of spamming new lines every tick.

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
  const width = 28;
  const ratio = total > 0 ? Math.min(Math.max(done / total, 0), 1) : 0;
  const filled = Math.max(0, Math.min(width, Math.round(ratio * width)));

  // Rate/ETA are based on progress made THIS run (done - baseDone), so
  // resuming a run that already had e.g. 40% done from a previous session
  // doesn't report an inflated "average since forever" rate.
  const elapsed = (Date.now() - startTime) / 1000;
  const newDone = Math.max(done - baseDone, 0);
  const rate = elapsed > 0 ? newDone / elapsed : 0;
  const remaining = Math.max(total - done, 0);
  const eta = rate > 0 ? remaining / rate : Infinity;

  const pct = (ratio * 100).toFixed(2).padStart(6) + '%';

  if (!process.stdout.isTTY) {
    // Non-interactive output (redirected to a file, CI, etc.): plain line,
    // no ANSI, no in-place overwrite.
    console.log(
      pct + '  ' + done.toLocaleString() + ' / ' + total.toLocaleString() +
      '  ' + Math.round(rate).toLocaleString() + '/sec  ETA ' + formatDuration(eta) +
      (label ? '  ' + label : '')
    );
    return;
  }

  const bar = '\x1b[32m' + '█'.repeat(filled) + '\x1b[2m' + '░'.repeat(width - filled) + '\x1b[0m';
  const line =
    '[' + bar + '] ' +
    '\x1b[1m' + pct + '\x1b[0m  ' +
    done.toLocaleString() + ' / ' + total.toLocaleString() +
    '  \x1b[36m' + Math.round(rate).toLocaleString() + '/sec\x1b[0m' +
    '  ETA ' + formatDuration(eta) +
    (label ? '  \x1b[2m' + label + '\x1b[0m' : '');

  process.stdout.write('\r' + line + '\x1b[K');
}

// Call once before printing anything else after the bar (a found/not-found
// message, an error, etc.) so it doesn't land on the same line as the bar.
function endProgressLine() {
  if (process.stdout.isTTY) process.stdout.write('\n');
}

module.exports = { renderProgress, endProgressLine, formatDuration };
