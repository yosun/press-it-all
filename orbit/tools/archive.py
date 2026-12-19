"""A small scene-specific, loss-bounded stream for local playback.
Data-only scripts also load from a file URL without CORS, a server or a plugin.
"""
from pathlib import Path
import base64,gzip,json,sys,os,re
import numpy as np
ROOT=Path(__file__).resolve().parents[2]
BAKE=ROOT/'proof/orbit'
TRAY=os.getenv('PRESS_TRAY')
if TRAY and not TRAY.isalnum():raise ValueError('Invalid PRESS_TRAY')
PUBLIC=BAKE/'testing'/TRAY if TRAY else BAKE/'build'
MIX=PUBLIC/'mix' if TRAY else BAKE/'mix'
JOBS=PUBLIC/'jobs' if TRAY else BAKE
def job_path(subject,seed):
    local=JOBS/subject/str(seed)
    if TRAY and local.exists():return local
    # Rebuilding a mix must pick up the *same* motion clock, contacts and
    # force trace as the take in the shipping folder, including recordings
    # made in an isolated tray. A fresh in-place bake supersedes the tag.
    regular=BAKE/subject/str(seed)
    tag=BAKE/'selected'/(subject+'-'+str(seed)+'.txt')
    path=regular/'track.json'
    if tag.is_file() and (not path.exists() or tag.stat().st_mtime_ns>=path.stat().st_mtime_ns):
        name=tag.read_text().strip()
        if not name.isalnum():raise ValueError('Invalid working set')
        folder=BAKE/'testing'/name/'jobs'/subject/str(seed)
        if not (folder/'track.json').is_file():raise FileNotFoundError(folder/'track.json')
        return folder
    return regular
DATA=PUBLIC/'takes'
DATA.mkdir(parents=True,exist_ok=True)
(BAKE/'bin').mkdir(parents=True,exist_ok=True)
class Archive:
    def __init__(self,key,meta):
        if not isinstance(key,str) or not re.fullmatch('[a-z0-9-]+',key):
            raise ValueError('Invalid archive key')
        self.key=key
        self.meta=meta
        self.tables={}
        self.chunks=[]
        self.offset=0
    def push(self,name,a,delta=False,precision=None):
        if not isinstance(name,str) or not name or name in ('key','meta','tables','__proto__'):
            raise ValueError('Invalid table name')
        if name in self.tables:raise ValueError('Duplicate table: '+name)
        a=np.asarray(a)
        if a.dtype.kind not in 'uif' or not np.isfinite(a).all():raise ValueError('Invalid data: '+name)
        shape=a.shape
        meta={'shape':shape,'offset':self.offset}
        if precision is not None:
            # Retain exactly the same rest grid in every frame. Quantization
            # noise does not accumulate when the differences are integrated.
            unit=np.asarray(precision,dtype='d')
            if (unit.ndim>1 or not unit.size or not np.isfinite(unit).all() or
                np.any(unit<=0) or np.broadcast_shapes(shape,unit.shape)!=shape):
                raise ValueError('Invalid precision: '+name)
            v=np.rint(a/unit)
            under=float(np.min(v,initial=0));over=float(np.max(v,initial=0))
            if under< -32768 or over>32767:raise OverflowError((name,under,over))
            a=v.astype('<i2')
            meta['scale']=unit.tolist()
        if delta:
            if a.dtype.kind not in 'ui' or not a.ndim or 0 in a.shape[1:]:
                raise ValueError('Invalid delta table: '+name)
            a=np.diff(a,axis=0,prepend=np.zeros_like(a[:1]))
            meta['stride']=int(np.prod(a.shape[1:]))
        kind=a.dtype.str[1:]
        if kind not in ('u1','u2','i2','u4','i4','f4'):raise ValueError('Unsupported dtype: '+kind)
        meta['dtype']=kind
        # The player reads little-endian bytes, regardless of the source array
        # or the native byte order returned by NumPy's differencing operation.
        data=a.astype('<'+kind,copy=False).tobytes()
        meta['length']=a.size
        self.tables[name]=meta
        self.chunks+=[data,b'\0'*(-len(data)%4)]
        self.offset+=(len(data)+3)&~3
    def save(self):
        header=json.dumps(dict(meta=self.meta,tables=self.tables),ensure_ascii=False,allow_nan=False,separators=(',',':')).encode()
        info=len(header).to_bytes(4,'little')+header+b'\0'*(-len(header)%4)
        raw=info+b''.join(self.chunks)
        packed=gzip.compress(raw,compresslevel=5,mtime=0)
        packet=b'window.PressData("'+self.key.encode()+b'","'+base64.b64encode(packed)+b'");\n'
        dst=DATA/(self.key+'.js')
        tmp=dst.with_suffix('.tmp')
        tmp.write_bytes(packet)
        tmp.replace(dst)
        print(self.key,len(raw),'bytes compressed to',len(packed),'transfer',len(packet))
def track(pack,frames):
    # Times in seconds, platen ordinate in mm, force in N and total work in joules.
    if len(frames)<2:raise ValueError('Clock needs at least two frames')
    data=np.array([[f['t'],f['gap'],f['force'],f['energy']] for f in frames],dtype='<f')
    if (not np.isfinite(data).all() or not all(np.isfinite(f['peak']) for f in frames) or
        data[0,0]!=0 or np.any(np.diff(data[:,0])<=0) or np.any(data[:,1]<=0)):
        raise ValueError('Invalid clock')
    data[:,2]=np.maximum(data[:,2],0.)
    pack.push('clock',data)
    pack.meta['seconds']=round(frames[-1]['t'],7)
    pack.meta['peak']=max(f['peak'] for f in frames)
    pack.meta['energy']=frames[-1]['energy']
