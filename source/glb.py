# Packs the sculpted rocks into standard GLB files (master, JPEG textures)
import numpy as np,json,struct,cv2,sys
def pack(path,name,G,pre,flip,q,size=None,ext='.jpg'):
    d=np.fromfile(pre+'_mesh.bin',np.float32).reshape(2,-1,3);P,N=d[0],d[1]
    u,v=np.meshgrid(np.arange(G+1)/G,np.arange(G+1)/G);UV=np.stack([u,v],-1).reshape(-1,2).astype(np.float32)
    i,j=np.meshgrid(np.arange(G),np.arange(G));a=(j*(G+1)+i).ravel();b=a+1;c=a+G+1;e=c+1
    # pick the shorter diagonal, keeps ridges crisp
    s=np.linalg.norm(P[a]-P[e],axis=1)<np.linalg.norm(P[b]-P[c],axis=1)
    t1=np.where(s[:,None],np.stack([a,b,e],1),np.stack([a,b,c],1));t2=np.where(s[:,None],np.stack([a,e,c],1),np.stack([b,e,c],1))
    I=np.concatenate([t1,t2]);f=np.cross(P[I[:,1]]-P[I[:,0]],P[I[:,2]]-P[I[:,0]]);bad=(f*N[I[:,0]]).sum(1)<0
    if bad.mean()>.5:I=I[:,[0,2,1]]
    I=I.astype(np.uint32)
    blobs=[P.tobytes(),N.tobytes(),UV.tobytes(),I.tobytes()]
    for k in('color','normal','orm'):
        im=cv2.imread(f'{pre}_{k}.ppm')
        if size:im=cv2.resize(im,(size,size),interpolation=cv2.INTER_AREA)
        blobs.append(cv2.imencode('.jpg',im,[1,q+(3 if k=='normal' else 0),*( [cv2.IMWRITE_JPEG_SAMPLING_FACTOR,cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444] if k!='color' else [])])[1].tobytes())
    bv=[];B=b''
    for n,x in enumerate(blobs):
        o=len(B);B+=x+b'\0'*(-len(x)%4);w={'buffer':0,'byteOffset':o,'byteLength':len(x)}
        if n<3:w['target']=34962
        elif n==3:w['target']=34963
        bv.append(w)
    n=len(P);T={'sampler':0}
    js={'asset':{'version':'2.0','generator':'slowfall'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':name}],
     'meshes':[{'name':name,'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'TEXCOORD_0':2},'indices':3,'material':0}]}],
     'accessors':[{'bufferView':0,'componentType':5126,'count':n,'type':'VEC3','min':P.min(0).tolist(),'max':P.max(0).tolist()},{'bufferView':1,'componentType':5126,'count':n,'type':'VEC3'},{'bufferView':2,'componentType':5126,'count':n,'type':'VEC2'},{'bufferView':3,'componentType':5125,'count':I.size,'type':'SCALAR'}],
     'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],'images':[{'bufferView':4+k,'mimeType':'image/jpeg','name':name+m} for k,m in enumerate(('_color','_normal','_orm'))],
     'textures':[{'sampler':0,'source':k} for k in range(3)],
     'materials':[{'name':name,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicRoughnessTexture':{'index':2},'metallicFactor':0,'roughnessFactor':1},'normalTexture':{'index':1},'occlusionTexture':{'index':2}}],
     'bufferViews':bv,'buffers':[{'byteLength':len(B)}]}
    J=json.dumps(js).encode();J+=b' '*(-len(J)%4)
    open(path,'wb').write(struct.pack('<4sII',b'glTF',2,28+len(J)+len(B))+struct.pack('<I4s',len(J),b'JSON')+J+struct.pack('<I4s',len(B),b'BIN\0')+B);print(path,round((28+len(J)+len(B))/1e6,1),'MB',len(I),'tris')
if __name__=='__main__':
    import os;os.makedirs('master',exist_ok=True)
    pack('master/rock-floor-4k.glb','RockFloor',512,'out/floor',0,90);pack('master/rock-ceiling-4k.glb','RockCeiling',512,'out/ceil',1,90)
