import bpy
import numpy as np
from mathutils import noise,Vector
Z=np.load('rest.npz');r=Z['r'];M=np.load('mesh0.npz');P,F=M['P'],M['F'];uv=np.load('uv.npy');lab=np.load('lab.npy')
fn=np.cross(P[F[:,2]]-P[F[:,0]],P[F[:,3]]-P[F[:,1]]);PN=np.zeros_like(P);[np.add.at(PN,F[:,k],fn) for k in range(4)];PN/=np.linalg.norm(PN,axis=1)[:,None]
sho,elb,wri=Z['sho'],Z['elb'],Z['wri'];hip,kn,ank,nk=[float(Z[k]) for k in('hip','kn','ank','nk')];cin=Z['cinch'];ta=Z['ta'];arm=Z['arm'];leg=Z['leg']
L=np.linalg.norm(wri-sho);te=((elb-sho)@(wri-sho))/L**2;print('elbow at',te,'arm',L)
G=lambda x,c,w:np.exp(-((x-c)/w)**2)
fb=lambda k,s:np.array([noise.noise(Vector(x*k)+Vector((s,s*2,0))) for x in r])
n1,n2,n3=fb(9,3),fb(5,11),fb(13,20);z=r[:,2];y=r[:,1]
al=.030+.0*z;ho=.030+.0*z
al=al+arm*(.085*G(ta,te,.17)+.05*G(ta,.08,.13)+.05*G(ta,.95,.08))+leg*(.080*G(z,kn,.085)+.05*G(z,ank+.10,.06)+.05*G(z,hip-.08,.06))+(~arm&~leg)*(.045*G(z,hip+.16,.05)+.05*G(z,hip+.02,.06)+.03*G(z,nk-.05,.06))
al=al*1.25+.012;near=np.zeros(len(r))
d=[(leg,z,ank+.225,.03),(leg,z,ank+.262,.03),(leg,z,kn+.17,.035),(arm,ta,.36,.07),(arm,ta,.73,.07),(~arm&~leg,z,hip+.105,.04)]
for m,q,c,w in d:near=np.maximum(near,m*G(q,c,w))
ho=ho*1.3+.095*near;al=al*(1-.55*near)
mod=np.clip(1+1.15*n1+.7*n3,.15,2.1);al*=mod;ho*=np.clip(1-1.1*n1+.8*n2,.15,2.1)
leash=.0085*np.clip(1+.8*n2,.4,1.6)*(1-.72*near);shin=leg*np.clip((ank+.215-z)/.03,0,1);leash=leash*(1-.8*shin);P=P+PN*(.0045*shin)[:,None];edge=(z<ank+.06)|(z>nk+.012)|(arm&(ta>.965));pin=np.clip(np.maximum(edge*1.,(cin>.25)*1.+cin*.6),0,1)
# the zip and chest fittings sit on flat cloth
import bpy
bpy.ops.wm.open_mainfile(filepath='../work/astro_rigged.blend');from scipy.spatial import cKDTree
for nme,rad in(('Rubber',.016),('PortRed',.02),('PortBlue',.02)):
    o=bpy.data.objects[nme];q=np.array([v.co for v in o.data.vertices]);dd=cKDTree(q).query(P)[0];pin=np.maximum(pin,np.clip(1.6-dd/rad,0,1))
# the trouser leg always hangs outside the boot shaft
from mathutils.bvhtree import BVHTree
push=np.zeros(len(P))
for nme in('Boots','Rubber','Soles'):
    o=bpy.data.objects[nme];t=BVHTree.FromPolygons([v.co for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons])
    for i in np.nonzero(leg&(z<ank+.21))[0]:
        h=t.ray_cast(Vector(P[i]),Vector(PN[i]),.04)
        if h[0] is not None:push[i]=max(push[i],h[3]+.004)
ed=np.concatenate([F[:,[k,(k+1)%4]] for k in range(4)])
for _ in range(10):
    s_=np.zeros(len(P));c_=np.zeros(len(P));np.add.at(s_,ed[:,0],push[ed[:,1]]);np.add.at(s_,ed[:,1],push[ed[:,0]]);np.add.at(c_,ed[:,0],1);np.add.at(c_,ed[:,1],1);push=np.maximum(push,s_/c_*.96)
print('pushed',(push>.001).sum(),push.max());P=P+PN*push[:,None]
turn=.75*n2+.45*n3
A=np.stack([al,ho,leash,pin,turn,0*al],1).astype(np.float32)
ad=(wri-sho)/L;ax=np.zeros((len(F),3),np.float32);ax[:]=(0,0,1);sx=np.sign(r[F].mean(1)[:,0]);a=(lab>=2)&(lab<6);ax[a]=ad;ax[a,0]*=sx[a]
with open('in.bin','wb') as f:
    np.array([len(P),len(F)],np.int32).tofile(f)
    for x in(P,r,A,ax):x.astype(np.float32).tofile(f)
    F.astype(np.int32).tofile(f);uv.astype(np.float32).tofile(f)
