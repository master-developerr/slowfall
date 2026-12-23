# the rock he sits on: cut by planes, surfaced with the scanned cliff, baked down to a light mesh
import bpy,numpy as np,cv2,math
from mathutils import Vector
W='/home/claude/slowfall/w5/'
h1=np.fromfile(W+'h1.f32',np.float32).reshape(1024,1024);h2=np.fromfile(W+'h2.f32',np.float32).reshape(1024,1024);h1=cv2.GaussianBlur(h1,(0,0),1.2);c1=np.fromfile(W+'c1.f32',np.float32).reshape(1024,1024,3);c2=np.fromfile(W+'c2.f32',np.float32).reshape(1024,1024,3)
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=8,radius=1);hi=bpy.context.object;hi.name='SeatHi';me=hi.data
P=np.zeros(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',P);P=P.reshape(-1,3)
rg=np.random.default_rng(27);N=rg.normal(size=(34,3));N/=np.linalg.norm(N,axis=1)[:,None];D=rg.uniform(.60,.86,34)
for n,d in zip(N,D):
    k=P@n-d;P=P-np.where(k>0,k,0)[:,None]*n*.97
P*=np.array([1.12,.78,1.05]);P[:,2]*=np.where(P[:,2]<0,.80,1);t=np.clip((-P[:,2])/.75,0,1);P[:,0]+=.16*t;P[:,:2]*=(1-.40*t**1.6)[:,None]     # tapers to a broken root
top=.40;P[:,2]=np.where(P[:,2]>top-.05,top-.05+(P[:,2]-top+.05)*.06,P[:,2])                    # seat
def normals(P):
    me.vertices.foreach_set('co',P.astype(np.float32).ravel());me.update();n=np.zeros(P.size,np.float32);me.vertices.foreach_get('normal',n);return n.reshape(-1,3)
def smp(T,u,v):
    m=cv2.remap(T,(((u%1)*1024)).astype(np.float32).reshape(-1,1024) if False else ((u%1)*1024).astype(np.float32)[None].reshape(1,-1)[:, :32000] ,np.zeros((1,1),np.float32),1) if False else None
    x=(u%1)*1024-.5;y=(v%1)*1024-.5;i=np.floor(x).astype(int);j=np.floor(y).astype(int);fx=(x-i);fy=(y-j)
    if T.ndim==3:fx=fx[:,None];fy=fy[:,None]
    g=lambda a,b:T[(j+b)%1024,(i+a)%1024];return (g(0,0)*(1-fx)+g(1,0)*fx)*(1-fy)+(g(0,1)*(1-fx)+g(1,1)*fx)*fy
def tri(T,P,n,t,o):
    w=np.abs(n)**6;w/=w.sum(1)[:,None]+1e-9;q=P/t+o;a=smp(T,q[:,1],-q[:,2]);b=smp(T,q[:,0],-q[:,2]);c=smp(T,q[:,0],q[:,1])
    if T.ndim==3:w=w[:,:,None];return a*w[:,0]+b*w[:,1]+c*w[:,2]
    return a*w[:,0]+b*w[:,1]+c*w[:,2]
n=normals(P)
for _ in range(6):pass
seat=np.clip((P[:,2]-(top-.12))/.08,0,1)*np.exp(-(P[:,0]/.55)**4-((P[:,1]-.05)/.5)**4)
d=tri(h1,P,n,1.35,.31)*(.150*(1-.80*seat)*(1-.75*np.clip((P[:,2]-.18)/.12,0,1)))+tri(h1,P,n,.48,.7)*.040*(1-.5*seat)
P2=P+n*d[:,None];n2=normals(P2);P2=P2+n2*(tri(h2,P2,n2,.22,.1)*.007)[:,None];n2=normals(P2)
col=(tri(c1,P,n,1.35,.31)**.5*tri(c1,P,n,.48,.7)**.5);col=col*(1+.9*(d[:,None]/.12))*(.85);col=np.clip(col,.015,.8)
ca=me.color_attributes.new('C','FLOAT_COLOR','POINT');ca.data.foreach_set('color',np.concatenate([col[:,::-1],np.ones((len(col),1))],1).astype(np.float32).ravel());me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
m=bpy.data.materials.new('hi');m.use_nodes=True;nt=m.node_tree;b=nt.nodes['Principled BSDF'];a=nt.nodes.new('ShaderNodeVertexColor');a.layer_name='C';nt.links.new(a.outputs[0],b.inputs['Base Color'])
tx=nt.nodes.new('ShaderNodeTexImage');tx.image=bpy.data.images.load(W+'h2.png');tx.image.colorspace_settings.name='Non-Color';tx.projection='BOX';tx.projection_blend=.2;mp=nt.nodes.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(9,9,9);tc=nt.nodes.new('ShaderNodeTexCoord');nt.links.new(tc.outputs['Object'],mp.inputs[0]);nt.links.new(mp.outputs[0],tx.inputs[0]);bp=nt.nodes.new('ShaderNodeBump');bp.inputs['Distance'].default_value=.006;nt.links.new(tx.outputs[0],bp.inputs['Height']);nt.links.new(bp.outputs[0],b.inputs['Normal']);b.inputs['Roughness'].default_value=.78;me.materials.append(m)
# low
lo=hi.copy();lo.data=hi.data.copy();lo.name='Seat';S.collection.objects.link(lo);lo.data.materials.clear();md=lo.modifiers.new('d','DECIMATE');md.ratio=14000/len(me.polygons);bpy.ops.object.select_all(action='DESELECT');lo.select_set(True);bpy.context.view_layer.objects.active=lo;bpy.ops.object.modifier_apply(modifier='d')
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.uv.smart_project(angle_limit=1.15,island_margin=.004);bpy.ops.object.mode_set(mode='OBJECT')
lo.data.color_attributes.remove(lo.data.color_attributes[0]) if lo.data.color_attributes else None
ml=bpy.data.materials.new('Seat');ml.use_nodes=True;lo.data.materials.append(ml);L=ml.node_tree;bl=L.nodes['Principled BSDF'];I={}
S.render.engine='CYCLES';S.cycles.samples=8;S.render.bake.use_selected_to_active=True;S.render.bake.cage_extrusion=.035;S.render.bake.margin=8
hi.select_set(True);bpy.context.view_layer.objects.active=lo
for k,ty,cs in(('normal','NORMAL','Non-Color'),('color','DIFFUSE','sRGB'),('ao','AO','Non-Color')):
    i=bpy.data.images.new('seat_'+k,2048,2048);i.colorspace_settings.name=cs;t=L.nodes.new('ShaderNodeTexImage');t.image=i;L.nodes.active=t
    if k=='color':S.render.bake.use_pass_direct=False;S.render.bake.use_pass_indirect=False;S.render.bake.use_pass_color=True
    S.cycles.samples=24 if k=='ao' else 2;bpy.ops.object.bake(type=ty);i.pack();I[k]=t
# occlusion folded into colour, plus its own channel
a=np.zeros(2048*2048*4,np.float32);I['ao'].image.pixels.foreach_get(a);c=np.zeros_like(a);I['color'].image.pixels.foreach_get(c);c=c.reshape(-1,4);c[:,:3]*=np.clip(a.reshape(-1,4)[:,:1],0,1)**1.3;I['color'].image.pixels.foreach_set(c.ravel());I['color'].image.pack()
L.links.new(I['color'].outputs[0],bl.inputs['Base Color']);nm=L.nodes.new('ShaderNodeNormalMap');L.links.new(I['normal'].outputs[0],nm.inputs['Color']);L.links.new(nm.outputs[0],bl.inputs['Normal']);bl.inputs['Roughness'].default_value=.82
zt=float(np.max([v.co.z for v in lo.data.vertices if abs(v.co.x)<.25 and abs(v.co.y)<.25]));print('top',zt)
bpy.data.objects.remove(hi);bpy.ops.wm.save_as_mainfile(filepath='/home/claude/slowfall/work/seat.blend')
