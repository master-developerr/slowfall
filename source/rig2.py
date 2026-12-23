import bpy,json,math,numpy as np
from mathutils import Vector,Quaternion,Matrix
from scipy.spatial import cKDTree
bpy.ops.wm.open_mainfile(filepath='astro_sim.blend');S=bpy.context.scene;S.render.fps=30
K=json.load(open('skel2.json'));keep=K['keep'];nm=lambda s:s.replace('.','_')
for o in list(S.objects):
    if o.type!='MESH':bpy.data.objects.remove(o)
# ---- join by material
groups={'Suit':['Suit'],'Trim':['Straps'],'Gloves':['Gloves'],'Boots':['Boot'],'Soles':['Sole'],'Helmet':['Helmet'],'Visor':['Visor'],'Metal':['Metal'],'Rubber':['Bellows','Zip'],'PortRed':['Red'],'PortBlue':['Blue']}
import bmesh
for g,pre in groups.items():
    obs=[o for o in S.objects if any(o.name.startswith(p) for p in pre) and not o.get('done')]
    for o in obs:
        if o.name!='Suit':
            bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(o.data);bm.free()
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]
    if len(obs)>1:bpy.ops.object.join()
    o=bpy.context.view_layer.objects.active;o.name=g;o.data.name=g;o['done']=1
# open sheets have no inside: make sure visor/helmet/sleeves face outward from the head or limb
def outward(n,c):
    o=S.objects[n];me=o.data;s=sum((Vector(p.center)-c).dot(p.normal) for p in me.polygons)
    if s<0:me.flip_normals()
hc=Vector(K['head']['head'])+Vector((0,-.01,.08));outward('Helmet',hc);outward('Visor',hc)
# ---- skeleton
ad=bpy.data.armatures.new('Rig');arm=bpy.data.objects.new('Rig',ad);S.collection.objects.link(arm);bpy.context.view_layer.objects.active=arm
bpy.ops.object.mode_set(mode='EDIT');E={}
for k in keep:
    e=ad.edit_bones.new(nm(k));e.head=K['head'][k];e.tail=K['tail'][k]
    if (e.tail-e.head).length<.02:e.tail=e.head+Vector((0,0,.05))
    if K['par'][k]:e.parent=E[K['par'][k]]
    E[k]=e
bpy.ops.object.mode_set(mode='POSE')
for o in S.objects:
    if o.type=='MESH':
        for g in o.vertex_groups:g.name=nm(g.name)
        o.parent=arm;m=o.modifiers.new('arm','ARMATURE');m.object=arm
pb=arm.pose.bones
for p in pb:p.rotation_mode='QUATERNION'
def setq(k,w):
    p=pb[nm(k)];q=p.bone.matrix_local.to_quaternion();n=q.inverted()@w@q
    if n.dot(p.rotation_quaternion)<0:n.negate()
    p.rotation_quaternion=n
def eul(ax,ay,az):return Quaternion((0,0,1),math.radians(az))@Quaternion((0,1,0),math.radians(ay))@Quaternion((1,0,0),math.radians(ax))
def act(n):arm.animation_data_create();arm.animation_data.action=bpy.data.actions.new(n)
def key(f):
    for p in pb:p.keyframe_insert('rotation_quaternion',frame=f)
