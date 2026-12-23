# phone versions: fewer triangles, 1K textures
set -e
M=../work/master; O=../site/assets/mobile; T=../work/tmp; mkdir -p "$O" "$T"
for n in floor ceiling; do
  npx gltf-transform resize $M/rock-$n-4k.glb $T/1.glb --width 1024 --height 1024 >/dev/null
  npx gltf-transform simplify $T/1.glb $T/2.glb --ratio .16 --error .004 >/dev/null
  npx gltf-transform webp $T/2.glb $T/3.glb --quality 76 >/dev/null
  npx gltf-transform meshopt $T/3.glb $O/rock-$n.glb >/dev/null
done
npx gltf-transform resize $M/astronaut.glb $T/1.glb --width 512 --height 512 >/dev/null
npx gltf-transform weld $T/1.glb $T/2.glb >/dev/null
npx gltf-transform simplify $T/2.glb $T/3.glb --ratio .42 --error .002 >/dev/null
npx gltf-transform webp $T/3.glb $T/4.glb --quality 82 >/dev/null
npx gltf-transform meshopt $T/4.glb $O/astronaut.glb >/dev/null
