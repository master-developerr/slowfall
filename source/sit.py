HI=False
# Builds the floating figure: MakeHuman CC0 base -> pose -> simulated clothes -> rig + clips -> GLB
import bpy, json, math, numpy as np, sys
from mathutils import Vector, Matrix, Quaternion, noise, Euler
D='/home/claude/ext/mh/makehuman/data/'
OUT='/home/claude/slowfall/work/'
np.random.seed(4)
# ---------- load base
V=[];F=[];UV=[];grp=None
for l in open(D+'3dobjs/base.obj'):
    s=l.split()
    if not s: continue
    if s[0]=='v': V.append([float(x) for x in s[1:4]])
    elif s[0]=='vt': UV.append((float(s[1]),float(s[2])))
    elif s[0]=='g': grp=s[1]
    elif s[0]=='f':
        t=[x.split('/') for x in s[1:]]; F.append((grp,[int(x[0])-1 for x in t],[int(x[1])-1 for x in t]))
V=np.array(V)
def tgt(p,w):
    for l in open(D+'targets/'+p+'.target'):
        if l[0]=='#' or not l.strip(): continue
        a=l.split(); V[int(a[0])]+=w*np.array([float(x) for x in a[1:4]])
for r,w in(('african',.45),('caucasian',.25),('asian',.3)): tgt(f'macrodetails/{r}-male-young',w)
tgt('macrodetails/universal-male-young-maxmuscle-averageweight',.72)
tgt('macrodetails/universal-male-young-averagemuscle-averageweight',.28)
V*=.1                               # metres
# Blender is Z up: (x,-z,y)
V=np.stack([V[:,0],-V[:,2],V[:,1]],1)
sk=json.load(open(D+'rigs/default.mhskel')); wj=json.load(open(D+'rigs/default_weights.mhw'))['weights']
J={k:V[v].mean(0) for k,v in sk['joints'].items()}
bones=sk['bones']; nv=len(V)
order=[];
def add(b):
    if b in order: return
    if bones[b]['parent']: add(bones[b]['parent'])
    order.append(b)
for b in bones: add(b)
W=np.zeros((nv,len(order)),np.float32)
for b,l in wj.items():
    if b in order:
        for i,w in l: W[i,order.index(b)]=w
s=W.sum(1); W[s>0]/=s[s>0][:,None]; W[s==0,order.index('spine01')]=1
# ---------- pose: limb segments aim at anatomical directions; the elbow/knee bend is always a pure hinge
R=lambda ax,d: np.array(Matrix.Rotation(math.radians(d),3,ax))
def nz(v): v=np.array(v,float); return v/np.linalg.norm(v)
def swing(a,b):
    q=Vector(a).rotation_difference(Vector(b)); return np.array(q.to_matrix())
dirr=lambda b: nz(J[bones[b]['tail']]-J[bones[b]['head']])
# x = his left(+), y = back(+), z = up.  Neutral body posture: hips and knees part-flexed, arms floating forward and out
# seated on the edge of a rock: hips and knees near a right angle, spine stacked, one arm pointing down to the scroll
NBP={'spine':(2.5,2.5,2,1,0),'yaw':0.,'neck':(3,-3,4),
 'L':dict(ua=(.40,-.26,-.88),fa=(-.16,-.88,-.44),th=(.21,-.97,-.10),sh=(.05,-.14,-.99),ft=10),
 'R':dict(ua=(-.80,-.52,-.30),fa=(-.38,-.62,-.68),th=(-.20,-.97,-.13),sh=(-.03,.20,-.98),ft=16),
 'point':'R'}
