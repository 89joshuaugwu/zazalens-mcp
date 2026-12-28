// Bounded TIFF parsing. Never follow arbitrary next-IFD chains or decode thumbnails.
// Coordinates stay out of reports. GPS presence is enough to flag a location risk.
export function readExif(data) {
  const offset = [69,120,105,102,0,0].every((v,i)=>data[i]===v) ? 6 : 0;
  if (data.length-offset < 8) return [];
  const view = new DataView(data.buffer,data.byteOffset+offset,data.length-offset);
  const order = view.getUint16(0);
  if (order!==0x4949 && order!==0x4d4d) return [];
  const le = order===0x4949;
  const short = i=>view.getUint16(i,le), long = i=>view.getUint32(i,le);
  if (short(2)!==42) return [];
  const fields = [];
  const tags = new Map([
    [270,'Description'],[271,'Make'],[272,'Model'],[305,'Software'],[306,'Date'],
    [315,'Artist'],[33432,'Copyright'],[36867,'Date taken'],[36868,'Digitized'],
    [36881,'Time zone'],[42036,'Lens model'],[42035,'Lens make']
  ]);
  const read = (start,kind) => {
    if (start<8 || start+2>view.byteLength) return;
    const count=Math.min(512,short(start));
    const coordinates = new Set();
    for (let j=0;j<count;j++) {
      const p=start+2+12*j;
      if (p+12>view.byteLength) break;
      const tag=short(p), type=short(p+2), n=long(p+4);
      if (kind==='gps') {
        if ((tag===2||tag===4) && type===5 && n===3 && long(p+8)+24<=view.byteLength) coordinates.add(tag);
        continue;
      }
      if (kind==='main' && type===4 && n===1 && (tag===34665||tag===34853)) {
        if(tag===34853) fields.push('GPS metadata present. It may reveal where the image was taken.');
        read(long(p+8),tag===34853?'gps':'camera');
        continue;
      }
      if (tag===42033||tag===42037) fields.push('Device or lens serial number present (value hidden).');
      if (type===3 && n===1 && (tag===274||tag===34855)) fields.push((tag===274?'Orientation':'ISO')+' = '+short(p+8));
      if (type!==2 || !tags.has(tag) || !n) continue;
      const pos=n<=4?p+8:long(p+8);
      if(pos+n>view.byteLength) continue;
      const bytes=data.subarray(offset+pos,offset+pos+Math.min(n,256));
      const value=new TextDecoder().decode(bytes).split('\0')[0].trim();
      if(value) fields.push(tags.get(tag)+' = '+value);
    }
    if(coordinates.size===2) fields.push('Latitude and longitude fields found (values hidden).');
  };
  read(long(4),'main');
  return fields;
}
