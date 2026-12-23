import sys,os
rock,view=sys.argv[1],sys.argv[2];W,H,fov,z={'desk':(3840,2160,38,7.3),'port':(1440,2700,48,8.6),'test':(960,540,38,7.3)}[view]
spp=int(sys.argv[3]) if len(sys.argv)>3 else 10
from scene5 import *
S,O=base(only=rock,dice={'desk':2.6,'port':2.2,'test':2}[view]);cam(S,fov,z);world(S,(0,0,0));bg=S.world.node_tree.nodes['Background']
R=S.render;R.resolution_x=W;R.resolution_y=H;R.film_transparent=True;R.use_persistent_data=True;S.cycles.samples=spp;S.cycles.use_denoising=True;S.cycles.denoiser='OPENIMAGEDENOISE';S.cycles.max_bounces=2;S.cycles.diffuse_bounces=1;S.cycles.glossy_bounces=1;S.cycles.use_adaptive_sampling=False;S.cycles.sample_clamp_indirect=2;S.cycles.tile_size=2048;S.cycles.offscreen_dicing_scale=14
vl=S.view_layers[0];vl.use_pass_position=True;vl.use_pass_normal=True
I=R.image_settings
try:I.media_type='MULTI_LAYER_IMAGE'
except Exception:pass
I.file_format='OPEN_EXR_MULTILAYER';I.color_depth='32';I.exr_codec='ZIP'
def pt(x,y,zz,e):
    l=bpy.data.objects.new('p',bpy.data.lights.new('p','POINT'));l.data.energy=e;l.data.shadow_soft_size=.25;l.location=(x,-zz,y);S.collection.objects.link(l);return l
f=rock=='floor'
L={'beam':[sun(S,(-5.5,8,-2.2) if f else (-6,-2.2,-1.2),4,.018)],'rim':[sun(S,(6,4.2,-8) if f else (5,-3,-8),3,.12)],'fill':[sun(S,(-7,3.2,6) if f else (-5,-3.5,7),2.5,.35)],
 'pl':[pt(-1.6,1,-3,900),pt(-4,1,-9,1500)],'pr':[pt(1.8,1,-3.4,900),pt(4.5,1,-10,1500)],'amb':[]}
for k in L:
    out=f'/home/claude/slowfall/w5/ren/{view}_{rock}_{k}.exr'
    if os.path.exists(out):continue
    for q,v in L.items():
        for l in v:l.hide_render=q!=k
    c=(1,1,1) if k=='amb' else (0,0,0);bg.inputs[0].default_value=(*c,1)
    vl.use_pass_position=vl.use_pass_normal=(k=='beam');S.cycles.samples=spp*(2 if k=='amb' else 1)
    t=time.time();R.filepath=out[:-4]+'_tmp.exr';bpy.ops.render.render(write_still=True)
    fn=[x for x in os.listdir('ren') if x.startswith(f'{view}_{rock}_{k}_tmp')];os.rename('ren/'+fn[0],out);print('DONE',view,rock,k,round(time.time()-t),flush=True)
