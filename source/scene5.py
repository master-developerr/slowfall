import bpy,numpy as np,time,sys
from mathutils import Vector
gap=5.0
def base(only=None,HM=500,src='mac',dice=1.0,disp=True):
    bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;S.render.engine='CYCLES'
    try:S.cycles.feature_set='EXPERIMENTAL'
    except Exception as e:print(e)
    O={}
    for n,dy in(('floor',0),('ceil',gap)):
        if only and n!=only:continue
        P=np.fromfile(f'{src}/{n}_hi.bin',np.float32).reshape(-1,3);N=HM+1;co=np.stack([P[:,0],-P[:,2],P[:,1]+dy],1)
        me=bpy.data.meshes.new(n);i,j=np.meshgrid(np.arange(HM),np.arange(HM));a=(j*N+i).ravel();q=np.stack([a,a+1,a+N+1,a+N],1) if n=='floor' else np.stack([a,a+N,a+N+1,a+1],1)
        q=q.astype(np.int32);me.vertices.add(len(P));me.vertices.foreach_set('co',co.ravel());me.loops.add(q.size);me.loops.foreach_set('vertex_index',q.ravel());me.polygons.add(len(q));me.polygons.foreach_set('loop_start',np.arange(0,q.size,4,dtype=np.int32));me.update(calc_edges=True);me.polygons.foreach_set('use_smooth',np.ones(len(q),bool))
        print(n,'up' if me.polygons[len(q)//2].normal.z>0 else 'down')
        o=bpy.data.objects.new(n,me);S.collection.objects.link(o);O[n]=o;me.materials.append(stone(n))
        if disp:
            m=o.modifiers.new('s','SUBSURF');m.subdivision_type='SIMPLE';ok=False
            for t,k in((m,'use_adaptive_subdivision'),(o.cycles,'use_adaptive_subdivision')):
                if hasattr(t,k):setattr(t,k,True);ok=True
            for t,k in((m,'adaptive_pixel_size'),(o.cycles,'dicing_rate')):
                if hasattr(t,k):setattr(t,k,dice)
            print('adaptive',ok)
    return S,O
def stone(n):
    m=bpy.data.materials.new(n);m.use_nodes=True;t=m.node_tree;L=t.links.new;b=t.nodes['Principled BSDF'];out=t.nodes['Material Output']
    g=t.nodes.new('ShaderNodeNewGeometry');pos=g.outputs['Position'] if False else t.nodes.new('ShaderNodeTexCoord').outputs['Object']
    # slow warp so the tile never shows
    nz=t.nodes.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=.22;nz.inputs['Detail'].default_value=3;L(pos,nz.inputs['Vector'])
    vs=t.nodes.new('ShaderNodeVectorMath');vs.operation='SUBTRACT';L(nz.outputs['Color'],vs.inputs[0]);vs.inputs[1].default_value=(.5,.5,.5)
    vm=t.nodes.new('ShaderNodeVectorMath');vm.operation='MULTIPLY';L(vs.outputs[0],vm.inputs[0]);vm.inputs[1].default_value=(2.2,2.2,1.6)
    va=t.nodes.new('ShaderNodeVectorMath');va.operation='ADD';L(pos,va.inputs[0]);L(vm.outputs[0],va.inputs[1])
    def img(f,size,rot,col,off):
        mp=t.nodes.new('ShaderNodeMapping');mp.inputs['Scale'].default_value=(1/size,)*3;mp.inputs['Rotation'].default_value=rot;mp.inputs['Location'].default_value=off;L(va.outputs[0],mp.inputs['Vector'])
        i=t.nodes.new('ShaderNodeTexImage');i.image=bpy.data.images.load('/home/claude/slowfall/w5/'+f,check_existing=True);i.image.colorspace_settings.name='sRGB' if col else 'Non-Color';i.projection='BOX';i.projection_blend=.22;i.interpolation='Cubic';L(mp.outputs[0],i.inputs['Vector']);return i.outputs['Color']
    def math(op,a,b):
        k=t.nodes.new('ShaderNodeMath');k.operation=op
        for q,v in enumerate((a,b)):
            if isinstance(v,(int,float)):k.inputs[q].default_value=v
            else:L(v,k.inputs[q])
        return k.outputs[0]
    R=(.06,.05,.25);A=[('1',5.6,R,(.1,.2,.3)),('1',1.9,(.02,-.05,-.4),(.5,.1,.7)),('2',.75,(0,0,.3),(.3,.3,.1))]
    hs=[img(f'h{k}.png',s,r_,0,o_) for k,s,r_,o_ in A];cs=[img(f'c{k}.png',s,r_,1,o_) for k,s,r_,o_ in A]
    d=math('ADD',math('ADD',math('MULTIPLY',math('SUBTRACT',hs[0],.5),.62),math('MULTIPLY',math('SUBTRACT',hs[1],.5),.15)),math('MULTIPLY',math('SUBTRACT',hs[2],.5),.030))
    dn=t.nodes.new('ShaderNodeDisplacement');dn.inputs['Midlevel'].default_value=0;dn.inputs['Scale'].default_value=1;L(d,dn.inputs['Height']);L(dn.outputs[0],out.inputs['Displacement']);m.displacement_method='BOTH'
    def mul(a,b,k):
        x=t.nodes.new('ShaderNodeMix');x.data_type='RGBA';x.blend_type='MULTIPLY';x.inputs[0].default_value=k;L(a,x.inputs[6]);L(b,x.inputs[7]);return x.outputs[2]
    x=mul(cs[0],cs[1],.9);x=mul(x,cs[2],.7);g_=t.nodes.new('ShaderNodeVectorMath');g_.operation='SCALE';L(x,g_.inputs[0]);g_.inputs[3].default_value=6.
    L(g_.outputs[0],b.inputs['Base Color'])
    wet=t.nodes.new('ShaderNodeTexNoise');wet.inputs['Scale'].default_value=.5;wet.inputs['Detail'].default_value=5;L(pos,wet.inputs['Vector']);mr=t.nodes.new('ShaderNodeMapRange');mr.inputs[1].default_value=.46;mr.inputs[2].default_value=.62;mr.inputs[3].default_value=.38;mr.inputs[4].default_value=.85;L(wet.outputs[0],mr.inputs[0]);L(mr.outputs[0],b.inputs['Roughness'])
    return m
def cam(S,fov,z,shiftless=True):
    c=bpy.data.objects.new('c',bpy.data.cameras.new('c'));S.collection.objects.link(c);S.camera=c;c.location=(0,-z,.05);c.rotation_euler=(np.pi/2,0,0);c.data.sensor_fit='VERTICAL';c.data.angle_y=np.radians(fov);c.data.clip_end=200;return c
def sun(S,d,e,a):
    l=bpy.data.objects.new('s',bpy.data.lights.new('s','SUN'));l.data.energy=e;l.data.angle=a;l.rotation_euler=(-Vector((d[0],-d[2],d[1]))).to_track_quat('-Z','Y').to_euler();S.collection.objects.link(l);return l
def world(S,c):
    w=bpy.data.worlds.new('w');S.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(*c,1)
