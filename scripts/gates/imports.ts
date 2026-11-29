// The relative chunks a built ES module imports statically: `import{a}from"./x.js"`,
// `import"./x.js"` and `export{a}from"./x.js"`. Dynamic import() is lazy and is not one of them.
const STATIC = /(?:^|[;}\n])\s*(?:import|export)\s*(?:[\w*{}\s,$]+from\s*)?["'](\.\/[^"']+\.js)["']/g;

export const staticImports = (code: string): string[] => [...code.matchAll(STATIC)].map((m) => m[1]!.slice(2));