FALL=NBP
def globals_(T):
    g={};P={}
    for i,b in enumerate(('spine05','spine04','spine03','spine02','spine01')): P[b]=R('Z',T['yaw'])@R('X',T['spine'][i])
    n=T['neck']
    for b in('neck01','neck02','neck03'):P[b]=R('X',n[0])
    P['head']=R('Y',n[1])@R('Z',n[2]*2)@R('X',n[0])
    for sd in 'LR':
        c=1 if sd=='L' else -1; up=max(0,T[sd]['ua'][2]+.25)          # scapula follows the raised arm
        P['clavicle.'+sd]=R('Y',-c*14*up); P['shoulder01.'+sd]=R('Y',-c*10*up)
        for f in range(1,6):
            for j in range(1,4):
                k=(9+2.4*f)*(.55 if f==1 else 1)*(1 if sd=='L' else 1.2)
                if T.get('point')==sd: k={1:(14,20,24),2:(-10,0,0),3:(74,84,50),4:(80,88,52),5:(82,88,52)}[f][j-1]
                P[f'finger{f}-{j}.{sd}']=('curl',k)
    for b in order:
        p=bones[b]['parent']; gp=g[p] if p else np.eye(3); r=P.get(b)
        sd=b[-1]; t=T.get(sd)
        if b[:-2] in('upperarm01','lowerarm01','upperleg01','lowerleg01') and t:
            tg=nz(t[{'upperarm01':'ua','lowerarm01':'fa','upperleg01':'th','lowerleg01':'sh'}[b[:-2]]])
            root={'upperarm01':('upperarm01','lowerarm01'),'lowerarm01':('lowerarm01','wrist'),'upperleg01':('upperleg01','lowerleg01'),'lowerleg01':('lowerleg01','foot')}[b[:-2]]
            d=nz(J[bones[root[1]+'.'+sd]['head']]-J[bones[root[0]+'.'+sd]['head']])
            g[b]=swing(gp@d,tg)@gp
        elif b[:4]=='foot' and t: g[b]=gp@R('X',t['ft'])
        elif isinstance(r,tuple):
            # curl about the knuckle line, toward the palm
            c=1 if sd=='L' else -1; kn=nz(J[bones['finger2-1.'+sd]['head']]-J[bones['finger5-1.'+sd]['head']]); g[b]=gp@np.array(Matrix.Rotation(math.radians(-c*r[1]),3,Vector(kn)))
        else: g[b]=gp@(r if r is not None else np.eye(3))
    return g
GN=globals_(NBP);GF=globals_(FALL)
G={}
for b in order:
    p=bones[b]['parent']; h=J[bones[b]['head']]; M=np.eye(4); M[:3,:3]=GN[b]
    M[:3,3]=((G[p]@np.append(h,1))[:3] if p else h)-GN[b]@h; G[b]=M
A=np.stack([G[b] for b in order])
Vh=np.concatenate([V,np.ones((nv,1))],1)
Vp=np.einsum('vb,bij,vj->vi',W,A,Vh)[:,:3]
head={b:(G[b]@np.append(J[bones[b]['head']],1))[:3] for b in order}
tail={b:(G[b]@np.append(J[bones[b]['tail']],1))[:3] for b in order}
# ---------- reduced skeleton
KEEP=['root','spine04','spine02','spine01','neck01','head','clavicle.L','upperarm01.L','lowerarm01.L','wrist.L','clavicle.R','upperarm01.R','lowerarm01.R','wrist.R',
 'upperleg01.L','lowerleg01.L','foot.L','upperleg01.R','lowerleg01.R','foot.R','finger2-1.L','finger3-1.L','finger4-1.L','finger5-1.L','finger1-1.L','finger2-1.R','finger3-1.R','finger4-1.R','finger5-1.R','finger1-1.R']
def up(b):
    while b not in KEEP: b=bones[b]['parent']
    return b
par={b:(up(bones[b]['parent']) if bones[b]['parent'] else None) for b in KEEP}
WK=np.zeros((nv,len(KEEP)),np.float32)
for i,b in enumerate(order): WK[:,KEEP.index(up(b))]+=W[:,i]
# ---------- meshes
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; col=S.collection
def mesh(name,co,faces,uvs=None,w=None):
    used=sorted({i for f in faces for i in f}); mp={o:n for n,o in enumerate(used)}
    me=bpy.data.meshes.new(name); me.from_pydata([tuple(co[i]) for i in used],[],[[mp[i] for i in f] for f in faces])
    if uvs:
        u=me.uv_layers.new(name='UVMap'); k=0
        for f in uvs:
            for t in f: u.data[k].uv=UV[t]; k+=1
    for p in me.polygons: p.use_smooth=True
    o=bpy.data.objects.new(name,me); col.objects.link(o)
    if w is not None:
        for j,b in enumerate(KEEP):
            g=o.vertex_groups.new(name=b)
            for n,i in enumerate(used):
                if w[i,j]>.002: g.add([n],float(w[i,j]),'REPLACE')
    return o,used

