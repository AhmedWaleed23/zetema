// Writes authored sample PDFs for checking PDF intake by hand. No third-party PDF writer:
// the files are assembled object by object. Usage: node tests/e2e/make-sample-pdfs.mjs <out-dir> [scan.jpg]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const out = process.argv[2] ?? "generated-artifacts/sample-pdfs";
mkdirSync(out, { recursive: true });

function build(pages, image) {
  const objects = [];
  const add = body => { objects.push(body); return objects.length; };
  const catalog = add(""), tree = add("");
  const font = add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>");
  const picture = image ? add({ dict: `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>`, stream: image.bytes }) : null;
  const kids = pages.map(lines => {
    const text = lines === "IMAGE" ? "q 468 0 0 300 72 420 cm /Im0 Do Q"
      : `BT /F1 12 Tf 14 TL 72 720 Td ${lines.map(l => `(${l.replace(/[\\()]/g, "\\$&")}) Tj T*`).join(" ")} ET`;
    const content = add({ dict: `<< /Length ${text.length} >>`, stream: Buffer.from(text, "latin1") });
    return add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 612 792] /Contents ${content} 0 R /Resources << /Font << /F1 ${font} 0 R >>${picture ? ` /XObject << /Im0 ${picture} 0 R >>` : ""} >> >>`);
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objects[tree - 1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] >>`;
  const chunks = [Buffer.from("%PDF-1.4\n", "latin1")], offsets = [];
  let size = chunks[0].length;
  const push = buffer => { chunks.push(buffer); size += buffer.length; };
  objects.forEach((body, i) => {
    offsets.push(size);
    push(Buffer.from(`${i + 1} 0 obj\n`, "latin1"));
    if (typeof body === "string") push(Buffer.from(`${body}\n`, "latin1"));
    else { push(Buffer.from(`${body.dict}\nstream\n`, "latin1")); push(body.stream); push(Buffer.from("\nendstream\n", "latin1")); }
    push(Buffer.from("endobj\n", "latin1"));
  });
  const xref = size;
  push(Buffer.from(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`, "latin1"));
  return Buffer.concat(chunks);
}

const worksheet = [
  ["Loops worksheet", "", "Answer on your own paper. Show your working."],
  ["1. Fix the function so it counts values at most the limit.", "", "def count_small(values, limit):", "    count = 0", "    for v in values:", "        if v <= limit and v != 0:", "            count += 1", "    return count", "",
    "2. Write a function that returns the greatest number in a", "nonempty list of integers. Read the values once.", "", "Worked answer to 2 (do not copy): start from the first value."],
];
writeFileSync(path.join(out, "worksheet-text.pdf"), build(worksheet));
// A shareable two-question handout for trying the workspace without personal course files.
const assignment = [[
  "Problem set 4: searching and merging", "",
  "1. values is a list of integers sorted in nondecreasing order.",
  "Write pair_with_sum(values, total) that returns the zero-based",
  "positions (i, j), with i < j, of two entries that add up to",
  "total. You may not use the same position twice, but two",
  "different positions may hold equal values. If several pairs",
  "exist, return the one with the smallest i, and among those the",
  "one with the largest j. Return (-1, -1) if there is no pair.",
  "Your function must run in O(n) time.",
  "Example: pair_with_sum([1, 2, 4, 7], 6) returns (1, 2).", "",
  "2. Write merge3(a, b, c) that takes three lists of integers,",
  "each already sorted in nondecreasing order, and returns one",
  "nondecreasing list containing every entry of all three. Any of",
  "the lists may be empty and they may have different lengths.",
  "Do not call sort or sorted. Your function must run in O(n)",
  "time, where n is the total number of entries.",
  "Example: merge3([1, 4], [2], [0, 3, 5]) returns",
  "[0, 1, 2, 3, 4, 5].",
]];
writeFileSync(path.join(out, "sample-assignment.pdf"), build(assignment));
writeFileSync(path.join(out, "too-many-pages.pdf"), build(Array.from({ length: 31 }, (_, i) => [`Page ${i + 1}`])));
writeFileSync(path.join(out, "damaged.pdf"), Buffer.from("%PDF-1.4\nthis is not a readable document\n"));
if (process.argv[3]) {
  const bytes = readFileSync(process.argv[3]);
  // JPEG size from the SOF0/SOF2 marker.
  let at = 2, width = 0, height = 0;
  while (at < bytes.length) { const marker = bytes[at + 1], length = bytes.readUInt16BE(at + 2); if (marker === 0xc0 || marker === 0xc2) { height = bytes.readUInt16BE(at + 5); width = bytes.readUInt16BE(at + 7); break; } at += 2 + length; }
  writeFileSync(path.join(out, "worksheet-scan.pdf"), build([["Scanned handout, page 1 of 2"], "IMAGE"], { bytes, width, height }));
}
console.info(`Sample PDFs written to ${out}`);
