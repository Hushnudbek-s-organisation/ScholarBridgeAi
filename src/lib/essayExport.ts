// A small uncompressed Office Open XML package. The text never leaves this tab.
const encoder = new TextEncoder();
function words(...fields: number[]) {
  const view = new DataView(new ArrayBuffer(fields.length * 2));
  fields.forEach((v, i) => view.setUint16(i * 2, v, true));
  return new Uint8Array(view.buffer);
}
function u32(n:number) { return [n & 65535,n >>> 16]; }
function checksum(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit=0; bit<8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return ~crc;
}

export function essayDocx(text:string) {
  const paragraphs = text.replace(/\r\n?/g,"\n").split("\n").map(line =>
    '<w:p><w:r><w:t xml:space="preserve">' + line.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;") + '</w:t></w:r></w:p>').join("");
  const entries = [
    ["[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ["_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+paragraphs+'</w:body></w:document>'],
  ];
  let offset=0, length=0;
  const parts:BlobPart[]=[], directory:BlobPart[]=[];
  for (const [path, xml] of entries) {
    const name=encoder.encode(path), content=encoder.encode(xml);
    const record=[20,0,0,0,33,...u32(checksum(content)),...u32(content.length),...u32(content.length),name.length,0];
    const local=words(0x4b50,0x0403,...record);
    const central=words(0x4b50,0x0201,20,...record,0,0,0,0,0,...u32(offset));
    directory.push(central,name);
    length+=central.length+name.length;
    parts.push(local,name,content);
    offset+=local.length+name.length+content.length;
  }
  return new Blob([...parts,...directory,words(0x4b50,0x0605,0,0,entries.length,entries.length,...u32(length),...u32(offset),0)],
    {type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
}

export function saveDocument(text:string) {
  const a=document.createElement("a");
  a.href=URL.createObjectURL(essayDocx(text)); a.download="ScholarBridge.docx";
  a.click();
  window.setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

export function printEssay(text:string) {
  const frame=document.createElement("iframe");
  frame.hidden=true;
  frame.title="PDF";
  document.body.appendChild(frame);
  const view=frame.contentWindow;
  if(!view) {frame.remove();return;}
  const article=view.document.createElement("article");
  article.style.whiteSpace="pre-wrap";
  article.style.overflowWrap="anywhere";
  article.style.lineHeight="1.6";
  article.textContent=text;
  view.document.body.appendChild(article);
  view.document.title="ScholarBridge";
  view.addEventListener("afterprint",()=>frame.remove(),{once:true});
  window.setTimeout(()=>frame.remove(),120000);
  view.focus(); view.print();
}
