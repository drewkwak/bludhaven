// Bun names a test file once, above its results, then repeats every failure in a summary at the end
// without the file. A hook that times out shows there only as "(unnamed)", so the tail of the output
// can't say where it hung. This pairs each failure line with the file it was reported under.
const FILE = /^(?:##\[group\])?(\S+\.test\.tsx?):\s*$/;
const SUMMARY = /^\d+ tests? failed:/;

export function failuresByFile(output: string): string[] {
  const out: string[] = [];
  let file = "";
  for (const raw of output.split("\n")) {
    const line = raw.trim();
    if (SUMMARY.test(line)) break;
    const f = FILE.exec(raw);
    if (f) file = f[1]!;
    else if (file && /^\(fail\)|timed out/.test(line)) out.push(`${file}  ${line}`);
  }
  return out;
}

/**
 * What Bun printed about each failure: the lines above a "(fail)" line (its error and stack) and each
 * unhandled error between tests, which the 25-line tail cuts off. At most `max` lines per failure.
 */
export function failureDetails(output: string, max = 30): string[] {
  const lines = output.split("\n");
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (SUMMARY.test(line)) break;
    if (/^\((pass|skip|todo)\)/.test(line) || FILE.test(lines[i]!)) start = i + 1;
    else if (line.startsWith("(fail)") || line.startsWith("# Unhandled error")) {
      const from = line.startsWith("#") ? i : Math.max(start, i - max);
      const to = line.startsWith("#") ? Math.min(lines.length, i + max) : i + 1;
      out.push(...lines.slice(from, to), "");
      start = i + 1;
    }
  }
  return out;
}
