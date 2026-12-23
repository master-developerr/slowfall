# ray-traced layers -> web textures (4:4:4 JPEG) + a depth mesh that carries them
import numpy as np,cv2,sys,json,struct,os
from rd import load
view=sys.argv[1];GAP=5.0;FL=0.0
fov,z={'desk':(38,7.3),'port':(48,8.6),'test':(38,7.3)}[view]
A='/home/claude/slowfall/site/assets/rock/';os.makedirs(A,exist_ok=True);meta={'fov':fov,'z':z,'y':.05}
def fill(img,a):           # push colour outwards past the silhouette so edges never pick up black
    h,w=a.shape;m=(a>.98).astype(np.float32);lv=[(img*m[...,None],m)]
    while min(lv[-1][1].shape)>8:
        c,k=lv[-1];s=(c.shape[1]//2,c.shape[0]//2);lv.append((cv2.resize(c,s,interpolation=cv2.INTER_AREA),cv2.resize(k,s,interpolation=cv2.INTER_AREA)))
    c,k=lv[-1];o=c/np.maximum(k,1e-4)[...,None]
    for c,k in lv[-2::-1]:
        u=cv2.resize(o,(c.shape[1],c.shape[0]),interpolation=cv2.INTER_LINEAR);t=np.clip(k,0,1)[...,None];o=np.where(t>0,c/np.maximum(k,1e-4)[...,None],0)*t+u*(1-t)
    return o
al={}
for rock in('floor','ceil'):
    P={}
    for k in('beam','rim','amb','fill','pl','pr'):
        c=load(f'ren/{view}_{rock}_{k}.exr');x=c['ViewLayer.Combined'];a=x[...,3]
        P[k]=(x[...,:3]@np.array([.30,.55,.15],np.float32))/np.maximum(a,1e-3)*(a>0)
        if k=='beam':pos=np.stack([c['ViewLayer.Position.'+q] for q in 'XYZ'],-1);alpha=a
    al[rock]=alpha;H,W=alpha.shape;sc={}
    for n,ks in(('a',('beam','rim','amb')),('b',('fill','pl','pr'))):
        im=np.stack([P[k] for k in ks],-1).astype(np.float32);s=[float(np.percentile(im[...,i][alpha>.9],99.7)) for i in range(3)];sc[n]=s
        im=np.clip(fill(im,alpha)/np.array(s,np.float32),0,1)**.5
        e=(im*255+.5).astype(np.uint8)[...,::-1];J=[cv2.IMWRITE_JPEG_QUALITY,88,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444,cv2.IMWRITE_JPEG_PROGRESSIVE,0]
        cv2.imwrite(f'{A}{view}-{rock}-{n}.jpg',e,J)
        if view=='desk':cv2.imwrite(f'{A}{view}-{rock}-{n}-lo.jpg',cv2.resize(e,(W//2,H//2),interpolation=cv2.INTER_AREA),[1,84]+J[2:])
    meta[rock]=sc
    # ---- depth mesh
    cell=8 if view=='desk' else 9 if view=='port' else 3;gw,gh=W//cell,H//cell;D=-(pos[...,1])            # blender -y = three z
    dist=(z-D);dist[alpha<.5]=np.nan                                     # distance along the view axis
    # nearest valid sample in each cell corner neighbourhood keeps ridges full
    ys=np.clip(np.arange(gh+1)*cell,0,H-1);xs=np.clip(np.arange(gw+1)*cell,0,W-1)
    d=np.full((gh+1,gw+1),np.nan,np.float32)
    for dy in(-2,0,2):
        for dx in(-2,0,2):
            q=dist[np.clip(ys+dy,0,H-1)][:,np.clip(xs+dx,0,W-1)];d=np.fmin(d,q)
    valid=~np.isnan(d);ring=valid.copy()
    for it in range(5):                                                  # grow past the silhouette
        k=np.where(np.isnan(d),0,d).astype(np.float32);w=(~np.isnan(d)).astype(np.float32);ks=cv2.blur(k,(3,3));ws=cv2.blur(w,(3,3));n=np.isnan(d)&(ws>0);d[n]=(ks/np.maximum(ws,1e-6))[n]
    # far ridges and silhouettes move as smooth sheets: average their disparity so no tooth can form along an edge
    o=~np.isnan(d);disp=np.where(o,1/np.where(o,d,1),0).astype(np.float32);sg=max(2.,gw/130);nb=cv2.GaussianBlur(disp,(0,0),sg)/np.maximum(cv2.GaussianBlur(o.astype(np.float32),(0,0),sg),1e-4)
    edge=cv2.GaussianBlur(cv2.dilate((~valid).astype(np.float32),np.ones((5,5))),(0,0),1.6);far=np.clip((d-8)/7,0,1);w=np.clip(np.maximum(edge*1.4,np.nan_to_num(far)),0,1);d=np.where(o,1/np.maximum(disp*(1-w)+nb*w,1e-3),np.nan).astype(np.float32)
    ex=int(gw*.22);ey=int(gh*.16);d=np.pad(d,((ey,ey),(ex,ex)),mode='reflect')
    v,u=np.mgrid[-ey:gh+1+ey,-ex:gw+1+ex];ty=np.tan(np.radians(fov/2));tx=ty*W/H
    nx=(u/gw)*2-1;ny=1-(v/gh)*2;X=nx*tx*d;Y=ny*ty*d+.05-(GAP if rock=='ceil' else FL);Z=z-d
    ok=~np.isnan(d);idx=-np.ones(d.shape,int);idx[ok]=np.arange(ok.sum());V=np.stack([X[ok],Y[ok],Z[ok]],1).astype(np.float32)
    a_,b_,c_,e_=idx[:-1,:-1],idx[:-1,1:],idx[1:,:-1],idx[1:,1:];g=(a_>=0)&(b_>=0)&(c_>=0)&(e_>=0)
    s=np.abs(d[:-1,:-1]-d[1:,1:])<np.abs(d[:-1,1:]-d[1:,:-1]);s=s[g];a_,b_,c_,e_=a_[g],b_[g],c_[g],e_[g]
    t1=np.where(s[:,None],np.stack([a_,c_,e_],1),np.stack([a_,c_,b_],1));t2=np.where(s[:,None],np.stack([a_,e_,b_],1),np.stack([b_,c_,e_],1));I=np.concatenate([t1,t2]).astype(np.uint32)
    B=V.tobytes()+I.tobytes();js={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':rock}],'meshes':[{'primitives':[{'attributes':{'POSITION':0},'indices':1}]}],
     'accessors':[{'bufferView':0,'componentType':5126,'count':len(V),'type':'VEC3','min':V.min(0).tolist(),'max':V.max(0).tolist()},{'bufferView':1,'componentType':5125,'count':I.size,'type':'SCALAR'}],
     'bufferViews':[{'buffer':0,'byteOffset':0,'byteLength':V.nbytes,'target':34962},{'buffer':0,'byteOffset':V.nbytes,'byteLength':I.nbytes,'target':34963}],'buffers':[{'byteLength':len(B)}]}
    J_=json.dumps(js).encode();J_+=b' '*(-len(J_)%4);open(f'ren/{view}-{rock}.glb','wb').write(struct.pack('<4sII',b'glTF',2,28+len(J_)+len(B))+struct.pack('<I4s',len(J_),b'JSON')+J_+struct.pack('<I4s',len(B),b'BIN\0')+B);print(view,rock,len(V),'verts',len(I),'tris',sc)
H,W=al['floor'].shape;M=np.zeros((H,W,3),np.uint8);M[...,2]=np.clip(al['floor']*255,0,255);M[...,1]=np.clip(al['ceil']*255,0,255);M=cv2.resize(M,(W//2,H//2),interpolation=cv2.INTER_AREA) if view=='port' else M
cv2.imwrite(f'{A}{view}-mask.webp',M,[cv2.IMWRITE_WEBP_QUALITY,101])
json.dump(meta,open(f'{A}{view}.json','w'))
