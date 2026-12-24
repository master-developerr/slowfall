# cut the suit into its real garment panels and lay them flat on one square: no repeats, even density everywhere
import bpy,numpy as np,bmesh,cv2
R=np.load('rest.npz');r=R['r'];sho,wri,hip=R['sho'],R['wri'],float(R['hip'])
bpy.ops.wm.open_mainfile(filepath='../work/astro_rigged.blend');o=bpy.data.objects['Suit']
for m in list(o.modifiers):o.modifiers.remove(m)
o.parent=None
for x in list(bpy.data.objects):
    if x is not o:bpy.data.objects.remove(x)
me=o.data;P=np.empty((len(me.vertices),3),np.float32);me.vertices.foreach_get('co',P.ravel());P=P.copy();q=np.zeros(len(P)*3,np.float32);me.vertices.foreach_get('co',q);P=q.reshape(-1,3)
F=np.array([list(p.vertices) for p in me.polygons]);np.savez('mesh0.npz',P=P,F=F)
me.vertices.foreach_set('co',r.astype(np.float32).ravel());me.update()
fc=r[F].mean(1);fn=np.cross(r[F[:,2]]-r[F[:,0]],r[F[:,3]]-r[F[:,1]]);fn/=np.linalg.norm(fn,axis=1)[:,None]
print('normals out?',np.mean((fn*(fc-[0,0,0]))[:,1]*np.sign(fc[:,1])>0))
sx=np.sign(fc[:,0]);al=np.abs(fc);ad=(wri-sho)/np.linalg.norm(wri-sho)
isarm=(al[:,0]>sho[0]+.012)&(fc[:,2]>hip+.02)&(fc[:,2]<sho[2]+.12);isleg=fc[:,2]<hip-.055
front=fn[:,1]<0
# front/back by where the face sits round its limb, not by its normal: cleaner cut
ta=((al*[1,0,0]+fc*[0,1,1])-sho)@ad;ax=sho+ta[:,None]*ad
el=R['elb'];t1=np.clip(((al*[1,0,0]+fc*[0,1,1])-sho)@((el-sho)/np.linalg.norm(el-sho)),0,None);
Lm=np.where(isarm,1,np.where(isleg,2,0))
def ctr(sel,key,k):  # running centre of the limb
    c=np.zeros(sel.sum());b=np.round(key[sel]/k).astype(int);v=fc[sel][:,1]
    lo,hi={}, {}
    for i in np.unique(b):
        m=np.abs(b-i)<=1;c[b==i]=(v[m].min()+v[m].max())/2
    return c
for s in(1,-1):
    for L,key in((1,ta),(2,fc[:,2])):
        m=(Lm==L)&(sx==s);front[m]=fc[m][:,1]<ctr(m,key,.02)
m=Lm==0;front[m]=fc[m][:,1]<ctr(m,fc[:,2],.03)*.6+.0
lab=np.where(Lm==0,front.astype(int),2+(Lm-1)*4+(sx>0)*2+front)
# majority filter so cuts run clean
bm=bmesh.new();bm.from_mesh(me);bm.faces.ensure_lookup_table();nb=[[x.index for e in f.edges for x in e.link_faces if x is not f] for f in bm.faces]
for _ in range(12):
    new=lab.copy()
    for i,n in enumerate(nb):
        l=lab[n];u,c=np.unique(l,return_counts=True);k=c.argmax()
        if c[k]>=3 or(c[k]==2 and (l==lab[i]).sum()<2):new[i]=u[k]
    if (new==lab).all():break
    lab=new
# drop stray crumbs
seen=np.zeros(len(lab),bool)
for i in range(len(lab)):
    if seen[i]:continue
    st=[i];seen[i]=1;C=[i]
    while st:
        a=st.pop()
        for b in nb[a]:
            if not seen[b] and lab[b]==lab[i]:seen[b]=1;st.append(b);C.append(b)
    if len(C)<400:
        o_=[lab[b] for a in C for b in nb[a] if lab[b]!=lab[i]];lab[C]=max(set(o_),key=o_.count)
print(np.unique(lab,return_counts=True))
for e in bm.edges:e.seam=bool(len(e.link_faces)==2 and lab[e.link_faces[0].index]!=lab[e.link_faces[1].index])
bm.to_mesh(me);bm.free();np.save('lab.npy',lab)
# flatten the real, settled shape
me.vertices.foreach_set('co',P.astype(np.float32).ravel());me.update()
bpy.context.view_layer.objects.active=o;o.select_set(True);bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.unwrap(method='ANGLE_BASED',margin=0);bpy.ops.uv.minimize_stretch(iterations=60);bpy.ops.uv.select_all(action='SELECT');bpy.ops.uv.average_islands_scale();bpy.ops.uv.pack_islands(rotate=True,shape_method='CONCAVE',margin_method='FRACTION',margin=.004)
bpy.ops.object.mode_set(mode='OBJECT')
uv=np.empty(len(me.loops)*2,np.float32);me.uv_layers[0].data.foreach_get('uv',uv);uv=uv.reshape(-1,4,2);np.save('uv.npy',uv)
a=.5*np.abs((uv[:,2,0]-uv[:,0,0])*(uv[:,3,1]-uv[:,1,1])-(uv[:,3,0]-uv[:,1,0])*(uv[:,2,1]-uv[:,0,1]));A=.5*np.linalg.norm(np.cross(P[F[:,2]]-P[F[:,0]],P[F[:,3]]-P[F[:,1]]),axis=1)
print('range',uv.min((0,1)),uv.max((0,1)),'fill',a.sum(),'px/mm at 4K',np.percentile(np.sqrt(a/A)*4.096,[2,20,50,80,98]))
im=np.zeros((1000,1000,3),np.uint8);col=np.random.default_rng(1).integers(60,255,(12,3))
for i in range(len(F)):cv2.fillPoly(im,[(uv[i]*[1000,-1000]+[0,1000]).astype(int)],[int(x) for x in col[lab[i]]])
cv2.imwrite('uv.png',im);bpy.ops.wm.save_as_mainfile(filepath='unwrapped.blend')
