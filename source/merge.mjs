import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { mergeDocuments, unpartition, textureCompress } from '@gltf-transform/functions'; import sharp from 'sharp';
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS),M='../work/master/';const d=await io.read(M+'rock-floor-4k.glb');
for(const f of['rock-ceiling-4k.glb','astronaut.glb'])mergeDocuments(d,await io.read(M+f));
const [s,...r]=d.getRoot().listScenes();for(const o of r){for(const n of o.listChildren()){if(n.getName()==='RockCeiling')n.setTranslation([0,4.25,0]);s.addChild(n)}o.dispose()}
d.getRoot().setDefaultScene(s);await d.transform(textureCompress({encoder:sharp,targetFormat:'jpeg',resize:[2048,2048],quality:88}),unpartition());await io.write(M+'slowfall-scene.glb',d);
