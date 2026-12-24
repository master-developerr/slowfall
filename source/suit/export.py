import bpy,numpy as np
with bpy.data.libraries.load('low.blend') as (a,b):b.meshes=['Suit']
src=b.meshes[0];N=len(src.vertices);co=np.empty(N*3,np.float32);src.vertices.foreach_get('co',co);uv=np.empty(len(src.loops)*2,np.float32);src.uv_layers[0].data.foreach_get('uv',uv)
bpy.ops.wm.open_mainfile(filepath='../work/astro_rigged.blend');me=bpy.data.objects['Suit'].data;assert len(me.vertices)==N
me.vertices.foreach_set('co',co);me.uv_layers[0].data.foreach_set('uv',uv);me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool));me.update()
for n,(c,r,mt) in {'Suit':((.60,.62,.67),.5,.0),'Boots':((.10,.105,.12),.46,.1),'Gloves':((.055,.057,.065),.55,.05)}.items():
    m=bpy.data.materials[n] if n in bpy.data.materials else bpy.data.objects[n].data.materials[0];nt=m.node_tree
    for x in [x for x in nt.nodes if x.type not in('BSDF_PRINCIPLED','OUTPUT_MATERIAL')]:nt.nodes.remove(x)
    p=nt.nodes['Principled BSDF'];p.inputs['Base Color'].default_value=(*c,1);p.inputs['Roughness'].default_value=r;p.inputs['Metallic'].default_value=mt
bpy.ops.wm.save_as_mainfile(filepath='astro_tailored.blend')
bpy.ops.export_scene.gltf(filepath='astronaut.glb',export_format='GLB',export_animation_mode='ACTIONS',export_yup=True,export_skins=True,export_force_sampling=True,export_frame_step=3)
