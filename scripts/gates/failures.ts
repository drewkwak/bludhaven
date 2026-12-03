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
