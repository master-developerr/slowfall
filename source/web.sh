# master GLB -> compressed web files. These GLBs start the page; 4K normal maps stream in afterwards.
set -e
M=../work/master; O=../site/assets; T=../work/tmp; mkdir -p $T
for n in floor ceiling; do
  npx gltf-transform resize $M/rock-$n-4k.glb $T/1.glb --width 2048 --height 2048 >/dev/null
  npx gltf-transform simplify $T/1.glb $T/2.glb --ratio .45 --error .001 >/dev/null
  npx gltf-transform webp $T/2.glb $T/3.glb --quality 74 --slots "normalTexture" >/dev/null
  npx gltf-transform webp $T/3.glb $T/4.glb --quality 78 --slots "{baseColorTexture,occlusionTexture,metallicRoughnessTexture}" >/dev/null
  npx gltf-transform meshopt $T/4.glb $O/rock-$n.glb >/dev/null
done
npx gltf-transform webp $M/astronaut.glb $T/1.glb --quality 84 >/dev/null
npx gltf-transform meshopt $T/1.glb $O/astronaut.glb >/dev/null
