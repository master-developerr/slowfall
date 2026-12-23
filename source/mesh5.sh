# compress the depth meshes: $1 = view
cd /home/claude/slowfall/npm
for r in floor ceil; do
  npx gltf-transform weld ../w5/ren/$1-$r.glb ../w5/ren/t.glb >/dev/null
  npx gltf-transform simplify ../w5/ren/t.glb ../w5/ren/t2.glb --ratio $2 --error .0004 >/dev/null
  npx gltf-transform meshopt ../w5/ren/t2.glb ../site/assets/rock/$1-$r.glb --quantize-position 16 >/dev/null
done
