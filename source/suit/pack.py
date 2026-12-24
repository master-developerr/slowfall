import numpy as np,cv2,os
O='../site/assets/suit/';os.makedirs(O,exist_ok=True);S=4096
n=np.fromfile('nrm.raw',np.uint8).reshape(S,S,3);t=np.fromfile('tone.raw',np.uint8).reshape(S,S,2);k=np.fromfile('mask.raw',np.uint8).reshape(S,S)
_,lb=cv2.distanceTransformWithLabels(255-k,cv2.DIST_L2,5,labelType=cv2.DIST_LABEL_PIXEL);d=cv2.distanceTransform(255-k,cv2.DIST_L2,3)
idx=np.zeros(lb.max()+1,np.int64);yy=np.nonzero(k.ravel())[0];idx[lb.ravel()[yy]]=yy;src=idx[lb.ravel()]                      # bleed panel edges outwards so no seam ever samples empty space
N=n.reshape(-1,3)[src].reshape(S,S,3);T=t.reshape(-1,2)[src].reshape(S,S,2);far=d>40;N[far]=(128,128,255);T[far]=(255,128)
ao=np.load('ao.npy').astype(np.float32);ao=cv2.bilateralFilter(ao,7,.12,3);ao=np.clip(ao,0,1)
def nd(a,s):  # shrink a normal map and keep it a unit vector
    b=cv2.resize(a,(s,s),interpolation=cv2.INTER_AREA).astype(np.float32)/127.5-1;b/=np.linalg.norm(b,axis=2,keepdims=True)+1e-6;return np.clip((b*.5+.5)*255+.5,0,255).astype(np.uint8)
def w(f,a,q):cv2.imwrite(O+f,a[...,::-1],[cv2.IMWRITE_JPEG_QUALITY,q,cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444]);print(f,a.shape,os.path.getsize(O+f))
w('normal-4k.jpg',N,91);w('normal-2k.jpg',nd(N,2048),90);w('normal-1k.jpg',nd(N,1024),90)
t2=cv2.resize(T,(2048,2048),interpolation=cv2.INTER_AREA);aa=(ao*255).astype(np.uint8);m=np.dstack([aa,t2[...,1],t2[...,0]]);T4=np.dstack([cv2.resize(aa,(S,S),interpolation=cv2.INTER_CUBIC),T[...,1],T[...,0]])
w('surface-4k.jpg',T4,86);w('surface-2k.jpg',m,88);w('surface-1k.jpg',cv2.resize(m,(1024,1024),interpolation=cv2.INTER_AREA),88)
# ripstop weave: 48 threads a side, a heavier pair every eighth. Repeats exactly; fades to nothing at a distance by itself
s=1024;y,x=np.mgrid[0:s,0:s].astype(np.float32)/s;K=48;u,v=x*K,y*K;iu,iv=np.floor(u).astype(int),np.floor(v).astype(int);fu,fv=u-iu-.5,v-iv-.5
rg=np.random.default_rng(3);wu,wv=1+.10*rg.normal(size=K),1+.10*rg.normal(size=K)
wu[::8]*=1.5;wv[::8]*=1.5;wu[1::8]*=1.35;wv[1::8]*=1.35
over=((iu+iv)&1).astype(np.float32);A=np.sqrt(np.clip(1-(fu*1.9)**2,0,1))*wu[iu%K]*(.62+.38*np.cos(np.pi*fv)*(2*over-1));B=np.sqrt(np.clip(1-(fv*1.9)**2,0,1))*wv[iv%K]*(.62-.38*np.cos(np.pi*fu)*(2*over-1));h=np.maximum(A,B)
h=cv2.GaussianBlur(np.tile(h,(3,3)),(0,0),1.6)[s:2*s,s:2*s];gx=(np.roll(h,-1,1)-np.roll(h,1,1))*3.2;gy=(np.roll(h,-1,0)-np.roll(h,1,0))*3.2;l=np.sqrt(1+gx*gx+gy*gy)
h=(h-h.min())/(h.max()-h.min());w('weave.jpg',np.clip(np.dstack([-gx/l*.5+.5,-gy/l*.5+.5,1/l*.5+.5])*255+.5,0,255).astype(np.uint8),86)
