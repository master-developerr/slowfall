# the light mesh the browser gets is the simulated cloth itself, sampled at the original points
import bpy,numpy as np
f=open('hi.bin','rb');n,m=np.fromfile(f,np.int32,2);X=np.fromfile(f,np.float32,3*n).reshape(-1,3)
bpy.ops.wm.open_mainfile(filepath='unwrapped.blend');o=bpy.data.objects['Suit'];me=o.data;N=len(me.vertices);me.vertices.foreach_set('co',X[:N].ravel());me.update();me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool));me.calc_loop_triangles()
vn=np.empty(N*3,np.float32);me.vertex_normals.foreach_get('vector',vn);T=len(me.loop_triangles);tv=np.empty(T*3,np.int32);tl=np.empty(T*3,np.int32);me.loop_triangles.foreach_get('vertices',tv);me.loop_triangles.foreach_get('loops',tl)
uv=np.empty(len(me.loops)*2,np.float32);me.uv_layers[0].data.foreach_get('uv',uv);uv=uv.reshape(-1,2)[tl]
with open('low.bin','wb') as g:np.array([N,T],np.int32).tofile(g);X[:N].tofile(g);vn.tofile(g);tv.tofile(g);uv.tofile(g)
bpy.ops.wm.save_as_mainfile(filepath='low.blend')
Z=np.load('rest.npz');r=Z['r'];L=np.linalg.norm(Z['wri']-Z['sho']);ad=(Z['wri']-Z['sho'])/L;lab=np.load('lab.npy');lc=np.zeros((64,3),np.float32);leg=(r[:,0]>.0)&(r[:,2]<float(Z['hip'])-.03)
for i in range(64):
    z=-.75+i/63;q=r[leg&(np.abs(r[:,2]-z)<.02)]
    if len(q)>8:lc[i,0]=(q[:,0].min()+q[:,0].max())/2;lc[i,1]=(q[:,1].min()+q[:,1].max())/2
ok=np.nonzero(lc[:,0])[0]
for i in range(64):
    j=ok[np.argmin(np.abs(ok-i))];lc[i]=lc[j]
for _ in range(3):lc[1:-1]=(lc[:-2]+2*lc[1:-1]+lc[2:])/4
with open('meta.bin','wb') as g:np.array([*Z['sho'],*ad,(Z['elb']-Z['sho'])@ad,L,Z['hip'],Z['kn'],Z['ank'],Z['nk'],0,0],np.float32).tofile(g);lc.tofile(g);lab.astype(np.int32).tofile(g)