# ---- Idle: 10 s seamless. Ball joints drift on three axes, elbows/knees only fold on their own hinge, breathing drives the chest
act('Idle');N=300;si=lambda t,h,p:math.sin(h*t-p)
for f in range(0,N+1,6):
    t=f/N*2*math.pi;br=si(t,3,0)
    setq('spine04',eul(.9*si(t,1,.3),.7*si(t,1,1.2),.8*si(t,1,2)));setq('spine02',eul(-.9*br+.8*si(t,1,.5),.6*si(t,1,1.4),.7*si(t,1,2.2)));setq('spine01',eul(-.7*br,.0,.6*si(t,1,2.4)))
    setq('neck01',eul(.6*br+1.2*si(t,1,.9),0,1.5*si(t,1,2.6)));setq('head',eul(1.5*si(t,1,1.1),1.3*si(t,1,.4),4.2*si(t,1,2.9)))
    for c,sd,p in((1,'L',0),(-1,'R',1.9)):
        setq('clavicle.'+sd,eul(0,-c*.9*br,0))
        setq('upperarm01.'+sd,eul(2.6*si(t,1,p)+.6*si(t,2,p),c*(2.4*si(t,1,p+.9)-.7*br),c*2*si(t,1,p+1.6)))
        a=K['hinge']['lowerarm01.'+sd];setq('lowerarm01.'+sd,Quaternion(Vector(a[:3]),math.radians(5.5*si(t,1,p+.6)+1.6*si(t,2,p+.2))))
        setq('wrist.'+sd,eul(4*si(t,1,p+1.3),3*si(t,1,p+2),2*si(t,2,p)))
        for i in range(1,6):setq(f'finger{i}-1.{sd}',eul(3.2*si(t,1,p+1.5+i*.16),0,0))
        setq('upperleg01.'+sd,eul(2.6*si(t,1,p+.4),c*1.3*si(t,1,p+1.1),0))
        a=K['hinge']['lowerleg01.'+sd];setq('lowerleg01.'+sd,Quaternion(Vector(a[:3]),math.radians(4.8*si(t,1,p+1)+1.2*si(t,2,p))))
        setq('foot.'+sd,eul(3*si(t,1,p+1.7),0,0))
    key(f)
# ---- Fall: solved from the same joint directions, so it stays anatomically valid the whole way
act('Fall');RD={k:Matrix(K['fall'][k]).to_quaternion() for k in keep};I=Quaternion()
loc={k:(RD[K['par'][k]].inverted()@RD[k] if K['par'][k] else RD[k]) for k in keep}
for f in range(0,91,10):
    for k in keep:
        lag={'lowerarm':.10,'lowerleg':.10,'wrist':.18,'foot':.16,'head':.08}.get(k.split('.')[0].rstrip('0123456789'),0);x=max(0,min(1,(f/90-lag)/(1-lag)));x=x*x*(3-2*x);setq(k,I.slerp(loc[k],x))
    key(f)
arm.animation_data.action=bpy.data.actions['Idle'];S.frame_set(0);bpy.ops.object.mode_set(mode='OBJECT')
# ---- textures: crumpled aluminised cloth, periodic
rg=np.random.default_rng(5);n=1024;y,x=np.mgrid[0:n,0:n].astype(np.float32)/n;Pq=np.stack([x.ravel(),y.ravel()],1)
from numpy.fft import fft2,ifft2
fx=np.fft.fftfreq(n)[None]*n;fy=np.fft.fftfreq(n)[:,None]*n;rr=np.hypot(fx,fy)
def nz_(a,b):
    q=np.real(ifft2(fft2(rg.normal(size=(n,n)))*np.where(rr>0,np.maximum(rr,1.)**-a,0)*np.exp(-(rr/b)**2)));return q/q.std()
wx,wy=nz_(1.6,200)*.012,nz_(1.6,200)*.012
def facets(c,g):
    p=rg.random((c,2));s=rg.normal(0,g,(c,2));h=rg.random(c)*.4;sh=np.array([(a,b) for a in(-1,0,1) for b in(-1,0,1)]);pp=(p[None]+sh[:,None]).reshape(-1,2);d,i=cKDTree(pp).query(Pq+np.stack([wx.ravel(),wy.ravel()],1),k=6)
    dv=(Pq+np.stack([wx.ravel(),wy.ravel()],1))[:,None]-pp[i];k=i%c;f=math.sqrt(c);return ((dv*s[k]).sum(2)*f+1.0*(d*f)**2+h[k]).min(1).reshape(n,n)/f
