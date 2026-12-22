/** A two-page contract, so seeded documents have something to show. */
export function samplePdf(title: string): ArrayBuffer {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, "-");
  const para =
    "This Agreement is entered into by and between the parties identified below. Each party agrees to the terms and conditions set forth in this document, including confidentiality, payment, and termination provisions. The parties acknowledge that they have read and understood this Agreement.";
  const wrap = (t: string, n = 92) => t.match(new RegExp(`.{1,${n}}(\\s|$)`, "g"))!.map((l) => l.trim());
  const pageContent = (n: number) => {
    const lines: string[] = ["BT", "/F2 20 Tf", "72 712 Td", `(${esc(title)}) Tj`, "/F1 9 Tf", "0 -20 Td", `(Page ${n} of 2) Tj`, "/F1 10.5 Tf"];
    const sections = n === 1 ? ["1. Purpose", "2. Definitions", "3. Obligations", "4. Term"] : ["5. Termination", "6. Governing Law"];
    for (const sec of sections) {
      lines.push("/F2 12 Tf", "0 -30 Td", `(${sec}) Tj`, "/F1 10.5 Tf");
      for (const l of wrap(para)) lines.push("0 -15 Td", `(${esc(l)}) Tj`);
    }
    if (n === 2) lines.push("/F2 12 Tf", "0 -44 Td", "(Signatures) Tj");
    lines.push("ET");
    if (n === 2) lines.push("0.75 G", "72 266 m 252 266 l S", "329 266 m 509 266 l S");
    return lines.join("\n");
  };
  const objs: string[] = [];
  objs[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objs[2] = "<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>";
  objs[3] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R /F2 8 0 R >> >> /Contents 5 0 R >>";
  objs[4] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 7 0 R /F2 8 0 R >> >> /Contents 6 0 R >>";
  const c1 = pageContent(1);
  const c2 = pageContent(2);
  objs[5] = `<< /Length ${c1.length} >>\nstream\n${c1}\nendstream`;
  objs[6] = `<< /Length ${c2.length} >>\nstream\n${c2}\nendstream`;
  objs[7] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objs[8] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 1; i < objs.length; i++) {
    offsets[i] = out.length;
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xref = out.length;
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out).buffer as ArrayBuffer;
}
