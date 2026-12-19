export const typed={i2:Int16Array,u2:Uint16Array,i4:Int32Array,u4:Uint32Array,u1:Uint8Array,f4:Float32Array}

// Browser downloads use ArrayBuffer. The authoring tool can also pass a
// Buffer slice, whose header need not start at offset zero in its backing store.
export function tableInfo(buf,codec){
  if(buf.byteLength<4)throw Error('Truncated archive header')
  const view=new DataView(buf.buffer??buf,buf.byteOffset,buf.byteLength)
  const n=view.getUint32(0,true)
  const base=Math.ceil((n+4)/4)*4
  if(base>buf.byteLength)throw Error('Truncated archive header')
  const {meta,tables}=JSON.parse(new TextDecoder().decode(new Uint8Array(view.buffer,view.byteOffset+4,n)))
  if(!tables||typeof tables!=='object'||Array.isArray(tables))throw Error('Missing archive tables')
  for(const [key,t] of Object.entries(tables)){
    const width=t&&typeof t.dtype==='string'&&Object.hasOwn(typed,t.dtype)&&typed[t.dtype].BYTES_PER_ELEMENT
    if(!width||['key','meta','tables','__proto__'].includes(key)||
       !Number.isSafeInteger(t.offset)||t.offset<0||t.offset%width||!Number.isSafeInteger(t.length)||t.length<0||
       (t.stride!==undefined&&(!Number.isSafeInteger(t.stride)||t.stride<=0||t.length%t.stride!==0)))
      throw Error('Invalid table: '+key)
    // Renderers use the recorded dimensions for row indexing. Verify the
    // whole shape, even when a shorter view would still fit in the packet.
    if(t.shape!==undefined){
      if(!Array.isArray(t.shape)||t.shape.some(n=>!Number.isSafeInteger(n)||n<0)||
         t.shape.reduce((size,n)=>size*n,1)!==t.length||
         (t.stride!==undefined&&(!t.shape.length||t.stride!==t.shape.slice(1).reduce((size,n)=>size*n,1))))
        throw Error('Invalid table: '+key)
    }
    // Packed light fields have one occupancy bit per sample, then the nonzero values.
    const size=codec==='mask'&&key==='blocked'?Math.ceil(t.length/8):t.length*width
    if(base+t.offset+size>buf.byteLength)throw Error('Invalid table: '+key)
  }
  return {base,meta,tables}
}
// Undo the optional per-archive transform after gzip decompression.
export function decodePacket(buf,codec){
  if(codec==='studio')return decodeStudio(buf)
  if(codec!=='mask'&&codec!=='shell'&&codec!=='audio')throw Error('Unknown archive codec')
  const {base,tables}=tableInfo(buf,codec)
  if(codec==='mask'){
    if(tables.blocked?.dtype!=='u1')throw Error('Corrupt light field')
    const {offset,length}=tables.blocked
    const pos=base+offset,bytes=new Uint8Array(buf)
    let cursor=pos+Math.ceil(length/8)
    const out=new Uint8Array(pos+length)
    out.set(bytes.subarray(0,pos))
    for(let j=0;j<length;j++){
      if(bytes[pos+(j>>3)]&(1<<(j&7)))out[pos+j]=bytes[cursor++]
    }
    if(cursor!==bytes.length)throw Error('Corrupt light field')
    return out.buffer
  }
  const mesh=codec==='shell'
  if(mesh&&(tables.shell?.dtype!=='i2'||!tables.shell.stride||tables.shell.stride%4))throw Error('Invalid shell dimensions')
  const start=mesh?base+tables.shell.offset:base
  const n=(buf.byteLength-start)/2
  if(!Number.isInteger(n)||(mesh&&tables.shell.length!==n))throw Error('Invalid packet size')
  const p=new Uint8Array(buf,start)
  const out=new Int16Array(n)
  if(mesh){
    const stride=tables.shell.stride
    for(let j=0;j<n;j++){
      const i=(j%4)*(n/4)+(j>>2)
      const z=p[i]+256*p[n+i]
      out[j]=((z>>>1)^-(z&1))+(j%stride>=4?out[j-4]:0)
    }
    for(let j=stride;j<n;j++)out[j]+=out[j-stride]
  }else{
    let a=0,b=0
    for(let j=0;j<n;j++){
      const z=p[j]+256*p[n+j]
      out[j]=((z>>>1)^-(z&1))+2*a-b
      b=a;a=out[j]
    }
  }
  new Int16Array(buf,start).set(out)
  return buf
}

// Keep the browser path binary. Only the authoring tools need a JSON file
// with base64 strings for the original bit-for-bit round trip.
export function studioFiles(arrayBuffer){
  const src=new Uint8Array(arrayBuffer)
  const headerAt=4+new DataView(src.buffer).getUint32(0,true)
  const [w,h,length,images]=JSON.parse(new TextDecoder().decode(src.subarray(4,headerAt)))
  const n=w*h,offset=headerAt+length
  if(!Number.isInteger(w)||!Number.isInteger(h)||!Number.isInteger(length)||
     w<8||w>32767||h<1||length<1||offset+4*n>src.length)throw Error('Invalid studio')
  const planes=src.slice(offset,offset+4*n)
  for(let i=1;i<planes.length;i++)planes[i]+=planes[i-1]
  for(let i=0;i<n;i++){
    planes[i]+=planes[n+i]
    planes[2*n+i]+=planes[n+i]
  }
  // Re-emit Radiance scanlines, including a marker on EVERY row. A raw
  // first pixel with R=G=2 is otherwise ambiguous to some RGBE readers.
  const hdr=new Uint8Array(length+4*h+8*n)
  hdr.set(src.subarray(headerAt,offset))
  let put=length
  for(let y=0;y<h;y++){
    hdr[put++]=2;hdr[put++]=2;hdr[put++]=w>>8;hdr[put++]=w
    for(let c=0;c<4;c++){
      let i=c*n+y*w
      const end=i+w
      while(i<end){
        let j=i,run=0,last=0
        while(j<end){
          last=run
          run=1
          while(run<127&&j+run<end&&planes[j+run]===planes[j])run++
          if(run>=4)break
          j+=run
        }
        if(j===end)last=run
        if(last>1&&j-i===last){
          hdr[put++]=128+last;hdr[put++]=planes[i]
          i=j
        }
        while(i<j){
          const count=Math.min(128,j-i)
          hdr[put++]=count
          hdr.set(planes.subarray(i,i+count),put)
          put+=count;i+=count
        }
        if(j<end){
          hdr[put++]=128+run;hdr[put++]=planes[j]
          i+=run
        }
      }
    }
  }
  const assets={shop:hdr.slice(0,put)}
  let pos=offset+4*n
  for(const [key,size] of images){
    if(typeof key!=='string'||key==='__proto__'||Object.hasOwn(assets,key)||
       !Number.isInteger(size)||size<1||pos+size>src.length)throw Error('Invalid studio image')
    assets[key]=src.subarray(pos,pos+size)
    pos+=size
  }
  if(pos!==src.length)throw Error('Invalid studio size')
  return assets
}

export function decodeStudio(arrayBuffer){
  function base64(bytes){
    if(bytes.toBase64)return bytes.toBase64()
    const parts=[]
    for(let i=0;i<bytes.length;i+=24576)
      parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
    return parts.join('')
  }
  const assets=studioFiles(arrayBuffer)
  for(const key of Object.keys(assets))assets[key]=base64(assets[key])
  return new TextEncoder().encode(JSON.stringify(assets)).buffer
}