H=facets(70,.8)*.55+facets(420,.7)*.55+facets(2600,.6)*.4+nz_(1.2,300)*.0006
gx=(np.roll(H,-1,1)-np.roll(H,1,1))*n/2;gy=(np.roll(H,-1,0)-np.roll(H,1,0))*n/2
def im(name,a):
    b=np.ones((n,n,4),np.float32);b[...,:3]=a;i=bpy.data.images.new(name,n,n);i.colorspace_settings.name='Non-Color';i.pixels.foreach_set(b.ravel());i.pack();i.file_format='PNG';return i
l=np.sqrt(1+gx*gx+gy*gy);NI=im('crinkle_normal',np.stack([-gx/l*.5+.5,-gy/l*.5+.5,1/l*.5+.5],-1))
slope=np.clip(np.hypot(gx,gy),0,2);RI=im('crinkle_orm',np.stack([np.ones((n,n)),np.clip(.30+.10*nz_(1.1,400)*.6+.10*slope,.16,.7),np.clip(.92-.10*np.clip(nz_(1.4,120),0,3),.55,1)],-1))
def mat(o,c,r,metal,nor=0,sc=5,two=False,orm=False):
    m=bpy.data.materials.new(o);m.use_nodes=True;m.use_backface_culling=not two;nt=m.node_tree;p=nt.nodes['Principled BSDF'];p.inputs['Base Color'].default_value=(*c,1);p.inputs['Roughness'].default_value=r;p.inputs['Metallic'].default_value=metal
    if nor:
        uv=nt.nodes.new('ShaderNodeUVMap');uv.uv_map='UVMap';mp=nt.nodes.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(sc,sc,1);nt.links.new(uv.outputs[0],mp.inputs[0])
        t=nt.nodes.new('ShaderNodeTexImage');t.image=NI;k=nt.nodes.new('ShaderNodeNormalMap');k.inputs['Strength'].default_value=nor;nt.links.new(mp.outputs[0],t.inputs[0]);nt.links.new(t.outputs[0],k.inputs['Color']);nt.links.new(k.outputs[0],p.inputs['Normal'])
        if orm:
            t2=nt.nodes.new('ShaderNodeTexImage');t2.image=RI;s=nt.nodes.new('ShaderNodeSeparateColor');nt.links.new(mp.outputs[0],t2.inputs[0]);nt.links.new(t2.outputs[0],s.inputs[0]);nt.links.new(s.outputs['Green'],p.inputs['Roughness']);nt.links.new(s.outputs['Blue'],p.inputs['Metallic'])
    ob=S.objects[o];ob.data.materials.clear();ob.data.materials.append(m)
mat('Suit',(.315,.325,.36),.34,.9,.42,10,True,True);mat('Boots',(.22,.23,.26),.34,.85,.35,2,True,True);mat('Gloves',(.075,.078,.09),.55,.25,.5,9,True);mat('Trim',(.018,.018,.021),.55,0,two=True);mat('Soles',(.014,.014,.015),.8,0,two=True)
mat('Helmet',(.17,.185,.225),.24,.75);mat('Visor',(1.,.60,.20),.05,1);mat('Metal',(.50,.52,.56),.25,1,two=True);mat('Rubber',(.02,.02,.023),.6,.1,two=True);mat('PortRed',(.42,.025,.02),.3,.85,two=True);mat('PortBlue',(.02,.08,.40),.3,.85,two=True)
bpy.ops.wm.save_as_mainfile(filepath='astro_rigged.blend')
bpy.ops.export_scene.gltf(filepath='master/astronaut.glb',export_format='GLB',export_animation_mode='ACTIONS',export_yup=True,export_skins=True,export_force_sampling=True,export_frame_step=3)
json.dump({nm(k):v for k,v in K['hinge'].items()},open('hinge.json','w'))
print('tris',{o.name:sum(len(p.vertices)-2 for p in o.data.polygons) for o in S.objects if o.type=='MESH'})