from scipy.spatial import cKDTree, ConvexHull
bf=[(f,u) for g,f,u in F if g=='body']; tf=[(f,u) for g,f,u in F if g=='helper-tights']
bidx=np.array(sorted({i for f,_ in bf for i in f})); kd=cKDTree(V[bidx])
ank=J[bones['foot.L']['head']][2]; hip=J[bones['upperleg01.L']['head']][2]; nk=J[bones['neck01']['head']][2]; kn=J[bones['lowerleg01.L']['head']][2]
sho=J[bones['upperarm01.L']['head']]; elb=J[bones['lowerarm01.L']['head']]; wri=J[bones['wrist.L']['head']]
print('root',head['root'],'hipL',head['upperleg01.L'],'kneeL',head['lowerleg01.L'],'footR',head['foot.R'],'handL',head['wrist.L'],'handR',head['wrist.R'],'idx',tail['finger2-3.R'] if 'finger2-3.R' in tail else '');print('height',V[bidx][:,2].max()-V[bidx][:,2].min())
def sel(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
def apply(o,t,**k):
    m=o.modifiers.new('m',t)
    for a,b in k.items(): setattr(m,a,b)
    sel(o); bpy.ops.object.modifier_apply(modifier='m')
def co(o): a=np.zeros(len(o.data.vertices)*3); o.data.vertices.foreach_get('co',a); return a.reshape(-1,3)
def setco(o,c): o.data.vertices.foreach_set('co',np.asarray(c,float).ravel()); o.data.update()
def nrm(o): a=np.zeros(len(o.data.vertices)*3); o.data.vertices.foreach_get('normal',a); return a.reshape(-1,3)
def restpose(P,k=6):              # carry geometry modelled in the rest pose into the final pose; returns coords, reduced weights
    d,i=kd.query(P,k=k); w=1/(d+1e-3)**2; w/=w.sum(1)[:,None]; i=bidx[i]
    Wf=np.einsum('vk,vkb->vb',w,W[i]); Wr=np.einsum('vk,vkb->vb',w,WK[i]); h=np.concatenate([P,np.ones((len(P),1))],1)
    return np.einsum('vb,bij,vj->vi',Wf,A,h)[:,:3],Wr
def grid(name,rings,uvs=None,closed=True,w=None,bone=None,flip=False):
    R_=np.asarray(rings);n,m=R_.shape[:2];fs=[];us=[]
    for j in range(n-1):
        for i in range(m if closed else m-1):
            a,b=j*m+i,j*m+(i+1)%m; f=[a,b,b+m,a+m]; u=[(i/m,j/(n-1)),((i+1)/m,j/(n-1)),((i+1)/m,(j+1)/(n-1)),(i/m,(j+1)/(n-1))]
            if flip: f.reverse();u.reverse()
            fs.append(f);us+=u
    me=bpy.data.meshes.new(name);me.from_pydata([tuple(x) for x in R_.reshape(-1,3)],[],fs);ul=me.uv_layers.new(name='UVMap');ul.data.foreach_set('uv',np.array(us,float).ravel())
    me.polygons.foreach_set('use_smooth',[True]*len(fs));o=bpy.data.objects.new(name,me);col.objects.link(o)
    if bone: g=o.vertex_groups.new(name=bone);g.add(range(n*m),1,'REPLACE')
    elif w is not None: weights(o,w)
    return o
def weights(o,w):
    for j,b in enumerate(KEEP):
        ii=np.nonzero(w[:,j]>.004)[0]
        if len(ii):
            g=o.vertex_groups.new(name=b)
            for i in ii: g.add([int(i)],float(w[i,j]),'REPLACE')
def frame(z,x=(1,0,0)):
    z=nz(z);x=np.array(x,float);x=nz(x-z*(x@z));return np.stack([x,np.cross(z,x),z],1)
def lathe(name,prof,c,M,bone,n=72,sx=1,sy=1):
    an=np.linspace(0,2*np.pi,n,endpoint=False)
    return grid(name,[[np.array(c)+M@np.array([r*math.cos(a)*sx,r*math.sin(a)*sy,z]) for a in an] for r,z in prof],bone=bone)
def prof(pts,b=.0016):            # small bevel on every corner of a lathe profile so edges catch light
    P=[np.array(p,float) for p in pts];o=[P[0]]
    for a,p,c in zip(P,P[1:],P[2:]):
        for q,t in((a,1),(c,0)):
            l=np.linalg.norm(q-p);k=min(b,l*.4)/max(l,1e-9);o.append(p+(q-p)*k)
    o.append(P[-1]);r=[]
    for x in o:r.append(tuple(x))
    return r
# ---------- collision body
body,_=mesh('Body',Vp,[f for f,u in bf],[u for f,u in bf]); apply(body,'SUBSURF',levels=1)
# ---------- pressure suit
fs=[(f,u) for f,u in tf if all(V[i][2]>ank+.035 and V[i][2]<nk+.035 and abs(V[i][0])<abs(wri[0])+.004 for i in f)]
suit,_=mesh('Suit',Vp,[f for f,u in fs],[u for f,u in fs],WK); rest,_=mesh('Rest',V,[f for f,u in fs])
for o in(suit,rest): apply(o,'SUBSURF',levels=3 if HI else 2)
r=co(rest); n=nrm(suit); c0=co(suit); print('suit verts',len(r))
al=np.abs(r[:,0]); arm=(al>sho[0]+.02)&(r[:,2]>hip+.02)&((r[:,2]<sho[2]+.09))
adir=nz(wri-sho); ta=((np.abs(r)*[1,0,0]+r*[0,1,1])-sho)@adir/np.linalg.norm(wri-sho)      # 0 shoulder .. 1 wrist
leg=(r[:,2]<hip-.06)
# straps cinch the fabric; everything between them is free to billow and wrinkle
bands=[('leg',ank+.225,.011),('leg',ank+.262,.011),('leg',kn+.17,.013),('arm',.36,.020),('arm',.73,.018)]
cinch=np.zeros(len(r))
for t,z,h in bands:
    q=np.exp(-((r[:,2]-z)/(h*1.25))**4)*leg if t=='leg' else np.exp(-((ta-z)/(h*1.7))**4)*arm; cinch=np.maximum(cinch,q)
cinch=np.maximum(cinch,np.exp(-((r[:,2]-(hip+.105))/.019)**4)*(~arm))
loose=.024-.006*(r[:,2]>hip+.14)-.008*arm
nn=np.array([noise.noise(Vector(x*7))+.6*noise.noise(Vector(x*17)) for x in r])
off=(loose+.006*nn)*(1-cinch)+.0125*cinch
setco(suit,c0+n*off[:,None])
pg=suit.vertex_groups.new(name='pin')
edge=(r[:,2]<ank+.06)|(r[:,2]>nk+.012)|(arm&(ta>.965))
for i in np.nonzero(edge|(cinch>.03))[0]: pg.add([int(i)],1. if edge[i] else float(cinch[i]),'REPLACE')
body.modifiers.new('col','COLLISION'); body.collision.thickness_outer=.006; body.collision.cloth_friction=12
m=suit.modifiers.new('cl','CLOTH');s_=m.settings;s_.quality=8;s_.mass=.32;s_.tension_stiffness=s_.compression_stiffness=22;s_.shear_stiffness=9;s_.bending_stiffness=.9;s_.air_damping=3;s_.vertex_group_mass='pin';s_.pin_stiffness=1;s_.shrink_min=-.125
s_.use_pressure=True;s_.uniform_pressure_force=.55
m.collision_settings.collision_quality=3;m.collision_settings.distance_min=.005;m.point_cache.frame_end=60
S.gravity=(0,0,0);S.frame_start=1;S.frame_end=40
import time;t0=time.time()
for f in range(1,33):
    S.frame_set(f)
    if f%8==0:print('frame',f,round(time.time()-t0),flush=True)
dg=bpy.context.evaluated_depsgraph_get();me=bpy.data.meshes.new_from_object(suit.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg);suit.modifiers.clear();suit.data=me
suit.vertex_groups.remove(suit.vertex_groups['pin'])
# ---------- straps grown out of the settled suit
cs=co(suit);ns=nrm(suit)
from mathutils.bvhtree import BVHTree
rf=[list(p.vertices) for p in rest.data.polygons];rb=BVHTree.FromPolygons([tuple(x) for x in r],rf)
wsuit=np.zeros((len(cs),len(KEEP)))
gn_=[g.name for g in suit.vertex_groups]
for v in suit.data.vertices:
    for g in v.groups:
        if gn_[g.group] in KEEP: wsuit[v.index,KEEP.index(gn_[g.group])]=g.weight
def smp(p,q,k,cyc=True):
    for _ in range(k):
        a,b=np.roll(p,1,0),np.roll(p,-1,0);p=(a+2*p+b)/4
    return p
def strap(name,cen,axis,half,h,n=120,smooth=5):      # wrap a clean band round a limb: aim in the rest pose, read positions off the settled suit
    Fm=frame(axis,(0,-1,0));rows=[]
    for e in np.linspace(-half,half,5):
        P_=[];N_=[];W_=[]
        for a in np.linspace(0,2*np.pi,n,endpoint=False):
            d=Fm@np.array([math.cos(a),math.sin(a),0]);o=np.array(cen)+Fm[:,2]*e;h_=rb.ray_cast(Vector(o),Vector(d))
            if h_[2] is None or h_[3]>.24:h_=rb.find_nearest(Vector(o+d*.07))
            f=rf[h_[2]];w=1/(np.linalg.norm(r[f]-np.array(h_[0]),axis=1)+1e-4)**2;w/=w.sum();P_.append(w@cs[f]);N_.append(w@ns[f]);W_.append(w@wsuit[f])
        rows.append((smp(np.array(P_),0,smooth),smp(np.array(N_),0,smooth),np.array(W_)))
    P_=np.array([x[0] for x in rows]);N_=np.array([[nz(y) for y in x[1]] for x in rows]);W_=np.array([x[2] for x in rows])
    sec=[(0,-.004),(0,.7),(0,1),(1,1.12),(2,1.15),(3,1.12),(4,1),(4,.7),(4,-.004)]
    G_=np.array([P_[i]+N_[i]*(h*k if k>0 else -.006) for i,k in sec]);return grid('Straps_'+name,G_,w=np.array([W_[i] for i,_ in sec]).reshape(-1,len(KEEP)),flip=True)
for c,sd in((1,'L'),(-1,'R')):
    lx=lambda z:(lambda q:q.mean(0))(r[(leg)&(r[:,0]*c>0)&(np.abs(r[:,2]-z)<.02)])
    for k,(t,z,h) in enumerate(bands):
        if t=='leg':strap(f'{sd}{k}',lx(z),(0,0,1),h,.0042)
        else:
            m_=np.array([c,1,1]);strap(f'{sd}{k}',r[arm&(r[:,0]*c>0)&(np.abs(ta-z)<.03)].mean(0),adir*m_,h*.62,.0042)
q=r[(~arm)&(np.abs(r[:,2]-(hip+.105))<.02)].mean(0);strap('belt',q,(0,0,1),.017,.0055,180,8)
# ---------- gloves
hf=[(f,u) for f,u in bf if all(W[i][[order.index(b) for b in order if b.startswith(('wrist','finger','metacarpal','lowerarm02'))]].sum()>.5 for i in f)]
glove,gi=mesh('Gloves',Vp,[f for f,u in hf],[u for f,u in hf],WK);apply(glove,'SUBSURF',levels=1)
apply(glove,'SMOOTH',iterations=2,factor=.4);g0=co(glove);gn=nrm(glove);gz=np.array([noise.noise(Vector(x*60)) for x in g0]);setco(glove,g0+gn*(.0072+.0016*gz)[:,None]);apply(glove,'SMOOTH',iterations=7,factor=.5);g0=co(glove);setco(glove,g0+nrm(glove)*.0022)
# ---------- boots: stacked hulls of the real foot, so the last is anatomically right
def ringpts(P2,o,n=64):
    h=P2[ConvexHull(P2).vertices];c=h.mean(0);d=h-c;h=c+d*(1+o/np.linalg.norm(d,axis=1))[:,None]
    q=np.vstack([h,h[:1]]);L=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
    t=np.linspace(0,L[-1],720,endpoint=False);p=np.stack([np.interp(t,L,q[:,k]) for k in(0,1)],1)
    for _ in range(26):p=(np.roll(p,8,0)+2*p+np.roll(p,-8,0))/4
    a=np.arctan2(*(p-p.mean(0)).T);i=np.argmin(np.abs(a))        # start at the heel
    p=np.roll(p,-i,0);
    u_,v_=p[10]-p[0],p.mean(0)-p[0]
    if u_[0]*v_[1]-u_[1]*v_[0]<0:p=np.r_[p[:1],p[:0:-1]]
    return p[::720//n][:n]
dense=np.concatenate([(V[f[0]]*(1-a)+V[f[1]]*a)*(1-b)+(V[f[3]]*(1-a)+V[f[2]]*a)*b for a in np.linspace(0,1,6) for b in np.linspace(0,1,6) for f in [np.array([f for f,_ in bf if len(f)==4]).T]])
boots=[];z0=V[bidx][:,2].min()
for c,sd in((1,'L'),(-1,'R')):
    Q=dense[(dense[:,0]*c>0)&(dense[:,2]<ank+.24)]
    zs=np.concatenate([np.linspace(z0+.004,ank+.02,22),np.linspace(ank+.03,ank+.155,14)]);rg=[]
    for z in zs:
        sl=Q[np.abs(Q[:,2]-z)<.013];o=.011+.010*max(0,min(1,(z-ank)/.12));rg.append(np.c_[ringpts(sl[:,:2],o),np.full(64,z)])
    rg=np.array(rg)
    for _ in range(3): rg[1:-1,:,:2]=(rg[:-2,:,:2]+2*rg[1:-1,:,:2]+rg[2:,:,:2])/4
    # soft creases where the ankle flexes
    for j,z in enumerate(zs):
        k=math.exp(-((z-ank-.015)/.035)**2);cen=rg[j,:,:2].mean(0);rg[j,:,:2]=cen+(rg[j,:,:2]-cen)*(1+.022*k*math.sin((z-ank)*420))
    top=rg[-1].copy();cen=top[:,:2].mean(0);lip=[]
    for k,(e,dz) in enumerate(((1.045,-.002),(1.07,.006),(1.06,.016),(1.0,.019),(.90,.010),(.86,-.02))):
        q=top.copy();q[:,:2]=cen+(top[:,:2]-cen)*e;q[:,2]+=dz;lip.append(q)
    allr=np.concatenate([rg,np.array(lip)]);fr=[]
    for e,dz in((.99,-.012),(1.035,-.012),(1.05,-.008),(1.05,.008),(1.035,.012),(.99,.012)):   # ankle strap, tilted over the instep
        q=[]
        for i in range(64):
            zc=ank+.050+dz+(rg[8,i,1]-rg[8,:,1].mean())*.16;j=int(np.clip(np.searchsorted(zs,zc),1,len(zs)-1));t=(zc-zs[j-1])/(zs[j]-zs[j-1]);x=rg[j-1,i]*(1-t)+rg[j,i]*t;cn=rg[j,:,:2].mean(0);q.append([*(cn+(x[:2]-cn)*e),zc])
        fr.append(q)
    p,w=restpose(np.array(fr).reshape(-1,3));grid('Straps_boot'+sd,p.reshape(6,64,3),w=w)
    p,w=restpose(allr.reshape(-1,3));boots.append(grid('Boot'+sd,p.reshape(allr.shape),w=w))
    base=rg[2];cen=base[:,:2].mean(0);so=[]
    for e,z in((.2,-.016),(.93,-.016),(.975,-.014),(1.0,-.008),(1.035,-.004),(1.045,.006),(1.04,.013),(1.0,.016),(.9,.017)):
        q=base.copy();d=q[:,:2]-cen;q[:,:2]=cen+d*(1+(e-1)*.09/np.maximum(.05,np.linalg.norm(d,axis=1)))[:,None] if e>.5 else cen+d*e
        heel=1/(1+np.exp(-(q[:,1]-cen[1]-.055)/.006));q[:,2]=z0+z-.010*heel*(z<0);so.append(q)
    p,w=restpose(np.array(so).reshape(-1,3));boots.append(grid('Sole'+sd,p.reshape(len(so),64,3),w=w))
# ---------- rings, helmet, visor
for sd in 'LR':
    a=np.array(head['wrist.'+sd]);d=nz(a-np.array(head['lowerarm01.'+sd]))
    lathe('Metal_wr'+sd,prof([(.036,-.020),(.0425,-.020),(.0425,-.013),(.0465,-.011),(.0465,.002),(.043,.004),(.043,.011),(.0455,.012),(.0455,.018),(.037,.019)]),a-d*.012,frame(d),'lowerarm01.'+sd,sx=1.0,sy=.86)
Q=V[bidx];hq=Q[Q[:,2]>nk+.10];hc=np.array([0,(hq[:,1].min()+hq[:,1].max())/2+.004,hq[:,2].max()-.108]);print('head size',np.ptp(hq,axis=0))
RH=G['head'][:3,:3];cH=(G['head']@np.append(hc,1))[:3];ex=np.array([.146,.163,.166])
def sph(rho,a,k=1.):            # rho = angle from straight ahead (-y), a = clockwise angle; egg shaped, fuller at the back
    d=np.array([math.sin(rho)*math.cos(a),-math.cos(rho),math.sin(rho)*math.sin(a)]);e=ex*k
    p=d*e;p[1]*=1.04 if d[1]>0 else 1.;p[2]*=1 if d[2]>0 else .96;return p
def contour(a):                 # visor opening: wide rounded rectangle, taller above the brow
    x,y=.98,(.70 if math.sin(a)>0 else .56);n=3.2;return (abs(math.cos(a)/x)**n+abs(math.sin(a)/y)**n)**(-1/n)
NA=128;an=np.linspace(0,2*np.pi,NA,endpoint=False);put=lambda p:cH+RH@(p+np.array([0,0,-.004]))
shell=[[put(sph(contour(a)*(1-.05),a,.962)) for a in an],[put(sph(contour(a)*(1-.012),a,.985)) for a in an]]
for t in np.linspace(0,1,54)**1.15: shell.append([put(sph(contour(a)+(math.pi-contour(a))*min(t,.9999),a,1.)) for a in an])
grid('Helmet',shell,bone='head')
rim=[]
for q in np.linspace(0,2*np.pi,15): rim.append([put(sph(contour(a)+.012+.026*math.cos(q),a,1.004+.030*math.sin(q))) for a in an])
grid('Metal_rim',rim,bone='head',flip=False)
grid('Visor',[[put(sph(contour(a)*1.0*max(t,1e-4),a,.990+.012*(1-t*t))) for a in an] for t in np.linspace(0,1,40)],bone='head')
for s1 in(1,-1):                # visor pivots
    p=sph(1.42,0 if s1>0 else math.pi);nr=nz(p/ex**2);lathe('Metal_piv%d'%s1,prof([(.0001,.017),(.013,.017),(.0145,.012),(.024,.012),(.026,.009),(.026,-.006)],.001),put(p),RH@frame(nr),'head',48)
# crown ridge
rd=[]
for rho in np.linspace(contour(math.pi/2)+.07,2.75,60):
    c=sph(rho,math.pi/2);rd.append([put(c+np.array([x,0,0])+nz(c/ex**2)*h) for x,h in((-.017,-.004),(-.015,.003),(-.010,.0048),(0,.0052),(.010,.0048),(.015,.003),(.017,-.004))])
grid('Metal_crown',rd,closed=False,bone='head',flip=True)
nb=J[bones['neck01']['head']];cN=np.array([0,nb[1]-.012,nk+.022]);RN=G['spine01'][:3,:3];pN=(G['spine01']@np.append(cN,1))[:3];FN=RN@R('X',14)
lathe('Metal_neck',prof([(.088,-.022),(.116,-.024),(.119,-.012),(.126,-.010),(.126,.004),(.121,.006),(.121,.013),(.125,.014),(.125,.022),(.098,.024)],.0018),pN,FN,'spine01',96,1.06,1.)
# bellows between ring and helmet
bl=[];cT=cH+RH@np.array([0,.004,-.118]);
for t in np.linspace(0,1,40):
    c=pN*(1-t)+cT*t;r_=(.108*(1-t)+.104*t)*(1+.030*math.sin(t*2*math.pi*5));bl.append([c+FN@np.array([r_*math.cos(a)*1.03,r_*math.sin(a),.0]) for a in an[::2]])
grid('Bellows',bl,bone='neck01')
# ---------- chest hardware, placed on the settled fabric
from mathutils.bvhtree import BVHTree
sb=BVHTree.FromPolygons([tuple(x) for x in co(suit)],[list(p.vertices) for p in suit.data.polygons])
def hit(x,z):
    h=sb.ray_cast(Vector((x,-1.2,z)),Vector((0,1,0)));return np.array(h[0]),np.array(h[1])*(1 if h[1].y<0 else -1)
ch=head['spine01'][2]
for k,(x,z,s1) in enumerate(((.068,ch-.135,1),(-.072,ch-.150,1),(-.070,ch-.222,.8),(.066,ch-.215,.8))):
    p,q=hit(x,z);q=nz(q+np.array([0,-1.2,0]));lathe('%s_port%d'%(('Red','Blue','Metal','Metal')[k],k),prof([(.0001,.012),(.010,.012),(.012,.016),(.0165,.016),(.0185,.012),(.0185,.006),(.024,.005),(.025,-.012)],.001),p,frame(q)*s1,'spine02',48)
zp=[];                          # pressure zip from left collar to right hip
for t in np.linspace(0,1,70):
    x=.050*(1-t)-.085*t+.012*math.sin(t*3.1);z=(ch-.018)*(1-t)+(head['root'][2]+.10)*t;zp.append(hit(x,z))
c=np.array([p for p,_ in zp]);nr=np.array([q for _,q in zp])
for _ in range(4):c[1:-1]=(c[:-2]+2*c[1:-1]+c[2:])/4;nr[1:-1]=(nr[:-2]+2*nr[1:-1]+nr[2:])/4
tn=np.gradient(c,axis=0);sd=np.array([nz(np.cross(a,b)) for a,b in zip(tn,nr)]);nr=np.array([nz(x) for x in nr])
zr=np.array([[c[i]+sd[i]*x+nr[i]*h for x,h in((-.013,-.003),(-.012,.0035),(-.004,.0045),(-.003,.0066),(.003,.0066),(.004,.0045),(.012,.0035),(.013,-.003))] for i in range(len(c))])
gz_=grid('Zip',zr,closed=False)
kt=cKDTree(co(suit));_,ii=kt.query(zr.reshape(-1,3));wz=np.zeros((len(ii),len(KEEP)))
for k,i in enumerate(ii):
    for g in suit.data.vertices[int(i)].groups:
        nme=suit.vertex_groups[g.group].name
        if nme in KEEP:wz[k,KEEP.index(nme)]=g.weight
weights(gz_,wz)
for o in(body,rest):bpy.data.objects.remove(o)
RD={}                           # posed-rest -> fall, as global rotation deltas per kept bone
for b in KEEP: RD[b]=(GF[b]@GN[b].T).tolist()
hinge={}
for sd in 'LR':
    for k,(a,b,c_) in {'elbow':('upperarm01','lowerarm01','wrist'),'knee':('upperleg01','lowerleg01','foot')}.items():
        p=[np.array(head[x+'.'+sd]) for x in(a,b,c_)];u,v=nz(p[1]-p[0]),nz(p[2]-p[1]);hinge[b+'.'+sd]=nz(np.cross(u,v)).tolist()+[math.degrees(math.acos(u@v))]
json.dump({'head':{b:list(map(float,head[b])) for b in KEEP},'tail':{b:list(map(float,tail[b])) for b in KEEP},'par':par,'keep':KEEP,'fall':RD,'hinge':hinge},open(OUT+'skel3.json','w'))
print('flexion',{k:round(v[3]) for k,v in hinge.items()})
bpy.ops.wm.save_as_mainfile(filepath=OUT+'sit_sim.blend');print('done',round(time.time()-t0))
