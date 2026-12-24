# soft contact shadow in every fold, under the straps and round the fittings, ray traced
import bpy,numpy as np,time
bpy.ops.wm.open_mainfile(filepath='../work/astro_rigged.blend');S=bpy.context.scene
f=open('hi.bin','rb');n,m=np.fromfile(f,np.int32,2);X=np.fromfile(f,np.float32,3*n);f.seek(8+36*n);F=np.fromfile(f,np.int32,4*m);U=np.fromfile(f,np.float32,8*m)
me=bpy.data.meshes.new('Hi');me.vertices.add(n);me.vertices.foreach_set('co',X);me.loops.add(4*m);me.loops.foreach_set('vertex_index',F);me.polygons.add(m);me.polygons.foreach_set('loop_start',np.arange(m)*4);me.update(calc_edges=True);me.polygons.foreach_set('use_smooth',np.ones(m,bool));l=me.uv_layers.new(name='UVMap');l.data.foreach_set('uv',U)
o=bpy.data.objects.new('Hi',me);S.collection.objects.link(o);bpy.data.objects.remove(bpy.data.objects['Suit'])
for x in bpy.data.objects:
    if x.type=='ARMATURE':x.data.pose_position='REST'
mt=bpy.data.materials.new('c');mt.use_nodes=True;nt=mt.node_tree;im=bpy.data.images.new('ao',2048,2048,float_buffer=True);im.colorspace_settings.name='Non-Color';t=nt.nodes.new('ShaderNodeTexImage');t.image=im;nt.nodes.active=t;me.materials.append(mt)
S.render.engine='CYCLES';S.cycles.samples=40;S.world=S.world or bpy.data.worlds.new('w');S.world.light_settings.distance=.16;S.render.bake.margin=12;S.render.bake.use_selected_to_active=False
bpy.ops.object.select_all(action='DESELECT');o.select_set(True);bpy.context.view_layer.objects.active=o;t0=time.time();bpy.ops.object.bake(type='AO');print('ao',round(time.time()-t0))
a=np.empty(2048*2048*4,np.float32);im.pixels.foreach_get(a);np.save('ao.npy',a.reshape(2048,2048,4)[::-1,:,0])
